/**
 * AI Store (Persistence for Anonymized Research Queries & Library Catalog).
 * Uses async-db.js (Turso/libSQL on Vercel, better-sqlite3 locally).
 */

const crypto = require('crypto');
const db = require('../db/async-db');
const { classifyDomain, normalizeText, tokenize } = require('../ai/embeddings');

function daysAgoIso(days, hour = 10) {
  const d = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  d.setUTCHours(hour, 0, 0, 0);
  return d.toISOString();
}

let aiSeedPromise = null;

async function ensureAiSeeded() {
  if (aiSeedPromise) return aiSeedPromise;
  aiSeedPromise = (async () => {
    await db.ensureSchemaAndSeed();

    const catRow = await db.get('SELECT COUNT(*) AS n FROM library_catalog');
    if (!catRow || Number(catRow.n) === 0) {
      const catalog = [
        ['cat_01', 'Deep Learning for Healthcare Informatics', 'S. Chen & M. Patel', 'book', 'Health & Medicine', 'ai machine learning deep learning healthcare medical diagnosis disease detection clinical', 2, 3, 'Floor 2 - Medical Reference A4'],
        ['cat_02', 'Designing Data-Intensive Software Systems', 'M. Kleppmann', 'book', 'Computer Science & AI', 'software architecture distributed systems microservices engineering', 3, 4, 'Floor 1 - CS Wing B2'],
        ['cat_03', 'Natural Language Processing with Transformers', 'L. Tunstall, L. von Werra, T. Wolf', 'book', 'Computer Science & AI', 'llm large language models nlp transformers software code', 1, 2, 'Floor 1 - CS Wing B1'],
        ['cat_04', 'Smart Microgrids & Renewable Energy Integration', 'A. Rahman', 'journal', 'Engineering & Sustainability', 'renewable solar microgrid energy grid power forecasting', 1, 2, 'Digital Journals Portal'],
        ['cat_05', 'Central Bank Digital Currencies & Monetary Stability', 'BIS Research Group', 'journal', 'Economics & Finance', 'cbdc central bank digital currency monetary policy financial', 1, 1, 'Digital Journals Portal'],
        ['cat_06', 'AI Governance & Copyright Policy Review', 'E. Alvarez', 'journal', 'Law, Policy & Education', 'ai ethics regulation copyright legal governance policy', 2, 2, 'Floor 2 - Law & Policy C1']
      ];
      for (const item of catalog) {
        await db.run(
          `INSERT OR IGNORE INTO library_catalog
            (id, title, author, resource_type, academic_domain, keywords, available_copies, total_copies, location)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          item
        );
      }
    }

    const qRow = await db.get('SELECT COUNT(*) AS n FROM research_queries');
    if (!qRow || Number(qRow.n) === 0) {
      const samples = [
        ['AI for medical diagnosis', 12],
        ['Machine learning in healthcare', 11],
        ['Deep learning for disease detection', 9],
        ['AI for medical diagnosis', 7],
        ['Clinical decision support using neural networks', 5],
        ['Machine learning in healthcare', 4],
        ['Deep learning for disease detection', 2],
        ['AI for medical diagnosis', 1],
        ['Transformer models for clinical notes', 1],
        ['AI for medical diagnosis', 0],
        ['Large language models in software engineering', 10],
        ['Automated code review using LLMs', 8],
        ['AI coding assistants software testing', 4],
        ['Large language models in software engineering', 2],
        ['Automated code review using LLMs', 1],
        ['AI pair programming productivity', 0],
        ['Renewable energy microgrid optimization', 11],
        ['Solar power forecasting with neural networks', 6],
        ['Smart grid battery storage scheduling', 3],
        ['Renewable energy microgrid optimization', 1],
        ['Central bank digital currencies policy', 9],
        ['Algorithmic trading risk management', 6],
        ['CBDC impact on commercial banking', 2],
        ['Post-quantum cryptography migration', 5],
        ['Quantum cryptography security protocols', 3],
        ['Zero trust authentication architecture', 1],
        ['Post-quantum cryptography migration', 0],
        ['AI ethics and copyright regulation', 7],
        ['Generative AI governance in education', 2]
      ];

      for (let i = 0; i < samples.length; i += 1) {
        const [text, daysAgo] = samples[i];
        await db.run(
          `INSERT OR IGNORE INTO research_queries
            (id, query_text, normalized_text, academic_domain, source, is_sample, created_at)
           VALUES (?, ?, ?, ?, 'sample_seed', 1, ?)`,
          [
            `rq_seed_${String(i + 1).padStart(3, '0')}`,
            text,
            normalizeText(text),
            classifyDomain(text),
            daysAgoIso(daysAgo, 9 + (i % 8))
          ]
        );
      }
    }
  })().catch((err) => {
    aiSeedPromise = null;
    throw err;
  });
  return aiSeedPromise;
}

async function logResearchQuery(queryText, source = 'chatbot') {
  await ensureAiSeeded();
  const cleaned = String(queryText || '').trim().slice(0, 300);
  if (!cleaned || cleaned.length < 3) return null;

  const id = `rq_${crypto.randomUUID().slice(0, 12)}`;
  const now = new Date().toISOString();
  const domain = classifyDomain(cleaned);
  const norm = normalizeText(cleaned);

  await db.run(
    `INSERT INTO research_queries
      (id, query_text, normalized_text, academic_domain, source, is_sample, created_at)
     VALUES (?, ?, ?, ?, ?, 0, ?)`,
    [id, cleaned, norm, domain, source, now]
  );

  return { id, queryText: cleaned, academicDomain: domain, source, createdAt: now };
}

async function listResearchQueries({ startDate, endDate, domain, includeSample = true } = {}) {
  await ensureAiSeeded();
  let sql = `
    SELECT id, query_text, normalized_text, academic_domain, source, is_sample, created_at
    FROM research_queries
  `;
  const where = [];
  const params = [];

  if (!includeSample) where.push('is_sample = 0');
  if (startDate) {
    where.push('created_at >= ?');
    params.push(`${startDate}T00:00:00.000Z`);
  }
  if (endDate) {
    where.push('created_at <= ?');
    params.push(`${endDate}T23:59:59.999Z`);
  }
  if (domain && domain !== 'all') {
    where.push('academic_domain = ?');
    params.push(domain);
  }

  if (where.length > 0) sql += ` WHERE ${where.join(' AND ')}`;
  sql += ' ORDER BY created_at ASC';
  return db.all(sql, params);
}

async function listLibraryCatalog() {
  await ensureAiSeeded();
  return db.all(`
    SELECT id, title, author, resource_type, academic_domain, keywords, available_copies, total_copies, location
    FROM library_catalog
    ORDER BY title ASC
  `);
}

async function searchLibraryCatalog(queryText) {
  const tokens = tokenize(queryText).filter(
    (t) => !['room', 'rooms', 'reservation', 'reservations', 'booking', 'bookings', 'check', 'available', 'active'].includes(t)
  );
  if (tokens.length === 0) return [];
  const all = await listLibraryCatalog();
  return all
    .map((item) => {
      const hayTokens = new Set(tokenize(`${item.title} ${item.author} ${item.academic_domain} ${item.keywords}`));
      let hits = 0;
      for (const t of tokens) {
        if (hayTokens.has(t)) hits += 1;
      }
      return { ...item, score: hits };
    })
    .filter((i) => i.score > 0)
    .sort((a, b) => b.score - a.score);
}

module.exports = {
  logResearchQuery,
  listResearchQueries,
  listLibraryCatalog,
  searchLibraryCatalog
};
