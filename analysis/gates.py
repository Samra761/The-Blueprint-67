"""Per-test alarm masks (N = 3, q = 1.0, LOTO or LOSO) for the two Stage 2 gates:
fused8 = per-channel Isolation Forests on all 8 channels (repository Stage 1),
smoke7 = the same on the seven smoke channels only.
Usage: python gates.py {loto|loso}
"""
from __future__ import annotations

import pickle
import sys

import numpy as np

import stage1_learned as s
from common import SMOKE, WORK, sessions

ALL8 = SMOKE + ["plume_t"]


def configure(chans):
    s.GROUPS = {c: [f"{c}{x}" for x in ["", "_mean10", "_slope10", "_std10"]] for c in chans}
    s.FEATS = [f for g in s.GROUPS.values() for f in g]
    s.XALL = s.T[s.FEATS].fillna(0).to_numpy()


def masks(chans, folds):
    configure(chans)
    out = {}
    for held in folds:
        train = [t for t in np.unique(s.TID) if t not in held]
        rows = np.isin(s.TID, held)
        tgt, oof, cal = s.ifo_score(s.SmokeIF, train, rows)
        thr = float(np.nanmax(s.sustained(s.TID[cal], s.TT[cal], oof[cal])))
        sN = s.sustained(s.TID[rows], s.TT[rows], tgt)
        alarm = np.nan_to_num(sN, nan=-np.inf) > thr
        for tid in held:
            k = s.TID[rows] == tid
            out[int(tid)] = {"Time": s.TT[rows][k], "t_rel": s.TREL[rows][k], "alarm": alarm[k]}
    return out


if __name__ == "__main__":
    scheme = sys.argv[1]
    tests = sorted(np.unique(s.TID))
    if scheme == "loto":
        folds = [[t] for t in tests]
    else:
        S = sessions(s.C["man"])
        by = {}
        for t in tests:
            by.setdefault(S[t], []).append(t)
        folds = list(by.values())
    res = {"fused8": masks(ALL8, folds), "smoke7": masks(SMOKE, folds)}
    with open(WORK / f"gates_{scheme}.pkl", "wb") as f:
        pickle.dump(res, f)
    for g, m in res.items():
        first = [v["t_rel"][np.flatnonzero(v["alarm"] & (v["t_rel"] >= 0))[0]]
                 for v in m.values() if (v["alarm"] & (v["t_rel"] >= 0)).any()]
        print(scheme, g, "detected", len(first), "median first alarm", np.median(first))
