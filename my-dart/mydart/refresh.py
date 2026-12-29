"""새 보고서가 나왔는지 확인하고, 나온 회사만 다시 받아 data 폴더에 저장한다."""
import datetime as dt
import os
import re

from . import config, prices, store
from .dart import DartClient, DartError
from .quarters import build, prev_q, qid, quarter_end

SHOW = 12       # 화면에 쓰는 분기 수(3년)
NEED = SHOW + 1  # 첫 분기의 누적 차이를 구하려고 한 분기 더 받는다
KEEP = ("sj_div", "account_id", "account_nm", "thstrm_amount", "thstrm_add_amount",
        "frmtrm_amount", "frmtrm_q_amount", "frmtrm_add_amount", "ord", "rcept_no")
REGULAR = re.compile(r"(사업보고서|반기보고서|분기보고서)\s*\((\d{4})\.(\d{2})\)")


def today():
    s = os.environ.get("MYDART_TODAY")
    return dt.date.fromisoformat(s) if s else dt.date.today()


def now_iso():
    return dt.datetime.now().strftime("%Y-%m-%dT%H:%M:%S")


def candidates(day, n=4):
    """보고서가 나왔을 수 있는 분기(끝난 지 20일 넘은 분기), 최신순."""
    y, q = day.year, (day.month - 1) // 3 + 1
    out = []
    for i in range(8):
        yy, qq = prev_q(y, q, i)
        if dt.date.fromisoformat(quarter_end(yy, qq)) + dt.timedelta(days=20) <= day:
            out.append((yy, qq))
        if len(out) >= n:
            break
    return out


def _fetch_raw(client, corp, code, y, q):
    rows = client.financials(corp, y, q)
    keep = None
    if rows:
        keep = [{k: r.get(k) for k in KEEP} for r in rows if r.get("sj_div") in ("IS", "CIS", "BS", "CF")]
    store.save_json(store.raw_path(code, y, q), {"fetched": now_iso(), "rows": keep})
    return keep


def _raw(code, y, q):
    return store.load_json(store.raw_path(code, y, q), None)


def _rcept(raw):
    rows = (raw or {}).get("rows") or []
    return str(rows[0].get("rcept_no") or "") if rows else ""


def _ymd(d):
    return d.strftime("%Y%m%d")


