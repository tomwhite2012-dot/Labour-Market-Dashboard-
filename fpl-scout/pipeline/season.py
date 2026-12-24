"""Season-long decisions for FPL Draft: play to win the league at GW38, not to win the next three weeks.

How the scout decides, in order:

1. Project every player to GW38 (model.season_path): every remaining fixture, with the role he has
   when fit, eased back in after injury, and a recent change of role fading towards his usual one.
2. Replacement level. In Draft any squad slot can be refilled from free agents at no cost. So the
   floor for any position is what a free agent you could realistically pick up would score: the
   average, week by week, of the free agents ranked N to N+4 on season points at that position
   (N = season.replacement_rank, 3 by default, because rivals ahead of you take the best ones).
3. Projections fade. Every gameweek further ahead, a share of each projection (season.fade_per_gw)
   is swapped for replacement level: injuries, transfers and dropped places happen, and you would
   then fill the slot from free agents. A player's edge in GW30 counts for less than his edge now.
4. Only XI points count, and Draft has no captain. Every comparison is the best legal XI
   (1 GK, 3-5 DEF, 2-5 MID, 1-3 FWD) in every gameweek to GW38, summed.
5. Swap gain = season XI points with the swap minus without it, shrunk by decision.gain_shrink
   because the model's gaps run large.
6. The model's own error. Replaying this season shows how far a projection misses a player's real
   output. Most of the miss is week-to-week luck, which evens out. Part of it lasts: the model
   misjudges the player himself, by about season.lasting_error points a week (measured by
   backtest.py and refreshed when it runs). That part does not even out over a long swap: it adds up
   week after week. For a swap, two players are misjudged, so the error is sqrt(2) times that,
   for every week the swap changes your XI.
7. The bar. A swap is only recommended when its gain beats that error over the weeks it changes
   your XI, times season.confidence_z (1 = the model is about five times in six sure the swap gains
   points). A one-week pickup needs a small edge. A season-long swap of one regular starter for
   another needs a big one, because a small edge over 24 weeks is inside the model's error.
8. Each squad player gets a role from his season points above replacement against the model's
   error on him: core (clearly above free-agent level), stash (the same, but out now), hold (level
   with the best free agents, within the error) or drop (clearly below free-agent level from now on).
   "Clearly" is season.role_z errors (1 by default), kept apart from confidence_z. Letting a drop
   player go costs nothing, so a swap for him only has to beat one week of error. The same goes for
   a player the manager has decided to sell (config "sell"): he gets the best swap available.
9. The league. Each team's expected final total = points so far + its season XI points. Week-to-week
   spread is measured from this season's scores. P(win) = the chance of finishing top.
10. Rivals. A player you drop goes on waivers, where the bottom of the table picks first; a player
    you claim is one a rival doesn't get. Both shift rivals' expected totals, so both move P(win).
11. Short-term claims. Every swap is also tested as a claim you keep season.stream_weeks gameweeks
    and then refill from free agents. Its bar is two players' error for those weeks and one player's
    after (the one you let go, against free-agent level). The scout takes whichever of the season
    and short-term versions clears its bar by more.
12. Recommend a move when it clears its bar and raises P(win). Rank by the rise in P(win).
"""
import math

import numpy as np

POS_ORDER = ("GKP", "DEF", "MID", "FWD")
SQUAD_SIZE = {"GKP": 2, "DEF": 5, "MID": 5, "FWD": 3}
FORMATIONS = [(d, m, f) for d in range(3, 6) for m in range(2, 6) for f in range(1, 4) if d + m + f == 10]

