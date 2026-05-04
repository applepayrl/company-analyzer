// Ratio calculations from SEC companyfacts JSON.
//
// Ratio 1 — Traditional DuPont:
//   ROE = Profit Margin × Asset Turnover × Equity Multiplier
//       = (NI/Rev) × (Rev/AvgAssets) × (AvgAssets/AvgEquity)
//
// Ratio 2 — Operating decomposition (Palepu/Healy):
//   ROE = Operating ROA + Spread × Net Financial Leverage
//   Operating ROA = NOPAT / Avg Net Assets
//   NOPAT = Net Income + Net Interest Expense After Tax
//   Net Int Exp After Tax = (|Int Exp| − |Int Inc|) × (1 − Tax Rate)
//   Net Assets = OWC + Net LT Assets
//   OWC = (Current Assets − Cash & Mkt Sec) − (Current Liab − ST Debt & current portion of LT debt)
//   Net LT Assets = (Assets − Current Assets) − (Total LT Liab − LT Debt)
//   Net Debt = (ST Debt + Current LT Debt + LT Debt) − Cash & Mkt Sec
//   Spread = Operating ROA − Net Int Exp After Tax / Avg Net Debt
//   NFL = Avg Net Debt / Avg Equity
//
// All balance-sheet items use the average of beginning and ending year.

// ---------- Tag fallback chains ----------
const TAGS = {
  // Income statement (duration)
  Revenue: [
    'Revenues',
    'RevenueFromContractWithCustomerExcludingAssessedTax',
    'SalesRevenueNet',
    'RevenueFromContractWithCustomerIncludingAssessedTax',
    'SalesRevenueGoodsNet',
  ],
  NetIncome: [
    'NetIncomeLoss',
    'ProfitLoss',
  ],
  PreTaxIncome: [
    'IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest',
    'IncomeLossFromContinuingOperationsBeforeIncomeTaxesMinorityInterestAndIncomeLossFromEquityMethodInvestments',
    'IncomeLossFromContinuingOperationsBeforeIncomeTaxesNoncontrollingInterest',
  ],
  IncomeTaxExpense: [
    'IncomeTaxExpenseBenefit',
    'IncomeTaxExpenseBenefitContinuingOperations',
  ],
  InterestExpense: [
    'InterestExpense',
    'InterestExpenseDebt',
  ],
  InterestIncome: [
    'InvestmentIncomeInterest',
    'InterestIncomeOperating',
    'InterestAndDividendIncomeOperating',
  ],

  // Balance sheet (instant)
  Assets: ['Assets'],
  AssetsCurrent: ['AssetsCurrent'],
  Liabilities: ['Liabilities'],
  LiabilitiesCurrent: ['LiabilitiesCurrent'],
  LiabilitiesNoncurrent: ['LiabilitiesNoncurrent'],
  Cash: [
    'CashAndCashEquivalentsAtCarryingValue',
    'CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents',
    'Cash',
  ],
  ShortTermInvestments: [
    'ShortTermInvestments',
    'MarketableSecuritiesCurrent',
    'AvailableForSaleSecuritiesCurrent',
  ],
  ShortTermDebt: [
    'ShortTermBorrowings',
    'CommercialPaper',
    'DebtCurrent',
  ],
  LongTermDebtCurrent: [
    'LongTermDebtCurrent',
    'LongTermDebtAndCapitalLeaseObligationsCurrent',
  ],
  LongTermDebt: [
    'LongTermDebtNoncurrent',
    'LongTermDebtAndCapitalLeaseObligations',
    'LongTermDebt',
  ],
  OperatingLeaseCurrent: ['OperatingLeaseLiabilityCurrent'],
  OperatingLeaseNoncurrent: ['OperatingLeaseLiabilityNoncurrent'],
  FinanceLeaseCurrent: ['FinanceLeaseLiabilityCurrent'],
  FinanceLeaseNoncurrent: ['FinanceLeaseLiabilityNoncurrent'],
  StockholdersEquity: [
    'StockholdersEquity',
    'StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest',
  ],
};

