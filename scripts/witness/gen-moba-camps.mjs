#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const source = fs.readFileSync(path.join(root, "scenarios", "moba", "camps_688g.lua"), "utf8");
const nums = (text) => text.split(",").map((s) => Number(s.trim()));
const blocks = source.split(/\n\s*\{ id = /).slice(1);
const camps = blocks.map((block) => {
  const id = Number(block.match(/^(\d+)/)[1]);
  const check = nums(block.match(/check = \{([^}]*)\}/)[1]);
  const centre = nums(block.match(/centre = \{([^}]*)\}/)[1]);
  const facing = Number(block.match(/facing = (-?\d+)/)[1]);
  const optionsText = block.match(/options = \{(\{.*?\})\s*\}/s)[1];
  const options = [...optionsText.matchAll(/\{([^{}]*)\}/g)].map((m) => [...m[1].matchAll(/"([^"]+)"/g)].map((k) => k[1]));
  return { id, check, centre, facing, options };
});
const body = camps.map((c) => {
  const opts = c.options.map((g) => "&[" + g.map((n) => JSON.stringify(n)).join(", ") + "]").join(", ");
  return `    CampDef { id: ${c.id}, check: [${c.check.join(", ")}], centre: [${c.centre.join(", ")}], facing: ${c.facing}, options: &[${opts}] },`;
}).join("\n");
const out = `pub struct CampDef {
    pub id: i64,
    pub check: [i64; 4],
    pub centre: [i64; 2],
    pub facing: i64,
    pub options: &'static [&'static [&'static str]],
}

pub const CAMPS: &[CampDef] = &[
${body}
];
`;
const target = process.argv[2] ?? path.join(root, "..", "bevy", "src", "games", "moba", "camp_data.rs");
fs.writeFileSync(target, out);
console.log("wrote " + camps.length + " camps to " + target);
