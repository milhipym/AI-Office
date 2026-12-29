"""검증용 가짜 claude 명령: 정해진 답을 `claude -p --output-format json` 형식으로 돌려준다."""
import json
import os
import sys
import time

sys.stdin.read()
time.sleep(float(os.environ.get("FAKE_CLAUDE_DELAY") or 0))
base = f"http://127.0.0.1:{os.environ['MOCK_PORT']}/news"
answer = {
    "not_found": False,
    "reasons": [
        {"direction": "up", "text": "(예시) 비싼 제품이 15% 더 팔려 이익이 늘었어요", "outlet": "예시일보",
         "date": "2026-10-28", "url": f"{base}/ok-up"},
        {"direction": "down", "text": "(예시) 물건을 나르는 물류비가 늘어 이익이 줄었어요", "outlet": "예시경제",
         "date": "2026-10-28", "url": f"{base}/ok-down"},
        {"direction": "up", "text": "실적이 나오기 전의 글", "outlet": "예시일보", "date": "2026-09-01",
         "url": f"{base}/ok-up"},
        {"direction": "up", "text": "없는 링크", "outlet": "예시일보", "date": "2026-10-28", "url": f"{base}/gone"},
        {"direction": "up", "text": "판매가 99% 늘었어요", "outlet": "예시일보", "date": "2026-10-29",
         "url": f"{base}/wrong-number"},
        {"direction": "up", "text": "지금 사라는 의견이 많아요", "outlet": "예시일보", "date": "2026-10-28",
         "url": f"{base}/ok-up"},
    ],
    "next": {"text": "(예시) 4분기에는 부품값이 이익을 얼마나 누르는지 보세요", "outlet": "예시일보",
             "date": "2026-10-30", "url": f"{base}/next"},
}
print(json.dumps({"type": "result", "is_error": False,
                  "result": "찾은 내용입니다.\n```json\n" + json.dumps(answer, ensure_ascii=False) + "\n```"},
                 ensure_ascii=False))
