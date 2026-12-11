"""Stage 1 detectors that need no learned model: max-fused channel thresholds
(all smoke channels, flight detectors only, leave-one-channel-out), the ISS
scatter reference, CUSUM and EWMA. Output: one row per (detector, operating
point, test) with latency and false-alarm events, for LOTO and LOSO.
"""
from __future__ import annotations

import sys

import numpy as np
import pandas as pd

from common import FLIGHT, M_SWEEP, N, Q_SWEEP, SMOKE, WORK, events, load_cache, sessions, sustained

C = load_cache()
T = C["ticks"].copy()
T = T[T["armed"]].reset_index(drop=True)      # nothing can alarm while arming
tid_all, t_all, trel_all = T["test_id"].to_numpy(), T["Time"].to_numpy(), T["t_rel"].to_numpy()
clean_all = (T["phase"] == "clean").to_numpy()
SESS = sessions(C["man"])

# ---------------------------------------------------------------- raw scores
X = T[SMOKE].to_numpy()                       # arming-corrected values


def quant_step(df_raw: pd.DataFrame, c: str) -> float:
    v = np.unique(df_raw[c].dropna().to_numpy())
    d = np.diff(v)
    d = d[d > 0]
    return float(d.min()) if len(d) else 1e-9


QSTEP = {c: quant_step(C["df"], c) for c in SMOKE}


def arming_std() -> np.ndarray:
    """Per-test, per-channel std over the 30 s arming period (no labels used)."""
    df = C["df"]
    out = {}
    for tid, g in df.groupby("test_id"):
        g = g.sort_values("Time")
        a = g[g["Time"] < g["Time"].iloc[0] + 30][SMOKE].ffill()
        out[tid] = np.maximum(a.std().to_numpy(), [QSTEP[c] for c in SMOKE])
    return np.vstack([out[t] for t in tid_all])


Z = X / arming_std()


def recursive(kind: str) -> np.ndarray:
    """Per-channel CUSUM (two-sided, k=0.5) or EWMA (lambda=0.1, scaled) on z, max over channels."""
    out = np.zeros(len(Z))
    for tid in np.unique(tid_all):
        idx = np.flatnonzero(tid_all == tid)
        z = np.nan_to_num(Z[idx], nan=0.0)
        sp = np.zeros(z.shape[1]); sm = np.zeros(z.shape[1]); e = np.zeros(z.shape[1])
        lam = 0.1
        sc = np.sqrt(lam / (2 - lam))
        res = np.empty(len(idx))
        for i in range(len(idx)):
            if kind == "cusum":
                sp = np.maximum(0, sp + z[i] - 0.5)
                sm = np.maximum(0, sm - z[i] - 0.5)
                res[i] = max(sp.max(), sm.max())
            else:
                e = lam * z[i] + (1 - lam) * e
                res[i] = np.abs(e / sc).max()
        out[idx] = res
    return out


SCORES_FIXED = {"cusum": recursive("cusum"), "ewma": recursive("ewma"),
                "iss": -T["iss_sct"].to_numpy()}


def thr_detector(chans, train_mask):
    """Max over channels of |x_c| / r_c, r_c fit on training clean air."""
    cols = [SMOKE.index(c) for c in chans]
    A = np.abs(X[:, cols])
    cal = train_mask & clean_all
    r = []
    for j in range(A.shape[1]):
        s = sustained(tid_all[cal], t_all[cal], A[cal, j])
        r.append(np.nanquantile(s, 0.999))
    return np.nanmax(A / np.array(r), axis=1)


DETECTORS = {"smoke_thr": SMOKE, "flight_thr": FLIGHT}
for c in SMOKE:
    DETECTORS[f"loco_{c}"] = [x for x in SMOKE if x != c]
for c in SMOKE:
    DETECTORS[f"single_{c}"] = [c]


def evaluate(held_out_tests, scheme, rows):
    test_mask = np.isin(tid_all, held_out_tests)
    train_mask = ~test_mask
    scores = {k: v for k, v in SCORES_FIXED.items()}
    for name, chans in DETECTORS.items():
        scores[name] = thr_detector(chans, train_mask)
    for name, s in scores.items():
        sN = sustained(tid_all, t_all, s)
        cal = train_mask & clean_all
        base = {q: float(np.nanquantile(sN[cal], q)) for q in Q_SWEEP}
        ops = [(f"q{q}", base[q]) for q in Q_SWEEP] + [(f"m{m}", base[1.0] * m) for m in M_SWEEP]
        for tid in held_out_tests:
            idx = np.flatnonzero(tid_all == tid)
            for op, thr in ops:
                alarm = np.nan_to_num(sN[idx], nan=-np.inf) > thr
                ev = events(alarm, trel_all[idx], np.ones(len(idx), bool))
                rows.append({"scheme": scheme, "detector": name, "op": op, "test_id": int(tid),
                             "alert_s": ev["alert_s"], "fa_events": ev["fa_events"],
                             "clean_armed_s": ev["clean_armed_s"]})


def main():
    rows = []
    tests = sorted(np.unique(tid_all))
    for tid in tests:
        evaluate([tid], "loto", rows)
    by_sess = {}
    for tid in tests:
        by_sess.setdefault(SESS[tid], []).append(tid)
    for s, ts in by_sess.items():
        evaluate(ts, "loso", rows)
    out = pd.DataFrame(rows)
    out.to_csv(WORK / "stage1_simple.csv", index=False)
    print(len(out), "rows;", len(by_sess), "sessions;", "quant steps", {k: f"{v:.2g}" for k, v in QSTEP.items()})


if __name__ == "__main__":
    main()
