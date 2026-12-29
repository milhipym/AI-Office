"""검증용 모의 서버: OpenDART·네이버 주가·기사 페이지를 흉내 낸다.

실제 회사가 아니라 지어낸 회사 셋(가상전자, 가상조선, 가상포털)의 숫자만 돌려준다.
truth()가 정답이고, 앱이 보고서 형식에서 이 값을 되살려 내는지 테스트가 확인한다.
"""
import datetime as dt
import io
import json
import os
import threading
import urllib.parse
import zipfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

KEY = "TESTKEY"
COMPANIES = {
    "00900001": {"name": "가상전자", "stock": "900001"},
    "00900002": {"name": "가상조선", "stock": "900002"},
    "00900003": {"name": "가상포털", "stock": "900003"},
}
BN = 1_000_000_000
FILED = {1: (0, 5, 15), 2: (0, 8, 14), 3: (0, 11, 14), 4: (1, 3, 18)}
RELEASE = {1: (0, 4, 7), 2: (0, 7, 7), 3: (0, 10, 7), 4: (1, 1, 8)}
calls = {"fin": 0, "list": 0, "corp": 0}


def today():
    s = os.environ.get("MYDART_TODAY")
    return dt.date.fromisoformat(s) if s else dt.date.today()


def filed(y, q):
    dy, m, d = FILED[q]
    return dt.date(y + dy, m, d)


def released(y, q):
    dy, m, d = RELEASE[q]
    return dt.date(y + dy, m, d)


def truth(corp, y, q, vintage=None):
    """그 분기 석 달치 정답. vintage=그 숫자가 실린 보고서의 연도(고친 숫자 흉내)."""
    i = (y - 2020) * 4 + (q - 1)
    if corp == "00900001":      # 매출원가·판관비를 나눠 공시, 4분기마다 적자
        rev = (21000 + 150 * i + (0, 500, -300, 800)[q - 1]) * BN
        cogs = int(rev * (0.775 - 0.001 * i + (0.02 if q == 4 else 0)) / 1e6) * 1_000_000
        sga = int(rev * (0.19 + 0.0003 * i + (0.03 if q == 4 else 0)) / 1e6) * 1_000_000
        if (y, q) == (2025, 2) and vintage and vintage >= 2026:   # 2026년에 매출·원가를 같이 고침
            rev += 200 * BN
            cogs += 200 * BN
        op = rev - cogs - sga
        nonop = (100 - 30 * (i % 3)) * BN
    elif corp == "00900002":    # 영업이익에 기타영업수익이 끼어 있어 원가+판관비로는 안 맞음
        rev = (2500 + 80 * i) * BN
        cogs = int(rev * (1.07 - 0.006 * i) / 1e6) * 1_000_000
        sga = int(rev * 0.045 / 1e6) * 1_000_000
        op = rev - cogs - sga + 20 * BN
        nonop = -15 * BN
    else:                       # 영업수익·영업비용만 공시
        rev = (2400 + 60 * i) * BN
        op = int(rev * (0.12 + 0.004 * i) / 1e6) * 1_000_000
        cogs = sga = None
        nonop = (900 if (y, q) == (2026, 3) else 40) * BN
    pretax = op + nonop
    tax = int(pretax * 0.24) if pretax > 0 else 0
    return {"revenue": rev, "cogs": cogs, "sga": sga, "op": op, "pretax": pretax, "tax": tax,
            "net": pretax - tax, "inventory": int(rev * 0.4), "ocf": op + 300 * BN}


ACCOUNTS = {
    "00900001": [
        ("IS", "ifrs-full_Revenue", "수익(매출액)", "revenue"),
        ("IS", "ifrs-full_CostOfSales", "매출원가", "cogs"),
        ("IS", "dart_TotalSellingGeneralAdministrativeExpenses", "판매비와관리비", "sga"),
        ("IS", "dart_OperatingIncomeLoss", "영업이익(손실)", "op"),
        ("IS", "ifrs-full_ProfitLossBeforeTax", "법인세비용차감전순이익(손실)", "pretax"),
        ("IS", "ifrs-full_IncomeTaxExpenseContinuingOperations", "법인세비용", "tax"),
        ("IS", "ifrs-full_ProfitLoss", "당기순이익(손실)", "net"),
        ("CIS", "ifrs-full_ProfitLoss", "당기순이익(손실)", "net"),
    ],
    "00900002": [
        ("CIS", "ifrs-full_Revenue", "매출액", "revenue"),
        ("CIS", "ifrs-full_CostOfSales", "매출원가", "cogs"),
        ("CIS", "dart_TotalSellingGeneralAdministrativeExpenses", "판매비와관리비", "sga"),
        ("CIS", "dart_OperatingIncomeLoss", "영업이익(손실)", "op"),
        ("CIS", "ifrs-full_ProfitLossBeforeTax", "법인세비용차감전순이익", "pretax"),
        ("CIS", "ifrs-full_IncomeTaxExpenseContinuingOperations", "법인세비용(수익)", "tax"),
        ("CIS", "ifrs-full_ProfitLoss", "분기순이익", "net"),
    ],
    "00900003": [  # 표준계정 ID가 없어 이름으로 찾아야 하는 경우
        ("CIS", "-표준계정코드 미사용-", "영업수익", "revenue"),
        ("CIS", "-표준계정코드 미사용-", "영업비용", None),
        ("CIS", "-표준계정코드 미사용-", "Ⅲ. 영업이익", "op"),
        ("CIS", "-표준계정코드 미사용-", "법인세비용차감전 순이익", "pretax"),
        ("CIS", "-표준계정코드 미사용-", "법인세비용", "tax"),
        ("CIS", "-표준계정코드 미사용-", "연결분기순이익", "net"),
    ],
}


