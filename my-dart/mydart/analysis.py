"""화면과 브리핑이 같이 쓰는 계산: 금액 표기, 증감, 폭포 차트."""


def fmt_won(v, sign=False):
    """195.3조, 3.41조, 7,819억처럼 짧게."""
    if v is None:
        return "—"
    if v == 0:
        return "0"
    a = abs(v)
    if a >= 1e13:
        s = f"{a / 1e12:,.1f}조"
    elif a >= 1e12:
        s = f"{a / 1e12:.2f}조"
    elif a >= 1e9:
        s = f"{a / 1e8:,.0f}억"
    else:
        s = f"{a / 1e8:.1f}억"
    if v < 0:
        return "-" + s
    return ("+" + s) if sign else s


def change(cur, prev):
    """작년 대비 증감 -> (글자, 방향 1/-1/0). 세 배 넘게 늘면 % 대신 배수."""
    if cur is None or prev is None or prev == 0:
        return "—", 0
    if cur == prev:
        return "변동 없음", 0
    if prev < 0:
        if cur >= 0:
            return "흑자전환", 1
        return ("적자 축소", 1) if cur > prev else ("적자 확대", -1)
    if cur < 0:
        return "적자전환", -1
    ratio = cur / prev
    if ratio > 3:
        return f"{ratio:.1f}배", 1
    pct = (ratio - 1) * 100
    return f"{pct:+.1f}%", (1 if pct > 0 else -1 if pct < 0 else 0)


def waterfall(cur, prev):
    """영업이익이 작년 같은 분기와 달라진 이유를 셋으로 나눈다.

    판매 규모 = 매출이 달라진 만큼 x 작년 영업이익률
    원가율   = 매출에서 원가가 차지하는 비율이 달라진 만큼 x 올해 매출
    판관비율 = 매출에서 판관비가 차지하는 비율이 달라진 만큼 x 올해 매출
    (원가율·판관비율은 내려가면 이익이 늘어난 것. 셋을 더하면 달라진 영업이익과 같다.)
    원가와 판관비를 따로 공시하지 않는 회사는 영업비용 막대 하나로 합친다.
    """
    if not cur or not prev:
        return {"ok": False, "why": "작년 같은 분기 숫자가 없어요"}
    c, p = cur["values"], prev["values"]
    r1, r0, o1, o0 = c.get("revenue"), p.get("revenue"), c.get("op"), p.get("op")
    if None in (r1, r0, o1, o0):
        return {"ok": False, "why": "매출이나 영업이익이 비어 있어 계산하지 않았어요"}
    if r0 <= 0 or r1 <= 0:
        return {"ok": False, "why": "매출이 0 이하라 비율을 계산할 수 없어요"}
    steps = [{"key": "volume", "label": "판매 규모", "value": (r1 - r0) * (o0 / r0)}]
    split = bool(cur.get("split") and prev.get("split"))
    if split:
        for key, label, m in (("cogs", "원가율", "cogs"), ("sga", "판관비율", "sga")):
            a0, a1 = p[m] / r0, c[m] / r1
            steps.append({"key": key, "label": label, "value": (a0 - a1) * r1,
                          "rate0": a0, "rate1": a1, "amount0": p[m], "amount1": c[m]})
    else:
        e0, e1 = r0 - o0, r1 - o1
        a0, a1 = e0 / r0, e1 / r1
        steps.append({"key": "opex", "label": "영업비용률", "value": (a0 - a1) * r1,
                      "rate0": a0, "rate1": a1, "amount0": e0, "amount1": e1})
    return {"ok": True, "split": split, "start": o0, "end": o1, "delta": o1 - o0,
            "rev0": r0, "rev1": r1, "margin0": o0 / r0, "margin1": o1 / r1, "steps": steps}
