/**
 * AI Library Assistant Service & Research Analytics Aggregator.
 *
 * Strictly enforces:
 * - Zero hallucination on room availability, reservations, or policies
 * - Layer 2 scope & Layer 3 ownership checks when reading reservation data
 * - Privacy-safe aggregation for Research Analytics (zero student PII)
 */

const { findAllRooms, findRoomById } = require('../store/rooms');
const {
  findAllReservations,
  findReservationById,
  findConflictingReservation
} = require('../store/reservations');
const { toRoomRepresentation } = require('../representations/rooms');
const { toReservationRepresentation } = require('../representations/reservations');
const { canAccessObject } = require('../auth/ownership');
const { retrieveRelevantKnowledge } = require('./rag');
const {
  extractFeatures,
  cosineSimilarity,
  clusterQueries
} = require('./embeddings');
const {
  logResearchQuery,
  listResearchQueries,
  listLibraryCatalog,
  searchLibraryCatalog
} = require('../store/ai');

function hasScope(principal, scope) {
  if (!principal || !Array.isArray(principal.scopes)) return false;
  return principal.scopes.includes('admin:manage') || principal.scopes.includes(scope);
}

function isResearchLikeQuery(text) {
  const lower = String(text || '').toLowerCase();
  const reservationWords = /(room|book|reserve|reservation|check-?in|cancel|hours|open|close|wifi|policy|rules|etag|412|how to use|portal|my bookings)/;
  const researchWords = /(research|paper|journal|book|literature|study|topic|ai|machine learning|deep learning|healthcare|medical|energy|solar|cbdc|finance|quantum|cryptography|nlp|llm|software)/;
  return researchWords.test(lower) && !/study room/i.test(lower) ? true : (researchWords.test(lower) && !reservationWords.test(lower));
}

async function getAccessibleReservations(principal) {
  if (!hasScope(principal, 'reservations:read')) {
    return { allowed: false, items: [] };
  }

  const all = await findAllReservations({ limit: 50 });
  const visible = [];
  for (const row of all) {
    const detailed = (await findReservationById(row.id)) || row;
    if (canAccessObject(principal, detailed)) {
      visible.push({
        ...toReservationRepresentation(detailed),
        date: detailed.date,
        startTime: detailed.start_time,
        endTime: detailed.end_time
      });
    }
  }
  return { allowed: true, items: visible };
}

/**
 * Handles a student/staff chat message with RAG + real DB context.
 */
