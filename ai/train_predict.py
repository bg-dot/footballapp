"""
FootLog Match Predictor
=======================
Trains a Random Forest classifier on historical match results and saves
win/draw/loss probability predictions for upcoming matches to Supabase.

Usage (run from project root):
    pip install -r ai/requirements.txt
    python ai/train_predict.py

Reads credentials from .env.local (Next.js convention).
"""

import os
import sys
import json
import warnings
from pathlib import Path
import requests
import numpy as np
import pandas as pd
from dotenv import load_dotenv
from sklearn.ensemble import RandomForestClassifier
from sklearn.model_selection import train_test_split
from sklearn.metrics import accuracy_score, classification_report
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
]
MIN_HISTORY = 3
N_FORM = 5
N_H2H  = 5


def step(n: int, msg: str) -> None:
    print(f"\n[{n}/{TOTAL_STEPS}] {msg}")


def sep() -> None:
    print("  " + "─" * 57)


# ── Feature helpers ──────────────────────────────────────────────────────────

def form_features(history: list) -> dict:
    if not history:
        return {"pts": 0.0, "gf": 0.0, "ga": 0.0, "win_rate": 0.0}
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


def build_row(home_hist, away_hist, kickoff, home_id, away_id) -> dict | None:
    ho = get_last(home_hist, kickoff, N_FORM)
    ao = get_last(away_hist, kickoff, N_FORM)
    if len(ho) < MIN_HISTORY or len(ao) < MIN_HISTORY:
        return None
    hh = get_last(home_hist, kickoff, N_FORM, home_only=True)
    aa = get_last(away_hist, kickoff, N_FORM, away_only=True)
    hf = form_features(ho); af = form_features(ao)
    hfh = form_features(hh) if hh else hf
    afa = form_features(aa) if aa else af
    h2h = h2h_features(home_hist, away_id, kickoff)
    return {
        "home_pts": hf["pts"], "home_gf": hf["gf"], "home_ga": hf["ga"], "home_win_rate": hf["win_rate"],
        "away_pts": af["pts"], "away_gf": af["gf"], "away_ga": af["ga"], "away_win_rate": af["win_rate"],
        "home_home_pts": hfh["pts"], "away_away_pts": afa["pts"],
        "h2h_home_pts": h2h["h2h_home_pts"], "h2h_draws": h2h["h2h_draws"], "h2h_away_pts": h2h["h2h_away_pts"],
        "pts_diff": hf["pts"] - af["pts"], "gf_diff": hf["gf"] - af["gf"], "ga_diff": hf["ga"] - af["ga"],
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

    # ── Step 2: Feature engineering ───────────────────────────
    step(2, "Engineering features (chronological form + H2H)...")

    team_history: dict[str, list] = {}
    features_list: list[dict] = []
    skipped = 0

    for _, row in df.iterrows():
        home_id, away_id, kickoff = row["home_team_id"], row["away_team_id"], row["kickoff_at"]
        hh = team_history.get(home_id, [])
        ah = team_history.get(away_id, [])

        feats = build_row(hh, ah, kickoff, home_id, away_id)
        if feats is None:
            skipped += 1
        else:
            feats["match_id"]   = row["id"]
            feats["outcome"]    = row["outcome"]
            feats["kickoff_at"] = kickoff          # kept for temporal split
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

    feat_df = pd.DataFrame(features_list).sort_values("kickoff_at").reset_index(drop=True)
    print(f"  → {len(feat_df):,} usable matches  (skipped {skipped:,} with < {MIN_HISTORY} prior games per team)")

    # ── Step 3: Train ─────────────────────────────────────────
    # Temporal split: train on oldest 80%, test on newest 20%.
    # This ensures the model never sees future matches when predicting past ones.
    step(3, "Training Random Forest classifier (temporal split)...")

    split_idx = int(len(feat_df) * 0.80)
    train_df  = feat_df.iloc[:split_idx]
    test_df   = feat_df.iloc[split_idx:]

    X_train, y_train = train_df[FEATURE_COLS].values, train_df["outcome"].values
    X_test,  y_test  = test_df[FEATURE_COLS].values,  test_df["outcome"].values

    cutoff_date = test_df["kickoff_at"].iloc[0].strftime("%Y-%m-%d")
    print(f"  → Train: {len(X_train):,} matches (up to {train_df['kickoff_at'].iloc[-1].strftime('%Y-%m-%d')})")
    print(f"  → Test : {len(X_test):,}  matches (from {cutoff_date} onwards — genuine out-of-sample)")

    model = RandomForestClassifier(
        n_estimators=300, max_depth=10, min_samples_leaf=15,
        class_weight="balanced", random_state=42, n_jobs=-1,
    )

    # Weight recent matches more heavily so the model doesn't treat a 2015
    # match the same as a 2024 one. Each match's weight grows linearly with
    # its position in the sorted (oldest→newest) training set.
    train_weights = np.linspace(0.5, 1.0, len(X_train))
    model.fit(X_train, y_train, sample_weight=train_weights)

    # ── Step 4: Evaluate ──────────────────────────────────────
    step(4, "Evaluating model on held-out test set...")
    sep()

    y_pred = model.predict(X_test)
    acc = accuracy_score(y_test, y_pred)
    err = 1.0 - acc

    print(f"  Test Accuracy : {acc * 100:.2f}%")
    print(f"  Test Error    : {err * 100:.2f}%")
    sep()
    print("  Classification Report:")
    report = classification_report(y_test, y_pred, labels=["H", "D", "A"],
                                   target_names=["Home Win", "Draw    ", "Away Win"])
    for line in report.strip().split("\n"):
        print(f"    {line}")
    sep()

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
    for idx, row in enumerate(test_df.itertuples(index=False)):
        prob_map = dict(zip(model.classes_, test_probas[idx]))
        all_predictions.append({
            "match_id":       row.match_id,
            "home_win_prob":  round(float(prob_map.get("H", 0.0)), 4),
            "draw_prob":      round(float(prob_map.get("D", 0.0)), 4),
            "away_win_prob":  round(float(prob_map.get("A", 0.0)), 4),
            "model_accuracy": round(float(acc), 4),
        })
    print(f"  → {len(all_predictions):,} honest backtest predictions (from {cutoff_date} onwards)")

    # Refit on ALL finished data (with recency weighting) for upcoming predictions.
    all_weights = np.linspace(0.5, 1.0, len(feat_df))
    model.fit(feat_df[FEATURE_COLS].values, feat_df["outcome"].values, sample_weight=all_weights)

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

        hh = team_history.get(home_id, [])
        ah = team_history.get(away_id, [])
        ho = get_last(hh, kickoff, N_FORM)
        ao = get_last(ah, kickoff, N_FORM)

        if not ho or not ao:
            skipped += 1
            continue

        hfh  = get_last(hh, kickoff, N_FORM, home_only=True)
        afa  = get_last(ah, kickoff, N_FORM, away_only=True)
        hf   = form_features(ho);  af   = form_features(ao)
        hfhf = form_features(hfh) if hfh else hf
        afaf = form_features(afa) if afa else af
        h2h  = h2h_features(hh, away_id, kickoff)

        x = np.array([[
            hf["pts"], hf["gf"], hf["ga"], hf["win_rate"],
            af["pts"], af["gf"], af["ga"], af["win_rate"],
            hfhf["pts"], afaf["pts"],
            h2h["h2h_home_pts"], h2h["h2h_draws"], h2h["h2h_away_pts"],
            hf["pts"] - af["pts"], hf["gf"] - af["gf"], hf["ga"] - af["ga"],
        ]])

        proba    = model.predict_proba(x)[0]
        prob_map = dict(zip(model.classes_, proba))
        all_predictions.append({
            "match_id":       match["id"],
            "home_win_prob":  round(float(prob_map.get("H", 0.0)), 4),
            "draw_prob":      round(float(prob_map.get("D", 0.0)), 4),
            "away_win_prob":  round(float(prob_map.get("A", 0.0)), 4),
            "model_accuracy": round(float(acc), 4),
        })

    upcoming_saved = len(upcoming) - skipped
    print(f"  → {upcoming_saved:,} upcoming predictions  ({skipped} skipped — no history for team)")

    sb_upsert("match_predictions", all_predictions)
    print(f"  → {len(all_predictions):,} total predictions saved to Supabase ✓")
    print("\n  Done!\n")


if __name__ == "__main__":
    main()
