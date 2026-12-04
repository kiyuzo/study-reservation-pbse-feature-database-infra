import React, { useState, useEffect, useCallback } from 'react';
import {
  fetchAiResearchAnalytics,
  type ResearchAnalyticsResponse,
  type ResearchAnalyticsFilters
} from '../api/client';
import { useToast } from '../components/Toast';
import { CardSkeleton } from '../components/LoadingSkeleton';
import {
  BarChart3,
  TrendingUp,
  Layers,
  BookOpen,
  Search,
  RefreshCw,
  Info,
  Sparkles
} from 'lucide-react';

const TrendLineChart: React.FC<{ data: { date: string; count: number; label: string }[] }> = ({ data }) => {
  if (data.length === 0) {
    return (
      <div style={{ padding: '32px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.88rem' }}>
        No query trend data matches the selected filters.
      </div>
    );
  }

  const width = 560;
  const height = 210;
  const padLeft = 36;
  const padRight = 18;
  const padTop = 16;
  const padBottom = 34;

  const maxCount = Math.max(...data.map((d) => d.count), 2);
  const innerW = width - padLeft - padRight;
  const innerH = height - padTop - padBottom;

  const points = data.map((d, i) => {
    const x = data.length === 1 ? padLeft + innerW / 2 : padLeft + (i / (data.length - 1)) * innerW;
    const y = padTop + innerH - (d.count / maxCount) * innerH;
    return { x, y, ...d };
  });

  const polyline = points.map((p) => `${p.x},${p.y}`).join(' ');
  const gridSteps = [0, Math.ceil(maxCount / 2), maxCount];

  return (
    <div style={{ width: '100%', overflowX: 'auto' }}>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        style={{ width: '100%', height: 'auto', minWidth: '340px', display: 'block' }}
        role="img"
        aria-label="Research queries over time"
      >
        {gridSteps.map((val) => {
          const y = padTop + innerH - (val / maxCount) * innerH;
          return (
            <g key={val}>
              <line x1={padLeft} y1={y} x2={width - padRight} y2={y} stroke="#e2e8f0" strokeDasharray="3 3" />
              <text x={padLeft - 8} y={y + 4} textAnchor="end" fontSize="10" fill="#64748b">
                {val}
              </text>
            </g>
          );
        })}

        {points.length > 1 && (
          <polyline
            fill="none"
            stroke="#1d4ed8"
            strokeWidth="2.5"
            strokeLinejoin="round"
            strokeLinecap="round"
            points={polyline}
          />
        )}

        {points.map((p, idx) => (
          <g key={p.date}>
            <circle cx={p.x} cy={p.y} r="4" fill="#0f172a" stroke="#ffffff" strokeWidth="1.5">
              <title>{`${p.date}: ${p.count} queries`}</title>
            </circle>
            {(idx === 0 || idx === points.length - 1 || idx % Math.ceil(points.length / 5) === 0) && (
              <text x={p.x} y={height - 10} textAnchor="middle" fontSize="10" fill="#64748b">
                {p.date.slice(5)}
              </text>
            )}
          </g>
        ))}
      </svg>
    </div>
  );
};

