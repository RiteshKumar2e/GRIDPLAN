"""Generate a scrypt hash for ADMIN_PASSWORD_HASH; the plaintext is never printed.

Run with: python -m scripts.hash_admin_password
"""
from getpass import getpass

from app.core.security import hash_password, password_problem


def main() -> int:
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
