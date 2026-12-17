/* =====================================================================
   ui.js — small reusable bits of interface
   ===================================================================== */

import { esc } from './data.js?v=20261217a';

/** Tell screen readers about a change (e.g. "Question 2 of 4"). */
export function announce(text) {
  const el = document.getElementById('announcer');
  el.textContent = '';
  // A tiny delay makes screen readers notice the new text reliably
  setTimeout(() => { el.textContent = text; }, 50);
}

/** Show a short message at the bottom of the screen, e.g. "Link copied". */
export function toast(text) {
  const t = document.createElement('div');
  t.className = 'toast';
  t.setAttribute('role', 'status');
  t.textContent = text;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 2200);
}

/** True if the user has asked their device for less motion. */
export function prefersReducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Wait a little (shorter or zero when motion is reduced). */
export function pause(ms) {
  return new Promise((r) => setTimeout(r, prefersReducedMotion() ? Math.min(ms, 60) : ms));
}

/**
 * The small "Sample data" label. It's a button: tapping it shows a short
 * explanation underneath. Call wireSamplePills(container) after rendering.
 */
let pillCount = 0;
export function samplePill(note = 'Some figures here are illustrative for this prototype, not real data yet. They will be replaced with official statistics later.') {
  const id = `sample-note-${++pillCount}`;
  return `<button type="button" class="sample-pill" aria-expanded="false" aria-controls="${id}" data-sample-pill>Sample data</button>
          <div class="sample-note" id="${id}" hidden>${esc(note)}</div>`;
}
export function wireSamplePills(root) {
  root.querySelectorAll('[data-sample-pill]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const note = document.getElementById(btn.getAttribute('aria-controls'));
      const open = btn.getAttribute('aria-expanded') === 'true';
      btn.setAttribute('aria-expanded', String(!open));
      note.hidden = open;
    });
  });
}

/** Little arrow icons used on buttons and links. */
export const icons = {
  arrowRight: '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  arrowLeft: '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M19 12H5M11 6l-6 6 6 6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  arrowDown: '<svg viewBox="0 0 24 24" width="44" height="44" aria-hidden="true"><path d="M12 4v16M5 13l7 7 7-7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  external: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  close: '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>',
  search: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M20 20l-4-4" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>',
};

/** An external link that opens in a new tab and says so to screen readers. */
export function extLink(href, label, sub = '') {
  return `<a class="link-row" href="${esc(href)}" target="_blank" rel="noopener">
      <span>${esc(label)}${sub ? `<small>${esc(sub)}</small>` : ''}<span class="visually-hidden"> (opens in a new tab)</span></span>
      ${icons.external}
    </a>`;
}
