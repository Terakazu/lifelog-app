const fs = require('fs');
const path = require('path');

const USERS_DIR = path.join(__dirname, '..', 'data', 'users');

function userPath(userId) {
  return path.join(USERS_DIR, `${userId}.json`);
}

function ensureDir() {
  fs.mkdirSync(USERS_DIR, { recursive: true });
}

function getUser(userId) {
  ensureDir();
  const p = userPath(userId);
  if (!fs.existsSync(p)) return null;
  return JSON.parse(fs.readFileSync(p, 'utf-8'));
}

function saveUser(userId, data) {
  ensureDir();
  fs.writeFileSync(userPath(userId), JSON.stringify(data, null, 2));
}

function updateUserTokens(userId, tokens) {
  const user = getUser(userId);
  if (!user) return;
  user.tokens = { ...user.tokens, ...tokens };
  saveUser(userId, user);
}

module.exports = { getUser, saveUser, updateUserTokens };
