"""Для двоих: «На своей стороне», «Спрятано на смене» и «Двойной агент».

На своей стороне: короткий статус «что мне сейчас нужно». Второй видит его, когда сам откроет приложение.
Специально нет: уведомления о новом статусе, отметки о прочтении, времени ответа и истории.

Спрятано: один прячет вещь в кофейне и даёт подсказку, второй ищет. Что и где спрятано, второй
не видит, пока не нажмёт «Нашлось».

Двойной агент: неделя по взаимному согласию. Каждый получает своё тайное доброе задание, в воскресенье
оба угадывают задание друг друга. Отказ от задания второй не видит: в ответах сервера отказ
и «не выполнил(а)» выглядят одинаково.
"""
import json
import logging
import random
from datetime import date, datetime, timedelta

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from .api import need_text, partner_of, read_photo, save_photo
from .auth import paired_user
from .bot import notify
from .db import AgentRound, AgentTask, Hideout, Session, SideStatus, User, get_session
from .pet import TZ, utcnow

log = logging.getLogger("play")
router = APIRouter(prefix="/api")

MAX_ACTIVE = 3        # сколько вещей один человек может держать спрятанными
MAX_HINTS = 6
SWAPS = 2             # сколько раз можно заменить задание
GUESS_DAYS = 3        # сколько дней после воскресенья ждём догадки

TASKS = [
    "Похвали за то, чего обычно не замечаешь",
    "Скажи спасибо за мелочь, которую легко пропустить",
    "Напиши первым утром, пока второй ещё спит",
    "Спроси, как прошёл день, и задай три уточняющих вопроса",
    "Вспомни вслух смешной случай из первого месяца",
    "Пришли фото того, что напомнило о вас",
    "Угости любимым напитком без повода",
    "Возьми на себя одно мелкое дело второго",
    "Пришли песню и объясни, почему именно эту",
    "Выслушай жалобу до конца и не давай советов",
    "Расскажи, чем второй человек тебя вдохновляет",
    "Позвони вместо того, чтобы писать",
    "Узнай о втором то, чего раньше не знал(а)",
    "Передай через Кулика обнимашки в трудный день",
    "Напомни вовремя поесть или отдохнуть",
    "Скажи комплимент не о внешности",
    "Предложи посмотреть то, что любит второй",
    "Поддержи перед чем-то важным на неделе",
    "Уступи в мелком споре с улыбкой",
    "Оставь записку там, где её не ждут",
    "Похвали второго при ком-то ещё",
    "Обними на пять секунд дольше обычного",
    "Поблагодари за что-то, что было месяц назад",
    "Спроси, о чём второй сейчас мечтает",
]


def today() -> date:
    return datetime.now(TZ).date()


# ---------- На своей стороне ----------

SIDE_HOURS = 48       # потом статус тихо исчезает, чтобы старое «могу поболтать» не вводило в заблуждение
SIDE_REPLIES = {
    "write": "уже пишет тебе",
    "hug": "обнимает тебя",
    "later": "видит тебя и напишет, когда освободится",
    "near": "рядом, отвечать не нужно",
}


@router.get("/side")
async def side_get(user: User = Depends(paired_user), s: AsyncSession = Depends(get_session)):
    rows = (await s.execute(select(SideStatus).where(SideStatus.couple_id == user.couple_id,
                                                     SideStatus.set_at > utcnow() - timedelta(hours=SIDE_HOURS)))).scalars().all()
    mine = next((x for x in rows if x.user_id == user.id), None)
    theirs = next((x for x in rows if x.user_id != user.id), None)
    # время не отдаём: только непрозрачный номер, чтобы телефон помнил, на что уже откликнулись
    return {"mine": mine.text if mine else None,
            "partner": {"text": theirs.text, "key": f"{int(theirs.set_at.timestamp() * 1000) % 999983}"} if theirs else None}


class SideIn(BaseModel):
    text: str = Field(default="", max_length=80)


@router.put("/side")
async def side_put(body: SideIn, user: User = Depends(paired_user), s: AsyncSession = Depends(get_session)):
    row = await s.get(SideStatus, user.id)
    text = body.text.strip()
    if not text:
        if row:
            await s.delete(row)
    elif row:
        row.text, row.set_at, row.couple_id = text, utcnow(), user.couple_id
    else:
        s.add(SideStatus(user_id=user.id, couple_id=user.couple_id, text=text, set_at=utcnow()))
    await s.commit()
    return await side_get(user, s)


class SideReply(BaseModel):
    reply: str


@router.post("/side/reply")
async def side_reply(body: SideReply, user: User = Depends(paired_user), s: AsyncSession = Depends(get_session)):
    if body.reply not in SIDE_REPLIES:
        raise HTTPException(400, "Нет такого ответа")
    if not (await side_get(user, s))["partner"]:
        raise HTTPException(409, "Статус уже изменился")
    await tell(s, user, f"{user.name} {SIDE_REPLIES[body.reply]}", "us")
    return {"ok": True}


