"""Alembic database migration configuration for EduAI backend.

Single-responsibility slice: configures Alembic, does NOT define models.
Best-effort: if alembic not installed, no-op (app degrades to SQLAlchemy Core).
Revision: 20261125_01_init (root migration).
"""

import os

# --- Revision identifiers — CI-readable format ---
revision = "20261125_01_init"
down_revision = None  # root migration

# --- Script location relative to project root ---
script_location = "alembic"


# --- Database URL from env, with development fallback ---
def get_url() -> str:
    url = os.getenv("DATABASE_URL")
    if url:
        return url
    return "postgresql+asyncpg://edudata:edudata_dev@localhost:5432/edudata"


# --- One function: init migration environment ---
def init_migration_env():
    """Best-effort: run `alembic init` if not already present.

    No-op if alembic not installed or already initialized.
    """
    try:
        import alembic.config  # may raise ImportError

        if not os.path.isdir("alembic"):
            alembic.config.main(
                ["alembic", "init", "alembic", "--template", "generic"]
            )
    except ImportError:
        pass  # alembic not installed → graceful degradation


# --- Convenience: generate a new revision (CLI only) ---
def generate_revision(message: str = "") -> str:
    """Generate a new Alembic revision identifier.

    Returns the new revision string, or "" if alembic unavailable.
    """
    try:
        import subprocess
        result = subprocess.run(
            ["alembic", "revision", "--autogenerate", "-m", message],
            capture_output=True,
            text=True,
            cwd=os.path.join(os.path.dirname(__file__), "..", "..", ".."),
        )
        if result.returncode == 0 and result.stdout.strip():
            for line in result.stdout.splitlines():
                if "Revises" in line or "Revision" in line:
                    return line.split()[-1]
        return ""
    except Exception:
        return ""
