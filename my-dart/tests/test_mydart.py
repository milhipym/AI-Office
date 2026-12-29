"""모의 DART 서버로 전체 흐름을 검증한다.  실행: python -m unittest discover -s tests -v"""
import json
import os
import sys
import tempfile
import time
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))

from tests import mock_dart  # noqa: E402

_server = mock_dart.start()
PORT = _server.server_address[1]
_tmp = tempfile.TemporaryDirectory()
_watch = Path(_tmp.name) / "watchlist.json"
_watch.write_text(json.dumps([{"name": v["name"], "stock_code": v["stock"]}
                              for v in mock_dart.COMPANIES.values()], ensure_ascii=False), encoding="utf-8")
os.environ.update({
    "DART_API_KEY": mock_dart.KEY,
    "DART_BASE_URL": f"http://127.0.0.1:{PORT}",
    "MYDART_PRICE_URL": f"http://127.0.0.1:{PORT}/price?symbol={{code}}&startTime={{start}}&endTime={{end}}",
    "MYDART_DATA_DIR": str(Path(_tmp.name) / "data"),
    "MYDART_WATCHLIST": str(_watch),
    "MYDART_TODAY": "2026-12-29",
    "MYDART_ALLOW_LOCAL_LINKS": "1",
    "MOCK_PORT": str(PORT),
    "CLAUDE_BIN": f'"{sys.executable}" "{HERE / "fake_claude.py"}"',
})

from mydart import analysis, briefing, refresh, store  # noqa: E402
from mydart.dart import DartClient, DartError  # noqa: E402
from mydart.quarters import build  # noqa: E402

A, B, C = "900001", "900002", "900003"
CORP = {A: "00900001", B: "00900002", C: "00900003"}


