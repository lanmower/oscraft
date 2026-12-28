import fs from "node:fs";
import path from "node:path";
import { REBUILT_MODELS, UPRIGHT_MODELS, modelFault, standUp } from "./lib/upright-models.mjs";

const root = path.join(import.meta.dirname, "..");
const fix = process.argv.includes("--fix");
const names = [...UPRIGHT_MODELS, ...REBUILT_MODELS];
const wrong = [];
for (const pack of ["moba", "bota"]) {
  for (const name of names) {
    const rel = "scenarios/" + pack + "/assets/models/" + name + ".glb";
    const file = path.join(root, rel);
    const glb = fs.readFileSync(file);
    const fault = modelFault(name, glb);
    if (!fault) continue;
    if (fix && UPRIGHT_MODELS.includes(name)) fs.writeFileSync(file, standUp(glb));
    else wrong.push(rel + " (" + fault + ")");
  }
}
if (wrong.length) {
  console.error("bad structure models (--fix turns the Z-up ones): " + wrong.join(", "));
  process.exit(1);
}
console.log("structure models stand: " + names.length + " in moba and bota");
