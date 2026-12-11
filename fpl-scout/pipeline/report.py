"""Build the weekly scouting report.

Usage:
    python3 pipeline/report.py            # fetch fresh data and build
    python3 pipeline/report.py --cache    # reuse data/raw (offline rebuild)

Writes:
    web/data/report.json      data for the interface
    history/gw<N>.json        this week's recommendations, for the track record
"""
import glob
import json
import math
import os
import sys
from datetime import datetime, timezone

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from draft_intel import best_claim_order, best_xi, drop_demand, rival_claims, rival_habits, simulate_waivers, watchlist  # noqa: E402
from fetch import ROOT, fetch_all, record_flags  # noqa: E402
from intel import load_intel, score_sources  # noqa: E402
from model import Model  # noqa: E402
from season import League, Season, plan, season_trades  # noqa: E402

CLUB_LABEL = {"Man City": "Man City", "Man Utd": "Man Utd", "Spurs": "Spurs", "Nott'm Forest": "Forest"}
FPL_URL = "https://fantasy.premierleague.com/"
DRAFT_URL = "https://draft.premierleague.com/"


def load_cfg():
    with open(os.path.join(ROOT, "config.json")) as f:
        return json.load(f)


# ---------------------------------------------------------------- moves
def fpl_verdict(i, o):
    """Does FPL's own expected-points model agree that `i` beats `o` next gameweek?"""
    a, b = i.get("fpl_ep"), o.get("fpl_ep")
    if a is None or b is None:
        return None
    return "agrees" if a > b + 0.3 else ("disagrees" if a < b - 0.3 else "neutral")


ROLE_REASON = {
    "core": "{name} is core, clearly better than a free agent over the season",
    "stash": "{name} is a stash: out now, but clearly better than a free agent when fit",
    "hold": "{name} is level with the best free agents within the model's error",
    "drop": "{name} is clearly below free-agent level from now on, so letting him go costs nothing",
    "sell": "The manager has decided {name} goes, so keeping him isn't an option",
}


def bar_reason(name, role, bar, weeks, kind="season", hold=None):
    why = ROLE_REASON.get(role, ROLE_REASON["hold"]).format(name=name)
    if role in ("drop", "sell"):
        return f"{why}: the swap only has to beat one week of the model's error (+{bar:g})"
    if kind == "stream":
        return (f"{why}. A short-term claim: keep him {hold} gameweeks, then refill the slot from free agents. "
                f"It changes your XI in about {weeks:g} gameweeks, so it must add more than the model's error "
                f"over those weeks: +{bar:g}")
    return (f"{why}. The swap changes your XI in about {weeks:g} gameweeks, so it must add more than the "
            f"model's own error over those weeks: +{bar:g}")


def season_move(m, P, roles, shrink):
    """Display fields for a move chosen by the season engine."""
    i, o = P[m["in"]], P[m["out"]]
    role = roles.get(o["id"], {}).get("role", "hold")
    return dict(m, gain=m["season_gain"], fpl=fpl_verdict(i, o), soft_lock=False,
                bar_reason=bar_reason(o["name"], role, m["bar"], m["weeks"], m.get("kind", "season"), m.get("hold")),
                gain_3gw_players=round((i["xp_total"] - o["xp_total"]) * shrink, 2),
                backups=[dict(b, gain=b["season_gain"]) for b in m["backups"]])


def season_pick(se, cand, squad_ids, roles, P, locked, out=None):
    """The best place in your squad for free agent `cand` on season points, or the swap for `out`.
    "Best" is the gain as the biggest share of its bar, so a pick is shown against the slot it suits most."""
    base = se.xi(squad_ids)
    best = None
    for o in squad_ids:
        if (out is not None and o != out) or (out is None and o in locked) or se.pos[o] != cand["pos"]:
            continue
        t = se.best_test(squad_ids, o, cand["id"], roles[o]["role"], base)
        if best is None or t["gain"] / max(t["bar"], 0.1) > best[0]["gain"] / max(best[0]["bar"], 0.1):
            best = (t, o)
    if not best:
        return None
    t, o = best
    role = roles[o]["role"]
    g, by = t["gain"], t["by_gw"]
    return {"in": cand["id"], "out": o, "gain": round(g, 1), "season_gain": round(g, 1),
            "gain_next": round(float(by[0]), 2), "gain_3gw": round(float(by[:3].sum()), 2),
            "bar": t["bar"], "weeks": t["weeks"], "out_role": role, "kind": t["kind"], "hold": t["hold"],
            "bar_reason": bar_reason(P[o]["name"], role, t["bar"], t["weeks"], t["kind"], t["hold"]),
            "fpl": fpl_verdict(cand, P[o]), "meets_threshold": g >= t["bar"], "soft_lock": False,
            "gain_3gw_players": round((cand["xp_total"] - P[o]["xp_total"]) * se.shrink, 2)}


