/* =====================================================================
   Screen 1 — Welcome
   Big headline, a bouncing arrow, and two floating entry cards.
   ===================================================================== */

import { state, resetState } from '../state.js?v=20261217a';
import { icons } from '../ui.js?v=20261217a';

export default {
  title: () => 'Welcome',
  progress: () => null,

  render(el, _params, app) {
    el.innerHTML = `
      <div class="screen__body welcome">
        <div class="brand"><span class="brand__mark" aria-hidden="true">↗</span> Your Next Move</div>

        <h1>Your next move <em>starts here</em></h1>
        <p class="lede">See what's out there, and how to get there. Real jobs, apprenticeships and courses near you in Kent, explained in plain English.</p>

        <div class="bounce-arrow" aria-hidden="true">${icons.arrowDown}</div>

        <h2 class="visually-hidden">Choose where to start</h2>
        <div class="entry-cards">
          <button class="entry-card c-lime" type="button" data-entry="know">
            <span class="entry-card__emoji" aria-hidden="true">🎯</span>
            <span class="entry-card__title">I know what I want to do, but not how to get there</span>
            <span class="entry-card__foot">Pick a job <span class="entry-card__arrow" aria-hidden="true">${icons.arrowRight}</span></span>
          </button>
          <button class="entry-card c-pink" type="button" data-entry="explore">
            <span class="entry-card__emoji" aria-hidden="true">✨</span>
            <span class="entry-card__title">I don't know yet. Show me ideas</span>
            <span class="entry-card__foot">Take a quick quiz <span class="entry-card__arrow" aria-hidden="true">${icons.arrowRight}</span></span>
          </button>
        </div>

        <p class="welcome-foot">Free and anonymous. No sign-up, nothing saved. Takes about 3 minutes.</p>
      </div>`;

    el.querySelectorAll('[data-entry]').forEach((card) => {
      card.addEventListener('click', () => {
        resetState();
        state.entry = card.dataset.entry;
        app.go('q/postcode');
      });
    });
  },
};
