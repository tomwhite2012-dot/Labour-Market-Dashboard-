# Your Next Move

**See what's out there, and how to get there.**

A free, anonymous careers tool for 18 to 24-year-olds in England who aren't in education, employment or training (NEET). This is a personal feasibility prototype, piloted in **Kent**, using public data only.

- No logins, no accounts, no cookies, no tracking.
- Nothing the user types is saved or sent anywhere. Answers live in the browser tab's memory and vanish when it closes (or on refresh).
- Plain HTML, CSS and JavaScript. No build step, no backend, no API keys.

---

## Running it

**On GitHub Pages.** In the repository go to *Settings → Pages*, choose *Deploy from a branch*, pick the branch and the `/ (root)` folder, and save. The app is then at
`https://<your-username>.github.io/<repo-name>/your-next-move/`.

**On your own computer.** The app loads its data with `fetch`, which browsers block for files opened directly from disk, so start a tiny local web server first:

```bash
cd your-next-move
python3 -m http.server 8000
# then open http://localhost:8000
```

---

## How it's structured

```
your-next-move/
├── index.html            The single page. Holds the top bar, the Nav button and an empty <main>.
├── css/app.css           The whole design system: colours, type, cards, animations.
├── js/
│   ├── app.js            Starts the app and moves between screens (the "router").
│   ├── state.js          Everything the user has told us, in memory only.
│   ├── data.js           Loads /data/*.json; postcode, distance and money helpers.
│   ├── match.js          Works out which paths to show, and starting pay.
│   ├── nav.js            The "Talk to Nav" button, panel, and getNavContext().
│   ├── ui.js             Small shared bits: "Sample data" label, links, icons, toasts.
│   └── screens/          One file per screen in the journey:
│       ├── welcome.js        1. Welcome, with the two floating entry cards
│       ├── questions.js      2. Quick questions: postcode, qualifications, driving, what suits you
│       ├── quiz.js           3. "Find out about you" quiz and results (the "don't know" route)
│       ├── job.js            3. Pick a job (the "I know" route)
│       ├── options.js        4. Options near you: swipe cards + "Surprise me"
│       ├── detail.js         5. Path detail
│       ├── story.js          6. "Where could this take me?" story cards
│       └── end.js            7. Shareable end card
└── data/
    ├── paths.json        The careers paths (the main thing to edit)
    ├── quiz.json         Quiz questions, the six interest types, work values, strengths and dream links
    ├── places.json       Kent postcode districts and town locations
    ├── pay-rates.json    Minimum wage rates (real, from GOV.UK)
    └── sources.json      The real data sources each field is meant to come from
```

Each screen has its own web address after the `#` (for example `#/q/postcode`, `#/quiz/3`, `#/path/plumber`), so the phone's own back button works. A refresh always goes back to the welcome screen, because nothing is stored.

Every screen file exports the same four things: `title`, `progress` (for the bar at the top), `guard` (sends people back if they skipped a step, e.g. after a refresh) and `render`. To add a screen, copy one and add it to the `routes` list in `js/app.js`.

---

## Editing the data

All content lives in `/data`. Edit the JSON files in any text editor (or on GitHub directly). Keep the field names the same and the app will pick up the changes. To check a file is still valid JSON, paste it into any online JSON validator.

### `paths.json`: one entry per career path

