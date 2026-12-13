"""EduAI v3.0 — Async Database Engine & Session Factory.

SQLAlchemy 2.0 async setup with pgvector support.
Best-effort: Redis health check is optional — if aioredis/cache not available,
the app degrades gracefully by skipping Redis-dependent operations.
"""

import os
import sys
from collections.abc import AsyncIterator
from typing import Any

from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import (
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)
from sqlalchemy.orm import DeclarativeBase
from sqlalchemy.pool import NullPool

from backend.app.core.config import settings

# Async engine: PostgreSQL + asyncpg (NullPool under pytest avoids cross-loop Future errors)
_engine_kwargs: dict[str, Any] = {
    "pool_pre_ping": True,
    "echo": os.getenv("SQLALCHEMY_ECHO", "0") == "1",
}
if "pytest" in sys.modules:
    _engine_kwargs["poolclass"] = NullPool
else:
    _engine_kwargs["pool_size"] = settings.DATABASE_POOL_SIZE
    _engine_kwargs["max_overflow"] = settings.DATABASE_MAX_OVERFLOW

engine = create_async_engine(settings.DATABASE_URL, **_engine_kwargs)

# Session factory: yields async sessions for DI
async_session_factory = async_sessionmaker(
    engine,
    class_=AsyncSession,
    expire_on_commit=False,
    autoflush=False,
)


class Base(DeclarativeBase):
    """Base class for all ORM models."""

    pass


async def get_db() -> AsyncIterator[AsyncSession]:
    """FastAPI dependency: yields an async session per request."""
    async with async_session_factory() as session:
        try:
            yield session
            await session.commit()
        except Exception:
            await session.rollback()
            raise


async def check_database_connection() -> bool:
    """Health check: verifies DB reachable via SELECT 1."""
    try:
        async with engine.connect() as conn:
            await conn.execute(text("SELECT 1"))
        return True
    except (SQLAlchemyError, OSError):
        return False


async def check_redis_connection() -> bool:
    """Health check: verifies Redis reachable via ping."""
    try:
        from redis.asyncio import from_url
        from redis.exceptions import RedisError

        client = from_url(settings.REDIS_URL, socket_connect_timeout=1)
        await client.ping()
        await client.aclose()
        return True
    except (RedisError, OSError):
        return False