async function handleAssistantChat({ message, currentPath = '/', principal }) {
  const text = String(message || '').trim();
  const lower = text.toLowerCase();
  const sources = [];
  const actions = [];
  const sections = [];

  // Anonymized research query logging when user asks a research/catalog question
  if (isResearchLikeQuery(text)) {
    await logResearchQuery(text, 'chatbot');
  }

  // 1. Check availability / rooms queries
  const asksRooms = /(room|space|pod|seat|capacity|available|availability|slot|book|reserve)/.test(lower);
  if (asksRooms) {
    if (hasScope(principal, 'rooms:read')) {
      const rooms = (await findAllRooms()).map(toRoomRepresentation);
      sources.push('Live Study Rooms Database (/v1/rooms)');

      // Check if user specified a date (YYYY-MM-DD) & time range (HH:MM)
      const dateMatch = text.match(/\b(\d{4}-\d{2}-\d{2})\b/);
      const timeMatches = text.match(/\b([01]?\d|2[0-3]):[0-5]\d\b/g);

      if (dateMatch && timeMatches && timeMatches.length >= 2) {
        const [startTime, endTime] = timeMatches;
        const date = dateMatch[1];
        const availableRooms = [];
        const busyRooms = [];

        for (const r of rooms) {
          const conflict = await findConflictingReservation(r.id, date, startTime, endTime);
          if (conflict) busyRooms.push(r);
          else availableRooms.push(r);
        }

        if (availableRooms.length > 0) {
          sections.push(
            `Available rooms on ${date} (${startTime}–${endTime}):\n` +
            availableRooms.map((r) => `• ${r.name} (${r.id}) — ${r.capacity} seats, ${r.location}`).join('\n')
          );
          actions.push({
            label: `Book ${availableRooms[0].name}`,
            to: `/rooms/${availableRooms[0].id}`
          });
        } else {
          sections.push(`No rooms are free on ${date} between ${startTime} and ${endTime}.`);
        }

        if (busyRooms.length > 0) {
          sections.push(
            `Already booked for that slot: ${busyRooms.map((r) => r.name).join(', ')}.`
          );
        }
      } else {
        sections.push(
          `Here are the current library study rooms:\n` +
          rooms.map((r) => `• ${r.name} (${r.id}) — ${r.capacity} seats · ${r.location}`).join('\n')
        );
        sections.push(
          'To check an exact time slot, ask me with a date and time (e.g. "Is Study Room A free on 2026-12-10 from 10:00 to 12:00?"), or open Study Rooms to reserve.'
        );
      }

      actions.push({ label: 'Browse Study Rooms', to: '/rooms' });
    } else {
      sections.push('Your account does not have the `rooms:read` permission required to view study rooms.');
    }
  }

  // 2. Check user's own reservations (Layer 2 + Layer 3 enforced)
  const asksMyReservations = /(my\s+(?:\w+\s+)?(?:reservation|booking)|active\s+(?:reservation|booking)|check-?in|checked in|booking status|cancel)/.test(lower);
  if (asksMyReservations) {
    const rsvResult = await getAccessibleReservations(principal);
    if (!rsvResult.allowed) {
      sections.push(
        'Your current role does not include the `reservations:read` permission, so I cannot access reservation records. ' +
        'Contact library staff or sign in with a standard Student account to manage bookings.'
      );
    } else {
      sources.push('Your Authorized Reservations (/v1/reservations)');
      if (rsvResult.items.length === 0) {
        sections.push('You currently have no reservations visible under your account.');
      } else {
        const preview = rsvResult.items.slice(0, 5);
        const isStaff = hasScope(principal, 'admin:manage');
        sections.push(
          `${isStaff ? 'System reservations (staff oversight)' : 'Your reservations'} (${rsvResult.items.length} total):\n` +
          preview
            .map((r) => `• ${r.id} (${r.roomId}) — ${r.date || 'Scheduled'} ${r.startTime || ''}–${r.endTime || ''} · Status: ${r.status}`)
            .join('\n')
        );
      }
      actions.push({ label: 'Open Reservations', to: '/reservations' });
    }
  }

  // 3. Catalog / research resource search
  const catalogMatches = await searchLibraryCatalog(text);
  if (catalogMatches.length > 0) {
    sources.push('University Library Catalog');
    sections.push(
      `Matching library research materials:\n` +
      catalogMatches
        .slice(0, 3)
        .map(
          (c) =>
            `• ${c.title} (${c.resource_type}) by ${c.author} — ${c.available_copies}/${c.total_copies} available (${c.location})`
        )
        .join('\n')
    );
  }

  // 4. RAG lookup over verified library rules & portal documentation
  const ragDocs = retrieveRelevantKnowledge(text, 2);
  if (ragDocs.length > 0 && (sections.length === 0 || /(rule|policy|hour|how|what|why|help|portal|15|etag|412|scope|role|navigate)/.test(lower))) {
    sources.push(...ragDocs.map((d) => `Library Docs: ${d.title}`));
    for (const doc of ragDocs) {
      sections.push(`${doc.title}:\n${doc.content}`);
    }
  }

  // 5. Context-aware hint based on current page
  if (sections.length === 0) {
    const pageHints = {
      '/': 'You are on the Dashboard, where you can view your active booking, granted scopes, and quick room overview.',
      '/rooms': 'You are on Study Rooms, where you can filter spaces by name or seating capacity and pick a room to reserve.',
      '/reservations': 'You are on Reservations, where you can check in (`pending_checkin` → `checked_in`) or cancel pending bookings.',
      '/ai-analytics': 'You are on AI Research Analytics, which aggregates anonymized student research trends and collection gaps.'
    };
    const matchedHint = Object.entries(pageHints).find(([p]) =>
      p === '/' ? currentPath === '/' : currentPath.startsWith(p)
    );
    sections.push(
      "I couldn't find an exact match in the verified library knowledge base or live database for that question. " +
      (matchedHint ? `${matchedHint[1]} ` : '') +
      'Try asking about study room availability, your reservations, library operating hours, the 15-minute check-in rule, or research materials in the catalog.'
    );
  }

  // Deduplicate sources & actions
  const uniqueSources = [...new Set(sources)];
  const uniqueActions = actions.filter(
    (a, idx, arr) => arr.findIndex((x) => x.to === a.to) === idx
  );

  return {
    reply: sections.join('\n\n'),
    sources: uniqueSources,
    actions: uniqueActions,
    contextUsed: {
      currentPath,
      authenticated: Boolean(principal),
      hasReservationAccess: hasScope(principal, 'reservations:read')
    },
    timestamp: new Date().toISOString()
  };
}

/**
 * Generates aggregated, privacy-safe Research Analytics from anonymized queries
 * and the library catalog.
 */
