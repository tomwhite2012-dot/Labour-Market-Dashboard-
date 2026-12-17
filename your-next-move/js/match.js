/* =====================================================================
   match.js — works out which paths to show, and the figures for each
   ---------------------------------------------------------------------
   The matching is deliberately simple and easy to tweak. Each path gets
   a score out of 1 made up of:
     50%  how well its interest types match the user's (quiz or chosen job)
     10%  how well what it offers matches what matters to them (quiz values)
     20%  whether its route fits "what suits you right now"
     10%  whether their qualifications meet the usual entry requirements
     10%  how easy it is to get to (distance, and whether they drive)
   Paths linked to the dream they typed get a small extra boost, and at
   least one of them is always shown. Change WEIGHTS to rebalance.
   ===================================================================== */

import { state } from './state.js?v=20261217a';
import { data, getPath, nearestLocation, yearlyFromHourly } from './data.js?v=20261217a';

const WEIGHTS = { interest: 0.5, values: 0.1, route: 0.2, quals: 0.1, reach: 0.1 };
const DREAM_BOOST = 0.15;

// Which kind of route to show first for each answer to "What suits you right now?"
export const ROUTE_ORDER = {
  earn: ['job', 'apprenticeship', 'college'],        // apprenticeships are paid too, so they come second
  earnlearn: ['apprenticeship', 'job', 'college'],
  learn: ['college', 'apprenticeship', 'job'],
};

export const ROUTE_LABELS = {
  apprenticeship: 'Apprenticeship',
  college: 'College course',
  job: 'Entry-level job',
};

// Qualifications answer → a rough level we can compare with entry requirements
// 0 = none, 1 = some GCSEs, 2 = GCSEs incl. English and maths, 3 = A levels or equivalent
const QUAL_LEVEL = { none: 0, some: 1, gcse_em: 2, alevel: 3, other: 1 };
export function userQualLevel() {
  return QUAL_LEVEL[state.answers.quals] ?? 0;
}

/* ---------- Quiz scoring ---------- */

/** The paths linked to what someone typed or tapped for their dream. */
export function dreamLinks(dreamAnswer) {
  if (!dreamAnswer) return { matched: null, paths: [] };
  // Lower case, punctuation turned into spaces, so "Influencer!!" still matches "influencer"
  const clean = (t) => ` ${String(t || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()} `;
  const text = clean(dreamAnswer.text);
  const byChip = data.quiz.dreams.find((d) => d.id === dreamAnswer.chip);
  const byWords = data.quiz.dreams.find((d) => d.words.some((w) => {
    const word = clean(w).trim();
    return text.includes(` ${word} `) || text.includes(` ${word}s `);
  }));
  const matched = byWords || byChip || null;
  return { matched, paths: matched ? matched.paths : [] };
}

/**
 * Turn quiz answers into a profile:
 *   holland   0–1 score for each Holland type (from the scenario and role-model questions)
 *   values    what matters to them, e.g. ['money', 'team']
 *   strengths what they're already good at
 *   roleModel the role-model option they picked (Savickas)
 *   dream     { text, chip } and the paths linked to it
 *   openness  'high' | 'some' | 'low' (Krumboltz): how far the wildcard can stray
 */
