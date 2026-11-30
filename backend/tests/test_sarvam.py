import asyncio
import base64

import httpx
import pytest

from app import config
from app.services import sarvam


class MockAsyncClient:
    def __init__(self, response: httpx.Response, captured: dict[str, object]) -> None:
        self.response = response
        self.captured = captured

    async def __aenter__(self) -> "MockAsyncClient":
        return self

    async def __aexit__(self, *_: object) -> None:
        return None

    async def post(self, url: str, **kwargs: object) -> httpx.Response:
        self.captured["url"] = url
        self.captured["kwargs"] = kwargs
        return self.response


def mock_client(
    monkeypatch: pytest.MonkeyPatch,
    response: httpx.Response,
    captured: dict[str, object],
) -> None:
    def create_client(*, timeout: httpx.Timeout) -> MockAsyncClient:
        captured["timeout"] = timeout
        return MockAsyncClient(response, captured)

    monkeypatch.setattr(sarvam.httpx, "AsyncClient", create_client)


def test_sarvam_defaults_match_documented_models() -> None:
    assert config.SARVAM_STT_MODEL == "saaras:v3"
    assert config.SARVAM_STT_MODE == "codemix"
    assert config.SARVAM_TTS_MODEL == "bulbul:v3"
    assert config.SARVAM_TTS_VOICE == "shubh"


def test_transcribe_uses_documented_multipart_fields(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(config, "SARVAM_API_KEY", "test-key")
    response = httpx.Response(
        200,
        json={"transcript": "  नमस्ते  "},
        request=httpx.Request("POST", sarvam.STT_URL),
    )
    captured: dict[str, object] = {}
    mock_client(monkeypatch, response, captured)

    transcript = asyncio.run(sarvam.transcribe(b"audio", "audio/webm;codecs=opus", "hi-IN"))

    assert transcript == "नमस्ते"
    timeout = captured["timeout"]
    request_kwargs = captured["kwargs"]
    assert isinstance(timeout, httpx.Timeout) and timeout.read == 8.0
    assert isinstance(request_kwargs, dict)
    assert request_kwargs["headers"] == {"api-subscription-key": "test-key"}
    assert request_kwargs["files"] == {"file": ("recording.webm", b"audio", "audio/webm")}
    assert request_kwargs["data"] == {
        "model": config.SARVAM_STT_MODEL,
        "mode": config.SARVAM_STT_MODE,
        "language_code": "hi-IN",
    }


def test_synthesize_decodes_documented_audio_response(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(config, "SARVAM_API_KEY", "test-key")
    audio = b"wav-audio"
    response = httpx.Response(
        200,
        json={"audios": [base64.b64encode(audio).decode("ascii")]},
        request=httpx.Request("POST", sarvam.TTS_URL),
    )
    captured: dict[str, object] = {}
    mock_client(monkeypatch, response, captured)

    result = asyncio.run(sarvam.synthesize("नमस्ते", "hi-IN"))

    assert result == (audio, "audio/wav")
    timeout = captured["timeout"]
    request_kwargs = captured["kwargs"]
    assert isinstance(timeout, httpx.Timeout) and timeout.read == 6.0
    assert isinstance(request_kwargs, dict)
    assert request_kwargs["json"] == {
        "text": "नमस्ते",
        "language_code": "hi-IN",
        "model": config.SARVAM_TTS_MODEL,
        "speaker": config.SARVAM_TTS_VOICE,
        "output_audio_codec": "wav",
    }


def test_upstream_http_failure_is_mapped_without_response_body(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(config, "SARVAM_API_KEY", "test-key")
    response = httpx.Response(
        503,
        text="sensitive upstream response",
        request=httpx.Request("POST", sarvam.TTS_URL),
    )
    mock_client(monkeypatch, response, {})

    with pytest.raises(sarvam.SarvamError, match="HTTP 503") as error:
        asyncio.run(sarvam.synthesize("hello", "en-IN"))
    assert "sensitive" not in str(error.value)


def test_missing_key_and_unsupported_audio_are_clean_errors(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(config, "SARVAM_API_KEY", "")
    with pytest.raises(sarvam.SarvamError, match="key is not set"):
        asyncio.run(sarvam.transcribe(b"audio", "audio/webm", "hi-IN"))

    monkeypatch.setattr(config, "SARVAM_API_KEY", "test-key")
    with pytest.raises(sarvam.SarvamError, match="Unsupported audio"):
        asyncio.run(sarvam.transcribe(b"audio", "application/octet-stream", "hi-IN"))
