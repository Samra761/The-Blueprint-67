"""Collect the numbers added in the v9 revision into results/paper/revision_numbers.json.

Table II (detection): every row's paired comparison with the ISS alarm now uses an exact sign test
on the tests that differ (latency is quantized to 1 s, one sample, so ties are common), with Holm
correction across the table. Rows come from:
  * infold_far.csv            operating points chosen inside each fold (matched comparison block)
  * paper_numbers.json         clean-air-maximum (q = 1) rows and the in-plume reference
Identification: smoke_pipeline.json (alarm-timed smoke-only pipeline, per-material recall).
Usage: python analysis/revision_numbers.py
"""
from __future__ import annotations

import json

import numpy as np
import pandas as pd
from scipy.stats import binomtest, chi2

from common import WORK

PN = json.loads((WORK / "paper_numbers.json").read_text())
IF = pd.read_csv(WORK / "infold_far.csv")
SP = json.loads((WORK / "smoke_pipeline.json").read_text())
HOURS = PN["clean_hours"]


def far(k):
    lo = 0.0 if k == 0 else chi2.ppf(0.025, 2 * k) / 2 / HOURS
    return [k / HOURS, lo, chi2.ppf(0.975, 2 * k + 2) / 2 / HOURS]


def sign_p(e, l):
    return float(binomtest(e, e + l, 0.5).pvalue) if e + l else None


def infold_row(det, scheme="loto"):
    d = IF[(IF.scheme == scheme)]
    a = d[d.detector == det].set_index("test_id").alert_s
    b = d[d.detector == "iss"].set_index("test_id").alert_s.reindex(a.index)
    diff = (a.fillna(np.inf) - b.fillna(np.inf)).to_numpy()
    e, t, l = int((diff < 0).sum()), int((diff == 0).sum()), int((diff > 0).sum())
    fa = int(d[d.detector == det].fa_events.sum())
    return {"block": "infold", "det": det, "detected": int(a.notna().sum()), "median": float(a.median()),
            "p90": float(a.quantile(0.9)), "earlier": e, "tie": t, "later": l, "p_sign": sign_p(e, l),
            "fa": fa, "far": far(fa)}


rows = []
iss = IF[(IF.scheme == "loto") & (IF.detector == "iss")]
rows.append({"block": "infold", "det": "iss", "detected": int(iss.alert_s.notna().sum()),
             "median": float(iss.alert_s.median()), "p90": float(iss.alert_s.quantile(0.9)),
             "fa": int(iss.fa_events.sum()), "far": far(int(iss.fa_events.sum()))})
for det in ["smoke_thr", "flight_thr", "loco_ptrak", "loco_iss_obs"]:
    rows.append(infold_row(det))
KEEP = [("iss", "q1.0"), ("smoke_thr", "q1.0"), ("smoke_if", "q1.0"), ("cusum", "q1.0"), ("ewma", "q1.0"),
        ("ocsvm", "q1.0"), ("ocsvm_tuned", "m1.25"), ("ae", "q1.0"), ("ae_tuned", "q1.0"), ("fused8_if", "q1.0")]
for r in PN["detection"]:
    if (r["det"], r["op"]) in KEEP:
        rows.append({"block": "q1" if r["det"] != "fused8_if" else "inplume", "det": r["det"], "op": r["op"],
                     "ref": r["ref"], "detected": r["detected"], "median": r["median"], "p90": r["p90"],
                     "earlier": r["earlier"], "tie": r["tie"], "later": r["later"],
                     "p_sign": sign_p(r["earlier"], r["later"]) if r["det"] != "iss" else None,
                     "fa": r["fa"], "far": r["far"]})
# Holm across all comparisons in the table
ps = [(i, r["p_sign"]) for i, r in enumerate(rows) if r.get("p_sign") is not None]
order = sorted(ps, key=lambda x: x[1])
m, running = len(order), 0.0
for k, (i, p) in enumerate(order):
    running = max(running, min(1.0, (m - k) * p))
    rows[i]["p_sign_holm"] = running

summ = json.loads((WORK / "infold_far_summary.json").read_text())
out = {"table2": rows, "n_comparisons": m,
       "infold_summary": {k: v for k, v in summ.items() if k.split("|")[1] == "far042"},
       "smoke_pipeline": SP}
(WORK / "revision_numbers.json").write_text(json.dumps(out, indent=1, default=float))
for r in rows:
    print({k: (round(v, 6) if isinstance(v, float) else v) for k, v in r.items() if k != "far"},
          [round(x, 2) for x in r["far"]])