async function buildResearchAnalytics({
  startDate,
  endDate,
  domain = 'all',
  topic = 'all',
  period = 'day',
  includeSample = true
} = {}) {
  const rawRows = await listResearchQueries({ startDate, endDate, domain, includeSample });
  const catalog = await listLibraryCatalog();

  const liveCount = rawRows.filter((r) => Number(r.is_sample) === 0).length;
  const sampleCount = rawRows.filter((r) => Number(r.is_sample) === 1).length;

  // Cluster all filtered queries semantically
  let clusters = clusterQueries(rawRows, 0.34);

  // If a specific topic filter is selected, filter clusters & rows consistently
  if (topic && topic !== 'all') {
    clusters = clusters.filter((c) => c.mainTopic === topic);
  }

  const filteredRows =
    topic && topic !== 'all' ? clusters.flatMap((c) => c.items) : rawRows;

  // 1. Domain distribution
  const domainMap = new Map();
  for (const r of filteredRows) {
    domainMap.set(r.academic_domain, (domainMap.get(r.academic_domain) || 0) + 1);
  }
  const totalFiltered = filteredRows.length;
  const domainDistribution = [...domainMap.entries()]
    .map(([d, count]) => ({
      domain: d,
      count,
      sharePct: totalFiltered > 0 ? Math.round((count / totalFiltered) * 100) : 0
    }))
    .sort((a, b) => b.count - a.count);

  // 2. Trend over time (comparing first half vs second half of window for % change)
  const bucketMap = new Map();
  for (const r of filteredRows) {
    const d = new Date(r.created_at);
    let key;
    if (period === 'week') {
      const tmp = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
      const day = tmp.getUTCDay() || 7;
      tmp.setUTCDate(tmp.getUTCDate() - day + 1);
      key = tmp.toISOString().slice(0, 10);
    } else {
      key = r.created_at.slice(0, 10);
    }
    bucketMap.set(key, (bucketMap.get(key) || 0) + 1);
  }
  const trends = [...bucketMap.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([date, count]) => ({ date, count, label: date }));

  // 3. Top topics with % change (recent 7 days vs prior window)
  const cutoffMs = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const topTopics = clusters.map((c) => {
    let recent = 0;
    let prior = 0;
    for (const item of c.items) {
      const ts = Date.parse(item.created_at);
      if (ts >= cutoffMs) recent += 1;
      else prior += 1;
    }
    let changePct = 0;
    if (prior === 0 && recent > 0) changePct = 100;
    else if (prior > 0) changePct = Math.round(((recent - prior) / prior) * 100);

    return {
      topic: c.mainTopic,
      domain: c.domain,
      count: c.queryCount,
      recentCount: recent,
      priorCount: prior,
      changePct,
      trend: changePct > 10 ? 'rising' : changePct < -10 ? 'declining' : 'steady'
    };
  });

  const trendingTopicsCount = topTopics.filter((t) => t.trend === 'rising').length;

  // 4. Resource Demand & Collection Gap Insights (comparing clusters vs library_catalog)
  const catalogVectors = catalog.map((item) => ({
    ...item,
    vec: extractFeatures(`${item.title} ${item.academic_domain} ${item.keywords}`)
  }));

  const resourceDemand = clusters.map((c) => {
    const topicVec = extractFeatures(
      `${c.mainTopic} ${c.relatedQueries.map((q) => q.text).join(' ')}`
    );
    const matchingResources = catalogVectors
      .filter((item) => cosineSimilarity(topicVec, item.vec) >= 0.22 || item.academic_domain === c.domain)
      .filter((item) => cosineSimilarity(topicVec, item.vec) >= 0.18);

    const availableCopies = matchingResources.reduce(
      (sum, r) => sum + Number(r.available_copies || 0),
      0
    );

    let gapStatus = 'Adequate';
    let actualGapNote = `${matchingResources.length} catalog title(s) (${availableCopies} available copy/copies).`;
    let aiRecommendation = `Maintain current holdings for ${c.mainTopic}; monitor semester demand.`;

    if (matchingResources.length === 0) {
      gapStatus = 'High Gap';
      actualGapNote = `0 matching resources found in library catalog despite ${c.queryCount} research queries.`;
      aiRecommendation = `AI Recommendation: Acquire 2–3 core textbooks or journal subscriptions covering ${c.mainTopic} (${c.domain}).`;
    } else if (c.queryCount >= 4 && availableCopies <= 2) {
      gapStatus = 'Limited Supply';
      actualGapNote = `Only ${matchingResources.length} title(s) (${availableCopies} available) for ${c.queryCount} queries.`;
      aiRecommendation = `AI Recommendation: Add digital/e-book licenses for ${c.mainTopic} to prevent hold bottlenecks.`;
    }

    return {
      topic: c.mainTopic,
      domain: c.domain,
      demandCount: c.queryCount,
      matchingTitles: matchingResources.map((r) => r.title),
      availableResources: availableCopies,
      gapStatus,
      actualGapNote,
      aiRecommendation
    };
  });

  // Available filter options from full dataset
  const allRows = await listResearchQueries({ includeSample });
  const allClusters = clusterQueries(allRows, 0.34);
  const availableDomains = [...new Set(allRows.map((r) => r.academic_domain))].sort();
  const availableTopics = [...new Set(allClusters.map((c) => c.mainTopic))].sort();

  return {
    dataSummary: {
      totalQueries: totalFiltered,
      liveQueries: liveCount,
      sampleQueries: sampleCount,
      hasSampleData: sampleCount > 0
    },
    kpis: {
      totalQueries: totalFiltered,
      uniqueTopics: clusters.length,
      trendingTopicsCount,
      topDomain: domainDistribution[0]?.domain || 'N/A'
    },
    trends,
    topTopics,
    clusters: clusters.map(({ items, ...rest }) => rest),
    domainDistribution,
    resourceDemand,
    availableFilters: {
      domains: availableDomains,
      topics: availableTopics
    }
  };
}

module.exports = {
  handleAssistantChat,
  buildResearchAnalytics
};
