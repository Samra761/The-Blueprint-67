"""Build arming-baseline tick and window features once (repository pipeline,
src/evaluate_chained.py) and cache them to results/paper/cache.pkl."""
import pickle
import time

from common import WORK, ec

t0 = time.time()
df = ec.load_packets()
labels, policy, man = ec.load_labels()
ticks, wins = ec.build_dataset(df, "arming")
print(len(df), "packets;", len(ticks), "ticks;", len(wins), "windows;", round(time.time() - t0, 1), "s")
with open(WORK / "cache.pkl", "wb") as f:
    pickle.dump({"df": df, "ticks": ticks, "wins": wins, "labels": labels, "policy": policy, "man": man}, f)
