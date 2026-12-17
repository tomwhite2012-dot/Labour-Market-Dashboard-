/* =====================================================================
   app.js — starts the app and moves between screens
   ---------------------------------------------------------------------
   Each screen has an address after the # in the URL, e.g.
     #/welcome  #/q/postcode  #/quiz/3  #/options  #/path/plumber
   Using the URL means the phone's own back button works too.

   Every screen file (in js/screens/) exports an object with:
     title(params)    — the page title, also read out by screen readers
     progress(params) — 0 to 1 for the bar at the top, or null to hide it
     guard(params)    — return an address to redirect to if the screen
                        can't be shown yet (e.g. after a page refresh)
     render(el, params, app) — draws the screen into el
   ===================================================================== */

import { loadData } from './data.js?v=20261217a';
import { initNav, setCurrentScreen } from './nav.js?v=20261217a';
import { announce, prefersReducedMotion } from './ui.js?v=20261217a';

import welcome from './screens/welcome.js?v=20261217a';
import question from './screens/questions.js?v=20261217a';
import job from './screens/job.js?v=20261217a';
import { quizIntro, quizQuestion, quizResult } from './screens/quiz.js?v=20261217a';
import options from './screens/options.js?v=20261217a';
import detail from './screens/detail.js?v=20261217a';
import story from './screens/story.js?v=20261217a';
import end from './screens/end.js?v=20261217a';

// Address patterns → screen. The bit in brackets becomes params[0].
const routes = [
  [/^welcome$/, welcome],
  [/^q\/(postcode|quals|drive|suits)$/, question],
  [/^job$/, job],
  [/^quiz$/, quizIntro],
  [/^quiz\/(\d+)$/, quizQuestion],
  [/^you$/, quizResult],
  [/^options$/, options],
  [/^path\/([a-z0-9-]+)$/, detail],
  [/^story\/([a-z0-9-]+)$/, story],
  [/^end\/([a-z0-9-]+)$/, end],
];

const screenEl = document.getElementById('screen');
const backBtn = document.getElementById('backBtn');
const progressEl = document.getElementById('progress');

// The addresses visited this session, so we know if a move is "forward" or "back"
const visited = [];

/* ---------- Things screens can call ---------- */
const app = {
  /** Go forward to a new screen. */
  go(route) { location.hash = '#/' + route; },
  /** Swap the current screen without adding a history step. */
  replace(route) { visited.pop(); history.replaceState(null, '', '#/' + route); render(); },
  /** Go back one screen (or to the start if there's nowhere to go back to). */
  back() {
    if (visited.length > 1) history.back();
    else app.replace('welcome');
  },
};

function currentRoute() {
  return location.hash.replace(/^#\/?/, '') || 'welcome';
}

/* ---------- Draw the current screen ---------- */
function render() {
  const route = currentRoute();
  let match = null;
  for (const [pattern, screen] of routes) {
    const m = route.match(pattern);
    if (m) { match = { screen, params: m.slice(1) }; break; }
  }
  if (!match) return app.replace('welcome');

  const { screen, params } = match;

  // Some screens need earlier answers. If they're missing (say, after a refresh), go back to the start.
  const redirect = screen.guard ? screen.guard(params) : null;
  if (redirect && redirect !== route) return app.replace(redirect);

  // Work out direction for the slide animation
  let direction = 'fwd';
  if (visited.length > 1 && visited[visited.length - 2] === route) {
    visited.pop();
    direction = 'back';
  } else if (visited[visited.length - 1] !== route) {
    visited.push(route);
  }

  // Top bar: back button and progress bar
  backBtn.hidden = route === 'welcome';
  const progress = screen.progress ? screen.progress(params) : null;
  progressEl.classList.toggle('is-on', progress !== null);
  progressEl.firstElementChild.style.width = `${Math.round((progress || 0) * 100)}%`;

  // Draw it
  document.body.classList.remove('is-story');
  screenEl.className = 'screen';
  screenEl.innerHTML = '';
  window.scrollTo(0, 0);
  screen.render(screenEl, params, app);

  if (!prefersReducedMotion()) {
    void screenEl.offsetWidth; // restart the animation
    screenEl.classList.add(direction === 'back' ? 'anim-back' : 'anim-fwd');
  }

  // Title, focus and screen reader announcement
  const title = screen.title ? screen.title(params) : 'Your Next Move';
  document.title = `${title} · Your Next Move`;
  setCurrentScreen(route, title);
  const heading = screenEl.querySelector('h1');
  if (heading) {
    heading.setAttribute('tabindex', '-1');
    heading.focus({ preventScroll: true });
  }
  announce(title);
}

/* ---------- Start ---------- */
async function start() {
  initNav();
  backBtn.addEventListener('click', () => app.back());
  try {
    await loadData();
  } catch (err) {
    screenEl.innerHTML = `<div class="card"><h1>Sorry, something didn't load</h1>
      <p class="muted">Check your connection and try again. (If you're running this on your own computer, open it through a local web server; see the README.)</p>
      <button class="btn btn--primary" type="button" onclick="location.reload()">Try again</button></div>`;
    console.error(err);
    return;
  }
  // Always begin at the welcome screen: answers live in memory only, so a refresh starts fresh
  if (currentRoute() !== 'welcome') history.replaceState(null, '', '#/welcome');
  window.addEventListener('hashchange', render);
  render();
}

start();
