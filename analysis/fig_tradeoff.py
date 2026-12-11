"""Fig. 1: latency vs false-alarm trade-off (LOTO-41), median and P90 panels."""
from __future__ import annotations

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd

from common import WORK

S = pd.read_csv(WORK / "stage1_simple.csv")
S = S[S.scheme == "loto"]
L = pd.concat([pd.read_csv(WORK / f"stage1_{k}_loto.csv") for k in ["smoke_if", "ae"]])
D = pd.concat([S, L], ignore_index=True)
HOURS = S[(S.detector == "iss") & (S.op == "q1.0")].clean_armed_s.sum() / 3600

SERIES = [("iss", "ISS scatter alarm", "#000000", "o", "-"),
          ("smoke_thr", "Smoke thresholds (7 ch.)", "#2a9d8f", "^", "-"),
          ("flight_thr", "Flight detectors only (5 ch.)", "#8a6a00", "X", "-."),
          ("smoke_if", "Smoke Isolation Forests", "#2a64ad", "s", "-"),
          ("cusum", "CUSUM", "#e8873a", "v", "--"),
          ("ewma", "EWMA", "#c0392b", "D", "--"),
          ("ae", "Autoencoder", "#7b52ab", "P", ":")]

plt.rcParams.update({"font.family": "serif",
                     "font.serif": ["Times New Roman", "Times", "Liberation Serif", "Nimbus Roman"],
                     "mathtext.fontset": "stix", "font.size": 9, "axes.linewidth": 0.8,
                     "pdf.fonttype": 42, "ps.fonttype": 42})   # Times-style text, TrueType embedding
fig, axes = plt.subplots(2, 1, figsize=(3.5, 3.6), sharex=True)
for key, label, col, mk, ls in SERIES:
    d = D[D.detector == key]
    pts = []
    for op, g in d.groupby("op"):
        if g.alert_s.notna().sum() < 41:
            continue
        pts.append((g.fa_events.sum() / HOURS, g.alert_s.median(), g.alert_s.quantile(0.9), op))
    pts.sort(key=lambda p: (p[0], -p[1]))
    if not pts:
        continue
    x = np.array([p[0] for p in pts])
    for ax, j in zip(axes, (1, 2)):
        y = np.array([p[j] for p in pts])
        ax.plot(x, y, ls=ls, color=col, marker=mk, ms=3.5, lw=1.2, label=label)
        q1 = [p for p in pts if p[3] == "q1.0"]
        if q1:
            ax.plot(q1[0][0], q1[0][j], marker=mk, ms=8, mfc="none", mec=col, mew=1.2)
for ax in axes:
    ax.set_xscale("symlog", linthresh=0.42, linscale=0.44)
    ax.grid(True, color="#e4e3df", lw=0.5)
    ax.spines[["top", "right"]].set_visible(False)
axes[0].set_ylim(95, 152)
axes[1].set_ylim(185, 275)
axes[0].set_ylabel("Median latency (s)")
axes[1].set_ylabel("90th-pct latency (s)")
axes[1].set_xlabel("False alarms per clean-air hour")
ticks = [0, 0.42, 1, 2, 5, 10, 30, 80]
axes[1].set_xticks(ticks)
axes[1].set_xticklabels(["0", "0.42", "1", "2", "5", "10", "30", "80"])
axes[1].set_xlim(-0.05, 90)
h, l = axes[0].get_legend_handles_labels()
fig.legend(h, l, loc="upper center", ncol=2, fontsize=6.5, frameon=False, bbox_to_anchor=(0.55, 1.0))
fig.tight_layout(rect=(0, 0, 1, 0.86))
fig.savefig(WORK / "fig_tradeoff.pdf")
fig.savefig(WORK / "fig_tradeoff.png", dpi=200)
print("saved")
