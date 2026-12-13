const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const assert = require("node:assert/strict");

const dataFile = path.join(os.tmpdir(), `vibewave-test-${process.pid}.json`);
process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "test-secret-with-more-than-thirty-two-characters";
process.env.MONGODB_URI = "";
process.env.DATA_FILE = dataFile;
process.env.VERCEL = "";
process.env.VERCEL_ENV = "";

const app = require("../server");
let server;
let baseUrl;

test.before(async () => {
  server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

test.after(async () => {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  await fs.rm(dataFile, { force: true });
});

test("serves the app and health endpoint", async () => {
  const [page, health] = await Promise.all([
    fetch(baseUrl),
    fetch(`${baseUrl}/api/health`)
  ]);
  assert.equal(page.status, 200);
  assert.match(await page.text(), /VibeWave AI/);
  assert.deepEqual(await health.json(), { status: "ok" });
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

test("refuses the non-durable file store in a Vercel environment", async () => {
  process.env.VERCEL = "1";
  try {
    const response = await fetch(`${baseUrl}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Deploy", email: "deploy@example.com", password: "passphrase123" })
    });
    assert.equal(response.status, 503);
    assert.match((await response.json()).error, /MONGODB_URI/);
  } finally {
    delete process.env.VERCEL;
  }
});
