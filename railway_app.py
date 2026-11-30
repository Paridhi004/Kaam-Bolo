from pathlib import Path

from fastapi.staticfiles import StaticFiles

from app.main import app

frontend_dist = Path(__file__).parent / "frontend-dist"
app.mount("/", StaticFiles(directory=frontend_dist, html=True), name="frontend")