| Field | What it is | Real source it should come from |
|---|---|---|
| `id` | Short name used in web addresses, e.g. `plumber` | – |
| `title`, `cardTitle`, `summary`, `emoji`, `colour` | Display text. `colour` is one of `lime pink sky violet coral yellow mint` | – |
| `soc2020.code` / `.name` | **The join key.** SOC 2020 unit group for the goal job (checked against the ONS SOC 2020 structure) | ONS SOC 2020 |
| `entrySoc2020` | Optional. The starting job when it differs from the goal (e.g. warehouse operative → team leader) | ONS SOC 2020 |
| `keywords` | Words that find this path in the job search | – |
| `holland` | Interest mix, e.g. `{"R":3,"I":1}`. Letters: R practical, I investigative, A creative, S helping, E leading/selling, C organising | Could be mapped from O\*NET interest profiles |
| `values` | What the work tends to offer, from: money, security, freedom, helping, progress, team, variety. Matched against the quiz's "What matters most to you" | Judgement for the prototype; could be mapped from O\*NET work values |
| `routes.apprenticeship / college / job` | Ways in. A path needs at least one | see below |
| `routes.*.standard` | Skills England standard: `reference` (e.g. `ST0303`), `title`, `level`, `url` | **Skills England occupational standards** |
| `routes.*.duration`, `whatItIs`, `hours` | Plain-English description | Skills England standards (duration, overview) |
| `routes.*.entryLevel` | Usual entry level: 0 none, 1 some GCSEs, 2 GCSEs incl. English and maths, 3 A levels | Skills England standards / provider entry requirements |
| `routes.*.provider` | Who to contact. **All current providers are made-up examples** linking to example.org | **Find an apprenticeship Display Advert API** (apprenticeships); course directories (college) |
| `routes.*.locations` | Kent towns where it's offered (must match a town in `places.json`) | Find an apprenticeship API (vacancy locations) |
| `routes.job.startHourly` | Typical starting hourly rate for an entry job (sample) | ONS ASHE (entry occupation), or live job adverts |
| `dayToDay`, `workWith` | What you'd actually do | Skills England standards (duties) |
| `pay.qualifiedAnnual` | Typical full-time yearly pay once qualified, South East | **ONS ASHE Table 15**, region by occupation, median, joined on `soc2020.code` |
| `pay.qualifiedLabel` | Optional wording, e.g. "as a team leader" | – |
| `outlook.rating` | 1 to 3 "future-proof" dots | Worked out from the two fields below |
| `outlook.projectedChange2035` | Expected growth to 2035 | **Skills Imperative 2035** employment projections |
| `outlook.aiExposure` | low / medium / high | **AI exposure score** by occupation (e.g. DfE 2023) |
| `outlook.explain` | The one-line explanation shown on tap | – |
| `localDemand.kentAdvertsPerMonth` | Job adverts a month in Kent | **ONS online job adverts** by local authority and SOC 2020 |
| `vacancies` | Placeholder for live adverts | **Find an apprenticeship Display Advert API** |
| `ncsProfile`, `faaSearchTerm`, `jobSearchTerm` | Links out to the National Careers Service, Find an apprenticeship and Find a job | – |
| `story` | Four cards: first weeks, first months, end of year one, 3 to 5 years. `{town}` is swapped for the user's nearest town | Written content (could draw on apprentice case studies) |
| `quote` | The "from someone doing it" card. **All current quotes are written examples, not real people** | Real, consented quotes later |

### Real vs sample data

Anything illustrative is marked `"sample": true` in the JSON, and the app shows a small dashed **Sample data** label next to it (tap it for an explanation).

| Real now | Sample for now |
|---|---|
| Minimum wage and apprentice rates, April 2026 (GOV.UK), in `pay-rates.json`. April 2027 rates are stored ready under `nextRates` | Pay once qualified (`pay.qualifiedAnnual`) |
| SOC 2020 codes (checked against the ONS SOC 2020 structure, August 2026 edition) | Typical starting rates for entry jobs (`startHourly`) |
| Skills England standard titles, references and levels (all "approved for delivery", checked December 2026) | Future-proof ratings, growth and AI exposure (`outlook`) |
| Kent postcode districts and approximate town locations | Local demand (`localDemand`) |
| Links to GOV.UK services and National Careers Service job profiles (checked December 2026) | Providers (all made-up, link to example.org) and quotes (all written examples) |

Apprenticeship durations and descriptions are written in plain English for the prototype and should be double-checked against each standard.

### Other files

