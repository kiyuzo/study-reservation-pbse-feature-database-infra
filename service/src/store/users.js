/**
 * USER ACCOUNT STORE (DATABASE ACCESS LAYER)
 */

const db = require('../db/async-db');

const COLUMNS = 'id, name, email, password_hash, role, created_at, updated_at, last_login_at';

async function findByEmail(email) {
  await db.ensureSchemaAndSeed();
  return db.get(`SELECT ${COLUMNS} FROM users WHERE email = ?`, [email]);
}

async function findById(id) {
  await db.ensureSchemaAndSeed();
  return db.get(`SELECT ${COLUMNS} FROM users WHERE id = ?`, [id]);
}

class DuplicateEmailError extends Error {
  constructor() {
    super('Email already registered');
    this.code = 'DUPLICATE_EMAIL';
  }
}

async function createUser({ id, name, email, passwordHash, role }) {
  await db.ensureSchemaAndSeed();
  const now = new Date().toISOString();
  try {
    await db.run(
      `INSERT INTO users (id, name, email, password_hash, role, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [id, name, email, passwordHash, role, now, now]
    );
  } catch (err) {
    if (/UNIQUE/i.test(String(err && err.message))) throw new DuplicateEmailError();
    throw err;
  }
  return findById(id);
}

async function updatePasswordHash(id, passwordHash) {
  await db.run(
    'UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?',
    [passwordHash, new Date().toISOString(), id]
  );
}

async function recordLogin(id) {
  await db.run(
    'UPDATE users SET last_login_at = ? WHERE id = ?',
    [new Date().toISOString(), id]
  );
}

module.exports = {
  findByEmail,
  findById,
  createUser,
  updatePasswordHash,
  recordLogin,
  DuplicateEmailError
};
