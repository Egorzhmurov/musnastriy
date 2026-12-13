require("dotenv").config();

const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const bcrypt = require("bcryptjs");
const store = require("./lib/store");
const { authenticate, createToken } = require("./lib/auth");
const { analyzeVibe } = require("./lib/music");
const { validateLogin, validatePlaylist, validateRegistration } = require("./lib/validation");

const app = express();
const origins = (process.env.ALLOWED_ORIGINS || "http://localhost:3000")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

app.disable("x-powered-by");
app.set("trust proxy", 1);
app.use(helmet({
  crossOriginResourcePolicy: { policy: "cross-origin" },
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "https://cdn.jsdelivr.net"],
      styleSrc: ["'self'", "https://cdn.jsdelivr.net", "'unsafe-inline'"],
      fontSrc: ["'self'", "https://cdn.jsdelivr.net", "data:"],
      imgSrc: ["'self'", "https:", "data:"],
      mediaSrc: ["'self'", "https:", "blob:"],
      connectSrc: ["'self'"],
      objectSrc: ["'none'"],
      baseUri: ["'self'"],
      frameAncestors: ["'none'"]
    }
  }
}));
app.use(cors({
  origin(origin, callback) {
    if (!origin || origins.includes(origin)) return callback(null, true);
    return callback(new Error("Origin is not allowed by CORS."));
  },
  methods: ["GET", "POST", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"],
  maxAge: 600
}));
app.use(express.json({ limit: "32kb" }));
app.use("/api", rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 120,
  standardHeaders: "draft-7",
  legacyHeaders: false
}));

const authRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: "Too many sign-in attempts. Try again in a few minutes." }
});
const aiRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 8,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: "Too many AI requests. Try again in a few minutes." }
});

app.get("/api/health", (_req, res) => res.json({ status: "ok" }));

app.post("/api/auth/register", authRateLimit, async (req, res, next) => {
  try {
    const details = validateRegistration(req.body || {});
    const passwordHash = await bcrypt.hash(details.password, 12);
    let user;
    try {
      user = await store.createUser({ ...details, passwordHash });
    } catch (error) {
      if (error.code === "DUPLICATE_EMAIL" || error.code === 11000) {
        return res.status(409).json({ error: "An account with this email already exists." });
      }
      throw error;
    }
    return res.status(201).json(authResponse(user));
  } catch (error) {
    return next(error);
  }
});

app.post("/api/auth/login", authRateLimit, async (req, res, next) => {
  try {
    const { email, password } = validateLogin(req.body || {});
    const user = await store.findUserByEmail(email);
    const matches = user && await bcrypt.compare(password, user.passwordHash);
    if (!matches) return res.status(401).json({ error: "Email or password is incorrect." });
    return res.json(authResponse(user));
  } catch (error) {
    return next(error);
  }
});

app.get("/api/me", authenticate, async (req, res, next) => {
  try {
    const user = await store.findUserById(req.user.id);
    if (!user) return res.status(401).json({ error: "Your account could not be found. Sign in again." });
    return res.json({ user: publicUser(user) });
  } catch (error) {
    return next(error);
  }
});

app.post("/api/vibes/analyze", aiRateLimit, async (req, res, next) => {
  try {
    return res.json(await analyzeVibe(req.body || {}));
  } catch (error) {
    return next(error);
  }
});

app.get("/api/playlists", authenticate, async (req, res, next) => {
  try {
    return res.json({ playlists: await store.listPlaylists(req.user.id) });
  } catch (error) {
    return next(error);
  }
});

app.post("/api/playlists", authenticate, async (req, res, next) => {
  try {
    const playlist = validatePlaylist(req.body || {});
    return res.status(201).json({
      playlist: await store.createPlaylist(req.user.id, playlist)
    });
  } catch (error) {
    return next(error);
  }
});

app.delete("/api/playlists/:id", authenticate, async (req, res, next) => {
  try {
    const deleted = await store.deletePlaylist(req.user.id, req.params.id);
    if (!deleted) return res.status(404).json({ error: "Playlist not found." });
    return res.status(204).end();
  } catch (error) {
    return next(error);
  }
});

app.post("/api/generate", aiRateLimit, async (req, res, next) => {
  try {
    const serviceUrl = process.env.PYTHON_SERVICE_URL;
    if (!serviceUrl) {
      return res.status(503).json({ error: "The music generation service is not configured." });
    }
    const upstream = await fetch(`${serviceUrl.replace(/\/+$/, "")}/api/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(req.body || {}),
      signal: AbortSignal.timeout(60000)
    });
    const contentType = upstream.headers.get("content-type") || "application/json";
    const body = Buffer.from(await upstream.arrayBuffer());
    res.status(upstream.status).type(contentType).send(body);
    return undefined;
  } catch (error) {
    if (error.name === "TimeoutError") error.status = 504;
    return next(error);
  }
});

app.use(express.static("public", { index: "index.html", maxAge: "1h" }));
app.use((_req, res) => res.status(404).json({ error: "Not found." }));

app.use((error, _req, res, _next) => {
  if (res.headersSent) return;
  if (error.message === "Origin is not allowed by CORS.") {
    return res.status(403).json({ error: "This origin is not allowed." });
  }
  if (error.type === "entity.parse.failed") {
    return res.status(400).json({ error: "Request body must be valid JSON." });
  }
  const status = Number.isInteger(error.status) && error.status >= 400 && error.status < 600
    ? error.status
    : error.name === "ValidationError" ? 400 : 500;
  if (status >= 500) console.error("API request failed:", error.message);
  return res.status(status).json({
    error: status < 500 || error.code === "DATABASE_CONFIG" || error.code === "AUTH_CONFIG"
      ? error.message
      : "Something went wrong. Please try again."
  });
});

function publicUser(user) {
  return { id: user.id || String(user._id), name: user.name, email: user.email };
}

function authResponse(user) {
  return { token: createToken(publicUser(user)), user: publicUser(user) };
}

if (require.main === module) {
  const port = Number(process.env.PORT) || 3000;
  app.listen(port, () => console.log(`VibeWave AI listening on http://localhost:${port}`));
}

module.exports = app;
