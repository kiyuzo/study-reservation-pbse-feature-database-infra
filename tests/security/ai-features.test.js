const request = require('supertest');
const app = require('../../service/src/app');
const { mintToken } = require('../../service/src/auth/tokens');
const { clusterQueries, extractFeatures, cosineSimilarity } = require('../../service/src/ai/embeddings');

describe('AI Library Assistant & Research Analytics', () => {
  let studentAToken;
  let studentBToken;
  let studentLimitedToken;
  let adminToken;

  beforeAll(() => {
    const Database = require('better-sqlite3');
    const path = require('path');
    const db = new Database(path.resolve(__dirname, '../../service/db/reservation.sqlite'));
    db.prepare('INSERT OR REPLACE INTO reservation_owners (reservation_id, owner_subject) VALUES (?, ?)').run('rsv_9X8y7Z', 'student-a');
    db.prepare('INSERT OR REPLACE INTO reservation_owners (reservation_id, owner_subject) VALUES (?, ?)').run('rsv_Aa1Bb2', 'student-b');
    db.close();

    studentAToken = mintToken({
      subject: 'student-a',
      scopes: ['rooms:read', 'reservations:read', 'reservations:create', 'reservations:cancel', 'reservations:checkin']
    });
    studentBToken = mintToken({
      subject: 'student-b',
      scopes: ['rooms:read', 'reservations:read', 'reservations:create', 'reservations:cancel']
    });
    studentLimitedToken = mintToken({
      subject: 'student-limited',
      scopes: ['rooms:read']
    });
    adminToken = mintToken({
      subject: 'admin-user',
      scopes: ['rooms:read', 'reservations:read', 'admin:manage']
    });
  });

  describe('Semantic Embeddings & Clustering', () => {
    it('clusters semantically related healthcare AI queries together', () => {
      const rows = [
        { query_text: 'AI for medical diagnosis' },
        { query_text: 'Machine learning in healthcare' },
        { query_text: 'Deep learning for disease detection' },
        { query_text: 'Renewable energy microgrid optimization' }
      ];

      const v1 = extractFeatures('AI for medical diagnosis');
      const v2 = extractFeatures('Machine learning in healthcare');
      expect(cosineSimilarity(v1, v2)).toBeGreaterThan(0.34);

      const clusters = clusterQueries(rows, 0.34);
      const healthcareCluster = clusters.find((c) => c.mainTopic === 'AI & Machine Learning in Healthcare');
      expect(healthcareCluster).toBeDefined();
      expect(healthcareCluster.queryCount).toBe(3);
    });
  });

  describe('POST /v1/ai/chat', () => {
    it('rejects unauthenticated callers with 401', async () => {
      const res = await request(app).post('/v1/ai/chat').send({ message: 'Which rooms are available?' });
      expect(res.statusCode).toBe(401);
    });

    it('returns live rooms and RAG policy info for authenticated student', async () => {
      const res = await request(app)
        .post('/v1/ai/chat')
        .set('Authorization', `Bearer ${studentAToken}`)
        .send({ message: 'Which study rooms are available and what is the 15-minute check-in rule?', currentPath: '/rooms' });

      expect(res.statusCode).toBe(200);
      expect(res.body.reply).toContain('Study Room A');
      expect(res.body.reply).toContain('15 minutes');
      expect(res.body.sources.length).toBeGreaterThan(0);
    });

    it('enforces Layer 3 ownership so student-b never sees student-a reservations', async () => {
      const res = await request(app)
        .post('/v1/ai/chat')
        .set('Authorization', `Bearer ${studentBToken}`)
        .send({ message: 'What are my active reservations?', currentPath: '/reservations' });

      expect(res.statusCode).toBe(200);
      expect(res.body.reply).not.toContain('rsv_9X8y7Z');
      expect(res.body.reply).toContain('rsv_Aa1Bb2');
    });

    it('informs student-limited when lacking reservations:read scope', async () => {
      const res = await request(app)
        .post('/v1/ai/chat')
        .set('Authorization', `Bearer ${studentLimitedToken}`)
        .send({ message: 'Check my bookings', currentPath: '/' });

      expect(res.statusCode).toBe(200);
      expect(res.body.reply).toContain('reservations:read');
    });
  });

  describe('GET /v1/ai/analytics', () => {
    it('returns 401 when unauthenticated and 403 for non-admin student', async () => {
      const r1 = await request(app).get('/v1/ai/analytics');
      expect(r1.statusCode).toBe(401);

      const r2 = await request(app)
        .get('/v1/ai/analytics')
        .set('Authorization', `Bearer ${studentAToken}`);
      expect(r2.statusCode).toBe(403);
    });

    it('returns aggregated KPIs, trends, clusters, and gap insights for staff/admin without PII', async () => {
      const res = await request(app)
        .get('/v1/ai/analytics')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.statusCode).toBe(200);
      expect(res.body.kpis.totalQueries).toBeGreaterThan(0);
      expect(res.body.clusters.length).toBeGreaterThan(0);
      expect(res.body.domainDistribution.length).toBeGreaterThan(0);
      expect(res.body.resourceDemand.length).toBeGreaterThan(0);
      expect(JSON.stringify(res.body)).not.toContain('student-a');
      expect(JSON.stringify(res.body)).not.toContain('NARESWARI');
    });
  });
});
