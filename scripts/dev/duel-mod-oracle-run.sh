#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../../rust"
cargo test -p mod-host --test duel_mod_oracle --release -- --ignored write_the_mod_hosted_duel_oracle
cargo test -p mod-host --test duel_mod_oracle --release