// Both duration and instant facts are keyed by the period `end` date — that's
// the only field that identifies *which* period the value belongs to. The `fy`
// field is the FILING's fiscal year, not the period's, so we can't use it.
function getDurationValue(facts, tagChain, endDate) {
  const usGaap = facts?.facts?.['us-gaap'];
  if (!usGaap || !endDate) return null;
  for (const tag of tagChain) {
    const usd = usGaap[tag]?.units?.USD;
    if (!usd) continue;
    const matches = usd.filter(f =>
      f.form === '10-K' && f.fp === 'FY' && f.end === endDate && f.start
    ).filter(f => {
      const days = (new Date(f.end) - new Date(f.start)) / 86400000;
      return days >= 350 && days <= 380;
    });
    if (matches.length === 0) continue;
    matches.sort((a, b) => (b.filed || '').localeCompare(a.filed || ''));
    const m = matches[0];
    return { value: m.val, tag, end: m.end, start: m.start, accn: m.accn };
  }
  return null;
}

function getInstantValue(facts, tagChain, endDate) {
  const usGaap = facts?.facts?.['us-gaap'];
  if (!usGaap || !endDate) return null;
  for (const tag of tagChain) {
    const usd = usGaap[tag]?.units?.USD;
    if (!usd) continue;
    const matches = usd.filter(f =>
      f.form === '10-K' && f.fp === 'FY' && f.end === endDate && !f.start
    );
    if (matches.length === 0) continue;
    matches.sort((a, b) => (b.filed || '').localeCompare(a.filed || ''));
    const m = matches[0];
    return { value: m.val, tag, end: m.end, accn: m.accn };
  }
  return null;
}

// Returns the n most recent fiscal years (each as {fy, end}), where `end` is
// the fiscal-year-end date and `fy` is the calendar year of that end date
// (used for display labels). Anchored on annual NetIncomeLoss entries.
export function findFiscalYears(facts, n = 3) {
  const usGaap = facts?.facts?.['us-gaap'];
  if (!usGaap) return [];
  const candidates = usGaap['NetIncomeLoss']?.units?.USD || usGaap['ProfitLoss']?.units?.USD || [];
  const annual = candidates.filter(f =>
    f.form === '10-K' && f.fp === 'FY' && f.start && f.end
  ).filter(f => {
    const days = (new Date(f.end) - new Date(f.start)) / 86400000;
    return days >= 350 && days <= 380;
  });
  // Unique end dates (one annual income statement per fiscal year)
  const byEnd = new Map();
  for (const f of annual) {
    const ex = byEnd.get(f.end);
    if (!ex || (f.filed || '') > (ex.filed || '')) byEnd.set(f.end, f);
  }
  return Array.from(byEnd.values())
    .sort((a, b) => b.end.localeCompare(a.end))
    .slice(0, n)
    .reverse()
    .map(f => ({ fy: parseInt(f.end.slice(0, 4), 10), end: f.end }));
}

// Income-statement tags (duration facts).
const DURATION_TAGS = new Set([
  'Revenue', 'NetIncome', 'PreTaxIncome', 'IncomeTaxExpense',
  'InterestExpense', 'InterestIncome',
]);

// Build a "raw" record for a fiscal year, with each line item resolved (or null).
// `year` = { fy, end } where end is the balance-sheet date (= income-statement end date).
function buildRaw(facts, year) {
  const r = { _year: year };
  for (const k of Object.keys(TAGS)) {
    r[k] = DURATION_TAGS.has(k)
      ? getDurationValue(facts, TAGS[k], year.end)
      : getInstantValue(facts, TAGS[k], year.end);
  }
  // Algebraic fallback for PreTaxIncome:  NI + Tax Expense
  if (!r.PreTaxIncome && r.NetIncome && r.IncomeTaxExpense) {
    r.PreTaxIncome = {
      value: r.NetIncome.value + r.IncomeTaxExpense.value,
      tag: '(derived: NetIncome + IncomeTaxExpense)',
      derived: true,
      end: r.NetIncome.end,
      fy: year.fy,
    };
  }
  // Algebraic fallback for LiabilitiesNoncurrent:  Liabilities - LiabilitiesCurrent
  if (!r.LiabilitiesNoncurrent && r.Liabilities && r.LiabilitiesCurrent) {
    r.LiabilitiesNoncurrent = {
      value: r.Liabilities.value - r.LiabilitiesCurrent.value,
      tag: '(derived: Liabilities − LiabilitiesCurrent)',
      derived: true,
      end: r.Liabilities.end,
    };
  }
  return r;
}

// ---------- Helpers ----------
const v = (x) => (x && typeof x.value === 'number' ? x.value : 0);
const has = (x) => x && typeof x.value === 'number';
const avg = (a, b) => (a + b) / 2;

