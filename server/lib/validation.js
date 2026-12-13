const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_PLAYLIST_TRACKS = 100;

function invalid(message) {
  const error = new Error(message);
  error.status = 400;
  throw error;
}

function validateRegistration(input) {
  const name = typeof input.name === "string" ? input.name.trim() : "";
  const email = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
  const password = typeof input.password === "string" ? input.password : "";

  if (name.length < 1 || name.length > 80) {
    invalid("Name must be between 1 and 80 characters.");
  }
  if (email.length > 254 || !EMAIL_PATTERN.test(email)) {
    invalid("Enter a valid email address.");
  }
  if (password.length < 8 || password.length > 128) {
    invalid("Password must be between 8 and 128 characters.");
  }

  return { name, email, password };
}

function validateLogin(input) {
  const email = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
  const password = typeof input.password === "string" ? input.password : "";
  if (!EMAIL_PATTERN.test(email) || password.length === 0 || password.length > 128) {
    invalid("Enter a valid email address and password.");
  }
  return { email, password };
}

function validateVibe(input) {
  const prompt = typeof input.prompt === "string" ? input.prompt.trim() : "";
  if (!prompt || prompt.length > 500) {
    invalid("Describe your vibe in 1 to 500 characters.");
  }
  return prompt;
}

function validatePlaylist(input) {
  const title = typeof input.title === "string" ? input.title.trim() : "";
  if (!title || title.length > 100) {
    invalid("Playlist title must be between 1 and 100 characters.");
  }
  if (!Array.isArray(input.tracks) || input.tracks.length < 1 || input.tracks.length > MAX_PLAYLIST_TRACKS) {
    invalid(`A playlist must contain 1 to ${MAX_PLAYLIST_TRACKS} tracks.`);
  }

  const tracks = input.tracks.map((track) => {
    if (!track || typeof track !== "object") {
      invalid("Playlist contains an invalid track.");
    }
    const text = (value, limit) => (typeof value === "string" ? value.trim().slice(0, limit) : "");
    const previewUrl = text(track.previewUrl, 2048);
    if (previewUrl && !/^https:\/\//i.test(previewUrl)) {
      invalid("Track preview URLs must use HTTPS.");
    }
    return {
      id: text(track.id, 200),
      provider: text(track.provider, 30),
      title: text(track.title, 200),
      artist: text(track.artist, 200),
      artwork: text(track.artwork, 2048),
      previewUrl
    };
  });
  if (tracks.some((track) => !track.title || !track.artist)) {
    invalid("Each track must include a title and artist.");
  }
  return { title, tracks };
}

module.exports = { validateLogin, validatePlaylist, validateRegistration, validateVibe };
