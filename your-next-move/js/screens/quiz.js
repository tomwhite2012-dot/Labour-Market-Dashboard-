/* =====================================================================
   Screen 3 — "Find out about you" quiz (for the "don't know yet" route)
   ---------------------------------------------------------------------
   quizIntro    #/quiz       — what's about to happen
   quizQuestion #/quiz/0..10 — one question per screen
   quizResult   #/you        — what we found out

   The quiz blends several careers models (see the note at the top of
   data/quiz.json). Each question has a "kind":
     holland    tap one answer; adds points to Holland interest types
     rolemodel  tap one; who they looked up to (Savickas). Adds Holland points too
     values     pick up to N things that matter in a job
     strengths  pick up to N things they're already good at
     dream      tap a suggestion or type their own (optional)
     openness   tap one; how open they are to a wildcard (Krumboltz)
   ===================================================================== */

import { state, quickQuestionsDone } from '../state.js?v=20261217a';
import { data, esc, getPath } from '../data.js?v=20261217a';
import { pause, announce } from '../ui.js?v=20261217a';
import { scoreProfile } from '../match.js?v=20261217a';

const guardQuiz = () => (!state.entry ? 'welcome' : !quickQuestionsDone() ? 'q/postcode' : null);

/** Work the profile out again from the answers so far. */
function updateProfile() {
  const p = scoreProfile(state.quizAnswers);
  state.profile = p;
  state.holland = p.holland;
}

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
        <p class="muted">Some questions are about what you enjoy, some about what matters to you and what you're good at, and one is about your dream. Then we'll show you real options near you.</p>
        <div class="actions" style="margin-top:auto">
          <button class="btn btn--primary btn--block" type="button" id="go">Let's go</button>
        </div>
      </div>`;
    el.querySelector('#go').addEventListener('click', () => {
      state.quizAnswers = [];
      state.holland = null;
      state.profile = null;
      app.go('quiz/0');
    });
  },
};

/* ---------- Options for each kind of question ---------- */
function optionsFor(q) {
  if (q.kind === 'values') return Object.entries(data.quiz.values).map(([id, v]) => ({ id, ...v }));
  if (q.kind === 'strengths') return Object.entries(data.quiz.strengths).map(([id, v]) => ({ id, ...v }));
  return q.options;
}

function answerButtons(opts, isChosen, extraClass = '') {
  return `
    <div class="quiz-answers ${extraClass}" role="group" aria-label="Answers">
      ${opts.map((o) => `
        <button class="quiz-answer" type="button" data-id="${o.id}" aria-pressed="${isChosen(o.id)}">
          <span class="quiz-answer__emoji" aria-hidden="true">${o.emoji}</span>
          <span>${esc(o.label)}</span>
        </button>`).join('')}
    </div>`;
}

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

    const head = `
      <div class="quiz-card c-${q.colour}">
        <span class="quiz-card__count">${idx + 1} / ${total}</span>
        <span class="quiz-card__emoji" aria-hidden="true">${q.emoji}</span>
        <h1>${esc(q.text)}</h1>
      </div>
      ${q.sub ? `<p class="muted quiz-sub">${esc(q.sub)}</p>` : ''}`;

    // Save an answer and move on
    const commit = async (answer) => {
      state.quizAnswers[idx] = answer;
      state.quizAnswers.length = idx + 1; // forget later answers if they went back and changed this one
      updateProfile();
      await pause(380);
      app.go(idx + 1 < total ? `quiz/${idx + 1}` : 'you');
    };

    /* Pick several (values, strengths) */
    if (q.kind === 'values' || q.kind === 'strengths') {
      const picked = new Set(Array.isArray(chosen) ? chosen : []);
      el.innerHTML = `
        <div class="screen__body">
          ${head}
          ${answerButtons(optionsFor(q), (id) => picked.has(id), 'quiz-answers--multi')}
          <p class="muted small quiz-count" id="count" aria-live="polite"></p>
          <div class="actions">
            <button class="btn btn--primary btn--block" type="button" id="next">Next</button>
          </div>
        </div>`;
      const countEl = el.querySelector('#count');
      const nextBtn = el.querySelector('#next');
      const refresh = () => {
        countEl.textContent = picked.size >= q.max ? `That's ${q.max}. Tap one again to swap it.` : `${picked.size} of ${q.max} picked`;
        nextBtn.disabled = picked.size === 0;
      };
      el.querySelectorAll('.quiz-answer').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.dataset.id;
          if (picked.has(id)) picked.delete(id);
          else if (picked.size < q.max) picked.add(id);
          else { announce(`You can pick up to ${q.max}`); return; }
          btn.setAttribute('aria-pressed', String(picked.has(id)));
          refresh();
        });
      });
      nextBtn.addEventListener('click', () => { if (picked.size) commit([...picked]); });
      refresh();
      return;
    }

    /* The dream: tap a suggestion or type your own */
    if (q.kind === 'dream') {
      const prev = chosen && typeof chosen === 'object' ? chosen : { chip: null, text: '' };
      let chip = prev.chip;
      el.innerHTML = `
        <div class="screen__body">
          ${head}
          <div class="job-grid dream-chips" role="group" aria-label="Ideas">
            ${data.quiz.dreams.map((d) => `
              <button class="job-chip" type="button" data-id="${d.id}" aria-pressed="${chip === d.id}">
                <span aria-hidden="true">${d.emoji}</span>${esc(d.label)}
              </button>`).join('')}
          </div>
          <label class="dream-label" for="dreamText">Or say it in your own words</label>
          <div class="search dream-input">
            <input id="dreamText" type="text" autocomplete="off" maxlength="80" placeholder="e.g. run my own barber shop" value="${esc(prev.text)}">
          </div>
          <div class="actions">
            <button class="btn btn--primary btn--block" type="button" id="next">Next</button>
            <button class="btn btn--ghost btn--block" type="button" id="skip">Skip this one</button>
          </div>
        </div>`;
      const input = el.querySelector('#dreamText');
      el.querySelectorAll('.dream-chips .job-chip').forEach((btn) => {
        btn.addEventListener('click', () => {
          chip = chip === btn.dataset.id ? null : btn.dataset.id;
          el.querySelectorAll('.dream-chips .job-chip').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.id === chip)));
        });
      });
      el.querySelector('#next').addEventListener('click', () => commit({ chip, text: input.value.trim() }));
      el.querySelector('#skip').addEventListener('click', () => commit({ chip: null, text: '' }));
      return;
    }

    /* Tap one (holland, rolemodel, openness) */
    el.innerHTML = `
      <div class="screen__body">
        ${head}
        ${answerButtons(q.options, (id) => chosen === id, q.options.length === 3 ? 'quiz-answers--three' : '')}
        <p class="muted small" style="text-align:center;margin-top:16px">Not quite you? Pick the closest.</p>
      </div>`;

    let busy = false;
    el.querySelectorAll('.quiz-answer').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (busy) return;
        busy = true;
        el.querySelectorAll('.quiz-answer').forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
        commit(btn.dataset.id);
      });
    });
  },
};

