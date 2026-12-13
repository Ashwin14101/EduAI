"""The user account table. Passwords are stored only as scrypt hashes."""

from __future__ import annotations

import datetime
from typing import cast

from sqlalchemy import DateTime, String, Table
from sqlalchemy.orm import Mapped, mapped_column

from backend.app.core.database import Base


def _utcnow() -> datetime.datetime:
    return datetime.datetime.now(datetime.UTC)


class UserAccount(Base):
    """A student account: email to log in with, a display name, and the password hash."""

    __tablename__ = "user_accounts"

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    email: Mapped[str] = mapped_column(String(254), unique=True, index=True)
    display_name: Mapped[str] = mapped_column(String(80), default="")
    password_hash: Mapped[str] = mapped_column(String(255))
    created_at: Mapped[datetime.datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


AUTH_TABLES: list[Table] = [cast(Table, UserAccount.__table__)]
