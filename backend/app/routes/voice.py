import json
import threading
import time
from collections import OrderedDict, deque
from email import policy
from email.parser import BytesParser
from typing import Literal

from fastapi import APIRouter, HTTPException, Request, Response
from pydantic import BaseModel, Field, ValidationError

from app import config
from app.services import sarvam

router = APIRouter(prefix="/api/voice")
MAX_AUDIO_BYTES = 2 * 1024 * 1024
MAX_MULTIPART_BYTES = MAX_AUDIO_BYTES + 64 * 1024
RATE_LIMIT = 30
RATE_WINDOW_SECONDS = 60.0
_rate_lock = threading.Lock()
_requests_by_ip: dict[str, deque[float]] = {}
_tts_cache: OrderedDict[tuple[str, str], tuple[bytes, str]] = OrderedDict()
_tts_cache_lock = threading.Lock()
_TTS_CACHE_CAPACITY = 64
_TTS_CACHE_MAX_BYTES = 4 * 1024 * 1024
_tts_cache_bytes = 0


class TTSRequest(BaseModel):
    text: str = Field(min_length=1, max_length=300)
    language: Literal["hi-IN", "en-IN"]


def _check_rate_limit(request: Request) -> None:
    client_ip = request.headers.get("x-real-ip") or (
        request.client.host if request.client else "unknown"
    )
    now = time.monotonic()
    with _rate_lock:
        timestamps = _requests_by_ip.setdefault(client_ip, deque())
        while timestamps and now - timestamps[0] >= RATE_WINDOW_SECONDS:
            timestamps.popleft()
        if len(timestamps) >= RATE_LIMIT:
            raise HTTPException(status_code=429, detail="Too many voice requests. Please wait a moment.")
        timestamps.append(now)


def _parse_multipart(content_type: str, body: bytes) -> dict[str, tuple[bytes, str | None]]:
    message = BytesParser(policy=policy.default).parsebytes(
        b"Content-Type: " + content_type.encode("latin-1") + b"\r\n"
        b"MIME-Version: 1.0\r\n\r\n" + body
    )
    if not message.is_multipart():
        raise HTTPException(status_code=400, detail="Expected a multipart audio upload.")

    fields: dict[str, tuple[bytes, str | None]] = {}
    for part in message.iter_parts():
        name = part.get_param("name", header="content-disposition")
        if not isinstance(name, str):
            continue
        value = part.get_payload(decode=True)
        if not isinstance(value, bytes):
            value = b""
        fields[name] = (value, part.get_content_type() if part.get_filename() else None)
    return fields


async def _read_limited_body(request: Request) -> bytes:
    chunks: list[bytes] = []
    total = 0
    async for chunk in request.stream():
        total += len(chunk)
        if total > MAX_MULTIPART_BYTES:
            raise HTTPException(status_code=413, detail="Audio upload is too large.")
        chunks.append(chunk)
    return b"".join(chunks)


@router.get("/capabilities")
def capabilities() -> dict[str, bool]:
    configured = bool(config.SARVAM_API_KEY.strip())
    return {"stt": configured, "tts": configured}


@router.post("/stt")
async def speech_to_text(request: Request) -> dict[str, str]:
    _check_rate_limit(request)
    if not config.SARVAM_API_KEY.strip():
        raise HTTPException(status_code=503, detail="Sarvam API key is not set.")

    body = await _read_limited_body(request)
    fields = _parse_multipart(request.headers.get("content-type", ""), body)
    audio, content_type = fields.get("audio", (b"", None))
    language_bytes, _ = fields.get("language", (b"", None))
    language = language_bytes.decode("utf-8", errors="replace")
    if not audio or content_type is None:
        raise HTTPException(status_code=422, detail="Audio file is required.")
    if len(audio) > MAX_AUDIO_BYTES:
        raise HTTPException(status_code=413, detail="Audio file must be 2 MB or smaller.")
    if language not in {"hi-IN", "en-IN"}:
        raise HTTPException(status_code=422, detail="Language must be hi-IN or en-IN.")
    if content_type not in {
        "audio/webm",
        "audio/ogg",
        "audio/opus",
        "audio/mp4",
        "audio/mpeg",
        "audio/wav",
        "audio/x-wav",
    }:
        raise HTTPException(status_code=415, detail="Unsupported audio type.")

    try:
        transcript = await sarvam.transcribe(audio, content_type, language)
    except sarvam.SarvamError as error:
        raise HTTPException(status_code=502, detail="Sarvam speech recognition failed.") from error
    return {"transcript": transcript}


@router.post("/tts")
async def text_to_speech(request: Request) -> Response:
    global _tts_cache_bytes
    _check_rate_limit(request)
    if not config.SARVAM_API_KEY.strip():
        raise HTTPException(status_code=503, detail="Sarvam API key is not set.")
    try:
        payload = TTSRequest.model_validate(await request.json())
    except (ValidationError, json.JSONDecodeError, UnicodeDecodeError) as error:
        raise HTTPException(status_code=422, detail="Provide text (up to 300 characters) and a supported language.") from error
    text = payload.text.strip()
    if not text:
        raise HTTPException(status_code=422, detail="Text must not be empty.")

    cache_key = (text, payload.language)
    with _tts_cache_lock:
        cached = _tts_cache.get(cache_key)
        if cached is not None:
            _tts_cache.move_to_end(cache_key)
            audio, content_type = cached
            return Response(content=audio, media_type=content_type)

    try:
        audio, content_type = await sarvam.synthesize(text, payload.language)
    except sarvam.SarvamError as error:
        raise HTTPException(status_code=502, detail="Sarvam speech synthesis failed.") from error

    if len(audio) <= _TTS_CACHE_MAX_BYTES:
        with _tts_cache_lock:
            previous = _tts_cache.pop(cache_key, None)
            if previous is not None:
                _tts_cache_bytes -= len(previous[0])
            _tts_cache[cache_key] = (audio, content_type)
            _tts_cache_bytes += len(audio)
            while len(_tts_cache) > _TTS_CACHE_CAPACITY or _tts_cache_bytes > _TTS_CACHE_MAX_BYTES:
                _, (removed_audio, _) = _tts_cache.popitem(last=False)
                _tts_cache_bytes -= len(removed_audio)
    return Response(content=audio, media_type=content_type)
