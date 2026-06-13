"""
FootLog Match Predictor
=======================
Trains win/draw/loss classifiers on historical match results and saves
probability predictions for upcoming matches to Supabase.

Two models are trained and compared on a temporal hold-out set
(Random Forest vs. Histogram Gradient Boosting); the more accurate one wins.
Features include rolling form, home/away splits, head-to-head record,
Elo ratings (long-term team strength) and rest days.

Usage (run from project root):
    pip install -r ai/requirements.txt
    python ai/train_predict.py

Reads credentials from .env.local (Next.js convention).
"""

import os
import sys
import json
import math
import warnings
from pathlib import Path
import requests
import numpy as np
import pandas as pd
from dotenv import load_dotenv
from sklearn.ensemble import (
    RandomForestClassifier,
    HistGradientBoostingClassifier,
    HistGradientBoostingRegressor,
)
from sklearn.model_selection import train_test_split
from sklearn.metrics import accuracy_score, classification_report, log_loss, mean_absolute_error
import joblib

warnings.filterwarnings("ignore")

# Find .env.local from this script's location or its parent (project root)
_script_dir = Path(__file__).resolve().parent
_env_file: Path | None = None
for _candidate in [_script_dir / ".env.local", _script_dir.parent / ".env.local"]:
    if _candidate.exists():
        _env_file = _candidate
        break

if _env_file:
    load_dotenv(dotenv_path=_env_file, override=True)
else:
    print("WARNING: .env.local not found — falling back to environment variables.")

def _clean(val: str | None) -> str | None:
    if val is None:
        return None
    return val.strip().strip('"').strip("'")

SUPABASE_URL = _clean(os.environ.get("NEXT_PUBLIC_SUPABASE_URL"))
SUPABASE_KEY = _clean(os.environ.get("SUPABASE_SERVICE_ROLE_KEY"))

if not SUPABASE_URL or not SUPABASE_KEY:
    missing = [k for k, v in [("NEXT_PUBLIC_SUPABASE_URL", SUPABASE_URL), ("SUPABASE_SERVICE_ROLE_KEY", SUPABASE_KEY)] if not v]
    print(f"ERROR: Missing env vars: {', '.join(missing)}")
    sys.exit(1)

print(f"  Env  : {_env_file or '(system environment)'}")
print(f"  URL  : {SUPABASE_URL}")
print(f"  Key  : {SUPABASE_KEY[:8]}...{SUPABASE_KEY[-4:]}")

# ── Supabase REST helpers (no supabase-py, works with any key format) ────────

REST_BASE = f"{SUPABASE_URL}/rest/v1"
_HEADERS = {
    "apikey": SUPABASE_KEY,
    "Authorization": f"Bearer {SUPABASE_KEY}",
    "Content-Type": "application/json",
}

def sb_fetch(table: str, select: str, filters: dict | None = None) -> list:
    """Fetch all rows from a Supabase table, paging through the 1 000-row limit."""
    params: dict = {"select": select}
    if filters:
        for col, val in filters.items():
            if isinstance(val, list):
                params[col] = f"in.({','.join(val)})"
            else:
                params[col] = f"eq.{val}"

    rows: list = []
    page_size = 1000
    offset = 0
    while True:
        headers = {**_HEADERS, "Range": f"{offset}-{offset + page_size - 1}"}
        r = requests.get(f"{REST_BASE}/{table}", headers=headers, params=params)
        if not r.ok:
            print(f"\nERROR fetching {table}: HTTP {r.status_code}")
            print(r.text[:500])
            sys.exit(1)
        batch = r.json()
        rows.extend(batch)
        if len(batch) < page_size:
            break
        offset += page_size
    return rows


def sb_upsert(table: str, rows: list) -> None:
    """Upsert rows into a Supabase table (merge on primary key)."""
    if not rows:
        return
    headers = {
        **_HEADERS,
        "Prefer": "resolution=merge-duplicates,return=minimal",
    }
    batch_size = 500
    for i in range(0, len(rows), batch_size):
        batch = rows[i : i + batch_size]
        r = requests.post(f"{REST_BASE}/{table}", headers=headers, json=batch)
        if not r.ok:
            print(f"\nERROR upserting into {table}: HTTP {r.status_code}")
            print(r.text[:500])
            sys.exit(1)


