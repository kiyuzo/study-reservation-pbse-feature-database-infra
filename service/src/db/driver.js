/**
 * Shared DB path resolver + driver selector.
 * - Local / CI: better-sqlite3, with Node's SQLite fallback for missing bindings
 * - Vercel: sql.js WASM singleton
 */

const path = require('path');

let sqlJsSingleton = null;
let sqlJsSingletonPath = null;

function resolveDbPath(configuredPath, fromDir) {
  if (!configuredPath || configuredPath === ':memory:') {
    return ':memory:';
  }
  if (path.isAbsolute(configuredPath)) {
    return configuredPath;
  }
  const base = fromDir || path.join(__dirname, '..', '..');
  return path.join(base, configuredPath);
}

function createDatabase(filename) {
  if (process.env.VERCEL || process.env.USE_SQLJS === '1') {
    const SQL = global.__SQLJS;
    if (!SQL) {
      throw new Error(
        'sql.js is not initialized. Boot api/index.js must call initSqlJs before loading stores.'
      );
    }

    if (
      sqlJsSingleton &&
      sqlJsSingletonPath === filename &&
      !sqlJsSingleton.closed
    ) {
      return sqlJsSingleton;
    }

    const { createSqlJsDatabase } = require('./sqljs-database');
    const DatabaseCtor = createSqlJsDatabase(SQL);
    sqlJsSingleton = new DatabaseCtor(filename);
    sqlJsSingletonPath = filename;
    return sqlJsSingleton;
  }

  // eslint-disable-next-line import/no-dynamic-require, global-require
  const BetterSqlite3 = require(['better-sqlite3'].join(''));
  try {
    return new BetterSqlite3(filename);
  } catch (err) {
    // Only recover from addon loading failures. File and SQL errors must surface.
    if (err.code !== 'ERR_DLOPEN_FAILED' && !err.message.startsWith('Could not locate the bindings file')) {
      throw err;
    }
    const DatabaseSync = process.getBuiltinModule?.('node:sqlite')?.DatabaseSync;
    if (!DatabaseSync) throw err;
    console.warn('[db] Native addon unavailable, using Node built-in SQLite.');
    const db = new DatabaseSync(filename);
    db.exec('PRAGMA busy_timeout = 5000');
    return db;
  }
}

function Database(filename) {
  return createDatabase(filename);
}

function resetSqlJsSingleton() {
  sqlJsSingleton = null;
  sqlJsSingletonPath = null;
}

module.exports = Database;
module.exports.createDatabase = createDatabase;
module.exports.resolveDbPath = resolveDbPath;
module.exports.resetSqlJsSingleton = resetSqlJsSingleton;
