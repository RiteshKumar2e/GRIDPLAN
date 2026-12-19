"""Password hashing and token helpers (standard library only).

Passwords are hashed with scrypt (RFC 7914), a memory-hard KDF, using a random
16-byte salt per password.  Session and reset tokens are 256-bit random values;
the database only ever stores their SHA-256 digest.
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import re
import secrets

SCRYPT_N = 2 ** 14
SCRYPT_R = 8
SCRYPT_P = 1
SCRYPT_DKLEN = 32

PASSWORD_MIN = 10
PASSWORD_MAX = 128
EMAIL_RE = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]{2,}$")


def _b64(b: bytes) -> str:
    return base64.b64encode(b).decode("ascii")


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    dk = hashlib.scrypt(password.encode("utf-8"), salt=salt, n=SCRYPT_N, r=SCRYPT_R, p=SCRYPT_P, dklen=SCRYPT_DKLEN)
    return f"scrypt${SCRYPT_N}${SCRYPT_R}${SCRYPT_P}${_b64(salt)}${_b64(dk)}"


def verify_password(password: str, stored: str) -> bool:
    try:
        algo, n, r, p, salt_b64, dk_b64 = stored.split("$")
        if algo != "scrypt":
            return False
        expected = base64.b64decode(dk_b64)
        dk = hashlib.scrypt(password.encode("utf-8"), salt=base64.b64decode(salt_b64),
                            n=int(n), r=int(r), p=int(p), dklen=len(expected))
    except (ValueError, TypeError):
        return False
    return hmac.compare_digest(dk, expected)


def is_valid_password_hash(stored: str) -> bool:
    try:
        algo, n, r, p, salt_b64, dk_b64 = stored.split("$")
        salt = base64.b64decode(salt_b64, validate=True)
        digest = base64.b64decode(dk_b64, validate=True)
        return (
            algo == "scrypt"
            and int(n) == SCRYPT_N
            and int(r) == SCRYPT_R
            and int(p) == SCRYPT_P
            and len(salt) == 16
            and len(digest) == SCRYPT_DKLEN
        )
    except (ValueError, TypeError):
        return False


# Hash of a random password: verifying against it keeps the timing of a login for an
# unknown e-mail address close to that of a wrong password (no account enumeration).
DUMMY_HASH = hash_password(secrets.token_urlsafe(16))


def new_token() -> str:
    return secrets.token_urlsafe(32)


def token_digest(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def password_problem(password: str, email: str | None = None) -> str | None:
    if len(password) < PASSWORD_MIN:
        return f"Use at least {PASSWORD_MIN} characters."
    if len(password) > PASSWORD_MAX:
        return f"Use at most {PASSWORD_MAX} characters."
    if not re.search(r"[A-Za-z]", password) or not re.search(r"\d", password):
        return "Include at least one letter and one number."
    if email and password.strip().lower() == email.strip().lower():
        return "Do not use your email address as the password."
    return None


def normalise_email(email: str) -> str:
    return email.strip().lower()


def check_admin_password(settings, password: str) -> bool:
    """Verify an admin login attempt against ADMIN_PASSWORD or ADMIN_PASSWORD_HASH.

    Always performs one scrypt verification so timing does not reveal which mode is used."""
    import hmac

    plain = getattr(settings, "admin_password", "") or ""
    if plain:
        verify_password(password, DUMMY_HASH)
        return hmac.compare_digest(password.encode(), plain.encode())
    stored = (getattr(settings, "admin_password_hash", "") or "").strip()
    return verify_password(password, stored or DUMMY_HASH) and bool(stored)
