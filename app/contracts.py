"""Договоры: челленджи между двумя, со штрафами по лесенке и наградой.

Участник воздерживается от чего-то, контролёр следит. Срыв записывает сам участник
(штраф по лесенке) или контролёр, если поймал (скрытый срыв — штраф вдвое больше).
Штраф оплачивается в течение суток и уходит в общую копилку. Через сутки без оплаты бот напоминает,
в конце срока бот подводит итог. Проверки (напоминания и итог) делает tick(): его зовёт cron,
фоновый цикл внутри приложения и сама вкладка при открытии.
"""
import hmac
import logging
from datetime import date, datetime, timedelta

from fastapi import APIRouter, Depends, Header, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from . import config
from .auth import paired_user
from .bot import notify
from .db import Contract, ContractBreach, Deposit, Goal, SentLog, Session, User, get_session
from .pet import TZ, utcnow

log = logging.getLogger("contracts")
router = APIRouter(prefix="/api/contracts")
cron_router = APIRouter()

BIG = 1_000_000_000
CHEER_DAYS = (7, 14, 30, 60, 90, 100, 180, 365)   # круглые серии, на которых Кулик радуется


def today() -> date:
    return datetime.now(TZ).date()


def money(n: int) -> str:
    return f"{n:,}".replace(",", " ") + " ₸"


def lines(text: str) -> list[str]:
    return [x.strip() for x in (text or "").splitlines() if x.strip()]


def fine_for(c: Contract, n: int, hidden: bool) -> int:
    """n-й срыв: старт × множитель^(n−1); скрытый срыв — ещё × hidden_mult."""
    amount = c.fine_start * (max(c.fine_mult, 1) ** (n - 1))
    if hidden:
        amount *= max(c.hidden_mult, 1)
    return min(amount, BIG)


async def breaches_of(s: AsyncSession, cid: int) -> list[ContractBreach]:
    return (await s.execute(select(ContractBreach).where(ContractBreach.contract_id == cid)
                            .order_by(ContractBreach.n))).scalars().all()


def state_of(c: Contract, br: list[ContractBreach], d: date) -> str:
    if d < c.start_date:
        return "upcoming"
    if d > c.end_date or c.closed_at:
        return "failed" if br else "done"
    return "active"


def clean_days(c: Contract, br: list[ContractBreach], d: date) -> int:
    ref = max([c.start_date] + [b.day for b in br])
    return max(0, (min(d, c.end_date) - ref).days)


async def peek_goal(s: AsyncSession, c: Contract) -> Goal | None:
    """Куда идут штрафы: только та цель, которую выбрали сами (и она не закрыта). Сами ничего не угадываем."""
    if not c.goal_id:
        return None
    g = await s.get(Goal, c.goal_id)
    if g and g.couple_id == c.couple_id and not g.closed_at:
        return g
    return None


async def resolve_destination(s: AsyncSession, c: Contract, user: User, goal_id: int | None, new_title: str | None,
                              new_target: int | None) -> Goal:
    """Выбранная цель или новая, созданная прямо здесь. Запоминаем её в договоре."""
    if new_title and new_title.strip():
        g = Goal(couple_id=c.couple_id, title=new_title.strip()[:200], target=new_target or 100_000, emoji="")
        s.add(g)
        await s.flush()
    elif goal_id:
        g = await s.get(Goal, goal_id)
        if not g or g.couple_id != c.couple_id:
            raise HTTPException(400, "Такой цели в копилке нет")
        if g.closed_at:
            raise HTTPException(400, "Эта цель закрыта, выбери другую")
    else:
        raise HTTPException(400, "Выбери, в какую копилку пойдут штрафы")
    c.goal_id = g.id
    return g


