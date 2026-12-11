"""Collect every number used in the revised paper into results/paper/paper_numbers.json
and print LaTeX rows for Tables II-IV."""
from __future__ import annotations

import json

import numpy as np
import pandas as pd
from scipy.stats import beta, binom, binomtest, chi2, wilcoxon

from common import WORK

S = pd.read_csv(WORK / "stage1_simple.csv")
LRN = {k: pd.read_csv(WORK / f"stage1_{k}_loto.csv") for k in
       ["smoke_if", "ocsvm", "ae", "ocsvm_tuned", "ae_tuned"]}
FUSED = pd.read_csv(WORK.parent / "chained_loto_per_test.csv")
FUSED = FUSED[(FUSED.baseline == "arming") & (FUSED.n_persist == 3) & (FUSED.policy == "psi101")]
HOURS = S[(S.scheme == "loto") & (S.detector == "iss") & (S.op == "q1.0")].clean_armed_s.sum() / 3600


def get(det, op, scheme="loto"):
    if det in LRN:
        d = LRN[det]
    elif det == "fused8_if":
        d = FUSED.assign(detector=det, op="q1.0")
    else:
        d = S[S.scheme == scheme]
    d = d[(d.detector == det) & (d.op == op)]
    return d.set_index("test_id").sort_index()


def poisson_ci(k, t):
    lo = 0.0 if k == 0 else chi2.ppf(0.025, 2 * k) / 2
    hi = chi2.ppf(0.975, 2 * k + 2) / 2
    return k / t, lo / t, hi / t


def cp(k, n):
    lo = 0.0 if k == 0 else beta.ppf(0.025, k, n - k + 1)
    hi = 1.0 if k == n else beta.ppf(0.975, k + 1, n - k)
    return k / n, lo, hi


def row(det, op, ref):
    d, r = get(det, op), get(*ref)
    a = d.alert_s
    x, y = a.fillna(np.inf), r.alert_s.reindex(a.index).fillna(np.inf)
    diff = (x - y).to_numpy()
    fin = diff[np.isfinite(diff)]
    nz = fin[fin != 0]
    fa = int(d.fa_events.sum())
    return {"det": det, "op": op, "ref": f"{ref[0]}@{ref[1]}", "detected": int(a.notna().sum()),
            "median": float(a.median()), "p90": float(a.quantile(0.9)),
            "earlier": int((diff < 0).sum()), "tie": int((diff == 0).sum()), "later": int((diff > 0).sum()),
            "p": float(wilcoxon(nz).pvalue) if len(nz) else None,
            "median_paired_diff": float(np.median(fin)), "fa": fa, "far": poisson_ci(fa, HOURS)}


ISS1, ISS0 = ("iss", "q1.0"), ("iss", "m2.0")
DET_ROWS = [("iss", "q1.0", ISS1), ("smoke_thr", "q1.0", ISS1), ("smoke_thr", "m1.25", ISS1),
            ("smoke_thr", "m1.5", ISS0), ("flight_thr", "m1.5", ISS0), ("loco_ptrak", "m1.5", ISS0),
            ("smoke_if", "q1.0", ISS1), ("cusum", "q1.0", ISS1), ("ewma", "q1.0", ISS1),
            ("ocsvm", "q1.0", ISS1), ("ocsvm_tuned", "m1.25", ISS0), ("ae", "q1.0", ISS1),
            ("ae_tuned", "q1.0", ISS1), ("fused8_if", "q1.0", ISS1)]
det = [row(*r) for r in DET_ROWS]


def holm(ps):
    ps = np.array(ps, float)
    o = np.argsort(ps)
    adj, run = np.empty(len(ps)), 0.0
    for i, k in enumerate(o):
        run = max(run, (len(ps) - i) * ps[k])
        adj[k] = min(1.0, run)
    return adj


idx = [i for i, r in enumerate(det) if r["p"] is not None and r["det"] != "fused8_if"]
for i, a in zip(idx, holm([det[i]["p"] for i in idx])):
    det[i]["p_holm"] = float(a)

# ------------------------------------------------------------- LOSO detection
loso = {}
for name, op, ref in [("smoke_thr", "m1.25", ("iss", "q1.0")), ("flight_thr", "m1.5", ("iss", "m2.0"))]:
    d, r = get(name, op, "loso"), get(*ref, scheme="loso")
    diff = (d.alert_s - r.alert_s).to_numpy()
    nz = diff[diff != 0]
    loso[f"{name}@{op}"] = {"earlier": int((diff < 0).sum()), "tie": int((diff == 0).sum()),
                            "later": int((diff > 0).sum()), "p": float(wilcoxon(nz).pvalue),
                            "median": float(d.alert_s.median()), "p90": float(d.alert_s.quantile(.9)),
                            "fa": int(d.fa_events.sum())}