const fmtPct = (x) => (Number.isFinite(x) ? (x * 100).toFixed(1) + '%' : 'n/a');
const fmtMult = (x) => (Number.isFinite(x) ? x.toFixed(2) + 'x' : 'n/a');
const fmtUSD = (x) => {
  if (!Number.isFinite(x)) return 'n/a';
  const abs = Math.abs(x);
  const sign = x < 0 ? '-' : '';
  if (abs >= 1e9) return `${sign}$${(abs / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${sign}$${(abs / 1e6).toFixed(1)}M`;
  if (abs >= 1e3) return `${sign}$${(abs / 1e3).toFixed(1)}K`;
  return `${sign}$${abs.toFixed(0)}`;
};

// ---------- Public: compute all ratios ----------
export function computeRatios(facts) {
  // Get up to 4 most recent fiscal years (3 to display + 1 prior for averaging).
  const all = findFiscalYears(facts, 4);
  if (all.length === 0) {
    return { years: [], rows1: [], rows2: [], errors: ['No annual 10-K filings found.'] };
  }
  // Display years: drop the oldest if we have 4
  const display = all.length === 4 ? all.slice(1) : all;
  const raw = new Map();
  for (const y of all) raw.set(y.fy, buildRaw(facts, y));

  const rows1 = display.map(y => buildRow1(raw, y.fy));
  const rows2 = display.map(y => buildRow2(raw, y.fy));

  return { years: display.map(y => y.fy), rows1, rows2, errors: [] };
}

// ---------- Ratio 1: Traditional DuPont ----------
function buildRow1(raw, fy) {
  const cur = raw.get(fy);
  const prev = raw.get(fy - 1) || {};

  const ni = cur.NetIncome;
  const rev = cur.Revenue;
  const assetsEnd = cur.Assets;
  const assetsBeg = prev.Assets;
  const eqEnd = cur.StockholdersEquity;
  const eqBeg = prev.StockholdersEquity;

  // Avg or fallback to ending
  const avgAssets = (has(assetsEnd) && has(assetsBeg))
    ? avg(assetsEnd.value, assetsBeg.value)
    : (has(assetsEnd) ? assetsEnd.value : NaN);
  const avgEquity = (has(eqEnd) && has(eqBeg))
    ? avg(eqEnd.value, eqBeg.value)
    : (has(eqEnd) ? eqEnd.value : NaN);

  const fellbackAssets = !has(assetsBeg);
  const fellbackEquity = !has(eqBeg);

  const pm = has(ni) && has(rev) ? ni.value / rev.value : NaN;
  const at = (has(rev) && Number.isFinite(avgAssets) && avgAssets !== 0) ? rev.value / avgAssets : NaN;
  const em = (Number.isFinite(avgAssets) && Number.isFinite(avgEquity) && avgEquity !== 0)
    ? avgAssets / avgEquity : NaN;
  const roe = pm * at * em;

  const note = (fellbackAssets || fellbackEquity)
    ? 'Prior-year balance unavailable — using ending balance.' : null;

  return {
    fy,
    pm: tile1PM(ni, rev, pm),
    at: tile1AT(rev, assetsEnd, assetsBeg, avgAssets, fellbackAssets, at),
    em: tile1EM(assetsEnd, assetsBeg, eqEnd, eqBeg, avgAssets, avgEquity, fellbackAssets, fellbackEquity, em),
    roe: tile1ROE(pm, at, em, roe, ni, eqEnd, eqBeg, avgEquity, fellbackEquity, note),
  };
}

function tile1PM(ni, rev, pm) {
  return {
    display: fmtPct(pm).replace('%', ''),
    unit: '%',
    caveat: !Number.isFinite(pm),
    bridge: {
      title: 'Profit Margin',
      formula: 'Net Income ÷ Revenue',
      rows: [
        srcRow('Net Income', ni),
        srcRow('Revenue', rev),
        resultRow('Profit Margin', fmtPct(pm)),
      ],
    },
  };
}

