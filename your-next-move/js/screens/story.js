/* =====================================================================
   Screen 6 — "Where could this take me?"
   ---------------------------------------------------------------------
   Full-screen, story-style cards. Tap the right of the screen (or press
   →) to move on, the left (or ←) to go back. Progress bars at the top.
   No auto-advance, so people can read at their own pace.

   Cards: first weeks → first months → end of year one →
          "from someone doing it" → in 3 to 5 years
   The words come from each path's "story" and "quote" in data/paths.json.
   {town} in the text is swapped for the nearest town to the user.
   ===================================================================== */

import { state, quickQuestionsDone } from '../state.js?v=20261217a';
import { getPath, esc, money } from '../data.js?v=20261217a';
import { pickRoute, reach, startPay, ROUTE_LABELS } from '../match.js?v=20261217a';
import { announce, icons } from '../ui.js?v=20261217a';

const COLOURS = ['lime', 'sky', 'pink', 'yellow', 'violet', 'mint', 'coral'];

/** Build the list of cards for a path. */
function buildCards(path, routeKey, town) {
  const fill = (s) => s.replace(/\{town\}/g, town);
  const pay = startPay(path, routeKey);
  // Start the colours from the path's own colour
  const start = COLOURS.indexOf(path.colour);
  const colour = (i) => COLOURS[(start + i) % COLOURS.length];

  const cards = path.story.slice(0, 3).map((c, i) => ({
    type: 'step', colour: colour(i), stage: c.stage, title: fill(c.title), text: fill(c.text), emoji: c.emoji,
    big: i === 0 && pay.kind === 'paid' ? money(pay.yearly) : null,
    bigLabel: i === 0 && pay.kind === 'paid' ? `a year, roughly, from day one (${pay.note})` : null,
    photo: i === 1 ? `Photo: a real ${path.title.toLowerCase()} at work` : null,
  }));
  cards.push({ type: 'quote', colour: colour(3), quote: path.quote });
  const later = path.story[3];
  cards.push({
    type: 'step', colour: colour(4), stage: later.stage, title: fill(later.title), text: fill(later.text), emoji: later.emoji,
    big: money(path.pay.qualifiedAnnual), bigLabel: `a year ${path.pay.qualifiedLabel || 'once qualified'} (${path.pay.region} average${path.pay.sample ? ', sample figure' : ''})`,
    last: true,
  });
  return cards;
}

export default {
  title: ([id]) => `Where could ${getPath(id) ? getPath(id).title.toLowerCase() : 'this'} take me?`,
  progress: () => null,
  guard: ([id]) => (!getPath(id) || !quickQuestionsDone() ? 'welcome' : null),

  render(el, [id], app) {
    const path = getPath(id);
    if (state.selectedPathId !== id || !path.routes[state.selectedRouteKey]) {
      state.selectedPathId = id;
      state.selectedRouteKey = pickRoute(path);
    }
    const routeKey = state.selectedRouteKey;
    const town = reach(path, routeKey).town;
    const cards = buildCards(path, routeKey, town);
    let index = 0;

    document.body.classList.add('is-story');
    el.innerHTML = `
      <div class="story" id="story">
        <div class="story__frame">
          <h1 class="visually-hidden">Where could ${esc(path.title.toLowerCase())} take me? A year on this path, in ${cards.length} cards.</h1>
          <div class="story__bars" aria-hidden="true">${cards.map(() => '<span><i></i></span>').join('')}</div>
          <div id="cardHolder" aria-live="polite"></div>
          <button class="story__tap story__tap--prev" type="button" id="prev" aria-label="Previous card"></button>
          <button class="story__tap story__tap--next" type="button" id="next" aria-label="Next card"></button>
          <div class="story__foot" id="foot"></div>
        </div>
      </div>`;

    const holder = el.querySelector('#cardHolder');
    const bars = [...el.querySelectorAll('.story__bars span')];
    const foot = el.querySelector('#foot');
    const frame = el.querySelector('.story__frame');

    function show(i, dir = 1) {
      index = Math.max(0, Math.min(cards.length - 1, i));
      const c = cards[index];
      bars.forEach((b, n) => b.classList.toggle('done', n <= index));
      frame.className = `story__frame c-${c.colour}`;

      let inner;
      if (c.type === 'quote') {
        inner = `
          <span class="story__stage">From someone doing it</span>
          <p class="story__quote">${esc(c.quote.text)}</p>
          <p class="story__who">${esc(c.quote.who)}</p>
          <div class="photo-slot" role="img" aria-label="Placeholder for a photo of the person quoted">Photo of a real person doing this job goes here</div>
          <p class="small" style="opacity:.8">Example quote written for this prototype, not from a real person. Real stories will be added later.</p>`;
      } else {
        inner = `
          <span class="story__emoji" aria-hidden="true">${c.emoji}</span>
          <span class="story__stage">${esc(c.stage)}</span>
          <h2 class="story__title">${esc(c.title)}</h2>
          <p>${esc(c.text)}</p>
          ${c.big ? `<div><div class="story__big">${esc(c.big)}</div><p class="small" style="font-weight:700">${esc(c.bigLabel)}</p></div>` : ''}
          ${c.photo ? `<div class="photo-slot" role="img" aria-label="Placeholder photo">${esc(c.photo)}</div>` : ''}`;
      }
      holder.innerHTML = `<article class="story__card ${dir < 0 ? 'is-back' : ''}" aria-label="Card ${index + 1} of ${cards.length}">${inner}</article>`;

      foot.innerHTML = c.last
        ? `<button class="btn btn--dark" type="button" id="done">Make it my next move ${icons.arrowRight}</button>`
        : `<span class="story__hint">Tap to keep going →</span>`;
      if (c.last) {
        const done = foot.querySelector('#done');
        done.addEventListener('click', () => app.go(`end/${path.id}`));
      }
      el.querySelector('#prev').disabled = index === 0;
      el.querySelector('#next').disabled = !!c.last;
      announce(`Card ${index + 1} of ${cards.length}`);
    }

    el.querySelector('#next').addEventListener('click', () => show(index + 1, 1));
    el.querySelector('#prev').addEventListener('click', () => show(index - 1, -1));

    // Keyboard: arrows to move, Escape to leave
    const onKey = (e) => {
      if (!document.getElementById('story')) return document.removeEventListener('keydown', onKey);
      if (document.getElementById('navPanel').hidden === false) return;
      if (e.key === 'ArrowRight') show(index + 1, 1);
      if (e.key === 'ArrowLeft') show(index - 1, -1);
      if (e.key === 'Escape') app.back();
    };
    document.addEventListener('keydown', onKey);

    // Swipe left/right also works
    let startX = null;
    frame.addEventListener('touchstart', (e) => { startX = e.touches[0].clientX; }, { passive: true });
    frame.addEventListener('touchend', (e) => {
      if (startX === null) return;
      const dx = e.changedTouches[0].clientX - startX;
      if (Math.abs(dx) > 50) {
        e.preventDefault();
        show(index + (dx < 0 ? 1 : -1), dx < 0 ? 1 : -1);
      }
      startX = null;
    });

    show(0);
    // Small label for screen readers about the route
    holder.setAttribute('aria-label', `${ROUTE_LABELS[routeKey]} in ${town}`);
  },
};
