"""Fully smoke-only identification trained on alarm-timed windows, and per-material recall.

stage2.py trains every classifier on windows timed from heater-on and, for the smoke-only
pipeline, tests on windows timed from the smoke-forest alarm, so its test windows run past the
training range. Here the smoke-only Random Forest is also TRAINED on alarm-timed windows: for each
training test, windows ending 29, 39, ..., 599 s after that test's first smoke7 alarm. Decisions are
made exactly as in stage2.py (alarmed ticks, windows ending 149-599 s after the alarm, mean
probability). Training tests' alarm times come from their own LOTO gate (gates_loto.pkl); that
gate saw the held-out test's clean air but never its labels.

Also writes per-material recall with Clopper-Pearson 95% intervals for four configurations:
fused gate + smoke & TC features, fused gate + smoke features, the stage2.py smoke-only pipeline
(heater-timed training), and this alarm-timed smoke-only pipeline.
Usage: python analysis/smoke_pipeline.py      (needs gates_loto.pkl and stage2_loto.csv)
"""
from __future__ import annotations

import json
import pickle

import numpy as np
import pandas as pd
from joblib import Parallel, delayed
from scipy.stats import beta, binomtest

import stage2 as s2
from common import WORK, ec

with open(WORK / "gates_loto.pkl", "rb") as f:
    G = pickle.load(f)["smoke7"]
W, LAB = s2.W, s2.LAB
TESTS = sorted(LAB)
ENDS = np.arange(ec.WIN - 1, ec.T_MAX, ec.STRIDE)          # 29, 39, ..., 599


def first_alarm(tid):
    g = G[tid]
    k = np.flatnonzero(g["alarm"] & (g["t_rel"] >= 0))
    return float(g["t_rel"][k[0]]) if len(k) else None


ALARM = {t: first_alarm(t) for t in TESTS}


def alarm_windows(train):
    parts = []
    for t in train:
        a = ALARM[t]
        if a is None:
            continue
        w = W[(W["test_id"] == t) & (W["rows"] >= ec.MIN_ROWS)]
        parts.append(w[(w["t_rel"] - a).isin(ENDS)])
    return pd.concat(parts)


def fold(tid):
    train = [t for t in TESTS if t != tid]
    tw = alarm_windows(train)
    m = s2.make("rf").fit(tw[s2.FEAT_SMOKE].to_numpy(), tw["test_id"].map(LAB).to_numpy())
    g = G[tid]
    frame = W[W["test_id"] == tid].set_index("Time")
    pred, _ = s2.decide(m, lambda df: df[s2.FEAT_SMOKE].to_numpy(), g["Time"], g["t_rel"], g["alarm"],
                        frame, ALARM[tid] if ALARM[tid] is not None else 0)
    return {"test_id": tid, "truth": LAB[tid], "pred_alarm_trained": pred, "alarm_s": ALARM[tid],
            "n_train_windows": len(tw)}


def cp(k, n):
    lo = 0.0 if k == 0 else beta.ppf(0.025, k, n - k + 1)
    hi = 1.0 if k == n else beta.ppf(0.975, k + 1, n - k)
    return [k, n, k / n if n else None, lo, hi]


def main():
    res = pd.DataFrame(Parallel(n_jobs=2)(delayed(fold)(t) for t in TESTS)).set_index("test_id")
    s2loto = pd.read_csv(WORK / "stage2_loto.csv")
    rf = s2loto[s2loto.clf == "rf"]
    preds = {"fused_all": rf[rf.features == "all"].set_index("test_id").pred_fused8,
             "fused_smoke": rf[rf.features == "smoke"].set_index("test_id").pred_fused8,
             "smokeonly_heater_trained": rf[rf.features == "smoke"].set_index("test_id").pred_smoke7,
             "smokeonly_alarm_trained": res.pred_alarm_trained}
    truth = res.truth
    out = {"overall": {}, "per_material": {}, "confusion_alarm_trained": None}
    for k, p in preds.items():
        p = p.reindex(truth.index)
        ok = (p == truth)
        c = cp(int(ok.sum()), len(ok))
        out["overall"][k] = c + [float(binomtest(int(ok.sum()), len(ok), 0.2, alternative="greater").pvalue)]
        out["per_material"][k] = {m: cp(int(ok[truth == m].sum()), int((truth == m).sum())) for m in sorted(truth.unique())}
    out["confusion_alarm_trained"] = pd.crosstab(truth, preds["smokeonly_alarm_trained"].reindex(truth.index).fillna("none")).to_dict()
    out["confusion_fused_smoke"] = pd.crosstab(truth, preds["fused_smoke"].reindex(truth.index).fillna("none")).to_dict()
    res.to_csv(WORK / "smoke_pipeline.csv")
    (WORK / "smoke_pipeline.json").write_text(json.dumps(out, indent=1, default=float))
    for k, v in out["overall"].items():
        print(k, v)
    for k, v in out["per_material"].items():
        print(k, {m: (x[0], x[1]) for m, x in v.items()})


if __name__ == "__main__":
    main()
