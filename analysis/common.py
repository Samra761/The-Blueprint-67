"""Shared helpers for the paper analyses (rebuilt baselines and new experiments).

All features come from the repository's own causal pipeline
(src/evaluate_chained.py: arming baseline, trailing windows), cached once by
build_cache.py. Every fitted quantity is fit on the 40 training tests of each
leave-one-test-out fold (or the 8 training sessions under LOSO).
"""
from __future__ import annotations

import pickle
import sys
from pathlib import Path

import numpy as np
import pandas as pd

REPO = Path(__file__).resolve().parents[1]          # repository root
WORK = REPO / "results" / "paper"                    # all outputs of these analyses
WORK.mkdir(parents=True, exist_ok=True)
sys.path.insert(0, str(REPO / "src"))
import evaluate_chained as ec  # noqa: E402

SMOKE = ["iss_obs", "iss_sct", "sts", "ion_a", "ion_b", "ptrak", "dtb"]
FLIGHT = ["iss_obs", "iss_sct", "sts", "ion_a", "ion_b"]   # flight / commercial smoke detectors
N = 3                                                      # persistence (ticks)
Q_SWEEP = [0.95, 0.99, 0.995, 0.999, 1.0]
M_SWEEP = [1.25, 1.5, 2.0, 3.0, 5.0, 10.0]


def load_cache():
    if not (WORK / "cache.pkl").exists():
        raise SystemExit("run `python analysis/build_cache.py` first")
    with open(WORK / "cache.pkl", "rb") as f:
        return pickle.load(f)


def sustained(tid, t, s, n=N):
    return ec.sustained(np.asarray(tid), np.asarray(t), np.asarray(s, float), n)


def sessions(man: pd.DataFrame) -> dict[int, str]:
    return dict(zip(man["test_id"], man["psi101_date"]))


def events(alarm, t_rel, armed):
    return ec.alarm_events(np.asarray(alarm, bool), np.asarray(t_rel), np.asarray(armed, bool))
