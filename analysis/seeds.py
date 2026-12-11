"""RF (all features, fused gate, steady state) over seeds 0-3, LOTO."""
import pickle, numpy as np, pandas as pd
from joblib import Parallel, delayed
import stage2 as s2
from common import WORK
gates = pickle.load(open(WORK / "gates_loto.pkl", "rb"))
def fold(tid, seed):
    tw = s2.ec.aligned_windows(s2.W[s2.W.test_id.isin([t for t in s2.LAB if t != tid])])
    m = s2.make("rf"); m[-1].set_params(random_state=seed)
    m.fit(tw[s2.FEAT_ALL].to_numpy(), tw.test_id.map(s2.LAB).to_numpy())
    gm = gates["fused8"][tid]; fr = s2.W[s2.W.test_id == tid].set_index("Time")
    p, _ = s2.decide(m, lambda d: d[s2.FEAT_ALL].to_numpy(), gm["Time"], gm["t_rel"], gm["alarm"], fr, 0)
    return p == s2.LAB[tid]
for seed in [1, 2, 3]:
    r = Parallel(n_jobs=2)(delayed(fold)(t, seed) for t in sorted(s2.LAB))
    print("seed", seed, sum(r), flush=True)