# ---------- Спрятано на смене ----------

def hide_out(h: Hideout, user: User, names: dict[int, str]) -> dict:
    mine, found = h.author_id == user.id, h.found_at is not None
    return {
        "id": h.id, "mine": mine, "author": names.get(h.author_id, "?"), "hints": json.loads(h.hints),
        "asked": h.asked_at is not None, "created_at": h.created_at.isoformat(),
        "found_at": h.found_at.isoformat() if found else None,
        "photo": h.photo_file_id, "can_hint": mine and not found and len(json.loads(h.hints)) < MAX_HINTS,
        # секрет: что и где — только автору или после находки
        "what": h.what if mine or found else None, "place": h.place if mine or found else None,
    }


async def get_hide(s: AsyncSession, hid: int, user: User, mine: bool) -> Hideout:
    h = (await s.execute(select(Hideout).where(Hideout.id == hid).with_for_update())).scalar_one_or_none()
    if not h or h.couple_id != user.couple_id:
        raise HTTPException(404, "Не найдено")
    if (h.author_id == user.id) != mine:
        raise HTTPException(403, "Это может только тот, кто прятал" if mine else "Ты это и спрятал(а)")
    if h.found_at:
        raise HTTPException(409, "Это уже нашлось")
    return h


async def names_of(s: AsyncSession, user: User) -> dict[int, str]:
    return {u.id: u.name for u in (await s.execute(select(User).where(User.couple_id == user.couple_id))).scalars()}


async def tell(s: AsyncSession, user: User, text: str, tab: str, button: str = "Открыть") -> None:
    p = await partner_of(s, user)
    if p:
        await notify(p.id, text, button=button, tab=tab)


@router.get("/hidden")
async def hidden_list(user: User = Depends(paired_user), s: AsyncSession = Depends(get_session)):
    rows = (await s.execute(select(Hideout).where(Hideout.couple_id == user.couple_id)
                            .order_by(Hideout.id.desc()).limit(60))).scalars().all()
    names = await names_of(s, user)
    out = [hide_out(h, user, names) for h in rows]
    return {"active": [h for h in out if not h["found_at"]], "found": [h for h in out if h["found_at"]]}


class HideIn(BaseModel):
    what: str = Field(max_length=120)
    place: str = Field(default="", max_length=200)
    hint: str = Field(max_length=300)


@router.post("/hidden")
async def hidden_create(body: HideIn, user: User = Depends(paired_user), s: AsyncSession = Depends(get_session)):
    active = (await s.execute(select(Hideout.id).where(Hideout.couple_id == user.couple_id, Hideout.author_id == user.id,
                                                       Hideout.found_at.is_(None)))).scalars().all()
    if len(active) >= MAX_ACTIVE:
        raise HTTPException(409, "Уже спрятано три вещи. Подожди, пока что-то найдётся")
    h = Hideout(couple_id=user.couple_id, author_id=user.id, what=need_text(body.what, "Поле «Что»"),
                place=body.place.strip(), hints=json.dumps([need_text(body.hint, "Подсказка")], ensure_ascii=False),
                created_at=utcnow())
    s.add(h)
    await s.commit()
    await tell(s, user, f"{user.name} что-то спрятал(а) для тебя на работе. Подсказка: {body.hint.strip()}", "hidden", "Искать")
    return hide_out(h, user, await names_of(s, user))


@router.post("/hidden/{hid}/ask")
async def hidden_ask(hid: int, user: User = Depends(paired_user), s: AsyncSession = Depends(get_session)):
    h = await get_hide(s, hid, user, mine=False)
    if h.asked_at:
        raise HTTPException(409, "Просьба уже отправлена, ждём подсказку")
    if len(json.loads(h.hints)) >= MAX_HINTS:
        raise HTTPException(409, "Подсказок больше нет")
    h.asked_at = utcnow()
    await s.commit()
    await tell(s, user, f"{user.name} пока не нашёл(ла) и просит ещё подсказку", "hidden", "Подсказать")
    return {"ok": True}


class HintIn(BaseModel):
    text: str = Field(max_length=300)


@router.post("/hidden/{hid}/hint")
async def hidden_hint(hid: int, body: HintIn, user: User = Depends(paired_user), s: AsyncSession = Depends(get_session)):
    h = await get_hide(s, hid, user, mine=True)
    hints = json.loads(h.hints)
    if len(hints) >= MAX_HINTS:
        raise HTTPException(409, "Подсказок уже шесть, хватит")
    h.hints = json.dumps(hints + [need_text(body.text, "Подсказка")], ensure_ascii=False)
    h.asked_at = None
    await s.commit()
    await tell(s, user, f"Ещё подсказка от {user.name}: {body.text.strip()}", "hidden", "Искать")
    return {"ok": True}