def report_rows(corp, y, q):
    if corp not in COMPANIES or filed(y, q) > today():
        return None
    rcept = f"{filed(y, q):%Y%m%d}{int(corp[-3:]):06d}"

    def cum(m, yy, upto, flow=True):
        vals = [truth(corp, yy, k, vintage=y)[m] for k in range(1, upto + 1)]
        return sum(vals) if flow else vals[-1]

    rows, n = [], 0

    def add(sj, aid, nm, **amounts):
        nonlocal n
        n += 1
        row = {"rcept_no": rcept, "reprt_code": {1: "11013", 2: "11012", 3: "11014", 4: "11011"}[q],
               "bsns_year": str(y), "corp_code": corp, "sj_div": sj, "account_id": aid, "account_nm": nm,
               "thstrm_amount": "", "thstrm_add_amount": "", "frmtrm_amount": "", "frmtrm_q_amount": "",
               "frmtrm_add_amount": "", "ord": str(n), "currency": "KRW"}
        row.update({k: ("" if v is None else str(v)) for k, v in amounts.items()})
        rows.append(row)

    for sj, aid, nm, m in ACCOUNTS[corp]:
        if m is None:   # 영업비용 = 영업수익 - 영업이익
            f = lambda yy, k: truth(corp, yy, k, y)["revenue"] - truth(corp, yy, k, y)["op"]
            c = lambda yy, upto: sum(f(yy, k) for k in range(1, upto + 1))
        else:
            f = lambda yy, k, m=m: truth(corp, yy, k, y)[m]
            c = lambda yy, upto, m=m: cum(m, yy, upto)
        if q == 4:
            add(sj, aid, nm, thstrm_amount=c(y, 4), frmtrm_amount=c(y - 1, 4))
        elif q == 1 and corp == "00900002":   # 1분기에 누적 칸이 비어 있는 보고서
            add(sj, aid, nm, thstrm_amount=f(y, 1), frmtrm_q_amount=f(y - 1, 1))
        else:
            add(sj, aid, nm, thstrm_amount=f(y, q), thstrm_add_amount=c(y, q),
                frmtrm_q_amount=f(y - 1, q), frmtrm_add_amount=c(y - 1, q))
        if m == "net":  # 헷갈리기 쉬운 줄: 지배기업 몫, 기타포괄손익
            add(sj, "ifrs-full_ProfitLossAttributableToOwnersOfParent", "지배기업 소유주지분", thstrm_amount=1)
    add("CIS", "ifrs-full_OtherComprehensiveIncome", "기타포괄손익", thstrm_amount=123)
    add("SCE", "ifrs-full_ProfitLoss", "당기순이익(손실)", thstrm_amount=999)
    add("BS", "ifrs-full_Inventories", "재고자산", thstrm_amount=cum("inventory", y, q, flow=False),
        frmtrm_amount=truth(corp, y - 1, 4)["inventory"])
    add("CF", "ifrs-full_CashFlowsFromUsedInOperatingActivities", "영업활동으로 인한 현금흐름",
        thstrm_amount=cum("ocf", y, q), frmtrm_amount=cum("ocf", y - 1, q))
    return rows


def filings(corp, bgn, end, kind):
    out = []
    for y in range(2021, today().year + 1):
        for q in (1, 2, 3, 4):
            if kind == "A":
                d = filed(y, q)
                nm = {1: f"분기보고서 ({y}.03)", 2: f"반기보고서 ({y}.06)", 3: f"분기보고서 ({y}.09)",
                      4: f"사업보고서 ({y}.12)"}[q]
                no = f"{d:%Y%m%d}{int(corp[-3:]):06d}"
            else:
                d = released(y, q)
                nm = "연결재무제표기준영업(잠정)실적(공정공시)"
                no = f"{d:%Y%m%d}8{int(corp[-3:]):05d}"
            if d <= today() and bgn <= f"{d:%Y%m%d}" <= end:
                out.append({"corp_code": corp, "corp_name": COMPANIES[corp]["name"], "report_nm": nm,
                            "rcept_no": no, "rcept_dt": f"{d:%Y%m%d}"})
                if kind == "I":   # 걸러져야 하는 자회사 공시
                    d2 = d + dt.timedelta(days=-3)
                    out.append({"corp_code": corp, "report_nm": "[자회사의 주요경영사항]영업(잠정)실적(공정공시)",
                                "rcept_no": f"{d2:%Y%m%d}900001", "rcept_dt": f"{d2:%Y%m%d}"})
    return out


