**Heater-aligned baseline (published protocol), q = 1.0, 8-fold GroupKFold, 41 tests**

| Scenario | Detected | Median delay (s) [95 % CI] | P90 (s) | Max (s) | Lead vs ISS (s) | Beats ISS | Triggered by plume_t | False alarms | FA/h [95 % Poisson CI] |
|---|---|---|---|---|---|---|---|---|---|
| Baseline (no delay) | 41/41 | 3 [3, 4] | 5 | 6 | 131 | 41/41 | 41/41 | 2 | 0.74 [0.09, 2.67] |
| plume_t removed | 41/41 | 131 [129, 141] | 251 | 837 | 1 | 33/41 | 0/41 | 2 | 0.74 [0.09, 2.67] |
| Shift 15 s | 41/41 | 18 [18, 18] | 20 | 21 | 116 | 41/41 | 41/41 | 2 | 0.74 [0.09, 2.67] |
| Shift 30 s | 41/41 | 33 [33, 33] | 35 | 37 | 101 | 41/41 | 41/41 | 3 | 1.11 [0.23, 3.24] |
| Shift 60 s | 41/41 | 63 [63, 63] | 65 | 67 | 71 | 41/41 | 40/41 | 3 | 1.11 [0.23, 3.24] |
| Slow sensor, τ = 15 s | 41/41 | 131 [129, 141] | 251 | 837 | 1 | 33/41 | 0/41 | 2 | 0.74 [0.09, 2.67] |
| Slow sensor, τ = 30 s | 41/41 | 131 [129, 141] | 251 | 837 | 1 | 33/41 | 0/41 | 2 | 0.74 [0.09, 2.67] |
| Slow sensor, τ = 60 s | 41/41 | 131 [129, 141] | 251 | 837 | 1 | 33/41 | 0/41 | 2 | 0.74 [0.09, 2.67] |
| ISS scatter alarm (ref.) | 41/41 | 134 [130, 191] | 250 | 839 | – | – | – | 2 | 0.74 [0.09, 2.67] |
| Ionisation A alarm (ref.) | 38/41 | 136 [131, 194] | 254 | 712 | – | – | – | 1 | 0.37 [0.01, 2.06] |

**Arming baseline (causal, deployable), q = 1.0, 8-fold GroupKFold, 41 tests**

| Scenario | Detected | Median delay (s) [95 % CI] | P90 (s) | Max (s) | Lead vs ISS (s) | Beats ISS | Triggered by plume_t | False alarms | FA/h [95 % Poisson CI] |
|---|---|---|---|---|---|---|---|---|---|
| Baseline (no delay) | 41/41 | 3 [3, 4] | 5 | 6 | 130 | 41/41 | 41/41 | 4 | 1.69 [0.46, 4.32] |
| plume_t removed | 41/41 | 132 [129, 145] | 251 | 837 | 1 | 28/41 | 0/41 | 7 | 2.95 [1.19, 6.09] |
| Shift 15 s | 41/41 | 18 [18, 18] | 20 | 21 | 115 | 41/41 | 41/41 | 4 | 1.69 [0.46, 4.32] |
| Shift 30 s | 41/41 | 33 [33, 33] | 35 | 36 | 100 | 41/41 | 41/41 | 3 | 1.27 [0.26, 3.70] |
| Shift 60 s | 41/41 | 63 [63, 63] | 65 | 66 | 70 | 41/41 | 40/41 | 3 | 1.27 [0.26, 3.70] |
| Slow sensor, τ = 15 s | 41/41 | 8 [5, 125] | 189 | 836 | 122 | 37/41 | 25/41 | 7 | 2.95 [1.19, 6.09] |
| Slow sensor, τ = 30 s | 41/41 | 59 [6, 129] | 193 | 836 | 11 | 35/41 | 20/41 | 8 | 3.38 [1.46, 6.65] |
| Slow sensor, τ = 60 s | 41/41 | 11 [8, 125] | 189 | 836 | 121 | 37/41 | 25/41 | 7 | 2.95 [1.19, 6.09] |
| ISS scatter alarm (ref.) | 41/41 | 133 [130, 141] | 250 | 838 | – | – | – | 1 | 0.42 [0.01, 2.35] |
| Ionisation A alarm (ref.) | 37/41 | 136 [135, 195] | 253 | 712 | – | – | – | 1 | 0.42 [0.01, 2.35] |

