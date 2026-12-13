# VibeWave AI

VibeWave AI is a responsive music discovery and generation app. Describe a moment to get a DeepSeek vibe summary and five unique playable iTunes/Audius previews, or generate an original clip with Hugging Face MusicGen. Sign in to save and manage personal playlists.

## Stack

- **Web:** Bootstrap 5, HTML, CSS, and browser JavaScript
- **API and accounts:** Node.js 20+, Express, bcrypt password hashes, and signed JWT sessions
- **Database:** PostgreSQL through `pg` (`DATABASE_URL`) for deployments; an in-memory store for local development without a database
- **Music discovery and generation:** Python 3.10+, FastAPI, DeepSeek, iTunes, Audius, and the Hugging Face Inference API
- **Hosting:** Vercel Node.js and Python functions

## Run locally

Requirements: Node.js 20.19 or newer and Python 3.10 or newer.

1. Install the Node dependencies and copy the environment template:

   ```powershell
   npm install
   Copy-Item .env.example .env
   ```

2. Generate a random secret and paste it into `.env` as `JWT_SECRET` (at least 32 characters):

   ```powershell
   py -c "import secrets; print(secrets.token_urlsafe(48))"
   ```

3. Install and start the Python API in a second terminal:

   ```powershell
   py -m venv .venv
   .\.venv\Scripts\Activate.ps1
   py -m pip install -r requirements.txt
   uvicorn python_service:app --host 127.0.0.1 --port 8000
   ```

4. In the first terminal, start the Node app:

   ```powershell
   npm run dev
   ```

   Open `http://localhost:3000`. Node serves the frontend and auth/playlist APIs, and proxies `/api/find_music` and `/api/generate` to the local Python service. Without `DATABASE_URL`, local user and playlist data lives in memory and resets when the Node process restarts. To test PostgreSQL locally, set `DATABASE_URL` to a development Postgres/Neon connection string.

Run Node tests with `npm test` and Python endpoint tests with `py -m unittest discover -s tests -p "test_*.py"`.

## Environment variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `JWT_SECRET` | Yes | Random signing key for seven-day bearer tokens; use a different value in each environment. |
| `DATABASE_URL` | Production | PostgreSQL connection string from Vercel Postgres or Neon; tables and indexes are initialized on first use. |
| `DEEPSEEK_API_KEY` | No | Enables AI analysis of vibe descriptions. Find mode uses keyword-based searches if this is missing or DeepSeek is unavailable. |
| `DEEPSEEK_MODEL` | No | DeepSeek chat model; defaults to `deepseek-chat`. |
| `HF_TOKEN` | Generate mode | Hugging Face token with permission to use the selected inference model. |
| `MUSICGEN_MODEL` | No | Hugging Face model id; defaults to `facebook/musicgen-small`. |
| `ALLOWED_ORIGINS` | No | Comma-separated browser origins allowed by the APIs. Defaults to `http://localhost:3000`. |
| `AUDIUS_API_URL` | No | Audius API gateway; defaults to `https://api.audius.co`. |
| `AUDIUS_APP_NAME` | No | Audius application identifier sent with API requests. |
| `PYTHON_SERVICE_URL` | Local Node | Python service URL; defaults in `.env.example` to `http://127.0.0.1:8000`. |
| `PORT` | No | Local Node port; defaults to `3000`. |

Find mode falls back to keyword extraction plus iTunes/Audius lookup if DeepSeek is not configured or fails. It returns up to five unique tracks with HTTPS previews; if the providers have fewer than five playable results, the response explains how many were found. If both providers fail, Find still returns a successful response with no tracks and a provider status message. Generation requires `HF_TOKEN`; Hugging Face latency and cold starts can vary. No credentials are bundled in the app.

## Deploy to Vercel

Vercel's documented file-based `/api` functions support both Node.js and Python entrypoints in one project when no Python framework preset takes over the project. This repository pins the **Other** preset (`"framework": null`) so `api/index.js` and the FastAPI ASGI entrypoints `api/find_music.py` and `api/generate.py` are built as separate functions. See [Vercel Python functions in `/api`](https://vercel.com/docs/functions/runtimes/python/api-directory) and [Vercel function configuration](https://vercel.com/docs/project-configuration/vercel-json).

1. Import the GitHub repository into Vercel and select the `egorzhmurov-vibewave-ai` branch, or use the Vercel dashboard to connect the repository for automatic deployments. The `vercel.json` routes Find and Generate to their Python functions and the remaining `/api/*` routes to Node.
2. Create/connect a Vercel Postgres or Neon database and provide its connection string as `DATABASE_URL`. Confirm the database role can create the application tables/indexes on first use.
3. Add these environment variables in **Project Settings → Environment Variables**:
   - `JWT_SECRET`: a new random value of at least 32 characters.
   - `DATABASE_URL`: the Postgres connection string.
   - `DEEPSEEK_API_KEY` and `HF_TOKEN` to enable their corresponding features.
   - `ALLOWED_ORIGINS`: the deployed site origin(s), without a trailing slash.
4. Redeploy after setting environment variables. Production requests fail clearly if `DATABASE_URL` is missing; the in-memory local fallback is intentionally not used in Vercel.

Each Python endpoint has a 60-second function timeout configured. Generation responds with JSON containing an `audio_data` base64 data URI, duration, and MIME type. Hugging Face model loading returns a retryable cold-start message. Vercel's Python runtime and mixed Node/Python `/api` functions are documented platform capabilities; no separate hosted Python URL is required on Vercel.

## API

- `GET /api/health` — liveness check
- `POST /api/auth/register` and `POST /api/auth/login` — create an account or start a session
- `GET /api/me` — current account (Bearer token)
- `POST /api/find_music` — Python DeepSeek analysis or keyword fallback, then up to five unique iTunes/Audius tracks with playable HTTPS preview URLs
- `GET /api/playlists`, `POST /api/playlists`, `DELETE /api/playlists/:id` — authenticated playlist management
- `POST /api/generate` — MusicGen generation returning JSON with base64 audio data URI

Passwords are hashed with bcrypt; playlist routes require a valid JWT and only return or modify the signed-in user's playlists. Configure CORS origins, keep environment secrets out of source control, and use PostgreSQL rather than the in-memory development fallback for production.
