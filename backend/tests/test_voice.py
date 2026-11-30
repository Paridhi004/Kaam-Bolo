from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app import config
from app.main import create_app
from app.routes import voice
from app.services import sarvam


@pytest.fixture
def client(tmp_path: Path) -> Iterator[TestClient]:
    voice._requests_by_ip.clear()
    voice._tts_cache.clear()
    voice._tts_cache_bytes = 0
    with TestClient(create_app(tmp_path / "voice.db")) as test_client:
        yield test_client


def test_capabilities_and_routes_without_key(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(config, "SARVAM_API_KEY", "")
    assert client.get("/api/voice/capabilities").json() == {"stt": False, "tts": False}
    assert client.post(
        "/api/voice/stt",
        files={"audio": ("voice.webm", b"audio", "audio/webm")},
        data={"language": "hi-IN"},
    ).status_code == 503
    assert client.post(
        "/api/voice/tts",
        json={"text": "नमस्ते", "language": "hi-IN"},
    ).status_code == 503


def test_capabilities_are_enabled_with_a_key(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(config, "SARVAM_API_KEY", "configured")
    assert client.get("/api/voice/capabilities").json() == {"stt": True, "tts": True}


def test_stt_success_and_upstream_failure(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(config, "SARVAM_API_KEY", "test-key")

    async def successful_transcription(audio: bytes, content_type: str, language: str) -> str:
        assert (audio, content_type, language) == (b"audio", "audio/webm", "hi-IN")
        return "नमस्ते"

    monkeypatch.setattr(sarvam, "transcribe", successful_transcription)
    response = client.post(
        "/api/voice/stt",
        files={"audio": ("voice.webm", b"audio", "audio/webm")},
        data={"language": "hi-IN"},
    )
    assert response.status_code == 200
    assert response.json() == {"transcript": "नमस्ते"}

    async def failed_transcription(*_: object) -> str:
        raise sarvam.SarvamError("upstream private response")

    monkeypatch.setattr(sarvam, "transcribe", failed_transcription)
    failed = client.post(
        "/api/voice/stt",
        files={"audio": ("voice.webm", b"audio", "audio/webm")},
        data={"language": "hi-IN"},
    )
    assert failed.status_code == 502
    assert "private" not in failed.text


def test_tts_success_failure_and_cache(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(config, "SARVAM_API_KEY", "test-key")
    calls = 0

    async def synthesize(text: str, language: str) -> tuple[bytes, str]:
        nonlocal calls
        calls += 1
        assert (text, language) == ("नमस्ते", "hi-IN")
        return b"wav-audio", "audio/wav"

    monkeypatch.setattr(sarvam, "synthesize", synthesize)
    first = client.post("/api/voice/tts", json={"text": "नमस्ते", "language": "hi-IN"})
    second = client.post("/api/voice/tts", json={"text": "नमस्ते", "language": "hi-IN"})
    assert first.status_code == second.status_code == 200
    assert first.content == second.content == b"wav-audio"
    assert first.headers["content-type"] == "audio/wav"
    assert calls == 1

    voice._tts_cache.clear()
    voice._tts_cache_bytes = 0

    async def failed_synthesis(*_: object) -> tuple[bytes, str]:
        raise sarvam.SarvamError("upstream private response")

    monkeypatch.setattr(sarvam, "synthesize", failed_synthesis)
    failed = client.post("/api/voice/tts", json={"text": "hello", "language": "en-IN"})
    assert failed.status_code == 502
    assert "private" not in failed.text


def test_stt_rejects_oversize_upload(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(config, "SARVAM_API_KEY", "test-key")
    response = client.post(
        "/api/voice/stt",
        files={"audio": ("voice.webm", b"x" * (2 * 1024 * 1024 + 1), "audio/webm")},
        data={"language": "hi-IN"},
    )
    assert response.status_code == 413


def test_tts_rejects_text_over_limit(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(config, "SARVAM_API_KEY", "test-key")
    response = client.post(
        "/api/voice/tts",
        json={"text": "a" * 301, "language": "en-IN"},
    )
    assert response.status_code == 422


def test_voice_routes_are_rate_limited_per_ip(client: TestClient) -> None:
    for _ in range(30):
        response = client.post(
            "/api/voice/tts",
            json={"text": "hello", "language": "en-IN"},
        )
        assert response.status_code == 503
    limited = client.post(
        "/api/voice/tts",
        json={"text": "hello", "language": "en-IN"},
    )
    assert limited.status_code == 429