export const AiAnalytics: React.FC = () => {
  const { showError } = useToast();

  const [filters, setFilters] = useState<ResearchAnalyticsFilters>({
    startDate: '',
    endDate: '',
    domain: 'all',
    topic: 'all',
    period: 'day',
    includeSample: true
  });

  const [data, setData] = useState<ResearchAnalyticsResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchAiResearchAnalytics(filters);
      setData(res);
    } catch (err) {
      showError(err as Error);
    } finally {
      setLoading(false);
    }
  }, [filters, showError]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  const resetFilters = () => {
    setFilters({
      startDate: '',
      endDate: '',
      domain: 'all',
      topic: 'all',
      period: 'day',
      includeSample: true
    });
  };

  return (
    <div>
      {/* Header */}
      <div
        className="page-header"
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          flexWrap: 'wrap',
          gap: '16px'
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <h1 className="page-title" style={{ marginBottom: 0 }}>
              AI Student Research Analytics
            </h1>
            <span className="badge" style={{ background: '#e0f2fe', color: '#0369a1' }}>
              SEMANTIC NLP
            </span>
          </div>
          <p className="page-subtitle">
            Aggregated, privacy-safe analysis of student research queries, semantic topic clusters, and library collection gaps.
          </p>
        </div>

        <button type="button" className="btn btn-outline" onClick={loadAnalytics} disabled={loading}>
          <RefreshCw size={15} />
          Refresh Analytics
        </button>
      </div>

      {/* Data Provenance Notice */}
      {data && (
        <div
          className="card"
          style={{
            marginBottom: '20px',
            padding: '12px 18px',
            background: '#f8fafc',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '12px',
            fontSize: '0.84rem'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#334155' }}>
            <Info size={16} color="#0369a1" />
            <span>
              Privacy-Safe Aggregation: Zero student PII stored. Showing{' '}
              <strong>{data.dataSummary.totalQueries}</strong> queries (
              <strong>{data.dataSummary.liveQueries}</strong> live captured,{' '}
              <strong>{data.dataSummary.sampleQueries}</strong> labeled sample baseline).
            </span>
          </div>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', cursor: 'pointer', fontWeight: 600 }}>
            <input
              type="checkbox"
              checked={filters.includeSample !== false}
              onChange={(e) => setFilters((f) => ({ ...f, includeSample: e.target.checked }))}
            />
            Include sample baseline queries
          </label>
        </div>
      )}

      {/* Filters */}
      <div
        className="card"
        style={{
          marginBottom: '24px',
          padding: '16px 20px',
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
          gap: '12px',
          alignItems: 'end'
        }}
      >
        <div>
          <label className="form-label" htmlFor="filterStart">Start Date</label>
          <input
            id="filterStart"
            type="date"
            className="form-input"
            value={filters.startDate || ''}
            onChange={(e) => setFilters((f) => ({ ...f, startDate: e.target.value }))}
          />
        </div>

        <div>
          <label className="form-label" htmlFor="filterEnd">End Date</label>
          <input
            id="filterEnd"
            type="date"
            className="form-input"
            value={filters.endDate || ''}
            onChange={(e) => setFilters((f) => ({ ...f, endDate: e.target.value }))}
          />
        </div>

        <div>
          <label className="form-label" htmlFor="filterDomain">Academic Domain</label>
          <select
            id="filterDomain"
            className="form-select"
            value={filters.domain || 'all'}
            onChange={(e) => setFilters((f) => ({ ...f, domain: e.target.value }))}
          >
            <option value="all">All Domains</option>
            {(data?.availableFilters.domains || []).map((d) => (
              <option key={d} value={d}>{d}</option>
            ))}
          </select>
        </div>

        <div>
          <label className="form-label" htmlFor="filterTopic">Research Topic</label>
          <select
            id="filterTopic"
            className="form-select"
            value={filters.topic || 'all'}
            onChange={(e) => setFilters((f) => ({ ...f, topic: e.target.value }))}
          >
            <option value="all">All Topics</option>
            {(data?.availableFilters.topics || []).map((t) => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>
        </div>

        <div>
          <label className="form-label" htmlFor="filterPeriod">Search Period</label>
          <select
            id="filterPeriod"
            className="form-select"
            value={filters.period || 'day'}
            onChange={(e) => setFilters((f) => ({ ...f, period: e.target.value as 'day' | 'week' }))}
          >
            <option value="day">Daily</option>
            <option value="week">Weekly</option>
          </select>
        </div>

        <div>
          <button type="button" className="btn btn-outline" style={{ width: '100%' }} onClick={resetFilters}>
            Reset Filters
          </button>
        </div>
      </div>

      {loading || !data ? (
        <div className="grid-2">
          <CardSkeleton />
          <CardSkeleton />
        </div>
      ) : (
        <>
          {/* 1. KPI Cards */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
              gap: '16px',
              marginBottom: '24px'
            }}
          >
            <div className="card">
              <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-muted)', fontSize: '0.82rem', fontWeight: 600 }}>
                <span>Total Research Queries</span>
                <Search size={16} />
              </div>
              <div style={{ fontSize: '1.8rem', fontWeight: 800, color: 'var(--primary-900)', marginTop: '8px' }}>
                {data.kpis.totalQueries}
              </div>
            </div>

            <div className="card">
              <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-muted)', fontSize: '0.82rem', fontWeight: 600 }}>
                <span>Unique Research Topics</span>
                <Layers size={16} />
              </div>
              <div style={{ fontSize: '1.8rem', fontWeight: 800, color: 'var(--primary-900)', marginTop: '8px' }}>
                {data.kpis.uniqueTopics}
              </div>
            </div>

            <div className="card">
              <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-muted)', fontSize: '0.82rem', fontWeight: 600 }}>
                <span>Trending Topics</span>
                <TrendingUp size={16} color="#059669" />
              </div>
              <div style={{ fontSize: '1.8rem', fontWeight: 800, color: '#059669', marginTop: '8px' }}>
                {data.kpis.trendingTopicsCount}
              </div>
            </div>

            <div className="card">
              <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-muted)', fontSize: '0.82rem', fontWeight: 600 }}>
                <span>Most Explored Domain</span>
                <BookOpen size={16} color="#1d4ed8" />
              </div>
              <div style={{ fontSize: '1.15rem', fontWeight: 800, color: '#1d4ed8', marginTop: '12px' }}>
                {data.kpis.topDomain}
              </div>
            </div>
          </div>

          {/* 2 & 5. Line Chart + Academic Domain Bar Chart */}
          <div className="grid-2 mb-lg">
            <div className="card">
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px' }}>
                <TrendingUp size={18} color="#1d4ed8" />
                <h2 style={{ fontSize: '1.05rem', fontWeight: 700, margin: 0 }}>
                  Research Topic Trends Over Time
                </h2>
              </div>
              <TrendLineChart data={data.trends} />
            </div>

            <div className="card">
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '14px' }}>
                <BarChart3 size={18} color="#0f172a" />
                <h2 style={{ fontSize: '1.05rem', fontWeight: 700, margin: 0 }}>
                  Academic Domain Distribution
                </h2>
              </div>
              {data.domainDistribution.length === 0 ? (
                <div style={{ padding: '24px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.88rem' }}>
                  No domain data for selected filters.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  {data.domainDistribution.map((d) => (
                    <div key={d.domain}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.84rem', marginBottom: '4px' }}>
                        <span style={{ fontWeight: 600, color: 'var(--primary-900)' }}>{d.domain}</span>
                        <span style={{ color: 'var(--text-muted)' }}>{d.count} queries ({d.sharePct}%)</span>
                      </div>
                      <div style={{ width: '100%', height: '10px', background: '#f1f5f9', borderRadius: '9999px', overflow: 'hidden' }}>
                        <div
                          style={{
                            width: `${Math.max(4, d.sharePct)}%`,
                            height: '100%',
                            background: '#1d4ed8',
                            borderRadius: '9999px'
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* 3. Top Research Topics Table */}
          <div className="card mb-lg" style={{ padding: 0, overflow: 'hidden' }}>
            <div style={{ padding: '18px 22px', borderBottom: '1px solid var(--border)' }}>
              <h2 style={{ fontSize: '1.05rem', fontWeight: 700, margin: 0 }}>
                Top Research Topics
              </h2>
            </div>
            <table className="table">
              <thead>
                <tr>
                  <th>Rank</th>
                  <th>Research Topic</th>
                  <th>Academic Domain</th>
                  <th>Query Volume</th>
                  <th>7-Day Change</th>
                </tr>
              </thead>
              <tbody>
                {data.topTopics.length === 0 ? (
                  <tr>
                    <td colSpan={5} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
                      No topics match the selected filters.
                    </td>
                  </tr>
                ) : (
                  data.topTopics.map((t, idx) => (
                    <tr key={t.topic}>
                      <td style={{ fontWeight: 700 }}>#{idx + 1}</td>
                      <td style={{ fontWeight: 600, color: 'var(--primary-900)' }}>{t.topic}</td>
                      <td>{t.domain}</td>
                      <td style={{ fontWeight: 700 }}>{t.count}</td>
                      <td>
                        <span
                          className="badge"
                          style={{
                            background: t.changePct > 0 ? '#d1fae5' : t.changePct < 0 ? '#fee2e2' : '#f1f5f9',
                            color: t.changePct > 0 ? '#065f46' : t.changePct < 0 ? '#991b1b' : '#475569'
                          }}
                        >
                          {t.changePct > 0 ? `+${t.changePct}%` : `${t.changePct}%`} ({t.trend})
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* 4. Semantic Topic Clusters */}
          <div className="card mb-lg">
            <div style={{ marginBottom: '14px' }}>
              <h2 style={{ fontSize: '1.05rem', fontWeight: 700, margin: '0 0 4px' }}>
                Semantic Topic Clusters
              </h2>
              <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)', margin: 0 }}>
                Semantically related student queries grouped via vector embeddings and cosine similarity.
              </p>
            </div>
            <div className="grid-2">
              {data.clusters.map((c) => (
                <div
                  key={c.id}
                  style={{
                    border: '1px solid var(--border)',
                    borderRadius: '10px',
                    padding: '14px 16px',
                    background: '#f8fafc'
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px', marginBottom: '8px' }}>
                    <div>
                      <div style={{ fontWeight: 700, color: 'var(--primary-900)', fontSize: '0.95rem' }}>
                        {c.mainTopic}
                      </div>
                      <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                        {c.domain} · Avg similarity {c.similarityScore}
                      </div>
                    </div>
                    <span className="badge badge-scope">{c.queryCount} queries</span>
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                    {c.relatedQueries.map((rq) => (
                      <span
                        key={rq.text}
                        style={{
                          fontSize: '0.76rem',
                          padding: '3px 8px',
                          background: '#ffffff',
                          border: '1px solid #cbd5e1',
                          borderRadius: '6px',
                          color: '#334155'
                        }}
                      >
                        &ldquo;{rq.text}&rdquo; ({rq.count})
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* 6. Resource Demand & Collection Gaps */}
          <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
            <div style={{ padding: '18px 22px', borderBottom: '1px solid var(--border)' }}>
              <h2 style={{ fontSize: '1.05rem', fontWeight: 700, margin: '0 0 4px' }}>
                Resource Demand &amp; Collection Gap Analysis
              </h2>
              <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)', margin: 0 }}>
                Distinguishes verified library catalog holdings (Actual Gap) from AI-generated acquisition suggestions.
              </p>
            </div>
            <table className="table">
              <thead>
                <tr>
                  <th>High-Demand Topic</th>
                  <th>Demand</th>
                  <th>Available Copies</th>
                  <th>Actual Catalog Status &amp; Gap</th>
                  <th>AI-Generated Recommendation</th>
                </tr>
              </thead>
              <tbody>
                {data.resourceDemand.map((row) => (
                  <tr key={row.topic}>
                    <td>
                      <div style={{ fontWeight: 600, color: 'var(--primary-900)' }}>{row.topic}</div>
                      <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>{row.domain}</div>
                    </td>
                    <td style={{ fontWeight: 700 }}>{row.demandCount}</td>
                    <td>{row.availableResources}</td>
                    <td>
                      <span
                        className="badge"
                        style={{
                          marginBottom: '4px',
                          background:
                            row.gapStatus === 'High Gap'
                              ? '#fee2e2'
                              : row.gapStatus === 'Limited Supply'
                                ? '#fef3c7'
                                : '#d1fae5',
                          color:
                            row.gapStatus === 'High Gap'
                              ? '#991b1b'
                              : row.gapStatus === 'Limited Supply'
                                ? '#92400e'
                                : '#065f46'
                        }}
                      >
                        {row.gapStatus}
                      </span>
                      <div style={{ fontSize: '0.78rem', color: '#334155' }}>{row.actualGapNote}</div>
                    </td>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'flex-start', gap: '6px', fontSize: '0.8rem', color: '#1e3a8a' }}>
                        <Sparkles size={14} style={{ flexShrink: 0, marginTop: '2px' }} />
                        <span>{row.aiRecommendation}</span>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
};
