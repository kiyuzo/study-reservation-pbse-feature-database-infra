/**
 * Semantic NLP & Embedding Engine (zero external runtime dependencies).
 *
 * Combines normalized token unigrams, character 3-grams, and domain concept
 * expansion into L2-normalized sparse vectors so semantically related queries
 * (e.g. "AI for medical diagnosis", "Machine learning in healthcare",
 * "Deep learning for disease detection") achieve high cosine similarity.
 */

const STOPWORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'by', 'for', 'from',
  'how', 'in', 'into', 'is', 'it', 'of', 'on', 'or', 'that', 'the',
  'their', 'this', 'to', 'using', 'what', 'with', 'about', 'can', 'do'
]);

const CONCEPT_GROUPS = [
  {
    concept: 'concept:ai_ml',
    terms: [
      'ai', 'artificial intelligence', 'machine learning', 'ml', 'deep learning',
      'dl', 'neural network', 'neural networks', 'transformer', 'transformers',
      'llm', 'large language model', 'large language models', 'nlp', 'computer vision'
    ]
  },
  {
    concept: 'concept:healthcare_med',
    terms: [
      'medical', 'medicine', 'healthcare', 'health', 'clinical', 'disease',
      'diagnosis', 'diagnostic', 'diagnostics', 'patient', 'radiology', 'pathology',
      'hospital', 'biomedical', 'epidemiology'
    ]
  },
  {
    concept: 'concept:software_eng',
    terms: [
      'software', 'code', 'coding', 'programming', 'developer', 'testing',
      'code review', 'architecture', 'microservice', 'microservices', 'api', 'devops'
    ]
  },
  {
    concept: 'concept:energy_climate',
    terms: [
      'renewable', 'solar', 'wind', 'microgrid', 'grid', 'energy', 'battery',
      'climate', 'carbon', 'sustainability', 'sustainable', 'photovoltaic', 'green'
    ]
  },
  {
    concept: 'concept:finance_econ',
    terms: [
      'finance', 'financial', 'economic', 'economics', 'banking', 'bank',
      'currency', 'currencies', 'cbdc', 'digital currency', 'trading', 'risk',
      'inflation', 'monetary', 'fintech', 'market'
    ]
  },
  {
    concept: 'concept:security_crypto',
    terms: [
      'security', 'cybersecurity', 'cryptography', 'cryptographic', 'encryption',
      'quantum', 'post-quantum', 'authentication', 'oauth', 'privacy', 'zero trust',
      'vulnerability', 'threat'
    ]
  },
  {
    concept: 'concept:education_law',
    terms: [
      'education', 'learning', 'pedagogy', 'student', 'curriculum', 'law',
      'legal', 'regulation', 'governance', 'policy', 'ethics', 'copyright'
    ]
  }
];

function stemWord(word) {
  if (word.length <= 4) return word;
  return word
    .replace(/(ations|ition|ation|ments|ment|ness|ities|ity|ing|ies|ied|ed|es|s)$/i, (m) => {
      if (m === 'ies' || m === 'ied') return 'y';
      return '';
    });
}