DEFAULTS = {
    "fade_per_gw": 0.03,       # share of a projection replaced by replacement level per gameweek ahead
    "replacement_rank": 3,     # replacement = free agents ranked N to N+4 on season points, averaged
    "lasting_error": 1.15,     # points a week by which the model misjudges a player and which does
                               # not even out (measured by backtest.py; this is the fallback)
    "confidence_z": 1.0,       # how many of those errors a swap's gain must clear
    "role_z": 1.0,             # how sure the scout must be before calling a player core or drop; kept
                               # apart from confidence_z, so a bolder swap bar never turns an
                               # established starter into a free drop
    "projection_error": 0.10,  # share of a team's remaining projection it could be wrong by (1 sd)
    "want_gain": 2.0,          # season points a player must add before a rival would claim him
    "stream_weeks": 3,         # a short-term claim: you keep him this many gameweeks, then refill
                               # the slot from free agents (replacement level)
    "min_gain": 0.5,           # season points any swap must add, whatever its bar: a swap that never
                               # changes the best XI has a bar of 0
}


def settings(cfg):
    s = dict(DEFAULTS)
    s.update(cfg.get("season", {}))
    return s


# ---------------------------------------------------------------- paths
class Season:
    def __init__(self, model, P, owners, cfg, lasting_error=None):
        """P: player dicts (id, pos, status, ...). owners: player id -> entry id or None.
        lasting_error: the measured lasting part of the model's error (points a week per player)."""
        self.cfg = cfg
        self.S = settings(cfg)
        if lasting_error:
            self.S["lasting_error"] = round(float(lasting_error), 2)
        self.err = self.S["lasting_error"]
        self.z = self.S["confidence_z"]
        self.shrink = cfg["decision"]["gain_shrink"]
        self.gws = list(range(model.next_gw, 39))
        self.K = len(self.gws)
        self.pos = {pid: p["pos"] for pid, p in P.items()}
        self.raw = {pid: np.array(model.season_path(pid)) for pid in P}
        self.owners = owners
        free = [pid for pid, p in P.items() if owners.get(pid) is None and p["status"] != "u"]
        n = self.S["replacement_rank"]
        self.repl = {}
        self.repl_players = {}
        for pos in POS_ORDER:
            ranked = sorted((i for i in free if self.pos[i] == pos), key=lambda i: -self.raw[i].sum())
            band = ranked[n - 1:n + 4]
            self.repl_players[pos] = band
            self.repl[pos] = np.mean([self.raw[i] for i in band], axis=0) if band else np.zeros(self.K)
        self.survive = (1 - self.S["fade_per_gw"]) ** np.arange(self.K)
        # every player is valued on his own (faded) path all season: a swap is judged against keeping him
        self.eff = {pid: self.survive * self.raw[pid] + (1 - self.survive) * self.repl[self.pos[pid]] for pid in P}
        self.free = free

    # ------------------------------------------------------------ line-ups
    def xi(self, pids, extra=None):
        """Best legal XI points in every remaining gameweek. extra: {pos: [paths]} added to the squad."""
        groups = {p: [] for p in POS_ORDER}
        for pid in pids:
            groups[self.pos[pid]].append(self.eff[pid])
        for pos, paths in (extra or {}).items():
            groups[pos].extend(paths)
        cs = {}
        for pos in POS_ORDER:
            m = np.array(groups[pos]) if groups[pos] else np.zeros((0, self.K))
            need = SQUAD_SIZE[pos]
            if len(m) < need:
                m = np.vstack([m, np.zeros((need - len(m), self.K))])
            cs[pos] = np.cumsum(-np.sort(-m, axis=0), axis=0)
        best = None
        for d, mi, f in FORMATIONS:
            v = cs["GKP"][0] + cs["DEF"][d - 1] + cs["MID"][mi - 1] + cs["FWD"][f - 1]
            best = v if best is None else np.maximum(best, v)
        return best

    def total(self, pids, extra=None):
        return float(self.xi(pids, extra).sum())

    def swap_gain(self, squad, out, inn):
        """Season XI points added by swapping `out` for `inn` (raw, before the shrink)."""
        after = [p for p in squad if p != out] + [inn]
        return self.total(after) - self.total(squad)

    def by_gw(self, squad, out, inn):
        after = [p for p in squad if p != out] + [inn]
        return self.xi(after) - self.xi(squad)

    def weeks_changed(self, d):
        """Gameweeks in which a swap changes your XI, each weighted by how much of the projection is
        still the player's own (the fade): the weeks over which the model's error on the swap adds up."""
        return float((self.survive * (np.abs(d) > 0.01)).sum())

    def bar(self, d, role, hold=None):
        """Season points (after the shrink) a swap must add: the model's lasting error on two players
        (sqrt(2) x lasting_error a week) over the weeks the swap changes your XI, times confidence_z.
        Letting a drop player go costs nothing (nor one the manager has decided to sell), so then the
        swap only has to beat one week of it. A short-term claim (hold = weeks you keep him) is two
        players for those weeks, then one (the player you let go, against free-agent level)."""
        if role in ("drop", "sell"):
            return round(self.z * math.sqrt(2) * self.err, 1)
        w = self.survive * (np.abs(d) > 0.01)
        if hold:
            per = np.where(np.arange(self.K) < hold, math.sqrt(2), 1.0)
            return round(self.z * self.err * float((w * per).sum()), 1)
        return round(self.z * math.sqrt(2) * self.err * float(w.sum()), 1)

    def stream_path(self, pid, hold):
        """`pid` for `hold` gameweeks, then the slot refilled from free agents."""
        path = self.repl[self.pos[pid]].copy()
        path[:hold] = self.eff[pid][:hold]
        return path

    def test(self, squad, out, inn, role, base=None, hold=None):
        """Gain, bar and weekly gains for swapping `out` for `inn`. base: self.xi(squad), if known.
        hold: a short-term claim, kept that many gameweeks and then replaced by a free agent."""
        base = self.xi(squad) if base is None else base
        rest = [p for p in squad if p != out]
        after = self.xi(rest, {self.pos[inn]: [self.stream_path(inn, hold)]}) if hold else self.xi(rest + [inn])
        d = (after - base) * self.shrink
        return {"gain": float(d.sum()), "bar": self.bar(d, role, hold), "weeks": round(self.weeks_changed(d), 1),
                "by_gw": d, "kind": "stream" if hold else "season", "hold": hold}

    def best_test(self, squad, out, inn, role, base=None):
        """The better of a season-long swap and a short-term claim (season.stream_weeks), by how far
        the gain clears its bar."""
        base = self.xi(squad) if base is None else base
        a = self.test(squad, out, inn, role, base)
        h = int(self.S.get("stream_weeks") or 0)
        if not h or role in ("drop", "sell"):
            return a
        b = self.test(squad, out, inn, role, base, hold=h)
        return b if b["gain"] - b["bar"] > a["gain"] - a["bar"] else a

    # ------------------------------------------------------------ roles
    def roles(self, squad, P):
        """Core, stash, hold or drop: each player's season points above replacement (if he played in
        your XI every week, after the shrink) against the model's lasting error on him over the season."""
        out = {}
        sigma = float(self.S.get("role_z", 1.0)) * self.err * float(self.survive.sum())
        for pid in squad:
            pos = self.pos[pid]
            value = float((self.eff[pid] - self.repl[pos]).sum()) * self.shrink
            p = P[pid]
            out_now = p["status"] in ("i", "d", "s", "n") and (p.get("chance") or 0) < 75
            if value <= -sigma:
                role, why = "drop", "clearly below free-agent level from now on"
            elif value >= sigma and out_now:
                role, why = "stash", "out now, but clearly better than a free agent when fit"
            elif value >= sigma:
                role, why = "core", "clearly better than a free agent over the season"
            else:
                role, why = "hold", "level with the best free agents, within the model's error"
            out[pid] = {"role": role, "why": why, "value": round(value, 1), "error": round(sigma, 1),
                        "season_xp": round(float(self.raw[pid].sum()), 1)}
        return out

    def free_value(self, pid):
        """A free agent's season points above replacement on his own (for shortlists)."""
        return float((self.eff[pid] - self.repl[self.pos[pid]]).sum())


