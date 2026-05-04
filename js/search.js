// Autocomplete dropdown: keyboard nav + click select.

import { searchTickers } from './sec.js';

export function initSearch({ tickers, onSelect }) {
  const input = document.getElementById('search');
  const list = document.getElementById('suggestions');
  let activeIndex = -1;
  let current = [];

  function render(matches) {
    current = matches;
    activeIndex = -1;
    if (!matches.length) {
      list.hidden = true;
      list.innerHTML = '';
      return;
    }
    list.innerHTML = matches.map((m, i) =>
      `<li class="suggestion" role="option" data-index="${i}">
         <span class="ticker">${escapeHTML(m.ticker)}</span>
         <span class="name">${escapeHTML(m.name)}</span>
       </li>`
    ).join('');
    list.hidden = false;
  }

  function select(item) {
    input.value = `${item.ticker} — ${item.name}`;
    list.hidden = true;
    onSelect(item);
  }

  function setActive(i) {
    const items = list.querySelectorAll('.suggestion');
    items.forEach((el, idx) => el.classList.toggle('active', idx === i));
    activeIndex = i;
  }

  input.addEventListener('input', () => {
    const q = input.value;
    const matches = searchTickers(tickers, q, 10);
    render(matches);
  });

  input.addEventListener('focus', () => {
    if (current.length) list.hidden = false;
  });

  input.addEventListener('keydown', (e) => {
    if (list.hidden) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive(Math.min(activeIndex + 1, current.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive(Math.max(activeIndex - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const i = activeIndex >= 0 ? activeIndex : 0;
      if (current[i]) select(current[i]);
    } else if (e.key === 'Escape') {
      list.hidden = true;
    }
  });

  list.addEventListener('mousedown', (e) => {
    // mousedown so it fires before input blur
    const li = e.target.closest('.suggestion');
    if (!li) return;
    const idx = parseInt(li.dataset.index, 10);
    if (current[idx]) select(current[idx]);
  });

  document.addEventListener('click', (e) => {
    if (!list.contains(e.target) && e.target !== input) list.hidden = true;
  });
}

function escapeHTML(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}
