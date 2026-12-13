const test = require("node:test");
const assert = require("node:assert/strict");
const {
  validateLogin,
  validatePlaylist,
  validateRegistration,
  validateVibe
} = require("../server/lib/validation");

test("registration trims names and normalizes email", () => {
  assert.deepEqual(
    validateRegistration({ name: "  Mira  ", email: "MIRA@example.com ", password: "passphrase" }),
    { name: "Mira", email: "mira@example.com", password: "passphrase" }
  );
});

test("registration rejects weak passwords and malformed email", () => {
  assert.throws(() => validateRegistration({ name: "Mira", email: "bad", password: "short" }));
});

test("vibe and playlist inputs enforce bounds and safe preview URLs", () => {
  assert.throws(() => validateVibe({ prompt: " " }));
  assert.throws(() => validatePlaylist({
    title: "Road trip",
    tracks: [{ title: "Song", artist: "Artist", previewUrl: "javascript:alert(1)" }]
  }));
  assert.deepEqual(validateLogin({ email: "USER@example.com", password: "secret" }), {
    email: "user@example.com",
    password: "secret"
  });
});
