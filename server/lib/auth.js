const jwt = require("jsonwebtoken");

function getJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret || Buffer.byteLength(secret) < 32) {
    const error = new Error("JWT_SECRET must be configured with at least 32 characters.");
    error.status = 503;
    error.code = "AUTH_CONFIG";
    throw error;
  }
  return secret;
}

function createToken(user) {
  return jwt.sign({ sub: user.id, email: user.email }, getJwtSecret(), { expiresIn: "7d" });
}

function authenticate(req, res, next) {
  const header = req.get("authorization") || "";
  const match = header.match(/^Bearer\s+(.+)$/i);
  if (!match) return res.status(401).json({ error: "Sign in to continue." });
  try {
    const payload = jwt.verify(match[1], getJwtSecret());
    if (typeof payload.sub !== "string" || typeof payload.email !== "string") {
      return res.status(401).json({ error: "Your session is invalid. Sign in again." });
    }
    req.user = { id: payload.sub, email: payload.email };
    return next();
  } catch (error) {
    if (error.status) return next(error);
    return res.status(401).json({ error: "Your session has expired. Sign in again." });
  }
}

module.exports = { authenticate, createToken };