function tile1AT(rev, assetsEnd, assetsBeg, avgAssets, fellback, at) {
  const rows = [
    srcRow('Revenue', rev),
    srcRow('Total Assets (current year-end)', assetsEnd),
  ];
  if (!fellback) rows.push(srcRow('Total Assets (prior year-end)', assetsBeg));
  rows.push(computedRow('Avg Total Assets', fmtUSD(avgAssets)));
  rows.push(resultRow('Asset Turnover', fmtMult(at)));
  return {
    display: Number.isFinite(at) ? at.toFixed(2) : 'n/a',
    unit: 'x',
    caveat: !Number.isFinite(at),
    bridge: {
      title: 'Asset Turnover',
      formula: 'Revenue ÷ Avg Total Assets',
      rows,
      note: fellback ? 'Prior-year assets unavailable; using ending balance.' : null,
    },
  };
}

function tile1EM(assetsEnd, assetsBeg, eqEnd, eqBeg, avgAssets, avgEquity, fbA, fbE, em) {
  const rows = [
    srcRow('Total Assets (current)', assetsEnd),
  ];
  if (!fbA) rows.push(srcRow('Total Assets (prior)', assetsBeg));
  rows.push(computedRow('Avg Total Assets', fmtUSD(avgAssets)));
  rows.push(srcRow('Stockholders’ Equity (current)', eqEnd));
  if (!fbE) rows.push(srcRow('Stockholders’ Equity (prior)', eqBeg));
  rows.push(computedRow('Avg Equity', fmtUSD(avgEquity)));
  rows.push(resultRow('Equity Multiplier', fmtMult(em)));
  const fb = fbA || fbE;
  return {
    display: Number.isFinite(em) ? em.toFixed(2) : 'n/a',
    unit: 'x',
    caveat: !Number.isFinite(em) || em < 0,
    bridge: {
      title: 'Equity Multiplier',
      formula: 'Avg Total Assets ÷ Avg Equity',
      rows,
      note: fb ? 'Prior-year balance unavailable; using ending balance.' : null,
    },
  };
}

function tile1ROE(pm, at, em, roe, ni, eqEnd, eqBeg, avgEquity, fbE, note) {
  return {
    display: fmtPct(roe).replace('%', ''),
    unit: '%',
    isResult: true,
    caveat: !Number.isFinite(roe),
    bridge: {
      title: 'Return on Equity',
      formula: 'PM × AT × EM = Net Income ÷ Avg Equity',
      rows: [
        computedRow('Profit Margin', fmtPct(pm)),
        computedRow('Asset Turnover', fmtMult(at)),
        computedRow('Equity Multiplier', fmtMult(em)),
        srcRow('Net Income', ni),
        computedRow('Avg Equity', fmtUSD(avgEquity)),
        resultRow('ROE', fmtPct(roe)),
      ],
      note,
    },
  };
}

// ---------- Ratio 2: Operating Decomposition ----------
function buildRow2(raw, fy) {
  const cur = raw.get(fy);
  const prev = raw.get(fy - 1) || {};

  // Tax rate
  const taxExp = v(cur.IncomeTaxExpense);
  const preTax = v(cur.PreTaxIncome);
  const taxRate = preTax !== 0 ? taxExp / preTax : 0;
  // Clamp to a sensible range to avoid negative or >100% rates blowing up downstream
  const effTaxRate = Math.max(0, Math.min(0.5, taxRate));

  // Net interest expense after tax (treat int exp/inc as absolute values per textbook footnote)
  const intExp = Math.abs(v(cur.InterestExpense));
  const intInc = Math.abs(v(cur.InterestIncome));
  const niata = (intExp - intInc) * (1 - effTaxRate);

  // NOPAT
  const ni = v(cur.NetIncome);
  const nopat = ni + niata;

  // Net Assets and Net Debt at each year end
  const naEnd = computeNetAssets(cur);
  const naBeg = computeNetAssets(prev);
  const ndEnd = computeNetDebt(cur);
  const ndBeg = computeNetDebt(prev);
  const eqEnd = v(cur.StockholdersEquity);
  const eqBeg = v(prev.StockholdersEquity);

  const avail = (x) => Number.isFinite(x);
  const avgNA = (avail(naEnd.value) && avail(naBeg.value)) ? avg(naEnd.value, naBeg.value) : naEnd.value;
  const avgND = (avail(ndEnd.value) && avail(ndBeg.value)) ? avg(ndEnd.value, ndBeg.value) : ndEnd.value;
  const avgEq = (avail(eqEnd) && avail(eqBeg) && eqBeg !== 0) ? avg(eqEnd, eqBeg) : eqEnd;

  const fbBal = !avail(naBeg.value) || !avail(ndBeg.value) || !avail(eqBeg);

  // Ratios
  const opROA = (avail(avgNA) && avgNA !== 0) ? nopat / avgNA : NaN;
  const effIntRate = (avail(avgND) && avgND !== 0) ? niata / avgND : NaN;
  const spread = Number.isFinite(opROA) && Number.isFinite(effIntRate) ? opROA - effIntRate : NaN;
  const nfl = (avail(avgEq) && avgEq !== 0) ? avgND / avgEq : NaN;
  const roe = Number.isFinite(opROA) && Number.isFinite(spread) && Number.isFinite(nfl)
    ? opROA + spread * nfl : NaN;

  const netDebtNegative = avgND <= 0;

  return {
    fy,
    opROA: tile2OpROA(cur, prev, naEnd, naBeg, avgNA, niata, nopat, ni, intExp, intInc, effTaxRate, taxExp, preTax, opROA, fbBal),
    spread: tile2Spread(opROA, effIntRate, niata, avgND, ndEnd, ndBeg, spread, netDebtNegative, fbBal),
    nfl: tile2NFL(avgND, avgEq, ndEnd, ndBeg, eqEnd, eqBeg, nfl, netDebtNegative, fbBal),
    roe: tile2ROE(opROA, spread, nfl, roe, netDebtNegative, fbBal),
  };
}

