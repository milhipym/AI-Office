"""MY DART — 내 관심 기업 분기 실적 대시보드.

    python app.py            대시보드 켜기 (http://127.0.0.1:8800)
    python app.py fetch      숫자만 받아 data 폴더에 저장하고 표로 보여주기
    python app.py fetch --full   저장해 둔 보고서도 전부 다시 받기
"""
import argparse
import json
import logging
import os
import sys
import threading
import time
import urllib.parse
import urllib.request
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from mydart import analysis, briefing, config, refresh, store
from mydart.dart import DartError

log = logging.getLogger("mydart")

STATIC = {
    "/": ("index.html", "text/html; charset=utf-8"),
    "/static/style.css": ("style.css", "text/css; charset=utf-8"),
    "/static/app.js": ("app.js", "application/javascript; charset=utf-8"),
}
RECHECK_SECONDS = 600        # 화면을 열 때 새 보고서를 확인하되, 10분 안에는 다시 묻지 않는다
BYE_GRACE = 25               # 브라우저를 닫은 뒤 이만큼 기다렸다 끈다(새로고침과 구별)
SILENT_LIMIT = 3 * 60 * 60   # 신호가 3시간 없으면 끈다(잠든 탭과 구별하려 넉넉히)
NEVER_OPENED = 10 * 60

state = {
    "refresh": {"running": False, "message": "", "error": "", "checked": "", "version": 0},
    "last_refresh": 0.0, "last_beat": 0.0, "bye_at": 0.0, "started": time.time(), "seen": False,
}
lock = threading.Lock()


def do_refresh(full=False):
    r = state["refresh"]
    with lock:
        if r["running"]:
            return
        r.update(running=True, message="새 보고서 확인 중", error="")
    try:
        refresh.refresh_all(r, full=full)
        r["checked"] = refresh.now_iso()
    except DartError as e:
        r["error"] = str(e)
    except Exception as e:
        log.exception("refresh failed")
        r["error"] = f"새로고침 중 오류가 났어요 ({type(e).__name__})"
    finally:
        state["last_refresh"] = time.time()
        r["version"] += 1
        r.update(running=False, message="")


def maybe_refresh(force=False):
    if not config.api_key() or state["refresh"]["running"]:
        return
    if force or time.time() - state["last_refresh"] > RECHECK_SECONDS:
        threading.Thread(target=do_refresh, daemon=True).start()


def by_id(quarters, y, q):
    return next((r for r in quarters if r["year"] == y and r["quarter"] == q), None)


def company_payload(code):
    watch = {c["code"]: c["name"] for c in config.watchlist()}
    if code not in watch:
        return None
    quarters = store.load_quarters().get(code, [])[-refresh.SHOW:]
    meta = store.load_json("meta.json", {}).get(code, {})
    pr = store.load_json(f"prices/{code}.json", {})
    for r in quarters:
        r["waterfall"] = analysis.waterfall(r, by_id(quarters, r["year"] - 1, r["quarter"]))
    return {
        "name": watch[code], "code": code, "quarters": quarters,
        "selectable": [r["id"] for r in quarters[-8:]],
        "releases": meta.get("releases", {}), "checked": meta.get("checked", ""),
        "error": meta.get("error", ""), "note": meta.get("list_note", ""),
        "prices": pr.get("rows", []), "price_note": pr.get("note", ""),
    }


def briefing_context(code, q):
    data = company_payload(code)
    if not data:
        return None
    qs = data["quarters"]
    cur = next((r for r in qs if r["id"] == q), None)
    if not cur or q not in data["selectable"]:
        return None
    i = qs.index(cur)
    return {"name": data["name"], "cur": cur, "prev": by_id(qs, cur["year"] - 1, cur["quarter"]),
            "before": qs[i - 1] if i > 0 else None, "release": data["releases"].get(q, "")}


