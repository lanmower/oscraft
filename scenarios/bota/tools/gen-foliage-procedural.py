import argparse
import json
from pathlib import Path

import numpy as np
import scipy.signal as ss
import soundfile as sf

RATE = 22050
BED_SECONDS = 6
XFADE_SECONDS = 0.040
SEED = 20261212
ROOT = Path(__file__).resolve().parents[3]
PACKS = [ROOT / "scenarios" / "bota" / "assets" / "sounds", ROOT / "scenarios" / "moba" / "assets" / "sounds"]
RUSTLE_TYPES = [
    {"name": "rustle_light", "band": (1400, 5200), "lfo_hz": 0.45, "depth": 0.45},
    {"name": "rustle_dense", "band": (900, 3800), "lfo_hz": 0.9, "depth": 0.6},
    {"name": "rustle_grass", "band": (2200, 7000), "lfo_hz": 0.3, "depth": 0.35},
    {"name": "rustle_reeds", "band": (600, 2600), "lfo_hz": 0.6, "depth": 0.7},
    {"name": "rustle_canopy", "band": (500, 2000), "lfo_hz": 0.2, "depth": 0.5},
    {"name": "rustle_breeze", "band": (1000, 4500), "lfo_hz": 0.15, "depth": 0.8},
]
BIRD_TYPES = [
    {"name": "bird_chirp", "band": (2800, 6200), "burst_hz": 1.6, "burst_s": 0.09},
    {"name": "bird_warble", "band": (2000, 4800), "burst_hz": 0.8, "burst_s": 0.22},
    {"name": "bird_trill", "band": (3500, 7500), "burst_hz": 2.4, "burst_s": 0.05},
    {"name": "bird_call", "band": (1500, 3600), "burst_hz": 0.5, "burst_s": 0.35},
]


def band(x, lo, hi):
    sos = ss.butter(4, [lo, hi], btype="bandpass", fs=RATE, output="sos")
    return ss.sosfilt(sos, x)


def crossfade_loop(x):
    n = int(XFADE_SECONDS * RATE)
    ramp = np.linspace(0.0, 1.0, n)
    head = x[:n] * ramp + x[-n:] * (1.0 - ramp)
    return np.concatenate([head, x[n:-n]])


def rustle_bed(rng, spec):
    n = BED_SECONDS * RATE
    noise = rng.standard_normal(n)
    shaped = band(noise, *spec["band"])
    t = np.arange(n) / RATE
    lfo = 1.0 - spec["depth"] * (0.5 + 0.5 * np.sin(2 * np.pi * spec["lfo_hz"] * t + rng.uniform(0, 2 * np.pi)))
    shaped = shaped * lfo
    return crossfade_loop(shaped)


def bird_bed(rng, spec):
    n = BED_SECONDS * RATE
    x = np.zeros(n)
    count = max(1, int(round(spec["burst_hz"] * BED_SECONDS)))
    burst_n = int(spec["burst_s"] * RATE)
    env = np.hanning(burst_n)
    for _ in range(count):
        start = int(rng.uniform(0, n - burst_n))
        noise = rng.standard_normal(burst_n)
        x[start:start + burst_n] += band(noise, *spec["band"])[:burst_n] * env
    return crossfade_loop(x)


def normalise(x, peak=0.8):
    m = np.max(np.abs(x))
    return x * (peak / m) if m > 0 else x


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--manifest", default=str(ROOT / "scenarios" / "bota" / "foliage_beds_generated.json"))
    args = parser.parse_args()
    rng = np.random.default_rng(SEED)
    manifest = {"generator": "scenarios/bota/tools/gen-foliage-procedural.py", "seed": SEED, "rate": RATE, "beds": []}
    specs = [("rustle", s) for s in RUSTLE_TYPES] + [("bird", s) for s in BIRD_TYPES]
    for index, (kind, spec) in enumerate(specs, start=1):
        bed = rustle_bed(rng, spec) if kind == "rustle" else bird_bed(rng, spec)
        bed = normalise(bed, 0.6).astype(np.float32)
        name = "foliage_bed_%02d" % index
        for pack in PACKS:
            pack.mkdir(parents=True, exist_ok=True)
            sf.write(str(pack / (name + ".ogg")), bed, RATE, format="OGG", subtype="VORBIS")
        manifest["beds"].append({"name": name, "type": spec["name"], "kind": kind, "source": "GENERATED", "method": "shaped noise: band-pass %d-%d Hz, %s" % (spec["band"][0], spec["band"][1], "amplitude LFO %.2f Hz depth %.2f" % (spec["lfo_hz"], spec["depth"]) if kind == "rustle" else "sparse bursts %.2f per s, %.2f s each" % (spec["burst_hz"], spec["burst_s"])), "reason": "no rustle source audio exists on the host, so the bed is synthesized and marked generated", "seconds": BED_SECONDS, "samples": int(bed.shape[0])})
    Path(args.manifest).write_text(json.dumps(manifest, indent=2) + "\n")
    print("beds", len(manifest["beds"]))


if __name__ == "__main__":
    main()
