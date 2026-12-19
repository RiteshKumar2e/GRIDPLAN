"""SQLAlchemy dialect for Turso / libSQL built on the official ``libsql`` driver.

The upstream ``sqlalchemy-libsql`` package depends on ``libsql-experimental``,
which ships no Windows wheels.  ``libsql`` is its maintained successor with the
same DB-API surface, so this thin dialect reuses SQLAlchemy's SQLite SQL
compiler and talks to the remote Turso database through ``libsql``.

Only remote URLs are used by GRIDPLAN; no local database file is ever opened.
"""
from __future__ import annotations

from sqlalchemy import pool
from sqlalchemy.dialects import registry
from sqlalchemy.dialects.sqlite.pysqlite import SQLiteDialect_pysqlite


class SQLiteDialect_libsql(SQLiteDialect_pysqlite):
    driver = "libsql"
    supports_statement_cache = True

    @classmethod
    def import_dbapi(cls):  # noqa: D401 - SQLAlchemy hook
        import libsql

        return libsql

    @classmethod
    def get_pool_class(cls, url):
        # pysqlite picks SingletonThreadPool for "file-less" URLs (in-memory
        # databases).  Remote libSQL connections are ordinary network
        # connections and belong in a regular queue pool.
        return pool.QueuePool

    def on_connect(self):
        # pysqlite registers Python functions (e.g. REGEXP) through
        # create_function(), which remote libSQL connections do not support.
        return None

    def set_isolation_level(self, dbapi_connection, level):  # pragma: no cover
        return None

    def get_isolation_level(self, dbapi_connection):  # pragma: no cover
        return "SERIALIZABLE"

    def do_rollback(self, dbapi_connection):
        # The libSQL driver panics when rollback() is called without an open
        # transaction, which SQLAlchemy does whenever a connection is returned
        # to the pool.
        if getattr(dbapi_connection, "in_transaction", True):
            dbapi_connection.rollback()

    def do_commit(self, dbapi_connection):
        if getattr(dbapi_connection, "in_transaction", True):
            dbapi_connection.commit()

    def do_ping(self, dbapi_connection):
        # Remote libSQL (Hrana) streams expire after a short idle period and the
        # driver reports that as a plain ValueError, which SQLAlchemy would not
        # recognise as a disconnect.  Returning False makes the pool discard the
        # stale connection and open a fresh one.
        try:
            cursor = dbapi_connection.cursor()
            cursor.execute("SELECT 1")
            cursor.fetchall()
            return True
        except Exception:  # noqa: BLE001
            return False


registry.register("sqlite.libsql", __name__, "SQLiteDialect_libsql")
