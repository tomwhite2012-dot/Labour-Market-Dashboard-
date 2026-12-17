/* =====================================================================
   Screen 4 — Options near you
   ---------------------------------------------------------------------
   3–4 matched paths on big swipeable cards (the next card peeks in from
   the side), plus a "Surprise me" card that flips over when tapped.
   Swiping uses the browser's own scroll-snap, which is smooth even on
   cheap phones and works with a keyboard and screen readers.
   ===================================================================== */

import { state, quickQuestionsDone } from '../state.js?v=20261217a';
import { data, getPath, esc, distanceText, moneyShort } from '../data.js?v=20261217a';
import { buildMatches, startPay, reach, ROUTE_LABELS } from '../match.js?v=20261217a';
import { icons, samplePill, wireSamplePills, announce, prefersReducedMotion } from '../ui.js?v=20261217a';

const SUITS_TEXT = { earn: 'Earn now', earnlearn: 'Earn while learning', learn: 'Learn first' };

/** One path card. Used for matches and for the back of the surprise card. */
export function pathCardHTML(path, routeKey, tag) {
  const route = path.routes[routeKey];
  const r = reach(path, routeKey);
  const pay = startPay(path, routeKey);
  const isSample = path.pay.sample || !pay.real;
  const startText = pay.kind === 'study' ? 'Course: usually free' : `${moneyShort(pay.yearly)} a year to start`;

  return `
    <article class="path-card" aria-labelledby="t-${path.id}">
      <div class="path-card__art c-${path.colour}">
        ${tag ? `<span class="tag path-card__match">${esc(tag)}</span>` : ''}
        <span class="path-card__emoji" aria-hidden="true">${path.emoji}</span>
      </div>
      <div class="path-card__body">
        <div>
          <h2 class="path-card__title" id="t-${path.id}">${esc(path.cardTitle)}</h2>
          <div class="path-card__route">${esc(ROUTE_LABELS[routeKey])}${route.level ? ` · Level ${route.level}` : ''} · ${esc(route.duration)}</div>
        </div>
        <ul class="facts">
          <li><span class="ico" aria-hidden="true">📍</span><span>${esc(distanceText(r.miles))} <small>${r.miles === null ? 'Options in ' : 'Nearest: '}${esc(r.town)}</small></span></li>
          <li><span class="ico" aria-hidden="true">💷</span><span>${esc(startText)} <small>${esc(moneyShort(path.pay.qualifiedAnnual))} ${esc(path.pay.qualifiedLabel || 'once qualified')} (${esc(path.pay.region)} average)</small></span></li>
        </ul>
        <div class="path-card__foot">
          ${isSample ? samplePill('The pay once qualified is an illustrative figure for this prototype. It will be replaced with real ONS earnings data for the South East.') : '<span></span>'}
        </div>
        <button class="btn btn--primary btn--block" type="button" data-open="${path.id}" data-route="${routeKey}">Take a look</button>
      </div>
    </article>`;
}

export default {
  title: () => 'Options near you',
  progress: () => null,
  guard: () => {
    if (!state.entry) return 'welcome';
    if (!quickQuestionsDone()) return 'q/postcode';
    if (state.entry === 'know' && !state.chosenPathId) return 'job';
    if (state.entry === 'explore' && !state.holland) return 'quiz';
    return null;
  },

  render(el, _p, app) {
    // Re-work the matches only if their answers changed (so the surprise stays the same if they come back)
    const key = JSON.stringify([state.entry, state.answers.postcode, state.answers.quals, state.answers.drive, state.answers.suits, state.chosenPathId, state.holland, state.profile]);
    if (!state.matches.length || state.matchKey !== key) {
      buildMatches();
      state.matchKey = key;
    }
    const place = state.answers.place;
    const where = place.inKent ? `Near ${place.postcode}` : 'Across Kent';
    const surprise = getPath(state.surprise.pathId);

    const cards = state.matches.map((m) => `<li>${pathCardHTML(getPath(m.pathId), m.routeKey, m.reason)}</li>`).join('');
    const total = state.matches.length + 1;

    el.innerHTML = `
      <div class="screen__body">
        <div class="options-head">
          <span class="eyebrow">Options near you</span>
          <h1>Here's what's out there for you</h1>
          <div class="options-meta">
            <span class="tag tag--dark">📍 ${esc(where)}</span>
            <span class="tag tag--dark">${esc(SUITS_TEXT[state.answers.suits])}</span>
          </div>
        </div>

        <ul class="carousel" id="carousel" aria-label="Your options. Swipe or scroll sideways to see more.">
          ${cards}
          <li>
            <div class="flip" id="flip">
              <div class="flip__inner">
                <div class="flip__face flip__front">
                  <button class="mystery" type="button" id="mystery" aria-label="Surprise me: tap to reveal an unexpected option">
                    <span class="mystery__q" aria-hidden="true">?</span>
                    <span class="mystery__title">Surprise me</span>
                    <span>Something you might not have thought of. Tap to reveal.</span>
                  </button>
                </div>
                <div class="flip__face flip__back" id="flipBack" aria-hidden="true">
                  ${pathCardHTML(surprise, state.surprise.routeKey, 'Wildcard')}
                </div>
              </div>
            </div>
          </li>
        </ul>

        <div class="carousel-nav">
          <button class="icon-btn" type="button" id="prev" aria-label="Previous option">${icons.arrowLeft}</button>
          <div class="dots" id="dots" aria-hidden="true">${Array.from({ length: total }, (_, i) => `<span class="${i === 0 ? 'is-on' : ''}"></span>`).join('')}</div>
          <button class="icon-btn" type="button" id="next" aria-label="Next option">${icons.arrowRight}</button>
        </div>
        <p class="swipe-hint">Swipe to see more →</p>
      </div>`;

    wireSamplePills(el);

    // Open a path
    el.querySelectorAll('[data-open]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.selectedPathId = btn.dataset.open;
        state.selectedRouteKey = btn.dataset.route;
        app.go(`path/${btn.dataset.open}`);
      });
    });

    // Surprise card: flip it over
    const flip = el.querySelector('#flip');
    const back = el.querySelector('#flipBack');
    const backBtn = back.querySelector('[data-open]');
    backBtn.tabIndex = -1;
    el.querySelector('#mystery').addEventListener('click', (e) => {
      flip.classList.add('is-flipped');
      e.currentTarget.setAttribute('aria-hidden', 'true');
      e.currentTarget.tabIndex = -1;
      back.removeAttribute('aria-hidden');
      backBtn.tabIndex = 0;
      announce(`Surprise! ${surprise.cardTitle}`);
      setTimeout(() => backBtn.focus({ preventScroll: true }), 650);
    });

    // Dots + previous/next buttons follow the scroll position
    const carousel = el.querySelector('#carousel');
    const items = [...carousel.children];
    const dots = [...el.querySelectorAll('#dots span')];
    // Distance from one card to the next (card width + gap)
    const step = () => items[1].offsetLeft - items[0].offsetLeft;
    const current = () => Math.round(carousel.scrollLeft / step());
    const goTo = (i) => {
      const n = Math.max(0, Math.min(items.length - 1, i));
      carousel.scrollTo({ left: n * step(), behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
    };
    let ticking = false;
    carousel.addEventListener('scroll', () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        const c = current();
        dots.forEach((d, i) => d.classList.toggle('is-on', i === c));
        ticking = false;
      });
    }, { passive: true });
    el.querySelector('#prev').addEventListener('click', () => goTo(current() - 1));
    el.querySelector('#next').addEventListener('click', () => goTo(current() + 1));
  },
};