# ── Constants ────────────────────────────────────────────────────────────────

TOTAL_STEPS = 5
FEATURE_COLS = [
    "home_pts", "home_gf", "home_ga", "home_win_rate",
    "away_pts", "away_gf", "away_ga", "away_win_rate",
    "home_home_pts",
    "away_away_pts",
    "h2h_home_pts", "h2h_draws", "h2h_away_pts",
    "pts_diff", "gf_diff", "ga_diff",
    # long-form (10-match) momentum
    "home_pts10", "away_pts10", "pts10_diff",
    # Elo: long-term team strength that 5-match form can't see
    "home_elo", "away_elo", "elo_diff", "elo_exp_home",
    # fatigue
    "home_rest_days", "away_rest_days",
    # BSD market predictions (Polymarket-derived). Only ~15% of matches
    # have them (recent ones); missing values use the -1 sentinel with
    # mkt_available=0 so trees can split on availability first.
    "mkt_home", "mkt_draw", "mkt_away",
    "mkt_xg_home", "mkt_xg_away", "mkt_available",
]
MKT_DEFAULTS = {
    "mkt_home": -1.0, "mkt_draw": -1.0, "mkt_away": -1.0,
    "mkt_xg_home": -1.0, "mkt_xg_away": -1.0, "mkt_available": 0.0,
}
MIN_HISTORY = 3
N_FORM = 5
N_FORM_LONG = 10
N_H2H  = 5

# Elo parameters (standard football Elo: K=20, ~60 pts home advantage,
# margin-of-victory multiplier as used by eloratings.net)
ELO_START    = 1500.0
ELO_K        = 20.0
ELO_HOME_ADV = 60.0
MAX_REST_DAYS = 30.0

# Manual Elo seeds for national teams (approximate eloratings.net values,
# late 2025). National sides play far too few matches in our DB for Elo to
# converge from the neutral 1500 start, so every World Cup match came out
# with near-identical probabilities. Seeding long-term strength here gives
# the model a real prior; their Elo still updates normally from results.
# Keys are matched against teams.name (lowercased, accents stripped).
NATIONAL_ELO_SEEDS = {
    "spain": 2150, "argentina": 2140, "france": 2050, "england": 2010,
    "portugal": 1980, "brazil": 1970, "netherlands": 1950, "germany": 1930,
    "colombia": 1910, "italy": 1880, "uruguay": 1870, "croatia": 1860,
    "belgium": 1850, "morocco": 1850, "japan": 1840, "ecuador": 1830,
    "mexico": 1800, "switzerland": 1780, "denmark": 1780, "iran": 1760,
    "usa": 1750, "united states": 1750, "united states of america": 1750,
    "austria": 1750, "south korea": 1750, "korea republic": 1750,
    "senegal": 1745, "turkey": 1740, "turkiye": 1740, "norway": 1740,
    "canada": 1730, "ukraine": 1720, "australia": 1700, "paraguay": 1700,
    "poland": 1700, "greece": 1690, "sweden": 1690, "scotland": 1680,
    "egypt": 1680, "algeria": 1680, "czechia": 1680, "czech republic": 1680,
    "ivory coast": 1670, "cote d'ivoire": 1670, "wales": 1660, "serbia": 1660,
    "chile": 1650, "tunisia": 1650, "hungary": 1650, "nigeria": 1650,
    "slovakia": 1650, "cameroon": 1640, "venezuela": 1640, "peru": 1640,
    "panama": 1640, "romania": 1640, "mali": 1630, "slovenia": 1630,
    "ghana": 1620, "south africa": 1620, "uzbekistan": 1610, "costa rica": 1610,
    "albania": 1600, "georgia": 1600, "bosnia and herzegovina": 1600,
    "saudi arabia": 1590, "iraq": 1580, "bolivia": 1570, "jordan": 1570,
    "ireland": 1570, "republic of ireland": 1570, "qatar": 1560,
    "kosovo": 1560, "united arab emirates": 1560, "finland": 1560,
    "honduras": 1550, "north macedonia": 1550, "israel": 1550,
    "cape verde": 1540, "cape verde islands": 1540, "jamaica": 1540,
    "new zealand": 1530, "curacao": 1500, "haiti": 1500,
}


