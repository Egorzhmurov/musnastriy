const test = require("node:test");
const assert = require("node:assert/strict");

process.env.DEEPSEEK_API_KEY = "test-api-key";
process.env.AUDIUS_API_URL = "https://api.audius.test";
process.env.AUDIUS_APP_NAME = "VibeWaveTest";
const { analyzeVibe } = require("../lib/music");

test("analyzes a vibe and returns playable iTunes and Audius tracks", async () => {
  const originalFetch = global.fetch;
  const calls = [];
  global.fetch = async (url, options = {}) => {
    const address = new URL(url);
    calls.push({ address, options });
    if (address.hostname === "api.deepseek.com") {
      return Response.json({
        choices: [{
          message: {
            content: JSON.stringify({
              summary: "Soft, reflective sounds for an easy evening.",
              mood: ["reflective"],
              genres: ["ambient"],
              searchTerms: ["ambient piano", "dream pop"]
            })
          }
        }]
      });
    }
    if (address.hostname === "itunes.apple.com") {
      const term = address.searchParams.get("term");
      return Response.json({
        results: [{
          trackId: term,
          trackName: `Track for ${term}`,
          artistName: "Example Artist",
          previewUrl: "https://audio.example.test/preview.mp3"
        }]
      });
    }
    if (address.hostname === "api.audius.test") {
      return Response.json({
        data: [{
          id: "audius-track",
          title: "Open Sky",
          user: { name: "Audius Artist" },
          artwork: { "150x150": "https://images.example.test/art.jpg" }
        }]
      });
    }
    throw new Error(`Unexpected provider URL: ${address}`);
  };

  try {
    const result = await analyzeVibe({ prompt: "A peaceful evening after the rain" });
    assert.equal(result.analysis.mood[0], "reflective");
    assert.equal(result.tracks.length, 3);
    assert.equal(result.tracks[0].provider, "iTunes");
    assert.equal(result.tracks[2].provider, "Audius");
    assert.match(result.tracks[2].previewUrl, /\/v1\/tracks\/audius-track\/stream/);
    assert.equal(calls.find((call) => call.address.hostname === "api.deepseek.com").options.headers.Authorization, "Bearer test-api-key");
  } finally {
    global.fetch = originalFetch;
  }
});

test("falls back to keyword searches when the DeepSeek key is missing", async () => {
  const key = process.env.DEEPSEEK_API_KEY;
  const originalFetch = global.fetch;
  delete process.env.DEEPSEEK_API_KEY;
  const requests = [];
  global.fetch = async (url) => {
    const address = new URL(url);
    requests.push(address);
    if (address.hostname === "itunes.apple.com") {
      return Response.json({
        results: [{
          trackId: "keyword-track",
          trackName: "Rainy Day",
          artistName: "Example Artist",
          previewUrl: "https://audio.example.test/preview.mp3"
        }]
      });
    }
    if (address.hostname === "api.audius.test") return Response.json({ data: [] });
    throw new Error(`Unexpected provider URL: ${address}`);
  };
  try {
    const result = await analyzeVibe({ prompt: "rainy afternoon jazz" });
    assert.equal(result.analysis.fallback, true);
    assert.deepEqual(result.analysis.searchTerms, ["rainy afternoon jazz"]);
    assert.equal(result.tracks[0].id, "keyword-track");
    assert.ok(requests.some((url) => url.hostname === "itunes.apple.com" && url.searchParams.get("term").includes("jazz")));
    assert.ok(requests.some((url) => url.hostname === "api.audius.test"));
  } finally {
    process.env.DEEPSEEK_API_KEY = key;
    global.fetch = originalFetch;
  }
});

test("falls back to keyword searches when DeepSeek is unavailable", async () => {
  const originalFetch = global.fetch;
  const requests = [];
  global.fetch = async (url) => {
    const address = new URL(url);
    requests.push(address);
    if (address.hostname === "api.deepseek.com") return new Response("unavailable", { status: 503 });
    if (address.hostname === "itunes.apple.com") return Response.json({ results: [] });
    if (address.hostname === "api.audius.test") return Response.json({ data: [] });
    throw new Error(`Unexpected provider URL: ${address}`);
  };
  try {
    const result = await analyzeVibe({ prompt: "dreamy electronic music" });
    assert.equal(result.analysis.fallback, true);
    assert.deepEqual(result.analysis.searchTerms, ["dreamy electronic music"]);
    assert.equal(result.providersUnavailable, false);
    assert.ok(requests.some((url) => url.hostname === "api.audius.test"));
  } finally {
    global.fetch = originalFetch;
  }
});

test("returns keyword fallback if all music search providers fail", async () => {
  const originalFetch = global.fetch;
  global.fetch = async (url) => {
    const address = new URL(url);
    if (address.hostname === "api.deepseek.com") {
      return Response.json({
        choices: [{ message: { content: JSON.stringify({
          summary: "Mellow instrumental music.",
          mood: ["mellow"],
          genres: ["ambient"],
          searchTerms: ["mellow instrumental"]
        }) } }]
      });
    }
    throw new Error("provider unavailable");
  };
  try {
    const result = await analyzeVibe({ prompt: "mellow instrumental" });
    assert.equal(result.analysis.fallback, undefined);
    assert.deepEqual(result.tracks, []);
    assert.equal(result.providersUnavailable, true);
    assert.deepEqual(result.failedSources, ["iTunes", "Audius"]);
  } finally {
    global.fetch = originalFetch;
  }
});