/* ---------- Result ---------- */
const OPENNESS_TEXT = {
  high: "You're up for a surprise, so we've thrown in a proper wildcard. Lots of good careers start by accident.",
  some: "We've added one wildcard: something you might not have thought of.",
  low: "We've kept your wildcard close to your answers.",
};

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
    if (!state.profile) updateProfile();
    const p = state.profile;
    const types = data.quiz.types;
    const ranked = Object.entries(p.holland).sort((a, b) => b[1] - a[1]);
    const top = ranked.slice(0, 2).map(([k]) => k);
    // "The Organiser" → "an Organiser", "The Maker" → "a Maker"
    const bare = (k) => types[k].name.replace(/^The /, '');
    const withArticle = (k) => (/^[AEIOU]/.test(bare(k)) ? 'an ' : 'a ') + bare(k);

    const values = p.values.map((id) => data.quiz.values[id]).filter(Boolean);
    const strengths = p.strengths.map((id) => data.quiz.strengths[id]).filter(Boolean);
    const dreamWords = p.dream ? (p.dream.text || (p.dreamMatch && p.dreamMatch.label) || '') : '';
    const dreamPaths = p.dreamPaths.map(getPath).filter(Boolean);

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

        ${p.roleModel ? `
        <div class="card">
          <h2>Who you looked up to</h2>
          <p>Growing up, you looked up to ${esc(p.roleModel.theme)}. The people we admire often say something about who we want to be at work.</p>
        </div>` : ''}

        ${values.length ? `
        <div class="card">
          <h2>What matters to you</h2>
          <div class="job-grid">${values.map((v) => `<span class="job-chip result-chip"><span aria-hidden="true">${v.emoji}</span>${esc(v.label)}</span>`).join('')}</div>
          <p class="muted small" style="margin-top:12px">We've put jobs that offer this higher up your list.</p>
        </div>` : ''}

        ${strengths.length ? `
        <div class="card">
          <h2>What you're already good at</h2>
          <ul class="strength-list">
            ${strengths.map((s) => `<li><span class="strength-list__emoji" aria-hidden="true">${s.emoji}</span><span><strong>${esc(s.label)}</strong><br><span class="muted small">${esc(s.where)}</span></span></li>`).join('')}
          </ul>
        </div>` : ''}

        ${p.dream ? `
        <div class="card">
          <h2>Your dream</h2>
          <p class="dream-quote">“${esc(dreamWords)}”</p>
          ${dreamPaths.length
            ? `<p>${esc(p.dreamMatch.note)}</p>${p.dreamMatch.keepGoing ? `<p>${esc(p.dreamMatch.keepGoing)}</p>` : ''}<p class="muted small">Look out for “Linked to your dream” on your options.</p>`
            : `<p>That's a big one, and worth holding on to. We haven't got a route for it in here yet, but a careers adviser can help you find a real way in.</p>`}
        </div>` : ''}

        <div class="card">
          <h2>Your full mix</h2>
          <ul class="type-bars">
            ${ranked.map(([k, v]) => `
              <li><span>${esc(types[k].plain)}</span>
                <span class="bar" role="img" aria-label="${esc(types[k].plain)}: ${Math.round(v * 100)} out of 100"><span class="c-${types[k].colour}" style="width:${Math.max(4, Math.round(v * 100))}%"></span></span>
              </li>`).join('')}
          </ul>
          <p class="muted small" style="margin-top:12px">${esc(OPENNESS_TEXT[p.openness] || OPENNESS_TEXT.some)}</p>
          <p class="source">Built on Holland's six interest types (sometimes called RIASEC), with ideas from work values, strengths-based guidance, Savickas's career construction theory and Krumboltz's planned happenstance. It's a starting point, not a box you have to fit in.</p>
        </div>

        <div class="actions">
          <button class="btn btn--primary btn--block" type="button" id="go">Show me what's out there</button>
        </div>
      </div>`;
    el.querySelector('#go').addEventListener('click', () => app.go('options'));
  },
};
