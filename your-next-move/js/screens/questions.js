/* =====================================================================
   Screen 2 — Quick questions (one per screen, chat style)
   ---------------------------------------------------------------------
   postcode → quals → drive → suits
   To change a question's wording or answers, edit QUESTIONS below.
   ===================================================================== */

import { state } from '../state.js';
import { esc, parseOutwardCode, lookupPostcode, defaultPlace } from '../data.js';
import { pause, announce, prefersReducedMotion, icons } from '../ui.js';

const ORDER = ['postcode', 'quals', 'drive', 'suits'];

// The tap-to-answer questions. (The postcode question is drawn separately below.)
const QUESTIONS = {
  quals: {
    ask: 'What qualifications have you got so far?',
    sub: "No judgement. Loads of people start from scratch, and there are routes in for everyone.",
    options: [
      { id: 'none', colour: 'lime', emoji: '🌱', label: 'None yet' },
      { id: 'some', colour: 'sky', emoji: '📘', label: 'Some GCSEs', hint: 'But not English and maths at grade 4 (C) or above' },
      { id: 'gcse_em', colour: 'mint', emoji: '✅', label: 'GCSEs including English and maths', hint: 'Grade 4 (C) or above' },
      { id: 'alevel', colour: 'violet', emoji: '🎓', label: 'A levels or equivalent', hint: 'Like a BTEC, T level or Level 3 diploma' },
      { id: 'other', colour: 'yellow', emoji: '🤔', label: 'Something else, or not sure', hint: 'Including qualifications from another country' },
    ],
  },
  drive: {
    ask: 'Do you drive?',
    layout: 'row',   // three big tiles side by side
    sub: "This helps us work out what's easy for you to get to.",
    options: [
      { id: 'yes', colour: 'lime', emoji: '🚗', label: 'Yes', hint: 'I can drive', reply: 'Yes, I can drive' },
      { id: 'no', colour: 'sky', emoji: '🚌', label: 'No', hint: 'Bus, train or walking', reply: 'No, I get the bus, train or walk' },
      { id: 'learning', colour: 'yellow', emoji: '🔰', label: 'Learning', hint: "I'm having lessons", reply: "I'm learning" },
    ],
  },
  suits: {
    ask: 'What suits you right now?',
    layout: 'tiles', // big stacked tiles
    sub: "There's no wrong answer, and you can always change your mind later.",
    options: [
      { id: 'earn', colour: 'lime', emoji: '💷', label: 'Earn money now', hint: 'Get a job and start getting paid' },
      { id: 'earnlearn', colour: 'pink', emoji: '🛠️', label: 'Earn while I learn', hint: 'An apprenticeship: a real, paid job with training built in' },
      { id: 'learn', colour: 'sky', emoji: '📚', label: 'Learn first', hint: 'A college course to build skills, then find a job' },
    ],
  },
};

/** Where to go after a question. */
function nextRoute(key) {
  const i = ORDER.indexOf(key);
  if (i < ORDER.length - 1) return 'q/' + ORDER[i + 1];
  return state.entry === 'know' ? 'job' : 'quiz';
}

/** A message from the app (left side, with avatar). */
function botBubble(html, extraClass = '') {
  return `<div class="chat__row"><span class="chat__avatar" aria-hidden="true">↗</span><div class="bubble bubble--bot ${extraClass}">${html}</div></div>`;
}

export default {
  title: ([key]) => (key === 'postcode' ? 'Your postcode' : QUESTIONS[key].ask),
  progress: ([key]) => (ORDER.indexOf(key) + 1) * 0.1,
  guard: ([key]) => {
    if (!state.entry) return 'welcome';
    // Don't let people skip ahead past an unanswered question
    const i = ORDER.indexOf(key);
    for (let j = 0; j < i; j++) {
      const k = ORDER[j];
      if (k === 'postcode' ? !state.answers.place : !state.answers[k]) return 'q/' + k;
    }
    return null;
  },

  render(el, [key], app) {
    if (key === 'postcode') return renderPostcode(el, app);
    const q = QUESTIONS[key];
    const step = ORDER.indexOf(key) + 1;

    el.innerHTML = `
      <div class="screen__body">
        <span class="eyebrow">Question ${step} of ${ORDER.length}</span>
        <h1 class="visually-hidden">${esc(q.ask)}</h1>
        <div class="chat" id="chat">
          ${botBubble(`<strong>${esc(q.ask)}</strong>`)}
          ${q.sub ? botBubble(esc(q.sub), 'bubble--sub') : ''}
        </div>
        <div class="answers${q.layout ? ` answers--${q.layout}` : ''}" role="group" aria-label="${esc(q.ask)}">
          ${q.options.map((o, i) => `
            <button class="answer" type="button" data-id="${o.id}" aria-pressed="${state.answers[key] === o.id}" style="animation-delay:${120 + i * 50}ms;--c:var(--${o.colour || 'lime'})">
              <span class="answer__emoji" aria-hidden="true">${o.emoji}</span>
              <span>${esc(o.label)}${o.hint ? `<span class="answer__hint">${esc(o.hint)}</span>` : ''}</span>
            </button>`).join('')}
        </div>
      </div>`;

    const chat = el.querySelector('#chat');
    let busy = false;
    el.querySelectorAll('.answer').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (busy) return;
        busy = true;
        const option = q.options.find((o) => o.id === btn.dataset.id);
        state.answers[key] = option.id;
        el.querySelectorAll('.answer').forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
        // Show their answer as a message bubble, like a chat
        chat.insertAdjacentHTML('beforeend', `<div class="bubble bubble--me">${esc(option.reply || option.label)}</div>`);
        await pause(550);
        app.go(nextRoute(key));
      });
    });
  },
};

