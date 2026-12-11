"""Learned Stage 1 detectors on the seven smoke channels.

* smoke_if   : one Isolation Forest per smoke channel on [x, mean10, slope10, std10]
               (repo IF_PARAMS), each score / its out-of-fold 0.999 clean-air level,
               max-fused (repo src/evaluate_chained.py with plume_t removed).
* ocsvm      : One-Class SVM, RBF, nu=0.05, gamma='scale', on the 28 standardized features.
* ae         : autoencoder 28-16-6-16-28 (ReLU, Adam, lr 1e-3, early stopping), MSE score.
* ocsvm_tuned, ae_tuned : gamma (x1, x0.1, x0.01, x0.001 of 'scale') or bottleneck
               width (2, 6, 12) picked INSIDE each outer fold by inner GroupKFold on
               the training tests: the value with the lowest mean inner latency at the
               q = 1.0 inner threshold (missed tests count as 900 s).

All models fit on the last 120 s of training clean air. Thresholds are quantiles of
out-of-fold (inner GroupKFold, 4 folds) clean-air scores, as in the repository.
Usage: python stage1_learned.py {loto|loso} {smoke_if|ocsvm|ae|ocsvm_tuned|ae_tuned}
"""
from __future__ import annotations

import sys
import warnings

import numpy as np
import pandas as pd
from joblib import Parallel, delayed
from sklearn.ensemble import IsolationForest
from sklearn.exceptions import ConvergenceWarning
from sklearn.model_selection import GroupKFold
from sklearn.neural_network import MLPRegressor
from sklearn.preprocessing import StandardScaler
from sklearn.svm import OneClassSVM

from common import M_SWEEP, Q_SWEEP, SMOKE, WORK, ec, events, load_cache, sessions, sustained

warnings.filterwarnings("ignore", category=ConvergenceWarning)
C = load_cache()
T = C["ticks"]
T = T[T["armed"]].reset_index(drop=True)
TID, TT, TREL = T["test_id"].to_numpy(), T["Time"].to_numpy(), T["t_rel"].to_numpy()
CLEAN = (T["phase"] == "clean").to_numpy()
FITROW = CLEAN & (TREL >= -120)
GROUPS = {c: [f"{c}{s}" for s in ["", "_mean10", "_slope10", "_std10"]] for c in SMOKE}
FEATS = [f for g in GROUPS.values() for f in g]
XALL = T[FEATS].fillna(0).to_numpy()
IFP = dict(n_estimators=200, max_samples=256, random_state=0, n_jobs=1)
MISS = 900.0


# ------------------------------------------------------------------ models
class SmokeIF:
    def fit(self, rows):
        self.m = {g: IsolationForest(**IFP).fit(XALL[rows][:, [FEATS.index(c) for c in cols]])
                  for g, cols in GROUPS.items()}
        return self

    def raw(self, rows):
        return {g: -m.score_samples(XALL[rows][:, [FEATS.index(c) for c in GROUPS[g]]])
                for g, m in self.m.items()}


class OCSVM:
    def __init__(self, gmul=1.0):
        self.gmul = gmul

    def fit(self, rows):
        self.sc = StandardScaler().fit(XALL[rows])
        X = self.sc.transform(XALL[rows])
        g = self.gmul / (X.shape[1] * X.var())
        self.m = OneClassSVM(kernel="rbf", nu=0.05, gamma=g).fit(X)
        return self

    def score(self, rows):
        return -self.m.decision_function(self.sc.transform(XALL[rows]))


class AE:
    def __init__(self, width=6):
        self.width = width

    def fit(self, rows):
        self.sc = StandardScaler().fit(XALL[rows])
        X = self.sc.transform(XALL[rows])
        self.m = MLPRegressor(hidden_layer_sizes=(16, self.width, 16), activation="relu",
                              solver="adam", learning_rate_init=1e-3, max_iter=300,
                              early_stopping=True, validation_fraction=0.1,
                              n_iter_no_change=10, random_state=0).fit(X, X)
        return self

    def score(self, rows):
        X = self.sc.transform(XALL[rows])
        return np.mean((self.m.predict(X) - X) ** 2, axis=1)


