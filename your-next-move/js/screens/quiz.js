/* =====================================================================
   Screen 3 — "Find out about you" quiz (for the "don't know yet" route)
   ---------------------------------------------------------------------
   quizIntro    #/quiz       — what's about to happen
   quizQuestion #/quiz/0..9  — one scenario per screen, tap to answer
   quizResult   #/you        — your top interest types
   Questions live in data/quiz.json.
   ===================================================================== */

import { state, quickQuestionsDone } from '../state.js';
import { data, esc } from '../data.js';
import { pause } from '../ui.js';
import { scoreHolland } from '../match.js';

const guardQuiz = () => (!state.entry ? 'welcome' : !quickQuestionsDone() ? 'q/postcode' : null);

/* ---------- Intro ---------- */
export const quizIntro = {
  title: () => 'Find out about you',
  progress: () => 0.45,
  guard: guardQuiz,
  render(el, _p, app) {
    const n = data.quiz.questions.length;
    el.innerHTML = `
      <div class="screen__body">
        <div class="quiz-card c-violet" style="min-height:220px">
          <span class="quiz-card__emoji" aria-hidden="true">🔮</span>
          <span class="quiz-card__count">${n} quick questions</span>
          <h1>Find out about you</h1>
        </div>
        <p class="lede">Tap whatever feels most like you. There are no right or wrong answers, and it's not a test.</p>
        <p class="muted">We'll use your answers to work out what kind of work you might enjoy, then show you real options near you.</p>
        <div class="actions" style="margin-top:auto">
          <button class="btn btn--primary btn--block" type="button" id="go">Let's go</button>
        </div>
      </div>`;
    el.querySelector('#go').addEventListener('click', () => {
      state.quizAnswers = [];
      app.go('quiz/0');
    });
  },
};

/* ---------- One question ---------- */
export const quizQuestion = {
  title: ([i]) => `Question ${Number(i) + 1} of ${data.quiz.questions.length}`,
  progress: ([i]) => 0.45 + 0.45 * ((Number(i) + 1) / data.quiz.questions.length),
  guard: ([i]) => {
    const g = guardQuiz();
    if (g) return g;
    const idx = Number(i);
    if (idx >= data.quiz.questions.length) return 'you';
    // Must answer in order
    if (idx > state.quizAnswers.length) return `quiz/${state.quizAnswers.length}`;
    return null;
  },
  render(el, [i], app) {
    const idx = Number(i);
    const q = data.quiz.questions[idx];
    const total = data.quiz.questions.length;
    const chosen = state.quizAnswers[idx];

    el.innerHTML = `
      <div class="screen__body">
        <div class="quiz-card c-${q.colour}">
          <span class="quiz-card__count">${idx + 1} / ${total}</span>
          <span class="quiz-card__emoji" aria-hidden="true">${q.emoji}</span>
          <h1>${esc(q.text)}</h1>
        </div>
        <div class="quiz-answers" role="group" aria-label="Answers">
          ${q.options.map((o) => `
            <button class="quiz-answer" type="button" data-id="${o.id}" aria-pressed="${chosen === o.id}">
              <span class="quiz-answer__emoji" aria-hidden="true">${o.emoji}</span>
              <span>${esc(o.label)}</span>
            </button>`).join('')}
        </div>
        <p class="muted small" style="text-align:center;margin-top:16px">Not quite you? Pick the closest.</p>
      </div>`;

    let busy = false;
    el.querySelectorAll('.quiz-answer').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (busy) return;
        busy = true;
        el.querySelectorAll('.quiz-answer').forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
        state.quizAnswers[idx] = btn.dataset.id;
        state.holland = null; // worked out again at the end
        state.quizAnswers.length = idx + 1; // forget later answers if they went back and changed this one
        await pause(380);
        if (idx + 1 < total) app.go(`quiz/${idx + 1}`);
        else {
          state.holland = scoreHolland(state.quizAnswers);
          app.go('you');
        }
      });
    });
  },
};

/* ---------- Result ---------- */
export const quizResult = {
  title: () => 'Your results',
  progress: () => 0.95,
  guard: () => {
    const g = guardQuiz();
    if (g) return g;
    if (state.quizAnswers.length < data.quiz.questions.length) return `quiz/${state.quizAnswers.length}`;
    return null;
  },
  render(el, _p, app) {
    if (!state.holland) state.holland = scoreHolland(state.quizAnswers);
    const types = data.quiz.types;
    const ranked = Object.entries(state.holland).sort((a, b) => b[1] - a[1]);
    const top = ranked.slice(0, 2).map(([k]) => k);
    // "The Organiser" → "an Organiser", "The Maker" → "a Maker"
    const bare = (k) => types[k].name.replace(/^The /, '');
    const withArticle = (k) => (/^[AEIOU]/.test(bare(k)) ? 'an ' : 'a ') + bare(k);

    el.innerHTML = `
      <div class="screen__body">
        <span class="eyebrow">Your results</span>
        <h1>You're ${esc(withArticle(top[0]))}, with a bit of ${esc(bare(top[1]))}</h1>

        <div class="type-badges">
          ${top.map((k) => `
            <div class="type-badge c-${types[k].colour}">
              <span class="type-badge__emoji" aria-hidden="true">${types[k].emoji}</span>
              <div><h2>${esc(types[k].name)}</h2><p>${esc(types[k].blurb)}</p></div>
            </div>`).join('')}
        </div>

        <div class="card">
          <h2>Your full mix</h2>
          <ul class="type-bars">
            ${ranked.map(([k, v]) => `
              <li><span>${esc(types[k].plain)}</span>
                <span class="bar" role="img" aria-label="${esc(types[k].plain)}: ${Math.round(v * 100)} out of 100"><span class="c-${types[k].colour}" style="width:${Math.max(4, Math.round(v * 100))}%"></span></span>
              </li>`).join('')}
          </ul>
          <p class="source">Based on Holland's six interest types (sometimes called RIASEC), which careers advisers use a lot. It's a starting point, not a box you have to fit in.</p>
        </div>

        <div class="actions">
          <button class="btn btn--primary btn--block" type="button" id="go">Show me what's out there</button>
        </div>
      </div>`;
    el.querySelector('#go').addEventListener('click', () => app.go('options'));
  },
};
