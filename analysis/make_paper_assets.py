"""Generate every table and figure of the paper from the data.

Run from the repository root after the analyses in analysis/README.md (or with the
committed files in results/paper/):

    python analysis/make_paper_assets.py

Writes paper_assets/:
    tables/table1_covariates.tex      Table I   (PSI-101 test conditions by material)
    tables/table2_detection.tex       Table II  (detectors vs the ISS scatter alarm)
    tables/table3_identification.tex  Table III (material identification)
    tables/table4_confounds.tex       Table IV  (confound controls)
    figures/fig1_tradeoff.pdf         Fig. 1    (latency vs false-alarm trade-off)
    figures/fig_confusion.pdf         optional: confusion matrices, RF smoke+TC vs smoke only
    figures/fig_paired_latency.pdf    optional: per-test latency difference vs the ISS alarm
    figures/fig_channel_ablation.pdf  optional: P90 latency by channel set
(each figure also as .png for a quick look)

Every table is a complete LaTeX table environment with caption and label. The STYLE and
SERIES block in the figure section sets the colors, sizes and fonts of all figures.
"""
from __future__ import annotations

import json
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from scipy.stats import beta, binomtest, kruskal

def find_repo() -> Path:
    """The repository root: the folder holding results/paper/paper_numbers.json."""
    for c in (Path(__file__).resolve().parents[1], Path.cwd(), Path.cwd().parent):
        if (c / "results" / "paper" / "paper_numbers.json").exists():
            return c
    raise SystemExit("Could not find results/paper/paper_numbers.json.\n"
                     "Run this script from a copy of the The-Blueprint-67 repository,\n"
                     "from the repository folder:\n"
                     "    python analysis/make_paper_assets.py")


ROOT = find_repo()
RES = ROOT / "results" / "paper"
OUT = ROOT / "paper_assets"
TAB, FIG = OUT / "tables", OUT / "figures"
TAB.mkdir(parents=True, exist_ok=True)
FIG.mkdir(parents=True, exist_ok=True)

N = json.loads((RES / "paper_numbers.json").read_text(encoding="utf-8"))
MAN = pd.read_csv(ROOT / "results" / "same_label_manifest.csv")
HOURS = N["clean_hours"]
CLASSES = ["Pyrell", "Cotton Lamp wick", "Silicone", "Kapton", "Teflon"]
SHORT = {"Cotton Lamp wick": "Lamp wick"}


# ================================================================ formatting helpers
def sci(p: float) -> str:
    m, e = f"{p:.0e}".split("e")
    return f"${int(m)}\\times10^{{{int(e)}}}$"


def p_det(p) -> str:          # Table II style
    if p is None:
        return "--"
    if p < 0.001:
        return sci(p)
    return f"{p:.3f}".rstrip("0") if p < 0.01 else f"{p:.2f}"


def p_cls(p) -> str:          # Table III style
    if p < 0.001:
        return sci(p)
    return f"{p:.3f}" if p < 0.1 else f"{p:.2f}"


def ci(lo, hi, nd=2):
    lo_s = "0" if lo == 0 else f"{lo:.{nd}f}"
    return f"[{lo_s}, {hi:.{nd}f}]"


def cp(k, n):
    lo = 0.0 if k == 0 else beta.ppf(0.025, k, n - k + 1)
    hi = 1.0 if k == n else beta.ppf(0.975, k + 1, n - k)
    return k / n, lo, hi


SUP = lambda s: f"$^{{\\mathrm{{{s}}}}}$"


