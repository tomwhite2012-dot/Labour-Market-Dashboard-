/* =====================================================================
   nav.js — the floating "Talk to Nav" button and its panel
   ---------------------------------------------------------------------
   Nav will be a voice and text AI adviser, added in a later stage.
   For now the panel just says "coming soon".

   HOW NAV WILL PLUG IN LATER
   getNavContext() below already gathers everything Nav would need to
   pick up the conversation: which screen the user is on, their answers
   and the path they're looking at. When Nav is built, openNav() can pass
   that object to the adviser (for example as the opening message to an
   AI service called from a small server, never with keys in this code).
   Nothing in the context identifies the person: no name, no full postcode.
   ===================================================================== */

import { state } from './state.js?v=20261217a';
import { getPath } from './data.js?v=20261217a';

// Updated by the router every time the screen changes
const current = { route: 'welcome', title: 'Welcome' };

export function setCurrentScreen(route, title) {
  current.route = route;
  current.title = title;
}

/** A plain snapshot of where the user is and what they've told us. */
export function getNavContext() {
  const selected = state.selectedPathId ? getPath(state.selectedPathId) : null;
  return {
    screen: { route: current.route, title: current.title },
    entry: state.entry,
    answers: {
      postcodeArea: state.answers.postcode,               // e.g. "ME14", never the full postcode
      nearestTown: state.answers.place ? state.answers.place.town : null,
      qualifications: state.answers.quals,
      drives: state.answers.drive,
      whatSuits: state.answers.suits,
    },
    jobTyped: state.jobQuery || null,
    interests: state.holland,                               // Holland scores from the quiz
    values: state.profile ? state.profile.values : [],      // what matters to them in a job
    strengths: state.profile ? state.profile.strengths : [],
    roleModel: state.profile && state.profile.roleModel ? state.profile.roleModel.theme : null,
    dream: state.profile && state.profile.dream ? state.profile.dream.text || state.profile.dream.chip : null,
    wildcard: state.profile ? state.profile.openness : null, // how open they are to a surprise
    optionsShown: state.matches.map((m) => ({ pathId: m.pathId, route: m.routeKey })),
    surprise: state.surprise,
    lookingAt: selected ? { pathId: selected.id, title: selected.title, soc2020: selected.soc2020.code, route: state.selectedRouteKey } : null,
  };
}

/* ---------- The panel ---------- */

let lastFocus = null;

export function initNav() {
  const btn = document.getElementById('navBtn');
  const panel = document.getElementById('navPanel');
  const backdrop = document.getElementById('navBackdrop');
  const closeBtn = document.getElementById('navClose');

  function open() {
    lastFocus = document.activeElement;
    panel.hidden = false;
    backdrop.hidden = false;
    btn.setAttribute('aria-expanded', 'true');
    closeBtn.focus();
    // Later: startNavConversation(getNavContext());
    document.dispatchEvent(new CustomEvent('nav:open', { detail: getNavContext() }));
  }
  function close() {
    panel.hidden = true;
    backdrop.hidden = true;
    btn.setAttribute('aria-expanded', 'false');
    if (lastFocus) lastFocus.focus();
  }

  btn.setAttribute('aria-expanded', 'false');
  btn.addEventListener('click', open);
  closeBtn.addEventListener('click', close);
  backdrop.addEventListener('click', close);
  // Escape closes; Tab stays inside the panel while it's open
  panel.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') close();
    if (e.key === 'Tab') { e.preventDefault(); closeBtn.focus(); }
  });

  // Handy for developers: type YourNextMove.getNavContext() in the browser console
  window.YourNextMove = { getNavContext };
}
