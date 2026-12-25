import asyncio
import hashlib
import hmac
import logging
from contextlib import asynccontextmanager

from aiogram.types import Update
from fastapi import FastAPI, Header, HTTPException, Request
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from . import config
from .api import router
from .reminders import router as reminders_router
from .pet import router as pet_router
from .notes import router as notes_router
from .house import router as house_router
from .kulik import router as kulik_router
from .contracts import router as contracts_router, cron_router as contracts_cron_router, seed_first, tick as contracts_tick
from .play import router as play_router, tick as play_tick
from .bot import bot, dp, setup_bot
from .db import init_db

logging.basicConfig(level=logging.INFO)
log = logging.getLogger("main")
STATIC = config.BASE_DIR / "static"

WEBHOOK_PATH = "/tg/webhook"
# секрет выводится из токена, чтобы не заводить ещё одну переменную
WEBHOOK_SECRET = hashlib.sha256(f"webhook:{config.BOT_TOKEN}".encode()).hexdigest()[:48]


KEEPALIVE_EVERY = 9 * 60          # Render free засыпает после 15 минут без входящих запросов
KEEPALIVE_HOURS = range(7, 24)    # ночью пусть спит: так бесплатных часов Render хватает с запасом


async def keepalive() -> None:
    """Пинг своего же адреса. Надёжно держит сервис только внешний пинг (cron-job.org на /health
    каждые 10 минут): Render не всегда считает запросы «от себя к себе» входящими."""
    import aiohttp
    from datetime import datetime
    from zoneinfo import ZoneInfo
    tz = ZoneInfo(config.TIMEZONE)
    url = f"{config.WEBAPP_URL}/health"
    async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=20)) as http:
        while True:
            await asyncio.sleep(KEEPALIVE_EVERY)
            if datetime.now(tz).hour not in KEEPALIVE_HOURS:
                continue
            try:
                async with http.get(url) as r:
                    log.info("keepalive %s", r.status)
            except Exception as e:  # сеть моргнула — попробуем в следующий раз
                log.warning("keepalive не удался: %s", e)


async def contracts_loop() -> None:
    """Раз в полчаса: напоминания о неоплаченных штрафах и итоги договоров (пока сервис не спит)."""
    while True:
        await asyncio.sleep(30 * 60)
        try:
            await contracts_tick()
            await play_tick()
        except Exception as e:
            log.warning("contracts_tick: %s", e)


ready = asyncio.Event()           # база подключена и миграции прошли
READY_WAIT = 40                   # сколько запрос ждёт базу, прежде чем ответить 503


async def forever(name: str, step) -> None:
    """Повторяем шаг запуска, пока не получится: сбой базы или Telegram не должен ронять сервер."""
    delay = 2
    while True:
        try:
            await step()
            log.info("Запуск: %s — готово", name)
            return
        except Exception as e:
            log.warning("Запуск: %s не удалось (%s: %s), повтор через %s с", name, type(e).__name__, e, delay)
            await asyncio.sleep(delay)
            delay = min(delay * 2, 60)


async def start_db() -> None:
    await init_db()
    ready.set()
    try:
        await seed_first()
    except Exception as e:   # первый договор можно заключить и кнопкой
        log.warning("seed_first: %s", e)


async def start_webhook() -> None:
    await setup_bot()
    await bot.set_webhook(f"{config.WEBAPP_URL}{WEBHOOK_PATH}", secret_token=WEBHOOK_SECRET,
                          allowed_updates=dp.resolve_used_update_types(), drop_pending_updates=False)


async def start_polling() -> None:
    await ready.wait()
    await setup_bot()
    await bot.delete_webhook()
    await dp.start_polling(bot, handle_signals=False)


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Порт открываем сразу, база и Telegram подключаются в фоне: иначе Render держит свою заставку
    webhook = config.BOT_MODE == "webhook"
    if bot and webhook and not config.WEBAPP_URL:
        raise RuntimeError("Для webhook нужен WEBAPP_URL")
    tasks = [asyncio.create_task(forever("база", start_db)), asyncio.create_task(contracts_loop())]
    if webhook and config.WEBAPP_URL:
        tasks.append(asyncio.create_task(keepalive()))
    if bot:
        tasks.append(asyncio.create_task(forever("бот", start_webhook if webhook else start_polling)))
    else:
        log.warning("BOT_TOKEN не задан — бот не запущен (режим разработки)")
    yield
    for t in tasks:
        t.cancel()
    await asyncio.gather(*tasks, return_exceptions=True)
    if bot:
        await bot.session.close()


app = FastAPI(title=config.APP_TITLE, lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)


@app.middleware("http")
async def wait_for_db(request: Request, call_next):
    if not ready.is_set() and request.url.path.startswith(("/api/", "/cron/", "/tg/")):
        try:
            await asyncio.wait_for(ready.wait(), READY_WAIT)
        except asyncio.TimeoutError:
            return JSONResponse({"detail": "Сервер просыпается"}, status_code=503, headers={"Retry-After": "5"})
    return await call_next(request)


@app.middleware("http")
async def security_headers(request: Request, call_next):
    resp = await call_next(request)
    resp.headers.setdefault("X-Content-Type-Options", "nosniff")
    resp.headers.setdefault("Referrer-Policy", "no-referrer")
    return resp

app.include_router(router)
app.include_router(reminders_router)
app.include_router(pet_router)
app.include_router(notes_router)
app.include_router(house_router)
app.include_router(kulik_router)
app.include_router(contracts_router)
app.include_router(contracts_cron_router)
app.include_router(play_router)
app.mount("/static", StaticFiles(directory=STATIC), name="static")


@app.post(WEBHOOK_PATH)
async def telegram_webhook(request: Request, x_telegram_bot_api_secret_token: str | None = Header(default=None)):
    if not bot or not hmac.compare_digest(x_telegram_bot_api_secret_token or "", WEBHOOK_SECRET):
        raise HTTPException(403)
    update = Update.model_validate(await request.json(), context={"bot": bot})
    await dp.feed_update(bot, update)
    return {"ok": True}


@app.api_route("/", methods=["GET", "HEAD"])
async def index():
    return FileResponse(STATIC / "index.html", headers={"Cache-Control": "no-cache"})


@app.api_route("/health", methods=["GET", "HEAD"])
async def health():
    return {"ok": True}
