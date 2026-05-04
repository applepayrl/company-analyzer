// SEC EDGAR API client.
// Two endpoints:
//   - https://www.sec.gov/files/company_tickers.json    (ticker → CIK)
//   - https://data.sec.gov/api/xbrl/companyfacts/CIK{10-digit}.json  (XBRL facts)

// Note: www.sec.gov/files/* does NOT serve CORS headers, so we ship a snapshot of the
// ticker list as a static asset. Refresh it periodically by re-downloading from
// https://www.sec.gov/files/company_tickers.json
const TICKERS_URL = 'data/company_tickers.json';
const FACTS_URL = (cik10) => `https://data.sec.gov/api/xbrl/companyfacts/CIK${cik10}.json`;

const TICKERS_CACHE_KEY = 'sec_tickers_v1';
const TICKERS_CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 1 day

export async function loadTickers() {
  // Try localStorage cache
  try {
    const cached = localStorage.getItem(TICKERS_CACHE_KEY);
    if (cached) {
      const { ts, data } = JSON.parse(cached);
      if (Date.now() - ts < TICKERS_CACHE_TTL_MS && Array.isArray(data)) {
        return data;
      }
    }
  } catch (_) {}

  const res = await fetch(TICKERS_URL);
  if (!res.ok) throw new Error(`Failed to load tickers: ${res.status}`);
  const json = await res.json();
  // Object with numeric keys → array
  const list = Object.values(json).map(o => ({
    cik: String(o.cik_str).padStart(10, '0'),
    ticker: o.ticker,
    name: o.title,
  }));
  try {
    localStorage.setItem(TICKERS_CACHE_KEY, JSON.stringify({ ts: Date.now(), data: list }));
  } catch (_) {}
  return list;
}

export async function loadCompanyFacts(cik10) {
  // Try remote SEC API first (production path); fall back to bundled local snapshot
  // if the remote fetch fails (used in sandboxed preview environments without
  // outbound network).
  try {
    const res = await fetch(FACTS_URL(cik10));
    if (res.ok) return await res.json();
    if (res.status === 404) throw new Error('No XBRL data available for this company on SEC EDGAR.');
    throw new Error(`Failed to load filings: ${res.status}`);
  } catch (err) {
    // Try local fallback (only present for a handful of pre-bundled companies)
    try {
      const local = await fetch(`data/facts/CIK${cik10}.json`);
      if (local.ok) return await local.json();
    } catch (_) {}
    throw err;
  }
}

// Search tickers by query, returning ranked matches (max `limit`).
export function searchTickers(list, query, limit = 10) {
  if (!query) return [];
  const q = query.trim().toLowerCase();
  if (!q) return [];

  const scored = [];
  for (const item of list) {
    const t = item.ticker.toLowerCase();
    const n = item.name.toLowerCase();
    let score = 0;
    if (t === q) score = 100;
    else if (t.startsWith(q)) score = 90;
    else if (n.startsWith(q)) score = 70;
    else if (t.includes(q)) score = 50;
    else if (n.includes(q)) score = 30;
    else continue;
    // Tiebreak: shorter ticker first
    score -= Math.min(item.ticker.length, 10) * 0.1;
    scored.push({ item, score });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map(s => s.item);
}
