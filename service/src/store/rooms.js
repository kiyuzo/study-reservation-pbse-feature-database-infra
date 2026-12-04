/**
 * STUDY ROOM STORE (DATABASE ACCESS LAYER)
 */

const db = require('../db/async-db');

async function findAllRooms() {
  return db.all(`
    SELECT id, name, capacity, location, created_at
    FROM rooms
    ORDER BY created_at ASC
  `);
}

async function findRoomById(id) {
  return db.get(
    `SELECT id, name, capacity, location, created_at
     FROM rooms
     WHERE id = ?`,
    [id]
  );
}

module.exports = {
  findAllRooms,
  findRoomById
};
