"""Bootstrap (tests resampled with replacement, 10,000 draws, seed 0) CIs for the
90th-percentile latency, its paired difference against the ISS alarm, and the
median / mean paired latency difference."""
from __future__ import annotations

import json

import numpy as np
import pandas as pd

from common import WORK

d = pd.read_csv(WORK / "stage1_simple.csv")
d = d[d.scheme == "loto"]


def get(det, op):
    return d[(d.detector == det) & (d.op == op)].set_index("test_id").alert_s.sort_index()


PAIRS = {"smoke_thr@1FA": (("smoke_thr", "m1.25"), ("iss", "q1.0")),
         "smoke_thr@0FA": (("smoke_thr", "m1.5"), ("iss", "m2.0")),
         "flight_thr@0FA": (("flight_thr", "m1.5"), ("iss", "m2.0")),
         "loco_ptrak@0FA": (("loco_ptrak", "m1.5"), ("iss", "m2.0"))}
rng = np.random.default_rng(0)
B = 10000
out = {}
for name, (a, b) in PAIRS.items():
    x, y = get(*a).to_numpy(), get(*b).to_numpy()
    idx = rng.integers(0, len(x), (B, len(x)))
    px, py = np.quantile(x[idx], 0.9, axis=1), np.quantile(y[idx], 0.9, axis=1)
    dd = x - y
    md = np.median(dd[idx], axis=1)
    mn = np.mean(dd[idx], axis=1)
    ci = lambda v: [float(np.quantile(v, 0.025)), float(np.quantile(v, 0.975))]
    out[name] = {"p90_det": float(np.quantile(x, .9)), "p90_det_ci": ci(px),
                 "p90_iss": float(np.quantile(y, .9)), "p90_iss_ci": ci(py),
                 "p90_diff": float(np.quantile(x, .9) - np.quantile(y, .9)), "p90_diff_ci": ci(px - py),
                 "median_paired_diff": float(np.median(dd)), "median_paired_diff_ci": ci(md),
                 "mean_paired_diff": float(np.mean(dd)), "mean_paired_diff_ci": ci(mn),
                 "n_earlier_ge10s": int((dd <= -10).sum()), "n_later_ge10s": int((dd >= 10).sum()),
                 "n_within_2s": int((np.abs(dd) <= 2).sum())}
(WORK / "bootstrap.json").write_text(json.dumps(out, indent=1))
for k, v in out.items():
    print(k, {kk: (np.round(vv, 1) if not isinstance(vv, list) else np.round(vv, 1).tolist()) for kk, vv in v.items()})
