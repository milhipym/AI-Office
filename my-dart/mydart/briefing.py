"""실적 브리핑: 숫자는 앱이 계산한 값을 그대로 쓰고, AI에게는 뉴스에서 이유를 찾는 일만 시킨다.

이 PC에 로그인된 claude 명령(claude -p)을 불러 쓴다. 결과는 data/briefing에 저장하고
그 분기의 보고서가 새로 나올 때만 다시 만든다.
"""
import html
import ipaddress
import json
import os
import re
import shlex
import shutil
import socket
import subprocess
import tempfile
import threading
import urllib.error
import urllib.parse
import urllib.request

from . import config, store
from .analysis import change, fmt_won, waterfall
from .refresh import now_iso

_jobs = {}
_jobs_lock = threading.Lock()
_one_at_a_time = threading.Semaphore(1)

BANNED = re.compile(r"매수|매도|사라|사세요|팔아|파세요|오를\s*것|내릴\s*것|목표\s*주가|투자\s*의견")


def cache_name(code, q):
    return f"briefing/{code}_{q}.json"


def claude_cmd():
    custom = os.environ.get("CLAUDE_BIN")
    if custom:
        return shlex.split(custom)
    exe = shutil.which("claude")
    return [exe] if exe else None


def build_prompt(name, code, cur, prev, before, release):
    c = cur["values"]
    p = prev["values"] if prev else {}
    lines = []
    for m, label in (("revenue", "매출"), ("op", "영업이익"), ("net", "순이익")):
        lines.append(f"- {label}: {fmt_won(c.get(m))} (작년 같은 분기 {fmt_won(p.get(m))}, "
                     f"{change(c.get(m), p.get(m))[0]})")
    wf = waterfall(cur, prev)
    if wf.get("ok"):
        lines.append(f"- 영업이익률: {wf['margin0'] * 100:.1f}% → {wf['margin1'] * 100:.1f}%")
        lines.append("- 영업이익이 달라진 내역: " + ", ".join(
            f"{s['label']} {fmt_won(s['value'], sign=True)}" for s in wf["steps"]))
    if before:
        b = before["values"]
        lines.append(f"- 직전 분기와 비교: 매출 {change(c.get('revenue'), b.get('revenue'))[0]}, "
                     f"영업이익 {change(c.get('op'), b.get('op'))[0]}")
    since = release or cur.get("filed") or ""
    return f"""너는 한국 상장사의 분기 실적 기사를 찾아, 이익이 왜 달라졌는지 쉬운 말로 풀어 주는 조수야.

[회사] {name} (종목코드 {code})
[분기] {cur['year']}년 {cur['quarter']}분기 · 연결 기준
[실적 발표일] {since or '모름'}

[숫자 — 앱이 DART 공시로 계산해 둔 값이야. 다시 계산하지 말고, 다른 숫자로 바꾸지도 마]
{chr(10).join(lines)}

[할 일]
웹 검색으로 이 분기 실적을 다룬 기사를 찾아서, 영업이익이 작년 같은 분기와 왜 달라졌는지 이유를 2~4개 골라 줘.
그리고 다음 분기에 지켜볼 것을 하나 골라 줘.

[꼭 지켜]
- 기사는 이 분기 실적이 나온 뒤({since or '실적 발표일'} 이후)에 쓰인 글만 써.
- 고른 기사는 직접 열어서 링크가 정말 열리는지, 네가 쓴 날짜와 숫자가 그 글에 있는지 확인해. 원문과 다르면 빼.
- 확인된 이유가 하나도 없으면 지어내지 말고 not_found를 true로 해.
- 기사 문장을 베끼지 말고 한 문장으로 짧게 풀어 써. 전문 용어는 풀어서.
- 사라, 팔아라, 오를 것 같다 같은 말은 하지 마.
- 이익을 늘린 이유는 direction을 "up", 줄인 이유는 "down"으로 해.

[출력] 설명 없이 아래 JSON 하나만.
{{"not_found": false,
 "reasons": [{{"direction": "up", "text": "한 문장", "outlet": "매체 이름", "date": "YYYY-MM-DD", "url": "https://..."}}],
 "next": {{"text": "한 문장", "outlet": "매체 이름", "date": "YYYY-MM-DD", "url": "https://..."}}}}
"""


def run_claude(prompt):
    cmd = claude_cmd()
    if not cmd:
        raise RuntimeError("이 PC에서 claude 명령을 찾지 못했어요. Claude Code를 설치하고 로그인해 주세요.")
    args = cmd + ["-p", "--model", config.briefing_model(), "--output-format", "json",
                  "--tools", "WebSearch,WebFetch", "--allowedTools", "WebSearch,WebFetch",
                  "--no-session-persistence", "--strict-mcp-config"]
    kw = {}
    if os.name == "nt":  # 까만 명령 창이 뜨지 않게
        kw["creationflags"] = subprocess.CREATE_NO_WINDOW
    with tempfile.TemporaryDirectory() as tmp:
        try:
            r = subprocess.run(args, input=prompt, capture_output=True, text=True,
                               encoding="utf-8", errors="replace", timeout=600, cwd=tmp, **kw)
        except subprocess.TimeoutExpired:
            raise RuntimeError("뉴스를 찾는 데 10분이 넘게 걸려 멈췄어요.")
    out = (r.stdout or "").strip()
    try:
        jo = json.loads(out)
    except ValueError:
        raise RuntimeError("claude 명령이 답을 주지 않았어요. 터미널에서 claude에 로그인돼 있는지 확인해 주세요.")
    if jo.get("is_error"):
        raise RuntimeError(f"claude 명령 오류: {str(jo.get('result') or '')[:200]}")
    return str(jo.get("result") or "")


