"""네이버 증권 주간 종가(키 필요 없음)."""
import re
import urllib.request

from . import config


def _fetch(url):
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=20) as r:
        raw = r.read()
    for enc in ("utf-8", "euc-kr"):
        try:
            return raw.decode(enc)
        except UnicodeDecodeError:
            continue
    return raw.decode("utf-8", "replace")


def parse(text):
    """두 가지 응답 형식을 모두 읽는다 -> [[YYYY-MM-DD, 종가], ...]"""
    out = {}
    # siseJson: ["20240105", 시가, 고가, 저가, 종가, 거래량, ...]
    for m in re.finditer(r'\[\s*"?(\d{8})"?\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)', text):
        out[m.group(1)] = float(m.group(5))
    # fchart: <item data="20240105|시가|고가|저가|종가|거래량" />
    for m in re.finditer(r'data="(\d{8})\|[^|]*\|[^|]*\|[^|]*\|([\d.]+)\|', text):
        out[m.group(1)] = float(m.group(2))
    return [[f"{d[:4]}-{d[4:6]}-{d[6:]}", int(v) if v == int(v) else v] for d, v in sorted(out.items()) if v > 0]


def weekly(code, start, end):
    """start, end: YYYY-MM-DD. 실패하면 빈 목록과 이유를 돌려준다."""
    s, e = start.replace("-", ""), end.replace("-", "")
    weeks = max(20, (int(e[:4]) - int(s[:4]) + 1) * 53)
    why = ""
    for tpl in config.price_urls():
        try:
            rows = parse(_fetch(tpl.format(code=code, start=s, end=e, count=weeks)))
            rows = [r for r in rows if start <= r[0] <= end]
            if rows:
                return rows, ""
            why = "주가 응답에 데이터가 없음"
        except Exception as ex:
            why = f"주가를 받지 못함 ({type(ex).__name__})"
    return [], why