# ================================================================ Table I
def table1() -> str:
    pk = json.loads((ROOT / "Sensor_Systems_and_Telemetry_Integration" / "output" / "all_sources" /
                     "source_SAME_PSI-101-102_smoke_particles_v1.0_packets.json").read_text(encoding="utf-8"))
    recs = next(v for v in pk.values() if isinstance(v, list))
    a = pd.DataFrame([{"run": r["source_row_metadata"].get("same_run"),
                       "T": r["readings"].get("SAME::sample_temperature_c"),
                       "mass": r["readings"].get("SAME::mass_loss_mg")}
                      for r in recs if r["source_row_metadata"].get("psi_id") == "PSI-101"])
    m = MAN.assign(run=MAN.test_id.astype(str)).merge(a, on="run", how="left")
    m["low"] = m.psi101_inlet_velocity_cm_s.astype(float) < 8.1
    m["aged"] = pd.to_numeric(m.psi101_primary_aging_s, errors="coerce") > 11
    rows = []
    for mat in CLASSES:
        g = m[m.label == mat]
        rows.append(f"{SHORT.get(mat, mat)} & {len(g)} & {g.psi101_rt_r0.min():.3f}--{g.psi101_rt_r0.max():.3f} & "
                    f"{g['T'].min():.0f}--{g['T'].max():.0f} & {g.mass.median():.2f} & {int(g.low.sum())} & {int(g.aged.sum())}\\\\")
    kw = [kruskal(*[x.dropna().values for _, x in m.groupby("label")[c]]).pvalue
          for c in ["psi101_rt_r0", "T", "mass"]]
    kap = m[m.label == "Kapton"]
    span = m.groupby("label").psi101_date.nunique()
    body = "\n".join(rows)
    return rf"""\begin{{table}}[t]
\caption{{Test Conditions by Material (PSI-101 Test Table and Analyzed Results)}}
\label{{tab:covariates}}
\centering\footnotesize
\setlength{{\tabcolsep}}{{2.2pt}}
\begin{{tabular}}{{@{{}}lcccccc@{{}}}}
\toprule
Material & $n$ & $R_t/R_0$ & Sample T (\textdegree C) & Mass loss (mg) & Low fl. & Aged\\
\midrule
{body}
\midrule
K--W $p$ & & {sci(kw[0])} & {sci(kw[1])} & {kw[2]:.3f} & & \\
\bottomrule
\end{{tabular}}\\[2pt]
\parbox{{\columnwidth}}{{\scriptsize Mass loss: median per material ({kap.mass.notna().sum()} of {len(kap)} Kapton values reported). Low flow: inlet velocity 0--2 instead of 8.1~cm/s. Aged: 720~s primary aging. Tests per material span {span.min()}--{span.max()} of the nine sessions.}}
\end{{table}}
"""


# ================================================================ Table II
DET_LABEL = {
    "iss@q1.0": r"ISS scatter ($q{=}1$)", "smoke_thr@q1.0": r"Smoke thr.\ ($q{=}1$)",
    "smoke_thr@m1.25": r"Smoke thr.\ ($m{=}1.25$)", "smoke_thr@m1.5": r"Smoke thr.\ ($m{=}1.5$)" + SUP("a"),
    "flight_thr@m1.5": r"Flight det.\ only ($m{=}1.5$)" + SUP("a"), "loco_ptrak@m1.5": r"No P-Trak ($m{=}1.5$)" + SUP("a"),
    "smoke_if@q1.0": r"Smoke IF ($q{=}1$)", "cusum@q1.0": r"CUSUM ($q{=}1$)", "ewma@q1.0": r"EWMA ($q{=}1$)",
    "ocsvm@q1.0": r"One-Class SVM ($q{=}1$)", "ocsvm_tuned@m1.25": r"OC-SVM, tuned ($m{=}1.25$)$^{\mathrm{a,b}}$",
    "ae@q1.0": r"Autoencoder ($q{=}1$)", "ae_tuned@q1.0": r"Autoenc., tuned ($q{=}1$)" + SUP("b"),
    "fused8_if@q1.0": r"Fused 8 IF ($q{=}1$)"}


