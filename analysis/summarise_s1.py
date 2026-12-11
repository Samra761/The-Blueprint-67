"""Summaries of Stage 1 results: latency median/P90, FA events, paired comparison vs ISS."""
from __future__ import annotations

import sys

import numpy as np
import pandas as pd
from scipy.stats import wilcoxon

from common import WORK

CLEAN_H = None


def load(paths):
    return pd.concat([pd.read_csv(WORK / p) for p in paths], ignore_index=True)


def summary(df, scheme, det, op):
    d = df[(df.scheme == scheme) & (df.detector == det) & (df.op == op)].sort_values("test_id")
    hours = d.clean_armed_s.sum() / 3600
    a = d.alert_s
    return {"det": det, "op": op, "n_det": int(a.notna().sum()),
            "median": a.median(), "p90": a.quantile(0.9),
            "fa": int(d.fa_events.sum()), "far": d.fa_events.sum() / hours, "hours": hours}, d


def paired(d, ref):
    x = d.set_index("test_id").alert_s
    y = ref.set_index("test_id").alert_s.reindex(x.index)
    x = x.fillna(np.inf); y = y.fillna(np.inf)
    diff = (x - y).to_numpy()
    earlier, tie, later = int((diff < 0).sum()), int((diff == 0).sum()), int((diff > 0).sum())
    fin = diff[np.isfinite(diff)]
    nz = fin[fin != 0]
    p = wilcoxon(nz).pvalue if len(nz) else np.nan
    return {"e/t/l": f"{earlier}/{tie}/{later}", "p": p,
            "med_diff_s": float(np.median(fin)) if len(fin) else np.nan,
            "mean_diff_s": float(np.mean(fin)) if len(fin) else np.nan}


if __name__ == "__main__":
    df = load(sys.argv[2:])
    scheme = sys.argv[1]
    _, iss1 = summary(df, scheme, "iss", "q1.0")
    _, iss2 = summary(df, scheme, "iss", "m2.0")
    rows = []
    for det in df.detector.unique():
        for op in ["q1.0", "m1.25", "m1.5", "m2.0"]:
            s, d = summary(df, scheme, det, op)
            if d.empty:
                continue
            ref = iss2 if (op != "q1.0" and s["fa"] == 0) else iss1
            s.update(paired(d, ref))
            s["vs"] = "iss_m2" if ref is iss2 else "iss_q1"
            rows.append(s)
    out = pd.DataFrame(rows)
    pd.set_option("display.width", 200)
    print(out.round(4).to_string(index=False))
