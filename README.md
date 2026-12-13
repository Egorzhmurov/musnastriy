# VibeWave AI

**Find music for the feeling you're in, or create a new sound with AI.**

| Link | Destination |
| --- | --- |
| **Live app** | [vibewave-ai.vercel.app](https://vibewave-ai.vercel.app/) |
| **GitHub repository** | [Egorzhmurov/musnastriy](https://github.com/Egorzhmurov/musnastriy) |
| **Source branch** | [egorzhmurov-vibewave-ai](https://github.com/Egorzhmurov/musnastriy/tree/egorzhmurov-vibewave-ai) |

VibeWave AI is a responsive music discovery and generation application. Describe a moment or mood to find playable music previews, or create an original audio clip with MusicGen. Accounts let listeners save and manage personal mixes.

## Features

### Find music for a vibe

1. Describe a mood, memory, or the energy you want.
2. DeepSeek analyzes the description and returns a concise summary, moods, genres, and search terms.
3. iTunes and Audius search those terms in parallel.
4. VibeWave presents up to five unique tracks with available HTTPS previews, artwork, and native audio controls.

If DeepSeek is unavailable or not configured, Find mode uses extracted keywords. If a music provider is unavailable, the app reports partial results instead of hiding the issue.
If analysis queries return fewer than five playable tracks for a Cyrillic prompt, the service also searches with a Latin-transliterated distinctive term to recover artist-name matches.

### Generate an original track

Enter a prompt and choose a clip length from 6 to 30 seconds. The Python API requests audio from Hugging Face MusicGen and returns it for in-page playback and download. A Hugging Face token is required; model cold starts and provider limits may affect generation time.

### Accounts and playlists

- Register and sign in with email and password.
- Passwords are hashed with bcrypt; authenticated requests use signed JWT bearer tokens.
- Select tracks from Find results, name a mix, and save it to your library.
- Reopen, play, and delete saved mixes.
- Production data is stored in PostgreSQL. Local development uses an in-memory fallback when `DATABASE_URL` is unset; it resets when the Node process restarts.

### Responsive interface

The dark Bootstrap 5 interface supports narrow mobile screens, keyboard-accessible forms, responsive track cards, and native playback controls.

## Technology

- **Client:** HTML, CSS, browser JavaScript modules, Bootstrap 5
- **Node API:** Node.js 20.19+, Express, bcryptjs, JWT, PostgreSQL (`pg`)
- **Python API:** Python 3.10+, FastAPI, Pydantic, HTTPX
- **Integrations:** DeepSeek, iTunes Search API, Audius, Hugging Face Inference API
- **Hosting:** Vercel static output and mixed Node.js/Python Functions

## Project structure

```text
client/
  components/       Browser modules for auth, API requests, Find, Generate,
                    playlists, tracks, alerts, and shared DOM helpers
  app.js            Client entrypoint and component wiring
  index.html        Bootstrap application shell and auth/library dialogs
  styles.css        Responsive dark theme
server/
  app.js            Express app, auth/playlist APIs, Python proxy, static dev server
  lib/
    auth.js         JWT authentication middleware
    db.js           PostgreSQL access and local in-memory development store
    validation.js   Request validation
  python/
    find_music.py   DeepSeek analysis and iTunes/Audius discovery
    generate.py     Hugging Face MusicGen integration
  python_service.py Combined local FastAPI service
api/
  index.js          Vercel Node.js entrypoint
  find_music.py     Vercel adapter for the Find FastAPI app
  generate.py       Vercel adapter for the Generate FastAPI app
tests/
  ...               Node API/validation and Python endpoint tests
```

Core implementations live in `client/` and `server/`. The small files in `api/` are Vercel-compatible entrypoints that import the server implementations, keeping deployment routing separate from application logic.

## Run locally

Requirements: Node.js 20.19 or newer and Python 3.10 or newer.

1. Install Node dependencies and create a local environment file:

   ```powershell
   npm install
   Copy-Item .env.example .env
   ```

2. Create a unique JWT secret and place it in `.env` as `JWT_SECRET` (at least 32 characters):

   ```powershell
   py -c "import secrets; print(secrets.token_urlsafe(48))"
   ```

3. In a second terminal, install and start the Python service:

   ```powershell
   py -m venv .venv
   .\.venv\Scripts\Activate.ps1
   py -m pip install -r requirements.txt
   uvicorn server.python_service:app --host 127.0.0.1 --port 8000
   ```

4. In the first terminal, start the Node application:

   ```powershell
   npm run dev
   ```

5. Open [http://localhost:3000](http://localhost:3000).

Node serves the client and account/playlist APIs, and proxies `/api/find_music` and `/api/generate` to the local Python service. Add provider credentials to `.env` to enable DeepSeek analysis and MusicGen generation. Without a local PostgreSQL connection, accounts and playlists are held in memory. To use PostgreSQL locally, set `DATABASE_URL` to a development database connection string.

## Environment variables

Copy `.env.example` to `.env`. Never commit credentials or paste them into source files.

| Variable | Required | Purpose |
| --- | --- | --- |
| `JWT_SECRET` | Yes | Random signing key for seven-day bearer tokens; use a different secret per environment. |
| `DATABASE_URL` | Production | PostgreSQL connection string. Tables and indexes are initialized on first use. |
| `DEEPSEEK_API_KEY` | No | Enables AI analysis. Find mode falls back to keyword extraction without it. |
| `DEEPSEEK_MODEL` | No | DeepSeek model; defaults to `deepseek-chat`. |
| `HF_TOKEN` | Generate mode | Hugging Face token authorized to use the selected inference model. |
| `MUSICGEN_MODEL` | No | Hugging Face model ID; defaults to `facebook/musicgen-small`. |
| `ALLOWED_ORIGINS` | No | Comma-separated allowed browser origins; defaults to `http://localhost:3000`. |
| `AUDIUS_API_URL` | No | Audius API gateway; defaults to `https://api.audius.co`. |
| `AUDIUS_APP_NAME` | No | Audius application identifier sent with API requests. |
| `PYTHON_SERVICE_URL` | Local Node | Python service URL; defaults to `http://127.0.0.1:8000`. |
| `PORT` | No | Local Node server port; defaults to `3000`. |
| `NODE_ENV` | No | Node environment; set to `production` for a production deployment. |

## API reference

All routes are served by the live application at [vibewave-ai.vercel.app](https://vibewave-ai.vercel.app/). Authenticated routes require `Authorization: Bearer <token>`.

| Method | Route | Description | Authentication |
| --- | --- | --- | --- |
| `GET` | `/api/health` | Node API health check | No |
| `POST` | `/api/auth/register` | Register with `{ "name", "email", "password" }` | No |
| `POST` | `/api/auth/login` | Sign in with `{ "email", "password" }` | No |
| `GET` | `/api/me` | Return the current account | Yes |
| `POST` | `/api/find_music` | Analyze a vibe and return up to five playable tracks | No |
| `GET` | `/api/playlists` | List the signed-in user's mixes | Yes |
| `POST` | `/api/playlists` | Save a playlist with `{ "title", "tracks" }` | Yes |
| `DELETE` | `/api/playlists/:id` | Delete one of the signed-in user's mixes | Yes |
| `POST` | `/api/generate` | Generate audio with `{ "prompt", "duration" }` | No |

Find responses include an `analysis` summary, tags, provider status, and a `tracks` array. Generation returns `audio_data` as a base64 audio data URI with the clip duration and format.

## Tests

Run the Node API and validation tests:

```powershell
npm test
```

Run the Python endpoint tests after installing `requirements.txt`:

```powershell
py -m unittest discover -s tests -p "test_*.py"
```

## Deploy to Vercel

The repository is configured for Vercel's **Other** framework preset. `client/` is the static output directory, while the Node and Python function entrypoints remain in the root `api/` directory. The rewrites route Find and Generate to their Python adapters and the other `/api/*` paths to Express.

1. Import [the GitHub repository](https://github.com/Egorzhmurov/musnastriy) into Vercel and select the `egorzhmurov-vibewave-ai` branch, or connect the repository to enable automatic deployments.
2. Add the required Vercel environment variables: `JWT_SECRET`, `DATABASE_URL`, and `ALLOWED_ORIGINS`. Add `DEEPSEEK_API_KEY` and `HF_TOKEN` to enable their corresponding features.
3. Set `ALLOWED_ORIGINS` to the deployed site origin(s), without a trailing slash. Use a fresh, random `JWT_SECRET` of at least 32 characters.
4. Deploy or redeploy after configuring environment variables.

Vercel uses PostgreSQL in production; the in-memory development fallback is disabled there. The Python functions have a 60-second timeout configured. See the [Vercel Python Functions guide](https://vercel.com/docs/functions/runtimes/python) and [Vercel project configuration reference](https://vercel.com/docs/project-configuration/vercel-json) for platform details.
