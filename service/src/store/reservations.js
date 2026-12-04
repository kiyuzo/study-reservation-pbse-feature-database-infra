/**
 * RESERVATION STORE (DATABASE ACCESS LAYER)
 */

const db = require('../db/async-db');
const {
  findIdempotencyKey,
  saveIdempotencyKey,
  checkIdempotencyKey,
  saveIdempotencyResult
} = require('./idempotency');

async function findReservationById(id) {
  return db.get(
    `SELECT
       r.id, r.room_id, r.date, r.start_time, r.end_time, r.status,
       r.created_at, r.cancel_reason, r.cancelled_at, r.checked_in_at,
       o.owner_subject AS ownerSubject
     FROM reservations r
     LEFT JOIN reservation_owners o ON r.id = o.reservation_id
     WHERE r.id = ?`,
    [id]
  );
}

async function findReservationPreview({ ownerSubject, includeAll }) {
  return db.all(
    `SELECT r.id, r.room_id, r.date, r.start_time, r.end_time, r.status,
            o.owner_subject AS ownerSubject, COUNT(*) OVER () AS total
     FROM reservations r
     LEFT JOIN reservation_owners o ON o.reservation_id = r.id
     ${includeAll ? '' : 'WHERE o.owner_subject = ?'}
     ORDER BY r.date DESC, r.start_time DESC, r.id LIMIT 5`,
    includeAll ? [] : [ownerSubject]
  );
}

async function findAllReservations({ status, limit = 20, cursor } = {}) {
  let query = `
    SELECT id, room_id, date, start_time, end_time, status,
           created_at, cancel_reason, cancelled_at, checked_in_at
    FROM reservations
  `;
  const conditions = [];
  const params = [];

  if (status) {
    conditions.push('status = ?');
    params.push(status);
  }
  if (cursor) {
    conditions.push('id > ?');
    params.push(cursor);
  }
  if (conditions.length > 0) {
    query += ` WHERE ${conditions.join(' AND ')}`;
  }
  query += ' ORDER BY id ASC LIMIT ?';
  params.push(limit);

  return db.all(query, params);
}

async function findRoomById(roomId) {
  return db.get('SELECT id FROM rooms WHERE id = ?', [roomId]);
}

async function findConflictingReservation(roomId, date, startTime, endTime) {
  return db.get(
    `SELECT id FROM reservations
     WHERE room_id = ?
       AND date = ?
       AND status != 'cancelled'
       AND start_time < ?
       AND end_time > ?
     LIMIT 1`,
    [roomId, date, endTime, startTime]
  );
}

async function createReservation({
  id,
  roomId,
  date,
  startTime,
  endTime,
  status,
  createdAt,
  ownerSubject
}) {
  await db.run(
    `INSERT INTO reservations (id, room_id, date, start_time, end_time, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [id, roomId, date, startTime, endTime, status, createdAt]
  );

  if (ownerSubject) {
    await db.run(
      `INSERT INTO reservation_owners (reservation_id, owner_subject) VALUES (?, ?)`,
      [id, ownerSubject]
    );
  }

  return findReservationById(id);
}

async function cancelReservation(id, cancelReason = null) {
  const cancelledAt = new Date().toISOString();
  await db.run(
    `UPDATE reservations SET status = 'cancelled', cancel_reason = ?, cancelled_at = ? WHERE id = ?`,
    [cancelReason, cancelledAt, id]
  );
  return findReservationById(id);
}

async function checkInReservation(id) {
  const checkedInAt = new Date().toISOString();
  await db.run(
    `UPDATE reservations SET status = 'checked_in', checked_in_at = ? WHERE id = ?`,
    [checkedInAt, id]
  );
  return findReservationById(id);
}

module.exports = {
  findReservationById,
  findAllReservations,
  findReservationPreview,
  findRoomById,
  findConflictingReservation,
  createReservation,
  findIdempotencyKey,
  saveIdempotencyKey,
  checkIdempotencyKey,
  saveIdempotencyResult,
  cancelReservation,
  checkInReservation
};
