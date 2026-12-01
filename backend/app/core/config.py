"""
EduAI v3.0 — Core Configuration
Pydantic Settings for type-safe environment variable loading.
"""


from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

_REPO_ENV = Path(__file__).resolve().parents[3] / ".env"


class Settings(BaseSettings):
    """Application settings loaded from environment variables."""

    model_config = SettingsConfigDict(
        env_file=str(_REPO_ENV),
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    # Application
    APP_NAME: str = "EduAI — Persona Educator"
    APP_VERSION: str = "3.0.0"
    ENVIRONMENT: str = "development"
    DEBUG: bool = True

    # Database
    DATABASE_URL: str = "postgresql+asyncpg://edudata:edudata_dev@localhost:5432/edudata"
    DATABASE_POOL_SIZE: int = 10
    DATABASE_MAX_OVERFLOW: int = 20

    # Redis
    REDIS_URL: str = "redis://localhost:6379/0"
    REDIS_MAX_CONNECTIONS: int = 20

    # OmniRoute Gateway
    OMNIROUTE_BASE_URL: str = "http://127.0.0.1:20128/v1"
    OMNIROUTE_API_KEY: str = ""
    OMNIROUTE_CHAT_MODEL: str = "antigravity/gemini-3-flash"
    OMNIROUTE_FAST_MODEL: str = "antigravity/gemini-3.8-flash-low"
    OMNIROUTE_REASONING_MODEL: str = "antigravity/gemini-3-flash"
    OMNIROUTE_IMAGE_MODEL: str = "antigravity/gemini-3.1-flash-image"

    # CORS
    CORS_ORIGINS: list[str] = [
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "http://localhost:3001",
        "http://127.0.0.1:3001",
        "http://localhost:3002",
        "http://127.0.0.1:3002",
        "http://localhost:3005",
        "http://127.0.0.1:3005",
        "http://localhost:8000",
        "http://127.0.0.1:8000",
    ]

    # Security
    SECRET_KEY: str = "dev-secret-key-change-in-production"
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 30

    # External APIs (empty = disabled)
    GEMINI_API_KEY: str = ""
    LIVEKIT_API_KEY: str = ""
    LIVEKIT_API_SECRET: str = ""
    TAVUS_API_KEY: str = ""
    TAVUS_REPLICA_ID: str = ""
    TAVUS_PERSONA_ID: str = ""

    # Langfuse Observability
    LANGFUSE_PUBLIC_KEY: str = ""
    LANGFUSE_SECRET_KEY: str = ""
    LANGFUSE_HOST: str = "https://cloud.langfuse.com"

    # Rate limiting
    RATE_LIMIT_PER_MINUTE: int = 60


# Singleton instance — imported by all modules
settings = Settings()
