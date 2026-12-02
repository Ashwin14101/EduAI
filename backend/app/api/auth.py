"""Accounts: create an account, log in, see who is logged in, and log out."""

from __future__ import annotations

import re
import uuid
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Header, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.auth.models import UserAccount
from backend.app.auth.security import hash_password, issue_token, read_token, verify_password
from backend.app.core.database import get_db

router = APIRouter()

EMAIL_PATTERN = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]{2,}$")
GENERIC_LOGIN_ERROR = "That email and password do not match. Check them and try again."


class RegisterRequest(BaseModel):
    email: str = Field(min_length=5, max_length=254)
    password: str = Field(min_length=8, max_length=128)
    display_name: str = Field(default="", max_length=80)


class LoginRequest(BaseModel):
    email: str = Field(min_length=3, max_length=254)
    password: str = Field(min_length=1, max_length=128)


class UserOut(BaseModel):
    id: str
    email: str
    display_name: str


class AuthOut(BaseModel):
    token: str
    user: UserOut


def _user_out(user: UserAccount) -> UserOut:
    return UserOut(id=user.id, email=user.email, display_name=user.display_name or user.email.split("@")[0])


@router.post("/register", response_model=AuthOut, status_code=201)
async def register(body: RegisterRequest, db: Annotated[AsyncSession, Depends(get_db)]) -> AuthOut:
    email = body.email.strip().lower()
    if not EMAIL_PATTERN.match(email):
        raise HTTPException(status_code=422, detail="Enter a valid email address.")
    existing = await db.execute(select(UserAccount).where(UserAccount.email == email))
    if existing.scalar_one_or_none() is not None:
        raise HTTPException(status_code=409, detail="An account with this email already exists. Try logging in.")
    user = UserAccount(
        id=str(uuid.uuid4()),
        email=email,
        display_name=body.display_name.strip(),
        password_hash=hash_password(body.password),
    )
    db.add(user)
    await db.flush()
    return AuthOut(token=issue_token(user.id), user=_user_out(user))


@router.post("/login", response_model=AuthOut)
async def login(body: LoginRequest, db: Annotated[AsyncSession, Depends(get_db)]) -> AuthOut:
    email = body.email.strip().lower()
    result = await db.execute(select(UserAccount).where(UserAccount.email == email))
    user = result.scalar_one_or_none()
    # Check the password even when the email is unknown, so timing does not reveal which emails exist.
    stored = user.password_hash if user else "scrypt$16384$8$1$00$00"
    if not verify_password(body.password, stored) or user is None:
        raise HTTPException(status_code=401, detail=GENERIC_LOGIN_ERROR)
    return AuthOut(token=issue_token(user.id), user=_user_out(user))


@router.get("/me", response_model=UserOut)
async def me(
    db: Annotated[AsyncSession, Depends(get_db)],
    authorization: Annotated[str | None, Header()] = None,
) -> UserOut:
    token = (authorization or "").removeprefix("Bearer ").strip()
    user_id = read_token(token) if token else None
    if not user_id:
        raise HTTPException(status_code=401, detail="Please log in to continue.")
    user = await db.get(UserAccount, user_id)
    if user is None:
        raise HTTPException(status_code=401, detail="Please log in to continue.")
    return _user_out(user)


@router.post("/logout")
async def logout() -> dict[str, Any]:
    # Tokens are stateless; the browser forgets its token. The server keeps no session to end.
    return {"ok": True}
