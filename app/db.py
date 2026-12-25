import logging
from datetime import date, datetime

from sqlalchemy import (BigInteger, Boolean, Date, DateTime, Float, ForeignKey, Integer,
                        String, Text, UniqueConstraint, func, inspect, text)
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column

from .config import BASE_DIR, DATABASE_URL, DB_SSL

log = logging.getLogger("db")

if DATABASE_URL.startswith("sqlite"):
    (BASE_DIR / "data").mkdir(exist_ok=True)
    engine = create_async_engine(DATABASE_URL, echo=False)
else:
    # pool_pre_ping: Neon засыпает и рвёт соединения — проверяем перед использованием
    engine = create_async_engine(DATABASE_URL, echo=False, pool_pre_ping=True, pool_recycle=240,
                                 connect_args={"ssl": True} if DB_SSL else {})
Session = async_sessionmaker(engine, expire_on_commit=False)


class Base(DeclarativeBase):
    pass


class Couple(Base):
    __tablename__ = "couples"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    code: Mapped[str] = mapped_column(String(16), unique=True, index=True)
    started_on: Mapped[date | None] = mapped_column(Date, nullable=True)
    started_time: Mapped[str | None] = mapped_column(String(5), nullable=True)  # "HH:MM" по Алматы
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())


class User(Base):
    __tablename__ = "users"
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)  # Telegram user id
    name: Mapped[str] = mapped_column(String(128))
    couple_id: Mapped[int | None] = mapped_column(ForeignKey("couples.id"), nullable=True)
    pet_seen_level: Mapped[int | None] = mapped_column(Integer, default=0, nullable=True)  # до какого уровня видел праздник
    carry_seen_id: Mapped[int | None] = mapped_column(Integer, default=0, nullable=True)   # последнее прочитанное письмо от Кулика


class Moment(Base):
    """Таймлайн «Мы»"""
    __tablename__ = "moments"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    couple_id: Mapped[int] = mapped_column(ForeignKey("couples.id"), index=True)
    author_id: Mapped[int] = mapped_column(BigInteger)
    title: Mapped[str] = mapped_column(String(200))
    text: Mapped[str] = mapped_column(Text, default="")
    happened_on: Mapped[date] = mapped_column(Date)
    photo_file_id: Mapped[str | None] = mapped_column(String(256), nullable=True)
    scene: Mapped[str | None] = mapped_column(String(16), nullable=True)  # сцена в мультике: walk | movie | …


class Wish(Base):
    __tablename__ = "wishes"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    couple_id: Mapped[int] = mapped_column(ForeignKey("couples.id"), index=True)
    owner_id: Mapped[int] = mapped_column(BigInteger)
    title: Mapped[str] = mapped_column(String(200))
    link: Mapped[str] = mapped_column(String(500), default="")
    price: Mapped[int | None] = mapped_column(Integer, nullable=True)
    reserved_by: Mapped[int | None] = mapped_column(BigInteger, nullable=True)
    received: Mapped[bool] = mapped_column(Boolean, default=False)


