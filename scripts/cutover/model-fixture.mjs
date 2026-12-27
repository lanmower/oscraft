import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { UPRIGHT_MODELS } from "../lib/upright-models.mjs";

const lyingGlb = () => {
  const text = Buffer.from(JSON.stringify({ asset: { version: "2.0" }, nodes: [{ mesh: 0 }] }));
  const json = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, " ")]);
  const header = Buffer.alloc(20);
  header.write("glTF", 0, "latin1");
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(20 + json.length, 8);
  header.writeUInt32LE(json.length, 12);
  header.write("JSON", 16, "latin1");
  return Buffer.concat([header, json]);
};

export function writeModelFixtures(dir) {
  const packed = execFileSync("zstd", ["-q", "-c"], { input: lyingGlb() });
  return UPRIGHT_MODELS.map((name) => {
    const rel = "game/assets/rts/models/" + name + ".glb.zst";
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), packed);
    return [rel, packed];
  });
}