# ---------------------------------------------------------------- league
def erf(x):
    # Abramowitz and Stegun 7.1.26 (error below 1.5e-7)
    s = np.sign(x)
    x = np.abs(x)
    t = 1 / (1 + 0.3275911 * x)
    y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * np.exp(-x * x)
    return s * y


def win_probs(mu, sd):
    """P(each team finishes top), teams' final totals independent normals."""
    mu, sd = np.asarray(mu, float), np.asarray(sd, float)
    x = np.linspace((mu - 6 * sd).min(), (mu + 6 * sd).max(), 4001)
    z = (x[None, :] - mu[:, None]) / sd[:, None]
    pdf = np.exp(-0.5 * z * z) / (sd[:, None] * math.sqrt(2 * math.pi))
    cdf = 0.5 * (1 + erf(z / math.sqrt(2)))
    out = []
    for i in range(len(mu)):
        others = np.prod(np.delete(cdf, i, axis=0), axis=0)
        out.append(float(np.trapezoid(pdf[i] * others, x)))
    s = sum(out) or 1
    return [p / s for p in out]


def rank_probs(mu, sd, i, n=20000, seed=5):
    """Chance team i finishes 1st, top 3, and its expected finishing position (simulation)."""
    rng = np.random.default_rng(seed)
    draws = rng.normal(np.asarray(mu)[None, :], np.asarray(sd)[None, :], size=(n, len(mu)))
    rank = 1 + (draws > draws[:, [i]]).sum(axis=1)
    return {"p_top3": float((rank <= 3).mean()), "exp_rank": float(rank.mean())}