def table2() -> str:
    rows, tc = [], None
    for r in N["detection"]:
        key = f"{r['det']}@{r['op']}"
        far, lo, hi = r["far"]
        etl = "--" if r["det"] == "iss" else f"{r['earlier']}/{r['tie']}/{r['later']}"
        line = (f"{DET_LABEL[key]} & {r['median']:.0f} & {r['p90']:.0f} & {etl} & {p_det(r['p'])} & "
                f"{far:.2f} {ci(lo, hi)}\\\\")
        if r["det"] == "fused8_if":
            tc = line
        else:
            rows.append(line)
    holm_n = sum(1 for r in N["detection"] if r.get("p_holm") is not None)
    flight = next(r for r in N["detection"] if r["det"] == "flight_thr")
    iss0 = next(r for r in N["detection"] if r["det"] == "smoke_thr" and r["op"] == "m1.5")
    body = "\n".join(rows)
    return rf"""\begin{{table}}[t]
\caption{{Detectors Versus the ISS Scatter Alarm (LOTO-41, Arming Baseline, $N = 3$)}}
\label{{tab:detection}}
\centering\footnotesize
\setlength{{\tabcolsep}}{{1.5pt}}
\begin{{tabular}}{{@{{}}lccccc@{{}}}}
\toprule
Detector (thr.) & Med. & P90 & +/=/$-$ & $p$ & FA/h [95\% CI]\\
\midrule
{body}
\midrule
\multicolumn{{6}}{{@{{}}l}}{{\textit{{In-plume thermocouple, not deployable}}}}\\
{tc}
\bottomrule
\end{{tabular}}\\[2pt]
\parbox{{\columnwidth}}{{\scriptsize Latency in s after heater-on; P90: 90th-percentile latency; FA/h: false alarms per clean-air hour; IF: Isolation Forest; OC-SVM: One-Class SVM. +/=/$-$: tests in which the detector alarmed before / with / after the ISS alarm; $p$: paired Wilcoxon test. {SUP("a")}Zero-false-alarm rows, compared with the ISS alarm also at zero false alarms ($m = 2$; median 134~s, P90 250~s). {SUP("b")}Detected 40 of 41; all other rows 41 of 41. Every $p < 0.01$ stays below 0.05 after Holm correction over the {holm_n} comparisons; flight-only becomes {flight['p_holm']:.2f}.}}
\end{{table}}
"""


# ================================================================ Table III
CLS_LABEL = {("rf", "all"): ("Random Forest", "smoke + TC"), ("rf", "smoke"): ("Random Forest", "smoke only"),
             ("lr", "all"): ("Logistic reg.", "smoke + TC"), ("lr", "smoke"): ("Logistic reg.", "smoke only"),
             ("hgb", "all"): (r"Grad.\ boosting", "smoke + TC"), ("hgb", "smoke"): (r"Grad.\ boosting", "smoke only"),
             ("knn", "all"): (r"$k$-NN ($k{=}5$)", "smoke + TC"), ("knn", "smoke"): (r"$k$-NN ($k{=}5$)", "smoke only"),
             ("rf_smokegate", "smoke"): ("RF, smoke gate", "smoke only"),
             ("rf_loso", "all"): ("RF, LOSO", "smoke + TC"), ("rf_loso", "smoke"): ("RF, LOSO", "smoke only")}


def table3() -> str:
    rows = []
    for c in N["identification"]:
        name, fs = CLS_LABEL[(c["clf"], c["features"])]
        a, lo, hi = c["acc"]
        if c["mcnemar"] is None:
            p = "ref."
        else:
            p = p_cls(c["mcnemar"])
            if c["features"] == "smoke" and c["clf"] in ("lr", "hgb", "knn"):
                p += SUP("a")
            if c["clf"] == "rf_loso":
                p += SUP("b")
        line = f"{name} & {fs} & {c['correct']}/41 & {a:.2f} [{lo:.2f}, {hi:.2f}] & {p}\\\\"
        if c["clf"] == "rf_smokegate":
            line = "\\midrule\n" + line
        rows.append(line)
    e = N["extra"]
    ft, ea, es = cp(e["first_tick"], 41), cp(e["excl_aged_all"], 37), cp(e["excl_aged_smoke"], 37)
    worst = max(binomtest(c["correct"], 41, 0.2, alternative="greater").pvalue for c in N["identification"])
    body = "\n".join(rows)
    return rf"""\begin{{table}}[t]
\caption{{Steady-State Material Identification Under the Fused Gate (psi101 Labels, $N = 3$, Seed 0)}}
\label{{tab:material}}
\centering\footnotesize
\setlength{{\tabcolsep}}{{2.6pt}}
\begin{{tabular}}{{@{{}}llccc@{{}}}}
\toprule
Classifier & Features & Correct & Accuracy [95\% CI] & McNemar $p$\\
\midrule
{body}
\bottomrule
\end{{tabular}}\\[2pt]
\parbox{{\columnwidth}}{{\scriptsize TC: thermocouple. LOTO-41 unless marked. Only the smoke-gate row is fully smoke-only; the other rows use the thermocouple-containing fused gate and windows timed from heater-on. Chance is 0.20; every row exceeds it ($p \le 10^{{{int(np.ceil(np.log10(worst)))}}}$). McNemar against RF with smoke + TC; {SUP("a")}against RF with smoke only; {SUP("b")}against the same model under LOTO. Smoke gate: the seven-smoke-forest alarm, clock started at that alarm. First alarmed tick, RF smoke + TC: {e['first_tick']}/41, {ft[0]:.2f} [{ft[1]:.2f}, {ft[2]:.2f}]. Excluding the four aged tests: {e['excl_aged_all']}/37, {ea[0]:.2f} [{ea[1]:.2f}, {ea[2]:.2f}] (smoke + TC) and {e['excl_aged_smoke']}/37, {es[0]:.2f} [{es[1]:.2f}, {es[2]:.2f}] (smoke only).}}
\end{{table}}
"""


