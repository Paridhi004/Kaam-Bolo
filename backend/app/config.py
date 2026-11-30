import os

DB_PATH = os.getenv("DB_PATH", "./data/kaambolo.db")
SARVAM_API_KEY = os.getenv("SARVAM_API_KEY", "")
SARVAM_STT_MODEL = os.getenv("SARVAM_STT_MODEL", "saaras:v3")
SARVAM_STT_MODE = os.getenv("SARVAM_STT_MODE", "codemix")
SARVAM_TTS_MODEL = os.getenv("SARVAM_TTS_MODEL", "bulbul:v3")
SARVAM_TTS_VOICE = os.getenv("SARVAM_TTS_VOICE", "shubh")
# Optional shared access token for the visit records API. When set, every
# /api/visits request must send "Authorization: Bearer <token>". When unset the
# API stays open so the demo starts with no secrets; do not run it like that
# with real patient data.
API_TOKEN = os.getenv("API_TOKEN", "").strip()
CORS_ORIGINS = [
    origin.strip()
    for origin in os.getenv("CORS_ORIGINS", "http://localhost:5173").split(",")
    if origin.strip()
]
