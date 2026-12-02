"""Достаёт из static/app.js гардероб и «письмо в зубах» (headWear, neckWear, SWEATER, LETTER_SVG)
в static/kulik-preview-extras.js — чтобы превью новой таксы показывало их ровно как приложение.
Запуск: python3 tools/kulik_preview_extras.py"""
import re
from pathlib import Path

root = Path(__file__).resolve().parent.parent
src = (root / "static/app.js").read_text(encoding="utf-8")


def block(start: str) -> str:
    i = src.index(start)
    # до следующей строки верхнего уровня (function / const / комментарий-раздел)
    m = re.compile(r"\n(?=function |const |/\* ---|// )").search(src, i + len(start))
    return src[i:m.start() if m else len(src)].rstrip() + "\n"


parts = [block("function headWear("), block("function neckWear("), block("const SWEATER ="), block("const LETTER_SVG =")]
out = "/* Сгенерировано tools/kulik_preview_extras.py из static/app.js — только для превью. */\n" + "\n".join(parts)
(root / "static/kulik-preview-extras.js").write_text(out, encoding="utf-8")
print("ok", len(out))