export function scoreProfile(answers) {
  const raw = { R: 0, I: 0, A: 0, S: 0, E: 0, C: 0 };
  const mains = { R: 0, I: 0, A: 0, S: 0, E: 0, C: 0 };
  const lastMain = { R: -1, I: -1, A: -1, S: -1, E: -1, C: -1 };
  const profile = { holland: null, values: [], strengths: [], roleModel: null, dream: null, dreamPaths: [], dreamMatch: null, openness: 'some' };

  data.quiz.questions.forEach((q, i) => {
    const a = answers[i];
    if (a === undefined || a === null) return;
    if (q.kind === 'holland' || q.kind === 'rolemodel') {
      const opt = q.options.find((o) => o.id === a);
      if (!opt) return;
      opt.types.forEach((t, n) => {
        raw[t] += n === 0 ? 2 : 1;
        if (n === 0) { mains[t] += 1; lastMain[t] = i; }
      });
      if (q.kind === 'rolemodel') profile.roleModel = opt;
    } else if (q.kind === 'values') {
      profile.values = Array.isArray(a) ? a.slice() : [];
    } else if (q.kind === 'strengths') {
      profile.strengths = Array.isArray(a) ? a.slice() : [];
    } else if (q.kind === 'dream') {
      if (a.text || a.chip) {
        profile.dream = { text: a.text || '', chip: a.chip || null };
        const links = dreamLinks(profile.dream);
        profile.dreamMatch = links.matched;
        profile.dreamPaths = links.paths;
      }
    } else if (q.kind === 'openness') {
      profile.openness = a;
    }
  });

  // Ties are broken fairly, never by the order of the letters: first by how
  // often a type was the main answer, then by which was picked most recently.
  const keyed = {};
  for (const t in raw) keyed[t] = raw[t] + mains[t] * 0.01 + (lastMain[t] + 1) * 0.0001;
  const max = Math.max(...Object.values(keyed), 1);
  const holland = {};
  for (const t in keyed) holland[t] = Math.round((keyed[t] / max) * 1000) / 1000;
  profile.holland = holland;
  return profile;
}

/** Kept for anything that only needs the interest scores. */
export function scoreHolland(answers) {
  return scoreProfile(answers).holland;
}

/** A path's own interest mix, scaled so its strongest type = 1. */
function pathProfile(path) {
  const max = Math.max(...Object.values(path.holland));
  const out = { R: 0, I: 0, A: 0, S: 0, E: 0, C: 0 };
  for (const k in path.holland) out[k] = path.holland[k] / max;
  return out;
}

/** How well a user's interests fit a path (0–1). */
function interestFit(user, path) {
  const p = pathProfile(path);
  let dot = 0, total = 0;
  for (const k in p) { dot += (user[k] || 0) * p[k]; total += p[k]; }
  return total ? dot / total : 0;
}

/* ---------- Routes, reach and pay ---------- */

/** Pick the best route for this path given what suits the user. */
export function pickRoute(path, suits = state.answers.suits) {
  const order = ROUTE_ORDER[suits] || ROUTE_ORDER.earnlearn;
  return order.find((k) => path.routes[k]) || Object.keys(path.routes)[0];
}

/** Nearest town where this route is offered, and roughly how far. */
export function reach(path, routeKey) {
  const place = state.answers.place;
  // If they skipped the postcode (or are outside Kent), we don't show distances
  const from = place && place.inKent ? place : null;
  return nearestLocation(path.routes[routeKey], from);
}

/** Starting pay for a route. Apprentice and minimum wage rates are real (GOV.UK). */
export function startPay(path, routeKey) {
  const route = path.routes[routeKey];
  const rates = data.pay.rates;
  if (routeKey === 'apprenticeship') {
    const h = rates.apprentice.hourly;
    return { kind: 'paid', hourly: h, yearly: yearlyFromHourly(h), real: true, note: 'legal minimum for a first-year apprentice' };
  }
  if (routeKey === 'job') {
    const h = Math.max(route.startHourly || 0, rates.age21plus.hourly);
    return { kind: 'paid', hourly: h, yearly: yearlyFromHourly(h), real: !route.startHourly, note: route.startHourly ? 'typical starting rate' : 'legal minimum if you are 21 or over' };
  }
  return { kind: 'study', real: true, note: 'often free if you are 19 to 23 and it is your first full Level 2 or 3' };
}

export const FUTURE_LABELS = { 3: 'Looks strong', 2: 'Looks steady', 1: 'Worth keeping an eye on' };

/* ---------- Matching ---------- */

