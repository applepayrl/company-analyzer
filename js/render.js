// Render ratio grids (header row + 1 row per fiscal year).

const HEADERS_1 = ['', 'Profit Margin', '', 'Asset Turnover', '', 'Equity Multiplier', '', 'ROE'];
const HEADERS_2 = ['', 'Operating ROA', '', 'Spread', '', 'Net Fin. Leverage', '', 'ROE'];

const OPS_1 = ['×', '×', '='];
const OPS_2 = ['+', '×', '='];

// In-memory map: bridgeId → bridge object
const bridgeStore = new Map();
let bridgeCounter = 0;
export function getBridge(id) { return bridgeStore.get(id); }
export function clearBridges() {
  bridgeStore.clear();
  bridgeCounter = 0;
}

export function renderRatio1(rows) {
  return renderGrid('grid-1', HEADERS_1, OPS_1, rows, ['pm', 'at', 'em', 'roe'], ['', 'tile-2', 'tile-3']);
}
export function renderRatio2(rows) {
  return renderGrid('grid-2', HEADERS_2, OPS_2, rows, ['opROA', 'spread', 'nfl', 'roe'], ['', 'tile-2', 'tile-3']);
}

function renderGrid(elId, headers, ops, rows, keys, tileClasses) {
  const el = document.getElementById(elId);
  el.innerHTML = '';

  // Header row
  for (const h of headers) {
    const d = document.createElement('div');
    d.className = 'col-header' + (h === '' ? ' empty' : '');
    d.textContent = h;
    el.appendChild(d);
  }

  // Data rows
  for (const row of rows) {
    // Year label
    const yl = document.createElement('div');
    yl.className = 'year-label';
    yl.textContent = `FY${String(row.fy).slice(-2)}`;
    el.appendChild(yl);

    // 4 tiles with operators between them
    for (let i = 0; i < keys.length; i++) {
      const tileData = row[keys[i]];
      el.appendChild(makeTile(tileData, tileClasses[i] || ''));
      if (i < keys.length - 1) {
        const op = document.createElement('div');
        const isEq = ops[i] === '=';
        op.className = 'op' + (isEq ? ' equals' : '');
        op.textContent = ops[i];
        el.appendChild(op);
      }
    }
  }
}

function makeTile(tile, extraClass) {
  const d = document.createElement('div');
  d.className = 'tile';
  if (extraClass) d.classList.add(extraClass);
  if (tile.isResult) d.classList.add('result');
  if (tile.caveat) d.classList.add('caveat');
  if (tile.display === 'n/a') d.classList.add('na');

  const v = document.createElement('div');
  v.className = 'tile-value';
  if (tile.display === 'n/a') {
    v.textContent = 'n/a';
  } else {
    v.textContent = tile.display;
    if (tile.unit) {
      const u = document.createElement('span');
      u.className = 'tile-unit';
      u.textContent = tile.unit;
      v.appendChild(u);
    }
  }
  d.appendChild(v);

  const lbl = document.createElement('div');
  lbl.className = 'tile-label';
  lbl.textContent = tile.bridge.title;
  d.appendChild(lbl);

  // Stash bridge for tooltip
  const id = String(++bridgeCounter);
  bridgeStore.set(id, tile.bridge);
  d.dataset.bridge = id;

  return d;
}
