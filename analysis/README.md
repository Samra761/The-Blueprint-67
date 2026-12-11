# Paper analyses: baselines, ablations, bootstrap and confound controls

These scripts produce every number in Tables II–IV and Fig. 1 of the paper that is not
already in `results/chained_loto_*`. They reuse the repository's own causal pipeline
(`src/evaluate_chained.py`: 30 s arming baseline, trailing windows, the same Isolation
Forest and Random Forest settings) and read only the pinned packet file
`Sensor_Systems_and_Telemetry_Integration/ml_lead_handoff/SAME_R_WIDE_PACKETS.jsonl`
plus `results/same_label_manifest.csv`. No NASA download is needed.

Outputs go to `results/paper/`. Run from the repository root, in this order:

| Step | Command | What it produces | Time (2 CPUs) |
|---|---|---|---|
| 1 | `python analysis/build_cache.py` | features for all 41 tests (`cache.pkl`) | 5 s |
| 2 | `python analysis/stage1_simple.py` | thresholds (7 ch., flight-only, leave-one-channel-out, single channel), ISS, CUSUM, EWMA; LOTO + LOSO | 20 s |
| 3 | `python analysis/stage1_learned.py loto smoke_if` (repeat with `ocsvm`, `ae`, `ocsvm_tuned`, `ae_tuned`; and `loso smoke_if`) | learned detectors, incl. fold-tuned SVM / autoencoder | ~20 min total |
| 4 | `python analysis/gates.py loto` and `python analysis/gates.py loso` | alarm masks for the fused (8-ch.) and smoke-only gates | ~10 min each |
| 5 | `python analysis/stage2.py loto` and `python analysis/stage2.py loso` | RF / LR / gradient boosting / k-NN identification, confound controls, within-Kapton setpoint check | ~10 min / 3 min |
| 6 | `python analysis/bootstrap.py` | bootstrap CIs on P90 latency and paired differences | 5 s |
| 7 | `python analysis/make_tables.py` | `paper_numbers.json`: every table value, exact CIs, Holm-adjusted p | 5 s |
| 8 | `python analysis/fig_tradeoff.py` | Fig. 1 (`fig_tradeoff.pdf`) | 5 s |
| 9 | `python analysis/infold_far.py` | matched-false-alarm comparison with each detector's operating point chosen inside the training folds (inner 4-fold CV), incl. leave-one-channel-out; sign / Pratt tests; P90 bootstrap | 1 min |
| 10 | `python analysis/smoke_pipeline.py` | fully smoke-only identifier trained on alarm-timed windows; per-material recall with Clopper–Pearson CIs (needs step 4 `loto` and step 5) | 2 min |
| 11 | `python analysis/revision_numbers.py` | `revision_numbers.json`: revised Table II (exact sign tests, Holm), in-fold block, per-material recall | 5 s |
| opt. | `python analysis/seeds.py` | RF accuracy for seeds 1–3 | 5 min |

`python analysis/summarise_s1.py loto results/paper/stage1_simple.csv` prints a quick Stage 1 summary.

The committed CSV and JSON files in `results/paper/` are enough to rerun steps 6–8 directly.
Intermediate pickles (`cache.pkl`, `gates_*.pkl`) are git-ignored and rebuilt by steps 1 and 4.

## Notes

* All fitted quantities are fit on training tests only (40 tests under LOTO, 8 sessions under
  LOSO). Learned-detector thresholds use inner 4-fold grouped out-of-fold clean-air scores.
* The One-Class SVM and autoencoder are rebuilt from the paper's description
  (scikit-learn `OneClassSVM`, `MLPRegressor`); their settings are listed in the paper,
  Section IV-A. The tuned variants select γ or the bottleneck width inside each outer fold.
* Logistic regression and k-NN use a median imputer and `StandardScaler` (C = 1; Euclidean 5-NN).
* Steps 9–11 were added in the v9 revision. With only ~0.6 h of clean air per inner fold, the
  0.42-per-hour target in `infold_far.py` already requires zero inner false alarms, so the 0.42 and 0
  targets select identical operating points; only the 0.42 rows are kept.
* `smoke_pipeline.py` times each training test's windows from that test's own LOTO smoke-gate alarm.
  That gate saw the held-out test's clean air (never its labels).
* Verified with Python 3.13, scikit-learn 1.9.1, NumPy 2.5.3, pandas 3.0.5, SciPy 1.18.1.
  Steps 1–2 and the spot checks reproduce the main run (`results/chained_loto_*`) exactly.