def _norm_team_name(name: str) -> str:
    import unicodedata
    folded = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode("ascii")
    return folded.strip().lower()


def elo_expected_home(home_elo: float, away_elo: float) -> float:
    return 1.0 / (1.0 + 10 ** (-(home_elo + ELO_HOME_ADV - away_elo) / 400.0))


def elo_update(elo: dict, home_id: str, away_id: str, home_score: int, away_score: int) -> None:
    exp_home = elo_expected_home(elo.get(home_id, ELO_START), elo.get(away_id, ELO_START))
    result = 1.0 if home_score > away_score else (0.5 if home_score == away_score else 0.0)
    margin = abs(home_score - away_score)
    mult = 1.0 if margin <= 1 else (1.5 if margin == 2 else (11.0 + margin) / 8.0)
    delta = ELO_K * mult * (result - exp_home)
    elo[home_id] = elo.get(home_id, ELO_START) + delta
    elo[away_id] = elo.get(away_id, ELO_START) - delta


def rest_days(history: list, kickoff) -> float:
    past = [m for m in history if m["kickoff_at"] < kickoff]
    if not past:
        return MAX_REST_DAYS
    days = (kickoff - past[-1]["kickoff_at"]).total_seconds() / 86400.0
    return float(min(max(days, 0.0), MAX_REST_DAYS))


def most_likely_score(lam_home: float, lam_away: float, max_goals: int = 6) -> tuple[int, int, float]:
    """Most probable exact scoreline assuming independent Poisson goal counts."""
    def pmf(lam: float, k: int) -> float:
        return math.exp(-lam) * lam ** k / math.factorial(k)
    best_h = best_a = 0
    best_p = 0.0
    for h in range(max_goals + 1):
        ph = pmf(lam_home, h)
        for a in range(max_goals + 1):
            p = ph * pmf(lam_away, a)
            if p > best_p:
                best_p, best_h, best_a = p, h, a
    return best_h, best_a, best_p


def make_goal_model() -> HistGradientBoostingRegressor:
    return HistGradientBoostingRegressor(
        loss="poisson", max_iter=400, learning_rate=0.06,
        min_samples_leaf=30, l2_regularization=1.0, random_state=42,
    )


def load_market_features() -> dict:
    """BSD's /prediction/ payloads (stored in bsd_match_data.prediction)
    carry Polymarket-derived match-result probabilities and expected
    goals. Returns {match_id: {mkt_* features}} for rows with real data
    (fetch failures are stored as {"error": ...} and skipped)."""
    rows = sb_fetch("bsd_match_data", "match_id,prediction")
    out: dict = {}
    for r in rows:
        p = r.get("prediction") or {}
        if not isinstance(p, dict) or p.get("error"):
            continue
        markets = p.get("markets") or {}
        mr = markets.get("match_result") or {}
        try:
            h = float(mr["prob_home"]); d = float(mr["prob_draw"]); a = float(mr["prob_away"])
        except (KeyError, TypeError, ValueError):
            continue
        total = h + d + a
        if total <= 0:
            continue
        xg = markets.get("expected_goals") or {}
        try:
            xg_h = float(xg.get("home")); xg_a = float(xg.get("away"))
        except (TypeError, ValueError):
            xg_h = xg_a = -1.0
        out[r["match_id"]] = {
            "mkt_home": h / total, "mkt_draw": d / total, "mkt_away": a / total,
            "mkt_xg_home": xg_h, "mkt_xg_away": xg_a, "mkt_available": 1.0,
        }
    return out


def step(n: int, msg: str) -> None:
    print(f"\n[{n}/{TOTAL_STEPS}] {msg}")


def sep() -> None:
    print("  " + "─" * 57)


# ── Feature helpers ──────────────────────────────────────────────────────────

def form_features(history: list, default: dict | None = None) -> dict:
    if not history:
        return dict(default) if default is not None else {"pts": 0.0, "gf": 0.0, "ga": 0.0, "win_rate": 0.0}
    pts = wins = 0
    total_gf = total_ga = 0
    for m in history:
        gf, ga = m["goals_for"], m["goals_against"]
        total_gf += gf
        total_ga += ga
        if gf > ga:
            pts += 3; wins += 1
        elif gf == ga:
            pts += 1
    n = len(history)
    return {"pts": pts / n, "gf": total_gf / n, "ga": total_ga / n, "win_rate": wins / n}


