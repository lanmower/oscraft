import fs from "node:fs";

const check = process.argv.includes("--check");
const scenarios = new URL("../..", import.meta.url).pathname;
const ENGINE_FACING = 270;
const PACKS = ["moba", "bota"];

const [head, ...lines] = fs.readFileSync(new URL("../building_facing_688g.tsv", import.meta.url), "utf8").trimEnd().split("\n");
const keys = head.split("\t");
const rows = lines.map((line) => Object.fromEntries(line.split("\t").map((value, at) => [keys[at], value])));
const keyOf = (kind, player, x, y) => [kind, player, x, y].join(" ");
const facings = new Map(rows.map((row) => [keyOf(row.kind, row.player, row.x, row.y), Number(row.facing)]));

const problems = [];
for (const pack of PACKS) {
  const directory = scenarios + pack + "/";
  const structures = new Set();
  for (const name of fs.readdirSync(directory).filter((file) => file.startsWith("units") && file.endsWith(".osd"))) {
    for (const [, unit, filters] of fs.readFileSync(directory + name, "utf8").matchAll(/^unit\("([^"]+)".*?filters=\[([^\]]*)\]/gm)) {
      if (/"(structure|building)"/.test(filters)) structures.add(unit);
    }
  }
  const path = directory + "map.osd";
  const before = fs.readFileSync(path, "utf8");
  const after = before.replace(/^spawn\("([^"]+)", (-?\d+), (\d+), (\d+)(?:, facing=(\d+))?\)$/gm, (line, kind, player, x, y, facing) => {
    if (!structures.has(kind)) return line;
    const wanted = facings.get(keyOf(kind, player, x, y));
    if (wanted === undefined) {
      problems.push(`${pack}: ${kind} of player ${player} at ${x}, ${y} has no facing row`);
      return line;
    }
    if (check && Number(facing ?? ENGINE_FACING) !== wanted) problems.push(`${pack}: ${kind} of player ${player} at ${x}, ${y} faces ${facing ?? ENGINE_FACING}, the original ${wanted}`);
    return `spawn("${kind}", ${player}, ${x}, ${y}${wanted === ENGINE_FACING ? "" : `, facing=${wanted}`})`;
  });
  if (!check && after !== before) fs.writeFileSync(path, after);
}
if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(`building facings ${check ? "match" : "applied from"} building_facing_688g.tsv: ${rows.length} buildings in ${PACKS.join(" and ")}`);
