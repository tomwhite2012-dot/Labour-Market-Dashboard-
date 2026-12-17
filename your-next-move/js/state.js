/* =====================================================================
   state.js — everything the user has told us, kept in memory only
   ---------------------------------------------------------------------
   Nothing here is saved to cookies, localStorage or a server. If the
   user refreshes or closes the tab, it is gone. That is deliberate:
   the tool is anonymous.
   ===================================================================== */

export const state = {
  // Which door they came in through on the welcome screen:
  // 'know'    = "I know what I want to do, but not how to get there"
  // 'explore' = "I don't know yet. Show me ideas"
  entry: null,

  // Quick questions
  answers: {
    postcode: null,   // outward code only, e.g. "ME14" (or null if skipped)
    place: null,      // looked up from data/places.json: { town, district, lat, lng, inKent }
    quals: null,      // 'none' | 'some' | 'gcse_em' | 'alevel' | 'other'
    drive: null,      // 'yes' | 'no' | 'learning'
    suits: null,      // 'earn' | 'earnlearn' | 'learn'
  },

  // "I know" route: what they typed and which path they picked
  jobQuery: '',
  chosenPathId: null,

  // "Don't know" route: one answer per quiz question. Usually an option id;
  // a list of ids for pick-several questions; { chip, text } for the dream
  quizAnswers: [],
  // Interest scores worked out from the quiz, by Holland type letter
  // R practical, I investigative, A creative, S helping, E leading/selling, C organising
  holland: null,
  // Everything else the quiz found out: values, strengths, role model, dream and
  // how open they are to a wildcard (see scoreProfile in match.js)
  profile: null,

  // What we showed on the options screen (so Nav can talk about them later)
  matches: [],        // [{ pathId, routeKey, score }]
  surprise: null,     // { pathId, routeKey }
  matchKey: null,     // a fingerprint of the answers the matches were worked out from

  // The path they're looking at right now
  selectedPathId: null,
  selectedRouteKey: null,
};

/** Start again from scratch (used by "Start again" on the end card). */
export function resetState() {
  state.entry = null;
  state.answers = { postcode: null, place: null, quals: null, drive: null, suits: null };
  state.jobQuery = '';
  state.chosenPathId = null;
  state.quizAnswers = [];
  state.holland = null;
  state.profile = null;
  state.matches = [];
  state.surprise = null;
  state.matchKey = null;
  state.selectedPathId = null;
  state.selectedRouteKey = null;
}

/** True once the four quick questions have been answered. */
export function quickQuestionsDone() {
  const a = state.answers;
  return Boolean(a.place && a.quals && a.drive && a.suits);
}