class Handler(BaseHTTPRequestHandler):
    server_version = "MyDart"

    def log_message(self, fmt, *args):
        log.debug("%s " + fmt, self.address_string(), *args)

    def _send(self, code, body, ctype):
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _json(self, obj, code=200):
        self._send(code, json.dumps(obj, ensure_ascii=False).encode("utf-8"), "application/json; charset=utf-8")

    def _local(self):
        host = (self.headers.get("Host") or "").split(":")[0]
        return host in ("127.0.0.1", "localhost")

    def do_GET(self):
        if not self._local():
            return self._json({"error": "forbidden"}, 403)
        u = urllib.parse.urlparse(self.path)
        qs = urllib.parse.parse_qs(u.query)
        if u.path in STATIC:
            name, ctype = STATIC[u.path]
            return self._send(200, (config.WEB / name).read_bytes(), ctype)
        if u.path == "/api/ping":
            return self._json({"app": "mydart"})
        if u.path == "/api/state":
            if "peek" not in qs:
                maybe_refresh()
            meta = store.load_json("meta.json", {})
            return self._json({
                "app": "mydart", "key": bool(config.api_key()), "refresh": state["refresh"],
                "companies": [{"name": c["name"], "code": c["code"],
                               "latest": meta.get(c["code"], {}).get("latest", ""),
                               "error": meta.get(c["code"], {}).get("error", "")}
                              for c in config.watchlist()],
            })
        if u.path == "/api/company":
            data = company_payload((qs.get("code") or [""])[0])
            return self._json(data) if data else self._json({"error": "not found"}, 404)
        if u.path == "/api/briefing":
            code, q = (qs.get("code") or [""])[0], (qs.get("q") or [""])[0]
            ctx = briefing_context(code, q)
            if not ctx:
                return self._json({"error": "not found"}, 404)
            return self._json(briefing.get(code, q, ctx["cur"].get("rcept_no", "")))
        self._json({"error": "not found"}, 404)

    def do_POST(self):
        # 다른 웹사이트가 이 PC의 앱을 몰래 부르지 못하게 전용 헤더를 요구한다
        if not self._local() or self.headers.get("X-MyDart") != "1":
            return self._json({"error": "forbidden"}, 403)
        u = urllib.parse.urlparse(self.path)
        qs = urllib.parse.parse_qs(u.query)
        if u.path == "/api/heartbeat":
            state["last_beat"] = time.time()
            state["seen"] = True
            return self._json({"ok": True})
        if u.path == "/api/bye":
            state["bye_at"] = time.time()
            return self._json({"ok": True})
        if u.path == "/api/refresh":
            maybe_refresh(force=True)
            return self._json({"ok": True})
        if u.path == "/api/briefing":
            code, q = (qs.get("code") or [""])[0], (qs.get("q") or [""])[0]
            ctx = briefing_context(code, q)
            if not ctx:
                return self._json({"error": "not found"}, 404)
            briefing.start(ctx["name"], code, ctx["cur"], ctx["prev"], ctx["before"], ctx["release"],
                           force="force" in qs)
            return self._json(briefing.get(code, q, ctx["cur"].get("rcept_no", "")))
        self._json({"error": "not found"}, 404)


def watchdog(server):
    while True:
        time.sleep(2)
        now = time.time()
        closed = state["bye_at"] and now - state["bye_at"] > BYE_GRACE and state["last_beat"] < state["bye_at"]
        silent = state["seen"] and now - state["last_beat"] > SILENT_LIMIT
        unused = not state["seen"] and now - state["started"] > NEVER_OPENED
        if closed or silent or unused:
            log.info("no browser, shutting down")
            server.shutdown()
            return


def already_running(url):
    try:
        with urllib.request.urlopen(url + "/api/ping", timeout=2) as r:
            return json.loads(r.read()).get("app") == "mydart"
    except Exception:
        return False


def alert(msg):
    print(msg)
    if os.name == "nt" and sys.stdout is None:  # 창 없이 켰을 때는 알림 창으로
        import ctypes
        ctypes.windll.user32.MessageBoxW(0, msg, "MY DART", 0x10)


def serve(open_browser=True, autoexit=True):
    url = f"http://{config.HOST}:{config.port()}"
    if already_running(url):  # 이미 켜져 있으면 새로 켜지 않고 화면만 연다
        if open_browser:
            webbrowser.open(url)
        return 0
    try:
        server = ThreadingHTTPServer((config.HOST, config.port()), Handler)
    except OSError:
        alert(f"{config.port()}번 포트를 다른 프로그램이 쓰고 있어 켜지 못했어요.")
        return 1
    server.daemon_threads = True
    if autoexit:
        threading.Thread(target=watchdog, args=(server,), daemon=True).start()
    maybe_refresh()
    if open_browser:
        webbrowser.open(url)
    print(f"MY DART: {url}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    server.server_close()
    return 0


def fetch(full=False):
    status = {}
    try:
        refresh.refresh_all(status, full=full)
    except DartError as e:
        print(e)
        return 1
    meta = store.load_json("meta.json", {})
    allq = store.load_quarters()
    for c in config.watchlist():
        print(f"\n■ {c['name']} ({c['code']})")
        if meta.get(c["code"], {}).get("error"):
            print("  " + meta[c["code"]]["error"])
            continue
        print(f"  {'분기':<6}" + "".join(f"{h:>9}" for h in ("매출", "매출원가", "판관비", "영업이익", "세전이익", "순이익")))
        for r in allq.get(c["code"], []):
            v = r["values"]
            print(f"  {r['id']:<8}" + "".join(
                f"{analysis.fmt_won(v[m]):>12}" for m in ("revenue", "cogs", "sga", "op", "pretax", "net")))
        for r in allq.get(c["code"], []):
            for n in r["notes"]:
                print(f"  · {r['id']} {n}")
    print(f"\n저장: {config.data_dir() / store.CSV_NAME}")
    return 0


def main(argv=None):
    config.load_env()
    ap = argparse.ArgumentParser(description="MY DART")
    ap.add_argument("command", nargs="?", default="serve", choices=["serve", "fetch"])
    ap.add_argument("--full", action="store_true", help="저장해 둔 보고서도 전부 다시 받기")
    ap.add_argument("--no-browser", action="store_true", help="브라우저를 자동으로 열지 않기")
    ap.add_argument("--no-autoexit", action="store_true", help="브라우저를 닫아도 끄지 않기")
    a = ap.parse_args(argv)
    logging.basicConfig(filename=str(config.data_dir() / "app.log"), level=logging.INFO,
                        format="%(asctime)s %(levelname)s %(message)s", encoding="utf-8")
    if a.command == "fetch":
        return fetch(full=a.full)
    return serve(open_browser=not a.no_browser, autoexit=not a.no_autoexit)


if __name__ == "__main__":
    sys.exit(main())
