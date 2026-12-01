"""Health check endpoint for EduAI backend.

Provides /health endpoint returning status, version, feature flags,
DB/Redis latency, and connection pool stats for CI/CD and orchestration systems.
"""

from fastapi import FastAPI

from backend.app.core.config import settings
from backend.app.core.database import (
    check_database_connection,
    engine,
)

app = FastAPI(title=settings.APP_NAME, version=settings.APP_VERSION)


@app.get("/health")
async def health():
    """Health check endpoint.

    Returns JSON with status, version, DB health, and connection pool stats.
    Example: {"status": "ok", "version": "3.0.0", "database": {"connected": true, "pool": {...}}}
    """
    db_connected = await check_database_connection()
    pool = engine.pool
    pool_status = pool.status()

    overall_status = "ok" if db_connected else "degraded"

    return {
        "status": overall_status,
        "version": settings.APP_VERSION,
        "database": {
            "connected": db_connected,
            "pool": pool_status,
        },
    }


# Allow direct script run for testing
if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="0.0.0.0", port=8000)
