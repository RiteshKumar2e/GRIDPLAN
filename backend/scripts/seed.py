"""Load a sample plant into ONE existing account's workspace (development / evaluation only).

    python -m scripts.seed --email someone@example.com            # refuses if that workspace has orders
    python -m scripts.seed --email someone@example.com --replace  # overwrite that account's planning data

Nothing is ever seeded automatically: new accounts start with an empty workspace.

The data describes a fictional automotive-components plant and is labelled as
demonstration data everywhere in the UI.  The planning horizon starts
tomorrow at 00:00 (plant time), so every planned order lies in the future;
the dashboard tariff status always reflects the real current hour.
"""
from __future__ import annotations

import argparse
import sys
from datetime import date, timedelta

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import ConfigurationError, get_settings
from app.core.security import normalise_email
from app.database.session import build_engine
from app.database.tenancy import set_owner
from app.models import Order, User
from app.services.sample_plant import DEMO_NOTE, demo_dataset, load_dataset  # noqa: F401  (re-exported)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--email", required=True, help="the existing account whose workspace receives the sample plant")
    parser.add_argument("--replace", action="store_true", help="replace that account's existing planning data")
    args = parser.parse_args()
    try:
        cfg = get_settings()
    except ConfigurationError as exc:
        print(f"Configuration error: {exc}", file=sys.stderr)
        return 2
    engine = build_engine(cfg.turso_database_url, cfg.turso_auth_token)
    with Session(engine, expire_on_commit=False) as db:
        user = db.scalar(select(User).where(User.email == normalise_email(args.email)))
        if user is None:
            print("No account with that email exists. Register it first.", file=sys.stderr)
            return 1
        set_owner(db, user.id)
        existing = db.scalar(select(func.count()).select_from(Order)) or 0
        if existing and not args.replace:
            print(f"That workspace already holds {existing} orders. Re-run with --replace to overwrite it.",
                  file=sys.stderr)
            return 1
        data = load_dataset(db, user.id, date.today() + timedelta(days=1))
    print(f"Loaded the sample plant into account #{user.id}: {len(data['machines'])} machines, "
          f"{len(data['orders'])} orders, {len(data['tariffs'])} tariff profiles.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
