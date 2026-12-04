/**
 * Verified Library Knowledge Base & RAG Retriever.
 *
 * Every document here reflects verified facts from the Study Room Reservation
 * System documentation and portal rules — never fabricated policies.
 */

const { extractFeatures, cosineSimilarity } = require('./embeddings');

const KNOWLEDGE_CHUNKS = [
  {
    id: 'hours-facilities',
    title: 'Library Operating Hours & Study Facilities',
    category: 'Facilities & Hours',
    keywords: ['hours', 'open', 'close', 'opening', 'location', 'floor', 'wing', 'wifi', 'amenities', 'facilities'],
    content:
      'University Library study spaces are located across Floor 1 (Wing A and Wing B) and Floor 2 (Quiet Zone). ' +
      'Standard study room operating hours are 08:00 to 21:00 (WIB, +07:00). Core rooms include Study Room A (4 seats), ' +
      'Study Room B (6 seats), and Quiet Pod C (2 seats), equipped with power outlets, high-speed WiFi, and presentation screens.'
  },
  {
    id: 'reservation-workflow',
    title: 'How to Reserve a Study Room',
    category: 'Reservations',
    keywords: ['book', 'reserve', 'reservation', 'how to', 'create', 'slot', 'date', 'time', 'double booking', 'conflict'],
    content:
      'To reserve a study room: (1) Open Study Rooms (/rooms) and choose a room, (2) Click Reserve Space or Details to open the room page (/rooms/{roomId}), ' +
      '(3) Pick your date, start time, and end time (endTime must be after startTime), and (4) Submit. ' +
      'Double-booking an overlapping time slot on the same room and date is rejected with HTTP 409 Conflict. ' +
      'Bookings require the reservations:create scope (included in Student A and Student B accounts; Student Limited is read-only).'
  },
  {
    id: 'checkin-cleanup-policy',
    title: '15-Minute Check-In & No-Show Cleanup Rule',
    category: 'Rules & Policies',
    keywords: ['check in', 'checkin', 'check-in', '15', 'minutes', 'late', 'no show', 'no_show', 'abandoned', 'cleanup'],
    content:
      'Reservations start in "pending_checkin" status. Students must check in within 15 minutes of the reservation start time ' +
      '(via My Reservations or the room display). An automated cleanup job periodically sweeps un-checked-in bookings past the 15-minute ' +
      'window and transitions them to "no_show".'
  },
  {
    id: 'cancellation-concurrency',
    title: 'Cancellation & Concurrency Rules (ETag / If-Match)',
    category: 'Rules & Policies',
    keywords: ['cancel', 'cancellation', 'reason', 'etag', '412', 'conflict', 'concurrent', 'state', 'status'],
    content:
      'Only reservations in "pending_checkin" status can be cancelled, and a cancellation reason is required. ' +
      'Attempting to cancel an already checked-in or completed reservation returns 409 Conflict (illegal transition). ' +
      'Cancellations and check-ins use HTTP If-Match ETags to prevent stale concurrent updates (returning 412 Precondition Failed if another tab updated the booking first).'
  },
  {
    id: 'security-access-roles',
    title: 'Roles, Scopes & Privacy (Layer 1–3 Security)',
    category: 'Security & Privacy',
    keywords: ['role', 'scope', 'permission', 'student', 'staff', 'admin', 'limited', '401', '403', '404', 'privacy', 'other student'],
    content:
      'The portal enforces 3-layer security: Layer 1 (JWT Bearer authentication), Layer 2 (OAuth2 scopes such as rooms:read, ' +
      'reservations:read, reservations:create, reservations:cancel, reservations:checkin, admin:manage), and Layer 3 (object ownership). ' +
      'Students can only view or modify their own reservations; requesting another student\'s reservation returns 404 without leaking ownership. ' +
      'Student Limited accounts only have rooms:read scope and cannot create or view reservations.'
  },
  {
    id: 'portal-navigation',
    title: 'Using the Library Portal Navigation',
    category: 'Portal Guide',
    keywords: ['navigate', 'page', 'dashboard', 'my reservations', 'audit', 'analytics', 'where', 'menu', 'link'],
    content:
      'Portal pages: Dashboard (/) shows your active booking and granted scopes; Study Rooms (/rooms) lets you search and filter rooms ' +
      'by name, wing, or seating capacity; My Reservations (/reservations) lets you check in or cancel your bookings. ' +
      'Library Staff additionally have Manage Rooms, All Reservations, Security & Access (/security), Audit Logs (/audit), and AI Research Analytics (/ai-analytics).'
  }
];

const INDEXED_CHUNKS = KNOWLEDGE_CHUNKS.map((chunk) => ({
  ...chunk,
  vector: extractFeatures(`${chunk.title} ${chunk.keywords.join(' ')} ${chunk.content}`)
}));

function retrieveRelevantKnowledge(query, topK = 3) {
  const qNorm = String(query || '').toLowerCase();
  const qVec = extractFeatures(qNorm);

  const scored = INDEXED_CHUNKS.map((chunk) => {
    const sim = cosineSimilarity(qVec, chunk.vector);
    let kwBonus = 0;
    for (const kw of chunk.keywords) {
      if (qNorm.includes(kw)) kwBonus += 0.12;
    }
    return {
      ...chunk,
      score: sim + Math.min(0.4, kwBonus)
    };
  });

  return scored
    .filter((c) => c.score > 0.14)
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);
}

module.exports = {
  KNOWLEDGE_CHUNKS,
  retrieveRelevantKnowledge
};
