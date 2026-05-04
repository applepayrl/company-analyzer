// Hover (desktop) + long-press (mobile) tooltip behavior.

import { getBridge } from './render.js';

let tooltipEl;
let pressTimer = null;
let activeTile = null;
const LONG_PRESS_MS = 200;

export function initTooltip() {
  tooltipEl = document.getElementById('tooltip');

  // Desktop: hover via mouseover/mouseout (delegation)
  document.addEventListener('mouseover', (e) => {
    const t = e.target.closest('.tile[data-bridge]');
    if (!t) return;
    showFor(t, e.clientX, e.clientY);
  });
  document.addEventListener('mousemove', (e) => {
    if (activeTile) positionTooltip(e.clientX, e.clientY);
  });
  document.addEventListener('mouseout', (e) => {
    const t = e.target.closest('.tile[data-bridge]');
    if (!t) return;
    if (e.relatedTarget && t.contains(e.relatedTarget)) return;
    hide();
  });

  // Mobile: touchstart → delay → show; touchend/cancel/move → hide
  document.addEventListener('touchstart', (e) => {
    const t = e.target.closest('.tile[data-bridge]');
    if (!t) return;
    const touch = e.touches[0];
    pressTimer = setTimeout(() => {
      showFor(t, touch.clientX, touch.clientY);
    }, LONG_PRESS_MS);
  }, { passive: true });

  document.addEventListener('touchend', () => {
    clearPress();
    hide();
  });
  document.addEventListener('touchcancel', () => {
    clearPress();
    hide();
  });
  document.addEventListener('touchmove', () => {
    // If user starts scrolling, cancel the long-press
    clearPress();
    hide();
  }, { passive: true });

  // Hide on scroll/resize
  window.addEventListener('scroll', hide, true);
  window.addEventListener('resize', hide);
}

function clearPress() {
  if (pressTimer) {
    clearTimeout(pressTimer);
    pressTimer = null;
  }
}

function showFor(tile, x, y) {
  const id = tile.dataset.bridge;
  const bridge = getBridge(id);
  if (!bridge) return;
  activeTile = tile;
  tooltipEl.innerHTML = renderBridge(bridge);
  tooltipEl.hidden = false;
  positionTooltip(x, y);
}

function hide() {
  tooltipEl.hidden = true;
  activeTile = null;
}

function positionTooltip(x, y) {
  const pad = 12;
  const rect = tooltipEl.getBoundingClientRect();
  const vw = window.innerWidth;
  const vh = window.innerHeight;

  let left = x + 16;
  let top = y + 16;
  if (left + rect.width + pad > vw) left = Math.max(pad, x - rect.width - 16);
  if (top + rect.height + pad > vh) top = Math.max(pad, y - rect.height - 16);
  if (left < pad) left = pad;
  if (top < pad) top = pad;

  tooltipEl.style.left = `${left}px`;
  tooltipEl.style.top = `${top}px`;
}

function renderBridge(b) {
  const rows = b.rows.map(r => {
    let extra = '';
    if (r.tag && r.type === 'source' && r.tag !== '—' && !r.tag.startsWith('(')) {
      extra = `<div class="tip-row source"><span class="lbl">↳ tag</span><span class="val">${escapeHTML(r.tag)}</span></div>`;
    } else if (r.tag && r.tag.startsWith('(')) {
      extra = `<div class="tip-row source"><span class="lbl">↳</span><span class="val">${escapeHTML(r.tag)}</span></div>`;
    }
    return `<div class="tip-row ${r.type}"><span class="lbl">${escapeHTML(r.label)}</span><span class="val">${escapeHTML(r.value)}</span></div>${extra}`;
  }).join('');
  const note = b.note ? `<div class="tip-note">${escapeHTML(b.note)}</div>` : '';
  return `
    <h4>${escapeHTML(b.title)}</h4>
    <div class="tip-formula">${escapeHTML(b.formula)}</div>
    ${rows}
    ${note}
  `;
}

function escapeHTML(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}
