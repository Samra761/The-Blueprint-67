# Follow-up experiments (December 2026)

Two batches of follow-up experiments run after commit `6bb4bf6`, plus the reviewer checks made before their numbers went into the revised paper. Nothing here overwrites `results/` or `reports/`.

All runs use the causal arming baseline, LOTO-41, N = 3 and `psi101` labels unless stated.

## What is here

| Folder | Contents |
|---|---|
| `scripts/` | Experiment code. `s1.py`, `ev1.py`, `s2.py`, `ev2.py`, `s2on.py`, `ev3.py`, `ev4.py` and `ror.py` are batch 1. `run_final_experiments.py` is batch 2. Scripts named `reviewer_*` and `ev2_seed0.py` are the reviewer checks. |
| `results/batch1_review_v2/` | Batch 1 outputs: Stage 1 ablations, Stage 2 gate and feature ablations (seeds 0–3), onset-window training and rate of rise under lag. These are the numbers the revised paper uses. |
| `results/batch2_final/` | Batch 2 outputs: rate of rise under first-order lag with a different calibration, and 20-tree alarm-onset Stage 2 training. These are exploratory and not used in the paper. |
| `results/reviewer_checks/` | Rate of rise with sensor noise added after the lag and a weaker temperature rise (gain *k*), under both calibrations. |

## How to run

