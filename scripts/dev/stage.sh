#!/usr/bin/env bash
set -euo pipefail
root=$(cd "$(dirname "$0")/../.." && pwd)
out=${1:-$root/.dev-site}
rust="$root/rust"

cd "$rust"
if [ "${WASM:-0}" = 1 ] || [ ! -f crates/web/site/pkg/web_bg.wasm ]; then
  wasm-pack build crates/web --target web --out-dir site/pkg
fi
cache="$(dirname "$out")/.mapexport-cache"
mkdir -p "$cache"
for p in moba moba-acronyms duel-routes bota; do
  img=$(node -p "require('$root/scenarios/$p/manifest.json').image")
  key=$(cd "$root" && { find "scenarios/$p" -type f ! -name '*.osdt' | sort | xargs sha256sum; find rust -name target -prune -o \( -name '*.rs' -o -name Cargo.toml -o -name Cargo.lock \) -print | sort | xargs sha256sum; } | sha256sum | cut -c1-40)
  if [ -f "$cache/$p.key" ] && [ "$(cat "$cache/$p.key")" = "$key" ] && [ -f "$cache/$p.osdt" ]; then
    cp "$cache/$p.osdt" "$root/scenarios/$p/$img"
  else
    cargo run -q -p mapexport -- "$root/scenarios/$p" "$root/scenarios/$p/$img"
    cp "$root/scenarios/$p/$img" "$cache/$p.osdt"
    printf '%s' "$key" > "$cache/$p.key"
  fi
done

bash "$root/scripts/layout-site.sh" "$out" local local
echo "serve: node scripts/dev/serve.mjs $out"
