"""Robustness of the 10 s rate-of-rise rule (batch-1 ror.py protocol: repo thermal_lag model,
repo causal features, q = 1.0 of N=3-sustained training clean-air slope, LOTO-41).
Adds white sensor noise AFTER the lag (std = raw thermocouple clean-air noise, quantised to the
raw 0.015 C step) and scales the post-heater-on temperature rise by a gain k (weaker remote signal)."""
import sys, os, numpy as np, pandas as pd
sys.path.insert(0, os.environ['REPO'] + '/src')
import evaluate_chained as E, thermal_lag as TL
E.seed_everything(); df = E.load_packets(); rng = np.random.default_rng(0)
dif = []
for tid, g in df.groupby('test_id'):
    on = g.loc[g.heat == 1, 'Time'].min(); c = g[(g.Time < on) & (g.Time >= g.Time.iloc[0] + 30)]
    dt = np.diff(c.Time.to_numpy()); dif.append(np.diff(c.plume_t.to_numpy())[dt == 1])
SIG = float(np.std(np.concatenate(dif)) / np.sqrt(2)); QS = 0.015
S = lambda f, s: E.sustained(f.test_id.to_numpy(), f.Time.to_numpy(), s, 3)
rows = []
for mode, d, noise, k in [('slow', 30, True, 1.0), ('slow', 60, True, 1.0), ('shift', 60, True, 1.0),
                          ('slow', 30, True, 0.3), ('slow', 60, True, 0.3),
                          ('slow', 30, True, 0.1), ('slow', 60, True, 0.1), ('none', 0, True, 0.1)]:
    parts = []
    for tid, raw in df.groupby('test_id'):
        raw = raw.reset_index(drop=True).copy(); on = int(raw.loc[raw.heat == 1, 'Time'].min())
        x = raw.plume_t.to_numpy(float); b = np.median(x[:30])
        x = np.where(raw.Time.to_numpy() >= on, b + k * (x - b), x)
        x = TL.delay_signal(raw.Time.to_numpy(), x, mode, d)
        if noise: x = np.round((x + rng.normal(0, SIG, len(x))) / QS) * QS
        raw['plume_t'] = x
        tk, _ = E.causal_features(raw[['Time'] + E.CHANNELS], 'arming')
        tk['test_id'] = tid; tk['t_rel'] = tk.Time - on
        parts.append(tk[['test_id', 'Time', 't_rel', 'armed', 'plume_t_slope10']])
    A = pd.concat(parts, ignore_index=True); ev = []
    for tid in sorted(A.test_id.unique()):
        tr = A[A.test_id != tid]; cal = tr[(tr.t_rel < 0) & tr.armed]; te = A[A.test_id == tid].reset_index(drop=True)
        th = np.nanquantile(S(cal, cal.plume_t_slope10.fillna(0).to_numpy()), 1.0)
        al = np.nan_to_num(S(te, np.where(te.armed, te.plume_t_slope10.fillna(0), np.nan)), nan=-np.inf) > th
        ev.append(E.alarm_events(al, te.t_rel.to_numpy(), te.armed.to_numpy()))
    e = pd.DataFrame(ev); a = e.alert_s; h = e.clean_armed_s.sum() / 3600; n = e.fa_events.sum()
    r = dict(mode=mode, d=d, noise=noise, gain=k, det=int(a.notna().sum()), within120=int((a <= 120).sum()),
             med=a.median(), p90=a.quantile(.9), fa=int(n), fah=round(n / h, 2))
    rows.append(r); print(r, flush=True)
print('SIG', SIG); pd.DataFrame(rows).to_csv(sys.argv[1], index=False)