/* ---------- The postcode question ---------- */
function renderPostcode(el, app) {
  const prev = state.answers.postcode || '';
  el.innerHTML = `
    <div class="screen__body">
      <span class="eyebrow">Question 1 of ${ORDER.length}</span>
      <h1 class="visually-hidden">What's the first half of your postcode?</h1>
      <div class="chat" id="chat">
        ${botBubble(`<strong>First up: what's the first half of your postcode?</strong>`)}
        ${botBubble("Like ME14 or CT1. It's just so we can find the best options near you. We don't save it.", 'bubble--sub')}
      </div>

      <form class="composer" id="pcForm" novalidate>
        <label for="pc" class="visually-hidden">First half of your postcode</label>
        <input id="pc" name="pc" type="text" inputmode="text" autocomplete="off" autocapitalize="characters"
               spellcheck="false" maxlength="8" placeholder="e.g. ME14" value="${esc(prev)}" aria-describedby="pcMsg">
        <button class="btn btn--primary" type="submit" aria-label="Next">${icons.arrowRight}</button>
      </form>
      <div id="pcMsg" aria-live="polite"></div>

      <div class="actions" id="skipRow" style="margin-top:auto">
        <button class="text-link" type="button" id="skipPc">I'd rather not say. Show me options across Kent</button>
      </div>
    </div>`;

  const input = el.querySelector('#pc');
  const msg = el.querySelector('#pcMsg');
  const chat = el.querySelector('#chat');

  // Don't pop the keyboard up straight away on phones (it hides the question); do on laptops
  if (!('ontouchstart' in window)) setTimeout(() => input.focus(), 350);

  async function accept(place, labelForBubble, reply) {
    state.answers.postcode = place.postcode;
    state.answers.place = place;
    msg.innerHTML = '';
    chat.insertAdjacentHTML('beforeend', `<div class="bubble bubble--me">${esc(labelForBubble)}</div>`);
    if (reply) {
      await pause(300);
      chat.insertAdjacentHTML('beforeend', botBubble(esc(reply)));
      announce(reply);
    }
    await pause(prefersReducedMotion() ? 0 : 900);
    app.go(nextRoute('postcode'));
  }

  el.querySelector('#pcForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const typed = input.value;
    const outward = parseOutwardCode(typed);

    if (!typed.trim()) {
      msg.innerHTML = `<div class="field-msg field-msg--warn">Pop in the first half of your postcode, like ME14. Or tap "I'd rather not say" below.</div>`;
      return input.focus();
    }
    if (!outward) {
      msg.innerHTML = `<div class="field-msg field-msg--warn">Hmm, that doesn't look quite like a postcode. The first half is usually 2 to 4 letters and numbers, like <strong>ME14</strong>, <strong>CT1</strong> or <strong>TN23</strong>.</div>`;
      return input.focus();
    }

    const result = lookupPostcode(outward);
    if (result.status === 'kent') {
      const p = result.place;
      return accept(p, outward, `Nice, that's ${p.town} way. Let's see what's near you.`);
    }

    // Outside Kent, or a code we don't recognise: be kind and offer a way forward
    const text = result.status === 'outside'
      ? `It looks like <strong>${esc(outward)}</strong> is in ${esc(result.area)}. We're only trying this out in Kent for now, so we can't show options near you yet. Sorry about that.`
      : `We couldn't find <strong>${esc(outward)}</strong> in Kent. It might be a typo, or a postcode we don't cover yet.`;
    msg.innerHTML = `<div class="field-msg field-msg--warn">
        <p>${text}</p>
        <p class="muted small">You can still look around with options from across Kent, or try a different postcode.</p>
        <button class="btn btn--primary btn--block" type="button" id="useKent">Show me Kent options anyway</button>
        <button class="text-link" type="button" id="retry" style="display:block;margin:8px auto 0">Try a different postcode</button>
      </div>`;
    el.querySelector('#skipRow').hidden = true; // the message has its own "Kent options" button
    msg.querySelector('#useKent').addEventListener('click', () => accept(defaultPlace(), 'Show me Kent options', null));
    msg.querySelector('#retry').addEventListener('click', () => { msg.innerHTML = ''; el.querySelector('#skipRow').hidden = false; input.select(); input.focus(); });
  });

  el.querySelector('#skipPc').addEventListener('click', () => accept(defaultPlace(), "I'd rather not say", 'No problem. We\'ll show you options from across Kent.'));
}