# ================================================================ Table IV
def table4() -> str:
    cf = N["confounds"]
    A = pd.read_csv(RES / "stage2_loto.csv")
    kt = MAN[MAN.label.isin(["Kapton", "Teflon"]) & (MAN.psi101_rt_r0 >= 1.43)].test_id
    def kt_ok(fs):
        x = A[(A.clf == "rf") & (A.features == fs) & A.test_id.isin(kt)]
        return int((x.pred_fused8 == x.truth).sum()), int(((x.pred_fused8 != x.truth) & x.pred_fused8.isin(["Kapton", "Teflon"])).sum())
    (k_all, sw_all), (k_sm, sw_sm) = kt_ok("all"), kt_ok("smoke")
    n_kt = len(kt)

    def row(name, k, n, chance, sup=""):
        a, lo, hi = cp(k, n)
        p = binomtest(k, n, chance, alternative="greater").pvalue
        ps = "$<10^{-20}$" if p < 1e-20 else (f"{p:.3f}" if p < 0.1 else f"{p:.2f}")
        return f"{name} & {k}/{n} & {a:.2f} [{lo:.2f}, {hi:.2f}] & {ps}{sup}\\\\"
    body = "\n".join([
        row("Setpoint $R_t/R_0$ only (1-NN)", cf["setpoint_1nn"], 41, 0.2),
        row("Pre-smoke window, TC features", cf["presmoke_tc"], 41, 0.2),
        row("Pre-smoke window, smoke features", cf["presmoke_smoke"], 41, 0.2),
        row("Matched setpoint K/T, smoke + TC", k_all, n_kt, 0.5, SUP("a")),
        row("Matched setpoint K/T, smoke only", k_sm, n_kt, 0.5, SUP("a"))])
    return rf"""\begin{{table}}[t]
\caption{{Confound Controls (LOTO-41, Random Forest Unless Noted)}}
\label{{tab:confound}}
\centering\footnotesize
\setlength{{\tabcolsep}}{{3pt}}
\begin{{tabular}}{{@{{}}lccc@{{}}}}
\toprule
Control & Correct & Acc. [95\% CI] & $p$ vs chance\\
\midrule
{body}
\bottomrule
\end{{tabular}}\\[2pt]
\parbox{{\columnwidth}}{{\scriptsize TC: thermocouple. Pre-smoke: one window per test ending 19~s after heater-on, before any smoke alarm. K/T: the {n_kt} Kapton and Teflon tests at $R_t/R_0 \ge 1.43$. In this subset, Kapton and Teflon were swapped in {sw_all} tests (smoke + TC) and {sw_sm} tests (smoke only). {SUP("a")}One-sided binomial test against 0.5, the chance level for a two-material subset; other rows against 0.2.}}
\end{{table}}
"""


# ================================================================ figures
# ---- one place to change the look of every figure
STYLE = {"font.family": "serif", "font.size": 8, "axes.labelsize": 8, "xtick.labelsize": 7,
         "ytick.labelsize": 7, "legend.fontsize": 6.5, "axes.linewidth": 0.6,
         "xtick.major.width": 0.6, "ytick.major.width": 0.6, "pdf.fonttype": 42}
COL_W = 3.5           # IEEE column width (inches)
GRID = "#e4e3df"
INK = "#3a3a3a"
# key comparison in strong colors, other baselines muted
SERIES = [("iss", "ISS scatter alarm", "#000000", "o", "-", 1.6),
          ("smoke_thr", "Smoke thresholds (7 ch.)", "#2a9d8f", "^", "-", 1.6),
          ("flight_thr", "Flight detectors only (5 ch.)", "#8a6a00", "X", "-.", 1.6),
          ("smoke_if", "Smoke Isolation Forests", "#2a64ad", "s", "-", 1.0),
          ("cusum", "CUSUM", "#e8873a", "v", "--", 1.0),
          ("ewma", "EWMA", "#c0392b", "D", "--", 1.0),
          ("ae", "Autoencoder", "#7b52ab", "P", ":", 1.0)]