class League:
    """Expected final totals for every team, and how a move shifts them."""

    def __init__(self, season, data, entries, owners, habits, my_entry):
        self.se = season
        self.me = my_entry
        S = season.S
        self.squads = {e: [pid for pid, o in owners.items() if o == e and pid in season.eff] for e in entries}
        le_by_id = {e["id"]: e for e in data["league"]["league_entries"]}
        self.current = {le_by_id[s["league_entry"]]["entry_id"]: s["total"] for s in data["league"]["standings"]}
        self.names = {e: entries[e]["entry_name"] for e in entries}
        self.waiver = {e["entry_id"]: e["waiver_pick"] for e in data["league"]["league_entries"]}
        self.habits = habits
        self.order = list(entries)
        # week-to-week spread of a team's score, from this season's results
        devs = []
        for e, hist in (data.get("histories") or {}).items():
            pts = [h["points"] for h in hist if h.get("points") is not None]
            if len(pts) >= 4:
                m = sum(pts) / len(pts)
                devs += [(p - m) ** 2 for p in pts]
        self.weekly_sd = math.sqrt(sum(devs) / max(1, len(devs) - len(data.get("histories") or {}))) if devs else 14.0
        self.remaining = {e: season.total(self.squads[e]) for e in self.order}
        # calibration: the model's XI projections against what teams have actually averaged per week
        played = max(1, max(len(h) for h in (data.get("histories") or {1: [0]}).values()))
        actual = sum(self.current.values()) / len(self.current) / played
        proj = sum(float(season.xi(self.squads[e])[0]) for e in self.order) / len(self.order)
        self.scale = max(0.8, min(1.5, actual / proj)) if proj > 0 else 1.0
        self.n_left = season.K
        self._rival_gain = {}

    def mu_sd(self, delta=None):
        delta = delta or {}
        mu, sd = [], []
        for e in self.order:
            rem = (self.remaining[e] + delta.get(e, 0.0)) * self.scale
            mu.append(self.current[e] + rem)
            sd.append(math.sqrt(self.n_left * self.se_weekly() ** 2 + (self.se.S["projection_error"] * rem) ** 2))
        return mu, sd

    def se_weekly(self):
        return self.weekly_sd

    def p_win(self, delta=None):
        mu, sd = self.mu_sd(delta)
        return dict(zip(self.order, win_probs(mu, sd)))

    def table(self):
        mu, sd = self.mu_sd()
        pw = win_probs(mu, sd)
        rows = []
        for k, e in enumerate(self.order):
            rp = rank_probs(mu, sd, k)
            rows.append({"entry_id": e, "team": self.names[e], "now": self.current[e],
                         "projected": round(mu[k]), "low": round(mu[k] - 1.28 * sd[k]), "high": round(mu[k] + 1.28 * sd[k]),
                         "remaining": round(self.remaining[e] * self.scale), "p_win": round(pw[k], 3),
                         "p_top3": round(rp["p_top3"], 3), "exp_rank": round(rp["exp_rank"], 1), "me": e == self.me})
        return sorted(rows, key=lambda r: -r["projected"])

    # ------------------------------------------------------------ rivals
    def rival_gain(self, e, pid):
        """Season points player `pid` would add to rival `e` (best player of his position dropped)."""
        key = (e, pid)
        if key not in self._rival_gain:
            sq = self.squads[e]
            base = self.se.total(sq)
            same = [p for p in sq if self.se.pos[p] == self.se.pos[pid]]
            best = max((self.se.total([p for p in sq if p != w] + [pid]) for w in same), default=base) - base
            self._rival_gain[key] = max(0.0, best)
        return self._rival_gain[key]

    def takers(self, pid, rivals):
        """Who would claim `pid` from waivers: rivals in waiver order, each claiming with a chance that
        grows with how much he would add and how often they make claims."""
        want = self.se.S["want_gain"]
        left, out = 1.0, {}
        for e in sorted(rivals, key=lambda x: self.waiver[x]):
            g = self.rival_gain(e, pid)
            if g < want:
                continue
            q = self.habits[e]["p_active"] * min(1.0, g / (4 * want))
            out[e] = left * q
            left *= 1 - q
        return out

    def move_effect(self, out, inn):
        """Expected change in each rival's remaining points if you drop `out` and claim `inn`."""
        delta = {}
        rivals = [e for e in self.order if e != self.me]
        for e, p in self.takers(out, rivals).items():          # who picks up the player you drop
            delta[e] = delta.get(e, 0.0) + p * self.rival_gain(e, out)
        behind = [e for e in rivals if self.waiver[e] > self.waiver[self.me]]
        for e, p in self.takers(inn, behind).items():          # who would have had the player you claim
            delta[e] = delta.get(e, 0.0) - p * self.rival_gain(e, inn)
        return delta

    def describe(self, delta):
        parts = []
        for e, d in sorted(delta.items(), key=lambda kv: -abs(kv[1])):
            if abs(d) >= 0.5:
                parts.append({"team": self.names[e], "points": round(d * self.scale, 1)})
        return parts