function scorePath(user, path) {
  const routeKey = pickRoute(path);
  const order = ROUTE_ORDER[state.answers.suits] || ROUTE_ORDER.earnlearn;
  const routeFit = [1, 0.6, 0.2][order.indexOf(routeKey)] ?? 0.2;

  const gap = path.routes[routeKey].entryLevel - userQualLevel();
  const qualsFit = gap <= 0 ? 1 : gap === 1 ? 0.6 : 0.3;

  const r = reach(path, routeKey);
  let reachFit = 1;
  if (r && r.miles !== null && r.miles > 8) {
    const drive = state.answers.drive;
    if (r.miles <= 15) reachFit = drive === 'yes' ? 1 : drive === 'learning' ? 0.8 : 0.6;
    else reachFit = drive === 'yes' ? 0.8 : drive === 'learning' ? 0.5 : 0.3;
  }

  const interest = interestFit(user, path);

  // What matters to them (from the quiz). No answer counts as neutral.
  const wanted = (state.profile && state.profile.values) || [];
  const valuesFit = wanted.length ? wanted.filter((v) => (path.values || []).includes(v)).length / wanted.length : 0.5;

  const dream = Boolean(state.profile && state.profile.dreamPaths.includes(path.id));

  const score = WEIGHTS.interest * interest + WEIGHTS.values * valuesFit + WEIGHTS.route * routeFit
    + WEIGHTS.quals * qualsFit + WEIGHTS.reach * reachFit + (dream ? DREAM_BOOST : 0);
  return { pathId: path.id, routeKey, score, interest, dream };
}

/** The user's interest mix: from the quiz, or (for the "I know" route) from the job they picked. */
function userProfile() {
  if (state.holland) return state.holland;
  const chosen = getPath(state.chosenPathId);
  return chosen ? pathProfile(chosen) : { R: 1, I: 1, A: 1, S: 1, E: 1, C: 1 };
}

/** Work out the cards for the options screen and store them in state. */
export function buildMatches() {
  const user = userProfile();
  const scored = data.paths.map((p) => scorePath(user, p)).sort((a, b) => b.score - a.score);

  let picks;
  if (state.entry === 'know' && state.chosenPathId) {
    // Their chosen job first, then the two closest relatives
    const chosen = scored.find((s) => s.pathId === state.chosenPathId);
    picks = [{ ...chosen, reason: 'Your pick' }, ...scored.filter((s) => s !== chosen).slice(0, 2).map((s) => ({ ...s, reason: 'Uses similar skills' }))];
  } else {
    picks = scored.slice(0, 4);
    // Always show at least one real way in to their dream, if we have one
    if (!picks.some((s) => s.dream)) {
      const bestDream = scored.find((s) => s.dream);
      if (bestDream) picks = [...picks.slice(0, 3), bestDream];
    }
    picks = picks.map((s, i) => ({ ...s, reason: s.dream ? 'Linked to your dream' : i === 0 ? 'Top match' : s.interest > 0.6 ? 'Strong match' : 'Good match' }));
  }

  // Surprise (Krumboltz's planned happenstance): something they might not have thought of.
  // How far it strays depends on how open they said they were to a wildcard.
  const openness = (state.profile && state.profile.openness) || 'some';
  const topTypes = Object.entries(user).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([k]) => k);
  const pickedIds = picks.map((p) => p.pathId);
  const candidates = scored.filter((s) => {
    if (pickedIds.includes(s.pathId)) return false;
    const path = getPath(s.pathId);
    const pathTop = Object.entries(path.holland).sort((a, b) => b[1] - a[1])[0][0];
    // 'low': stay within their top two types; otherwise go outside them
    return openness === 'low' ? topTypes.includes(pathTop) : !topTypes.includes(pathTop);
  });
  // 'high' draws from the whole wider pool; 'some' and 'low' from the closest few
  const poolSize = openness === 'high' ? candidates.length : 5;
  const pool = candidates.length ? candidates.slice(0, poolSize) : scored.filter((s) => !pickedIds.includes(s.pathId));
  const surprise = pool[Math.floor(Math.random() * pool.length)];

  state.matches = picks;
  state.surprise = { pathId: surprise.pathId, routeKey: surprise.routeKey };
  return { picks, surprise: state.surprise };
}
