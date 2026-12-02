"""Password hashing and signed session tokens, using only the Python standard library.

Passwords: scrypt with a random salt, stored as ``scrypt$N$r$p$salt$hash`` (hex).
Tokens: ``<payload>.<signature>`` where payload is base64url JSON {sub, exp} and the signature
is HMAC-SHA256 with the server secret. Set AUTH_SECRET in production; a random secret is used
otherwise, which means tokens stop working when the server restarts.
"""

from __future__ import annotations

import base64
import datetime
import hashlib
import hmac
import json
import os
import secrets

SCRYPT_N = 2**14
SCRYPT_R = 8
SCRYPT_P = 1
TOKEN_TTL = datetime.timedelta(days=7)

_SECRET = os.environ.get("AUTH_SECRET", "").encode() or secrets.token_bytes(32)


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.scrypt(password.encode(), salt=salt, n=SCRYPT_N, r=SCRYPT_R, p=SCRYPT_P, dklen=32)
    return f"scrypt${SCRYPT_N}${SCRYPT_R}${SCRYPT_P}${salt.hex()}${digest.hex()}"


def verify_password(password: str, stored: str) -> bool:
    try:
        _, n, r, p, salt_hex, digest_hex = stored.split("$")
        digest = hashlib.scrypt(
            password.encode(), salt=bytes.fromhex(salt_hex), n=int(n), r=int(r), p=int(p), dklen=32
        )
    except (ValueError, TypeError):
        return False
    return hmac.compare_digest(digest, bytes.fromhex(digest_hex))


def _b64(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).decode().rstrip("=")


def _unb64(text: str) -> bytes:
    return base64.urlsafe_b64decode(text + "=" * (-len(text) % 4))


def issue_token(user_id: str, now: datetime.datetime | None = None) -> str:
    issued = now or datetime.datetime.now(datetime.UTC)
    payload = _b64(json.dumps({"sub": user_id, "exp": int((issued + TOKEN_TTL).timestamp())}).encode())
    signature = _b64(hmac.new(_SECRET, payload.encode(), hashlib.sha256).digest())
    return f"{payload}.{signature}"


def read_token(token: str, now: datetime.datetime | None = None) -> str | None:
    """The user id in a valid, unexpired token, or None."""
    try:
        payload, signature = token.split(".")
    except ValueError:
        return None
    expected = _b64(hmac.new(_SECRET, payload.encode(), hashlib.sha256).digest())
    if not hmac.compare_digest(expected, signature):
        return None
    try:
        data = json.loads(_unb64(payload))
    except (ValueError, TypeError):
        return None
    current = int((now or datetime.datetime.now(datetime.UTC)).timestamp())
    if not isinstance(data.get("exp"), int) or data["exp"] < current:
        return None
    sub = data.get("sub")
    return sub if isinstance(sub, str) else None
