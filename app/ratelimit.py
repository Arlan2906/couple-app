"""Простейший лимит попыток в памяти процесса: защита кода приглашения от перебора."""
import time

_fails: dict[int, list[float]] = {}
LIMIT, WINDOW = 8, 3600  # 8 неудачных попыток в час на пользователя


def blocked(uid: int) -> bool:
    now = time.time()
    recent = [t for t in _fails.get(uid, []) if now - t < WINDOW]
    _fails[uid] = recent
    return len(recent) >= LIMIT


def fail(uid: int) -> None:
    _fails.setdefault(uid, []).append(time.time())
    if len(_fails) > 2000:  # не даём словарю расти бесконечно
        for k in list(_fails)[:500]:
            _fails.pop(k, None)
