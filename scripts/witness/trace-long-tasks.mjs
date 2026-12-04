import fs from "node:fs";
const [tracePath, outPath] = process.argv.slice(2);
if (!tracePath || !outPath) {
  console.error("usage: trace-long-tasks.mjs <trace.json> <out.txt>");
  process.exit(2);
}
const events = JSON.parse(fs.readFileSync(tracePath, "utf8"));
const threadNames = new Map();
for (const e of events) if (e.ph === "M" && e.name === "thread_name") threadNames.set(e.pid + ":" + e.tid, e.args?.name ?? "");
const mainKeys = new Set([...threadNames].filter(([, n]) => n === "CrRendererMain").map(([k]) => k));
const LONG_US = 50000;
const spans = events.filter((e) => e.ph === "X" && typeof e.dur === "number" && mainKeys.has(e.pid + ":" + e.tid));
const longSpans = spans.filter((e) => e.dur >= LONG_US);
const byName = new Map();
for (const e of longSpans) {
  const key = e.name;
  const row = byName.get(key) ?? { count: 0, totalMs: 0, maxMs: 0 };
  row.count += 1;
  row.totalMs += e.dur / 1000;
  row.maxMs = Math.max(row.maxMs, e.dur / 1000);
  byName.set(key, row);
}
const lines = [];
lines.push("main-thread spans " + spans.length + ", at least 50 ms: " + longSpans.length);
lines.push("by name (count, total ms, max ms):");
for (const [name, r] of [...byName].sort((a, b) => b[1].totalMs - a[1].totalMs).slice(0, 20)) {
  lines.push("  " + name + " " + r.count + " " + r.totalMs.toFixed(1) + " " + r.maxMs.toFixed(1));
}
lines.push("longest individual spans:");
for (const e of [...longSpans].sort((a, b) => b.dur - a.dur).slice(0, 15)) {
  const data = e.args?.data ?? {};
  const detail = [data.functionName, data.url, data.lineNumber != null ? "line " + data.lineNumber : null].filter(Boolean).join(" ");
  lines.push("  " + (e.dur / 1000).toFixed(1) + " ms " + e.name + " ts " + e.ts + " " + detail.slice(0, 160));
}
fs.writeFileSync(outPath, lines.join("\n") + "\n");
console.log(lines.slice(0, 3).join("\n"));
