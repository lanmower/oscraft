import fs from "node:fs";

const MAX_YAW_DEG = 15;
const CLIP_NAMES = ["idle", "walk", "run", "attack", "cast", "death"];
const CHECKED = ["attack", "cast"];

const bytes = fs.readFileSync(process.argv[2]);
let at = 0;
const take = (length) => bytes.subarray(at, (at += length));
const count = () => take(4).readUInt32LE(0);
const reals = (number) => Array.from({ length: number }, () => take(4).readFloatLE(0));

if (take(4).toString() !== "HUM1") throw new Error("not a HUM1 clip library: " + process.argv[2]);
reals(2);
const bones = Array.from({ length: count() }, () => {
  const name = take(take(1)[0]).toString();
  reals(3);
  reals(4);
  return { name, parent: reals(4) };
});
const clips = Array.from({ length: count() }, () => {
  const frames = count();
  const turns = Array.from({ length: frames * bones.length }, () => {
    const packed = take(8);
    return [0, 2, 4, 6].map((offset) => packed.readInt16LE(offset) / 32767);
  });
  reals(frames * 3);
  return { frames, turns };
});

const times = ([x, y, z, w], [X, Y, Z, W]) => [w * X + x * W + y * Z - z * Y, w * Y - x * Z + y * W + z * X, w * Z + x * Y - y * X + z * W, w * W - x * X - y * Y - z * Z];
const inverse = ([x, y, z, w]) => [-x, -y, -z, w];
const hips = bones.findIndex((bone) => bone.name === "Hips");
const world = (turn) => times(bones[hips].parent, turn);
const idle = world(clips[0].turns[hips]);
const yawDeg = (turn) => {
  const delta = times(world(turn), inverse(idle));
  const [x, , z] = times(times(delta, [0, 0, 1, 0]), inverse(delta));
  return (Math.atan2(x, z) * 180) / Math.PI;
};

const spun = CHECKED.flatMap((name) => {
  const clip = clips[CLIP_NAMES.indexOf(name)];
  const worst = Math.max(...Array.from({ length: clip.frames }, (_, frame) => Math.abs(yawDeg(clip.turns[frame * bones.length + hips]))));
  console.log(name + " clip turns the hips up to " + Math.round(worst) + " degrees from idle");
  return worst > MAX_YAW_DEG ? [name] : [];
});
if (spun.length) {
  console.error("a unit turns away from its target in the " + spun.join(" and ") + " clip (limit " + MAX_YAW_DEG + " degrees)");
  process.exit(1);
}
