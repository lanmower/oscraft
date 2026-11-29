import fs from "node:fs";
import zlib from "node:zlib";
import { decodePng as decode } from "./png.mjs";

const [dir, out, factorArg] = process.argv.slice(2);
if (!dir || !out) {
  console.error("usage: contact-sheet.mjs <frames-dir> <out.png> [factor]");
  process.exit(2);
}
const factor = Number(factorArg ?? 4);
const COLUMNS = 7;
const GAP = 4;
const names = fs.readdirSync(dir).filter((f) => /^tick-\d{4}\.png$/.test(f)).sort();
if (names.length === 0) {
  console.error(`contact-sheet: no tick-NNNN.png in ${dir}`);
  process.exit(1);
}
const frames = names.map((n) => decode(`${dir}/${n}`));
const { w, h, ch } = frames[0];
const tw = Math.floor(w / factor);
const th = Math.floor(h / factor);
const cols = Math.min(COLUMNS, frames.length);
const rowsN = Math.ceil(frames.length / cols);
const sw = cols * tw + (cols - 1) * GAP;
const sh = rowsN * th + (rowsN - 1) * GAP;
const pixels = Buffer.alloc(sw * sh * 3, 40);

frames.forEach((frame, index) => {
  const ox = (index % cols) * (tw + GAP);
  const oy = Math.floor(index / cols) * (th + GAP);
  for (let ty = 0; ty < th; ty++) {
    for (let tx = 0; tx < tw; tx++) {
      const sum = [0, 0, 0];
      for (let dy = 0; dy < factor; dy++) {
        const row = frame.rows[ty * factor + dy];
        for (let dx = 0; dx < factor; dx++) {
          const base = (tx * factor + dx) * ch;
          for (let k = 0; k < 3; k++) sum[k] += row[base + k];
        }
      }
      const n = factor * factor;
      const o = ((oy + ty) * sw + (ox + tx)) * 3;
      for (let k = 0; k < 3; k++) pixels[o + k] = Math.round(sum[k] / n);
    }
  }
});

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(zlib.crc32(body) >>> 0);
  return Buffer.concat([len, body, crc]);
}

const header = Buffer.alloc(13);
header.writeUInt32BE(sw, 0);
header.writeUInt32BE(sh, 4);
header[8] = 8;
header[9] = 2;
header[10] = 0;
header[11] = 0;
header[12] = 0;
const scan = Buffer.alloc((sw * 3 + 1) * sh);
for (let y = 0; y < sh; y++) {
  scan[y * (sw * 3 + 1)] = 0;
  pixels.copy(scan, y * (sw * 3 + 1) + 1, y * sw * 3, (y + 1) * sw * 3);
}
const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk("IHDR", header),
  chunk("IDAT", zlib.deflateSync(scan)),
  chunk("IEND", Buffer.alloc(0)),
]);
fs.writeFileSync(out, png);
console.log(`contact-sheet: ${frames.length} frames, ${sw}x${sh}, ${out}`);