# --------------------------------------------- generic out-of-fold calibration
def ifo_score(model_fn, train_tests, target_rows):
    """Fit on training tests; return the target rows' fused score plus OOF clean scores."""
    tests = np.array(sorted(train_tests))
    cal = np.isin(TID, tests) & CLEAN
    oof = np.full(len(T), np.nan)
    oof_g = {}
    for tr_i, va_i in GroupKFold(4).split(tests, groups=tests):
        m = model_fn().fit(np.isin(TID, tests[tr_i]) & FITROW)
        va = cal & np.isin(TID, tests[va_i])
        if isinstance(m, SmokeIF):
            for g, v in m.raw(va).items():
                oof_g.setdefault(g, np.full(len(T), np.nan))[va] = v
        else:
            oof[va] = m.score(va)
    m = model_fn().fit(np.isin(TID, tests) & FITROW)
    if isinstance(m, SmokeIF):
        ref = {g: np.nanquantile(sustained(TID[cal], TT[cal], oof_g[g][cal]), 0.999) for g in GROUPS}
        oof[cal] = np.max([oof_g[g][cal] / ref[g] for g in GROUPS], axis=0)
        raw = m.raw(target_rows)
        tgt = np.max([raw[g] / ref[g] for g in GROUPS], axis=0)
    else:
        tgt = m.score(target_rows)
    return tgt, oof, cal


def latencies(score_rows, s, thr, tests):
    sN = np.full(len(T), np.nan)
    sN[score_rows] = sustained(TID[score_rows], TT[score_rows], s)
    out = {}
    for tid in tests:
        idx = np.flatnonzero(TID == tid)
        ev = events(np.nan_to_num(sN[idx], nan=-np.inf) > thr, TREL[idx], np.ones(len(idx), bool))
        out[tid] = ev
    return out


def choose(kind, train_tests):
    """Inner selection of gamma multiplier / bottleneck width on training tests only."""
    grid = [1.0, 0.1, 0.01, 0.001] if kind == "ocsvm_tuned" else [2, 6, 12]
    tests = np.array(sorted(train_tests))
    best, best_v = None, np.inf
    for val in grid:
        lat = []
        for tr_i, va_i in GroupKFold(4).split(tests, groups=tests):
            fn = (lambda: OCSVM(val)) if kind == "ocsvm_tuned" else (lambda: AE(val))
            tr_tests = tests[tr_i]
            # inner-inner calibration kept simple: threshold = max clean score of inner train tests
            m = fn().fit(np.isin(TID, tr_tests) & FITROW)
            cal = np.isin(TID, tr_tests) & CLEAN
            thr = np.nanmax(sustained(TID[cal], TT[cal], m.score(cal)))
            va = np.isin(TID, tests[va_i])
            ev = latencies(va, m.score(va), thr, tests[va_i])
            lat += [e["alert_s"] if np.isfinite(e["alert_s"]) else MISS for e in ev.values()]
        v = float(np.mean(lat))
        if v < best_v:
            best, best_v = val, v
    return best


def run_fold(kind, held_out):
    train = [t for t in np.unique(TID) if t not in held_out]
    sel = None
    if kind == "smoke_if":
        fn = SmokeIF
    elif kind == "ocsvm":
        fn = lambda: OCSVM(1.0)
    elif kind == "ae":
        fn = lambda: AE(6)
    else:
        sel = choose(kind, train)
        fn = (lambda: OCSVM(sel)) if kind == "ocsvm_tuned" else (lambda: AE(sel))
    tgt_rows = np.isin(TID, held_out)
    tgt, oof, cal = ifo_score(fn, train, tgt_rows)
    sN_cal = sustained(TID[cal], TT[cal], oof[cal])
    base = {q: float(np.nanquantile(sN_cal, q)) for q in Q_SWEEP}
    ops = [(f"q{q}", base[q]) for q in Q_SWEEP] + [(f"m{m}", base[1.0] * m) for m in M_SWEEP]
    rows = []
    for op, thr in ops:
        for tid, ev in latencies(tgt_rows, tgt, thr, held_out).items():
            rows.append({"detector": kind, "op": op, "test_id": int(tid), "alert_s": ev["alert_s"],
                         "fa_events": ev["fa_events"], "clean_armed_s": ev["clean_armed_s"],
                         "selected": sel})
    return rows


def main():
    scheme, kind = sys.argv[1], sys.argv[2]
    tests = sorted(np.unique(TID))
    if scheme == "loto":
        folds = [[t] for t in tests]
    else:
        S = sessions(C["man"])
        by = {}
        for t in tests:
            by.setdefault(S[t], []).append(t)
        folds = list(by.values())
    res = Parallel(n_jobs=2)(delayed(run_fold)(kind, f) for f in folds)
    out = pd.DataFrame([r for rs in res for r in rs]).assign(scheme=scheme)
    out.to_csv(WORK / f"stage1_{kind}_{scheme}.csv", index=False)
    print(kind, scheme, "done;", out.groupby("op").alert_s.median().to_dict().get("q1.0"))


if __name__ == "__main__":
    main()