def _release_quarter(day):
    """잠정실적 공시일 -> 그 실적의 분기(공시일 직전에 끝난 분기). 80일 넘게 지났으면 None."""
    y, q = prev_q(day.year, (day.month - 1) // 3 + 1, 1)
    end = dt.date.fromisoformat(quarter_end(y, q))
    return (y, q) if (day - end).days <= 80 else None


def refresh_company(client, code, meta, full=False):
    """회사 하나를 확인한다. (분기 목록, 새로 받은 보고서가 있었는지)를 돌려준다."""
    corp = meta["corp_code"]
    day = today()
    changed = False

    latest = None
    for (y, q) in candidates(day):
        raw = _raw(code, y, q)
        if raw and raw.get("rows") and not full:
            latest = (y, q)
            break
        rows = _fetch_raw(client, corp, code, y, q)
        if rows:
            changed = True
            latest = (y, q)
            break
    if not latest:
        raise DartError("최근 1년 안의 연결 재무제표를 찾지 못했어요. 연결 재무제표가 없는 회사일 수 있어요.")

    window = [prev_q(latest[0], latest[1], i) for i in range(NEED - 1, -1, -1)]
    for (y, q) in window:
        if (y, q) == latest:
            continue
        raw = _raw(code, y, q)
        stale_empty = raw is not None and not raw.get("rows") and raw.get("fetched", "")[:10] != day.isoformat()
        if raw is None or full or stale_empty:
            if _fetch_raw(client, corp, code, y, q):
                changed = True

    # 정정 보고서와 잠정실적 공시일 확인(실패해도 숫자에는 지장 없음)
    since = meta.get("list_checked")
    first = dt.date.fromisoformat(quarter_end(*window[0]))
    bgn = max(first, dt.date.fromisoformat(since) - dt.timedelta(days=7)) if since else first
    try:
        in_window = set(window)
        for f in client.filings(corp, _ymd(bgn), _ymd(day), "A"):
            m = REGULAR.search(f.get("report_nm") or "")
            if not m:
                continue
            kind, yy, mm = m.group(1), int(m.group(2)), m.group(3)
            qq = 4 if kind == "사업보고서" else 2 if kind == "반기보고서" else (1 if mm == "03" else 3)
            if (yy, qq) in in_window and str(f.get("rcept_no") or "") > _rcept(_raw(code, yy, qq)):
                if _fetch_raw(client, corp, code, yy, qq):
                    changed = True
        releases = meta.setdefault("releases", {})
        for f in client.filings(corp, _ymd(bgn), _ymd(day), "I"):
            nm = f.get("report_nm") or ""
            d = str(f.get("rcept_dt") or "")
            if "잠정" in nm and "실적" in nm and "자회사" not in nm and len(d) == 8:
                rd = dt.date(int(d[:4]), int(d[4:6]), int(d[6:]))
                yq = _release_quarter(rd)
                if yq:
                    k = qid(*yq)
                    if k not in releases or rd.isoformat() < releases[k]:
                        releases[k] = rd.isoformat()
        meta["list_checked"] = day.isoformat()
        meta["list_note"] = ""
    except DartError as e:
        meta["list_note"] = f"공시 목록 확인 실패: {e}"

    reports = {yq: (_raw(code, *yq) or {}).get("rows") for yq in window}
    quarters = build(reports, window[-SHOW:])
    meta["latest"] = qid(*latest)

    pr = store.load_json(f"prices/{code}.json", {})
    if full or pr.get("fetched", "")[:10] != day.isoformat() or not pr.get("rows"):
        start = quarter_end(*window[1])
        rows, why = prices.weekly(code, start, day.isoformat())
        if rows or not pr.get("rows"):
            store.save_json(f"prices/{code}.json", {"fetched": now_iso(), "rows": rows, "note": why})
    return quarters, changed


def refresh_all(status=None, full=False):
    """관심 기업 전부를 확인한다. status(dict)가 있으면 진행 상황을 적는다."""
    def say(msg):
        if status is not None:
            status["message"] = msg

    key = config.api_key()
    if not key:
        raise DartError("인증키가 없어요. .env 파일에 DART_API_KEY를 넣어 주세요.")
    client = DartClient(key, config.dart_base())
    watch = config.watchlist()
    meta = store.load_json("meta.json", {})
    allq = store.load_quarters()

    if any(not meta.get(c["code"], {}).get("corp_code") for c in watch):
        say("회사 고유번호 확인 중")
        codes = client.corp_codes()
        for c in watch:
            m = meta.setdefault(c["code"], {})
            hit = codes.get(c["code"])
            if hit:
                m["corp_code"] = hit["corp_code"]
            else:
                m["error"] = "DART에서 이 종목코드를 찾지 못했어요."

    changed_codes = []
    for i, c in enumerate(watch, 1):
        code = c["code"]
        m = meta.setdefault(code, {})
        m["name"] = c["name"]
        if not m.get("corp_code"):
            continue
        say(f"{c['name']} 확인 중 ({i}/{len(watch)})")
        try:
            quarters, changed = refresh_company(client, code, m, full=full)
            allq[code] = quarters
            m["error"] = ""
            m["checked"] = now_iso()
            if changed:
                changed_codes.append(code)
        except DartError as e:
            m["error"] = str(e)
        store.save_json("meta.json", meta)

    names = {c["code"]: c["name"] for c in watch}
    try:
        store.save_quarters({c["code"]: allq[c["code"]] for c in watch if c["code"] in allq}, names)
    except PermissionError:
        raise DartError(f"{store.CSV_NAME} 파일이 엑셀 같은 다른 프로그램에서 열려 있어 저장하지 못했어요. 닫고 다시 열어 주세요.")
    store.save_json("meta.json", meta)
    return changed_codes
