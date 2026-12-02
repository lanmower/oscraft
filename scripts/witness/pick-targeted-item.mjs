#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const pack = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "scenarios", "moba");
const kinds = new Map();
const items = [];
for (const name of fs.readdirSync(pack).filter((f) => f.endsWith(".osd")).sort()) {
  const text = fs.readFileSync(path.join(pack, name), "utf8");
  for (const line of text.split("\n")) {
    const ability = line.match(/^ability\("([^"]+)",\s*\d+,\s*\d+,\s*"([a-z]+)"/);
    if (ability && !kinds.has(ability[1])) kinds.set(ability[1], ability[2]);
    const item = line.match(/^item\("([^"]+)",\s*\d+/);
    const link = line.match(/ability="([^"]+)"/);
    if (item && link) items.push({ item: item[1], ability: link[1], file: name });
  }
}
const pick = items.find((it) => kinds.get(it.ability) === "point");
if (!pick) {
  console.error("no item in the moba data has a point-targeted active");
  process.exit(1);
}
console.log(JSON.stringify({ rule: "first item in file order whose active ability is point-targeted", ...pick, target: kinds.get(pick.ability) }, null, 2));
