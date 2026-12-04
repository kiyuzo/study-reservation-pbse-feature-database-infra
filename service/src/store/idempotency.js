const crypto = require('crypto');
const db = require('../db/async-db');

function hashRequestBody(body) {
  if (body === undefined || body === null) {
    return crypto.createHash('sha256').update('').digest('hex');
  }
  const serialized =
    typeof body === 'object' ? JSON.stringify(body, Object.keys(body).sort()) : String(body);
  return crypto.createHash('sha256').update(serialized).digest('hex');
}

async function findIdempotencyKey(key) {
  return db.get(
    `SELECT key, request_hash, response_status, response_body, created_at, expires_at
     FROM idempotency_keys
     WHERE key = ?`,
    [key]
  );
}

async function saveIdempotencyKey({
  key,
  requestHash,
  responseStatus,
  responseBody,
  createdAt,
  expiresAt
}) {
  await db.run(
    `INSERT INTO idempotency_keys (key, request_hash, response_status, response_body, created_at, expires_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [key, requestHash, responseStatus, responseBody, createdAt, expiresAt]
  );
}

async function checkIdempotencyKey(key, body) {
  const existing = await findIdempotencyKey(key);
  if (!existing) return { hit: false };
  const requestHash = hashRequestBody(body);
  if (existing.request_hash !== requestHash) {
    const err = new Error('Idempotency-Key has already been used with a different request body.');
    err.status = 409;
    err.code = 'IDEMPOTENCY_KEY_REUSE';
    throw err;
  }
  return {
    hit: true,
    status: existing.response_status,
    body: JSON.parse(existing.response_body)
  };
}

async function saveIdempotencyResult(key, body, statusCode, responseData) {
  const createdAt = new Date().toISOString();
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
  await saveIdempotencyKey({
    key,
    requestHash: hashRequestBody(body),
    responseStatus: statusCode,
    responseBody: JSON.stringify(responseData),
    createdAt,
    expiresAt
  });
}

module.exports = {
  hashRequestBody,
  findIdempotencyKey,
  saveIdempotencyKey,
  checkIdempotencyKey,
  saveIdempotencyResult
};
