"""Database package for EduAI backend.

Exposes core components for SQLAlchemy model definitions and Alembic migration integration.

Re-exports key items from submodules for convenient importing:
    - settings: application configuration (from backend.app.core.config)
    - Base: SQLAlchemy declarative base for model declarations
    - engine: SQLAlchemy engine factory
"""

from backend.app.core.config import settings
from backend.app.core.database import Base, engine

# Export for convenience
__all__ = ["settings", "Base", "engine"]