// Net Assets is computed via the algebraic identity from the textbook's derivation:
// Net Assets ≡ Net Capital = Net Debt + Stockholders' Equity. This is equivalent
// to OWC + Net LT Assets when all interest-bearing liabilities (including leases)
// are captured, and avoids tag-completeness pitfalls.
function computeNetAssets(year) {
  const nd = computeNetDebt(year);
  const eq = v(year.StockholdersEquity);
  if (!has(year.StockholdersEquity) || !Number.isFinite(nd.value)) {
    return { value: NaN, netDebt: nd.value, equity: eq };
  }
  return { value: nd.value + eq, netDebt: nd.value, equity: eq };
}

function computeNetDebt(year) {
  if (!year || !has(year.Cash)) return { value: NaN };
  const stDebt = v(year.ShortTermDebt);
  const ltdCur = v(year.LongTermDebtCurrent);
  const ltDebt = v(year.LongTermDebt);
  const opLeaseCur = v(year.OperatingLeaseCurrent);
  const opLeaseNon = v(year.OperatingLeaseNoncurrent);
  const finLeaseCur = v(year.FinanceLeaseCurrent);
  const finLeaseNon = v(year.FinanceLeaseNoncurrent);
  const cash = v(year.Cash);
  const sti = v(year.ShortTermInvestments);

  const totalDebt = stDebt + ltdCur + ltDebt
    + opLeaseCur + opLeaseNon + finLeaseCur + finLeaseNon;
  const cashMS = cash + sti;
  return {
    value: totalDebt - cashMS,
    totalDebt, cashMS,
    components: { stDebt, ltdCur, ltDebt, opLeaseCur, opLeaseNon, finLeaseCur, finLeaseNon, cash, sti },
  };
}

function tile2OpROA(cur, prev, naEnd, naBeg, avgNA, niata, nopat, ni, intExp, intInc, taxRate, taxExp, preTax, opROA, fb) {
  const rows = [
    srcRow('Net Income', cur.NetIncome),
    srcRow('Income Tax Expense', cur.IncomeTaxExpense),
    cur.PreTaxIncome ? srcRow('Pre-tax Income', cur.PreTaxIncome) : computedRow('Pre-tax Income (derived: NI + Tax)', fmtUSD(preTax)),
    computedRow('Effective Tax Rate', fmtPct(taxRate)),
    srcRow('Interest Expense', cur.InterestExpense),
    cur.InterestIncome ? srcRow('Interest Income', cur.InterestIncome) : computedRow('Interest Income', '$0 (not reported)'),
    computedRow('Net Int. Exp. After Tax', fmtUSD(niata)),
    computedRow('NOPAT (= NI + Net Int. Exp. After Tax)', fmtUSD(nopat)),
    computedRow('Net Debt (current end)', fmtUSD(naEnd.netDebt)),
    computedRow('Equity (current end)', fmtUSD(naEnd.equity)),
    computedRow('Net Assets (= Net Debt + Equity, current)', fmtUSD(naEnd.value)),
    computedRow('Net Assets (prior end)', fmtUSD(naBeg.value)),
    computedRow('Avg Net Assets', fmtUSD(avgNA)),
    resultRow('Operating ROA', fmtPct(opROA)),
  ];
  return {
    display: fmtPct(opROA).replace('%', ''),
    unit: '%',
    caveat: !Number.isFinite(opROA),
    bridge: {
      title: 'Operating ROA',
      formula: 'NOPAT ÷ Avg Net Assets',
      rows,
      note: fb ? 'Prior-year balances partly unavailable; falling back to ending balance.' : null,
    },
  };
}

