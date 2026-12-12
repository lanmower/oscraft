import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const bota = path.join(root, "scenarios", "bota");
const rows = (file) => fs.readFileSync(file, "utf8").split("\n").filter((l) => l.length > 0).map((l) => l.split("\t"));
const perlevel = rows(path.join(bota, "abilities_688g_perlevel.tsv"));
const header = perlevel[0];
const col = (name) => header.indexOf(name);
const reference = rows(path.join(bota, "abilities_688g_reference.tsv"));
const refHeader = reference[0];
const refByCode = new Map(reference.slice(1).map((r) => [r[refHeader.indexOf("code")], r]));
const FILLED = [["cool_s", "cooldown_s"], ["cost", "mana"]];
const out = [["unit_code", "unit_name", "hero_name", "abil_code", "abil_name", "column", "value", "source", "reason"].join("\t")];
for (const [target, refColumn] of FILLED) {
  const at = col(target);
  for (const r of perlevel.slice(1)) {
    if ((r[at] ?? "") !== "") continue;
    const ref = refByCode.get(r[col("abil_code")]);
    const refValue = ref ? ref[refHeader.indexOf(refColumn)] ?? "" : "";
    const why = ref
      ? "6.88g reference row exists for this code but its " + refColumn + " is blank, so the reference lacks " + target + "; 0 = free or no cooldown (passive or unlisted)"
      : "no 6.88g reference row for this code, so the reference lacks " + target + "; 0 = free or no cooldown (passive or unlisted)";
    out.push([r[col("unit_code")], r[col("unit_name")], r[col("hero_name")], r[col("abil_code")], r[col("abil_name")], target, "0", "GUESS", why].join("\t"));
  }
}
fs.writeFileSync(path.join(bota, "abilities_688g_fill.tsv"), out.join("\n") + "\n");
console.log("rows", out.length - 1);
