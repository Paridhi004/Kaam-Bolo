from collections.abc import Iterator
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app import config
from app.main import create_app


@pytest.fixture
def client(tmp_path: Path) -> Iterator[TestClient]:
    with TestClient(create_app(tmp_path / "test.db")) as test_client:
        yield test_client


def visit_payload(visit_id: str = "visit-1", **overrides: object) -> dict[str, object]:
    payload: dict[str, object] = {
        "id": visit_id,
        "visitType": "anc",
        "patientName": " Sunita ",
        "pregnancyMonth": 7,
        "bpSystolic": 130,
        "bpDiastolic": 90,
        "medicines": ["iron"],
        "nextVisit": "2026-12-12",
        "flags": [],
        "rawTranscript": "Sunita saat mahine",
        "transcripts": ["Sunita saat mahine"],
        "parseSource": "rules",
        "confirmedAt": "2026-11-28T10:00:00Z",
        "createdAt": "2026-11-28T10:00:00Z",
        "synced": False,
    }
    payload.update(overrides)
    return payload


def test_health(client: TestClient) -> None:
    assert client.get("/api/health").json() == {"status": "ok"}


def test_create_and_duplicate_are_idempotent(client: TestClient) -> None:
    first = client.post("/api/visits", json=visit_payload())
    duplicate = client.post("/api/visits", json=visit_payload(patientName="Different"))
    assert first.status_code == 201
    assert first.json()["patientName"] == "Sunita"
    assert first.json()["synced"] is True
    assert first.json()["receivedAt"]
    assert duplicate.status_code == 200
    assert len(client.get("/api/visits").json()) == 1
    assert client.get("/api/visits").json()[0]["patientName"] == "Sunita"


@pytest.mark.parametrize(
    "overrides",
    [
        {"confirmedAt": None},
        {"pregnancyMonth": 10},
        {"bpSystolic": 251},
        {"bpDiastolic": None},
        {"patientName": "  "},
        {"visitType": "other"},
    ],
)
def test_invalid_visit_rejected(client: TestClient, overrides: dict[str, object]) -> None:
    assert client.post("/api/visits", json=visit_payload(**overrides)).status_code == 422


def test_batch_accepts_good_visits_and_rejects_bad_ones(client: TestClient) -> None:
    response = client.post(
        "/api/visits/batch",
        json={"visits": [visit_payload(), visit_payload("bad", pregnancyMonth=0), "not a visit"]},
    )
    assert response.status_code == 200
    assert response.json()["accepted"] == ["visit-1"]
    assert response.json()["rejected"][0]["id"] == "bad"
    assert response.json()["rejected"][0]["reason"]
    assert response.json()["rejected"][1]["reason"] == "Visit must be a JSON object."


def test_get_orders_and_paginates(client: TestClient) -> None:
    earlier = datetime.now(timezone.utc)
    later = earlier + timedelta(minutes=1)
    client.post("/api/visits", json=visit_payload("old", confirmedAt=earlier.isoformat()))
    client.post("/api/visits", json=visit_payload("new", confirmedAt=later.isoformat()))
    assert [visit["id"] for visit in client.get("/api/visits?limit=1").json()] == ["new"]
    assert [visit["id"] for visit in client.get("/api/visits?offset=1").json()] == ["old"]


def test_delete_and_missing_id(client: TestClient) -> None:
    client.post("/api/visits", json=visit_payload())
    assert client.delete("/api/visits/visit-1").status_code == 204
    assert client.delete("/api/visits/visit-1").status_code == 404


def test_app_defaults_to_database_without_env_configuration(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.delenv("DB_PATH", raising=False)
    monkeypatch.delenv("CORS_ORIGINS", raising=False)
    monkeypatch.setattr(config, "DB_PATH", str(tmp_path / "default.db"))
    with TestClient(create_app()) as default_client:
        assert default_client.get("/api/health").status_code == 200
    assert (tmp_path / "default.db").exists()


def test_patient_id_round_trips(client: TestClient) -> None:
    response = client.post("/api/visits", json=visit_payload("visit-pid", patientId="P1"))
    assert response.status_code == 201
    assert response.json()["patientId"] == "P1"
    listed = client.get("/api/visits").json()
    assert listed[0]["patientId"] == "P1"


def test_token_required_when_configured(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(config, "API_TOKEN", "s3cret")
    assert client.get("/api/health").status_code == 200
    assert client.get("/api/visits").status_code == 401
    assert client.get("/api/visits", headers={"Authorization": "Bearer wrong"}).status_code == 401
    assert client.get("/api/visits", headers={"Authorization": "Bearer s3cret"}).status_code == 200
    assert client.delete("/api/visits/x").status_code == 401


def test_security_headers(client: TestClient) -> None:
    response = client.get("/api/health")
    assert response.headers["X-Content-Type-Options"] == "nosniff"
    assert response.headers["Cache-Control"] == "no-store"


def test_migrates_old_database_without_patient_id(tmp_path: Path) -> None:
    import sqlite3
    db_file = tmp_path / "old.db"
    with sqlite3.connect(db_file) as connection:
        connection.execute(
            "CREATE TABLE visits (id TEXT PRIMARY KEY, visit_type TEXT NOT NULL, patient_name TEXT NOT NULL,"
            " pregnancy_month INTEGER, bp_systolic INTEGER, bp_diastolic INTEGER, medicines TEXT NOT NULL,"
            " next_visit TEXT, flags TEXT NOT NULL, raw_transcript TEXT NOT NULL, transcripts TEXT NOT NULL,"
            " parse_source TEXT NOT NULL, confirmed_at TEXT NOT NULL, created_at TEXT NOT NULL, received_at TEXT NOT NULL)"
        )
    with TestClient(create_app(db_file)) as migrated:
        assert migrated.post("/api/visits", json=visit_payload("after-migration", patientId="P2")).status_code == 201