@router.post("/hidden/{hid}/found")
async def hidden_found(hid: int, photo: UploadFile | None = File(None), user: User = Depends(paired_user),
                       s: AsyncSession = Depends(get_session)):
    h = await get_hide(s, hid, user, mine=False)
    data = await read_photo(photo)
    if data:
        h.photo_file_id = await save_photo(user.id, data, photo.filename)
    h.found_at, h.asked_at = utcnow(), None
    await s.commit()
    await tell(s, user, f"Нашлось! {user.name} нашёл(ла) то, что ты спрятал(а): {h.what}", "hidden")
    return hide_out(h, user, await names_of(s, user))


@router.delete("/hidden/{hid}")
async def hidden_delete(hid: int, user: User = Depends(paired_user), s: AsyncSession = Depends(get_session)):
    h = await get_hide(s, hid, user, mine=True)
    await s.delete(h)
    await s.commit()
    await tell(s, user, f"{user.name} забрал(а) спрятанное обратно, искать больше не нужно", "hidden")
    return {"ok": True}


# ---------- Двойной агент ----------

def week_end(d: date) -> date:
    """Воскресенье, до которого не меньше трёх дней: иначе на задание не останется времени."""
    end = d + timedelta(days=6 - d.weekday())
    return end if (end - d).days >= 3 else end + timedelta(days=7)


def phase(r: AgentRound, d: date) -> str:
    if not r.end_date:
        return "invited"
    if r.closed_at or d > r.end_date + timedelta(days=GUESS_DAYS):
        return "done"
    return "guess" if d >= r.end_date else "active"


def options_for(t: AgentTask) -> list[str]:
    """Варианты для угадывания. К воскресенью текст уже не меняется, поэтому список всегда один и тот же."""
    rnd = random.Random(t.id * 7919)
    opts = rnd.sample([x for x in TASKS if x != t.text], 3) + [t.text]
    rnd.shuffle(opts)
    return opts


async def last_round(s: AsyncSession, couple_id: int, lock: bool = False) -> AgentRound | None:
    q = select(AgentRound).where(AgentRound.couple_id == couple_id).order_by(AgentRound.id.desc()).limit(1)
    return (await s.execute(q.with_for_update() if lock else q)).scalar_one_or_none()


async def tasks_of(s: AsyncSession, r: AgentRound, user: User) -> tuple[AgentTask | None, AgentTask | None]:
    rows = (await s.execute(select(AgentTask).where(AgentTask.round_id == r.id))).scalars().all()
    return next((t for t in rows if t.user_id == user.id), None), next((t for t in rows if t.user_id != user.id), None)


def verdict(t: AgentTask) -> dict:
    """Что показать угадавшему. t — задание второго, t.guess — догадка смотрящего."""
    if not t.done or t.refused:
        return {"kind": "secret", "guess": t.guess}      # не различаем «не сделал(а)» и «отказался(лась)»
    return {"kind": "right" if t.guess == t.text else "wrong", "guess": t.guess, "text": t.text}


async def agent_view(s: AsyncSession, user: User) -> dict:
    r = await last_round(s, user.couple_id)
    if not r:
        return {"state": "none"}
    ph = phase(r, today())
    out = {"state": ph, "by_me": r.invited_by == user.id, "end": r.end_date.isoformat() if r.end_date else None}
    if ph == "invited":
        return out
    mine, theirs = await tasks_of(s, r, user)
    if mine:
        out["task"] = {"text": mine.text, "done": mine.done, "refused": mine.refused, "swaps": max(0, SWAPS - mine.swaps)}
    if theirs and ph in ("guess", "done"):
        out["guess"] = {"options": options_for(theirs) if ph == "guess" and theirs.guess is None else [],
                        "result": verdict(theirs) if theirs.guess is not None else None}
        out["partner_guessed"] = bool(mine and mine.guess is not None)
    return out


@router.get("/agent")
async def agent_get(user: User = Depends(paired_user), s: AsyncSession = Depends(get_session)):
    return await agent_view(s, user)


@router.post("/agent/propose")
async def agent_propose(user: User = Depends(paired_user), s: AsyncSession = Depends(get_session)):
    r = await last_round(s, user.couple_id, lock=True)
    if r and phase(r, today()) != "done":
        raise HTTPException(409, "Неделя уже предложена или идёт")
    s.add(AgentRound(couple_id=user.couple_id, invited_by=user.id, created_at=utcnow()))
    await s.commit()
    await tell(s, user, f"{user.name} предлагает неделю «Двойного агента». Согласен(на)?", "agent", "Посмотреть")
    return await agent_view(s, user)


