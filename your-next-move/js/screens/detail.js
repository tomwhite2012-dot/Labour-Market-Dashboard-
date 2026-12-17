/* =====================================================================
   Screen 5 — Path detail
   ---------------------------------------------------------------------
   What it involves · how to get there · pay · future-proof rating ·
   who to contact. One obvious button at the bottom:
   "Where could this take me?"
   ===================================================================== */

import { state, quickQuestionsDone } from '../state.js?v=20261217a';
import { data, getPath, getSource, esc, distanceText, money, hourly } from '../data.js?v=20261217a';
import { pickRoute, reach, startPay, userQualLevel, ROUTE_LABELS, FUTURE_LABELS } from '../match.js?v=20261217a';
import { samplePill, wireSamplePills, extLink, icons } from '../ui.js?v=20261217a';

/** Links that are useful for a path, used here and on the end card. */
export function usefulLinks(path, routeKey) {
  const place = state.answers.place;
  const pc = place && place.postcode ? place.postcode : 'Kent';
  const links = [];
  if (routeKey === 'apprenticeship') {
    links.push({
      href: `https://www.findapprenticeship.service.gov.uk/apprenticeships?searchTerm=${encodeURIComponent(path.faaSearchTerm)}&location=${encodeURIComponent(pc)}&distance=20`,
      label: 'See live apprenticeships near you',
      sub: 'Find an apprenticeship (GOV.UK)',
    });
  } else if (routeKey === 'job') {
    links.push({
      href: `https://findajob.dwp.gov.uk/search?q=${encodeURIComponent(path.jobSearchTerm || path.title)}&w=${encodeURIComponent(pc)}`,
      label: 'See live jobs near you',
      sub: 'Find a job (GOV.UK)',
    });
  }
  links.push({ href: path.ncsProfile, label: `What it's like to be a ${path.title.toLowerCase()}`, sub: 'National Careers Service job profile' });
  return links;
}

/** A Google Maps public transport route from their postcode area to the town. No API key needed. */
function journeyLink(town) {
  const place = state.answers.place;
  const origin = place && place.postcode ? `${place.postcode}, UK` : '';
  const mode = state.answers.drive === 'yes' ? 'driving' : 'transit';
  return `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(origin)}&destination=${encodeURIComponent(town + ', Kent, UK')}&travelmode=${mode}`;
}

/** A friendly line about whether their qualifications fit. */
function fitMessage(route) {
  const gap = route.entryLevel - userQualLevel();
  if (state.answers.quals === 'other') {
    return { colour: 'c-sky', text: `${route.entryNote} Not sure how your qualifications compare? The National Careers Service can check for free on 0800 100 900.` };
  }
  if (gap <= 0) return { colour: 'c-lime', text: `Good news: you've got the qualifications most places ask for. ${route.entryNote}` };
  return { colour: 'c-yellow', text: `${route.entryNote} If you don't have these yet, that's OK: you can often work on English and maths alongside, or start with a shorter course first.` };
}

