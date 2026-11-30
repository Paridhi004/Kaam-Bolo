# Kaam Bolo

Kaam Bolo is a voice-first prototype for ASHA workers in India to record antenatal care (ANC) visits, review locally calculated illustrative claim estimates, and keep records on the device when connectivity is unavailable. It supports Hindi/English voice input, typed entry, guided follow-up, and optional synchronization to a small FastAPI service.

## Quick start with Docker

From a fresh clone, run these commands from the repository root. Replace the clone URL and directory with the values for your repository:

```sh
git clone <repository-url>
cd <repository-directory>
docker compose up --build
```

Open [http://localhost:8080](http://localhost:8080). No `.env` file or API key is required. The first build may take a few minutes. Stop the app with `Ctrl+C`; use `docker compose down` to stop and remove the containers while keeping the database volume.

The microphone and browser speech recognition work in Chrome on `localhost` or an HTTPS origin only. Browser speech recognition requires an internet connection. Saving confirmed visits works offline because records are stored on the device.

## Try the demo

Use the **Load demo data** button to create eight explicitly fictional local records (six complete and two incomplete). **Clear demo data** removes only those demo records. Then try these example sentences in the visit recorder:

- `Sunita, saat mahine pregnant, BP 130 by 90, iron ki goli di, agla checkup 12 tareekh`
- `Rekha ka aathva mahina chal raha hai, BP 110 by 70, calcium di, agla checkup kal`
- `सुनीता सात महीने प्रेग्नेंट बीपी 130 बाय 90 आयरन की गोली दी अगला चेकअप 12 तारीख`

Say or type **“Mera claim banao”** to open the current-month claim summary, or **“Is mahine kitna bana?”** to hear and see the earnings estimate. Amounts are illustrative only, not official.

## Run without Docker

### Backend

From the repository root, create and activate a virtual environment, then install requirements:

```powershell
cd backend
py -3 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

On macOS/Linux, activate with `source .venv/bin/activate` instead. The backend uses `./data/kaambolo.db` by default (relative to `backend/`).

### Frontend

In another terminal, from the repository root:

```powershell
cd frontend
npm ci
npm run dev
```

Open the localhost URL printed by Vite. Its development server proxies `/api` to `http://localhost:8000`.

### Tests

Run the backend tests from `backend/` with its virtual environment active:

```powershell
python -m pytest
```

Run frontend tests and the production build from `frontend/`:

```powershell
npm test
npm run build
```

## Configuration

Optional environment variables and safe defaults are listed in [`.env.example`](./.env.example). Docker Compose runs with no `.env` file and no keys; the app then uses browser speech exactly as before. To enable the optional Sarvam voice provider, copy `.env.example` to `.env`, set `SARVAM_API_KEY` there, and run `docker compose up --build`. The key is passed only to the backend container; do not put it in frontend configuration or commit `.env`.

Sarvam defaults are STT `saaras:v3` in `codemix` mode and TTS `bulbul:v3` with speaker `shubh`. They can be changed with `SARVAM_STT_MODEL`, `SARVAM_STT_MODE`, `SARVAM_TTS_MODEL`, and `SARVAM_TTS_VOICE`. Recordings stop after 25 seconds to stay below Sarvam REST's 30-second limit. If Sarvam is unavailable during a voice operation, the app falls back to browser speech.

## Limitations

- There is no authentication or authorization. Use made-up patient data only; do not enter real patient information.
- Incentive rates are illustrative and are not official benefit or payment guidance.
- The rule-based parser is tuned to a few sentence patterns, and name extraction is simple; review every parsed record before confirming it.
- Browser speech recognition requires internet access even though locally saved visits do not.

## Architecture

The React/Vite single-page app saves visits in browser IndexedDB first, calculates claims on-device, and optionally syncs confirmed records to the FastAPI backend. The backend validates records and stores them in SQLite in the persistent `kaambolo-data` Docker volume. Nginx serves the frontend and proxies same-origin `/api/` requests to the backend.

## Folder map

```text
backend/
  app/                 FastAPI app, validation, SQLite helpers, and routes
  tests/               Backend API tests
  Dockerfile           Python API image
frontend/
  src/                 React UI, parser, local DB, sync, claims, and voice
  Dockerfile           Vite build and Nginx runtime image
  nginx.conf           SPA fallback and API reverse proxy
docker-compose.yml     Backend, frontend, health check, and database volume
.env.example           Optional configuration defaults
README.md              Setup, demo, and limitations
```
