# Final experiment run — exploratory results

## Scope and provenance

This run used the archived `The-Blueprint-67-main.zip` already in the Library. It contains 41 SAME-R tests and 58,386 packets. The committed chained LOTO metrics were generated 2026-11-23; this archive therefore does not contain every newer result described in the latest discussion. In particular, the archive’s LOTO sensor table reports a thermocouple-only FAR of 0.37/h, while the separate 8-fold thermal-lag study contains a zero-observed-false-alarm thermocouple-only operating point. It does **not** contain a matching LOTO-41 thermocouple-only result of 0.00/h. Do not cite that newer figure as reproduced from this archive.

## Experiment 1 — Stage 2 alarm-onset training

Training examples were aligned to each training test’s committed out-of-fold Stage-1 alarm time. The comparison model used the existing heater-relative windows. Both models were evaluated on the same held-out test windows aligned to the held-out test’s committed out-of-fold alarm. The `psi101` policy includes 41 labelled tests. This completed exploratory run used 20 Random Forest trees for runtime; the paper uses 500, so these numbers are diagnostic and must not replace the paper’s headline results.

| Training windows | Evaluation zone | Correct | Accuracy | Macro-F1 |
|---|---:|---:|---:|---:|
| alarm_onset_train | all_0_600 | 30/41 | 0.732 | 0.722 |
| alarm_onset_train | later_120_600 | 31/41 | 0.756 | 0.748 |
| alarm_onset_train | onset_0_120 | 13/41 | 0.317 | 0.282 |
| heater_aligned_train | all_0_600 | 31/41 | 0.756 | 0.748 |
| heater_aligned_train | later_120_600 | 31/41 | 0.756 | 0.748 |
| heater_aligned_train | onset_0_120 | 16/41 | 0.390 | 0.356 |

**Interpretation:** On later alarm-relative windows (120–600 s), alarm-onset training and heater-aligned training both produced 31/41 (0.756) in this 20-tree exploratory run. On the first 120 s, alarm-onset training produced 13/41 (0.317), compared with 16/41 (0.390) for heater-aligned training. This run therefore does not show an improvement from alarm-onset training. The final comparison must be rerun with the paper’s 500-tree configuration and reviewed for the exact training/evaluation-window policy before publication.

## Experiment 2 — causal temperature rate-of-rise rule

For each LOTO fold, the positive trailing temperature-slope threshold was set to the 99.9th percentile of training-fold clean-air slopes. The rule required three consecutive one-second exceedances. Sensor lag was simulated with a causal first-order low-pass response (time constants 0, 15, 30, and 60 s). Clean-air exposure counts only actual telemetry samples; gaps reset the persistence run.

| Sensor lag τ | Slope window | Detected | Median delay | P90 delay | False alarms | FAR / h |
|---:|---:|---:|---:|---:|---:|---:|
| 0 s | 5 s | 41/41 | 3.0 s | 5.0 s | 0 | 0.00 |
| 0 s | 10 s | 40/41 | 3.0 s | 5.1 s | 0 | 0.00 |
| 0 s | 30 s | 40/41 | 4.0 s | 12.4 s | 1 | 0.42 |
| 15 s | 5 s | 41/41 | 3.0 s | 6.0 s | 0 | 0.00 |
| 15 s | 10 s | 40/41 | 4.0 s | 6.0 s | 2 | 0.84 |
| 15 s | 30 s | 40/41 | 5.0 s | 12.4 s | 1 | 0.42 |
| 30 s | 5 s | 41/41 | 3.0 s | 6.0 s | 0 | 0.00 |
| 30 s | 10 s | 40/41 | 4.0 s | 6.0 s | 2 | 0.84 |
| 30 s | 30 s | 40/41 | 5.0 s | 12.4 s | 1 | 0.42 |
| 60 s | 5 s | 41/41 | 3.0 s | 6.0 s | 0 | 0.00 |
| 60 s | 10 s | 40/41 | 4.0 s | 6.1 s | 1 | 0.42 |
| 60 s | 30 s | 40/41 | 5.0 s | 12.4 s | 1 | 0.42 |

**Interpretation:** The 5-second slope rule detected 41/41 tests at a 3-second median across all four simulated lag settings. It recorded zero false-alarm events for τ = 0, 15, and 60 s, and one event (0.42/h) for τ = 30 s. The 10- and 30-second windows missed one test in every lag condition. This is a promising result, but it is an exploratory single-threshold study on 2.37 h of clean-air exposure: zero observed events does not establish a zero underlying false-alarm rate. Threshold robustness, confidence intervals, independent test conditions, and the exact sensor-lag model need to be documented before making a strong claim.

## What is and is not complete

- Completed: 41-fold rate-of-rise sweep across 12 lag/window combinations.
- Completed: 41-fold Stage-2 comparison with alarm-onset versus heater-aligned training, using 20 trees.
- Not completed: a full 500-tree Stage-2 onset-window rerun. An attempted 100-tree full run did not complete within the execution window; its partial output was not used.
- Not reproduced from this archive: the claimed LOTO-41 thermocouple-only 0.00/h result. The available archive contains a different LOTO value.
- No original `results/` or manuscript artifacts were overwritten. New outputs are isolated under `experimental/`.

## Files

- `scripts/run_final_experiments.py` — experiment code.
- `experimental/rate_of_rise_loto_per_test.csv` and `rate_of_rise_summary.json` — rate-of-rise results.
- `experimental/stage2_alarm_onset_per_test_20trees.csv` and `stage2_alarm_onset_summary_20trees.json` — Stage-2 results.
- `experimental/run_metadata.json` — data hashes, environment, and protocol details.