# ---------------------------------------------------------------- decisions
def plan(se, league, squad, P, roles, locked=(), max_moves=8, candidates_per_pos=30, sell=()):
    """Greedy best swaps by rise in P(win), each clearing its bar, with backups. sell: players the
    manager has decided to move on; each gets the best swap the scout can find even if none clears
    its bar or raises P(win)."""
    cands = {}
    for pos in POS_ORDER:
        fa = [pid for pid in se.free if se.pos[pid] == pos]
        cands[pos] = sorted(fa, key=lambda pid: -se.free_value(pid))[:candidates_per_pos]
    current = list(squad)
    delta_all = {}
    base_pw = league.p_win()[league.me]
    moves, used_in, locked_out = [], set(), set(locked)
    while len(moves) < max_moves:
        base_xi = se.xi(current)
        options = []
        for o in current:
            if o in locked_out:
                continue
            role = roles[o]["role"] if o in roles else "hold"
            for i in cands[se.pos[o]]:
                if i in used_in:
                    continue
                t = se.best_test(current, o, i, role, base_xi)
                # a swap that never changes the best XI has a bar of 0, so ask for a real gain too
                if t["gain"] < max(t["bar"], se.S["min_gain"]) and o not in sell:
                    continue
                options.append((t["gain"], o, i, t))
        if not options:
            break
        best = None
        for g, o, i, t in sorted(options, key=lambda x: -x[0])[:60]:
            eff = league.move_effect(o, i)
            d = dict(delta_all)
            for e, v in eff.items():
                d[e] = d.get(e, 0.0) + v
            d[league.me] = d.get(league.me, 0.0) + g
            pw = league.p_win(d)[league.me]
            if best is None or pw > best[0]:
                best = (pw, g, o, i, t, eff, d)
        pw, g, o, i, t, eff, d = best
        prev = league.p_win(delta_all)[league.me]
        if pw <= prev or (o in sell and g < t["bar"]):
            # nothing left that clears its bar and helps: a player the manager is selling still goes,
            # for the swap that does him most good
            todo = [x for x in options if x[1] in sell and x[1] not in locked_out]
            if not todo:
                break
            best = None
            for g, o, i, t in sorted(todo, key=lambda x: -x[0])[:30]:
                eff = league.move_effect(o, i)
                d = dict(delta_all)
                for e, v in eff.items():
                    d[e] = d.get(e, 0.0) + v
                d[league.me] = d.get(league.me, 0.0) + g
                pw = league.p_win(d)[league.me]
                if best is None or pw > best[0]:
                    best = (pw, g, o, i, t, eff, d)
            pw, g, o, i, t, eff, d = best
        by = t["by_gw"]
        n_back = 5 if o in sell else 2
        backups = sorted([(g2, i2, t2) for g2, o2, i2, t2 in options if o2 == o and i2 != i],
                         key=lambda x: -x[0])[:n_back]
        moves.append({
            "in": i, "out": o, "season_gain": round(g, 1), "bar": t["bar"], "weeks": t["weeks"],
            "kind": "sell" if o in sell else t["kind"], "hold": t["hold"],
            "out_role": roles[o]["role"] if o in roles else "hold",
            "p_win_before": round(prev, 4), "p_win_after": round(pw, 4),
            "gain_next": round(float(by[0]), 2), "gain_3gw": round(float(by[:3].sum()), 2),
            "gain_by_gw": [round(float(x), 2) for x in by],
            "rivals": league.describe(eff),
            "backups": [{"id": i2, "season_gain": round(g2, 1), "bar": t2["bar"], "kind": t2["kind"],
                         "gain_next": round(float(t2["by_gw"][0]), 2), "gain_3gw": round(float(t2["by_gw"][:3].sum()), 2)}
                        for g2, i2, t2 in backups],
        })
        delta_all = d
        current = [p for p in current if p != o] + [i]
        used_in.add(i)
        locked_out.add(i)
        locked_out.add(o)
    return moves, current, base_pw, league.p_win(delta_all)[league.me]