@router.post("/agent/accept")
async def agent_accept(user: User = Depends(paired_user), s: AsyncSession = Depends(get_session)):
    r = await last_round(s, user.couple_id, lock=True)
    if not r or r.end_date:
        raise HTTPException(409, "Приглашения нет")
    if r.invited_by == user.id:
        raise HTTPException(403, "Ждём согласия второго")
    p = await partner_of(s, user)
    r.end_date = week_end(today())
    a, b = random.sample(TASKS, 2)
    s.add_all([AgentTask(round_id=r.id, user_id=user.id, text=a), AgentTask(round_id=r.id, user_id=p.id, text=b)])
    await s.commit()
    await notify(p.id, f"{user.name} в игре. Кулик принёс тебе секретное задание", button="Прочитать", tab="agent")
    return await agent_view(s, user)


@router.post("/agent/cancel")
async def agent_cancel(user: User = Depends(paired_user), s: AsyncSession = Depends(get_session)):
    """Отозвать своё приглашение или ответить «в другой раз»."""
    r = await last_round(s, user.couple_id, lock=True)
    if not r or r.end_date:
        raise HTTPException(409, "Приглашения нет")
    own = r.invited_by == user.id
    await s.delete(r)
    await s.commit()
    if not own:
        await tell(s, user, f"{user.name} предлагает сыграть в «Двойного агента» в другой раз", "agent")
    return await agent_view(s, user)


async def my_active(s: AsyncSession, user: User) -> AgentTask:
    r = await last_round(s, user.couple_id)
    if not r or phase(r, today()) != "active":
        raise HTTPException(409, "Сейчас задание менять нельзя")
    mine, _ = await tasks_of(s, r, user)
    if not mine:
        raise HTTPException(404, "Задания нет")
    return mine


class TaskIn(BaseModel):
    action: str                                   # swap | own | done | undone | refuse | back
    text: str = Field(default="", max_length=140)


@router.post("/agent/task")
async def agent_task(body: TaskIn, user: User = Depends(paired_user), s: AsyncSession = Depends(get_session)):
    t = await my_active(s, user)
    if body.action in ("swap", "own") and t.done:
        raise HTTPException(409, "Задание уже выполнено")
    if body.action == "swap":
        if t.swaps >= SWAPS:
            raise HTTPException(409, "Замены закончились. Можно придумать своё")
        r = await last_round(s, user.couple_id)
        _, other = await tasks_of(s, r, user)
        t.text = random.choice([x for x in TASKS if x not in (t.text, other.text if other else "")])
        t.swaps += 1
    elif body.action == "own":
        t.text = need_text(body.text, "Задание")
    elif body.action in ("done", "undone"):
        t.done = body.action == "done"
    elif body.action in ("refuse", "back"):       # второму об этом не сообщаем нигде
        t.refused = body.action == "refuse"
        t.done = False
    else:
        raise HTTPException(400, "Неизвестное действие")
    await s.commit()
    return await agent_view(s, user)


class GuessIn(BaseModel):
    text: str = Field(max_length=140)


@router.post("/agent/guess")
async def agent_guess(body: GuessIn, user: User = Depends(paired_user), s: AsyncSession = Depends(get_session)):
    r = await last_round(s, user.couple_id, lock=True)
    if not r or phase(r, today()) != "guess":
        raise HTTPException(409, "Угадывать пока рано или уже поздно")
    mine, theirs = await tasks_of(s, r, user)
    if theirs.guess is not None:
        raise HTTPException(409, "Ты уже угадал(а)")
    if body.text not in options_for(theirs):
        raise HTTPException(400, "Нет такого варианта")
    theirs.guess = body.text
    if mine.guess is not None:
        r.closed_at = utcnow()
    await s.commit()
    if mine.guess is None:
        await tell(s, user, f"{user.name} уже сделал(а) догадку. Теперь твоя очередь", "agent", "Угадать")
    return await agent_view(s, user)


async def tick() -> None:
    """В воскресенье зовём обоих угадывать. Безопасно вызывать часто."""
    try:
        async with Session() as s:
            if datetime.now(TZ).hour < 11:
                return
            q = select(AgentRound).where(AgentRound.end_date <= today(), AgentRound.closed_at.is_(None), AgentRound.called.is_(False))
            for r in (await s.execute(q)).scalars().all():
                r.called = True
                await s.commit()                 # сначала помечаем, потом шлём
                if phase(r, today()) != "guess":
                    continue
                for uid in (await s.execute(select(AgentTask.user_id).where(AgentTask.round_id == r.id))).scalars().all():
                    await notify(uid, "Неделя агентов закончилась. Угадай, какое задание было у второго", button="Угадать", tab="agent")
    except Exception:
        log.exception("tick игр не удался")