class Flow(unittest.TestCase):
    """번호 순서대로 이어지는 흐름."""

    def test_1_first_fetch_matches_truth(self):
        refresh.refresh_all()
        allq = store.load_quarters()
        for code in (A, B, C):
            qs = allq[code]
            self.assertEqual([q["id"] for q in qs][0], "2023Q4")
            self.assertEqual([q["id"] for q in qs][-1], "2026Q3")
            self.assertEqual(len(qs), 12)
            for q in qs:
                if code == A and q["id"] in ("2025Q2", "2025Q4"):
                    continue  # 고친 숫자: 아래 테스트에서 따로 본다
                t = mock_dart.truth(CORP[code], q["year"], q["quarter"])
                for m in ("revenue", "op", "pretax", "tax", "net", "inventory", "ocf"):
                    self.assertEqual(q["values"][m], t[m], f"{code} {q['id']} {m}")
                for m in ("cogs", "sga"):
                    self.assertEqual(q["values"][m], t[m], f"{code} {q['id']} {m}")
                self.assertEqual(q["values"]["opex"], t["revenue"] - t["op"])

    def test_2_restated_numbers_win(self):
        qs = {q["id"]: q for q in store.load_quarters()[A]}
        fixed = mock_dart.truth(CORP[A], 2025, 2, vintage=2026)
        orig = mock_dart.truth(CORP[A], 2025, 2)
        self.assertNotEqual(fixed["revenue"], orig["revenue"])
        self.assertEqual(qs["2025Q2"]["values"]["revenue"], fixed["revenue"])
        self.assertEqual(qs["2025Q2"]["values"]["cogs"], fixed["cogs"])
        self.assertTrue(any("고친 숫자" in n for n in qs["2025Q2"]["notes"]))
        # 1년치는 아직 안 고쳐졌으므로 4분기는 그만큼 어긋나고, 그 사실을 비고에 적는다
        q4 = qs["2025Q4"]
        self.assertEqual(q4["values"]["op"], mock_dart.truth(CORP[A], 2025, 4)["op"])
        self.assertTrue(any("어긋날 수 있음" in n for n in q4["notes"]))

    def test_3_structure_flags(self):
        allq = store.load_quarters()
        self.assertTrue(all(q["split"] for q in allq[A]))
        self.assertFalse(any(q["split"] for q in allq[B]))   # 기타영업수익 때문에 안 맞음
        self.assertTrue(any("영업비용으로 합침" in n for n in allq[B][-1]["notes"]))
        self.assertFalse(any(q["split"] for q in allq[C]))
        self.assertIsNone(allq[C][-1]["values"]["cogs"])     # 없는 칸은 비워 둔다

    def test_4_release_dates_and_prices(self):
        meta = store.load_json("meta.json", {})
        self.assertEqual(meta[A]["releases"]["2026Q3"], "2026-10-07")
        self.assertEqual(meta[A]["releases"]["2025Q4"], "2026-01-08")
        self.assertEqual(store.load_quarters()[A][-1]["filed"], "2026-11-14")
        rows = store.load_json(f"prices/{A}.json", {})["rows"]
        self.assertGreater(len(rows), 140)
        self.assertRegex(rows[0][0], r"^\d{4}-\d{2}-\d{2}$")

    def test_5_second_open_does_not_refetch_reports(self):
        before = dict(mock_dart.calls)
        changed = refresh.refresh_all()
        self.assertEqual(changed, [])
        self.assertEqual(mock_dart.calls["fin"], before["fin"])
        self.assertEqual(mock_dart.calls["corp"], before["corp"])

    def test_6_new_report_is_picked_up(self):
        os.environ["MYDART_TODAY"] = "2027-03-25"   # 사업보고서(2026)가 나온 뒤
        try:
            before = mock_dart.calls["fin"]
            changed = refresh.refresh_all()
            self.assertEqual(sorted(changed), [A, B, C])
            self.assertLessEqual(mock_dart.calls["fin"] - before, 3 * 2)  # 회사당 새 보고서 확인만
            qs = store.load_quarters()[A]
            self.assertEqual(qs[-1]["id"], "2026Q4")
            self.assertEqual(qs[0]["id"], "2024Q1")
            t = mock_dart.truth(CORP[A], 2026, 4)
            self.assertEqual(qs[-1]["values"]["revenue"], t["revenue"])
            self.assertEqual(qs[-1]["values"]["ocf"], t["ocf"])
            # 1년치도 고쳐졌으니 2025년 4분기가 정답과 맞고 경고가 사라진다
            q4 = next(q for q in qs if q["id"] == "2025Q4")
            self.assertEqual(q4["values"]["revenue"], mock_dart.truth(CORP[A], 2025, 4)["revenue"])
            self.assertFalse(any("어긋날" in n for n in q4["notes"]))
        finally:
            os.environ["MYDART_TODAY"] = "2026-12-29"

    def test_7_wrong_key_is_reported_without_leaking_it(self):
        bad = DartClient("SECRET-WRONG", os.environ["DART_BASE_URL"])
        with self.assertRaises(DartError) as cm:
            bad.financials(CORP[A], 2026, 3)
        self.assertIn("인증키", str(cm.exception))
        self.assertNotIn("SECRET-WRONG", str(cm.exception))
        dead = DartClient("SECRET-WRONG", "http://127.0.0.1:9", pause=0)
        with self.assertRaises(DartError) as cm:
            dead._get("/api/list.json", {})
        self.assertNotIn("SECRET-WRONG", str(cm.exception))


