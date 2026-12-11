"""Stage 2 material identification, baselines and confound controls.

Classifiers (fit per fold on heater-aligned training windows starting 0, 10, ..., 570 s):
  rf   : repository RF_PARAMS (500 trees, min leaf 2, sqrt features, balanced_subsample),
         median imputer fit per fold.
  lr   : median imputer -> StandardScaler -> multinomial LogisticRegression (C = 1.0).
  hgb  : HistGradientBoosting (100 iterations, 15 leaves, native NaN handling).
  knn  : median imputer -> StandardScaler -> 5-NN, Euclidean distance.
Feature sets: 'all' = 128 window features, 'smoke' = the 113 not derived from plume_t.
Decisions per test: steady-state (gated ticks 149-599 s after heater-on, mean probability),
first alarmed tick, and smoke-gate (smoke-only gate, offsets counted from its first alarm).
Usage: python stage2.py {loto|loso}
"""
from __future__ import annotations

import json
import pickle
import sys

import numpy as np
import pandas as pd
from joblib import Parallel, delayed
from sklearn.ensemble import HistGradientBoostingClassifier, RandomForestClassifier
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression
from sklearn.neighbors import KNeighborsClassifier
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

from common import WORK, ec, load_cache, sessions

C = load_cache()
W = C["wins"]
LAB = C["labels"]
MAN = C["man"].set_index("test_id")
RT = MAN["psi101_rt_r0"].astype(float).to_dict()
FEAT_ALL = list(ec.WIN_FEATS)
FEAT_SMOKE = [f for f in FEAT_ALL if not f.startswith("plume_t")]
STEADY = (ec.STEADY_FROM_END, ec.LAST_WIN_END)   # (149, 599)


def make(kind):
    if kind == "rf":
        return make_pipeline(SimpleImputer(strategy="median", keep_empty_features=True),
                             RandomForestClassifier(n_estimators=500, min_samples_leaf=2,
                                                    max_features="sqrt",
                                                    class_weight="balanced_subsample",
                                                    random_state=0, n_jobs=1))
    if kind == "lr":
        return make_pipeline(SimpleImputer(strategy="median", keep_empty_features=True),
                             StandardScaler(), LogisticRegression(C=1.0, max_iter=5000))
    if kind == "hgb":
        return HistGradientBoostingClassifier(max_iter=100, max_leaf_nodes=15, random_state=0)
    if kind == "knn":
        return make_pipeline(SimpleImputer(strategy="median", keep_empty_features=True),
                             StandardScaler(), KNeighborsClassifier(n_neighbors=5))
    raise ValueError(kind)



def decide(model, Xw, times, t_rel, alarm, frame, clock0):
    """Return (steady-state prediction, probability vector) for one test."""
    g = frame.loc[times[alarm]]
    g = g[g["rows"] >= ec.MIN_ROWS]
    rel = g["t_rel"].to_numpy() - clock0
    sel = (rel >= STEADY[0]) & (rel <= STEADY[1])
    if not sel.any():
        return None, None
    p = model.predict_proba(Xw(g[sel]))
    pm = p.mean(0)
    return model.classes_[pm.argmax()], pm


def run_fold(held, gates, kinds):
    train = [t for t in sorted(LAB) if t not in held]
    tw = ec.aligned_windows(W[W["test_id"].isin(train)])
    y = tw["test_id"].map(LAB).to_numpy()
    rows = []
    for fs in ["all", "smoke"]:
        cols = FEAT_ALL if fs == "all" else FEAT_SMOKE
        Xtr = tw[cols].to_numpy()
        for kind in kinds:
            m = make(kind).fit(Xtr, y)
            for tid in held:
                def Xw(df, cols=cols):
                    return df[cols].to_numpy()

                frame = W[W["test_id"] == tid].set_index("Time")
                out = {"test_id": int(tid), "truth": LAB[tid], "clf": kind, "features": fs}
                for gname in ["fused8", "smoke7"]:
                    gm = gates[gname][tid]
                    first = np.flatnonzero(gm["alarm"] & (gm["t_rel"] >= 0))
                    clock = 0 if gname == "fused8" else (gm["t_rel"][first[0]] if len(first) else 0)
                    pred, pm = decide(m, Xw, gm["Time"], gm["t_rel"], gm["alarm"], frame, clock)
                    out[f"pred_{gname}"] = pred
                    if gname == "fused8":
                        out["proba"] = None if pm is None else dict(zip(m.classes_, pm))
                        out["first_alarm_s"] = float(gm["t_rel"][first[0]]) if len(first) else np.nan
                        if len(first) and gm["Time"][first[0]] in frame.index:
                            fr = frame.loc[[gm["Time"][first[0]]]]
                            out["pred_first_tick"] = (m.classes_[m.predict_proba(Xw(fr)).argmax()]
                                                      if fr["rows"].iloc[0] >= ec.MIN_ROWS else None)
                rows.append(out)
    return rows


