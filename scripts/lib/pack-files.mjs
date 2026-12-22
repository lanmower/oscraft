import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
export const PACKS = ["moba", "bota", "duel-routes", "production-routes", "stress-routes"];

export const readText = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
export const readJson = (rel) => JSON.parse(readText(rel));

export function trackedBlobs() {
  const listing = execFileSync("git", ["-C", root, "ls-files", "-s"], { encoding: "utf8", maxBuffer: 1 << 28 });
  return new Map(listing.split("\n").filter(Boolean).map((line) => {
    const [meta, file] = line.split("\t");
    return [file, meta.split(" ")[1]];
  }));
}

export function externalImages(rel) {
  const bytes = fs.readFileSync(path.join(root, rel));
  if (bytes.toString("latin1", 0, 4) !== "glTF") throw new Error(`${rel} is not a binary glTF`);
  const json = JSON.parse(bytes.toString("utf8", 20, 20 + bytes.readUInt32LE(12)));
  return (json.images ?? []).map((image) => image.uri).filter((uri) => uri && !uri.startsWith("data:"));
}

const matches = (text, pattern) => [...text.matchAll(pattern)].map((m) => m[1]);

function assetReaders(base, manifest, definitions, named) {
  const assets = `${base}/${manifest.assets.root}`;
  const add = (rel, reader) => named.set(path.posix.normalize(`${assets}/${rel}`), reader);
  const present = (rel) => fs.existsSync(path.join(root, assets, rel));
  for (const key of ["catalogue", "ktx2", "props", "propSizes", "anim"]) if (manifest.assets[key]) add(manifest.assets[key], "manifest.json");
  for (const rel of Object.values(manifest.assets.textures)) add(rel, "manifest.json");
  if (manifest.assets.animMaps) add(`${manifest.assets.animMaps}/humanoid.json`, "manifest.json");
  if (manifest.assets.ktx2) for (const rel of readJson(`${assets}/${manifest.assets.ktx2}`)) add(rel, manifest.assets.ktx2);
  for (const item of readJson(`${assets}/${manifest.assets.catalogue}`).items) if (item.role === "sound") add(item.path, "sound event of the same name");
  const props = readJson(`${assets}/${manifest.assets.props}`);
  for (const rel of Object.values(props)) add(rel, manifest.assets.props);
  const models = new Set(matches(definitions, /model="([^"]+)"/g));
  for (const model of models) add(`models/${model}.glb`, "unit definitions");
  if (manifest.assets.icons) {
    add("icons/ABILITY-ICONS.tsv", "manifest.json");
    for (const line of readText(`${assets}/icons/ABILITY-ICONS.tsv`).split("\n").slice(1).filter(Boolean)) add(`icons/${line.split("\t")[2]}`, "ABILITY-ICONS.tsv");
    for (const id of matches(definitions, /^(?:ability|channel)\("([^"]+)"/gm)) if (present(`icons/abilities/${id}.png`)) add(`icons/abilities/${id}.png`, "ability definitions");
    for (const id of matches(definitions, /^item\("([^"]+)"/gm)) add(`icons/items/${id}.png`, "item definitions");
    for (const model of models) if (present(`icons/heroes/${model}.png`)) add(`icons/heroes/${model}.png`, "unit definitions");
  }
  if (manifest.assets.voices) {
    add(`${manifest.assets.voices}/manifest.json`, "manifest.json");
    for (const lines of Object.values(readJson(`${assets}/${manifest.assets.voices}/manifest.json`))) for (const rel of Object.values(lines).filter((value) => value.endsWith(".ogg"))) add(`${manifest.assets.voices}/${rel}`, "voices/manifest.json");
  }
  const ui = manifest.ui ? readText(`${base}/${manifest.ui}`) : "";
  for (const rel of matches(ui, /"((?:icons|textures|models)\/[^"]+\.[a-z0-9]+)"/g)) add(rel, manifest.ui);
  for (const file of [...named.keys()]) {
    if (!file.endsWith(".glb") || !fs.existsSync(path.join(root, file))) continue;
    for (const uri of externalImages(file)) named.set(path.posix.join(path.posix.dirname(file), uri), "glTF image reference");
  }
}

export function packReaders(pack) {
  const base = `scenarios/${pack}`;
  const manifest = readJson(`${base}/manifest.json`);
  const named = new Map([[`${base}/manifest.json`, "scripts/check-packs.mjs"]]);
  for (const rel of [...manifest.data, manifest.image, manifest.rules, manifest.ui].filter(Boolean)) named.set(`${base}/${rel}`, "manifest.json");
  const definitions = manifest.data.map((rel) => readText(`${base}/${rel}`)).join("\n");
  if (manifest.assets) assetReaders(base, manifest, definitions, named);
  return { manifest, definitions, named };
}