class Math(unittest.TestCase):
    def q(self, **v):
        base = dict.fromkeys(("revenue", "cogs", "sga", "op"))
        base.update(v)
        return {"values": base, "split": True}

    def test_waterfall_adds_up(self):
        prev = self.q(revenue=218_738, cogs=166_320, sga=45_529, op=6_889)
        cur = self.q(revenue=238_241, cogs=180_082, sga=50_340, op=7_819)
        w = analysis.waterfall(cur, prev)
        self.assertTrue(w["ok"] and w["split"])
        self.assertAlmostEqual(sum(s["value"] for s in w["steps"]), w["delta"], places=6)
        self.assertAlmostEqual(w["steps"][0]["value"], (238_241 - 218_738) * 6_889 / 218_738)
        cur["split"] = False
        w = analysis.waterfall(cur, prev)
        self.assertEqual([s["key"] for s in w["steps"]], ["volume", "opex"])
        self.assertAlmostEqual(sum(s["value"] for s in w["steps"]), w["delta"], places=6)

    def test_waterfall_refuses_without_numbers(self):
        self.assertFalse(analysis.waterfall(self.q(revenue=1, op=None), self.q(revenue=1, op=1))["ok"])
        self.assertFalse(analysis.waterfall(self.q(revenue=1, op=1), None)["ok"])

    def test_change_wording(self):
        self.assertEqual(analysis.change(108.9, 100), ("+8.9%", 1))
        self.assertEqual(analysis.change(62.7, 100), ("-37.3%", -1))
        self.assertEqual(analysis.change(880, 100), ("8.8배", 1))
        self.assertEqual(analysis.change(50, -10), ("흑자전환", 1))
        self.assertEqual(analysis.change(-50, 10), ("적자전환", -1))
        self.assertEqual(analysis.change(-5, -10), ("적자 축소", 1))
        self.assertEqual(analysis.change(-15, -10), ("적자 확대", -1))
        self.assertEqual(analysis.change(None, 10)[0], "—")

    def test_amount_wording(self):
        self.assertEqual(analysis.fmt_won(195_300_000_000_000), "195.3조")
        self.assertEqual(analysis.fmt_won(3_410_000_000_000), "3.41조")
        self.assertEqual(analysis.fmt_won(781_900_000_000), "7,819억")
        self.assertEqual(analysis.fmt_won(-109_000_000_000), "-1,090억")
        self.assertEqual(analysis.fmt_won(None), "—")

    def test_q4_blank_when_nine_month_total_missing(self):
        row = lambda v: [{"sj_div": "IS", "account_id": "ifrs-full_Revenue", "account_nm": "매출액",
                          "thstrm_amount": str(v), "rcept_no": "20260318000001", "ord": "1"}]
        out = build({(2025, 4): row(400)}, [(2025, 4)])
        self.assertIsNone(out[0]["values"]["revenue"])
        self.assertTrue(any("비어 있음" in n for n in out[0]["notes"]))


class Briefing(unittest.TestCase):
    def test_only_verified_reasons_survive(self):
        refresh.refresh_all()
        qs = store.load_quarters()[A]
        cur, prev, before = qs[-1], qs[-5], qs[-2]
        self.assertEqual((cur["id"], prev["id"]), ("2026Q3", "2025Q3"))
        prompt = briefing.build_prompt("가상전자", A, cur, prev, before, "2026-10-07")
        self.assertIn(analysis.fmt_won(cur["values"]["op"]), prompt)
        self.assertNotIn(mock_dart.KEY, prompt)
        briefing.start("가상전자", A, cur, prev, before, "2026-10-07")
        for _ in range(100):
            got = briefing.get(A, "2026Q3", cur["rcept_no"])
            if got["status"] != "running":
                break
            time.sleep(0.1)
        self.assertEqual(got["status"], "done", got)
        self.assertEqual([r["direction"] for r in got["reasons"]], ["up", "down"])
        self.assertTrue(all(r["verified"] for r in got["reasons"]))
        self.assertEqual(got["dropped"], 4)   # 발표 전 글, 죽은 링크, 원문과 다른 숫자, 사라는 말
        self.assertEqual(got["next"]["date"], "2026-10-30")
        # 보고서가 새로 나오면(접수번호가 바뀌면) 저장해 둔 브리핑을 쓰지 않는다
        self.assertEqual(briefing.get(A, "2026Q3", "다른접수번호")["status"], "none")


if __name__ == "__main__":
    unittest.main(verbosity=2)
