import fs from "node:fs";
import path from "node:path";

const KEEP = /^\s*#!/;
const COMMENT = "#";

export function stripComments(text) {
  const code = [];
  for (const line of text.split("\n")) {
    const t = line.trim();
    if (t.startsWith(COMMENT) && !KEEP.test(t)) continue;
    code.push(line);
  }
  const collapsed = [];
  for (const l of code) {
    if (l.trim() === "" && (collapsed.length === 0 || collapsed.at(-1).trim() === "")) continue;
    collapsed.push(l);
  }
  while (collapsed.length && collapsed.at(-1).trim() === "") collapsed.pop();
  return collapsed.join("\n") + "\n";
}

export function emitCode(dir, name, code, check) {
  const file = path.join(dir, name);
  if (check) return !fs.existsSync(file) || fs.readFileSync(file, "utf8") !== code ? [name] : [];
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(file, code);
  return [];
}

export function emitSplit(dir, name, text, check) {
  return emitCode(dir, name, stripComments(text), check);
}