def breach_out(b: ContractBreach, c: Contract, names: dict, now: datetime) -> dict:
    left = None
    if not b.paid_at:
        left = int((b.at + timedelta(hours=c.pay_hours) - now).total_seconds() // 60)
    return {"id": b.id, "n": b.n, "day": b.day.isoformat(), "by": names.get(b.by_user, "?"),
            "hidden": b.hidden, "amount": b.amount, "paid": bool(b.paid_at),
            "paid_at": b.paid_at.isoformat() if b.paid_at else None, "pay_left_min": left}


async def contract_out(s: AsyncSession, c: Contract, user: User, names: dict) -> dict:
    d, now = today(), utcnow()
    br = await breaches_of(s, c.id)
    st = state_of(c, br, d)
    total = (c.end_date - c.start_date).days + 1
    day_no = min(max((d - c.start_date).days + 1, 0), total)
    paid = sum(b.amount for b in br if b.paid_at)
    fines = sum(b.amount for b in br)
    reward = "burned" if br else ("earned" if st == "done" else "in_game")
    goal = await peek_goal(s, c)
    n_next = len(br) + 1
    role = "participant" if user.id == c.participant_id else "controller" if user.id == c.controller_id else None
    active = st == "active"
    return {
        "id": c.id, "title": c.title, "state": st, "role": role,
        "participant": names.get(c.participant_id, "?"), "controller": names.get(c.controller_id, "?"),
        "start": c.start_date.isoformat(), "end": c.end_date.isoformat(), "total_days": total, "day_no": day_no,
        "days_left": max(0, (c.end_date - d).days) if d <= c.end_date else 0,
        "clean_days": clean_days(c, br, d) if st != "upcoming" else 0,
        "forbidden": lines(c.forbidden), "allowed": lines(c.allowed), "rule": c.rule,
        "fine_start": c.fine_start, "fine_mult": c.fine_mult, "hidden_mult": c.hidden_mult, "pay_hours": c.pay_hours,
        "fines_total": fines, "fines_paid": paid, "fines_unpaid": fines - paid,
        "reward": {"text": c.reward, "state": reward},
        "goal": goal.title if goal else None, "goal_id": goal.id if goal else None,
        "next_fine": {"self": fine_for(c, n_next, False), "caught": fine_for(c, n_next, True)},
        "can_breach": active and role == "participant",
        "can_catch": active and role == "controller",
        "can_delete": role == "controller" or (not br and user.id == c.created_by),
        "breaches": [breach_out(b, c, names, now) for b in reversed(br)],
    }


# ---------------------------------------------------------------- API
class ContractIn(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    participant_id: int
    start: date
    end: date
    forbidden: str = Field("", max_length=1500)
    allowed: str = Field("", max_length=1500)
    rule: str = Field("", max_length=300)
    fine_start: int = Field(gt=0, le=BIG)
    fine_mult: int = Field(2, ge=1, le=10)
    reward: str = Field("", max_length=200)
    goal_id: int | None = None


class DestIn(BaseModel):
    goal_id: int | None = None
    new_title: str | None = Field(None, max_length=200)
    new_target: int | None = Field(None, gt=0, le=BIG)


async def couple_users(s: AsyncSession, couple_id: int) -> dict[int, User]:
    rows = (await s.execute(select(User).where(User.couple_id == couple_id))).scalars().all()
    return {u.id: u for u in rows}


async def get_contract(s: AsyncSession, cid: int, user: User) -> Contract:
    c = await s.get(Contract, cid)
    if not c or c.couple_id != user.couple_id:
        raise HTTPException(404, "Договор не найден")
    return c


@router.get("")
async def contracts_list(user: User = Depends(paired_user), s: AsyncSession = Depends(get_session)):
    await tick(user.couple_id)
    users = await couple_users(s, user.couple_id)
    names = {i: u.name for i, u in users.items()}
    rows = (await s.execute(select(Contract).where(Contract.couple_id == user.couple_id)
                            .order_by(Contract.id.desc()))).scalars().all()
    out = [await contract_out(s, c, user, names) for c in rows]
    order = {"active": 0, "upcoming": 1, "failed": 2, "done": 2}
    out.sort(key=lambda x: order[x["state"]])
    goals = (await s.execute(select(Goal).where(Goal.couple_id == user.couple_id, Goal.closed_at.is_(None))
                            .order_by(Goal.id))).scalars().all()
    return {"contracts": out, "goals": [{"id": g.id, "title": g.title} for g in goals],
            "me": {"id": user.id, "name": user.name},
            "members": [{"id": i, "name": u.name} for i, u in users.items()]}


@router.post("")
async def contracts_create(body: ContractIn, user: User = Depends(paired_user), s: AsyncSession = Depends(get_session)):
    users = await couple_users(s, user.couple_id)
    if body.participant_id not in users or len(users) < 2:
        raise HTTPException(400, "Участник должен быть из вашей пары")
    if body.end < body.start:
        raise HTTPException(400, "Конец срока раньше начала")
    if (body.end - body.start).days > 800:
        raise HTTPException(400, "Слишком длинный срок")
    title = body.title.strip()
    if not title:
        raise HTTPException(422, "Название не может быть пустым")
    controller = next(i for i in users if i != body.participant_id)
    if body.goal_id is not None:
        g = await s.get(Goal, body.goal_id)
        if not g or g.couple_id != user.couple_id or g.closed_at:
            raise HTTPException(400, "Такой открытой цели в копилке нет")
    c = Contract(couple_id=user.couple_id, title=title, participant_id=body.participant_id, controller_id=controller,
                 created_by=user.id, start_date=body.start, end_date=body.end, forbidden=body.forbidden.strip(),
                 allowed=body.allowed.strip(), rule=body.rule.strip(), fine_start=body.fine_start,
                 fine_mult=body.fine_mult, reward=body.reward.strip(), goal_id=body.goal_id)
    s.add(c)
    await s.commit()
    other = users[controller] if user.id != controller else users[body.participant_id]
    await notify(other.id, f"{user.name} создал(а) договор «{c.title}».\nУчастник: {users[c.participant_id].name}, "
                           f"контролёр: {users[c.controller_id].name}. Срок: {c.start_date:%d.%m.%Y} — {c.end_date:%d.%m.%Y}. "
                           f"Первый срыв — {money(c.fine_start)}.", button="Открыть договор", tab="contracts")
    return {"id": c.id}


@router.post("/first")
async def contracts_first(user: User = Depends(paired_user), s: AsyncSession = Depends(get_session)):
    """Первый договор «Без газировки до Рамадана»: участник — тот, кто нажал, контролёр — второй."""
    users = await couple_users(s, user.couple_id)
    if len(users) < 2:
        raise HTTPException(409, "Нужны оба в паре")
    exists = (await s.execute(select(Contract).where(Contract.couple_id == user.couple_id,
                                                     Contract.title == FIRST_TITLE))).scalars().first()
    if exists:
        return {"id": exists.id, "existed": True}
    controller = next(i for i in users if i != user.id)
    c = first_contract(user.couple_id, user.id, controller)
    s.add(c)
    if not await s.get(SentLog, FIRST_KEY):
        s.add(SentLog(key=FIRST_KEY))     # дальше автосоздание при запуске не нужно
    await s.commit()
    await notify(controller, f"{user.name} заключил(а) договор «{c.title}». Ты контролёр: следишь, ловишь на срывах и "
                             f"отмечаешь оплату штрафов. Срок: {c.start_date:%d.%m.%Y} — {c.end_date:%d.%m.%Y}.",
                 button="Открыть договор", tab="contracts")
    return {"id": c.id}


@router.post("/{cid}/breach")
async def contracts_breach(cid: int, user: User = Depends(paired_user), s: AsyncSession = Depends(get_session)):
    c = await get_contract(s, cid, user)
    br = await breaches_of(s, c.id)
    d = today()
    if state_of(c, br, d) != "active":
        raise HTTPException(400, "Договор сейчас не действует")
    if user.id == c.participant_id:
        hidden = False
    elif user.id == c.controller_id:
        hidden = True
    else:
        raise HTTPException(403)
    now = utcnow()
    if br and br[-1].by_user == user.id and (now - br[-1].at).total_seconds() < 120:
        raise HTTPException(429, "Срыв только что записан")   # защита от двойного нажатия
    n = len(br) + 1
    amount = fine_for(c, n, hidden)
    s.add(ContractBreach(contract_id=c.id, n=n, day=d, at=now, by_user=user.id, hidden=hidden, amount=amount))
    await s.commit()
    users = await couple_users(s, c.couple_id)
    part, ctrl = users[c.participant_id], users[c.controller_id]
    if hidden:
        await notify(part.id, f"{ctrl.name} поймал(а) тебя на срыве по договору «{c.title}».\n"
                              f"Срыв №{n}, скрытый срыв — штраф вдвое больше: {money(amount)}.\n"
                              f"Оплатить нужно в течение {c.pay_hours} ч.", button="Открыть договор", tab="contracts")
    else:
        await notify(ctrl.id, f"{part.name} сам(а) признался(лась) в срыве по договору «{c.title}».\n"
                              f"Срыв №{n}, штраф {money(amount)}. Оплата в течение {c.pay_hours} ч.",
                     button="Открыть договор", tab="contracts")
    names = {i: u.name for i, u in users.items()}
    return {"contract": await contract_out(s, c, user, names), "amount": amount, "hidden": hidden}


@router.post("/{cid}/goal")
async def contracts_set_goal(cid: int, body: DestIn, user: User = Depends(paired_user),
                             s: AsyncSession = Depends(get_session)):
    """Выбрать (или поменять) копилку, куда идут штрафы по договору."""
    c = await get_contract(s, cid, user)
    g = await resolve_destination(s, c, user, body.goal_id, body.new_title, body.new_target)
    await s.commit()
    users = await couple_users(s, c.couple_id)
    other = next((u for i, u in users.items() if i != user.id), None)
    if other:
        await notify(other.id, f"{user.name} выбрал(а), куда идут штрафы по договору «{c.title}»: «{g.title}».",
                     button="Открыть договор", tab="contracts")
    names = {i: u.name for i, u in users.items()}
    return {"contract": await contract_out(s, c, user, names)}


@router.post("/{cid}/breaches/{bid}/pay")
async def contracts_pay(cid: int, bid: int, body: DestIn | None = None, user: User = Depends(paired_user),
                        s: AsyncSession = Depends(get_session)):
    c = await get_contract(s, cid, user)
    b = await s.get(ContractBreach, bid)
    if not b or b.contract_id != c.id:
        raise HTTPException(404, "Срыв не найден")
    if b.paid_at:
        raise HTTPException(409, "Уже оплачено")
    g = await peek_goal(s, c)
    if not g:   # копилка ещё не выбрана (или цель закрыли) — выбираем сейчас, вместе с оплатой
        body = body or DestIn()
        g = await resolve_destination(s, c, user, body.goal_id, body.new_title, body.new_target)
    b.paid_at = utcnow()
    s.add(Deposit(goal_id=g.id, user_id=c.participant_id, amount=b.amount, note=f"штраф: {c.title}"))
    await s.commit()
    users = await couple_users(s, c.couple_id)
    other = next((u for i, u in users.items() if i != user.id), None)
    if other:
        await notify(other.id, f"Штраф по договору «{c.title}» оплачен: {money(b.amount)} добавлено в «{g.title}».",
                     button="Копилка", tab="goals")
    names = {i: u.name for i, u in users.items()}
    return {"contract": await contract_out(s, c, user, names)}


@router.delete("/{cid}/breaches/{bid}")
async def contracts_cancel_breach(cid: int, bid: int, user: User = Depends(paired_user),
                                  s: AsyncSession = Depends(get_session)):
    """Контролёр может отменить ошибочно записанный последний срыв, пока штраф не оплачен."""
    c = await get_contract(s, cid, user)
    if user.id != c.controller_id:
        raise HTTPException(403, "Отменить срыв может только контролёр")
    br = await breaches_of(s, c.id)
    b = br[-1] if br else None
    if not b or b.id != bid:
        raise HTTPException(400, "Можно отменить только последний срыв")
    if b.paid_at:
        raise HTTPException(409, "Штраф уже оплачен")
    await s.delete(b)
    await s.commit()
    users = await couple_users(s, c.couple_id)
    await notify(c.participant_id, f"{users[c.controller_id].name} отменил(а) срыв №{b.n} по договору «{c.title}». "
                                   f"Штраф {money(b.amount)} снят.", button="Открыть договор", tab="contracts")
    return {"ok": True}


@router.delete("/{cid}")
async def contracts_delete(cid: int, user: User = Depends(paired_user), s: AsyncSession = Depends(get_session)):
    c = await get_contract(s, cid, user)
    br = await breaches_of(s, c.id)
    if not (user.id == c.controller_id or (not br and user.id == c.created_by)):
        raise HTTPException(403, "Удалить договор со срывами может только контролёр")
    await s.execute(delete(ContractBreach).where(ContractBreach.contract_id == c.id))
    await s.delete(c)
    await s.commit()
    return {"ok": True}


# ------------------------------------------------- напоминания и итоги
def summary_text(c: Contract, br: list[ContractBreach], goal_title: str, names: dict) -> str:
    part = names.get(c.participant_id, "?")
    days = (c.end_date - c.start_date).days + 1
    if not br:
        text = (f"Договор «{c.title}» выполнен: {days} дн. без единого срыва, {part} молодец.\n"
                f"Штрафов нет, в копилку ничего не ушло.")
        if c.reward:
            text += f"\nНаграда заслужена: {c.reward}."
        return text
    paid = sum(b.amount for b in br if b.paid_at)
    unpaid = sum(b.amount for b in br if not b.paid_at)
    text = (f"Договор «{c.title}» завершён: срывов {len(br)}.\n"
            f"Штрафов на {money(sum(b.amount for b in br))}, в копилку{f' «{goal_title}»' if goal_title else ''} внесено {money(paid)}.")
    if unpaid:
        text += f"\nЕщё не оплачено: {money(unpaid)}."
    if c.reward:
        text += f"\nНаграда сгорела, ужина не будет: {c.reward}."
    return text


async def tick(couple_id: int | None = None) -> dict:
    """Напоминания о неоплаченных штрафах и итоги закончившихся договоров. Безопасно вызывать часто."""
    sent = {"reminders": 0, "summaries": 0}
    try:
        async with Session() as s:
            d, now = today(), utcnow()
            q = select(Contract)
            if couple_id:
                q = q.where(Contract.couple_id == couple_id)
            for c in (await s.execute(q)).scalars().all():
                users = await couple_users(s, c.couple_id)
                names = {i: u.name for i, u in users.items()}
                br = await breaches_of(s, c.id)
                # итог: срок закончился, а мы ещё не подводили итог
                if d > c.end_date and not c.closed_at:
                    c.closed_at = now
                    await s.commit()                     # сначала помечаем, потом шлём: повторов не будет
                    goal = await peek_goal(s, c)
                    text = summary_text(c, br, goal.title if goal else "", names)
                    for uid in (c.participant_id, c.controller_id):
                        await notify(uid, text, button="Открыть договор", tab="contracts")
                    sent["summaries"] += 1
                # напоминание: штраф висит дольше pay_hours, и повтор не чаще раза в сутки
                for b in br:
                    if b.paid_at:
                        continue
                    if now - b.at < timedelta(hours=c.pay_hours):
                        continue
                    if b.reminded_at and now - b.reminded_at < timedelta(hours=24):
                        continue
                    b.reminded_at = now
                    await s.commit()
                    hours = int((now - b.at).total_seconds() // 3600)
                    await notify(c.participant_id, f"Штраф {money(b.amount)} по договору «{c.title}» не оплачен уже {hours} ч. "
                                                   f"Внеси его в копилку и отметь оплату в приложении.",
                                 button="Отметить оплату", tab="contracts")
                    await notify(c.controller_id, f"{names.get(c.participant_id, '?')} всё ещё не оплатил(а) штраф "
                                                  f"{money(b.amount)} по договору «{c.title}».", button="Открыть договор", tab="contracts")
                    sent["reminders"] += 1
    except Exception:
        log.exception("tick договоров не удался")
    return sent


@cron_router.api_route("/cron/contracts", methods=["GET", "POST"])
async def contracts_cron(key: str = "", x_cron_key: str | None = Header(default=None)):
    if not config.CRON_SECRET or not hmac.compare_digest(x_cron_key or key, config.CRON_SECRET):
        raise HTTPException(403)
    return {"ok": True, **await tick()}


# --------------------------------------------------------- питомец
async def pet_hint(s: AsyncSession, couple_id: int) -> tuple[str, str] | None:
    """Как Кулик реагирует на договоры: грустит в день срыва, радуется на круглых сериях."""
    d = today()
    rows = (await s.execute(select(Contract).where(Contract.couple_id == couple_id))).scalars().all()
    cheer = None
    for c in rows:
        br = await breaches_of(s, c.id)
        if state_of(c, br, d) != "active":
            continue
        name = (await s.get(User, c.participant_id)).name
        if any(b.day == d for b in br):
            return "sad", f"Грустит: {name} сегодня сорвался"
        n = clean_days(c, br, d)
        if n in CHEER_DAYS and not cheer:
            cheer = ("cheer", f"Радуется: {name} уже {n} дн. без срыва")
    return cheer


# -------------------------------------------------- первый договор
FIRST_KEY = "seed:contract:soda:v1"
FIRST_TITLE = "Без газировки до Рамадана"


def first_contract(couple_id: int, participant_id: int, controller_id: int) -> Contract:
    return Contract(
        couple_id=couple_id, title=FIRST_TITLE, participant_id=participant_id,
        controller_id=controller_id, created_by=participant_id,
        start_date=date(2026, 12, 11), end_date=date(2027, 2, 8),
        forbidden="Любая газировка, включая Zero и энергетики\nСладкие чаи, в том числе холодные в бутылках\nЛимонады",
        allowed="Вода\nГазированная вода без сахара и вкусов\nОбычный чай\nСахзам",
        rule="Срыв — даже один глоток запрещённого напитка",
        fine_start=5000, fine_mult=2, hidden_mult=2, pay_hours=24,
        reward="Ужин в «Жижиг Галнаш»")


async def seed_first() -> None:
    """Создаём первый договор «Без газировки до Рамадана» один раз (участник — Арлан, контролёр — Настя)."""
    try:
        async with Session() as s:
            if await s.get(SentLog, FIRST_KEY):
                return
            users = (await s.execute(select(User).where(User.couple_id.is_not(None)))).scalars().all()
            by_couple: dict[int, list[User]] = {}
            for u in users:
                by_couple.setdefault(u.couple_id, []).append(u)
            done = False
            for couple_id, members in by_couple.items():
                if len(members) != 2:
                    continue
                arlan = next((m for m in members if m.name.strip().lower().startswith(("арлан", "arlan"))), None)
                if not arlan:
                    log.warning("Первый договор не создан: не нашёл участника по имени Арлан")
                    continue
                other = next(m for m in members if m.id != arlan.id)
                exists = (await s.execute(select(Contract).where(Contract.couple_id == couple_id,
                                                                 Contract.title == FIRST_TITLE))).first()
                if exists:
                    done = True
                    continue
                done = True
                s.add(first_contract(couple_id, arlan.id, other.id))
            if done:                      # метку ставим, только если договор есть: иначе попробуем при следующем запуске
                s.add(SentLog(key=FIRST_KEY))
            await s.commit()
    except Exception:
        log.exception("Не удалось создать первый договор")
