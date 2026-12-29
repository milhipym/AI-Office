"""경로와 환경 설정. 인증키 값은 어디에도 출력하지 않는다."""
import json
import os
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WEB = ROOT / "web"

HOST = "127.0.0.1"


def load_env(path=None):
    """.env 파일을 읽어 환경변수에 넣는다(이미 있는 값은 건드리지 않음)."""
    p = Path(path) if path else ROOT / ".env"
    if not p.exists():
        return
    for line in p.read_text(encoding="utf-8-sig").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        k = k.strip()
        if k.startswith("export "):
            k = k[7:].strip()
        os.environ.setdefault(k, v.strip().strip('"').strip("'"))


def port():
    return int(os.environ.get("MYDART_PORT") or 8800)


def data_dir():
    d = Path(os.environ.get("MYDART_DATA_DIR") or ROOT / "data")
    d.mkdir(parents=True, exist_ok=True)
    return d


def api_key():
    return (os.environ.get("DART_API_KEY") or "").strip()


def dart_base():
    return (os.environ.get("DART_BASE_URL") or "https://opendart.fss.or.kr").rstrip("/")


def price_urls():
    """주가 주소 목록. {code} {start} {end} {count} 자리를 채워 쓴다."""
    custom = os.environ.get("MYDART_PRICE_URL")
    if custom:
        return [custom]
    return [
        "https://api.finance.naver.com/siseJson.naver?symbol={code}&requestType=1"
        "&startTime={start}&endTime={end}&timeframe=week",
        "https://fchart.stock.naver.com/sise.nhn?symbol={code}&timeframe=week"
        "&count={count}&requestType=0",
    ]


def briefing_model():
    return os.environ.get("MYDART_BRIEFING_MODEL") or "claude-sonnet-5-6"


def watchlist():
    p = Path(os.environ.get("MYDART_WATCHLIST") or ROOT / "watchlist.json")
    items = json.loads(p.read_text(encoding="utf-8-sig"))
    out = []
    for it in items:
        code = str(it["stock_code"]).strip().zfill(6)
        out.append({"name": it["name"].strip(), "code": code})
    return out
