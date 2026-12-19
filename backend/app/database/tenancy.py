"""Per-account data isolation.

Every planning table carries ``owner_id`` (the account that owns the row).  The
owner is attached to the SQLAlchemy session once per request (``set_owner``), and
two session events then do the rest:

* ``do_orm_execute`` adds ``owner_id = :owner`` to every ORM SELECT/UPDATE/DELETE
  touching an owned table, including relationship and ``Session.get`` loads, so a
  query cannot forget the filter.
* ``before_flush`` stamps ``owner_id`` on new rows, so inserts land in the right account.

Administrator endpoints call ``bypass`` to read across accounts.  Scripts that open a
session without an owner see everything (that is how migrations and seeding work).
"""
from __future__ import annotations

from sqlalchemy import ForeignKey, Integer, event
from sqlalchemy.orm import Mapped, Session, declared_attr, mapped_column, with_loader_criteria

OWNER_KEY = "gridplan_owner_id"
BYPASS_KEY = "gridplan_tenant_bypass"


class OwnedMixin:
    """Adds the owning account to a table."""

    @declared_attr
    def owner_id(cls) -> Mapped[int]:  # noqa: N805 - SQLAlchemy declared_attr signature
        return mapped_column(Integer, ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False)


def set_owner(session: Session, user_id: int) -> None:
    session.info[OWNER_KEY] = user_id


def current_owner(session: Session) -> int | None:
    return session.info.get(OWNER_KEY)


def bypass(session: Session) -> None:
    """Administrator access: stop filtering this session by owner."""
    session.info[BYPASS_KEY] = True


class MissingOwner(RuntimeError):
    """A row for an owned table was added while no account is attached to the session."""


def install(session_cls: type[Session] = Session) -> None:
    @event.listens_for(session_cls, "do_orm_execute")
    def _scope_queries(state):  # pragma: no cover - exercised through the API tests
        if not (state.is_select or state.is_update or state.is_delete):
            return
        if state.session.info.get(BYPASS_KEY):
            return
        owner = state.session.info.get(OWNER_KEY)
        if owner is None:
            return
        state.statement = state.statement.options(
            with_loader_criteria(OwnedMixin, lambda cls: cls.owner_id == owner, include_aliases=True)
        )

    @event.listens_for(session_cls, "before_flush")
    def _stamp_owner(session, flush_context, instances):  # pragma: no cover
        owner = session.info.get(OWNER_KEY)
        for obj in session.new:
            if isinstance(obj, OwnedMixin) and getattr(obj, "owner_id", None) is None:
                if owner is None:
                    raise MissingOwner(f"{type(obj).__name__} has no owner and the session has no signed-in account.")
                obj.owner_id = owner
