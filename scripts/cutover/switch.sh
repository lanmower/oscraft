#!/usr/bin/env bash
set -euo pipefail
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
bundle=""
apply=""
for arg in "$@"; do
  case "$arg" in
    --apply) apply="--apply" ;;
    *) bundle="$arg" ;;
  esac
done
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
if [ -n "$bundle" ]; then node "$root/scripts/cutover/assemble-bevy-site.mjs" "$bundle" "$work/site"; fi
removals=(rust js/host js/client/render3d.js js/client/hud.js js/client/hud_canvas.js js/client/hud-canvas-check.mjs js/client/hud-canvas-keys-check.mjs js/client/hud-hot-check.mjs)
echo "plan: replace .github/workflows/pages.yml with scripts/cutover/pages-bevy.yml"
echo "plan: remove .github/workflows/release.yml (it builds the rust workspace)"
for r in "${removals[@]}"; do echo "plan: remove $r"; done
if [ "$apply" != "--apply" ]; then echo "dry run: nothing changed (pass --apply to switch)"; exit 0; fi
cp "$root/scripts/cutover/pages-bevy.yml" "$root/.github/workflows/pages.yml"
if [ -e "$root/.github/workflows/release.yml" ]; then git -C "$root" rm -q .github/workflows/release.yml; fi
for r in "${removals[@]}"; do if [ -e "$root/$r" ]; then git -C "$root" rm -r -q --ignore-unmatch "$r"; rm -rf "$root/$r"; fi; done
node "$root/scripts/cutover/gen-cutover-inventory.mjs"
echo "switched: review the diff, run the checks, then commit"