plt.rcParams.update(STYLE)


def clean(ax):
    ax.grid(True, color=GRID, lw=0.5)
    ax.set_axisbelow(True)
    ax.spines[["top", "right"]].set_visible(False)


def save(fig, name):
    fig.savefig(FIG / f"{name}.pdf", bbox_inches="tight", metadata={"CreationDate": None})
    fig.savefig(FIG / f"{name}.png", dpi=300, bbox_inches="tight")
    plt.close(fig)


def stage1_all():
    s = pd.read_csv(RES / "stage1_simple.csv")
    s = s[s.scheme == "loto"]
    lr = [pd.read_csv(RES / f"stage1_{k}_loto.csv") for k in ["smoke_if", "ae"]]
    return pd.concat([s] + lr, ignore_index=True)


def fig_tradeoff():
    D = stage1_all()
    fig, axes = plt.subplots(2, 1, figsize=(COL_W, 3.6), sharex=True)
    for key, label, col, mk, ls, lw in SERIES:
        pts = []
        for op, g in D[D.detector == key].groupby("op"):
            if g.alert_s.notna().sum() < 41:
                continue
            pts.append((g.fa_events.sum() / HOURS, g.alert_s.median(), g.alert_s.quantile(0.9), op))
        pts.sort(key=lambda p: (p[0], -p[1]))
        x = np.array([p[0] for p in pts])
        for ax, j in zip(axes, (1, 2)):
            ax.plot(x, [p[j] for p in pts], ls=ls, color=col, marker=mk, ms=3.2, lw=lw, label=label)
            q1 = [p for p in pts if p[3] == "q1.0"]
            if q1:
                ax.plot(q1[0][0], q1[0][j], marker=mk, ms=7.5, mfc="none", mec=col, mew=1.0)
    for ax in axes:
        ax.set_xscale("symlog", linthresh=0.42, linscale=0.44)
        clean(ax)
    axes[0].set_ylim(95, 152)
    axes[1].set_ylim(185, 275)
    axes[0].set_ylabel("Median latency (s)")
    axes[1].set_ylabel("P90 latency (s)")
    axes[1].set_xlabel("False alarms per clean-air hour")
    axes[1].set_xticks([0, 0.42, 1, 2, 5, 10, 30, 80])
    axes[1].set_xticklabels(["0", "0.42", "1", "2", "5", "10", "30", "80"])
    axes[1].set_xlim(-0.05, 90)
    h, l = axes[0].get_legend_handles_labels()
    fig.legend(h, l, loc="upper center", ncol=2, frameon=False, bbox_to_anchor=(0.55, 1.0),
               handlelength=2.4, columnspacing=1.2)
    fig.tight_layout(rect=(0, 0, 1, 0.83), h_pad=0.6)
    fig.align_ylabels(axes)
    save(fig, "fig1_tradeoff")


def fig_confusion():
    A = pd.read_csv(RES / "stage2_loto.csv")
    fig, axes = plt.subplots(1, 2, figsize=(COL_W, 2.1), sharey=True)
    labels = [SHORT.get(c, c) for c in CLASSES]
    for ax, fs, title in zip(axes, ["all", "smoke"], ["Smoke + TC", "Smoke only"]):
        x = A[(A.clf == "rf") & (A.features == fs)]
        cm = pd.crosstab(x.truth, x.pred_fused8).reindex(index=CLASSES, columns=CLASSES, fill_value=0).to_numpy()
        ax.imshow(cm, cmap="Blues", vmin=0, vmax=11)
        for i in range(5):
            for j in range(5):
                if cm[i, j]:
                    ax.text(j, i, cm[i, j], ha="center", va="center", fontsize=7,
                            color="white" if cm[i, j] > 6 else INK)
        ax.set_xticks(range(5), labels, rotation=45, ha="right")
        ax.set_yticks(range(5), labels)
        ax.set_title(f"{title} ({int(np.trace(cm))}/41)", fontsize=7)
        ax.tick_params(length=0)
        ax.set_xlabel("Predicted")
        for s in ax.spines.values():
            s.set_visible(False)
    axes[0].set_ylabel("True material")
    fig.tight_layout(w_pad=0.4)
    save(fig, "fig_confusion")