class Mood(Base):
    __tablename__ = "moods"
    __table_args__ = (UniqueConstraint("user_id", "day"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    couple_id: Mapped[int] = mapped_column(ForeignKey("couples.id"), index=True)
    user_id: Mapped[int] = mapped_column(BigInteger)
    day: Mapped[date] = mapped_column(Date)
    emoji: Mapped[str] = mapped_column(String(16))
    note: Mapped[str] = mapped_column(String(300), default="")
    reaction: Mapped[str | None] = mapped_column(String(16), nullable=True)  # ответ партнёра: hug | call | soon


class Goal(Base):
    """Копилка"""
    __tablename__ = "goals"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    couple_id: Mapped[int] = mapped_column(ForeignKey("couples.id"), index=True)
    title: Mapped[str] = mapped_column(String(200))
    emoji: Mapped[str] = mapped_column(String(16), default="💰")
    target: Mapped[int] = mapped_column(Integer)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
    closed_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)  # цель закрыта (уже достигли / не актуальна)


class Deposit(Base):
    __tablename__ = "deposits"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    goal_id: Mapped[int] = mapped_column(ForeignKey("goals.id", ondelete="CASCADE"), index=True)
    user_id: Mapped[int] = mapped_column(BigInteger)
    amount: Mapped[int] = mapped_column(Integer)  # может быть отрицательным — «сняли»
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
    note: Mapped[str | None] = mapped_column(String(200), nullable=True)  # например «штраф: <договор>»


class BucketItem(Base):
    __tablename__ = "bucket_items"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    couple_id: Mapped[int] = mapped_column(ForeignKey("couples.id"), index=True)
    author_id: Mapped[int] = mapped_column(BigInteger)
    title: Mapped[str] = mapped_column(String(200))
    done: Mapped[bool] = mapped_column(Boolean, default=False)
    done_on: Mapped[date | None] = mapped_column(Date, nullable=True)
    photo_file_id: Mapped[str | None] = mapped_column(String(256), nullable=True)


class Pet(Base):
    """Общий питомец пары (тамагочи)"""
    __tablename__ = "pets"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    couple_id: Mapped[int] = mapped_column(ForeignKey("couples.id"), unique=True, index=True)
    kind: Mapped[str] = mapped_column(String(16))
    name: Mapped[str] = mapped_column(String(40))
    food: Mapped[float] = mapped_column(Float, default=80)   # сытость 0..100
    joy: Mapped[float] = mapped_column(Float, default=80)    # радость 0..100
    xp: Mapped[int] = mapped_column(Integer, default=0)
    updated_at: Mapped[datetime] = mapped_column(DateTime)   # когда последний раз пересчитывали убывание (UTC)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
    outfit_head: Mapped[str | None] = mapped_column(String(16), nullable=True)
    outfit_neck: Mapped[str | None] = mapped_column(String(16), nullable=True)


class PetLevel(Base):
    """Когда питомец достиг уровня — для альбома «Как рос»"""
    __tablename__ = "pet_levels"
    __table_args__ = (UniqueConstraint("pet_id", "level"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    pet_id: Mapped[int] = mapped_column(ForeignKey("pets.id", ondelete="CASCADE"), index=True)
    level: Mapped[int] = mapped_column(Integer)
    at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)


class PetAction(Base):
    """Кто когда кормил/гладил — для перезарядки кнопок и ленты"""
    __tablename__ = "pet_actions"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    pet_id: Mapped[int] = mapped_column(ForeignKey("pets.id", ondelete="CASCADE"), index=True)
    user_id: Mapped[int] = mapped_column(BigInteger)
    action: Mapped[str] = mapped_column(String(24))
    at: Mapped[datetime] = mapped_column(DateTime)


class Note(Base):
    """«Несказанное» — личные записки партнёру"""
    __tablename__ = "notes"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    couple_id: Mapped[int] = mapped_column(ForeignKey("couples.id"), index=True)
    author_id: Mapped[int] = mapped_column(BigInteger)
    recipient_id: Mapped[int] = mapped_column(BigInteger, index=True)
    kind: Mapped[str] = mapped_column(String(16))          # thanks | worry | talk | other
    text: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime)
    read_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    reaction: Mapped[str | None] = mapped_column(String(16), nullable=True)  # hug | talk | thanks | kiss | handshake


class PetUnlock(Base):
    """Что уже открыто в доме питомца (чтобы сообщать только о новом)"""
    __tablename__ = "pet_unlocks"
    __table_args__ = (UniqueConstraint("pet_id", "item_id"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    pet_id: Mapped[int] = mapped_column(ForeignKey("pets.id", ondelete="CASCADE"), index=True)
    item_id: Mapped[str] = mapped_column(String(32))
    created_at: Mapped[datetime | None] = mapped_column(DateTime, server_default=func.now(), nullable=True)


class Contract(Base):
    """Договор-челлендж: участник воздерживается от чего-то, контролёр следит, за срывы — штраф в копилку"""
    __tablename__ = "contracts"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    couple_id: Mapped[int] = mapped_column(ForeignKey("couples.id"), index=True)
    title: Mapped[str] = mapped_column(String(200))
    participant_id: Mapped[int] = mapped_column(BigInteger)
    controller_id: Mapped[int] = mapped_column(BigInteger)
    created_by: Mapped[int] = mapped_column(BigInteger)
    start_date: Mapped[date] = mapped_column(Date)
    end_date: Mapped[date] = mapped_column(Date)
    forbidden: Mapped[str] = mapped_column(Text, default="")      # по пункту на строку
    allowed: Mapped[str] = mapped_column(Text, default="")
    rule: Mapped[str] = mapped_column(String(300), default="")    # что считается срывом
    fine_start: Mapped[int] = mapped_column(Integer, default=5000)
    fine_mult: Mapped[int] = mapped_column(Integer, default=2)    # во сколько раз растёт штраф с каждым срывом
    hidden_mult: Mapped[int] = mapped_column(Integer, default=2)  # скрытый срыв (поймал контролёр) = штраф ×2
    pay_hours: Mapped[int] = mapped_column(Integer, default=24)   # сколько часов даётся на оплату
    reward: Mapped[str] = mapped_column(String(200), default="")
    goal_id: Mapped[int | None] = mapped_column(Integer, nullable=True)  # цель в копилке, куда идут штрафы
    closed_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)  # когда подвели итог
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())


class ContractBreach(Base):
    __tablename__ = "contract_breaches"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    contract_id: Mapped[int] = mapped_column(ForeignKey("contracts.id", ondelete="CASCADE"), index=True)
    n: Mapped[int] = mapped_column(Integer)                       # какой по счёту срыв
    day: Mapped[date] = mapped_column(Date)                       # день срыва по местному времени
    at: Mapped[datetime] = mapped_column(DateTime)                # UTC
    by_user: Mapped[int] = mapped_column(BigInteger)              # кто записал
    hidden: Mapped[bool] = mapped_column(Boolean, default=False)  # True — поймал контролёр
    amount: Mapped[int] = mapped_column(Integer)
    paid_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    reminded_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)


