// Entry point: wire SEC client → search → ratio computation → render → tooltip.

import { loadTickers, loadCompanyFacts } from './sec.js';
import { initSearch } from './search.js';
import { computeRatios } from './ratios.js';
import { renderRatio1, renderRatio2, clearBridges } from './render.js';
import { initTooltip } from './tooltip.js';

const statusEl = document.getElementById('status');
const headerEl = document.getElementById('company-header');
const nameEl = document.getElementById('company-name');
const metaEl = document.getElementById('company-meta');
const sec1 = document.getElementById('ratio1');
const sec2 = document.getElementById('ratio2');
const note2 = document.getElementById('ratio2-note');

function setStatus(msg, isError = false) {
  if (!msg) {
    statusEl.hidden = true;
    statusEl.textContent = '';
    return;
  }
  statusEl.hidden = false;
  statusEl.textContent = msg;
  statusEl.classList.toggle('error', isError);
}

async function onSelect(company) {
  setStatus(`Loading filings for ${company.ticker}…`);
  hideResults();
  try {
    const facts = await loadCompanyFacts(company.cik);
    const { years, rows1, rows2, errors } = computeRatios(facts);
    if (errors.length) throw new Error(errors.join(' '));
    if (years.length === 0) throw new Error('No annual 10-K filings available.');

    nameEl.textContent = facts.entityName || company.name;
    const yrs = years.map(y => `FY${y}`).join(' · ');
    metaEl.textContent = `${company.ticker} · CIK ${parseInt(company.cik, 10)} · ${yrs}${years.length < 3 ? ' (only ' + years.length + ' years available)' : ''}`;
    headerEl.hidden = false;

    clearBridges();
    renderRatio1(rows1);
    renderRatio2(rows2);
    sec1.hidden = false;
    sec2.hidden = false;

    // Caveat note for ratio 2 if any year shows net debt ≤ 0
    const cashRich = rows2.some(r => r.spread.caveat || r.nfl.caveat);
    note2.textContent = cashRich
      ? '⚠ One or more years show Net Debt ≤ 0 (cash-rich). Spread and NFL have limited economic interpretation in those years; hover/long-press the affected tile for details.'
      : '';

    setStatus(null);
  } catch (err) {
    console.error(err);
    setStatus(err.message || 'Failed to load company data.', true);
  }
}

function hideResults() {
  headerEl.hidden = true;
  sec1.hidden = true;
  sec2.hidden = true;
  note2.textContent = '';
}

async function bootstrap() {
  setStatus('Loading SEC company list…');
  try {
    const tickers = await loadTickers();
    initSearch({ tickers, onSelect });
    initTooltip();
    setStatus(null);
    document.getElementById('search').focus();
  } catch (err) {
    console.error(err);
    setStatus('Failed to load SEC company list. Check your internet connection.', true);
  }
}

bootstrap();
