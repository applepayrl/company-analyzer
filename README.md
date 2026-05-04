# Company Analyzer

A static, mobile-friendly visualizer for two ROE decompositions of US public companies, computed from the latest three annual 10-K filings on SEC EDGAR.

## What it shows

For each of the last three fiscal years, the app renders two ratio decompositions side-by-side:

1. **Traditional DuPont** &nbsp; ROE = Profit Margin × Asset Turnover × Equity Multiplier
2. **Operating decomposition** (Palepu/Healy) &nbsp; ROE = Operating ROA + Spread × Net Financial Leverage

Each component is a tile. Hover (desktop) or long-press (mobile) any tile to see the full bridge from the cited 10-K line items down to the computed ratio, including the underlying XBRL tags.

Balance-sheet items use the **average** of beginning and ending year. Operators between tiles match the formula (`× × =` for Ratio 1, `+ × =` for Ratio 2).

## Architecture

- **No backend, no build step.** Pure HTML / CSS / ES modules.
- **Data source:** SEC EDGAR — `data/company_tickers.json` (bundled, since `www.sec.gov` doesn't serve CORS headers) and the per-company `companyfacts` XBRL endpoint.

### How the data fetch resolves

For each company lookup, the client tries — in order:

1. **Bundled snapshot** at `data/facts/CIK{cik}.json`. The repo ships slimmed-down companyfacts (only the tags this app uses, ~50–150 KB each) for ~30 of the largest US public companies — they load instantly with no network call.
2. **Direct request** to `https://data.sec.gov/api/xbrl/companyfacts/CIK{cik}.json`. Works when SEC's WAF accepts the browser's request (which is inconsistent in practice).
3. **Public CORS proxies** (corsproxy.io, allorigins.win) as a last resort. These are flaky, rate-limited, and have size caps — treat them as best-effort.

### Bundled tickers (out-of-the-box, no network)

`AAPL · MSFT · GOOG/GOOGL · META · AMZN · NVDA · TSLA · BRK-B · V · MA · UNH · XOM · LLY · HD · COST · NFLX · ORCL · AVGO · AMD · INTC · DIS · BA · GS · CAT · WMT · JNJ · JPM · TW`

To add more, edit the `TICKERS` list in [`scripts/bundle_facts.py`](scripts/bundle_facts.py) and re-run it. Refresh periodically to pick up newly-filed 10-Ks.

### File layout

```
index.html            Page shell + ratio sections
styles.css            Layout, tiles, tooltip, mobile breakpoints
js/
  app.js              Entry point — wires search → fetch → render
  search.js           Autocomplete dropdown (keyboard + click)
  sec.js              SEC EDGAR client + ticker search
  ratios.js           Ratio computation, tag fallback chains
  render.js           Tile grid renderer + bridge store
  tooltip.js          Hover (desktop) + long-press (mobile)
data/
  company_tickers.json   Ticker → CIK index (refresh periodically)
  facts/CIK*.json        Slim companyfacts for ~30 popular tickers
scripts/
  bundle_facts.py     Pre-fetch + slim companyfacts; refresh anytime
```

## Implementation notes

- **Lookups by `end` date.** The `fy` field in companyfacts is the *filing's* fiscal year, not the period's, so balance-sheet and income-statement values must be keyed by their period `end` date. The most recent fiscal years are anchored on annual `NetIncomeLoss` durations whose start–end span is ~365 days.
- **Tag fallback chains.** Each line item has a prioritized list of US-GAAP tags (e.g. `Revenues` → `RevenueFromContractWithCustomerExcludingAssessedTax`). `PreTaxIncome` falls back to `NetIncome + IncomeTaxExpense` if no direct tag exists; `LiabilitiesNoncurrent` falls back to `Liabilities − LiabilitiesCurrent`.
- **Net Debt includes leases.** Operating and finance lease liabilities (current + non-current) are summed into total debt — they are interest-bearing per the Palepu/Healy framework and omitting them broke the algebraic identity for capital-light retailers like Walmart.
- **Net Assets ≡ Net Debt + Equity.** The textbook derivation establishes this identity en route to the formula. Computing Net Assets this way (rather than by reconstructing OWC + Net LT Assets) guarantees that Ratio 1 and Ratio 2 always reconcile to the same ROE.
- **Caveats.** Tiles with a ⚠ are flagged when Net Debt ≤ 0 (cash-rich firms like Microsoft / Apple) or when prior-year balances had to fall back to ending. The Spread × NFL term has limited interpretation in those cases, but the algebraic ROE still equals NI / Avg Equity.

## Refreshing the ticker list

The bundled snapshot of `company_tickers.json` should be refreshed periodically (new IPOs, ticker changes):

```sh
curl -A "your-app-name your-email@example.com" \
  -o data/company_tickers.json \
  https://www.sec.gov/files/company_tickers.json
```

## Local development

```sh
python3 -m http.server 8765
# open http://localhost:8765
```

## Deployment

Drop the repository onto github.io (root, `/docs`, or a `gh-pages` branch). No build required.
