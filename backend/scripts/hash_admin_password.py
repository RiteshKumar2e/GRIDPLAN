"""Generate a scrypt hash for ADMIN_PASSWORD_HASH; the plaintext is never printed.

Run with:
    python -m scripts.hash_admin_password          # make a new hash
    python -m scripts.hash_admin_password --check  # does a password match ADMIN_PASSWORD_HASH in backend/.env?
"""
import sys
from getpass import getpass
from pathlib import Path

from app.core.security import hash_password, password_problem


def check() -> int:
    from dotenv import dotenv_values

    from app.core.security import verify_password

    stored = (dotenv_values(Path(__file__).resolve().parents[1] / ".env").get("ADMIN_PASSWORD_HASH") or "").strip()
    if not stored:
        raise SystemExit("ADMIN_PASSWORD_HASH is not set in backend/.env.")
    ok = verify_password(getpass("Admin password to test: "), stored)
    print("MATCH: this password is the one in ADMIN_PASSWORD_HASH." if ok
          else "NO MATCH: this password does not produce ADMIN_PASSWORD_HASH. Generate a new hash from it.")
    return 0 if ok else 1


def main() -> int:
    if "--check" in sys.argv[1:]:
        return check()
    password = getpass("Initial admin password: ")
    confirmation = getpass("Confirm admin password: ")
    if password != confirmation:
        raise SystemExit("Passwords do not match.")
    problem = password_problem(password, "riteshgridplan@gmail.com")
    if problem:
        raise SystemExit(problem)
    print("\nSet this value as ADMIN_PASSWORD_HASH in backend/.env:\n")
    print(hash_password(password))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