def h2h_features(team_hist: list, opponent_id: str, before_dt) -> dict:
    h2h = [m for m in team_hist if m["kickoff_at"] < before_dt and m["opponent_id"] == opponent_id][-N_H2H:]
    if not h2h:
        return {"h2h_home_pts": 1.5, "h2h_draws": 0.33, "h2h_away_pts": 1.5}
    hw = sum(1 for m in h2h if m["goals_for"] > m["goals_against"])
    dr = sum(1 for m in h2h if m["goals_for"] == m["goals_against"])
    aw = len(h2h) - hw - dr
    k  = len(h2h)
    return {"h2h_home_pts": (hw * 3 + dr) / k, "h2h_draws": dr / k, "h2h_away_pts": (aw * 3 + dr) / k}


def get_last(history: list, before_dt, n: int, home_only=False, away_only=False) -> list:
    return [
        m for m in history
        if m["kickoff_at"] < before_dt
        and (not home_only or m["was_home"])
        and (not away_only or not m["was_home"])
    ][-n:]


def build_row(home_hist, away_hist, kickoff, home_id, away_id, elo,
              min_history: int = MIN_HISTORY, global_form: dict | None = None) -> dict | None:
    ho = get_last(home_hist, kickoff, N_FORM)
    ao = get_last(away_hist, kickoff, N_FORM)
    if len(ho) < min_history or len(ao) < min_history:
        return None
    hh = get_last(home_hist, kickoff, N_FORM, home_only=True)
    aa = get_last(away_hist, kickoff, N_FORM, away_only=True)
    # Teams with no history (newly promoted clubs, first-time World Cup
    # squads, ...) fall back to the league-average "average team" profile
    # instead of zeros — zeros would look like a team on a winless,
    # goalless run, which biases the model against them. Their Elo
    # already defaults to ELO_START (neutral) via elo.get(..., ELO_START).
    hf = form_features(ho, global_form); af = form_features(ao, global_form)
    hfh = form_features(hh, hf) if hh else hf
    afa = form_features(aa, af) if aa else af
    h2h = h2h_features(home_hist, away_id, kickoff)

    hf10 = form_features(get_last(home_hist, kickoff, N_FORM_LONG), global_form)
    af10 = form_features(get_last(away_hist, kickoff, N_FORM_LONG), global_form)

    home_elo = elo.get(home_id, ELO_START)
    away_elo = elo.get(away_id, ELO_START)

    return {
        "home_pts": hf["pts"], "home_gf": hf["gf"], "home_ga": hf["ga"], "home_win_rate": hf["win_rate"],
        "away_pts": af["pts"], "away_gf": af["gf"], "away_ga": af["ga"], "away_win_rate": af["win_rate"],
        "home_home_pts": hfh["pts"], "away_away_pts": afa["pts"],
        "h2h_home_pts": h2h["h2h_home_pts"], "h2h_draws": h2h["h2h_draws"], "h2h_away_pts": h2h["h2h_away_pts"],
        "pts_diff": hf["pts"] - af["pts"], "gf_diff": hf["gf"] - af["gf"], "ga_diff": hf["ga"] - af["ga"],
        "home_pts10": hf10["pts"], "away_pts10": af10["pts"], "pts10_diff": hf10["pts"] - af10["pts"],
        "home_elo": home_elo, "away_elo": away_elo,
        "elo_diff": home_elo + ELO_HOME_ADV - away_elo,
        "elo_exp_home": elo_expected_home(home_elo, away_elo),
        "home_rest_days": rest_days(home_hist, kickoff),
        "away_rest_days": rest_days(away_hist, kickoff),
    }


# ── Main ─────────────────────────────────────────────────────────────────────

