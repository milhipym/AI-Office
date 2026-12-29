"""DART 보고서 원본에서 '그 분기 석 달치' 숫자를 만든다.

규칙
- 연결 재무제표 기준.
- 1~3분기는 보고서의 3개월 값. 4분기는 따로 공시되지 않으므로 1년 전체에서 9월까지 누적을 뺀다.
- 회사가 나중에 고친 숫자가 있으면(다음 해 보고서의 전기 칸) 고친 숫자를 쓴다.
- 못 가져온 칸은 지어내지 않고 비워 두고, 어디가 비었는지 비고에 적는다.
"""
import re

INCOME = ("revenue", "cogs", "gross", "sga", "opex", "op", "pretax", "tax", "net")
ALL = INCOME + ("inventory", "ocf")

LABEL = {
    "revenue": "매출", "cogs": "매출원가", "gross": "매출총이익", "sga": "판관비",
    "opex": "영업비용", "op": "영업이익", "pretax": "세전이익", "tax": "법인세",
    "net": "순이익", "inventory": "재고", "ocf": "영업현금",
}

# 표준계정 ID의 접두어(ifrs-full_, ifrs_, dart_) 뒤쪽
ID_TAIL = {
    "revenue": {"Revenue"},
    "cogs": {"CostOfSales"},
    "gross": {"GrossProfit"},
    "sga": {"TotalSellingGeneralAdministrativeExpenses"},
    "opex": {"OperatingExpenses"},
    "op": {"OperatingIncomeLoss"},
    "pretax": {"ProfitLossBeforeTax"},
    "tax": {"IncomeTaxExpenseContinuingOperations"},
    "net": {"ProfitLoss"},
    "inventory": {"Inventories"},
    "ocf": {"CashFlowsFromUsedInOperatingActivities"},
}

NAME_RE = {k: re.compile(v) for k, v in {
    "revenue": r"^(매출액|매출|수익\(매출액\)|영업수익|매출및지분법손익)$",
    "cogs": r"^매출원가$",
    "gross": r"^매출총(이익|손익)(\(손실\))?$",
    "sga": r"^판매비(와|및)관리비$|^판매관리비$",
    "opex": r"^영업비용$",
    "op": r"^영업(이익|손익|손실)(\(손실\))?$",
    "pretax": r"^법인세(비용)?차감전.*(이익|손익|손실)(\(손실\))?$",
    "tax": r"^법인세(비용|수익)(\((수익|비용)\))?$",
    "net": r"^(연결)?(당기|분기|반기)순(이익|손익|손실)(\(손실\))?$",
    "inventory": r"^재고자산$",
    "ocf": r"^영업활동.*현금흐름$",
}.items()}


def amt(s):
    if s is None:
        return None
    s = str(s).replace(",", "").strip()
    if s in ("", "-"):
        return None
    try:
        return int(s)
    except ValueError:
        try:
            return int(float(s))
        except ValueError:
            return None


def _norm(name):
    s = re.sub(r"\s+", "", name or "")
    return re.sub(r"^([ⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩ]+|[IVX]+|\d+)[\.\)]", "", s)


def _tail(account_id):
    a = account_id or ""
    return a.split("_", 1)[1] if "_" in a else a


def _ord(row):
    try:
        return int(row.get("ord") or 0)
    except ValueError:
        return 0


def _find(rows, metric):
    for r in rows:
        if _tail(r.get("account_id")) in ID_TAIL[metric]:
            return r
    for r in rows:
        if NAME_RE[metric].match(_norm(r.get("account_nm"))):
            return r
    return None


def extract(rows, quarter):
    """보고서 한 건 -> {지표: {three, cum, p_three, p_cum}}.

    three=당기 3개월, cum=당기 누적, p_*=같은 보고서에 실린 작년 같은 기간(고친 숫자).
    사업보고서(4)는 cum=1년 전체, p_cum=작년 1년 전체.
    """
    by = {}
    for r in sorted(rows, key=_ord):
        by.setdefault(r.get("sj_div"), []).append(r)
    out = {}
    for m in INCOME:
        row = _find(by.get("IS", []), m) or _find(by.get("CIS", []), m)
        if not row:
            continue
        if quarter == 4:
            out[m] = {"three": None, "cum": amt(row.get("thstrm_amount")),
                      "p_three": None, "p_cum": amt(row.get("frmtrm_amount"))}
        else:
            three = amt(row.get("thstrm_amount"))
            cum = amt(row.get("thstrm_add_amount"))
            p_three = amt(row.get("frmtrm_q_amount"))
            p_cum = amt(row.get("frmtrm_add_amount"))
            if quarter == 1:
                cum = cum if cum is not None else three
                p_cum = p_cum if p_cum is not None else p_three
            out[m] = {"three": three, "cum": cum, "p_three": p_three, "p_cum": p_cum}
    row = _find(by.get("BS", []), "inventory")
    if row:
        out["inventory"] = {"end": amt(row.get("thstrm_amount"))}
    row = _find(by.get("CF", []), "ocf")
    if row:  # 현금흐름표는 연초부터 누적으로만 나온다
        cum = amt(row.get("thstrm_add_amount"))
        out["ocf"] = {"cum": cum if cum is not None else amt(row.get("thstrm_amount"))}
    return out