sif = pd.read_csv(WORK / "stage1_smoke_if_loso.csv")
sif = sif[sif.op == "q1.0"]
iss_l = get("iss", "q1.0", "loso")
loso["smoke_if_fa"] = [int(sif.fa_events.sum()), int(iss_l.fa_events.sum()),
                       float(binomtest(int(sif.fa_events.sum()),
                                       int(sif.fa_events.sum() + iss_l.fa_events.sum()), 0.5).pvalue)]

# ------------------------------------------------------------- Stage 2
A = pd.read_csv(WORK / "stage2_loto.csv")
Bl = pd.read_csv(WORK / "stage2_loso.csv")


def ok(d, clf, fs, col="pred_fused8"):
    x = d[(d.clf == clf) & (d.features == fs)].set_index("test_id").sort_index()
    return x[col] == x.truth


def mcn(x, y):
    b01, b10 = int((x & ~y).sum()), int((~x & y).sum())
    n = b01 + b10
    return float(min(1, 2 * binom.cdf(min(b01, b10), n, 0.5))) if n else 1.0


ref_all, ref_sm = ok(A, "rf", "all"), ok(A, "rf", "smoke")
cls = []
for clf, fs, ser, vs in [("rf", "all", ref_all, None), ("rf", "smoke", ref_sm, ref_all),
                         ("lr", "all", ok(A, "lr", "all"), ref_all), ("lr", "smoke", ok(A, "lr", "smoke"), ref_sm),
                         ("hgb", "all", ok(A, "hgb", "all"), ref_all), ("hgb", "smoke", ok(A, "hgb", "smoke"), ref_sm),
                         ("knn", "all", ok(A, "knn", "all"), ref_all), ("knn", "smoke", ok(A, "knn", "smoke"), ref_sm),
                         ("rf_smokegate", "smoke", ok(A, "rf", "smoke", "pred_smoke7"), ref_all),
                         ("rf_loso", "all", ok(Bl, "rf", "all"), ref_all), ("rf_loso", "smoke", ok(Bl, "rf", "smoke"), ref_sm)]:
    k = int(ser.sum())
    cls.append({"clf": clf, "features": fs, "correct": k, "acc": cp(k, 41),
                "p_chance": float(binomtest(k, 41, 0.2, alternative="greater").pvalue),
                "mcnemar": None if vs is None else mcn(vs, ser)})
idx = [i for i, c in enumerate(cls) if c["mcnemar"] is not None]
for i, a in zip(idx, holm([cls[i]["mcnemar"] for i in idx])):
    cls[i]["mcnemar_holm"] = float(a)
aged = [67, 68, 69, 70]
extra = {"first_tick": int(ok(A, "rf", "all", "pred_first_tick").sum()),
         "excl_aged_all": int(ref_all.drop(aged).sum()), "excl_aged_smoke": int(ref_sm.drop(aged).sum())}
cm = {fs: pd.crosstab(A[(A.clf == "rf") & (A.features == fs)].truth,
                      A[(A.clf == "rf") & (A.features == fs)].pred_fused8).to_dict()
      for fs in ["all", "smoke"]}
conf = pd.read_csv(WORK / "confounds.csv")
cf = {k: int((g.pred == g.truth).sum()) for k, g in conf.groupby("control")}
kap = json.loads((WORK / "kapton_setpoint.json").read_text())
boot = json.loads((WORK / "bootstrap.json").read_text())

out = {"clean_hours": HOURS, "detection": det, "loso": loso, "identification": cls, "extra": extra,
       "confusion": cm, "confounds": cf, "kapton_setpoint": {k: kap[k] for k in ["n", "spearman_rho", "p"]},
       "bootstrap": boot}
(WORK / "paper_numbers.json").write_text(json.dumps(out, indent=1, default=float))

fmtp = lambda p: "--" if p is None else (f"{p:.2f}" if p >= 0.01 else (f"{p:.3f}" if p >= 0.001 else
                                         f"${p:.0e}".replace("e-0", r"\times10^{-") + "}$"))
for r in det:
    lo = r["far"]
    print(f'{r["det"]:12s} {r["op"]:6s} {r["detected"]} {r["median"]:.0f} {r["p90"]:.0f} '
          f'{r["earlier"]}/{r["tie"]}/{r["later"]} p={fmtp(r["p"])} holm={fmtp(r.get("p_holm"))} '
          f'dmed={r["median_paired_diff"]} FA {lo[0]:.2f} [{lo[1]:.2f}, {lo[2]:.2f}]')
print(json.dumps(loso))
for c in cls:
    print(c["clf"], c["features"], c["correct"], np.round(c["acc"], 2), fmtp(c["mcnemar"]), fmtp(c.get("mcnemar_holm")))
print(extra, cf, out["kapton_setpoint"])