def main() -> None:

    # ── Step 1: Fetch finished matches ────────────────────────
    step(1, "Fetching match data from Supabase...")

    raw = sb_fetch(
        "matches",
        "id,home_team_id,away_team_id,home_score,away_score,kickoff_at",
        {"status": "finished"},
    )
    print(f"  → {len(raw):,} finished matches loaded")

    market_features = load_market_features()
    print(f"  → {len(market_features):,} matches with BSD market (Polymarket) predictions")

    if len(raw) < 200:
        print("  ✗ Need at least 200 finished matches to train.")
        sys.exit(1)

    df = pd.DataFrame(raw)
    df["kickoff_at"] = pd.to_datetime(df["kickoff_at"], utc=True)
    df = df.dropna(subset=["home_score", "away_score"])
    df["home_score"] = df["home_score"].astype(int)
    df["away_score"] = df["away_score"].astype(int)
    df["outcome"] = df.apply(
        lambda r: "H" if r["home_score"] > r["away_score"] else ("D" if r["home_score"] == r["away_score"] else "A"),
        axis=1,
    )
    df = df.sort_values("kickoff_at").reset_index(drop=True)

    # League-average "average team" form profile — used as a neutral
    # fallback for teams with no match history yet (see build_row).
    total_pts = total_gf = total_ga = total_win = total_games = 0
    for _, row in df.iterrows():
        for gf, ga in ((row["home_score"], row["away_score"]), (row["away_score"], row["home_score"])):
            total_gf += gf
            total_ga += ga
            if gf > ga:
                total_pts += 3
                total_win += 1
            elif gf == ga:
                total_pts += 1
            total_games += 1
    GLOBAL_FORM = {
        "pts": total_pts / total_games, "gf": total_gf / total_games,
        "ga": total_ga / total_games, "win_rate": total_win / total_games,
    }

    # ── Step 2: Feature engineering ───────────────────────────
    step(2, "Engineering features (chronological form + H2H + Elo + rest)...")

    team_history: dict[str, list] = {}

    # Seed national-team Elo from the manual table before replaying
    # history; club teams start at the neutral ELO_START as before.
    elo: dict[str, float] = {}
    teams = sb_fetch("teams", "id,name")
    seeded = 0
    for t in teams:
        seed = NATIONAL_ELO_SEEDS.get(_norm_team_name(t["name"] or ""))
        if seed is not None:
            elo[t["id"]] = float(seed)
            seeded += 1
    print(f"  → {seeded} national teams seeded with manual Elo ratings")
    features_list: list[dict] = []
    skipped = 0

    for _, row in df.iterrows():
        home_id, away_id, kickoff = row["home_team_id"], row["away_team_id"], row["kickoff_at"]
        hh = team_history.get(home_id, [])
        ah = team_history.get(away_id, [])

        feats = build_row(hh, ah, kickoff, home_id, away_id, elo, global_form=GLOBAL_FORM)
        if feats is None:
            skipped += 1
        else:
            feats.update(market_features.get(row["id"], MKT_DEFAULTS))
            feats["match_id"]   = row["id"]
            feats["outcome"]    = row["outcome"]
            feats["kickoff_at"] = kickoff          # kept for temporal split
            feats["home_goals"] = int(row["home_score"])   # Poisson targets
            feats["away_goals"] = int(row["away_score"])
            features_list.append(feats)

        # Update AFTER computing features — no data leakage
        team_history.setdefault(home_id, []).append({
            "kickoff_at": kickoff, "goals_for": int(row["home_score"]),
            "goals_against": int(row["away_score"]), "was_home": True, "opponent_id": away_id,
        })
        team_history.setdefault(away_id, []).append({
            "kickoff_at": kickoff, "goals_for": int(row["away_score"]),
            "goals_against": int(row["home_score"]), "was_home": False, "opponent_id": home_id,
        })
        elo_update(elo, home_id, away_id, int(row["home_score"]), int(row["away_score"]))

    feat_df = pd.DataFrame(features_list).sort_values("kickoff_at").reset_index(drop=True)
    print(f"  → {len(feat_df):,} usable matches  (skipped {skipped:,} with < {MIN_HISTORY} prior games per team)")

    # ── Step 3: Train ─────────────────────────────────────────
    # Temporal split: train on oldest 80%, test on newest 20%.
    # This ensures the model never sees future matches when predicting past ones.
    step(3, "Training candidate models (temporal split)...")

    split_idx = int(len(feat_df) * 0.80)
    train_df  = feat_df.iloc[:split_idx]
    test_df   = feat_df.iloc[split_idx:]

    X_train, y_train = train_df[FEATURE_COLS].values, train_df["outcome"].values
    X_test,  y_test  = test_df[FEATURE_COLS].values,  test_df["outcome"].values

    cutoff_date = test_df["kickoff_at"].iloc[0].strftime("%Y-%m-%d")
    print(f"  → Train: {len(X_train):,} matches (up to {train_df['kickoff_at'].iloc[-1].strftime('%Y-%m-%d')})")
    print(f"  → Test : {len(X_test):,}  matches (from {cutoff_date} onwards — genuine out-of-sample)")

    # Weight recent matches more heavily so the model doesn't treat a 2015
    # match the same as a 2024 one. Each match's weight grows linearly with
    # its position in the sorted (oldest→newest) training set.
    train_weights = np.linspace(0.5, 1.0, len(X_train))

    candidates = {
        "Random Forest": RandomForestClassifier(
            n_estimators=300, max_depth=10, min_samples_leaf=15,
            class_weight="balanced", random_state=42, n_jobs=-1,
        ),
        "Hist Gradient Boosting": HistGradientBoostingClassifier(
            max_iter=500, learning_rate=0.06, max_leaf_nodes=31,
            min_samples_leaf=30, l2_regularization=1.0,
            early_stopping=True, validation_fraction=0.15, random_state=42,
        ),
    }

    results: dict[str, dict] = {}
    for name, candidate in candidates.items():
        candidate.fit(X_train, y_train, sample_weight=train_weights)
        proba = candidate.predict_proba(X_test)
        pred  = candidate.classes_[np.argmax(proba, axis=1)]
        results[name] = {
            "model":    candidate,
            "accuracy": accuracy_score(y_test, pred),
            "log_loss": log_loss(y_test, proba, labels=list(candidate.classes_)),
            "pred":     pred,
        }
        print(f"  → {name:<24} accuracy {results[name]['accuracy'] * 100:5.2f}%   log-loss {results[name]['log_loss']:.4f}")

    # Pick the winner: highest accuracy, log-loss breaks ties
    best_name = max(results, key=lambda n: (results[n]["accuracy"], -results[n]["log_loss"]))
    model  = results[best_name]["model"]
    acc    = results[best_name]["accuracy"]
    y_pred = results[best_name]["pred"]

    # Poisson goal models for "most likely score" predictions
    goal_home = make_goal_model()
    goal_away = make_goal_model()
    goal_home.fit(X_train, train_df["home_goals"].values, sample_weight=train_weights)
    goal_away.fit(X_train, train_df["away_goals"].values, sample_weight=train_weights)
    mae_h = mean_absolute_error(test_df["home_goals"].values, goal_home.predict(X_test))
    mae_a = mean_absolute_error(test_df["away_goals"].values, goal_away.predict(X_test))
    print(f"  → Poisson goal models       MAE home {mae_h:.3f}   MAE away {mae_a:.3f}")

    # ── Step 4: Evaluate ──────────────────────────────────────
    step(4, f"Evaluating best model ({best_name}) on held-out test set...")
    sep()

    err = 1.0 - acc
    print(f"  Test Accuracy : {acc * 100:.2f}%")
    print(f"  Test Error    : {err * 100:.2f}%")
    print(f"  Log Loss      : {results[best_name]['log_loss']:.4f}")
    sep()
    print("  Classification Report:")
    report = classification_report(y_test, y_pred, labels=["H", "D", "A"],
                                   target_names=["Home Win", "Draw    ", "Away Win"])
    for line in report.strip().split("\n"):
        print(f"    {line}")
    sep()

    # Draw-threshold calibration: the argmax rule almost never picks "D"
    # (draw probabilities rarely exceed both H and A), so draw recall is
    # ~0. Try predicting D whenever P(D) clears a threshold, H/A argmax
    # otherwise, and report the best threshold found on the test set.
    # Evaluation-only: stored probabilities are unchanged.
    probas_best = model.predict_proba(X_test)
    classes = list(model.classes_)
    if "D" in classes:
        d_idx = classes.index("D")
        best_t, best_t_acc = None, acc
        masked = probas_best.copy()
        masked[:, d_idx] = -1.0  # argmax over H/A only
        ha_pred = np.array(classes)[np.argmax(masked, axis=1)]
        for t in np.arange(0.26, 0.42, 0.01):
            pred_t = np.where(probas_best[:, d_idx] >= t, "D", ha_pred)
            acc_t = accuracy_score(y_test, pred_t)
            if acc_t > best_t_acc:
                best_t, best_t_acc = float(t), acc_t
        if best_t is not None:
            print(f"  Draw calibration: predicting D at P(D) >= {best_t:.2f} lifts accuracy to {best_t_acc * 100:.2f}%")
        else:
            print("  Draw calibration: no threshold beats plain argmax on this test set")
    sep()

    # ── Market blending ───────────────────────────────────────
    # Market data only exists for recent matches (all in the test
    # window), so the classifier can't LEARN from it yet — training
    # rows all carry the -1 sentinel. Until enough seasons accumulate,
    # blend market probabilities into the model's output directly:
    #   final = (1-w) * model + w * market
    # with w chosen to minimize log-loss on the market-covered test
    # matches (out-of-sample for the model; one fitted scalar).
    blend_w = 0.0
    sub_rows = [i for i, mid in enumerate(test_df["match_id"].values) if mid in market_features]
    if len(sub_rows) >= 50:
        idx = np.array(sub_rows)
        cls_to_mkt = {"H": "mkt_home", "D": "mkt_draw", "A": "mkt_away"}
        mkt_probs = np.array([
            [market_features[test_df["match_id"].values[i]][cls_to_mkt[c]] for c in classes]
            for i in idx
        ])
        y_sub = y_test[idx]
        model_sub = probas_best[idx]
        ll_model = log_loss(y_sub, model_sub, labels=classes)
        ll_mkt = log_loss(y_sub, mkt_probs, labels=classes)
        best_ll = ll_model
        for w in np.arange(0.05, 1.0001, 0.05):
            ll = log_loss(y_sub, (1 - w) * model_sub + w * mkt_probs, labels=classes)
            if ll < best_ll:
                best_ll, blend_w = ll, float(w)
        blended_sub = (1 - blend_w) * model_sub + blend_w * mkt_probs
        acc_model = accuracy_score(y_sub, np.array(classes)[np.argmax(model_sub, axis=1)])
        acc_blend = accuracy_score(y_sub, np.array(classes)[np.argmax(blended_sub, axis=1)])
        print(f"  Market blend ({len(sub_rows)} test matches with market data):")
        print(f"    model alone : log-loss {ll_model:.4f}   accuracy {acc_model * 100:.2f}%")
        print(f"    market alone: log-loss {ll_mkt:.4f}")
        print(f"    best blend  : w={blend_w:.2f}  log-loss {best_ll:.4f}   accuracy {acc_blend * 100:.2f}%")
        sep()
    else:
        print(f"  Market blend: only {len(sub_rows)} test matches with market data — skipping (need 50+)")
        sep()

    def apply_blend(prob_map: dict, match_id) -> dict:
        mkt = market_features.get(match_id)
        if blend_w <= 0.0 or mkt is None:
            return prob_map
        return {
            "H": (1 - blend_w) * prob_map.get("H", 0.0) + blend_w * mkt["mkt_home"],
            "D": (1 - blend_w) * prob_map.get("D", 0.0) + blend_w * mkt["mkt_draw"],
            "A": (1 - blend_w) * prob_map.get("A", 0.0) + blend_w * mkt["mkt_away"],
        }

    def apply_lam_blend(lam_h: float, lam_a: float, match_id) -> tuple[float, float]:
        mkt = market_features.get(match_id)
        if blend_w <= 0.0 or mkt is None or mkt["mkt_xg_home"] < 0 or mkt["mkt_xg_away"] < 0:
            return lam_h, lam_a
        return (
            (1 - blend_w) * lam_h + blend_w * mkt["mkt_xg_home"],
            (1 - blend_w) * lam_a + blend_w * mkt["mkt_xg_away"],
        )

    model_dir = Path(__file__).parent / "model"
    model_dir.mkdir(exist_ok=True)
    joblib.dump(model,        model_dir / "match_predictor.joblib")
    joblib.dump(FEATURE_COLS, model_dir / "feature_cols.joblib")
    print(f"\n  Model saved → ai/model/match_predictor.joblib")

    # ── Step 5: Save predictions (honest backtest + upcoming) ─────
    step(5, "Saving predictions...")

    all_predictions: list[dict] = []

    # 5a — Backtest: only the temporal TEST set is honest — the model was
    #      trained exclusively on matches before the cutoff date, so for every
    #      match in test_df it truly had no knowledge of the future.
    test_probas = model.predict_proba(X_test)
    test_lam_h = np.clip(goal_home.predict(X_test), 0.05, 6.0)
    test_lam_a = np.clip(goal_away.predict(X_test), 0.05, 6.0)
    for idx, row in enumerate(test_df.itertuples(index=False)):
        prob_map = apply_blend(dict(zip(model.classes_, test_probas[idx])), row.match_id)
        blam_h, blam_a = apply_lam_blend(float(test_lam_h[idx]), float(test_lam_a[idx]), row.match_id)
        lh, la, sp = most_likely_score(blam_h, blam_a)
        all_predictions.append({
            "match_id":       row.match_id,
            "home_win_prob":  round(float(prob_map.get("H", 0.0)), 4),
            "draw_prob":      round(float(prob_map.get("D", 0.0)), 4),
            "away_win_prob":  round(float(prob_map.get("A", 0.0)), 4),
            "model_accuracy": round(float(acc), 4),
            "expected_home_goals": round(blam_h, 2),
            "expected_away_goals": round(blam_a, 2),
            "likely_home_score": lh,
            "likely_away_score": la,
            "score_prob": round(sp, 4),
        })
    print(f"  → {len(all_predictions):,} honest backtest predictions (from {cutoff_date} onwards)")

    # Refit on ALL finished data (with recency weighting) for upcoming predictions.
    all_weights = np.linspace(0.5, 1.0, len(feat_df))
    model.fit(feat_df[FEATURE_COLS].values, feat_df["outcome"].values, sample_weight=all_weights)
    goal_home.fit(feat_df[FEATURE_COLS].values, feat_df["home_goals"].values, sample_weight=all_weights)
    goal_away.fit(feat_df[FEATURE_COLS].values, feat_df["away_goals"].values, sample_weight=all_weights)

    # 5b — Upcoming: only predict if BOTH teams have real history.
    upcoming = sb_fetch(
        "matches",
        "id,home_team_id,away_team_id,kickoff_at",
        {"status": ["scheduled", "live", "halftime"]},
    )
    skipped = 0
    for match in upcoming:
        home_id, away_id = match["home_team_id"], match["away_team_id"]
        kickoff = pd.to_datetime(match["kickoff_at"], utc=True)

        # min_history=0: even a team with zero recorded matches (newly
        # promoted club, first World Cup appearance, ...) gets a
        # prediction via the league-average form fallback + neutral
        # (1500) Elo, rather than being skipped entirely.
        feats = build_row(
            team_history.get(home_id, []), team_history.get(away_id, []),
            kickoff, home_id, away_id, elo, min_history=0, global_form=GLOBAL_FORM,
        )
        if feats is None:
            skipped += 1
            continue
        feats.update(market_features.get(match["id"], MKT_DEFAULTS))

        x = np.array([[feats[col] for col in FEATURE_COLS]])
        proba    = model.predict_proba(x)[0]
        prob_map = apply_blend(dict(zip(model.classes_, proba)), match["id"])
        lam_h = float(np.clip(goal_home.predict(x)[0], 0.05, 6.0))
        lam_a = float(np.clip(goal_away.predict(x)[0], 0.05, 6.0))
        lam_h, lam_a = apply_lam_blend(lam_h, lam_a, match["id"])
        lh, la, sp = most_likely_score(lam_h, lam_a)
        all_predictions.append({
            "match_id":       match["id"],
            "home_win_prob":  round(float(prob_map.get("H", 0.0)), 4),
            "draw_prob":      round(float(prob_map.get("D", 0.0)), 4),
            "away_win_prob":  round(float(prob_map.get("A", 0.0)), 4),
            "model_accuracy": round(float(acc), 4),
            "expected_home_goals": round(lam_h, 2),
            "expected_away_goals": round(lam_a, 2),
            "likely_home_score": lh,
            "likely_away_score": la,
            "score_prob": round(sp, 4),
        })

    upcoming_saved = len(upcoming) - skipped
    print(f"  → {upcoming_saved:,} upcoming predictions  ({skipped} skipped — no history for team)")

    sb_upsert("match_predictions", all_predictions)
    print(f"  → {len(all_predictions):,} total predictions saved to Supabase ✓")
    print("\n  Done!\n")


if __name__ == "__main__":
    main()
