"""더블클릭하면 까만 명령 창 없이 대시보드가 열린다(윈도우). 이미 켜져 있으면 화면만 연다."""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
os.chdir(HERE)
sys.path.insert(0, HERE)

import app  # noqa: E402

sys.exit(app.main([]))
