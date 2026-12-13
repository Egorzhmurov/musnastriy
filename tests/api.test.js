const http = require("node:http");
const test = require("node:test");
const assert = require("node:assert/strict");

process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "test-secret-with-more-than-thirty-two-characters";
process.env.DATABASE_URL = "";
process.env.VERCEL = "";
process.env.VERCEL_ENV = "";

const app = require("../server/app");
let server;
let baseUrl;

test.before(async () => {
  server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

test.after(async () => {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
});

test("serves the app modules, styles, and health endpoint", async () => {
  const [page, entry, component, styles, health] = await Promise.all([
    fetch(baseUrl),
    fetch(`${baseUrl}/app.js`),
    fetch(`${baseUrl}/components/auth.js`),
    fetch(`${baseUrl}/styles.css`),
    fetch(`${baseUrl}/api/health`)
  ]);
  assert.equal(page.status, 200);
  assert.match(await page.text(), /VibeWave AI/);
  assert.equal(entry.status, 200);
  assert.match(await entry.text(), /initializeAuth/);
  assert.equal(component.status, 200);
  assert.match(await component.text(), /export function initializeAuth/);
  assert.equal(styles.status, 200);
  assert.deepEqual(await health.json(), { status: "ok" });
});

test("proxies Find and Generate requests to the Python service response shapes", async () => {
  let pythonPath = "";
  const pythonServer = http.createServer((req, res) => {
    pythonPath = req.url;
    req.resume();
    req.on("end", () => {
      res.setHeader("Content-Type", "application/json");
      if (req.url === "/api/find_music") {
        res.end(JSON.stringify({
          analysis: { summary: "Keyword match", mood: [], genres: [], searchTerms: ["rock"], fallback: true },
          tracks: Array.from({ length: 5 }, (_, index) => ({ id: String(index), previewUrl: "https://audio.example.test/preview.mp3" })),
          failedSources: [],
          providersUnavailable: false,
          message: ""
        }));
      } else {
        res.end(JSON.stringify({
          audio_data: "data:audio/wav;base64,d2F2ZS1ieXRlcw==",
          duration: 6,
          format: "audio/wav"
        }));
      }
    });
  });
  await new Promise((resolve) => pythonServer.listen(0, "127.0.0.1", resolve));
  const previousUrl = process.env.PYTHON_SERVICE_URL;
  process.env.PYTHON_SERVICE_URL = `http://127.0.0.1:${pythonServer.address().port}`;

  try {
    const findResponse = await fetch(`${baseUrl}/api/find_music`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt: "rock" })
    });
    const findData = await findResponse.json();
    assert.equal(findResponse.status, 200);
    assert.equal(findData.tracks.length, 5);
    assert.equal(pythonPath, "/api/find_music");

    const generateResponse = await fetch(`${baseUrl}/api/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt: "rock guitar", duration: 6 })
    });
    const generateData = await generateResponse.json();
    assert.equal(generateResponse.status, 200);
    assert.equal(generateData.audio_data, "data:audio/wav;base64,d2F2ZS1ieXRlcw==");
    assert.equal(pythonPath, "/api/generate");
  } finally {
    if (previousUrl === undefined) delete process.env.PYTHON_SERVICE_URL;
    else process.env.PYTHON_SERVICE_URL = previousUrl;
    await new Promise((resolve, reject) => pythonServer.close((error) => error ? reject(error) : resolve()));
  }
});

test("registers an account, protects playlists, and persists the signed-in user's mix", async () => {
  const invalid = await fetch(`${baseUrl}/api/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "Test", email: "not-an-email", password: "passphrase" })
  });
  assert.equal(invalid.status, 400);

  const registered = await fetch(`${baseUrl}/api/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "Test Listener", email: "listener@example.com", password: "passphrase123" })
  });
  assert.equal(registered.status, 201);
  const session = await registered.json();
  assert.equal(session.user.email, "listener@example.com");
  assert.equal(Object.hasOwn(session.user, "passwordHash"), false);

  const unauthorized = await fetch(`${baseUrl}/api/playlists`);
  assert.equal(unauthorized.status, 401);

  const created = await fetch(`${baseUrl}/api/playlists`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${session.token}`
    },
    body: JSON.stringify({
      title: "Evening Mix",
      tracks: [{ id: "track-1", provider: "iTunes", title: "Blue Hour", artist: "The Example", previewUrl: "https://example.com/preview.mp3" }]
    })
  });
  assert.equal(created.status, 201);
  const { playlist } = await created.json();

  const listed = await fetch(`${baseUrl}/api/playlists`, {
    headers: { Authorization: `Bearer ${session.token}` }
  });
  assert.equal(listed.status, 200);
  const playlists = await listed.json();
  assert.equal(playlists.playlists.length, 1);
  assert.equal(playlists.playlists[0].title, "Evening Mix");

  const deleted = await fetch(`${baseUrl}/api/playlists/${playlist.id}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${session.token}` }
  });
  assert.equal(deleted.status, 204);
});

test("requires PostgreSQL configuration in a Vercel environment", async () => {
  process.env.VERCEL = "1";
  try {
    const response = await fetch(`${baseUrl}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Deploy", email: "deploy@example.com", password: "passphrase123" })
    });
    assert.equal(response.status, 503);
    assert.match((await response.json()).error, /DATABASE_URL/);
  } finally {
    delete process.env.VERCEL;
  }
});