**Why: temperature-only diagnostics and score headroom (q = 1.0)**

Median delay, detected, false alarms/h for the fused detector, for plume_t alone with an Isolation Forest (IF), and for plume_t alone with a plain threshold. Headroom: median over tests of the peak normalised plume_t score in 0-120 s vs the mean fused threshold.

| Baseline | Scenario | Fused | IF alone | Threshold alone | plume_t clean-air ref (raw IF) | Peak score | Fused threshold | Tests where peak clears |
|---|---|---|---|---|---|---|---|---|
| heater | Baseline (no delay) | 3 s, 41/41, 0.74 | 3 s, 41/41, 0.37 | 3 s, 41/41, 0.37 | 0.651 | 1.153 | 1.073 | 41/41 |
| heater | Shift 15 s | 18 s, 41/41, 0.74 | 18 s, 41/41, 0.37 | 18 s, 41/41, 0.37 | 0.649 | 1.170 | 1.073 | 41/41 |
| heater | Shift 30 s | 33 s, 41/41, 1.11 | 33 s, 41/41, 0.37 | 33 s, 41/41, 0.37 | 0.654 | 1.158 | 1.073 | 41/41 |
| heater | Shift 60 s | 63 s, 41/41, 1.11 | 63 s, 41/41, 0.74 | 63 s, 41/41, 0.37 | 0.661 | 1.131 | 1.073 | 41/41 |
| heater | Slow sensor, τ = 15 s | 131 s, 41/41, 0.74 | 4 s, 31/41, 0.37 | 3 s, 41/41, 0.37 | 0.729 | 1.045 | 1.073 | 0/41 |
| heater | Slow sensor, τ = 30 s | 131 s, 41/41, 0.74 | none, 0/41, 0.37 | 3 s, 41/41, 0.37 | 0.748 | 1.010 | 1.073 | 0/41 |
| heater | Slow sensor, τ = 60 s | 131 s, 41/41, 0.74 | none, 0/41, 0.74 | 3 s, 41/41, 0.37 | 0.762 | 0.992 | 1.073 | 0/41 |
| arming | Baseline (no delay) | 3 s, 41/41, 1.69 | 3 s, 41/41, 0.42 | 3 s, 41/41, 1.27 | 0.624 | 1.206 | 1.064 | 41/41 |
| arming | Shift 15 s | 18 s, 41/41, 1.69 | 18 s, 41/41, 0.84 | 18 s, 41/41, 0.42 | 0.641 | 1.171 | 1.066 | 41/41 |
| arming | Shift 30 s | 33 s, 41/41, 1.27 | 33 s, 41/41, 0.00 | 33 s, 41/41, 1.69 | 0.631 | 1.208 | 1.065 | 41/41 |
| arming | Shift 60 s | 63 s, 41/41, 1.27 | 63 s, 41/41, 0.00 | 63 s, 41/41, 1.27 | 0.644 | 1.179 | 1.065 | 41/41 |
| arming | Slow sensor, τ = 15 s | 8 s, 41/41, 2.95 | 5 s, 41/41, 1.27 | 4 s, 41/41, 8.44 | 0.719 | 1.067 | 1.061 | 25/41 |
| arming | Slow sensor, τ = 30 s | 59 s, 41/41, 3.38 | 6 s, 30/41, 0.42 | 4 s, 41/41, 3.80 | 0.720 | 1.065 | 1.063 | 20/41 |
| arming | Slow sensor, τ = 60 s | 11 s, 41/41, 2.95 | 7 s, 41/41, 0.42 | 5 s, 41/41, 2.53 | 0.723 | 1.067 | 1.061 | 25/41 |