function tile2Spread(opROA, effIntRate, niata, avgND, ndEnd, ndBeg, spread, netDebtNeg, fb) {
  const rows = [
    computedRow('Operating ROA', fmtPct(opROA)),
    computedRow('Net Int. Exp. After Tax', fmtUSD(niata)),
    computedRow('Net Debt (current end)', fmtUSD(ndEnd.value)),
    computedRow('Net Debt (prior end)', fmtUSD(ndBeg.value)),
    computedRow('Avg Net Debt', fmtUSD(avgND)),
    computedRow('Eff. Interest Rate (after tax)', fmtPct(effIntRate)),
    resultRow('Spread', fmtPct(spread)),
  ];
  return {
    display: fmtPct(spread).replace('%', ''),
    unit: '%',
    caveat: netDebtNeg || !Number.isFinite(spread),
    bridge: {
      title: 'Spread',
      formula: 'Operating ROA − (Net Int. Exp. After Tax ÷ Avg Net Debt)',
      rows,
      note: netDebtNeg
        ? 'Net Debt is ≤ 0 (cash-rich); the effective interest rate divides by a negative or zero balance, so Spread is not economically meaningful.'
        : (fb ? 'Prior-year balances partly unavailable.' : null),
    },
  };
}

function tile2NFL(avgND, avgEq, ndEnd, ndBeg, eqEnd, eqBeg, nfl, netDebtNeg, fb) {
  return {
    display: Number.isFinite(nfl) ? nfl.toFixed(2) : 'n/a',
    unit: 'x',
    caveat: netDebtNeg || !Number.isFinite(nfl) || nfl < 0,
    bridge: {
      title: 'Net Financial Leverage',
      formula: 'Avg Net Debt ÷ Avg Equity',
      rows: [
        computedRow('Net Debt (current end)', fmtUSD(ndEnd.value)),
        computedRow('Net Debt (prior end)', fmtUSD(ndBeg.value)),
        computedRow('Avg Net Debt', fmtUSD(avgND)),
        computedRow('Equity (current end)', fmtUSD(eqEnd)),
        computedRow('Equity (prior end)', fmtUSD(eqBeg)),
        computedRow('Avg Equity', fmtUSD(avgEq)),
        resultRow('Net Financial Leverage', fmtMult(nfl)),
      ],
      note: netDebtNeg ? 'Net Debt is ≤ 0 (more cash than interest-bearing debt).' : (fb ? 'Prior-year balance unavailable.' : null),
    },
  };
}

function tile2ROE(opROA, spread, nfl, roe, netDebtNeg, fb) {
  return {
    display: fmtPct(roe).replace('%', ''),
    unit: '%',
    isResult: true,
    caveat: !Number.isFinite(roe),
    bridge: {
      title: 'Return on Equity',
      formula: 'Operating ROA + Spread × NFL',
      rows: [
        computedRow('Operating ROA', fmtPct(opROA)),
        computedRow('Spread', fmtPct(spread)),
        computedRow('Net Financial Leverage', fmtMult(nfl)),
        resultRow('ROE', fmtPct(roe)),
      ],
      note: netDebtNeg ? 'Cash-rich company: Spread × NFL has limited interpretation.' : null,
    },
  };
}

// ---------- Bridge row helpers ----------
function srcRow(label, fact) {
  if (!has(fact)) {
    return { type: 'source', label, value: 'not reported', tag: '—' };
  }
  return {
    type: 'source',
    label,
    value: fmtUSD(fact.value),
    tag: fact.tag,
  };
}
function computedRow(label, value) {
  return { type: 'computed', label, value };
}
function resultRow(label, value) {
  return { type: 'result', label, value };
}

export const ratio2HasNote = (rows2) => rows2.some(r => r.spread.caveat || r.nfl.caveat);