# ---------------------------------------------------------------- track record
def write_history(cfg, gw, chief, decisions, waivers_processed=False):
    """Save this gameweek's advice. Once waivers have processed, the pre-waiver advice is final
    and is what the track record grades, so it is never overwritten."""
    os.makedirs(os.path.join(ROOT, "history"), exist_ok=True)
    if waivers_processed and os.path.exists(os.path.join(ROOT, "history", f"gw{gw}.json")):
        return
    def graded(m):   # the track record grades the 3-gameweek player-v-player gain, as before
        if not m:
            return m
        return dict(m, gain=m.get("gain_3gw_players", m["gain"]), season_gain=m.get("season_gain"))

    season = chief.get("season") or {}
    rec = {"gw": gw, "generated": datetime.now(timezone.utc).isoformat(timespec="minutes"),
           "horizon": chief["horizon"], "verdict": chief["verdict"], "logic": "season",
           "moves": [graded(m) for m in chief["moves"]],
           "short_term": graded(chief["short_term"]), "medium_term": graded(chief["medium_term"]),
           "p_win_now": season.get("p_win_now"), "p_win_after": season.get("p_win_after"),
           "intel_effects": decisions}
    with open(os.path.join(ROOT, "history", f"gw{gw}.json"), "w") as f:
        json.dump(rec, f, indent=1)


def score_history(model, cfg, names, owners):
    entries, hits, graded, net_pred, net_actual = [], 0, 0, 0.0, 0.0
    for path in sorted(glob.glob(os.path.join(ROOT, "history", "gw*.json")),
                       key=lambda p: int(os.path.basename(p)[2:-5])):
        h = json.load(open(path))
        done = [g for g in h["horizon"] if g <= model.last_done]

        def pts(pid):
            return sum(model.pstats[pid].get(g, {}).get("total_points", 0) for g in done)

        row = {"gw": h["gw"], "verdict": h["verdict"], "complete": len(done) == len(h["horizon"]),
               "gws_scored": done, "moves": []}
        for m in h["moves"]:
            mv = {"in": names.get(m["in"]), "out": names.get(m["out"]), "pred_gain": m["gain"],
                  "followed": owners.get(m["in"]) == cfg["entry_id"]}
            if done:
                mv["actual_gain"] = pts(m["in"]) - pts(m["out"])
                if row["complete"]:
                    graded += 1
                    hits += mv["actual_gain"] > 0
                    net_pred += m["gain"]
                    net_actual += mv["actual_gain"]
            row["moves"].append(mv)
        if h.get("verdict") == "HOLD" and h.get("medium_term") and done:
            st = h["medium_term"]
            row["hold_check"] = {"best_waiver": names.get(st["in"]), "your_player": names.get(st["out"]),
                                 "waiver_pts": pts(st["in"]), "your_pts": pts(st["out"])}
        entries.append(row)
    return {"entries": entries, "graded_moves": graded, "hits": hits,
            "hit_rate": round(hits / graded, 2) if graded else None,
            "predicted_gain": round(net_pred, 1), "actual_gain": round(net_actual, 1)}


# ---------------------------------------------------------------- narrative
def pct1(p):
    return f"{p * 100:.1f}%" if p < 0.1 else f"{round(p * 100)}%"


