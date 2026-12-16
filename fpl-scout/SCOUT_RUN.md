# Scheduled scout run

The scheduled task fires at 08:37 and 15:37 UK time every day. Most firings end straight away. The run only does
work around a waiver deadline.

- Repository: `tomwhite2012-dot/Labour-Market-Dashboard-`
- Branch: `claude/fpl-scout-interface-utz73k`
- Folder: `fpl-scout/`
- Published page: https://claude.ai/artifact/YA3JaiJTYjzu2Co8qnHc9V

## 0. Attach the repository with push access (always first)

Call `add_repo` with owner `tomwhite2012-dot`, repo `Labour-Market-Dashboard-` and `access: "push"`. Do this even
if a copy of the code is already on disk: without it, pushes are refused. Then clone, or fetch and check out, the
branch above and pull.

## Standing order: play to win the league

Since 6 Dec 2026 every decision looks to GW38 and to the chance of winning the league, not to the next three
gameweeks (see "Rules the chief follows" in `README.md`). In the summary, give the chance of winning before and
after the claims, each claim's season gain against its bar, its next-week gain, and the role of each player
dropped.

A swap is only made when its gain beats the model's own measured error over the weeks it changes the XI. Never
lower `season.lasting_error` (it is measured), and never lower `season.confidence_z` or `season.role_z` below
what the manager has set, to produce moves: a week with no swap that clears the bar is a HOLD.

## Standing order: play aggressively (11 Dec 2026)

The manager is well behind and wants more risk for more upside, and shorter-term moves every week. So
`season.confidence_z` is 0.5 (a swap must be about 69% sure to gain, not 84%), and every swap is also tested as a
short-term claim kept `season.stream_weeks` (3) gameweeks, then refilled from free agents. `season.role_z` stays
at 1: an established starter is never called a free drop because the swap bar was lowered, and the manager
still rejects season-long swaps of established starters for small modelled edges. Each week, report the near
misses (best swap per squad player, with its chance of gaining) so the manager can push one through.

Players the manager has decided to move on go in `sell` in `config.json` (11 Dec 2026: Stach). Each gets the
best swap the scout can find, with up to five backups. Empty `sell` once the player has gone.

## Standing order: no locks

Since 6 Dec 2026 the manager wants no player locked, with one exception: on 11 Dec 2026 the manager locked
Gakpo again (he starts for Liverpool when fit, has a high ceiling, and any rival would claim him). Keep `locks`
in `config.json` to `["Gakpo"]`, and consider dropping anyone else in the squad when the data supports it. Only
add another lock if the manager asks.

## 1. Decide what to do

In `fpl-scout/`, run `python3 pipeline/should_run.py`.

- `NONE`: stop. Don't publish anything, and end with one line saying nothing was due.
- `FULL`: do steps 2–6.
- `LATE`: do step 7, then step 6.

## 2. Baseline (FULL)

Run `python3 pipeline/report.py`, then `python3 pipeline/focus.py`. `focus.py` writes `intel/gw<N>/focus.json`
listing the clubs that matter this week, up to 12.

## 3. Junior scouts (FULL)

For each club in `focus.json` only:

1. **Search the fixture first.** Start with one search for "<home team> v <away team> team news" for this
   gameweek's match. Then search for any listed player the fixture search didn't cover.
2. **Answer this checklist for each listed player:**
   - fit or injured, and when back
   - predicted to start or not
   - minutes risk: rotation, a European match within 3 days, or a new manager
   - set-piece role, including any change of penalty taker
   - any role or position change
3. **Use these sources, in order:**
   - official club sites and press-conference reports
   - local newspapers (Liverpool Echo, Manchester Evening News, football.london, Chronicle Live, Yorkshire Evening
     Post, Coventry Telegraph, Sunderland Echo, Nottingham Post, Birmingham Mail, Hull Daily Mail, East Anglian
     Daily Times, The Argus, Bournemouth Echo)
   - official club fan forums
   - BBC Sport
   - free pages on Fantasy Football Scout and FPL Review
4. **Respect sites' terms.** No bookmaker scraping and no invented claims. Leave out pages you can't read.
5. **Keep config current.** If a club has a European match within 3 days of its league game, add it to
   `european_matches` in `config.json` with the club, date, competition and source. If a club has a new manager,
   add them to `new_managers` with the club, the gameweek they started (`since_gw`), their name and the source.

## 4. Write intel (FULL)

Write `intel/gw<N>/<CLUB>.json` using the schema in `README.md`.

- **Every claim needs** a `source_url`, a `date` and a `tag`:
  - `confirmed`: the club or manager said it on the record.
  - `rumour`: journalists are reporting it.
  - `fan_speculation`: forums or opinion.
- **Use `player_id` values** from `focus.json`.
- **Add an `effect`** when the claim should change the numbers. Supported effects:
  - `avail`: chance of being available
  - `start_prob`: chance of starting
  - `xp_multiplier`: scales expected points
  - `penalty_taker`: true or false
  - `gameweeks`: optional, limits the effect to those gameweeks. Decisions now look to GW38, so for a
    long absence or a lasting change of role list every gameweek it covers (for example "out until the New
    Year" means listing each gameweek until then). A claim without `gameweeks` only counts for the next three.
  - **Return dates matter most for injured players in the squad.** When FPL's news says "Unknown return date",
    the model eases the player back over about eight weeks, which can understate a player who is nearly fit
    by 10 to 15 season points. If reliable reports give a return (back in training, a manager's timeline), add
    `avail` 0 for the gameweeks he will miss and an `avail` 1 claim listing every gameweek from his expected
    return to GW38. Example: João Pedro on 6 Dec 2026: back by GW16 puts him about 24 season points ahead of
    Isidor; the eight-week ease-in puts him about 10 ahead.

  You don't need to weigh claims yourself. The code does it:
  - Claims compete only with claims about the same gameweeks. Within those, the newest confirmed claim wins.
  - Two independent websites count much more than one.
  - Fan speculation is display only.
  - Each website's past accuracy scales its weight.
- **Keep earlier claims.** If an earlier run this week already wrote intel, add to it rather than deleting it.

## 5. Rebuild (FULL)

Run `python3 pipeline/backtest.py` (replays the season and refreshes the model's measured error, which sets the
swap bar), then `python3 pipeline/report.py`, then `python3 pipeline/build.py`, then
`python3 pipeline/should_run.py --record FULL`.

## 6. Save and publish (FULL and LATE)

1. Commit `fpl-scout/` changes and push to `claude/fpl-scout-interface-utz73k`. Never open a pull request.
2. If the push is refused, still do step 3. Then put the exact error first in your summary.
3. Read the artifact URL above with the Artifact tool. Publish `fpl-scout/dist/scout.html` to that same `url`.
   If the publish is refused because a newer version exists, merge that version's intel into yours before
   publishing again.
4. End with a short summary:
   - the HOLD/SWAP verdict, and your chance of winning the league now and if the claims land
   - the claims in order, with each one's chance of landing and its backups
   - any trade idea
   - clubs where research found nothing

## 7. Late-news check (LATE)

This is a quick pass before waivers process.

1. Run `python3 pipeline/report.py`.
2. Search only for today's press-conference news on:
   - the recommended claims and their backups
   - your squad players marked doubtful or with a low start chance
3. Add any new claims to the existing intel files.
4. Rebuild with `python3 pipeline/report.py`, then `python3 pipeline/build.py`.
5. Run `python3 pipeline/should_run.py --record LATE`.
6. In the summary, say clearly whether any claim changed since the full run.
