"""Export the committed study artifacts as compact JSON for the web interface.

Reads only files already in the repository and uses only the standard library:

  SAME_R_WIDE_PACKETS.jsonl          1 Hz telemetry, 41 flight tests
  results/chained_loto_per_test.csv  alarms and material calls (arming, N = 3, psi101)
  .../stage1_per_test.csv            smoke-only detector alarms (no thermocouple)
  .../all_subsets_loto.csv           detection result for all 255 sensor subsets
  .../classifier_loto.csv            material result for the subsets that were scored

Run from anywhere:  python web/scripts/build_data.py
"""
import csv
import json
import statistics as st
from collections import defaultdict
from pathlib import Path

WEB = Path(__file__).resolve().parents[1]
ROOT = WEB.parent
PACKETS = ROOT / "Sensor_Systems_and_Telemetry_Integration/ml_lead_handoff/SAME_R_WIDE_PACKETS.jsonl"
CHAINED = ROOT / "results/chained_loto_per_test.csv"
SMOKE = ROOT / "experiments/followup_2026_12/results/batch1_review_v2/stage1_per_test.csv"
SENS = ROOT / "reports/sensor_sensitivity"

CHANNELS = ["plume_t", "iss_obs", "iss_sct", "sts", "ion_a", "ion_b", "ptrak", "dtb"]
T_MIN, T_MAX = -30, 600


def rows(path):
    with open(path, newline="", encoding="utf-8") as fh:
        yield from csv.DictReader(fh)


def num(v, digits=1):
    if v in ("", None, "nan"):
        return None
    f = round(float(v), digits)
    return int(f) if f == int(f) else f


def sig(v, n=4):
    return None if v is None else float(f"{v:.{n}g}")


def dump(path, obj):
    path.parent.mkdir(parents=True, exist_ok=True)
    text = json.dumps(obj, separators=(",", ":"), ensure_ascii=False)
    path.write_text(text + "\n", encoding="utf-8", newline="\n")


def load_telemetry():
    packets = defaultdict(list)
    with open(PACKETS, encoding="utf-8") as fh:
        for line in fh:
            p = json.loads(line)
            packets[p["test_id"]].append(p)
    out = {}
    for tid, ps in packets.items():
        ps.sort(key=lambda p: p["source_epoch_s"])
        on = next(p["source_epoch_s"] for p in ps if p["heating_in_progress"])
        off = next(p["source_epoch_s"] - on for p in ps
                   if p["source_epoch_s"] > on and not p["heating_in_progress"])
        clean = [p for p in ps if p["source_epoch_s"] < on]
        base = {}
        for c in CHANNELS:
            v = [p["channels"][c] for p in clean if p["channels"][c] is not None]
            base[c] = st.median(v) if v else 0.0
        grid = {int(round(p["source_epoch_s"] - on)): p["channels"] for p in ps}
        end = min(T_MAX, max(grid))
        series = {c: [grid.get(t, {}).get(c) for t in range(T_MIN, end + 1)] for c in CHANNELS}
        out[tid] = {"off": int(off), "end": end, "base": base, "series": series}
    return out


def main():
    tele = load_telemetry()

    # One display scale per sensor, shared by every test: the 90th percentile of the
    # per-test peak change from clean air, but at least a quarter of the largest one so
    # that noise on a sensor that rarely reacts (STS) is not drawn as a response.
    span = {}
    for c in CHANNELS:
        peaks = sorted(max((abs(v - t["base"][c]) for v in t["series"][c] if v is not None), default=0)
                       for t in tele.values())
        span[c] = sig(max(peaks[int(0.9 * (len(peaks) - 1))], peaks[-1] / 4))

    smoke = {int(r["test"]): num(r["alert_s"]) for r in rows(SMOKE) if r["config"] == "Fused 7 smoke forests"}

    tests = []
    for r in rows(CHAINED):
        if (r["baseline"], r["n_persist"], r["policy"]) != ("arming", "3", "psi101"):
            continue
        tid = int(r["test_id"])
        t = tele[tid]
        tests.append({
            "id": tid, "material": r["label"], "aged": r["aged_over_600s"] == "True",
            "heaterOff": t["off"], "end": t["end"],
            "model": num(r["alert_s"]), "iss": num(r["iss_alert_s"]), "smoke": smoke[tid],
            "trigger": r["trigger_sensor"], "falseAlarms": int(r["fa_events"]),
            "cleanSecs": int(r["clean_armed_s"]), "issFalseAlarms": int(r["iss_fa_events"]),
            "first": r["pred_first_alert"] or None, "settled": r["pred_steady_state"] or None,
        })
        dump(WEB / f"public/data/{tid}.json", {
            "t0": T_MIN,
            "base": {c: sig(t["base"][c]) for c in CHANNELS},
            "series": {c: [sig(v) for v in t["series"][c]] for c in CHANNELS},
        })
    tests.sort(key=lambda t: t["id"])

    material = {}
    for r in rows(SENS / "classifier_loto.csv"):
        if r["split"] == "loto":
            material[r["config"]] = int(r["cls_tests_correct"].split("/")[0])

    subsets = {}
    for r in rows(SENS / "all_subsets_loto.csv"):
        chans = r["channels"].split("|")
        key = sum(1 << CHANNELS.index(c) for c in chans)
        subsets[key] = [int(float(r["detected"])), num(r["latency_median_s"]), num(r["latency_p90_s"]),
                        num(r["fa_per_hr"], 2), int(float(r["beats_iss_alarm"])), material.get(r["config"])]
    assert len(tests) == 41 and len(subsets) == 255, (len(tests), len(subsets))

    dump(WEB / "src/data/study.json", {
        "span": span, "tests": tests, "subsets": {str(k): subsets[k] for k in sorted(subsets)},
    })
    with_material = sum(v[5] is not None for v in subsets.values())
    print(f"{len(tests)} tests, {len(subsets)} subsets ({with_material} with a material score)")


if __name__ == "__main__":
    main()