def chief_speech(verdict, moves, short, medium, P, season):
    lines = []
    table = season["table"]
    me = next(r for r in table if r["me"])
    top = table[0]
    if verdict == "HOLD":
        lines.append("Hold this week. No swap adds more points than the model's own error over the weeks it would "
                     "change your XI, so none is a move the scout can be confident in.")
    else:
        n = len(moves)
        lines.append(f"Make {'a move' if n == 1 else f'{n} moves'} this week. If they all land, your chance of winning "
                     f"the league goes from {pct1(season['p_win_now'])} to {pct1(season['p_win_after'])}.")
        for m in moves:
            land = f", about {int(round(m['p_land'] * 100))}% chance he reaches you" if m.get("p_land") is not None else ""
            fpl = {"agrees": " FPL's own model agrees for next week.", "disagrees": " FPL's own model disagrees for next week.",
                   "neutral": ""}.get(m.get("fpl"), "")
            lines.append(f"Bring in {P[m['in']]['name']} for {P[m['out']]['name']}: +{m['gain']:.1f} points over the rest "
                         f"of the season ({m['gain_next']:+.1f} next week){land}.{fpl}")
    if not me is top:
        lines.append(f"On current squads you finish on about {me['projected']} points, {top['projected'] - me['projected']} "
                     f"behind {top['team']}: {pct1(me['p_win'])} to win, {pct1(me['p_top3'])} to finish top 3.")
    in_moves = {m["in"] for m in moves}
    if short and short["in"] not in in_moves:
        s_ = P[short["in"]]
        lines.append(f"Short-term punt: {s_['name']} ({s_['team']}) has the highest ceiling on waivers next week, "
                     f"{int(s_['p_return_next'] * 100)}% chance of a goal or assist, but over the season he is worth "
                     f"{short['gain']:+.1f} in place of {P[short['out']]['name']}, against a bar of +{short['bar']:g}.")
    if medium and medium["in"] not in in_moves:
        m_ = P[medium["in"]]
        verdict_m = "clears" if medium["meets_threshold"] else "short of"
        lines.append(f"Closest season-long free agent: {m_['name']} ({m_['team']}), worth {medium['gain']:+.1f} in place of "
                     f"{P[medium['out']]['name']}, {verdict_m} the +{medium['bar']:g} the model needs to be confident.")
    return lines


