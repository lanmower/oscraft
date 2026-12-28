export const UPRIGHT_MODELS = [
  "ancient-of-war-lowpoly",
  "ancient-of-wonders-lowpoly",
  "ancient-protector-lowpoly",
  "crypt-lowpoly",
  "fountain-of-health-lowpoly",
  "frozen-throne-lowpoly",
  "goblin-merchant-lowpoly",
  "moon-well-lowpoly",
  "orc-voodoo-lounge-lowpoly",
  "temple-of-the-damned-lowpoly",
  "tree-of-life-lowpoly",
  "ziggurat-lowpoly",
];

export const REBUILT_MODELS = ["ancient-of-lore-lowpoly", "spirit-tower-lowpoly"];

const FLAT_BELOW = 0.2;

export const Z_UP_TO_Y_UP = [0.7071067811865476, 0, 0, 0.7071067811865476];

const JSON_AT = 20;

const readJson = (glb) => {
  if (glb.toString("latin1", 0, 4) !== "glTF") throw new Error("not a glb");
  const length = glb.readUInt32LE(12);
  return { length, json: JSON.parse(glb.toString("utf8", JSON_AT, JSON_AT + length)) };
};

const meshNodes = (json) => json.nodes.filter((node) => node.mesh !== undefined);

export function isUpright(glb) {
  return meshNodes(readJson(glb).json).every((node) => Z_UP_TO_Y_UP.every((part, at) => Math.abs((node.rotation?.[at] ?? (at === 3 ? 1 : 0)) - part) < 1e-3));
}

export function isFlat(glb) {
  const { json } = readJson(glb);
  const extents = json.meshes.flatMap((mesh) => mesh.primitives).map((primitive) => json.accessors[primitive.attributes.POSITION]).map(({ min, max }) => max.map((value, axis) => value - min[axis]));
  return extents.some((extent) => Math.min(...extent) < FLAT_BELOW * Math.max(...extent));
}

export function modelFault(name, glb) {
  if (REBUILT_MODELS.includes(name)) return isFlat(glb) ? "flat mesh" : null;
  return isUpright(glb) ? null : "not standing upright";
}

export function standUp(glb) {
  const { length, json } = readJson(glb);
  for (const node of meshNodes(json)) node.rotation = Z_UP_TO_Y_UP;
  const text = Buffer.from(JSON.stringify(json));
  const chunk = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, " ")]);
  const rest = glb.subarray(JSON_AT + length);
  const header = Buffer.from(glb.subarray(0, JSON_AT));
  header.writeUInt32LE(JSON_AT + chunk.length + rest.length, 8);
  header.writeUInt32LE(chunk.length, 12);
  return Buffer.concat([header, chunk, rest]);
}
