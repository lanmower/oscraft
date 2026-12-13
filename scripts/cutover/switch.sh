#!/usr/bin/env bash
set -euo pipefail
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
bundle="${1:?usage: switch.sh <bevy-bundle-dir> [--apply]}"
apply="${2:-}"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
node "$root/scripts/cutover/assemble-bevy-site.mjs" "$bundle" "$work/site"
removals=(rust js/host js/client/render3d.js js/client/hud.js js/client/hud_canvas.js js/client/hud-canvas-check.mjs js/client/hud-canvas-keys-check.mjs js/client/hud-hot-check.mjs)
echo "plan: replace .github/workflows/pages.yml with scripts/cutover/pages-bevy.yml"
for r in "${removals[@]}"; do echo "plan: remove $r"; done
if [ "$apply" != "--apply" ]; then echo "dry run: nothing changed (pass --apply to switch)"; exit 0; fi
cp "$root/scripts/cutover/pages-bevy.yml" "$root/.github/workflows/pages.yml"
for r in "${removals[@]}"; do if [ -e "$root/$r" ]; then git -C "$root" rm -r -q --ignore-unmatch "$r"; rm -rf "$root/$r"; fi; done
node "$root/scripts/cutover/gen-cutover-inventory.mjs"
echo "switched: review the diff, run the checks, then commit"
