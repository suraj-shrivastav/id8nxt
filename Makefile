.PHONY: run

run:
	test -x .venv/bin/python || python3 -m venv .venv
	.venv/bin/python -m pip install -r requirements.txt
	npm --prefix frontend ci --no-fund --no-audit
	npm --prefix frontend run build
	.venv/bin/python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
