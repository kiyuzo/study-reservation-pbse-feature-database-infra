/**
 * Unified async database adapter.
 * - When TURSO_DATABASE_URL is set (Vercel / production): uses @libsql/client.
 * - Otherwise (local dev / Jest tests): wraps better-sqlite3 / sql.js via driver.js.
 */

const fs = require('fs');
const path = require('path');

let tursoClient = null;
let localDb = null;
let initPromise = null;

function isTursoEnabled() {
  return Boolean(process.env.TURSO_DATABASE_URL && process.env.TURSO_DATABASE_URL.trim());
}

function getTursoClient() {
  if (!tursoClient) {
    const { createClient } = require('@libsql/client');
    tursoClient = createClient({
      url: process.env.TURSO_DATABASE_URL.trim(),
      authToken: process.env.TURSO_AUTH_TOKEN ? process.env.TURSO_AUTH_TOKEN.trim() : undefined
    });
  }
  return tursoClient;
}

function getLocalDb() {
  if (!localDb) {
    const Database = require('./driver');
    const dbPath = Database.resolveDbPath(
      process.env.DATABASE_PATH,
      path.join(__dirname, '..', '..')
    );
    localDb = new Database(dbPath);
    localDb.exec('PRAGMA foreign_keys = ON');
  }
  return localDb;
}

async function exec(sql) {
  if (isTursoEnabled()) {
    const client = getTursoClient();
    await client.executeMultiple(sql);
    return;
  }
  getLocalDb().exec(sql);
}

async function get(sql, params = []) {
  if (isTursoEnabled()) {
    const client = getTursoClient();
    const res = await client.execute({ sql, args: params });
    return res.rows && res.rows.length > 0 ? { ...res.rows[0] } : undefined;
  }
  return getLocalDb().prepare(sql).get(...params);
}

async function all(sql, params = []) {
  if (isTursoEnabled()) {
    const client = getTursoClient();
    const res = await client.execute({ sql, args: params });
    return (res.rows || []).map((r) => ({ ...r }));
  }
  return getLocalDb().prepare(sql).all(...params);
}

async function run(sql, params = []) {
  if (isTursoEnabled()) {
    const client = getTursoClient();
    const res = await client.execute({ sql, args: params });
    return {
      changes: res.rowsAffected || 0,
      lastInsertRowid: res.lastInsertRowid || 0
    };
  }
  return getLocalDb().prepare(sql).run(...params);
}

/**
 * Ensures base schema, seed data (if rooms table is empty), and feature tables
 * (reservation_owners, users, research_queries, library_catalog) exist.
 */
async function ensureSchemaAndSeed() {
  if (initPromise) return initPromise;

  initPromise = (async () => {
    const schemaCandidates = [
      path.join(__dirname, '../../../api/schema.sql'),
      path.join(__dirname, '../../db/schema.sql')
    ];
    const seedCandidates = [
      path.join(__dirname, '../../../api/seed.sql'),
      path.join(__dirname, '../../db/seed.sql')
    ];

    const schemaPath = schemaCandidates.find((p) => fs.existsSync(p));
    const seedPath = seedCandidates.find((p) => fs.existsSync(p));

    if (schemaPath) {
      await exec(fs.readFileSync(schemaPath, 'utf8'));
    }

    await exec(`
      CREATE TABLE IF NOT EXISTS reservation_owners (
        reservation_id TEXT PRIMARY KEY,
        owner_subject TEXT NOT NULL,
        FOREIGN KEY (reservation_id)
          REFERENCES reservations(id)
          ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_reservation_owners_subject
        ON reservation_owners (owner_subject);

      CREATE TABLE IF NOT EXISTS users (
        id             TEXT PRIMARY KEY,
        name           TEXT NOT NULL,
        email          TEXT NOT NULL UNIQUE COLLATE NOCASE,
        password_hash  TEXT NOT NULL,
        role           TEXT NOT NULL
                       CHECK (role IN ('student-a', 'student-b', 'student-limited', 'staff-admin')),
        created_at     TEXT NOT NULL,
        updated_at     TEXT NOT NULL,
        last_login_at  TEXT
      );

      CREATE TABLE IF NOT EXISTS research_queries (
        id              TEXT PRIMARY KEY,
        query_text      TEXT NOT NULL,
        normalized_text TEXT NOT NULL,
        academic_domain TEXT NOT NULL,
        source          TEXT NOT NULL DEFAULT 'portal_search',
        is_sample       INTEGER NOT NULL DEFAULT 0,
        created_at      TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_research_queries_created_at
        ON research_queries (created_at);

      CREATE INDEX IF NOT EXISTS idx_research_queries_domain
        ON research_queries (academic_domain);

      CREATE TABLE IF NOT EXISTS library_catalog (
        id               TEXT PRIMARY KEY,
        title            TEXT NOT NULL,
        author           TEXT NOT NULL,
        resource_type    TEXT NOT NULL,
        academic_domain  TEXT NOT NULL,
        keywords         TEXT NOT NULL,
        available_copies INTEGER NOT NULL DEFAULT 1,
        total_copies     INTEGER NOT NULL DEFAULT 1,
        location         TEXT NOT NULL
      );
    `);

    if (seedPath) {
      const roomCountRow = await get('SELECT COUNT(*) AS n FROM rooms');
      const count = roomCountRow ? Number(roomCountRow.n) : 0;
      if (count === 0) {
        await exec(fs.readFileSync(seedPath, 'utf8'));
      }
    }
  })().catch((err) => {
    initPromise = null;
    throw err;
  });

  return initPromise;
}

module.exports = {
  isTursoEnabled,
  exec,
  get,
  all,
  run,
  ensureSchemaAndSeed
};