export default {
  title: ([id]) => (getPath(id) ? getPath(id).title : 'Path'),
  progress: () => null,
  guard: ([id]) => (!getPath(id) ? 'welcome' : !quickQuestionsDone() ? 'welcome' : null),

  render(el, [id], app) {
    const path = getPath(id);
    // Use the route they tapped on the options screen, or the best fit
    if (state.selectedPathId !== id || !path.routes[state.selectedRouteKey]) {
      state.selectedPathId = id;
      state.selectedRouteKey = pickRoute(path);
    }
    draw();

    function draw() {
      const routeKey = state.selectedRouteKey;
      const route = path.routes[routeKey];
      const r = reach(path, routeKey);
      const pay = startPay(path, routeKey);
      const fit = fitMessage(route);
      const place = state.answers.place;
      const routeKeys = Object.keys(path.routes);
      const rates = data.pay.rates;
      const ashe = getSource(path.pay.source);
      const outlookSrc = getSource('skills-imperative-2035');
      const future = path.outlook;

      // --- Pay text ---
      let startBlock;
      if (pay.kind === 'study') {
        startBlock = `<dt>While you study</dt><dd>Usually free<small>${esc(pay.note)}</small></dd>`;
      } else {
        startBlock = `<dt>Starting pay</dt><dd>${money(pay.yearly)}<small>${hourly(pay.hourly)} an hour, ${esc(pay.note)}</small></dd>`;
      }
      let payExplain = '';
      if (routeKey === 'apprenticeship') {
        payExplain = `Apprentices get at least ${hourly(rates.apprentice.hourly)} an hour if they're under 19 or in their first year. After that, you get the full minimum wage for your age (${hourly(rates.age18to20.hourly)} at 18 to 20, ${hourly(rates.age21plus.hourly)} at 21+). Lots of employers pay more than the minimum.`;
      } else if (routeKey === 'job') {
        payExplain = `By law you must get at least ${hourly(rates.age18to20.hourly)} an hour at 18 to 20, or ${hourly(rates.age21plus.hourly)} at 21 and over.`;
      } else {
        payExplain = `College courses don't pay, but many are free. If you're on Universal Credit, talk to your work coach before you start, as studying can affect it.`;
      }

      el.innerHTML = `
        <div class="screen__body">
          <section class="detail-hero c-${path.colour}" aria-labelledby="pathTitle">
            <div class="detail-hero__top">
              <div>
                <div class="detail-hero__emoji" aria-hidden="true">${path.emoji}</div>
                <h1 id="pathTitle">${esc(path.title)}</h1>
                <p style="margin:0;font-weight:550">${esc(path.summary)}</p>
              </div>
              <div class="photo-slot" role="img" aria-label="Placeholder for a photo of a real ${esc(path.title.toLowerCase())}">Photo of a real ${esc(path.title.toLowerCase())} goes here</div>
            </div>
            <div class="detail-hero__tags">
              <span class="tag">${esc(ROUTE_LABELS[routeKey])}</span>
              ${route.level ? `<span class="tag">Level ${route.level}</span>` : ''}
              <span class="tag">${esc(route.duration)}</span>
            </div>
          </section>

          ${routeKeys.length > 1 ? `
          <div class="card" style="padding:16px">
            <h2 class="small muted" style="margin-bottom:10px">Ways in</h2>
            <div class="job-grid ways" role="group" aria-label="Ways in">
              ${routeKeys.map((k) => `<button class="job-chip" type="button" data-route="${k}" aria-pressed="${k === routeKey}">${esc(ROUTE_LABELS[k])}</button>`).join('')}
            </div>
          </div>` : ''}

          <div class="fit-msg ${fit.colour}">${esc(fit.text)}</div>

          <section class="card" aria-labelledby="h-what">
            <h2 id="h-what"><span class="h-ico c-sky" aria-hidden="true">🧰</span>What it actually involves</h2>
            <p>${esc(route.whatItIs)}</p>
            <dl class="kv">
              <div><dt>How long</dt><dd>${esc(route.duration)}</dd></div>
              <div><dt>${routeKey === 'college' ? 'Where you learn' : 'Typical hours'}</dt><dd>${esc(route.hours)}</dd></div>
            </dl>
            <h3>Day to day, you'd…</h3>
            <ul class="day-cards">${path.dayToDay.map((d, i) => `<li><span class="day-cards__n c-${['lime', 'sky', 'pink', 'yellow'][i % 4]}" aria-hidden="true">${i + 1}</span>${esc(d)}</li>`).join('')}</ul>
            <h3 style="margin-top:18px">Who you'd work with</h3>
            <p>${esc(path.workWith)}</p>
            ${route.standard ? `<p class="source">Based on the Skills England standard: <a href="${esc(route.standard.url)}" target="_blank" rel="noopener">${esc(route.standard.title)} (Level ${route.standard.level})<span class="visually-hidden"> (opens in a new tab)</span></a></p>` : ''}
          </section>

          <section class="card" aria-labelledby="h-reach">
            <h2 id="h-reach"><span class="h-ico c-mint" aria-hidden="true">📍</span>How reachable is it?</h2>
            <div class="distance-big">${esc(distanceText(r.miles))}</div>
            <p class="muted">${r.miles === null ? `There are options in ${esc(r.town)} and other parts of Kent.` : `From ${esc(place.postcode)} to ${esc(r.town)}, the nearest place we know of. (A rough guide by road.)`}</p>
            ${state.answers.drive !== 'yes' && r.miles !== null && r.miles > 10 ? `<p>That's a fair way without a car. Check the bus and train times before you apply, and ask the employer if they help with travel.</p>` : ''}
            ${extLink(journeyLink(r.town), state.answers.drive === 'yes' ? 'Plan your drive' : 'Plan your journey by bus or train', 'Opens Google Maps')}
          </section>

          <section class="card" aria-labelledby="h-pay">
            <div class="section-title"><h2 id="h-pay"><span class="h-ico c-yellow" aria-hidden="true">💷</span>Pay</h2>${path.pay.sample || !pay.real ? samplePill('Pay once qualified (and any "typical starting rate") is illustrative for this prototype. It will be replaced with ONS Annual Survey of Hours and Earnings figures for the South East. Minimum wage figures are real.') : ''}</div>
            <dl class="kv">
              <div>${startBlock}</div>
              <div><dt>${path.pay.qualifiedLabel ? 'Later, ' + esc(path.pay.qualifiedLabel) : 'Once qualified'}</dt><dd>${money(path.pay.qualifiedAnnual)}<small>a year, ${esc(path.pay.region)} average, full-time</small></dd></div>
            </dl>
            <p class="small muted">${esc(payExplain)}</p>
            <p class="source">Sources: <a href="${esc(data.pay.source.url)}" target="_blank" rel="noopener">${esc(data.pay.source.name)}</a> (minimum wage, real figures from ${esc(data.pay.effectiveFrom)}). Qualified pay: ${esc(ashe.name)}${path.pay.sample ? ' (sample figure for now)' : ''}.</p>
          </section>

          <section class="card" aria-labelledby="h-future">
            <div class="section-title"><h2 id="h-future"><span class="h-ico c-violet" aria-hidden="true">🛡️</span>Future-proof?</h2>${future.sample ? samplePill('This rating uses illustrative figures for now. It will come from Skills Imperative 2035 employment projections and an AI exposure score.') : ''}</div>
            <button class="future" type="button" aria-expanded="false" aria-controls="futureMore" id="futureBtn">
              <span class="future__dots" role="img" aria-label="${future.rating} out of 3">${[1, 2, 3].map((n) => `<i class="${n <= future.rating ? 'on' : ''}"></i>`).join('')}</span>
              <span class="future__label">${esc(FUTURE_LABELS[future.rating])}</span>
              <span class="future__more">Why?</span>
            </button>
            <div class="future-explain" id="futureMore" hidden>
              <p>${esc(future.explain)}</p>
              <p class="small muted" style="margin:0">A rough guide based on how many jobs are expected by 2035 and how much AI is likely to change the work. Nobody can predict the future exactly.</p>
            </div>
            <p class="source">Demand in Kent: around ${esc(String(path.localDemand.kentAdvertsPerMonth))} job adverts a month${path.localDemand.sample ? ' (sample figure)' : ''}. Outlook: ${esc(outlookSrc.name)}.</p>
          </section>

          <section class="card" aria-labelledby="h-contact">
            <div class="section-title"><h2 id="h-contact"><span class="h-ico c-pink" aria-hidden="true">📞</span>Who to contact</h2>${route.provider.sample ? samplePill('This is a made-up example provider for the prototype. Real providers will come from Find an apprenticeship and course listings.') : ''}</div>
            <p style="margin-bottom:4px"><strong>${esc(route.provider.name)}</strong></p>
            <p class="muted small">${esc(route.provider.type)} · ${esc(r.town)}</p>
            ${extLink(route.provider.website, 'Visit their website', route.provider.sample ? 'Example link for the prototype' : '')}
            ${usefulLinks(path, routeKey).map((l) => extLink(l.href, l.label, l.sub)).join('')}
          </section>

          <div class="actions">
            <button class="btn btn--primary btn--block" type="button" id="story">Where could this take me? ${icons.arrowRight}</button>
          </div>
        </div>`;

      wireSamplePills(el);

      el.querySelectorAll('[data-route]').forEach((b) => b.addEventListener('click', () => {
        state.selectedRouteKey = b.dataset.route;
        draw();
        el.querySelector(`[data-route="${b.dataset.route}"]`).focus();
      }));

      const fb = el.querySelector('#futureBtn');
      fb.addEventListener('click', () => {
        const open = fb.getAttribute('aria-expanded') === 'true';
        fb.setAttribute('aria-expanded', String(!open));
        el.querySelector('#futureMore').hidden = open;
      });

      el.querySelector('#story').addEventListener('click', () => app.go(`story/${path.id}`));
    }
  },
};