class Hideout(Base):
    """«Спрятано на смене»: вещь, которую один спрятал для другого"""
    __tablename__ = "hideouts"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    couple_id: Mapped[int] = mapped_column(ForeignKey("couples.id"), index=True)
    author_id: Mapped[int] = mapped_column(BigInteger)
    what: Mapped[str] = mapped_column(String(120))
    place: Mapped[str] = mapped_column(String(200), default="")
    hints: Mapped[str] = mapped_column(Text)                      # JSON-список подсказок
    created_at: Mapped[datetime] = mapped_column(DateTime)
    asked_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)  # второй просит ещё подсказку
    found_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    photo_file_id: Mapped[str | None] = mapped_column(String(256), nullable=True)


class AgentRound(Base):
    """«Двойной агент»: одна неделя. Пока end_date пустой — это приглашение"""
    __tablename__ = "agent_rounds"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    couple_id: Mapped[int] = mapped_column(ForeignKey("couples.id"), index=True)
    invited_by: Mapped[int] = mapped_column(BigInteger)
    created_at: Mapped[datetime] = mapped_column(DateTime)
    end_date: Mapped[date | None] = mapped_column(Date, nullable=True)   # воскресенье, когда угадываем
    called: Mapped[bool] = mapped_column(Boolean, default=False)         # позвали угадывать
    closed_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)


class AgentTask(Base):
    __tablename__ = "agent_tasks"
    __table_args__ = (UniqueConstraint("round_id", "user_id"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    round_id: Mapped[int] = mapped_column(ForeignKey("agent_rounds.id", ondelete="CASCADE"), index=True)
    user_id: Mapped[int] = mapped_column(BigInteger)              # чьё задание
    text: Mapped[str] = mapped_column(String(140))
    swaps: Mapped[int] = mapped_column(Integer, default=0)
    done: Mapped[bool] = mapped_column(Boolean, default=False)
    refused: Mapped[bool] = mapped_column(Boolean, default=False)
    guess: Mapped[str | None] = mapped_column(String(140), nullable=True)  # догадка второго


class SideStatus(Base):
    """«На своей стороне»: что человеку сейчас нужно. Одна строка на человека, без истории"""
    __tablename__ = "side_statuses"
    user_id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=False)
    couple_id: Mapped[int] = mapped_column(ForeignKey("couples.id"), index=True)
    text: Mapped[str] = mapped_column(String(80))
    set_at: Mapped[datetime] = mapped_column(DateTime)


class SentLog(Base):
    """Какие рассылки уже ушли (защита от повторного запуска cron)"""
    __tablename__ = "sent_log"
    key: Mapped[str] = mapped_column(String(64), primary_key=True)
    sent_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())


def _literal(value, dialect: str) -> str | None:
    if isinstance(value, bool):
        return ("TRUE" if value else "FALSE") if dialect == "postgresql" else ("1" if value else "0")
    if isinstance(value, (int, float)):
        return str(value)
    if isinstance(value, str):
        return "'" + value.replace("'", "''") + "'"
    return None


def _add_missing_columns(conn) -> None:
    """create_all не меняет уже существующие таблицы. Когда в модели появляется новое поле,
    добавляем колонку сами — без ручного ALTER TABLE в консоли Neon."""
    insp = inspect(conn)
    dialect = conn.dialect.name
    for table in Base.metadata.sorted_tables:
        if not insp.has_table(table.name):
            continue
        have = {c["name"] for c in insp.get_columns(table.name)}
        for col in table.columns:
            if col.name in have:
                continue
            ddl = f'ALTER TABLE {table.name} ADD COLUMN {col.name} {col.type.compile(dialect=conn.dialect)}'
            if col.default is not None and getattr(col.default, "is_scalar", False):
                lit = _literal(col.default.arg, dialect)
                if lit is not None:
                    ddl += f" DEFAULT {lit}"
            elif col.server_default is not None and dialect == "postgresql":
                ddl += " DEFAULT CURRENT_TIMESTAMP"  # в SQLite нельзя добавить колонку с таким умолчанием
            conn.execute(text(ddl))
            log.info("Миграция: %s", ddl)


async def init_db() -> None:
    """Neon на бесплатном тарифе просыпается несколько секунд — пробуем подключиться несколько раз."""
    import asyncio
    for attempt in range(1, 6):
        try:
            async with engine.begin() as conn:
                await conn.run_sync(Base.metadata.create_all)
                await conn.run_sync(_add_missing_columns)
            return
        except Exception as e:
            if attempt == 5:
                raise
            log.warning("База пока недоступна (%s), попытка %s/5", e, attempt)
            await asyncio.sleep(3 * attempt)


async def get_session():
    async with Session() as s:
        yield s


__all__ = ["AsyncSession", "Session", "init_db", "get_session", "Couple", "User", "Moment",
           "Wish", "Mood", "Goal", "Deposit", "BucketItem", "SentLog", "Pet", "PetAction", "Note", "PetUnlock"]
