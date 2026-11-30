from contextlib import asynccontextmanager
from pathlib import Path
from typing import AsyncIterator

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app import config
from app.db import create_tables
from app.routes.voice import router as voice_router
from app.routes.visits import protected as protected_visits_router
from app.routes.visits import router as visits_router


def create_app(db_path: str | Path | None = None) -> FastAPI:
    database_path = str(db_path if db_path is not None else config.DB_PATH)

    @asynccontextmanager
    async def lifespan(_: FastAPI) -> AsyncIterator[None]:
        create_tables(database_path)
        yield

    application = FastAPI(title="Kaam Bolo API", lifespan=lifespan)
    application.state.db_path = database_path
    application.add_middleware(
        CORSMiddleware,
        allow_origins=config.CORS_ORIGINS,
        allow_credentials=False,
        allow_methods=["GET", "POST", "DELETE"],
        allow_headers=["Content-Type", "Authorization"],
    )
    application.include_router(visits_router)
    application.include_router(protected_visits_router)

    @application.middleware("http")
    async def security_headers(request: Request, call_next):  # type: ignore[no-untyped-def]
        response = await call_next(request)
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("Referrer-Policy", "no-referrer")
        response.headers.setdefault("Cache-Control", "no-store")
        return response
    application.include_router(voice_router)

    @application.exception_handler(Exception)
    async def internal_error(_: Request, __: Exception) -> JSONResponse:
        return JSONResponse(status_code=500, content={"detail": "Internal server error."})

    return application


app = create_app()
