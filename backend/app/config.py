import os

DB_PATH = os.getenv("DB_PATH", "./data/kaambolo.db")
CORS_ORIGINS = [
    origin.strip()
    for origin in os.getenv("CORS_ORIGINS", "http://localhost:5173").split(",")
    if origin.strip()
]
