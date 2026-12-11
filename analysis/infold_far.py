"""Matched-false-alarm comparison with the operating point chosen INSIDE each fold (no oracle).

For each outer fold (LOTO-41, and LOSO by flight date), every detector picks its operating point
from the same grid (q in Q_SWEEP, then multiples m in M_SWEEP, ordered from most to least
sensitive) by inner 4-fold grouped cross-validation on the training tests only: the chosen point
is the most sensitive one whose inner false-alarm rate (events per hour of inner held-out clean
air) is at or below the target. Targets: 0.42 per hour (one event in the full 2.37 h) and 0.
That point is then calibrated on all training tests and applied unchanged to the held-out test.
The ISS scatter alarm is selected by the same rule, so the comparison is symmetric.

Paired tests on per-test latency vs the ISS alarm: Wilcoxon signed-rank (zeros dropped, as in
make_tables.py), Wilcoxon with Pratt's zero handling, and an exact sign test on non-tied tests.
Output: results/paper/infold_far.csv (per test) and infold_far_summary.json.
Usage: python analysis/infold_far.py
"""
from __future__ import annotations

import json

import numpy as np
import pandas as pd
from scipy.stats import binomtest, wilcoxon
from sklearn.model_selection import GroupKFold

import stage1_simple as s1
from common import FLIGHT, M_SWEEP, Q_SWEEP, SMOKE, WORK, events, sessions, sustained

OPS = [("q", q) for q in Q_SWEEP] + [("m", m) for m in M_SWEEP]      # most -> least sensitive
TARGETS = {"far042": 0.42, "far0": 0.0}
DETS = {"smoke_thr": SMOKE, "flight_thr": FLIGHT, **{f"loco_{c}": [x for x in SMOKE if x != c] for c in SMOKE}, "iss": None}
TID, TT, TREL, CLEAN = s1.tid_all, s1.t_all, s1.trel_all, s1.clean_all


def score(det, train_mask):
    return s1.SCORES_FIXED["iss"] if det == "iss" else s1.thr_detector(DETS[det], train_mask)


def thresholds(sN, cal):
    base = {q: float(np.nanquantile(sN[cal], q)) for q in Q_SWEEP}
    return [base[v] if k == "q" else base[1.0] * v for k, v in OPS]


def run_tests(sN, tests, thr):
    """Latency and FA events of each test at one threshold."""
    out = {}
    for t in tests:
        idx = np.flatnonzero(TID == t)
        al = np.nan_to_num(sN[idx], nan=-np.inf) > thr
        out[t] = events(al, TREL[idx], np.ones(len(idx), bool))
    return out


def inner_rates(det, train_tests):
    """Inner 4-fold grouped CV on the training tests -> false alarms per hour at each operating point."""
    train_tests = np.array(train_tests)
    fa = np.zeros(len(OPS)); hrs = 0.0
    for a, b in GroupKFold(4).split(train_tests, groups=train_tests):
        inner_train = np.isin(TID, train_tests[a])
        sN = sustained(TID, TT, score(det, inner_train))
        thr = thresholds(sN, inner_train & CLEAN)
        for j, th in enumerate(thr):
            ev = run_tests(sN, train_tests[b], th)
            fa[j] += sum(e["fa_events"] for e in ev.values())
        hrs += sum(e["clean_armed_s"] for e in run_tests(sN, train_tests[b], np.inf).values()) / 3600
    return fa / hrs


def choose(rate, target):
    """Most sensitive operating point whose inner false-alarm rate meets the target."""
    ok = np.flatnonzero(rate <= target + 1e-12)
    return int(ok[0]) if len(ok) else len(OPS) - 1


def run(folds, scheme):
    rows = []
    tests = sorted(np.unique(TID))
    for held in folds:
        train = [t for t in tests if t not in held]
        train_mask = np.isin(TID, train)
        for det in DETS:
            sN = sustained(TID, TT, score(det, train_mask))
            thr = thresholds(sN, train_mask & CLEAN)
            rate = inner_rates(det, train)
            for tname, target in TARGETS.items():
                j = choose(rate, target)
                for t, ev in run_tests(sN, held, thr[j]).items():
                    rows.append({"scheme": scheme, "target": tname, "detector": det, "test_id": int(t),
                                 "op": f"{OPS[j][0]}{OPS[j][1]}", "alert_s": ev["alert_s"],
                                 "fa_events": ev["fa_events"], "clean_armed_s": ev["clean_armed_s"]})
    return rows


def paired(d, det):
    a = d[d.detector == det].set_index("test_id").alert_s
    b = d[d.detector == "iss"].set_index("test_id").alert_s.reindex(a.index)
    diff = (a.fillna(np.inf) - b.fillna(np.inf)).to_numpy()
    fin = diff[np.isfinite(diff)]
    nz = fin[fin != 0]
    e, l = int((diff < 0).sum()), int((diff > 0).sum())
    return {"earlier": e, "tie": int((diff == 0).sum()), "later": l,
            "median_paired_diff": float(np.median(fin)),
            "p_wilcoxon": float(wilcoxon(nz).pvalue) if len(nz) else None,
            "p_wilcoxon_pratt": float(wilcoxon(fin, zero_method="pratt").pvalue) if len(nz) else None,
            "p_sign": float(binomtest(e, e + l, 0.5).pvalue) if e + l else None}


def boot_p90(d, det, n=10000, seed=0):
    """Paired bootstrap over tests: 95% CI of P90(detector) - P90(ISS), both from the same resample."""
    a = d[d.detector == det].set_index("test_id").alert_s
    b = d[d.detector == "iss"].set_index("test_id").alert_s.reindex(a.index)
    A, B = a.to_numpy(float), b.to_numpy(float)
    rng = np.random.default_rng(seed)
    idx = rng.integers(0, len(A), size=(n, len(A)))
    dif = np.nanquantile(A[idx], 0.9, axis=1) - np.nanquantile(B[idx], 0.9, axis=1)
    return [float(np.quantile(dif, 0.025)), float(np.quantile(dif, 0.975))]


def summarise(df):
    out = {}
    for (scheme, target), d in df.groupby(["scheme", "target"]):
        hrs = d[d.detector == "iss"].clean_armed_s.sum() / 3600
        for det in DETS:
            g = d[d.detector == det]
            a = g.alert_s
            r = {"detected": int(a.notna().sum()), "median": float(a.median()), "p90": float(a.quantile(0.9)),
                 "fa": int(g.fa_events.sum()), "far": float(g.fa_events.sum() / hrs),
                 "ops_chosen": g.op.value_counts().to_dict()}
            if det != "iss":
                r.update(paired(d, det))
                r["p90_change_ci"] = boot_p90(d, det)
            out[f"{scheme}|{target}|{det}"] = r
    return out


def main():
    tests = sorted(np.unique(TID))
    S = sessions(s1.C["man"])
    by = {}
    for t in tests:
        by.setdefault(S[t], []).append(t)
    rows = run([[t] for t in tests], "loto") + run(list(by.values()), "loso")
    df = pd.DataFrame(rows)
    df = df[df.target == "far042"]           # both targets select identical points (see summary)
    df.to_csv(WORK / "infold_far.csv", index=False)
    summ = summarise(df)
    (WORK / "infold_far_summary.json").write_text(json.dumps(summ, indent=1))
    for k, v in summ.items():
        print(k, {x: v[x] for x in v if x != "ops_chosen"}, v["ops_chosen"])


if __name__ == "__main__":
    main()
