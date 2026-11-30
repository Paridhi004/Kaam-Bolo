import base64
import binascii

import httpx

from app import config

STT_URL = "https://api.sarvam.ai/speech-to-text"
TTS_URL = "https://api.sarvam.ai/text-to-speech"


class SarvamError(Exception):
    pass


def _api_key() -> str:
    if not config.SARVAM_API_KEY.strip():
        raise SarvamError("Sarvam API key is not set.")
    return config.SARVAM_API_KEY.strip()


def _raise_for_upstream(response: httpx.Response) -> None:
    if response.is_error:
        raise SarvamError(f"Sarvam returned HTTP {response.status_code}.")


async def transcribe(audio_bytes: bytes, content_type: str, language_code: str) -> str:
    api_key = _api_key()
    media_type = content_type.split(";", maxsplit=1)[0].strip().lower()
    extensions = {
        "audio/webm": "webm",
        "audio/ogg": "ogg",
        "audio/opus": "opus",
        "audio/mp4": "mp4",
        "audio/mpeg": "mp3",
        "audio/wav": "wav",
        "audio/x-wav": "wav",
    }
    extension = extensions.get(media_type)
    if extension is None:
        raise SarvamError("Unsupported audio type.")

    try:
        async with httpx.AsyncClient(timeout=httpx.Timeout(8.0)) as client:
            response = await client.post(
                STT_URL,
                headers={"api-subscription-key": api_key},
                files={"file": (f"recording.{extension}", audio_bytes, media_type)},
                data={
                    "model": config.SARVAM_STT_MODEL,
                    "mode": config.SARVAM_STT_MODE,
                    "language_code": language_code,
                },
            )
        _raise_for_upstream(response)
        payload: object = response.json()
        transcript = payload.get("transcript") if isinstance(payload, dict) else None
        if not isinstance(transcript, str) or not transcript.strip():
            raise SarvamError("Sarvam returned an invalid transcript.")
        return transcript.strip()
    except httpx.TimeoutException as error:
        raise SarvamError("Sarvam speech recognition timed out.") from error
    except httpx.HTTPError as error:
        raise SarvamError("Could not reach Sarvam speech recognition.") from error
    except (ValueError, KeyError) as error:
        raise SarvamError("Sarvam returned an invalid response.") from error


async def synthesize(text: str, language_code: str) -> tuple[bytes, str]:
    api_key = _api_key()
    try:
        async with httpx.AsyncClient(timeout=httpx.Timeout(6.0)) as client:
            response = await client.post(
                TTS_URL,
                headers={"api-subscription-key": api_key},
                json={
                    "text": text,
                    "language_code": language_code,
                    "model": config.SARVAM_TTS_MODEL,
                    "speaker": config.SARVAM_TTS_VOICE,
                    "output_audio_codec": "wav",
                },
            )
        _raise_for_upstream(response)
        payload: object = response.json()
        audios = payload.get("audios") if isinstance(payload, dict) else None
        if not isinstance(audios, list) or not audios:
            raise SarvamError("Sarvam returned invalid audio.")
        audio_parts = [audio for audio in audios if isinstance(audio, str)]
        if len(audio_parts) != len(audios):
            raise SarvamError("Sarvam returned invalid audio.")
        try:
            audio_bytes = base64.b64decode("".join(audio_parts), validate=True)
        except (binascii.Error, ValueError) as error:
            raise SarvamError("Sarvam returned invalid audio.") from error
        if not audio_bytes:
            raise SarvamError("Sarvam returned empty audio.")
        return audio_bytes, "audio/wav"
    except httpx.TimeoutException as error:
        raise SarvamError("Sarvam speech synthesis timed out.") from error
    except httpx.HTTPError as error:
        raise SarvamError("Could not reach Sarvam speech synthesis.") from error
    except (ValueError, KeyError) as error:
        raise SarvamError("Sarvam returned an invalid response.") from error
