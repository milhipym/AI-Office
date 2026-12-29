"""OpenDART API 호출. 주소에 인증키가 들어가므로 오류 메시지에 주소를 싣지 않는다."""
import io
import json
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
import zipfile

REPRT_CODE = {1: "11013", 2: "11012", 3: "11014", 4: "11011"}
REPORT_NAME = {1: "1분기보고서", 2: "반기보고서", 3: "3분기보고서", 4: "사업보고서"}

STATUS_MESSAGE = {
    "010": "등록되지 않은 인증키예요. .env의 DART_API_KEY를 확인해 주세요.",
    "011": "사용할 수 없는 인증키예요. OpenDART에서 키 상태를 확인해 주세요.",
    "012": "이 PC의 IP에서는 접근할 수 없는 키예요.",
    "020": "오늘 요청 한도를 넘었어요. 내일 다시 시도해 주세요.",
    "021": "한 번에 조회할 수 있는 회사 수를 넘었어요.",
    "100": "요청 값이 잘못됐어요.",
    "101": "부적절한 접근이에요.",
    "800": "DART가 시스템 점검 중이에요.",
    "900": "DART에서 정의되지 않은 오류가 났어요.",
    "901": "인증키의 개인정보 보유기간이 지났어요. OpenDART에서 키를 다시 받아 주세요.",
}


class DartError(Exception):
    pass


class DartClient:
    def __init__(self, key, base, pause=0.12):
        self.key = key
        self.base = base
        self.pause = pause
        self.calls = 0

    def _get(self, path, params):
        q = dict(params)
        q["crtfc_key"] = self.key
        url = f"{self.base}{path}?{urllib.parse.urlencode(q)}"
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
        last = None
        for attempt in range(3):
            try:
                self.calls += 1
                with urllib.request.urlopen(req, timeout=30) as r:
                    body = r.read()
                time.sleep(self.pause)
                return body
            except urllib.error.HTTPError as e:
                last = f"DART 서버가 HTTP {e.code}로 응답했어요 ({path})"
            except Exception as e:  # 주소(키 포함)가 섞이지 않게 종류만 남긴다
                last = f"DART에 연결하지 못했어요 ({path}, {type(e).__name__})"
            time.sleep(1.0 + attempt)
        raise DartError(last)

    def _json(self, path, params):
        body = self._get(path, params)
        try:
            jo = json.loads(body.decode("utf-8"))
        except Exception:
            raise DartError(f"DART 응답을 읽지 못했어요 ({path})")
        status = str(jo.get("status", ""))
        if status == "000":
            return jo
        if status == "013":  # 조회된 데이터가 없음
            return None
        raise DartError(STATUS_MESSAGE.get(status) or f"DART 오류 {status}: {jo.get('message', '')}")

    def corp_codes(self):
        """종목코드 -> {corp_code, corp_name}. 상장사만 담는다."""
        body = self._get("/api/corpCode.xml", {})
        try:
            zf = zipfile.ZipFile(io.BytesIO(body))
        except zipfile.BadZipFile:
            # 키가 틀리면 zip 대신 오류 XML/JSON이 온다
            text = body.decode("utf-8", "replace")
            for code, msg in STATUS_MESSAGE.items():
                if f">{code}<" in text or f'"{code}"' in text:
                    raise DartError(msg)
            raise DartError("회사 고유번호 목록을 받지 못했어요.")
        root = ET.fromstring(zf.read(zf.namelist()[0]))
        out = {}
        for el in root.iter("list"):
            stock = (el.findtext("stock_code") or "").strip()
            if stock:
                out[stock] = {
                    "corp_code": (el.findtext("corp_code") or "").strip(),
                    "corp_name": (el.findtext("corp_name") or "").strip(),
                }
        return out

    def financials(self, corp_code, year, quarter):
        """연결 재무제표 전체 계정. 아직 보고서가 없으면 None."""
        jo = self._json("/api/fnlttSinglAcntAll.json", {
            "corp_code": corp_code,
            "bsns_year": str(year),
            "reprt_code": REPRT_CODE[quarter],
            "fs_div": "CFS",
        })
        if not jo:
            return None
        return jo.get("list") or None

    def filings(self, corp_code, bgn, end, kind):
        """공시 목록. kind: A=정기공시, I=거래소공시. 날짜는 YYYYMMDD."""
        out, page = [], 1
        while True:
            jo = self._json("/api/list.json", {
                "corp_code": corp_code, "bgn_de": bgn, "end_de": end,
                "pblntf_ty": kind, "page_no": page, "page_count": 100,
            })
            if not jo:
                break
            out.extend(jo.get("list") or [])
            if page >= int(jo.get("total_page") or 1) or page >= 20:
                break
            page += 1
        return out