- **`quiz.json`**: the quiz blends several careers models. Each question has a `kind`:
  - `holland`: each answer lists one or two Holland type letters. The first gets 2 points, the second 1. The six scenario questions are balanced so every type is offered equally often, and ties are never broken by the order of the letters.
  - `rolemodel`: "who did you look up to growing up?" (Savickas's career construction theory). Adds Holland points and is reflected back on the results.
  - `values`: what matters most in a job, matched against each path's `values` (loosely based on O\*NET's work values, plus money).
  - `strengths`: what they're already good at, in plain words (inspired by strengths-based approaches such as VIA). Shown on the results to build confidence; doesn't change the matches.
  - `dream`: tap a suggestion or type their own. `dreams` links words like "influencer" to real paths, which get a boost and are always shown.
  - `openness`: how open they are to a wildcard (Krumboltz's planned happenstance). It decides how far the surprise card strays from their answers.
  You can reword anything, add or remove questions, and change the type names and blurbs.
- **`places.json`**: `districts` maps each Kent postcode district (e.g. `ME14`) to a town; `towns` holds rough coordinates for distance. `outside` and `areaNames` give friendly messages for postcodes outside Kent (e.g. "TN34 is in East Sussex"). Medway is treated as part of Kent. For more accuracy, swap in centroids from the ONS Postcode Directory.
- **`pay-rates.json`**: update every April. Yearly figures in the app are the hourly rate × 37.5 hours × 52 weeks.
- **`sources.json`**: names and links for every real data source, which fields each one feeds, and what to join on.

---

## How matching works

In `js/match.js`. Each path gets a score out of 1:

- **50%** interest fit: the user's quiz scores (or, on the "I know" route, the chosen job's profile) compared with the path's `holland` mix
- **10%** values fit: how many of the things that matter to them (from the quiz) the path's `values` offer
- **20%** route fit: does it offer the route they picked under "What suits you right now?"
- **10%** qualifications: does their level meet the route's `entryLevel`?
- **10%** reach: distance to the nearest location, softened if they drive

The "don't know" route shows the top 4. The "I know" route shows their pick plus the 2 closest relatives. The **Surprise me** card is picked at random from good-scoring paths whose main interest type isn't one of the user's top two. Change `WEIGHTS` at the top of the file to rebalance.

Distances are straight-line × 1.3 as a rough road estimate, from the postcode district's town to the nearest town on the route's `locations` list. If someone skips the postcode, distances aren't shown.

---

## Plugging in Nav later

Nav (the future voice and text AI adviser) is set up in `js/nav.js`:

- `getNavContext()` returns a plain object with the current screen, the user's answers (postcode **area** only, never a full postcode), their quiz scores, the options they were shown and the path they're looking at. Try `YourNextMove.getNavContext()` in the browser console.
- Opening the panel fires a `nav:open` browser event carrying that context.
- When Nav is built, call the AI service from a small server (never put API keys in this static site) and pass it `getNavContext()` as the starting point, so the user doesn't have to repeat themselves.

---

## Connecting the real data (next steps)

1. **Pay**: download ASHE Table 15, filter to the South East, and copy the full-time median annual pay for each `soc2020.code` into `pay.qualifiedAnnual`. Set `"sample": false`.
2. **Local demand**: from ONS online job advert estimates, add up the Kent and Medway local authorities for each SOC code.
3. **Outlook**: take projected employment change to 2035 from Skills Imperative 2035, and an AI exposure score per SOC code; turn them into the 1 to 3 rating.
4. **Vacancies and providers**: the Find an apprenticeship Display Advert API needs a key, so run it from a scheduled job (for example a GitHub Action) that writes a `vacancies.json` into `/data`. The browser then reads that file, and no key is ever exposed.
5. **Photos and quotes**: replace the dashed photo placeholders and example quotes with real, consented ones.

Note: the Skills Imperative 2035 link in `sources.json` couldn't be checked automatically (the site blocks automated visits), so confirm it in a browser.

---

## Accessibility

- Text sizes from 17px, high-contrast colours (dark text on every bright colour).
- Proper buttons and headings throughout, labelled for screen readers. Focus moves to each new screen's heading, and changes are announced.
- Everything works with a keyboard. Story cards use ← and →, and Escape to leave.
- Respects the phone's "reduce motion" setting: no floating, bouncing, sliding or flipping.
- No auto-advancing story cards, so people can read at their own pace.

---

## Making sure phones get the latest version

Phones and browsers keep copies of the app's files for a while. Every file link carries a version tag, like `?v=20261217a`: in `index.html` (the stylesheet and `js/app.js`), in every `import` line in `js/`, and in `js/data.js` (the data files). When you publish a change, give it a new tag everywhere at once, for example by find-and-replace across the folder, so everyone gets the new files straight away. All the tags must match, or parts of the app won't share their answers.