def season_trades(se, league, squad, roles, locked=(), limit=5):
    """One-for-one trades (same position) that clear your bar and don't cost the other side by the
    scout's numbers, ranked by the rise in your P(win)."""
    base_me = se.xi(squad)
    base_pw = league.p_win()[league.me]
    ideas = []
    for e in league.order:
        if e == league.me:
            continue
        theirs = league.squads[e]
        base_them = se.total(theirs)
        for a in squad:
            if a in locked:
                continue
            for b in theirs:
                if se.pos[a] != se.pos[b]:
                    continue
                t = se.test(squad, a, b, roles[a]["role"], base_me)
                if t["gain"] < t["bar"]:
                    continue
                g_them = (se.total([p for p in theirs if p != b] + [a]) - base_them) * se.shrink
                if g_them < 0:
                    continue
                pw = league.p_win({league.me: t["gain"], e: g_them})[league.me]
                ideas.append({"give": a, "get": b, "with": league.names[e], "gain_me": round(t["gain"], 1),
                              "bar": t["bar"], "gain_them": round(g_them, 1), "p_win_change": round(pw - base_pw, 4)})
    ideas.sort(key=lambda t: -t["p_win_change"])
    seen, out = set(), []
    for t in ideas:
        if t["get"] in seen or t["p_win_change"] <= 0:
            continue
        seen.add(t["get"])
        out.append(t)
        if len(out) == limit:
            break
    return out
