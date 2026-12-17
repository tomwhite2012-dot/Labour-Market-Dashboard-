/* =====================================================================
   Screen 3b — Pick a job (for the "I know what I want to do" route)
   Type to search, or tap one of the chips.
   ===================================================================== */

import { state, quickQuestionsDone } from '../state.js?v=20261217a';
import { data, esc } from '../data.js?v=20261217a';
import { icons, pause } from '../ui.js?v=20261217a';

/** Does a path match what the user typed? Checks the title and keywords. */
function matchesQuery(path, q) {
  if (!q) return true;
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const haystack = [path.title, path.cardTitle, ...path.keywords].join(' ').toLowerCase();
  return words.every((w) => haystack.includes(w));
}

export default {
  title: () => 'What do you want to do?',
  progress: () => 0.55,
  guard: () => (!state.entry ? 'welcome' : !quickQuestionsDone() ? 'q/postcode' : null),

  render(el, _p, app) {
    el.innerHTML = `
      <div class="screen__body">
        <span class="eyebrow">Nearly there</span>
        <h1>What do you want to do?</h1>
        <p class="muted">Type a job, or pick one below. We'll show you how to get into it.</p>

        <div class="search" role="search">
          ${icons.search}
          <label for="jobq" class="visually-hidden">Search for a job</label>
          <input id="jobq" type="search" autocomplete="off" placeholder="e.g. electrician, chef, coding" value="${esc(state.jobQuery)}" aria-describedby="jobCount">
        </div>
        <p id="jobCount" class="visually-hidden" aria-live="polite"></p>

        <div class="job-tiles" id="jobs" role="group" aria-label="Jobs"></div>
        <div id="noJobs"></div>

        <div class="skip-row" style="margin-top:22px">
          <button class="text-link" type="button" id="toQuiz">Not sure after all? Take the quiz</button>
        </div>
      </div>`;

    const input = el.querySelector('#jobq');
    const grid = el.querySelector('#jobs');
    const none = el.querySelector('#noJobs');
    const count = el.querySelector('#jobCount');

    function draw() {
      const q = input.value.trim();
      state.jobQuery = q; // kept so Nav can see what they were looking for
      const list = data.paths.filter((p) => matchesQuery(p, q));
      grid.innerHTML = list.map((p, i) => `
        <button class="job-tile" type="button" data-id="${p.id}" aria-pressed="${state.chosenPathId === p.id}" style="animation-delay:${i * 25}ms;--c:var(--${p.colour})">
          <span class="job-tile__emoji" aria-hidden="true">${p.emoji}</span>
          <span class="job-tile__title">${esc(p.cardTitle)}</span>
        </button>`).join('');
      count.textContent = `${list.length} jobs shown`;

      none.innerHTML = list.length ? '' : `
        <div class="field-msg field-msg--warn">
          <p>We haven't got <strong>${esc(q)}</strong> in this early version yet. Sorry! We're starting with ${data.paths.length} jobs and adding more.</p>
          <p class="muted small" style="margin:0">Try another word (like "building", "health" or "computers"), or take the quiz to get some ideas.</p>
        </div>`;

      grid.querySelectorAll('.job-tile').forEach((chip) => {
        chip.addEventListener('click', async () => {
          state.chosenPathId = chip.dataset.id;
          grid.querySelectorAll('.job-tile').forEach((c) => c.setAttribute('aria-pressed', String(c === chip)));
          await pause(250);
          app.go('options');
        });
      });
    }

    input.addEventListener('input', draw);
    el.querySelector('#toQuiz').addEventListener('click', () => {
      state.entry = 'explore';
      app.go('quiz');
    });
    draw();
  },
};
