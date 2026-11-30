#!/usr/bin/env bash
set -euo pipefail
root=$(cd "$(dirname "$0")/../.." && pwd)
site=${1:?usage: capture-moba-bands.sh <site-dir> <out-dir>}
out=${2:?usage: capture-moba-bands.sh <site-dir> <out-dir>}
replay="$root/scenarios/moba/replays/moba-mod-hosted.replay"
export CHROMIUM_PATH=${CHROMIUM_PATH:-/usr/lib/chromium/chromium.real}
export CHROMIUM_EXTRA_FLAGS="--disable-vulkan --use-gl=swiftshader"
export CAPTURE_PACK=scenarios/moba CAPTURE_REPLAY="$replay"
export WORLD_WAIT_MS=150000 CAPTURE_OVERALL_MS=400000
low=$(seq -s, 64 64 640)
high=$(seq -s, 704 64 1280)
CAPTURE_BAND="226.5,8,40,130" CAPTURE_TICKS="$low" node "$root/scripts/reference/capture-duel-frames.mjs" "$site" "$out/bandA-1"
CAPTURE_BAND="226.5,8,40,130" CAPTURE_TICKS="$high" node "$root/scripts/reference/capture-duel-frames.mjs" "$site" "$out/bandA-2"
CAPTURE_BAND="77,8,180,250" CAPTURE_TICKS="$low" node "$root/scripts/reference/capture-duel-frames.mjs" "$site" "$out/bandB-1"
CAPTURE_BAND="77,8,180,250" CAPTURE_TICKS="$high" node "$root/scripts/reference/capture-duel-frames.mjs" "$site" "$out/bandB-2"
