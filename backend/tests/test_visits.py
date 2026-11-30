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
