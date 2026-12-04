const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { searchLibraryDocs } = require('../src/mcp/client');
const { createSession } = require('../src/mcp/server');

const question = 'What is the 15-minute check-in rule?';

test('stdio supports discovery and returns the same documents as chat', () => {
  const messages = [];
  const receive = createSession();
  const docs = searchLibraryDocs(question, (message) => {
    messages.push(message);
    return receive(message);
  });
  assert.deepEqual(messages.map(m => m.method), [
    'initialize', 'notifications/initialized', 'tools/list', 'tools/call'
  ]);
  assert.ok(docs.some(d => d.content.includes('15 minutes')));
  const run = spawnSync(process.execPath, [require.resolve('../src/mcp/server')], {
    input: messages.map(m => JSON.stringify(m)).join('\n') + '\n', encoding: 'utf8'
  });
  assert.equal(run.status, 0, run.stderr);
  const replies = run.stdout.trim().split(/\r?\n/).map(line => JSON.parse(line));
  assert.deepEqual(replies.map(r => r.id), [1, 2, 3]);
  assert.equal(replies[1].result.tools[0].name, 'search_library_docs');
  assert.deepEqual(replies[2].result.structuredContent.documents, docs);
});

test('rejects premature calls, unknown tools and invalid questions', () => {
  const receive = createSession();
  const call = { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'missing' } };
  assert.equal(receive(call).error.code, -32002);
  searchLibraryDocs(question, receive);
  assert.equal(receive(call).error.code, -32602);
  for (const query of ['', ' ', 42, 'x'.repeat(501)]) {
    assert.throws(() => searchLibraryDocs(query), /invalid query/);
  }
});

test('chat route cites MCP policy results and scopes booking previews', async () => {
  Object.assign(process.env, {
    NODE_ENV: 'test', USE_SQLJS: '1', DATABASE_PATH: ':memory:', TURSO_DATABASE_URL: ''
  });
  global.__SQLJS = await require('sql.js')();
  const router = require('../src/routes/ai');
  const db = require('../src/db/async-db');
  await db.ensureSchemaAndSeed();
  // Exercise the actual Express handler without a TCP listener.
  const principal = { subject: 'student-a', scopes: ['rooms:read', 'reservations:read'] };
  const ask = message => new Promise((resolve, reject) => {
    const req = { method: 'POST', url: '/chat', body: { message }, principal };
    const res = {
      status(code) { assert.equal(code, 200); return this; },
      json(body) { resolve({ body }); }
    };
    router.handle(req, res, reject);
  });
  const policy = await ask(question);
  assert.match(policy.body.reply, /15 minutes/);
  assert.ok(policy.body.sources.some(s => s.startsWith('MCP search_library_docs:')));
  // An unfiltered LIMIT 50 would hide all of this student's bookings.
  await db.exec(`
    WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM seq WHERE n < 51)
    INSERT INTO reservations (id, room_id, date, start_time, end_time, status, created_at)
    SELECT 'early_' || n, 'rm_1a2B3cD', date('2027-01-01', '+' || n || ' days'),
           '09:00', '10:00', 'pending_checkin', '2026-12-01' FROM seq;
  `);
  const bookings = await ask('Show my bookings');
  assert.match(bookings.body.reply, /rsv_9X8y7Z/);
  assert.doesNotMatch(bookings.body.reply, /rsv_Aa1Bb2|current library study rooms/);
  const slot = await ask('Which rooms are available on 2027-01-02 from 9:00 to 10:00?');
  assert.match(slot.body.reply, /Already booked for that slot: Study Room A/);
  const logged = await db.get("SELECT COUNT(*) AS n FROM research_queries WHERE source = 'chatbot' AND is_sample = 0");
  assert.equal(logged.n, 0);
});
