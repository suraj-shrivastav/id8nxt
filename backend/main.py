import json
from datetime import date
from functools import lru_cache
from pathlib import Path
from typing import Annotated

from fastapi import FastAPI, HTTPException, Query
from fastapi.staticfiles import StaticFiles

from .history import build_history, calendar_spikes
from .usage import build_dashboard


ROOT = Path(__file__).resolve().parents[1]
DATA_FILE = ROOT / "service-usage.json"
app = FastAPI()


def reject_nonfinite(value):
    raise ValueError(value)


@lru_cache(maxsize=1)
def read_rows(path, modified_ns, size):
    rows = json.loads(path.read_text(encoding="utf-8"), parse_constant=reject_nonfinite)
    if not isinstance(rows, list):
        raise ValueError("Expected a list of usage records")
    return rows


def load_rows():
    try:
        stat = DATA_FILE.stat()
        return read_rows(DATA_FILE, stat.st_mtime_ns, stat.st_size)
    except (OSError, ValueError) as exc:
        raise HTTPException(status_code=503, detail="Service usage data is unavailable.") from exc


@app.get("/api/usage")
def usage():
    return build_dashboard(load_rows())


@app.get("/api/history")
def history(
    service: Annotated[str, Query(max_length=100)] = "",
    day: date | None = None,
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=50)] = 10,
):
    return build_history(load_rows(), service.strip().lower(), day.isoformat() if day else None, page, page_size)


@app.get("/api/history/calendar")
def history_calendar(
    month: Annotated[str, Query(pattern=r"^[0-9]{4}-(0[1-9]|1[0-2])$")],
    service: Annotated[str, Query(max_length=100)] = "",
):
    return {"spikes": calendar_spikes(load_rows(), service.strip().lower(), month)}


app.mount("/", StaticFiles(directory=ROOT / "frontend/out", html=True, check_dir=False))