def parse_answer(text):
    a, b = text.find("{"), text.rfind("}")
    if a < 0 or b <= a:
        raise RuntimeError("AI 답을 읽지 못했어요.")
    try:
        return json.loads(text[a:b + 1])
    except ValueError:
        raise RuntimeError("AI 답을 읽지 못했어요.")


def _public(url):
    u = urllib.parse.urlparse(url)
    if u.scheme not in ("http", "https") or not u.hostname:
        return False
    if os.environ.get("MYDART_ALLOW_LOCAL_LINKS"):
        return True
    host = u.hostname
    if host == "localhost":
        return False
    try:
        return ipaddress.ip_address(host).is_global
    except ValueError:
        return True


def _date_forms(d):
    y, m, dd = d[:4], d[5:7], d[8:10]
    return {f"{y}-{m}-{dd}", f"{y}.{m}.{dd}", f"{y}/{m}/{dd}", f"{y}{m}{dd}",
            f"{y}. {int(m)}. {int(dd)}", f"{y}.{int(m)}.{int(dd)}", f"{y}. {m}. {dd}",
            f"{y}년 {int(m)}월 {int(dd)}일", f"{y}년{int(m)}월{int(dd)}일"}


def check_link(url, text, date):
    """'ok' 원문에서 날짜·숫자 확인 / 'unverified' 앱이 열어 보지 못함 / 'drop' 죽은 링크거나 원문과 다름"""
    if not _public(url):
        return "drop"
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0", "Accept-Language": "ko"})
        with urllib.request.urlopen(req, timeout=12) as r:
            raw = r.read(3_000_000)
    except urllib.error.HTTPError as e:
        return "drop" if e.code in (404, 410) else "unverified"
    except urllib.error.URLError as e:
        return "drop" if isinstance(e.reason, socket.gaierror) else "unverified"
    except Exception:
        return "unverified"
    page = None
    for enc in ("utf-8", "euc-kr"):
        try:
            page = raw.decode(enc)
            break
        except UnicodeDecodeError:
            continue
    if page is None:
        return "unverified"
    plain = html.unescape(re.sub(r"<[^>]+>", " ", page))
    if date and not any(f in page for f in _date_forms(date)):
        return "drop"
    for num in re.findall(r"\d[\d,]*(?:\.\d+)?", text or ""):
        if len(num.replace(",", "")) < 2:
            continue
        if num not in plain and num.replace(",", "") not in plain.replace(",", ""):
            return "drop"
    return "ok"


def clean(answer, since):
    """AI 답에서 규칙에 맞는 것만 남긴다."""
    def item(it):
        if not isinstance(it, dict):
            return None
        text = str(it.get("text") or "").strip()
        url = str(it.get("url") or "").strip()
        date = str(it.get("date") or "").strip()[:10]
        if not text or not url or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", date):
            return None
        if since and date < since:       # 실적이 나오기 전의 글
            return None
        if BANNED.search(text):
            return None
        state = check_link(url, text, date)
        if state == "drop":
            return None
        return {"text": text[:200], "outlet": str(it.get("outlet") or "").strip()[:30], "date": date,
                "url": url, "verified": state == "ok",
                "direction": "down" if it.get("direction") == "down" else "up"}

    raw = answer.get("reasons") if isinstance(answer.get("reasons"), list) else []
    reasons = [r for r in (item(x) for x in raw[:6]) if r][:4]
    nxt = item(answer.get("next")) if answer.get("next") else None
    return {"reasons": reasons, "next": nxt, "dropped": len(raw) - len(reasons),
            "not_found": not reasons}


def get(code, q, rcept_no):
    """저장된 브리핑 또는 진행 상태."""
    with _jobs_lock:
        job = _jobs.get((code, q))
        if job and job["status"] == "running":
            return {"status": "running", "started": job["started"]}
    saved = store.load_json(cache_name(code, q), None)
    if saved and saved.get("rcept_no") == rcept_no:
        return {"status": "done", **saved}
    if job and job["status"] == "error":
        return {"status": "error", "error": job["error"]}
    return {"status": "none"}


def start(name, code, cur, prev, before, release, force=False):
    q = cur["id"]
    with _jobs_lock:
        job = _jobs.get((code, q))
        if job and job["status"] == "running":
            return
        if not force:
            saved = store.load_json(cache_name(code, q), None)
            if saved and saved.get("rcept_no") == cur.get("rcept_no"):
                return
        _jobs[(code, q)] = {"status": "running", "started": now_iso()}

    def work():
        try:
            with _one_at_a_time:
                answer = parse_answer(run_claude(build_prompt(name, code, cur, prev, before, release)))
                result = clean(answer, release or cur.get("filed") or "")
            result.update({"rcept_no": cur.get("rcept_no", ""), "made": now_iso(),
                           "model": config.briefing_model()})
            store.save_json(cache_name(code, q), result)
            with _jobs_lock:
                _jobs[(code, q)] = {"status": "done"}
        except Exception as e:
            with _jobs_lock:
                _jobs[(code, q)] = {"status": "error", "error": str(e)}

    threading.Thread(target=work, daemon=True).start()
