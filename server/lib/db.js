const crypto = require("node:crypto");
const { Pool } = require("pg");

const local = {
  users: new Map(),
  emailIndex: new Map(),
  playlists: new Map()
};

const schema = [
  `CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name VARCHAR(80) NOT NULL,
    email VARCHAR(254) NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS playlists (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title VARCHAR(100) NOT NULL,
    tracks JSONB NOT NULL CHECK (jsonb_typeof(tracks) = 'array'),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  "CREATE INDEX IF NOT EXISTS playlists_owner_created_idx ON playlists (owner_id, created_at DESC)"
];

let pool;
let schemaPromise;

function isProduction() {
  return process.env.NODE_ENV === "production"
    || process.env.VERCEL === "1"
    || ["production", "preview"].includes(process.env.VERCEL_ENV);
}

function getPool() {
  if (!process.env.DATABASE_URL) {
    if (isProduction()) {
      const error = new Error("DATABASE_URL is required in production. Configure Vercel Postgres or Neon.");
      error.status = 503;
      error.code = "DATABASE_CONFIG";
      throw error;
    }
    return null;
  }
  if (!pool) {
    pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      max: 5,
      connectionTimeoutMillis: 8000,
      idleTimeoutMillis: 30000
    });
    pool.on("error", (error) => console.error("PostgreSQL pool error:", error.message));
  }
  return pool;
}

async function ensureSchema(client) {
  if (!schemaPromise) {
    schemaPromise = (async () => {
      for (const statement of schema) await client.query(statement);
    })().catch((error) => {
      schemaPromise = null;
      throw error;
    });
  }
  await schemaPromise;
}

function mapUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    passwordHash: row.password_hash,
    createdAt: row.created_at
  };
}

function mapPlaylist(row) {
  if (!row) return null;
  return {
    id: row.id,
    ownerId: row.owner_id,
    title: row.title,
    tracks: row.tracks,
    createdAt: row.created_at
  };
}

async function createUser({ name, email, passwordHash }) {
  const client = getPool();
  const id = crypto.randomUUID();
  if (!client) {
    if (local.emailIndex.has(email)) return null;
    const user = { id, name, email, passwordHash, createdAt: new Date().toISOString() };
    local.users.set(id, user);
    local.emailIndex.set(email, id);
    return user;
  }

  await ensureSchema(client);
  const result = await client.query(
    `INSERT INTO users (id, name, email, password_hash)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (email) DO NOTHING
     RETURNING id, name, email, password_hash, created_at`,
    [id, name, email, passwordHash]
  );
  return mapUser(result.rows[0]);
}

async function findUserByEmail(email) {
  const client = getPool();
  if (!client) {
    const id = local.emailIndex.get(email);
    return id ? local.users.get(id) || null : null;
  }

  await ensureSchema(client);
  const result = await client.query(
    "SELECT id, name, email, password_hash, created_at FROM users WHERE email = $1",
    [email]
  );
  return mapUser(result.rows[0]);
}

async function findUserById(id) {
  const client = getPool();
  if (!client) return local.users.get(id) || null;

  await ensureSchema(client);
  const result = await client.query(
    "SELECT id, name, email, password_hash, created_at FROM users WHERE id = $1",
    [id]
  );
  return mapUser(result.rows[0]);
}

async function listPlaylists(ownerId) {
  const client = getPool();
  if (!client) {
    return [...local.playlists.values()]
      .filter((playlist) => playlist.ownerId === ownerId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  await ensureSchema(client);
  const result = await client.query(
    `SELECT id, owner_id, title, tracks, created_at
     FROM playlists WHERE owner_id = $1 ORDER BY created_at DESC`,
    [ownerId]
  );
  return result.rows.map(mapPlaylist);
}

async function createPlaylist(ownerId, { title, tracks }) {
  const client = getPool();
  const id = crypto.randomUUID();
  if (!client) {
    const playlist = { id, ownerId, title, tracks, createdAt: new Date().toISOString() };
    local.playlists.set(id, playlist);
    return playlist;
  }

  await ensureSchema(client);
  const result = await client.query(
    `INSERT INTO playlists (id, owner_id, title, tracks)
     VALUES ($1, $2, $3, $4::jsonb)
     RETURNING id, owner_id, title, tracks, created_at`,
    [id, ownerId, title, JSON.stringify(tracks)]
  );
  return mapPlaylist(result.rows[0]);
}

async function deletePlaylist(ownerId, playlistId) {
  const client = getPool();
  if (!client) {
    const playlist = local.playlists.get(playlistId);
    if (!playlist || playlist.ownerId !== ownerId) return false;
    local.playlists.delete(playlistId);
    return true;
  }

  await ensureSchema(client);
  const result = await client.query(
    "DELETE FROM playlists WHERE id = $1 AND owner_id = $2",
    [playlistId, ownerId]
  );
  return result.rowCount > 0;
}

module.exports = {
  createPlaylist,
  createUser,
  deletePlaylist,
  findUserByEmail,
  findUserById,
  listPlaylists
};
