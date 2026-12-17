/* =====================================================================
   data.js — loads the JSON files in /data and offers small helpers
   ---------------------------------------------------------------------
   To swap in real data later, keep the same field names in the JSON
   files and nothing in the app needs to change. See README.md.
   ===================================================================== */

export const data = {
  paths: [],      // data/paths.json   — the careers paths (one per SOC 2020 occupation)
  places: null,   // data/places.json  — Kent postcode districts and towns
  quiz: null,     // data/quiz.json    — the "Find out about you" quiz
  pay: null,      // data/pay-rates.json — legal minimum wage rates (real)
  sources: null,  // data/sources.json — named data sources and links
};

/** Fetch all data files at once. Called once when the app starts. */
export async function loadData() {
  const files = ['paths', 'places', 'quiz', 'pay-rates', 'sources'];
  const results = await Promise.all(
    files.map((name) =>
      fetch(`data/${name}.json?v=20261217a`).then((res) => {
        if (!res.ok) throw new Error(`Could not load data/${name}.json`);
        return res.json();
      })
    )
  );
  data.paths = results[0].paths;
  data.places = results[1];
  data.quiz = results[2];
  data.pay = results[3];
  data.sources = results[4].sources;
}

/** Find a path by its id, e.g. "plumber". */
export function getPath(id) {
  return data.paths.find((p) => p.id === id) || null;
}

/** Find a named data source by id, e.g. "ons-ashe". */
export function getSource(id) {
  return (data.sources && data.sources[id]) || null;
}

/* ---------- Postcodes ---------- */

/**
 * Tidy what the user typed and pull out the "outward code" (first half).
 * Accepts "me14", "ME14 5AB", "me145ab" and returns "ME14".
 * Returns null if it doesn't look like a postcode at all.
 */
export function parseOutwardCode(input) {
  const clean = String(input || '').toUpperCase().replace(/[^A-Z0-9 ]/g, '').trim();
  if (!clean) return null;
  let outward = clean.split(/\s+/)[0];
  // Full postcode typed without a space (e.g. ME145AB): the last 3 characters are the second half
  if (!clean.includes(' ') && outward.length >= 5 && /\d[A-Z]{2}$/.test(outward)) {
    outward = outward.slice(0, -3);
  }
  // UK outward code pattern: 1-2 letters, a digit, then optionally a letter or digit
  return /^[A-Z]{1,2}\d[A-Z\d]?$/.test(outward) ? outward : null;
}

/**
 * Look up an outward code.
 * Returns { status: 'kent', place } | { status: 'outside', area } | { status: 'unknown' }
 */
export function lookupPostcode(outward) {
  const p = data.places;
  if (p.districts[outward]) {
    const d = p.districts[outward];
    const town = p.towns[d.town];
    return { status: 'kent', place: { postcode: outward, town: d.town, district: d.district, lat: town.lat, lng: town.lng, inKent: true } };
  }
  // Known districts just outside Kent (e.g. DA7 is Bexley, TN34 is Hastings)
  if (p.outside[outward]) return { status: 'outside', area: p.outside[outward] };
  // Otherwise work out the postcode area letters (e.g. "SE" from "SE10")
  const letters = outward.match(/^[A-Z]+/)[0];
  // A Kent postcode area (ME, CT, TN, DA, BR) but a district we don't list, e.g. ME99
  if (p.kentAreas.includes(letters)) return { status: 'unknown' };
  if (p.areaNames[letters]) return { status: 'outside', area: p.areaNames[letters] };
  return { status: 'unknown' };
}

/** A stand-in "place" when someone skips the postcode or lives outside Kent: central Kent (Maidstone). */
export function defaultPlace() {
  const t = data.places.towns[data.places.defaultTown];
  return { postcode: null, town: data.places.defaultTown, district: 'Kent', lat: t.lat, lng: t.lng, inKent: false };
}

/* ---------- Distance ---------- */

/** Straight-line distance in miles between two points (haversine formula). */
export function milesBetween(a, b) {
  const R = 3958.8; // Earth's radius in miles
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/**
 * For a route (apprenticeship, college or job), find the nearest town
 * it's offered in, from the user's place.
 * Roads aren't straight, so we multiply by 1.3 to give a fairer "travel" distance.
 */
export function nearestLocation(route, place) {
  let best = null;
  for (const townName of route.locations) {
    const town = data.places.towns[townName];
    if (!town) continue;
    const miles = place ? milesBetween(place, town) * 1.3 : null;
    if (!best || (miles !== null && miles < best.miles)) best = { town: townName, miles };
  }
  return best;
}

/** Friendly distance text, e.g. "Under 2 miles" or "About 14 miles". */
export function distanceText(miles) {
  if (miles === null || miles === undefined) return 'Across Kent';
  if (miles < 2) return 'Under 2 miles';
  return `About ${Math.round(miles)} miles`;
}

/* ---------- Money ---------- */

/** £24,500 style formatting. */
export function money(n) {
  return '£' + Math.round(n).toLocaleString('en-GB');
}
/** £24.5k style for small spaces. */
export function moneyShort(n) {
  const k = n / 1000;
  return '£' + (k >= 100 ? Math.round(k) : Math.round(k * 10) / 10) + 'k';
}
/** £8.00 an hour style. */
export function hourly(n) {
  return '£' + n.toFixed(2);
}
/** An hourly rate as a rough full-time yearly figure (37.5 hours x 52 weeks). */
export function yearlyFromHourly(h) {
  return h * 37.5 * 52;
}

/* ---------- Safety ---------- */

/** Escape text before putting it into HTML, so typed input can't break the page. */
export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
