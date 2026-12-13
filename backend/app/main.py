"""
EduAI v3.0 — Persona Educator Backend
Main FastAPI application entry point.
"""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from sqlalchemy import Table
from sqlalchemy.exc import SQLAlchemyError

from backend.app.api import router as api_router
from backend.app.auth.models import AUTH_TABLES
from backend.app.core.config import settings
from backend.app.core.database import (
    Base,
    check_database_connection,
    check_redis_connection,
    engine,
)
from backend.app.mentor.models import MENTOR_TABLES


class HealthResponse(BaseModel):
    """Health check response model."""

    status: str
    version: str
    database: str
    redis: str


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    """Application lifespan manager."""
    try:
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)
    except (SQLAlchemyError, OSError):
        # Allow API server to start in degraded mode if Postgres is offline
        pass
    try:
        # Mentor tables avoid pgvector, so create them even if other tables cannot be created.
        core_tables = [
            t for t in (*MENTOR_TABLES, *AUTH_TABLES) if isinstance(t, Table)
        ]
        async with engine.begin() as conn:
            await conn.run_sync(
                lambda sync_conn: Base.metadata.create_all(sync_conn, tables=core_tables)
            )
    except (SQLAlchemyError, OSError):
        pass
    yield
    await engine.dispose()


app = FastAPI(
    title="EduAI — Persona Educator",
    description="Multi-Subject Continuous Agentic AI Educator v3.0",
    version="3.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_origin_regex=r"^https?://(localhost|127\.0\.0\.1)(:\d+)?$",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health", response_model=HealthResponse, tags=["Health"])
async def health_check() -> HealthResponse:
    """Health check endpoint for Docker and monitoring."""
    db_connected = await check_database_connection()
    redis_connected = await check_redis_connection()
    status = "healthy" if (db_connected and redis_connected) else "degraded"
    return HealthResponse(
        status=status,
        version="3.0.0",
        database="connected" if db_connected else "disconnected",
        redis="connected" if redis_connected else "disconnected",
    )


@app.get("/", tags=["Root"])
async def root() -> dict[str, str]:
    """Root endpoint."""
    return {
        "name": "EduAI — Persona Educator",
        "version": "3.0.0",
        "description": "Multi-Subject Continuous Agentic AI Educator",
        "docs": "/docs",
    }


app.include_router(api_router, prefix="/api/v1")


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="0.0.0.0", port=8000)