function normalizeText(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenize(text) {
  const norm = normalizeText(text);
  if (!norm) return [];
  return norm
    .split(/\s+/)
    .filter((w) => w.length > 1 && !STOPWORDS.has(w));
}

function extractFeatures(text) {
  const norm = normalizeText(text);
  const tokens = tokenize(norm);
  const weights = new Map();

  const addWeight = (key, val) => {
    weights.set(key, (weights.get(key) || 0) + val);
  };

  // Word unigrams + stemmed roots
  for (const tok of tokens) {
    addWeight(`w:${tok}`, 1.0);
    const stem = stemWord(tok);
    if (stem && stem !== tok) {
      addWeight(`s:${stem}`, 0.8);
    }
    // Character 3-grams for morphological similarity
    if (tok.length >= 4) {
      for (let i = 0; i <= tok.length - 3; i += 1) {
        addWeight(`g:${tok.slice(i, i + 3)}`, 0.2);
      }
    }
  }

  // Semantic concept expansion
  for (const group of CONCEPT_GROUPS) {
    let matched = 0;
    for (const term of group.terms) {
      if (term.includes(' ')) {
        if (norm.includes(term)) matched += 1;
      } else if (tokens.includes(term) || tokens.some((t) => stemWord(t) === stemWord(term))) {
        matched += 1;
      }
    }
    if (matched > 0) {
      addWeight(group.concept, Math.min(2.5, 1.4 + matched * 0.45));
    }
  }

  // L2 normalize
  let normSq = 0;
  for (const v of weights.values()) normSq += v * v;
  const mag = Math.sqrt(normSq) || 1;
  for (const [k, v] of weights.entries()) {
    weights.set(k, v / mag);
  }

  return weights;
}

function cosineSimilarity(vecA, vecB) {
  if (!vecA || !vecB) return 0;
  let dot = 0;
  const [smaller, larger] = vecA.size <= vecB.size ? [vecA, vecB] : [vecB, vecA];
  for (const [k, v] of smaller.entries()) {
    const other = larger.get(k);
    if (other !== undefined) dot += v * other;
  }
  return dot;
}

const DOMAIN_SIGNATURES = [
  {
    domain: 'Health & Medicine',
    concepts: ['concept:healthcare_med'],
    keywords: ['medical', 'healthcare', 'clinical', 'disease', 'diagnosis', 'patient', 'biomedical', 'radiology']
  },
  {
    domain: 'Computer Science & AI',
    concepts: ['concept:ai_ml', 'concept:software_eng', 'concept:security_crypto'],
    keywords: ['ai', 'machine learning', 'deep learning', 'software', 'llm', 'code', 'quantum', 'security', 'cryptography']
  },
  {
    domain: 'Engineering & Sustainability',
    concepts: ['concept:energy_climate'],
    keywords: ['renewable', 'solar', 'microgrid', 'energy', 'climate', 'sustainability', 'battery', 'grid']
  },
  {
    domain: 'Economics & Finance',
    concepts: ['concept:finance_econ'],
    keywords: ['finance', 'financial', 'economic', 'cbdc', 'currency', 'trading', 'risk', 'monetary', 'bank']
  },
  {
    domain: 'Law, Policy & Education',
    concepts: ['concept:education_law'],
    keywords: ['policy', 'law', 'legal', 'regulation', 'governance', 'ethics', 'education', 'learning']
  }
];

function classifyDomain(text) {
  const norm = normalizeText(text);
  const vec = extractFeatures(norm);
  let bestDomain = 'Interdisciplinary Studies';
  let bestScore = 0;

  for (const sig of DOMAIN_SIGNATURES) {
    let score = 0;
    for (const c of sig.concepts) {
      if (vec.has(c)) score += 2;
    }
    for (const kw of sig.keywords) {
      if (norm.includes(kw)) score += 1;
    }
    if (score > bestScore) {
      bestScore = score;
      bestDomain = sig.domain;
    }
  }

  return bestDomain;
}

function labelCluster(texts) {
  const combined = texts.map(normalizeText).join(' ');
  const hasAi = /(^|\s)(ai|machine learning|deep learning|neural|llm|transformer)/.test(combined);
  const hasMed = /(medical|healthcare|clinical|disease|diagnosis|health)/.test(combined);
  const hasSoft = /(software|code|programming|architecture|microservice)/.test(combined);
  const hasEnergy = /(renewable|solar|microgrid|energy|climate|grid)/.test(combined);
  const hasFin = /(cbdc|currency|finance|financial|trading|monetary|risk)/.test(combined);
  const hasSec = /(quantum|cryptography|security|cybersecurity|privacy|oauth)/.test(combined);

  if (hasAi && hasMed) return 'AI & Machine Learning in Healthcare';
  if (hasAi && hasSoft) return 'LLMs & AI in Software Engineering';
  if (hasEnergy) return 'Renewable Energy & Smart Microgrids';
  if (hasFin) return 'Digital Finance, CBDCs & Risk Modeling';
  if (hasSec) return 'Post-Quantum & Cybersecurity Systems';
  if (hasAi) return 'Applied Artificial Intelligence & NLP';
  if (hasMed) return 'Clinical & Biomedical Informatics';

  // Fallback: top frequent non-stopword terms from cluster
  const freq = new Map();
  for (const t of texts) {
    for (const w of tokenize(t)) {
      freq.set(w, (freq.get(w) || 0) + 1);
    }
  }
  const topWords = [...freq.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([w]) => w.charAt(0).toUpperCase() + w.slice(1));
  return topWords.length > 0 ? topWords.join(' & ') : 'General Research';
}

function mergeCentroid(centroid, vec, count) {
  const next = new Map();
  const keys = new Set([...centroid.keys(), ...vec.keys()]);
  for (const k of keys) {
    const val = ((centroid.get(k) || 0) * count + (vec.get(k) || 0)) / (count + 1);
    if (val > 0) next.set(k, val);
  }
  let normSq = 0;
  for (const v of next.values()) normSq += v * v;
  const mag = Math.sqrt(normSq) || 1;
  for (const [k, v] of next.entries()) next.set(k, v / mag);
  return next;
}

/**
 * Groups query rows into semantic clusters using greedy centroid cosine similarity.
 * @param {Array<{ query_text: string, academic_domain?: string, created_at?: string }>} rows
 * @param {number} threshold
 */
function clusterQueries(rows, threshold = 0.34) {
  const clusters = [];

  for (const row of rows) {
    const text = String(row.query_text || '').trim();
    if (!text) continue;
    const vec = extractFeatures(text);

    let bestCluster = null;
    let bestSim = -1;

    for (const c of clusters) {
      const sim = cosineSimilarity(c.centroid, vec);
      if (sim > bestSim) {
        bestSim = sim;
        bestCluster = c;
      }
    }

    if (bestCluster && bestSim >= threshold) {
      bestCluster.centroid = mergeCentroid(bestCluster.centroid, vec, bestCluster.items.length);
      bestCluster.items.push(row);
      bestCluster.similarities.push(bestSim);
    } else {
      clusters.push({
        centroid: vec,
        items: [row],
        similarities: [1.0]
      });
    }
  }

  return clusters
    .map((c, idx) => {
      const texts = c.items.map((i) => i.query_text);
      const mainTopic = labelCluster(texts);
      const domainCounts = new Map();
      const queryCounts = new Map();

      for (const item of c.items) {
        const d = item.academic_domain || classifyDomain(item.query_text);
        domainCounts.set(d, (domainCounts.get(d) || 0) + 1);
        const qNorm = item.query_text.trim();
        queryCounts.set(qNorm, (queryCounts.get(qNorm) || 0) + 1);
      }

      const domain = [...domainCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || 'General';
      const relatedQueries = [...queryCounts.entries()]
        .map(([q, count]) => ({ text: q, count }))
        .sort((a, b) => b.count - a.count);

      const avgSim =
        c.similarities.reduce((acc, s) => acc + s, 0) / Math.max(1, c.similarities.length);

      return {
        id: `cluster_${idx + 1}`,
        mainTopic,
        domain,
        queryCount: c.items.length,
        similarityScore: Number(avgSim.toFixed(2)),
        relatedQueries,
        items: c.items
      };
    })
    .sort((a, b) => b.queryCount - a.queryCount);
}

module.exports = {
  normalizeText,
  tokenize,
  extractFeatures,
  cosineSimilarity,
  classifyDomain,
  clusterQueries
};