def prices(code, start, end):
    """주간 종가(지어낸 값)."""
    rows = [["날짜", "시가", "고가", "저가", "종가", "거래량", "외국인소진율"]]
    d = dt.date(int(start[:4]), int(start[4:6]), int(start[6:]))
    d += dt.timedelta(days=(4 - d.weekday()) % 7)
    last = dt.date(int(end[:4]), int(end[4:6]), int(end[6:]))
    base = 60000 + int(code[-1]) * 30000
    k = 0
    while d <= last:
        wave = ((k * 37) % 23 - 11) * 400 + ((k * 13) % 7 - 3) * 900
        close = int(base * (1 + 0.004 * k) + wave) // 100 * 100
        rows.append([f"{d:%Y%m%d}", close - 500, close + 900, close - 1200, close, 1000000 + k, 30.1])
        d += dt.timedelta(days=7)
        k += 1
    return "[" + ",\n".join(json.dumps(r, ensure_ascii=False) for r in rows) + "]"


NEWS = {
    "/news/ok-up": "<html><head><meta property='article:published_time' content='2026-10-28T09:00:00'></head>"
                   "<body><h1>가상전자 3분기 실적</h1><p>프리미엄 제품이 15% 더 팔렸다.</p></body></html>",
    "/news/ok-down": "<html><body><p>입력 2026.10.28 물류비 부담이 커졌다.</p></body></html>",
    "/news/wrong-number": "<html><body><p>2026-10-29 기사. 판매가 12% 늘었다.</p></body></html>",
    "/news/next": "<html><body><p>2026년 10월 30일. 4분기에는 부품값을 지켜봐야 한다.</p></body></html>",
}


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def _send(self, body, ctype="application/json; charset=utf-8", code=200):
        if isinstance(body, (dict, list)):
            body = json.dumps(body, ensure_ascii=False)
        if isinstance(body, str):
            body = body.encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        u = urllib.parse.urlparse(self.path)
        q = {k: v[0] for k, v in urllib.parse.parse_qs(u.query).items()}
        if u.path in NEWS:
            return self._send(NEWS[u.path], "text/html; charset=utf-8")
        if u.path.startswith("/news/"):
            return self._send("없는 글", "text/plain; charset=utf-8", 404)
        if u.path == "/price":
            return self._send(prices(q["symbol"], q["startTime"], q["endTime"]), "text/plain; charset=utf-8")
        if not u.path.startswith("/api/"):
            return self._send("not found", "text/plain", 404)
        if q.get("crtfc_key") != KEY:
            return self._send({"status": "010", "message": "등록되지 않은 키입니다."})
        if u.path == "/api/corpCode.xml":
            calls["corp"] += 1
            xml = "<?xml version='1.0' encoding='UTF-8'?><result>" + "".join(
                f"<list><corp_code>{c}</corp_code><corp_name>{v['name']}</corp_name>"
                f"<stock_code>{v['stock']}</stock_code><modify_date>20260101</modify_date></list>"
                for c, v in COMPANIES.items()) + "<list><corp_code>00999999</corp_code><corp_name>비상장</corp_name>" \
                "<stock_code> </stock_code><modify_date>20260101</modify_date></list></result>"
            buf = io.BytesIO()
            with zipfile.ZipFile(buf, "w") as z:
                z.writestr("CORPCODE.xml", xml)
            return self._send(buf.getvalue(), "application/zip")
        if u.path == "/api/fnlttSinglAcntAll.json":
            calls["fin"] += 1
            code = {"11013": 1, "11012": 2, "11014": 3, "11011": 4}[q["reprt_code"]]
            rows = report_rows(q["corp_code"], int(q["bsns_year"]), code)
            if not rows or q.get("fs_div") != "CFS":
                return self._send({"status": "013", "message": "조회된 데이타가 없습니다."})
            return self._send({"status": "000", "message": "정상", "list": rows})
        if u.path == "/api/list.json":
            calls["list"] += 1
            rows = filings(q["corp_code"], q["bgn_de"], q["end_de"], q["pblntf_ty"])
            if not rows:
                return self._send({"status": "013", "message": "조회된 데이타가 없습니다."})
            return self._send({"status": "000", "message": "정상", "page_no": 1, "page_count": 100,
                               "total_count": len(rows), "total_page": 1, "list": rows})
        self._send({"status": "100", "message": "bad"})


def start(port=0):
    server = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server


if __name__ == "__main__":
    s = start(int(os.environ.get("MOCK_PORT") or 8811))
    print("mock on", s.server_address[1])
    threading.Event().wait()
