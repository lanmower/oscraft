#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const source = fs.readFileSync(path.join(root, "scenarios", "moba", "turn_rates.lua"), "utf8");
const rows = [...source.matchAll(/^\s+([a-z_0-9]+)\s*=\s*(\d+),\s*$/gm)].map((m) => [m[1], Number(m[2])]);
const body = rows.map(([name, rate]) => `    (${JSON.stringify(name)}, ${rate}),`).join("\n");
const out = `pub const TURN_RATES: &[(&str, i64)] = &[\n${body}\n];\n`;
const target = process.argv[2] ?? path.join(root, "..", "bevy", "src", "games", "moba", "turn_rates.rs");
fs.writeFileSync(target, out);
console.log("wrote " + rows.length + " turn rates to " + target);
