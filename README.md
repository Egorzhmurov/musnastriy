# VibeWave AI

VibeWave AI is a responsive music discovery and generation app. Describe a moment to get a DeepSeek vibe summary and playable iTunes/Audius previews, or generate an original clip with Hugging Face MusicGen. Sign in to save and manage personal playlists.

## Stack

- **Web:** Bootstrap 5, HTML, CSS, and browser JavaScript
- **API and accounts:** Node.js 20+, Express, bcrypt password hashes, and signed JWT sessions
- **Database:** MongoDB for durable deployments; a JSON file store for local development
- **Music generation:** Python 3.10+, FastAPI, and the Hugging Face Inference API
- **Hosting:** Vercel Node and Python functions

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

3. Install and start the Python service in a second terminal:

   ```powershell
   py -m venv .venv
   .\.venv\Scripts\Activate.ps1
   py -m pip install -r requirements.txt
   uvicorn api.generate:app --host 127.0.0.1 --port 8000
   ```

4. In the first terminal, start the Node app:

   ```powershell
   npm run dev
   ```

   Open `http://localhost:3000`. The Node app serves the frontend and API; it proxies `/api/generate` to the Python service on port 8000.

Run the focused Node tests with `npm test` and the Python endpoint tests with `py -m unittest discover -s tests -p "test_*.py"`.

## Environment variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `JWT_SECRET` | Yes | Random signing key for seven-day bearer tokens; use a different value in each environment. |
| `MONGODB_URI` | Production | MongoDB connection string for durable users and playlists. |
| `DATA_FILE` | No | Local JSON database path; defaults to `.data/vibewave.json`. |
| `ALLOW_FILE_DB` | No | Explicitly permits file storage in production. Do not enable on Vercel; its filesystem is not durable. |
| `DEEPSEEK_API_KEY` | Find mode | DeepSeek API key used to analyze vibe descriptions. |
| `DEEPSEEK_MODEL` | No | DeepSeek chat model; defaults to `deepseek-chat`. |
| `HF_TOKEN` | Generate mode | Hugging Face token with permission to use the selected inference model. |
| `MUSICGEN_MODEL` | No | Hugging Face model id; defaults to `facebook/musicgen-small`. |
| `ALLOWED_ORIGINS` | No | Comma-separated browser origins allowed by the APIs. Defaults to `http://localhost:3000`. |
| `AUDIUS_API_URL` | No | Audius API gateway; defaults to `https://api.audius.co`. |
| `AUDIUS_APP_NAME` | No | Audius application identifier sent with API requests. |
| `PYTHON_SERVICE_URL` | Local Node | Python service URL; defaults in `.env.example` to `http://127.0.0.1:8000`. |
| `PORT` | No | Local Node port; defaults to `3000`. |

Find mode uses `DEEPSEEK_API_KEY` for AI vibe analysis; if the key is missing or DeepSeek is unavailable, the app falls back to keyword searches against iTunes and Audius. If both music search providers are also unavailable, it returns an empty result with a status message instead of failing the request. Generation needs `HF_TOKEN`; provider access and latency depend on Hugging Face. No credentials are bundled in the app.

## Deploy to Vercel

1. Import this repository into Vercel. The included `vercel.json` routes Node API requests through `api/index.js`, sends `/api/generate` to the Python FastAPI function, and allows up to 60 seconds for generation.
2. Add the environment variables in **Project Settings → Environment Variables**:
   - Set `NODE_ENV=production`.
   - Set `JWT_SECRET` to a new random value of at least 32 characters.
   - Set `MONGODB_URI` to a MongoDB Atlas (or other reachable MongoDB) connection string. Ensure the database user has access and network access is configured for Vercel.
   - Set `DEEPSEEK_API_KEY` and `HF_TOKEN` to enable their corresponding features.
   - Set `ALLOWED_ORIGINS` to the deployed site origin(s), without a trailing slash.
3. Redeploy after setting variables. No file database fallback is enabled in production: startup/API requests return an explicit configuration error if `MONGODB_URI` is missing. Vercel's writable filesystem is ephemeral and must not be used for persistent accounts or playlists.

The Node and Python functions are deployed together. `PYTHON_SERVICE_URL` is only used by the local Node proxy; on Vercel the `/api/generate` rewrite targets the Python function directly.

## API

- `GET /api/health` — liveness check
- `POST /api/auth/register` and `POST /api/auth/login` — create an account or start a session
- `GET /api/me` — current account (Bearer token)
- `POST /api/vibes/analyze` — DeepSeek vibe analysis plus iTunes/Audius tracks
- `GET /api/playlists`, `POST /api/playlists`, `DELETE /api/playlists/:id` — authenticated playlist management
- `POST /api/generate` — MusicGen audio generation (local Node proxy or Vercel Python function)

Passwords are hashed with bcrypt; playlist routes require a valid JWT and only return or modify the signed-in user's playlists. Configure CORS origins, keep environment secrets out of source control, and use MongoDB rather than the development JSON store for production.
