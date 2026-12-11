"""Reviewer robustness checks on the final-batch rate-of-rise rule.
Same protocol as scripts/run_final_experiments.py (LOTO-41, q=0.999 of positive
training clean-air slopes, 3 consecutive ticks) with three changes under test:
  noise : white noise added AFTER the lag, std = the raw thermocouple's clean-air noise,
          then quantised to the raw 0.015 C step (a slow sensor still has its own noise)
  gain  : heating rise scaled by k (a remote sensor sees a weaker signal)
  minfrac: slope window valid with >=60% of samples (paper's rule) instead of 100%
"""
import sys, json, numpy as np, pandas as pd
sys.path.insert(0, sys.argv[1] + '/src')
import evaluate_chained as E
rng = np.random.default_rng(0)
raw = E.load_packets(); ids = sorted(raw.test_id.unique())

def lag(x, tau):
    if tau == 0: return x.copy()
    a = 1 - np.exp(-1.0 / tau); y = np.empty_like(x); z = float(np.nanmedian(x[:30]))
    for i, v in enumerate(x):
        if np.isfinite(v): z += a * (v - z)
        y[i] = z
    return y

def slope(y, w, ok, minfrac):
    # least-squares slope over trailing w seconds using present samples only
    t = np.arange(len(y), dtype=float); m = ok.astype(float); yy = np.where(ok, y, 0.0)
    R = lambda s: pd.Series(s).rolling(w, min_periods=1).sum().to_numpy()
    n, st, sy, stt, sty = R(m), R(t * m), R(yy), R(t * t * m), R(t * yy)
    den = n * stt - st ** 2
    with np.errstate(invalid='ignore', divide='ignore'):
        s = (n * sty - st * sy) / den
    s[(n < np.ceil(minfrac * w)) | (n < 3) | (np.arange(len(y)) < w - 1)] = np.nan
    return s

# raw clean-air noise of the thermocouple: std of first differences / sqrt(2), armed clean air
dif = []
for tid, g in raw.groupby('test_id'):
    on = g.loc[g.heat == 1, 'Time'].min(); c = g[(g.Time < on) & (g.Time >= g.Time.iloc[0] + 30)]
    dt = np.diff(c.Time.to_numpy()); dx = np.diff(c.plume_t.to_numpy()); dif.append(dx[dt == 1])
SIG = float(np.std(np.concatenate(dif)) / np.sqrt(2)); QSTEP = 0.015

def prep(noise, k, tau, w, minfrac):
    out = {}
    for tid, g in raw.groupby('test_id', sort=True):
        t = g.Time.to_numpy(int); x = g.plume_t.to_numpy(float)
        grid = np.arange(t[0], t[-1] + 1); ok = np.isin(grid, t)
        xx = pd.Series(x, index=t).reindex(grid).ffill().to_numpy()
        on = int(g.loc[g.heat == 1, 'Time'].min()); rel = grid - on
        b = np.median(xx[:30]); xx = b + np.where(rel >= 0, k, 1.0) * (xx - b) if k != 1 else xx
        # scale only the departure after heater-on (clean air untouched)
        y = lag(xx, tau)
        if noise:
            y = y + rng.normal(0, SIG, len(y)); y = np.round(y / QSTEP) * QSTEP
        s = slope(y, w, ok, minfrac); armed = (grid >= grid[0] + 30) & ok
        out[tid] = (s, armed, rel, ok)
    return out

def run(noise, k, tau, w, minfrac, q=0.999):
    P = prep(noise, k, tau, w, minfrac); rows = []
    for h in ids:
        tr = np.concatenate([P[i][0][P[i][1] & (P[i][2] < 0)] for i in ids if i != h])
        tr = tr[np.isfinite(tr) & (tr > 0)]; thr = np.quantile(tr, q)
        s, armed, rel, ok = P[h]; valid = np.isfinite(s) & armed; above = valid & (s > thr)
        alarm = (pd.Series(above.astype(int)).rolling(3, min_periods=3).sum().to_numpy() >= 3) & valid
        pre = alarm & (rel < 0); fa = int(np.sum(pre & ~np.r_[False, pre[:-1]]))
        post = np.flatnonzero(alarm & (rel >= 0)); a = float(rel[post[0]]) if len(post) else np.nan
        rows.append((a, fa, int(np.sum(armed & (rel < 0)))))
    a = np.array([r[0] for r in rows]); fa = sum(r[1] for r in rows); hrs = sum(r[2] for r in rows) / 3600
    det = np.isfinite(a)
    return dict(noise=noise, gain=k, tau=tau, w=w, minfrac=minfrac, q=q, det=int(det.sum()),
                med=float(np.median(a[det])) if det.any() else None,
                p90=float(np.quantile(a[det], .9)) if det.any() else None,
                fa=fa, fah=round(fa / hrs, 2))

if __name__ == '__main__':
    res = []
    cfgs = []
    for tau in (0, 15, 30, 60):
        for w in (5, 10, 30):
            cfgs.append((False, 1.0, tau, w, 1.0))   # reproduce final batch
            cfgs.append((False, 1.0, tau, w, 0.6))   # paper's 60% window rule
            cfgs.append((True, 1.0, tau, w, 0.6))    # + sensor noise after lag
    for k in (0.3, 0.1, 0.03):
        for tau in (0, 30, 60):
            cfgs.append((True, k, tau, 10, 0.6))
    for c in cfgs:
        r = run(*c); res.append(r); print(json.dumps(r), flush=True)
    for q in (0.995, 0.9995, 1.0):
        r = run(True, 1.0, 60, 10, 0.6, q); res.append(r); print(json.dumps(r), flush=True)
    print('SIG', SIG)
    pd.DataFrame(res).to_csv(sys.argv[2], index=False)
