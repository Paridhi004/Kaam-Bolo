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


def serialize_list(values: list[str]) -> str:
    return json.dumps(values, ensure_ascii=False)
