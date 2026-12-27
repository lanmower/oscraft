import fs from "node:fs";
import path from "node:path";
import { UPRIGHT_MODELS, isUpright, standUp } from "./lib/upright-models.mjs";

const root = path.join(import.meta.dirname, "..");
const fix = process.argv.includes("--fix");
const wrong = [];
for (const pack of ["moba", "bota"]) {
  for (const name of UPRIGHT_MODELS) {
    const rel = "scenarios/" + pack + "/assets/models/" + name + ".glb";
    const file = path.join(root, rel);
    const glb = fs.readFileSync(file);
    if (isUpright(glb)) continue;
    if (fix) fs.writeFileSync(file, standUp(glb));
    else wrong.push(rel);
  }
}
if (wrong.length) {
  console.error("structure models not standing upright (run with --fix): " + wrong.join(", "));
  process.exit(1);
}
console.log("upright structure models: " + UPRIGHT_MODELS.length + " in moba and bota");
