"""data 폴더에 저장하고 읽는다. 분기실적.csv는 엑셀에서 바로 열린다(원 단위)."""
import csv
import json
import os
import threading

from . import config
from .quarters import ALL, LABEL

_lock = threading.RLock()

CSV_NAME = "분기실적.csv"
HEAD = ["회사", "종목코드", "분기"] + [LABEL[m] for m in ALL] + ["공시일", "접수번호", "원가판관비구분", "비고"]


def _write_atomic(path, text, encoding="utf-8"):
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(text, encoding=encoding)
    os.replace(tmp, path)


def load_json(name, default):
    p = config.data_dir() / name
    with _lock:
        if not p.exists():
            return default
        try:
            return json.loads(p.read_text(encoding="utf-8"))
        except Exception:
            return default


def save_json(name, obj):
    p = config.data_dir() / name
    p.parent.mkdir(parents=True, exist_ok=True)
    with _lock:
        _write_atomic(p, json.dumps(obj, ensure_ascii=False, indent=1))


def raw_path(code, y, q):
    return f"raw/{code}_{y}Q{q}.json"


def load_quarters():
    """{종목코드: [분기 dict, ...]} (오래된 순)"""
    p = config.data_dir() / CSV_NAME
    out = {}
    with _lock:
        if not p.exists():
            return out
        with open(p, encoding="utf-8-sig", newline="") as f:
            for row in csv.DictReader(f):
                qid = row["분기"]
                vals = {}
                for m in ALL:
                    s = (row.get(LABEL[m]) or "").strip()
                    vals[m] = int(s) if s not in ("",) else None
                out.setdefault(row["종목코드"], []).append({
                    "id": qid, "year": int(qid[:4]), "quarter": int(qid[5]),
                    "values": vals, "filed": row.get("공시일", ""),
                    "rcept_no": row.get("접수번호", ""),
                    "split": row.get("원가판관비구분") == "Y",
                    "notes": [n for n in (row.get("비고") or "").split(" / ") if n],
                })
    return out


def save_quarters(all_quarters, names):
    """all_quarters: {종목코드: [분기 dict]}, names: {종목코드: 회사 이름}"""
    p = config.data_dir() / CSV_NAME
    with _lock:
        tmp = p.with_suffix(".csv.tmp")
        with open(tmp, "w", encoding="utf-8-sig", newline="") as f:
            w = csv.writer(f)
            w.writerow(HEAD)
            for code, qs in all_quarters.items():
                for r in qs:
                    w.writerow(
                        [names.get(code, code), code, r["id"]]
                        + ["" if r["values"].get(m) is None else r["values"][m] for m in ALL]
                        + [r.get("filed", ""), r.get("rcept_no", ""),
                           "Y" if r.get("split") else "N", " / ".join(r.get("notes") or [])]
                    )
        os.replace(tmp, p)
