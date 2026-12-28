import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { REBUILT_MODELS, UPRIGHT_MODELS, standUp } from "../lib/upright-models.mjs";

const lyingGlb = () => {
  const text = Buffer.from(JSON.stringify({ asset: { version: "2.0" }, nodes: [{ mesh: 0 }], meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }], accessors: [{ min: [0, 0, 0], max: [1, 1, 1] }] }));
  const json = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, " ")]);
  const header = Buffer.alloc(20);
  header.write("glTF", 0, "latin1");
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(20 + json.length, 8);
  header.writeUInt32LE(json.length, 12);
  header.write("JSON", 16, "latin1");
  return Buffer.concat([header, json]);
};

const packed = (glb) => execFileSync("zstd", ["-q", "-c"], { input: glb });

export const lyingModel = () => packed(lyingGlb());

export function writeModelFixtures(dir) {
  const standing = packed(standUp(lyingGlb()));
  return [...UPRIGHT_MODELS, ...REBUILT_MODELS].map((name) => {
    const rel = "game/assets/rts/models/" + name + ".glb.zst";
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), standing);
    return [rel, standing];
  });
}
