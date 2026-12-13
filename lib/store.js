const fs = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");
const mongoose = require("mongoose");

const userSchema = new mongoose.Schema({
  name: { type: String, required: true, maxlength: 80 },
  email: { type: String, required: true, unique: true, lowercase: true, index: true },
  passwordHash: { type: String, required: true, select: false },
  createdAt: { type: Date, default: Date.now }
});
const playlistSchema = new mongoose.Schema({
  ownerId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
  title: { type: String, required: true, maxlength: 100 },
  tracks: { type: [mongoose.Schema.Types.Mixed], required: true },
  createdAt: { type: Date, default: Date.now }
});
const User = mongoose.models.User || mongoose.model("User", userSchema);
const Playlist = mongoose.models.Playlist || mongoose.model("Playlist", playlistSchema);

let connection;
let fileQueue = Promise.resolve();

function databaseMode() {
  if (process.env.MONGODB_URI) return "mongo";
  const isProduction = process.env.NODE_ENV === "production"
    || process.env.VERCEL === "1"
    || ["production", "preview"].includes(process.env.VERCEL_ENV);
  if (isProduction && process.env.ALLOW_FILE_DB !== "true") {
    const error = new Error("MONGODB_URI is required in production. File storage is not durable on Vercel.");
    error.status = 503;
    error.code = "DATABASE_CONFIG";
    throw error;
  }
  return "file";
}

async function connectMongo() {
  if (!connection) {
    connection = mongoose.connect(process.env.MONGODB_URI, {
      serverSelectionTimeoutMS: 8000
    }).catch((error) => {
      connection = null;
      throw error;
    });
  }
  await connection;
}

async function withFileData(update) {
  const operation = fileQueue.then(async () => {
    const filePath = path.resolve(process.env.DATA_FILE || ".data/vibewave.json");
    let data;
    try {
      data = JSON.parse(await fs.readFile(filePath, "utf8"));
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
      data = { users: [], playlists: [] };
    }
    const result = await update(data);
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    const tempPath = `${filePath}.${process.pid}.tmp`;
    await fs.writeFile(tempPath, JSON.stringify(data, null, 2), { mode: 0o600 });
    await fs.rename(tempPath, filePath);
    return result;
  });
  fileQueue = operation.catch(() => {});
  return operation;
}

async function createUser({ name, email, passwordHash }) {
  if (databaseMode() === "mongo") {
    await connectMongo();
    const user = await User.create({ name, email, passwordHash });
    return { id: user.id, name: user.name, email: user.email, passwordHash: user.passwordHash };
  }
  return withFileData((data) => {
    if (data.users.some((user) => user.email === email)) {
      const error = new Error("An account with this email already exists.");
      error.code = "DUPLICATE_EMAIL";
      throw error;
    }
    const user = { id: crypto.randomUUID(), name, email, passwordHash, createdAt: new Date().toISOString() };
    data.users.push(user);
    return user;
  });
}

async function findUserByEmail(email) {
  if (databaseMode() === "mongo") {
    await connectMongo();
    const user = await User.findOne({ email }).select("+passwordHash").lean();
    return user ? { ...user, id: String(user._id) } : null;
  }
  return withFileData((data) => data.users.find((user) => user.email === email) || null);
}

async function findUserById(id) {
  if (databaseMode() === "mongo") {
    await connectMongo();
    const user = await User.findById(id).lean();
    return user ? { ...user, id: String(user._id) } : null;
  }
  return withFileData((data) => data.users.find((user) => user.id === id) || null);
}

async function listPlaylists(ownerId) {
  if (databaseMode() === "mongo") {
    await connectMongo();
    return Playlist.find({ ownerId }).sort({ createdAt: -1 }).lean();
  }
  return withFileData((data) => data.playlists
    .filter((playlist) => playlist.ownerId === ownerId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
}

async function createPlaylist(ownerId, { title, tracks }) {
  if (databaseMode() === "mongo") {
    await connectMongo();
    const playlist = await Playlist.create({ ownerId, title, tracks });
    return playlist.toObject();
  }
  return withFileData((data) => {
    const playlist = {
      id: crypto.randomUUID(),
      ownerId,
      title,
      tracks,
      createdAt: new Date().toISOString()
    };
    data.playlists.push(playlist);
    return playlist;
  });
}

async function deletePlaylist(ownerId, playlistId) {
  if (databaseMode() === "mongo") {
    if (!mongoose.isValidObjectId(playlistId)) return false;
    await connectMongo();
    const result = await Playlist.deleteOne({ _id: playlistId, ownerId });
    return result.deletedCount > 0;
  }
  return withFileData((data) => {
    const index = data.playlists.findIndex((playlist) => playlist.id === playlistId && playlist.ownerId === ownerId);
    if (index < 0) return false;
    data.playlists.splice(index, 1);
    return true;
  });
}

module.exports = { createPlaylist, createUser, deletePlaylist, findUserByEmail, findUserById, listPlaylists };