def main():
    use_cache = "--cache" in sys.argv
    cfg = load_cfg()
    data = fetch_all(cfg["entry_id"], cfg["league_id"], use_cache=use_cache)
    next_gw = data["game"]["next_event"]
    elements = {e["id"]: e for e in data["boot"]["elements"]}
    if not use_cache:   # this gameweek's flags, for judging later which missed matches were absences
        record_flags(next_gw, data["boot"]["elements"], datetime.now(timezone.utc).isoformat(timespec="minutes"))
    sources = score_sources(ROOT, Model(data, cfg))          # grade past scout claims first
    intel_claims, intel_effects, decisions = load_intel(ROOT, next_gw, cfg)
    model = Model(data, cfg, intel_effects)

    owners = {s["element"]: s["owner"] for s in data["status"]["element_status"]}
    entries = {e["entry_id"]: e for e in data["league"]["league_entries"]}
    le_by_id = {e["id"]: e for e in data["league"]["league_entries"]}

    P = {}
    for pid, el in elements.items():
        if el.get("status") == "u" and el.get("minutes", 0) == 0:
            continue
        p = model.player(pid)
        o = owners.get(pid)
        p["owner"] = o
        p["owner_name"] = entries[o]["entry_name"] if o in entries else None
        P[pid] = p
    names = {pid: p["name"] for pid, p in P.items()}
    for d in decisions:
        if d["player_id"] in P:
            P[d["player_id"]].setdefault("intel_decisions", []).append(d)

    squad = [p for p in P.values() if p["owner"] == cfg["entry_id"]]
    pool = [p for p in P.values() if p["owner"] is None]
    locked = set()
    for p in squad:
        p["locked"] = p["name"] in cfg["locks"]          # hard lock: never dropped
        p["lock_released"] = False
        if p["locked"]:
            locked.add(p["id"])

    dec = cfg["decision"]
    waiver_order = {e["entry_id"]: e["waiver_pick"] for e in data["league"]["league_entries"]}
    habits = rival_habits(data["transactions"], elements, entries, model.last_done)
    demand = drop_demand(P, owners, entries, habits, cfg["entry_id"], model.last_done)
    for p in squad:
        p["drop_demand"] = demand.get(p["id"])

    # the decision: every remaining gameweek to GW38, and the chance of winning the league
    try:
        accuracy = json.load(open(os.path.join(ROOT, "history", "backtest.json")))
    except (OSError, ValueError):
        accuracy = None
    measured = ((accuracy or {}).get("season_error") or {}).get("lasting_per_gw")
    se = Season(model, P, owners, cfg, lasting_error=measured)
    lg = League(se, data, entries, owners, habits, cfg["entry_id"])
    squad_ids = [p["id"] for p in squad]
    roles = se.roles(squad_ids, P)
    sell = {p["id"] for p in squad if p["name"] in cfg.get("sell", [])} - locked   # the manager's decision
    for pid in sell:
        roles[pid] = dict(roles[pid], role="sell", why="the manager has decided he goes")
    for pid, r in roles.items():
        P[pid]["season_role"] = r
    raw_moves, _, p_win_now, p_win_after = plan(se, lg, squad_ids, P, roles, locked, sell=sell)
    moves = [season_move(m, P, roles, dec["gain_shrink"]) for m in raw_moves]
    verdict = "SWAP" if moves else "HOLD"

    # draft intelligence: rivals' likely claims, survival to your pick, trades, watchlist
    pool_ids = [p["id"] for p in sorted(pool, key=lambda x: -x["xp_total"])[:60]]
    rivals, survival = rival_claims(P, owners, pool_ids, entries, habits, cfg["entry_id"], waiver_order)
    claim_ev = None
    main_ins = {m["in"] for m in moves}
    for m in moves:   # a player who is already a main claim can't also be a backup
        m["backups"] = [b for b in m["backups"] if b["id"] not in main_ins]
    if moves:
        rival_lists = {e: r["targets"] for e, r in rivals.items()}
        claim_ev, moves, probs = best_claim_order(moves, rival_lists, cfg["entry_id"], waiver_order, habits)
        post_waivers = data["game"].get("waivers_processed", False)   # free agency: first come, first served
        for m in moves:
            m["p_land"] = None if post_waivers else round(probs[(m["in"], m["out"])], 2)
            m["threats"] = survival.get(m["in"], {}).get("threats", [])
            for b in m["backups"]:
                b["p_land"] = None if post_waivers else round(probs[(b["id"], m["out"])], 2)
        claim_ev = round(claim_ev, 1)
    final = None
    if cfg.get("final_claims_gw") == next_gw:
        fc = [(c["in"], c["out"]) for c in cfg["final_claims"] if c["in"] in P and c["out"] in P]
        rl = {e: r["targets"] for e, r in rivals.items()}
        pr = simulate_waivers(rl, cfg["entry_id"], fc, waiver_order, habits)
        final = []
        for i, o in fc:
            mv = season_pick(se, P[i], squad_ids, roles, P, locked, out=o) if o in roles else None
            if mv is None:
                continue
            mv["p_land"] = None if data["game"].get("waivers_processed", False) else round(pr[(i, o)], 2)
            final.append(mv)
    trades = season_trades(se, lg, squad_ids, roles, locked)
    exclude = {m["in"] for m in moves} | {b["id"] for m in moves for b in m["backups"]}
    watch = watchlist(model, P, [p["id"] for p in pool], data["transactions"], entries, model.last_done,
                      cfg["entry_id"], exclude)

    claimed = {m["in"] for m in moves}
    attackers = [p for p in pool if p["pos"] in ("MID", "FWD") and p["p_start_next"] >= 0.5 and p["id"] not in claimed]
    short_c = max(attackers, key=lambda x: x["ceiling"], default=None)
    taken = set(locked) | {m["out"] for m in moves}   # players already going can't be the slot for a pick
    short = season_pick(se, short_c, squad_ids, roles, P, taken) if short_c else None
    # best season-long free agent: the gain that comes closest to its bar (as a share of it)
    medium = None
    for pos in ("GKP", "DEF", "MID", "FWD"):
        top = sorted((p for p in pool if p["pos"] == pos and p["id"] in se.eff and p["status"] != "u"
                      and p["id"] not in claimed and (not short_c or p["id"] != short_c["id"])),
                     key=lambda x: -se.free_value(x["id"]))[:8]
        for c in top:
            pick = season_pick(se, c, squad_ids, roles, P, taken)
            if pick and pick["gain"] > 0 and (medium is None or pick["gain"] / max(pick["bar"], 0.1) > medium["gain"] / max(medium["bar"], 0.1)):
                medium = pick
    for pick in (short, medium):
        if pick:
            pick["threats"] = survival.get(pick["in"], {}).get("threats", [])

    # projected XI after recommended moves
    after = [p for p in squad if p["id"] not in {m["out"] for m in moves}] + [P[m["in"]] for m in moves]
    xi_now = best_xi(squad, 0) if squad and squad[0]["gws"] else None
    xi_after = best_xi(after, 0) if after and after[0]["gws"] else None

    horizon = model.horizon
    season = {
        "gws": se.gws, "settings": se.S, "gain_shrink": dec["gain_shrink"],
        "error": (accuracy or {}).get("season_error"),
        "bar_full_season": se.bar(np.ones(se.K), "hold"), "bar_one_week": se.bar(np.ones(se.K), "drop"),
        "confidence_pct": round(50 * (1 + math.erf(se.z / math.sqrt(2)))),
        "p_win_now": round(p_win_now, 4), "p_win_after": round(p_win_after, 4),
        "table": lg.table(), "weekly_sd": round(lg.weekly_sd, 1), "calibration": round(lg.scale, 2),
        "replacement": {pos: {"players": [P[i]["name"] for i in se.repl_players[pos]],
                              "per_gw": round(float(se.repl[pos].mean()), 2),
                              "season": round(float(se.repl[pos].sum()), 1)} for pos in se.repl},
        "xi_season_now": round(se.total(squad_ids), 1),
    }
    chief = {
        "verdict": verdict, "horizon": horizon, "rules": dec, "view": model.view, "view_weights": model.view_weights,
        "season": season,
        "moves": moves, "short_term": short, "medium_term": medium,
        "speech": chief_speech(verdict, moves, short, medium, P, season),
        "xi_now": xi_now, "xi_after": xi_after,
        "flags": model.gw_flags(),
        "trades": trades, "watchlist": watch, "claims_expected_gain": claim_ev, "final_claims": final, "final_note": cfg.get("final_claims_note"),
        "squad_xp": round(sum(p["xp_total"] for p in squad), 1),
    }

    # junior scouts
    scouts = []
    for tid, t in sorted(model.teams.items(), key=lambda kv: kv[1]["name"]):
        players = sorted([p for p in P.values() if p["team_id"] == tid], key=lambda x: -x["xp_total"])
        top = [p["id"] for p in players if p["security"] >= 0.3][:6]
        avail = [p["id"] for p in players if p["owner"] is None and p["security"] >= 0.2][:4]
        mine = [p["id"] for p in players if p["owner"] == cfg["entry_id"]]
        claims = []
        for p in players:
            if p["news"]:
                claims.append({"player_id": p["id"], "player": p["name"], "text": p["news"],
                               "source_name": "Official FPL injury & availability news", "source_url": FPL_URL,
                               "date": (p["news_added"] or "")[:10], "tag": "confirmed"})
            for r in p["risks"]:
                claims.append({"player_id": p["id"], "player": p["name"], "text": r,
                               "source_name": "Official FPL scout risks", "source_url": FPL_URL,
                               "date": datetime.now(timezone.utc).date().isoformat(), "tag": "confirmed"})
        intel = intel_claims.get(t["short_name"], {})
        label = CLUB_LABEL.get(t["name"], t["name"])
        scouts.append({
            "club": t["short_name"], "club_name": t["name"], "label": f"The {label} Junior Scout",
            "outlook": model.team_outlook(tid),
            "new_manager": tid in model.new_mgr,
            "attack": round(model.att[tid], 2), "defence": round(model.dfn[tid], 2),
            "top": top, "available": avail, "mine": mine,
            "set_pieces": {k: [p["name"] for p in sorted([x for x in players if x["set_pieces"][k]],
                                                          key=lambda x: x["set_pieces"][k])][:3]
                           for k in ("penalties", "corners", "free_kicks")},
            "official": claims[:12],
            "intel": intel.get("claims", []), "intel_summary": intel.get("summary", ""),
            "intel_generated": intel.get("generated"),
        })

    # league table
    standings = []
    for s in data["league"]["standings"]:
        le = le_by_id[s["league_entry"]]
        standings.append({"rank": s["rank"], "team": le["entry_name"], "manager": le["player_first_name"],
                          "total": s["total"], "gw": s["event_total"], "waiver": le["waiver_pick"],
                          "me": le["entry_id"] == cfg["entry_id"], "entry_id": le["entry_id"],
                          "habits": habits.get(le["entry_id"]), "likely_claims": rivals.get(le["entry_id"], {}).get("likely_claims", [])})

    keep = set(p["id"] for p in squad) | set(p["id"] for p in sorted(pool, key=lambda x: -x["xp_total"])[:60])
    for s in scouts:
        keep |= set(s["top"]) | set(s["available"]) | set(s["mine"])
    for m in moves:
        keep |= {b["id"] for b in m["backups"]} | {m["in"], m["out"]}
    for pick in (short, medium):
        if pick:
            keep |= {pick["in"], pick["out"]}
    for t in trades:
        keep |= {t["give"], t["get"]}
    for pos_players in se.repl_players.values():
        keep |= set(pos_players)
    for fcl in final or []:
        keep |= {fcl["in"], fcl["out"]}
    keep |= {w["id"] for w in watch}
    for r in rivals.values():
        keep |= {c["id"] for c in r["likely_claims"]}
    keep = {k for k in keep if k in P}
    for pid in keep:   # Monte Carlo range for every player shown
        P[pid]["range"] = model.simulate(pid, model.fixture_components(pid), n=2000)
        P[pid]["season_xp"] = round(float(se.raw[pid].sum()), 1) if pid in se.raw else None
        P[pid]["survival"] = survival.get(pid, {}).get("p")
        P[pid]["past"] = [{"season": r["season"], "pts": int(r["total_points"]), "starts": int(r["starts"]),
                           "mins": int(r["minutes"]), "g": int(r["goals_scored"]), "a": int(r["assists"])}
                          for r in model.hist_seasons.get(pid, [])]

    ev = model.events.get(next_gw, {})
    report = {
        "meta": {
            "generated": datetime.now(timezone.utc).isoformat(timespec="minutes"),
            "next_gw": next_gw, "horizon": horizon, "deadline": ev.get("deadline_time"),
            "waivers": ev.get("waivers_time"), "last_finished_gw": model.last_done,
            "team_name": cfg["team_name"], "entry_id": cfg["entry_id"], "league": data["league"]["league"]["name"],
            "odds_fixtures": sum(1 for f in model.fix.values() if f["src"] == "odds"),
            "odds_sources": sorted({f["odds_source"] for f in model.fix.values() if f.get("odds_source")}),
            "odds_api": data.get("odds_api_status"),
            "intel_clubs": len(intel_claims),
            "european_matches": cfg.get("european_matches", []), "new_managers": cfg.get("new_managers", []),
            "sources": [
                {"name": "FPL Draft API", "url": DRAFT_URL, "use": "players, ownership, live stats, league"},
                {"name": "FPL classic API", "url": FPL_URL, "use": "set-piece order, injury news, scout risks, fixtures"},
                {"name": "The Odds API (free plan)", "url": "https://the-odds-api.com/", "use": "UK bookmakers' match-result and over/under 2.5 odds, averaged, when ODDS_API_KEY is set"},
                {"name": "football-data.co.uk", "url": "https://www.football-data.co.uk/", "use": "published average match odds, as a fallback"},
            ],
        },
        "league": standings,
        "chief": chief,
        "squad": [p["id"] for p in squad],
        "pool_top": [p["id"] for p in sorted(pool, key=lambda x: -x["xp_total"])[:60]],
        "scouts": scouts,
        "players": {str(pid): P[pid] for pid in keep},
        "track": score_history(model, cfg, names, owners),
        "accuracy": accuracy,
        "sources_reliability": sources,
        "model_params": model.P,
    }
    os.makedirs(os.path.join(ROOT, "web", "data"), exist_ok=True)
    with open(os.path.join(ROOT, "web", "data", "report.json"), "w") as f:
        json.dump(report, f, separators=(",", ":"))
    write_history(cfg, next_gw, chief, decisions, data["game"].get("waivers_processed", False))
    print(f"GW{next_gw} verdict: {verdict}")
    for line in chief["speech"]:
        print(" -", line)


if __name__ == "__main__":
    main()