def confounds():
    tests = sorted(LAB)
    rows = []
    # 1) setpoint only, 1-NN with majority among tied nearest training tests
    for tid in tests:
        tr = [t for t in tests if t != tid]
        d = np.array([abs(RT[t] - RT[tid]) for t in tr])
        near = [LAB[t] for t, dd in zip(tr, d) if dd == d.min()]
        rows.append({"control": "setpoint_1nn", "test_id": tid, "truth": LAB[tid],
                     "pred": pd.Series(near).mode().iloc[0]})
    # 2) pre-smoke window ending 19 s after heater-on; RF trained on the same window of training tests
    pre = W[W["t_rel"] == 19].set_index("test_id")
    tc_cols = [f for f in FEAT_ALL if f.startswith("plume_t")]
    for name, cols in [("presmoke_tc", tc_cols), ("presmoke_smoke", FEAT_SMOKE)]:
        for tid in tests:
            tr = [t for t in tests if t != tid]
            m = make("rf").fit(pre.loc[tr, cols].to_numpy(), [LAB[t] for t in tr])
            rows.append({"control": name, "test_id": tid, "truth": LAB[tid],
                         "pred": m.predict(pre.loc[[tid], cols].to_numpy())[0]})
    return pd.DataFrame(rows)


def kapton_setpoint():
    """Within Kapton: do steady smoke features predict the heater setpoint? (LOTO RF regression)"""
    from scipy.stats import spearmanr
    from sklearn.ensemble import RandomForestRegressor
    k = [t for t in sorted(LAB) if LAB[t] == "Kapton"]
    aw = ec.aligned_windows(W[W["test_id"].isin(k)])
    aw = aw[aw["t_rel"] >= STEADY[0]]
    X = aw.groupby("test_id")[FEAT_SMOKE].mean()
    X = X.fillna(X.median())
    y = np.array([RT[t] for t in X.index])
    pred = []
    for i, t in enumerate(X.index):
        m = RandomForestRegressor(n_estimators=500, min_samples_leaf=2, random_state=0)
        m.fit(X.drop(index=t).to_numpy(), np.delete(y, i))
        pred.append(m.predict(X.loc[[t]].to_numpy())[0])
    rho, p = spearmanr(y, pred)
    return {"n": len(y), "rt": y.tolist(), "pred": pred, "spearman_rho": rho, "p": p}


def main():
    scheme = sys.argv[1]
    with open(WORK / f"gates_{scheme}.pkl", "rb") as f:
        gates = pickle.load(f)
    tests = sorted(LAB)
    if scheme == "loto":
        folds, kinds = [[t] for t in tests], ["rf", "lr", "hgb", "knn"]
    else:
        S = sessions(C["man"])
        by = {}
        for t in tests:
            by.setdefault(S[t], []).append(t)
        folds, kinds = list(by.values()), ["rf"]
    res = Parallel(n_jobs=2)(delayed(run_fold)(f, gates, kinds) for f in folds)
    out = pd.DataFrame([r for rs in res for r in rs]).assign(scheme=scheme)
    out.drop(columns=["proba"]).to_csv(WORK / f"stage2_{scheme}.csv", index=False)
    if scheme == "loto":
        confounds().to_csv(WORK / "confounds.csv", index=False)
        (WORK / "kapton_setpoint.json").write_text(json.dumps(kapton_setpoint(), indent=1, default=float))
    acc = out.assign(ok=out.pred_fused8 == out.truth).groupby(["clf", "features"]).ok.sum()
    print(scheme, acc.to_dict())


if __name__ == "__main__":
    main()