def fig_paired_latency():
    s = pd.read_csv(RES / "stage1_simple.csv")
    s = s[s.scheme == "loto"]
    get = lambda d, o: s[(s.detector == d) & (s.op == o)].set_index("test_id").alert_s.sort_index()
    pairs = [("Smoke thresholds (7 ch.)\none false alarm", get("smoke_thr", "m1.25") - get("iss", "q1.0"), "#2a9d8f"),
             ("Flight detectors only\nzero false alarms", get("flight_thr", "m1.5") - get("iss", "m2.0"), "#8a6a00")]
    fig, ax = plt.subplots(figsize=(COL_W, 1.6))
    rng = np.random.default_rng(0)
    for i, (lab, d, col) in enumerate(pairs):
        y = i + rng.uniform(-0.18, 0.18, len(d))
        ax.scatter(d, y, s=12, color=col, edgecolor="white", linewidth=0.4, zorder=3)
        ax.plot([d.median()] * 2, [i - 0.3, i + 0.3], color=INK, lw=1.2, zorder=4)
    ax.axvline(0, color=INK, lw=0.6, ls="--")
    ax.set_xscale("symlog", linthresh=2, linscale=0.6)
    ticks = [-200, -50, -10, -2, 0, 2, 10, 50, 200]
    ax.set_xticks(ticks, [str(x) for x in ticks])
    ax.set_xlim(-260, 480)
    ax.set_yticks(range(len(pairs)), [p[0] for p in pairs])
    ax.set_xlabel("Latency minus ISS alarm latency (s); left = earlier")
    ax.set_ylim(-0.6, len(pairs) - 0.4)
    clean(ax)
    save(fig, "fig_paired_latency")


def fig_channel_ablation():
    s = pd.read_csv(RES / "stage1_simple.csv")
    s = s[s.scheme == "loto"]
    names = {"smoke_thr": "All 7 channels", "flight_thr": "Flight detectors only",
             "loco_iss_obs": "No ISS obscuration", "loco_iss_sct": "No ISS scatter", "loco_sts": "No STS",
             "loco_ion_a": "No ion A", "loco_ion_b": "No ion B", "loco_ptrak": "No P-Trak", "loco_dtb": "No DustTrak"}
    order = ["m1.25", "m1.5", "m2.0", "m3.0", "m5.0", "m10.0"]
    rows = []
    for k, lab in names.items():
        for op in ["q1.0"] + order:          # most sensitive threshold with at most one false-alarm event
            g = s[(s.detector == k) & (s.op == op)]
            if g.fa_events.sum() <= 1 and g.alert_s.notna().sum() == 41:
                rows.append((lab, g.alert_s.quantile(0.9)))
                break
    iss = s[(s.detector == "iss") & (s.op == "q1.0")].alert_s.quantile(0.9)
    rows.sort(key=lambda r: r[1])
    fig, ax = plt.subplots(figsize=(COL_W, 2.0))
    cols = ["#8a6a00" if "Flight" in r[0] else "#c0392b" if "P-Trak" in r[0] else "#2a9d8f" for r in rows]
    ax.scatter([r[1] for r in rows], range(len(rows)), s=30, color=cols, zorder=3)
    for i, r in enumerate(rows):
        ax.text(r[1] + 2.5, i, f"{r[1]:.0f}", fontsize=6.5, color=INK, va="center")
    ax.axvline(iss, color=INK, lw=0.9, ls="--")
    ax.text(iss - 1.5, -0.9, "ISS alarm 250 s", fontsize=6.5, color=INK, ha="right", va="center")
    ax.set_yticks(range(len(rows)), [r[0] for r in rows])
    ax.set_ylim(-1.4, len(rows) - 0.5)
    ax.set_xlim(190, 268)
    ax.set_xlabel("90th-percentile latency at \u2264 1 false-alarm event (s)")
    clean(ax)
    ax.tick_params(axis="y", length=0)
    save(fig, "fig_channel_ablation")


if __name__ == "__main__":
    for name, fn in [("table1_covariates", table1), ("table2_detection", table2),
                     ("table3_identification", table3), ("table4_confounds", table4)]:
        (TAB / f"{name}.tex").write_text(fn(), encoding="utf-8")
    fig_tradeoff()
    fig_confusion()
    fig_paired_latency()
    fig_channel_ablation()
    print("wrote", sorted(p.name for p in TAB.iterdir()), sorted(p.name for p in FIG.glob("*.pdf")))
