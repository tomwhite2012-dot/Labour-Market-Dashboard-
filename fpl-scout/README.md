# FPL Draft Scouting Room

A chief scout and 20 club junior scouts that tell **Herring Berg** (league *Fisherman's Trawl*) whether to hold or
make waiver claims each week.

## Run it

```bash
python3 pipeline/report.py     # fetch free public data, build xP model + recommendations
python3 pipeline/build.py      # bundle the interface with the data
open web/index.html            # or publish dist/scout.html
```

No paid APIs. Bookmaker match odds come from The Odds API's free Starter plan when an `ODDS_API_KEY`
environment variable is set (sign up at https://the-odds-api.com/#get-access). Each run uses about 2 credits of the
500 a month. Without the key, odds fall back to football-data.co.uk, then to the xG model.

## What's in here

| Path | What it does |
| --- | --- |
| `config.json` | Team and league IDs, locked players (none at present), season decision settings (`season`), gain shrink (`decision`), model settings |
| `pipeline/fetch.py` | Downloads FPL Draft and classic FPL API data (including every team's week-by-week scores), plus football-data.co.uk match odds when published |
| `pipeline/model.py` | Expected-points baseline: minutes, team goal expectancy, goals, assists, clean sheets, saves, bonus, defensive contributions |
| `pipeline/report.py` | Chief verdict (HOLD/SWAP), waiver claims with backups, short-term and season-long picks, junior scout reports, track record |
| `pipeline/season.py` | Season-long decisions: projections to GW38, free-agent replacement level, squad roles, swap gains, title odds, rival effects, trades |
| `pipeline/intel.py` | Turns scout claims into numbers: conflict rules, two-source rule, source reliability scoring |
| `pipeline/draft_intel.py` | Draft edge: rivals' likely claims, waiver-round simulation and best claim order, trade ideas, buy-low watchlist |
| `pipeline/backtest.py` | Replays past gameweeks to measure accuracy and the model's lasting error (the swap bar); `--tune` grid-searches the model settings into `config.json` |
| `pipeline/should_run.py` | Tells the scheduled run whether to do a FULL run, a LATE news check, or nothing |
| `pipeline/build.py` | Inlines the data into `web/index.html` and `dist/scout.html` |
| `web/app.html` | The interface: pitch, animated painted-portrait scouts (they blink, glance and talk), report tabs |
| `intel/gw<N>/<CLUB>.json` | Junior scout field intel (see below) |
| `history/gw<N>.json` | Each week's advice, scored later for the track record |

## Rules the chief follows: win the league at GW38

Since 6 Dec 2026 (GW15) the scout plays to win the league, not to win the next three gameweeks. The logic lives
in `pipeline/season.py`; its settings are the `season` block in `config.json`.

1. **Every remaining gameweek counts.** Each player is projected fixture by fixture to GW38. A player who is out
   now is valued on the role he had when fit, eased back in (half a start chance in his first week back, 85% in
   his second). A recent change of role fades towards his usual role the further ahead the gameweek
   (`model_params.role_memory`).
   **Missed matches while flagged don't count against a player's place.** `history/flags.json` keeps FPL's
   injury/doubt/suspension flags for each gameweek as they stood at the scout's last run before its deadline
   (seeded for GW11-14 from the scout's saved reports; every run records all players from GW15 on). A match he
   missed while flagged is left out of his role, and a player back from one is eased in over two weeks like a
   dated return. Added 10 Dec 2026, when Gakpo came off the injury list and his five missed games made him look
   dropped (63 season points became 43). Blanks without a recorded flag still count as before.
   Extended 24 Dec 2026, when João Pedro's comeback as a substitute cut him from 86 season points to 53: for a
   player already injured when the flag records begin (GW11), the blanks just before count as injury too, and
   up to two substitute appearances straight after a flagged absence of two or more matches are left out of his
   role. The replay can't test this: João Pedro is the only case so far. A player injured all season is valued on
   his past-season role from his return, instead of at zero.
   **Track record.** Each player's last two Premier League seasons (2024/25 and 2025/26, from the official FPL
   site, kept in `data/past_seasons.json`) count alongside this season. In his per-90 rates (xG, xA, bonus,
   cards, saves) a minute of last season counts as 0.3 of a minute of this season, and the season before half
   that (`model_params.history_weight`, `history_decay`). Defensive contributions per 90 are turned into a
   chance of reaching the threshold with a fit on this season's games. His past start share counts as 4 games
   in his role when fit (`history_role_games`). Chosen by replaying GW3-14: projections of each player's total
   from cutoffs GW3, 5, 8 and 11 improved 1.5-2%, and heavier weights did worse, because players change clubs
   and roles. Each claim on the page shows both players' track records.
2. **Free agents set the floor.** In Draft any slot can be refilled from waivers at no cost. So a player is only
   worth what he adds over a free agent you could realistically get: the average of the free agents ranked
   3rd to 7th on season points at his position (`season.replacement_rank`).
3. **The future is less certain.** Each gameweek ahead, 3% more of every projection is replaced by free-agent
   level (`season.fade_per_gw`): injuries, transfers and lost places happen, and the slot would then be
   refilled.
4. **A swap is weighed against keeping the player.** Both players' seasons are counted to GW38. An injured
   player is held through the injury when what he adds afterwards outweighs the blank weeks, and a short-term
   pickup has to pay for the weeks after it too.
5. **Only the XI scores** (no captain in Draft). Every comparison is the best legal XI (1 GK, 3-5 DEF, 2-5 MID,
   1-3 FWD) in every gameweek to GW38.
6. **Gains are shrunk 20%** (`decision.gain_shrink`): replays showed a predicted 6.4-point gap came out at 4.9.
7. **Only swap when the scout is confident.** A swap must add more than the model's own error over the weeks it
   changes your XI. `backtest.py` replays this season and splits how far projections miss into week-to-week luck
   (2.7 points a week, which evens out) and a lasting misjudgement of the player (about 1.15 points a week, which
   does not: `season_error` in `history/backtest.json`, fallback `season.lasting_error`). A swap involves two
   players, so its error is about 1.6 points (sqrt 2 x 1.15) for every week it changes the XI, times
   `season.confidence_z`. At 1 (84% sure) the bar is about **+1.6** for a one-week pickup and **+28** for a
   whole-season swap of one regular starter for another. Since 11 Dec 2026 the manager plays aggressively:
   `confidence_z` is 0.5 (69% sure), so the bars are about +0.8 and +14. A small edge over 24 weeks is still
   inside the model's error, so it is not a reason to drop an established starter.
   **Short-term claims.** Every swap is also tested as a claim kept `season.stream_weeks` (3) gameweeks and
   then refilled from free agents. Its bar is two players' error for those weeks and one player's after. The
   scout takes whichever version clears its bar by more. Any swap must also add at least `season.min_gain`
   (0.5) points, because one that never changes the best XI has a bar of 0.
   Roles compare each player's season points above a free agent with the model's error on him, times
   `season.role_z` (1, kept apart from `confidence_z`): *core* (clearly above), *stash* (the same, but out
   now), *hold* (level within the error) or *below free agent* (clearly below). Letting a below-free-agent
   player go costs nothing, so a swap for him only has to clear one week. So does a player the manager has
   decided to sell (`sell` in `config.json`): he gets the best swap available, with up to five backups.
   Until 6 Dec 2026 the bars were fixed at +1.5 and +4, sized for three weeks. Over a season they let
   coin-flip swaps through (Rice, Gakpo, Calafiori and Matheus N. for free agents worth +2 to +7 over 24 weeks).
8. **Play the table.** Every team's GW38 total is projected the same way (points so far plus best-XI points to
   come, calibrated to what teams have actually scored per week). The spread uses how much teams' weekly scores
   have swung this season, plus `season.projection_error`. That gives each team's chance of winning and of
   finishing top 3.
9. **Rivals count.** A player you drop goes on waivers, where the bottom of the table picks first. A player you
   claim is one a rival behind you doesn't get. Both shift rival totals (`season.want_gain` is how much a player
   must add before a rival would claim him). Moves are ranked by how much they raise your chance of winning, and
   each must also clear its bar.
10. **Claims are ordered** by simulating the waiver rounds (rounds continue until every claim has had its turn),
    with backups. Trades are 1-for-1 in the same position, must clear the same bar for you, must not cost the
    other side by the scout's numbers, and must raise your chance of winning.
- **Locks.** Names in `config.json` `locks` are never dropped. All locks were removed on 6 Dec 2026; since
  11 Dec 2026 only Gakpo is locked, at the manager's order.
- **Second opinion.** FPL's own expected points are shown beside ours, and each claim says whether FPL's model
  agrees for next week.
- **Partly tested by replay.** The error behind the bar is measured. The fade, the replacement band and the
  confidence level are judgement calls. The track record still grades each swap's first three gameweeks, so it
  stays comparable with earlier weeks.
- **Known gap.** Two players competing for one place (for example João Pedro and Emegha at Chelsea) are each
  projected on their own role. Use dated intel to tell the model who starts when both are fit.

## Junior scout intel format

Each club scout writes `intel/gw<N>/<CLUB>.json` (e.g. `intel/gw11/CHE.json`):

```json
{
  "club": "CHE",
  "generated": "2026-11-19T15:00Z",
  "summary": "One or two sentences in the scout's voice.",
  "claims": [
    {
      "player_id": 157,
      "player": "Estêvão",
      "text": "Trained fully on Wednesday and is expected to start.",
      "source_name": "Local paper",
      "source_url": "https://...",
      "date": "2026-11-18",
      "tag": "confirmed",
      "effect": {"start_prob": 0.85, "gameweeks": [11]}
    }
  ]
}
```

- `tag` is one of `confirmed`, `rumour` or `fan_speculation`. Claims without a `source_url` are dropped.
- `effect` is optional. It accepts `avail`, `start_prob`, `xp_multiplier`, `penalty_taker` (true/false) and an
  optional `gameweeks` list.
- How claims count:
  - Claims compete only with claims about the same gameweeks (a confirmed return from GW17 does not
    overrule a report about GW16). Within those, the newest confirmed claim wins outright.
  - Rumours count 25% from a single website and 75% when two or more independent websites agree.
  - Fan speculation is shown but never changes the numbers.
  - Each website's weight is scaled by how often its past start/availability claims proved right
    (`history/sources.json`).

## Other inputs in `config.json`

- `model_params`: tuned by `python3 pipeline/backtest.py --tune`.
- `european_matches`: clubs with a European game near a league match. Start chances drop around them.
- `new_managers`: start chances are less certain for 3 gameweeks after a manager change.
