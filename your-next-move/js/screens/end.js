/* =====================================================================
   Screen 7 — End card
   ---------------------------------------------------------------------
   A neat summary card the user can share or screenshot, plus the most
   useful links. No booking, no sign-up. The shared text never includes
   their postcode, only the town.
   ===================================================================== */

import { state, quickQuestionsDone, resetState } from '../state.js?v=20261217a';
import { getPath, esc, moneyShort, distanceText } from '../data.js?v=20261217a';
import { pickRoute, reach, startPay } from '../match.js?v=20261217a';
import { usefulLinks } from './detail.js?v=20261217a';
import { extLink, toast } from '../ui.js?v=20261217a';

// e.g. "plumbing apprenticeship" / "care worker job" / "hairdressing course"
function nextMoveName(path, routeKey) {
  return path.routes[routeKey].shortName || `${path.title.toLowerCase()} ${routeKey}`;
}

export default {
  title: () => 'My next move',
  progress: () => null,
  guard: ([id]) => (!getPath(id) || !quickQuestionsDone() ? 'welcome' : null),

  render(el, [id], app) {
    const path = getPath(id);
    const routeKey = state.selectedPathId === id && path.routes[state.selectedRouteKey] ? state.selectedRouteKey : pickRoute(path);
    const route = path.routes[routeKey];
    const r = reach(path, routeKey);
    const pay = startPay(path, routeKey);
    const name = nextMoveName(path, routeKey);
    const headline = `${name.charAt(0).toUpperCase()}${name.slice(1)}, ${r.town}`;
    const links = [...usefulLinks(path, routeKey), { href: route.provider.website, label: `${route.provider.name}`, sub: route.provider.sample ? 'Example provider for the prototype' : 'Provider website' }].slice(0, 3);

    el.innerHTML = `
      <div class="screen__body">
        <span class="eyebrow">You made it 🎉</span>
        <h1 class="visually-hidden">My next move: ${esc(headline)}</h1>

        <figure class="share-card" id="shareCard" style="margin-left:0;margin-right:0">
          <span class="share-card__emoji" aria-hidden="true">${path.emoji}</span>
          <div class="share-card__label">My next move</div>
          <div class="share-card__title" aria-hidden="true">${esc(headline)}</div>
          <dl class="share-card__facts">
            <div><dt>Start</dt><dd>${pay.kind === 'paid' ? `${moneyShort(pay.yearly)} a year` : 'Free course'}</dd></div>
            <div><dt>${path.pay.qualifiedLabel ? 'Later' : 'Qualified'}</dt><dd>${moneyShort(path.pay.qualifiedAnnual)} a year</dd></div>
            <div><dt>How long</dt><dd>${esc(route.duration)}</dd></div>
            <div><dt>Distance</dt><dd>${esc(distanceText(r.miles))}</dd></div>
          </dl>
          <figcaption class="share-card__brand"><span class="brand__mark" aria-hidden="true">↗</span><span>Your Next Move</span><span class="share-card__tag">See what's out there</span></figcaption>
        </figure>

        <button class="btn btn--primary btn--block" type="button" id="share">Share my next move</button>
        <p class="small muted" style="text-align:center;margin:10px 0 26px">Or take a screenshot of your card.</p>

        <h2>Find out more</h2>
        ${links.map((l) => extLink(l.href, l.label, l.sub)).join('')}

        <p class="small muted" style="margin-top:16px">Pay figures are rough, and some are sample data in this prototype. Always check the details with the employer or college.</p>

        <div class="end-links">
          <button class="text-link" type="button" id="others">See my other options</button>
          <button class="text-link" type="button" id="restart">Start again</button>
        </div>
      </div>`;

    el.querySelector('#share').addEventListener('click', async () => {
      // Share the town, never the postcode
      const text = `My next move: ${headline}. Found with Your Next Move: see what's out there, and how to get there.`;
      const url = location.href.split('#')[0];
      try {
        if (navigator.share) await navigator.share({ title: 'My next move', text, url });
        else {
          await navigator.clipboard.writeText(`${text} ${url}`);
          toast('Copied. Paste it anywhere to share');
        }
      } catch (err) {
        if (err && err.name !== 'AbortError') toast('Take a screenshot to share it');
      }
    });
    el.querySelector('#others').addEventListener('click', () => app.go('options'));
    el.querySelector('#restart').addEventListener('click', () => {
      resetState();
      app.go('welcome');
    });
  },
};
