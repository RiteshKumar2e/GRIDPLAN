"""Process-wide serialisation of write transactions.

A remote libSQL database accepts one write transaction at a time; concurrent
writers wait server-side and can fail with ``TRANSACTION_TIMEOUT``.  GRIDPLAN
therefore takes a re-entrant lock just before a session flushes (when libSQL
opens its write transaction) and releases it when the transaction ends.
Reads never take the lock.
"""
from __future__ import annotations

import threading

from sqlalchemy import event
from sqlalchemy.orm import Session

_WRITE_LOCK = threading.RLock()
_HELD_KEY = "_gridplan_write_lock_held"


def _acquire(session: Session) -> None:
    if not session.info.get(_HELD_KEY):
        _WRITE_LOCK.acquire()
        session.info[_HELD_KEY] = True


def _release(session: Session) -> None:
    if session.info.pop(_HELD_KEY, False):
        _WRITE_LOCK.release()


def install(session_cls: type[Session] = Session) -> None:
    event.listen(session_cls, "before_flush", lambda s, *_: _acquire(s))
    event.listen(session_cls, "after_commit", _release)
    event.listen(session_cls, "after_rollback", _release)
    event.listen(session_cls, "after_soft_rollback", lambda s, *_: _release(s))
    event.listen(session_cls, "after_transaction_end", lambda s, t: _release(s) if t.parent is None else None)


def write_transaction():
    """Context manager for raw (Core) write blocks outside an ORM flush."""
    return _WRITE_LOCK
