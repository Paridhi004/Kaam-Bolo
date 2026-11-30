import json
import sqlite3
from pathlib import Path


def connect(db_path: str | Path) -> sqlite3.Connection:
    path = Path(db_path)
    if str(path) != ":memory:":
        path.parent.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(str(path), timeout=10)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")
    return connection


def create_tables(db_path: str | Path) -> None:
    with connect(db_path) as connection:
        connection.execute(
            """
            CREATE TABLE IF NOT EXISTS visits (
                id TEXT PRIMARY KEY,
                visit_type TEXT NOT NULL,
                patient_name TEXT NOT NULL,
                pregnancy_month INTEGER,
                bp_systolic INTEGER,
                bp_diastolic INTEGER,
                medicines TEXT NOT NULL,
                next_visit TEXT,
                flags TEXT NOT NULL,
                raw_transcript TEXT NOT NULL,
                transcripts TEXT NOT NULL,
                parse_source TEXT NOT NULL,
                confirmed_at TEXT NOT NULL,
                created_at TEXT NOT NULL,
                received_at TEXT NOT NULL
            )
            """
        )
        _migrate(connection)


def _column_names(connection: sqlite3.Connection, table: str) -> set[str]:
    return {row["name"] for row in connection.execute(f"PRAGMA table_info({table})")}


def _migrate(connection: sqlite3.Connection) -> None:
    """Additive, idempotent schema changes for databases created by older versions."""
    if "patient_id" not in _column_names(connection, "visits"):
        connection.execute("ALTER TABLE visits ADD COLUMN patient_id TEXT")
    connection.execute(
        "CREATE INDEX IF NOT EXISTS idx_visits_confirmed_at ON visits (confirmed_at DESC)"
    )
    connection.execute(
        "CREATE INDEX IF NOT EXISTS idx_visits_patient_id ON visits (patient_id)"
    )


def serialize_list(values: list[str]) -> str:
    return json.dumps(values, ensure_ascii=False)