Copy the scripts into an empty working folder and run them there (the evaluation scripts `exec` `ev2.py` from the working folder), with the pinned requirements installed:

    export REPO=/path/to/The-Blueprint-67
    mkdir run && cd run && cp $REPO/experiments/followup_2026_12/scripts/*.py .
    python s1.py                       # repeat until it reports 41 folds (stops every ~4 min, resumes from cache)
    python ev1.py                      # Stage 1 ablation table
    python s2.py 0 rf-all,rf-noT,rf-onlyT,lr-all,lr-noT   # repeat until "done"
    python s2.py 1 rf-all,rf-noT       # likewise seeds 2 and 3
    python ev2.py                      # Stage 2 tables (ev2_seed0.py needs only seed 0 rf-all and rf-noT)
    python s2on.py 0 rfon-all,rfon-noT # onset windows; repeat until "done"
    python ev3.py                      # onset training vs original training
    python ev4.py                      # Stage 2 gated by the latched rate-of-rise alarm
    python ror.py                      # rate of rise under simulated lag; repeat until 7 scenarios finish
    python reviewer_ror_noise.py ror_noise.csv                          # noise and gain check, paper calibration
    python reviewer_ror_check_final_protocol.py $REPO ror_check.csv     # same, batch 2 calibration
    N_TREES=20 python run_final_experiments.py                          # batch 2 Stage 2 (--ror-only for its lag sweep)

## Reproduction status

The reviewer reran the scripts on the committed packets (scikit-learn 1.9.1, pandas 3.0.5, numpy 2.5.3, Python 3.13; the pins are 1.9.0, 3.0.3 and 2.4.6).

| Result | Status |
|---|---|
| Stage 1 ablations (`ev1.py`, all 7 rows and the per-test CSV) | Reproduced exactly |
| Rate of rise under delay and lag (`ror.py`, 7 scenarios × 4 detectors, per-test CSV) | Reproduced exactly |
| Stage 2 seed 0: fused, smoke-only, thermocouple and rate-of-rise gates, all and no-`plume_t` features, latched and unlatched | Reproduced exactly |
| Stage 2 seeds 1–3, logistic regression rows, `plume_t`-only features | Not rerun; taken from batch 1 output |
| Onset-window training, 500 trees (`ev3.py`) | Steady state and first tick reproduced; counts at 60, 120 and 300 s differ by 1–2 tests in three rows. Conclusion unchanged. |
| Batch 2 rate-of-rise table | Reproduced exactly |
| Batch 2 Stage 2, 20 trees | Reran with the patched script. 96% of the 246 test-level predictions agree. The counts move by 1–2 tests: alarm-onset training gave 15 (onset), 32 (later) and 30 (all) against the authors' 13, 31 and 30; heater-aligned training gave 15, 31 and 31 against 16, 31 and 31. A 20-tree forest is that noisy, so neither arm shows a consistent gain, which matches the 500-tree batch 1 run. |

## Review findings

**Fixed in this folder**

1. `s1.py` listed fold files in a hard-coded `/tmp/x`, so it crashed after writing the last fold. It now lists the working folder.
2. `run_final_experiments.py` assumed it lived in `<repo>/scripts/` and wrote into the repository. It now takes the repository from `$REPO` and writes to `./experimental`. `N_TREES` sets the forest size (default 20, as run).
3. `run_final_experiments.py` was run on pandas 2.2.3. Under the repository's pinned pandas 3 it crashed, because `to_numpy()` on a rolling result is read-only under copy-on-write. The slope array is now copied, and the patched script reproduces the batch 2 lag table exactly.

**Points that limit what the numbers can support**

4. *Batch 2 misses test 75 by construction.* Its slope windows need every sample present. Test 75 drops a packet about every 10 s, so 10 s and 30 s windows never form and the test is never detected. With the 60% rule the paper uses everywhere else, all six affected rows detect 41/41.
5. *The two batches calibrate the rate-of-rise rule differently.* Batch 1 uses the paper's rule: the maximum (q = 1.0) of the 3-tick sustained slope over training clean air. Batch 2 uses the 0.999 quantile of positive raw slopes. Their tables should not be mixed. The paper uses batch 1.
6. *The lag model flatters a slope rule.* A first-order filter applied to the recorded thermocouple smooths its noise along with its signal, so the clean-air threshold falls about 30-fold at τ = 60 s (batch 2 thresholds). The reviewer check adds white noise after the lag (σ = 0.30 °C, the raw clean-air noise, quantised to the 0.015 °C resolution). With the paper's calibration and τ = 60 s, the median rose from 4 s to 6 s and the 90th percentile from 6 s to 11 s, still with one false-alarm event. Signal strength matters more. With the rise scaled to 10%, detection fell to 34/41 (τ = 30 s) and 32/41 (τ = 60 s).
7. *Some results were found after the operating point was fixed.* These are the thermocouple-only forest (0 false alarms) and the latched gate. The latch was added after seeing that the thermocouple alarm closes when heating stops. The paper keeps the fused detector as the operating point and labels both as post hoc.
8. *Batch 2's report says the LOTO-41 thermocouple-only 0.00/h figure could not be reproduced from its archive.* The figure is not among the committed `results/` files, but `ev1.py` computes it from commit `6bb4bf6`, and it reproduces exactly. The 95% Poisson upper bound is 1.56/h, so "zero observed events" is the honest wording.
9. *The alarm clock in `ev2.py` starts at the first alarm, even before heater-on.* This happens in one test under the fused and smoke-only gates; the output flags it as `clock started pre-heater: 1`. For the smoke-only system, the alarm comes at a median of 131 s, so its "alarm steady" windows run to about 730 s after heater-on. That is past the 599 s the classifier was trained on, which partly explains 21/41 against 25/41 on the heater clock.
10. *Stage 1 uses one seed.* False-alarm counts are 0–9 events in 2.37 h, so the 95% intervals overlap for most rows. For example, the fused detector's 2.11/h [0.69, 4.93] overlaps the ISS alarm's 0.42/h [0.01, 2.35].

## Headline numbers used in the revised paper

- **Stage 1, LOTO-41.** The fused 8 forests reach 3 s median and 2.11/h. A forest on `plume_t` alone reaches 3 s and 0.00/h [0, 1.56]. The 10 s rate of rise reaches 3 s and 0.42/h. The 7 smoke forests reach 131 s, beat the ISS alarm in 29/41 tests and give 2.53/h. The ISS alarm reaches 133 s and 0.42/h.
- **Rate of rise under simulated transport.** A pure delay of d seconds gives a median of d + 3 s. A first-order lag with τ ≤ 60 s gives 4 s. Each scenario has one false-alarm event.
- **Stage 2, steady state.** The fused gate with all features gives 33/41 in seed 0 (33, 33, 34, 34 over seeds 0–3). Without `plume_t` features it gives 26/41 with windows timed from heater-on (the paper's clock) and 25/41 timed from the first alarm. The smoke-only system gives 21/41 timed from its own alarm (the paper's figure) and 25/41 from heater-on; see item 9. A thermocouple gate gives 24/41 unlatched and 31/41 latched. A latched rate-of-rise gate gives 30/41.
- **Onset-window training.** No gain.