def qid(y, q):
    return f"{y}Q{q}"


def prev_q(y, q, n=1):
    i = y * 4 + (q - 1) - n
    return i // 4, i % 4 + 1


def quarter_end(y, q):
    return f"{y}-{('03-31', '06-30', '09-30', '12-31')[q - 1]}"


def _fmt(v):
    a = abs(v)
    if a >= 1e12:
        return f"{v / 1e12:.2f}조"
    return f"{v / 1e8:,.0f}억"


def build(reports, window):
    """reports: {(연도, 분기): 계정 행 목록 또는 None}, window: [(연도, 분기)] 오래된 순.

    돌려주는 값: 분기별 dict 목록(값은 원 단위 정수, 없으면 None).
    """
    ex = {k: extract(v, k[1]) for k, v in reports.items() if v}

    def get(y, q, m, field):
        return (ex.get((y, q), {}).get(m) or {}).get(field)

    def income(y, q, m, notes):
        if q == 4:
            annual, a_fixed = get(y + 1, 4, m, "p_cum"), True
            if annual is None:
                annual, a_fixed = get(y, 4, m, "cum"), False
            cum9_orig = get(y, 3, m, "cum")
            cum9 = get(y + 1, 3, m, "p_cum")
            if cum9 is None:
                cum9 = cum9_orig
            if annual is None or cum9 is None:
                return None
            if not a_fixed and cum9_orig is not None and cum9_orig != cum9:
                notes.append(f"{LABEL[m]}: 9월까지 누적은 회사가 고쳤는데({_fmt(cum9_orig)} → {_fmt(cum9)}) "
                             "1년치는 고친 숫자가 아직 없어 4분기 값이 그만큼 어긋날 수 있음")
            orig = get(y, 4, m, "cum")
            if a_fixed and orig is not None and orig != annual:
                notes.append(f"{LABEL[m]}: 1년치를 회사가 고친 숫자로 계산 ({_fmt(orig)} → {_fmt(annual)})")
            return annual - cum9
        orig = get(y, q, m, "three")
        if orig is None and q > 1:  # 3개월 칸이 없고 누적만 있는 보고서
            c1, c0 = get(y, q, m, "cum"), get(y, q - 1, m, "cum")
            if c1 is not None and c0 is not None:
                orig = c1 - c0
        elif orig is not None and q > 1:
            c1, c0 = get(y, q, m, "cum"), get(y, q - 1, m, "cum")
            if c1 is None:
                notes.append(f"{LABEL[m]}: 보고서에 누적 값이 없어 석 달치인지 검산하지 못함")
            elif c1 == orig and c0:
                # 3개월 칸에 누적이 들어 있는 보고서: 직전 누적을 빼서 석 달치로 고친다
                orig = c1 - c0
        fixed = get(y + 1, q, m, "p_three")
        if fixed is not None:
            if orig is not None and orig != fixed:
                notes.append(f"{LABEL[m]}: 회사가 나중에 고친 숫자 사용 ({_fmt(orig)} → {_fmt(fixed)})")
            return fixed
        return orig

    def cashflow(y, q):
        cur = get(y, q, "ocf", "cum")
        if cur is None:
            return None
        if q == 1:
            return cur
        before = get(y, q - 1, "ocf", "cum")
        return None if before is None else cur - before

    out = []
    for (y, q) in window:
        notes = []
        v = {m: income(y, q, m, notes) for m in INCOME}
        v["inventory"] = get(y, q, "inventory", "end")
        v["ocf"] = cashflow(y, q)
        rows = reports.get((y, q))
        rec = {"id": qid(y, q), "year": y, "quarter": q, "values": v, "notes": notes,
               "rcept_no": "", "filed": "", "split": False}
        if not rows:
            notes.append("보고서를 받지 못해 비어 있음")
            for m in v:
                v[m] = None
            out.append(rec)
            continue
        rec["rcept_no"] = str(rows[0].get("rcept_no") or "")
        if len(rec["rcept_no"]) >= 8:
            d = rec["rcept_no"][:8]
            rec["filed"] = f"{d[:4]}-{d[4:6]}-{d[6:8]}"

        rev, cogs, sga, op = v["revenue"], v["cogs"], v["sga"], v["op"]
        if v["gross"] is None and rev is not None and cogs is not None:
            v["gross"] = rev - cogs
        if rev is not None and op is not None:
            v["opex"] = rev - op  # 영업비용 = 매출 - 영업이익 (막대 하나로 합칠 때 사용)
        if None not in (rev, cogs, sga, op):
            gap = rev - cogs - sga - op
            if abs(gap) <= max(abs(rev) * 1e-4, 1_000_000):
                rec["split"] = True
            else:
                notes.append(f"매출-매출원가-판관비가 영업이익과 {_fmt(gap)} 달라서 "
                             "원가율·판관비율로 나누지 않고 영업비용으로 합침")
        elif rev is not None and op is not None:
            notes.append("매출원가·판관비를 따로 공시하지 않아 영업비용으로 합침")
        for m in ("revenue", "op", "pretax", "net"):
            if v[m] is None:
                why = "1년치 또는 9월까지 누적이 없음" if q == 4 else "보고서에서 계정을 찾지 못함"
                notes.append(f"{LABEL[m]}: 비어 있음 ({why})")
        out.append(rec)
    return out
