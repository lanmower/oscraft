import { spawn } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { sleep } from "../lib/sleep.mjs";

const [siteUrl, bevyDir, outDir] = process.argv.slice(2);
if (!siteUrl || !bevyDir || !outDir) {
  console.error("usage: live-online.mjs <site-url> <bevy checkout with npm ci done> <out-dir>");
  process.exit(2);
}
const { chromium } = createRequire(path.resolve(bevyDir, "package.json"))("playwright-core");
const { SOFTWARE_ARGS } = createRequire(import.meta.url)(path.resolve(bevyDir, "scripts/lib/game-renderer.cjs"));
const pack = process.env.GAME_PACK || "moba";
const renderer = process.env.GAME_RENDERER || "webgl2";
const wantedHashes = Number(process.env.HASH_FRAMES || 600);
const relayPort = 8137;
const room = "oscraft-" + Date.now();
const { leftOut } = await (await fetch(new URL("version.json", siteUrl), { cache: "no-store", signal: AbortSignal.timeout(30000) })).json();
if (!leftOut?.length) throw new Error("version.json names no files left out of the site");
const results = [];
const check = (name, ok) => { results.push({ name, ok: Boolean(ok) }); console.log((ok ? "PASS " : "FAIL ") + name); };
fs.mkdirSync(outDir, { recursive: true });

const SMALL = { width: 640, height: 360 };
const FULL = { width: 1280, height: 720 };
const BROKEN_MODEL = "melee-creep-skinned";
const MORPHLING_PICK = "PickHero(3)";
const MORPHLING_LIFE = 150 + 19 * 21;
const openPage = async (context, label, url) => {
  const opened = await context.newPage();
  const errors = [];
  const planetRequests = [];
  opened.on("request", (request) => { if (leftOut.some((rel) => new URL(request.url()).pathname.endsWith("/" + rel))) planetRequests.push(request.url()); });
  opened.on("pageerror", (error) => { if (!/Using exceptions for control flow/.test(String(error))) errors.push(String(error).slice(0, 300)); });
  opened.on("response", (answer) => { if (answer.status() >= 400) errors.push(answer.status() + " " + answer.url()); });
  await opened.goto(url, { waitUntil: "commit", timeout: 60000 });
  return { label, page: opened, errors, planetRequests };
};
const page = async (browser, label, url, prepare = async () => {}) => {
  const context = await browser.newContext({ viewport: SMALL, permissions: ["clipboard-read", "clipboard-write"] });
  await prepare(context);
  await context.addInitScript(() => {
    window.__watchHud = true;
    window.__signalling = [];
    for (const name of ["setRemoteDescription", "setLocalDescription"]) {
      const original = RTCPeerConnection.prototype[name];
      RTCPeerConnection.prototype[name] = function (...args) {
        const before = [this.signalingState, this.connectionState, args[0]?.type].join(" ");
        return original.apply(this, args).catch((error) => {
          window.__signalling.push(Math.round(performance.now() / 1000) + " s " + name + " (" + before + "): " + error.message);
          throw error;
        });
      };
    }
  });
  return openPage(context, label, url);
};
const waitFor = (peer, what, test, arg, ms = 240000) => peer.page.waitForFunction(test, arg, { timeout: ms, polling: 250 }).catch(() => { throw new Error(peer.label + ": " + what + " did not happen within " + ms / 1000 + " s"); });
const act = (peer, kind, arg = 0) => peer.page.evaluate(([k, a]) => window.__game.lobbyAction(k, a), [kind, arg]);
const read = (peer) => peer.page.evaluate(() => {
  const d = document.body.dataset;
  const hud = window.__hud || {};
  return { game: d.game, renderer: d.renderer, state: d.appState, tick: Number(d.tick || 0), seats: d.lobbySeats, seat: d.localSeat, checked: Number(d.hashChecked || 0), mismatches: Number(d.hashMismatches || 0), refused: Number(d.ordersRefused || 0), netError: d.netError || "", lobbyError: d.lobbyError || "", status: d.status || "", gold: hud.gold, hero: hud.hero && { name: hud.hero.name, unit: hud.hero.unit, level: hud.hero.level }, errors: (window.__game && window.__game.errors) || [], peers: window.__game?.peers, events: (window.__game?.events || []).slice(-8), signalling: window.__signalling, notices: hud.notices, acts: (hud.buttons || []).map((button) => button.act) };
});
const shoot = (peer, name) => peer.page.screenshot({ path: path.join(outDir, name + ".png"), timeout: 120000 }).catch((error) => console.log("no picture " + name + ": " + error.message.split("\n")[0]));
const press = async (peer, name) => {
  const wanted = await peer.page.waitForFunction((act) => window.__hud?.buttons?.find((button) => button.act === act && button.shown)?.shown, name, { timeout: 120000, polling: 250 }).then((found) => found.jsonValue());
  await peer.page.mouse.click(wanted[0] + wanted[2] / 2, wanted[1] + wanted[3] / 2, { delay: 400 });
};
const heroAt = (state) => (/(?:^|;)pos=(-?\d+),(-?\d+)/.exec(state.status) || []).slice(1).map((v) => Number(v) / 65536);
const units = (peer) => peer.page.evaluate(() => Object.fromEntries((document.body.dataset.allUnits || "").split(";").filter(Boolean).map((row) => { const [id, x, y] = row.split(":"); return [id, [Number(x) / 65536, Number(y) / 65536]]; })));

const relay = spawn(process.execPath, [path.resolve(bevyDir, "scripts/nostr-relay.cjs"), String(relayPort)], { stdio: "inherit" });
const launch = () => chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || undefined, args: ["--no-sandbox", "--force-webrtc-ip-handling-policy=default_public_and_private_interfaces", "--allow-loopback-in-peer-connection", "--disable-features=WebRtcHideLocalIpsWithMdns,LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests", ...SOFTWARE_ARGS] });
const [hostBrowser, joinerBrowser] = await Promise.all([launch(), launch()]);
const report = { siteUrl, pack, renderer };
let host;
let joiner;
try {
  await sleep(1500);
  const address = new URL(siteUrl);
  for (const [name, value] of Object.entries({ role: "host", relay: "ws://127.0.0.1:" + relayPort, room, game: pack, renderer })) address.searchParams.set(name, value);
  let modelAsked = 0;
  host = await page(hostBrowser, "host", address.href, (context) => context.route(new RegExp(BROKEN_MODEL), (route) => { modelAsked += 1; return modelAsked === 1 ? route.abort() : route.continue(); }));
  await waitFor(host, "the lobby", () => document.body?.dataset.appState === "Lobby");
  const invite = new URL(await host.page.evaluate(() => window.__game.invite));
  check("the site root sends an online address to the online page: " + invite.pathname, invite.pathname.endsWith("/game/net.html"));
  invite.searchParams.set("renderer", renderer);
  joiner = await page(joinerBrowser, "joiner", invite.href);
  await waitFor(joiner, "the lobby and a peer", () => document.body?.dataset.appState === "Lobby" && window.__game?.peers > 0);
  await waitFor(host, "a peer", () => window.__game?.peers > 0);
  report.lobbyActs = (await read(joiner)).acts;
  check("the joiner's lobby has a control to take a seat: " + report.lobbyActs.join(" "), report.lobbyActs.some((name) => /claim|seat/i.test(name)));
  await act(joiner, 0, 1);
  for (const peer of [host, joiner]) await waitFor(peer, "the joiner in seat 1", () => (document.body.dataset.lobbySeats || "")[1] === "H");
  if (pack === "moba") {
    await host.page.setViewportSize(FULL);
    await press(host, MORPHLING_PICK);
    await shoot(host, "lobby");
    await host.page.setViewportSize(SMALL);
  }
  await act(joiner, 2);
  await waitFor(host, "bots in the other seats", () => (document.body.dataset.lobbySeats || "0").indexOf("0") === -1);
  await act(host, 4);
  for (const peer of [host, joiner]) await waitFor(peer, "the match", () => document.body.dataset.appState === "Match");
  for (const peer of [host, joiner]) await waitFor(peer, "a living hero", () => /(?:^|;)hero=\d+/.test(document.body.dataset.status || ""));
  if (pack === "moba") {
    await waitFor(host, "the hero panel", () => window.__hud?.hero);
    const hero = await host.page.evaluate(() => ({ name: window.__hud.hero.name, life: window.__hud.hero.hpMax }));
    check("Morphling starts with " + MORPHLING_LIFE + " life: " + JSON.stringify(hero), hero.name === "Morphling" && hero.life === MORPHLING_LIFE);
  }
  for (const peer of [host, joiner]) {
    const other = peer === host ? joiner : host;
    const before = await read(peer);
    const [x, y] = heroAt(before);
    const [baseX, baseY] = [x < 120 ? x + 8 : x - 8, y < 120 ? y + 8 : y - 8];
    await peer.page.evaluate((target) => { document.body.dataset.walkTo = target; }, Math.round(baseX * 65536) + "," + Math.round(baseY * 65536));
    const unit = /hero=(\d+)/.exec(before.status)[1];
    const moved = await waitFor(other, "the " + peer.label + "'s hero moving on the other page", ([id, ox, oy]) => {
      const row = (document.body.dataset.allUnits || "").split(";").find((text) => text.startsWith(id + ":"));
      if (!row) return false;
      const [, ux, uy] = row.split(":");
      return Math.hypot(Number(ux) / 65536 - ox, Number(uy) / 65536 - oy) > 2;
    }, [unit, x, y], 180000).then(() => true, (error) => { console.log(error.message); return false; });
    check("the " + peer.label + "'s move order moves its hero on the other page", moved);
  }
  await waitFor(joiner, wantedHashes + " verified host hashes", (n) => Number(document.body.dataset.hashChecked || 0) >= n, wantedHashes, 900000);
  report.host = await read(host);
  report.joiner = await read(joiner);
  report.units = { host: Object.keys(await units(host)).length, joiner: Object.keys(await units(joiner)).length };
  check("both pages play " + pack, report.host.game === pack && report.joiner.game === pack);
  check("the joiner verified " + report.joiner.checked + " host hashes with no mismatch", report.joiner.checked >= wantedHashes && report.joiner.mismatches === 0);
  for (const peer of [host, joiner]) {
    const planet = await peer.page.evaluate(() => document.body.dataset.planetState || document.body.dataset.planetError || "");
    check("the " + peer.label + " has no planet and asked for none of its files" + (planet || peer.planetRequests.length ? ": " + planet.slice(0, 200) + " " + peer.planetRequests.join(" ") : ""), !planet && peer.planetRequests.length === 0);
  }
  check("no order was refused", report.host.refused === 0 && report.joiner.refused === 0);
  const keys = () => joiner.page.evaluate(() => ({ slot: Object.values(sessionStorage).join(","), keys: Object.fromEntries(Object.keys(localStorage).filter((name) => name.endsWith("zn_pk")).map((name) => [name.split(":").at(-2), localStorage.getItem(name).slice(0, 8)])) })).catch((error) => String(error));
  report.keysBefore = await keys();
  report.peerBefore = (await read(host)).peers;
  const reloadedAt = Date.now();
  await joiner.page.reload({ waitUntil: "commit", timeout: 180000 });
  const back = await waitFor(joiner, "the joiner back in the match after a reload", () => document.body?.dataset.appState === "Match" && Number(document.body.dataset.hashChecked || 0) > 20, null, 300000).then(() => true, (error) => { console.log(error.message); return false; });
  console.log("BACK " + back + " after " + Math.round((Date.now() - reloadedAt) / 1000) + " s");
  const seated = back && await waitFor(joiner, "the reloaded joiner's own seat", () => document.body.dataset.localSeat === "1", null, 240000).then(() => true, (error) => { console.log(error.message); return false; });
  report.keysAfter = await keys();
  console.log("KEYS " + JSON.stringify([report.keysBefore, report.keysAfter]));
  const again = await read(joiner).catch((error) => ({ error: String(error) }));
  report.rejoined = again;
  if (!back) {
    const fresh = await page(joinerBrowser, "fresh page", invite.href);
    const arrived = await waitFor(fresh, "a peer", () => window.__game?.peers > 0, null, 120000).then(() => true, () => false);
    await sleep(30000);
    report.fresh = await read(fresh).catch((error) => ({ error: String(error) }));
    console.log("FRESH_PAGE peer " + arrived + " " + JSON.stringify(report.fresh).slice(0, 900));
  }
  check("a reloaded joiner follows the match again with no hash mismatch", back && again.mismatches === 0);
  check("a reloaded joiner has its own seat 1 again (the page shows seat " + again.seat + ")", seated);
  const drawn = await waitFor(host, "every model drawn", () => window.__scene?.unitsStandingIn === 0 && window.__scene.missingModels.length === 0).then(() => true, (error) => { console.log(error.message); return false; });
  report.scene = await host.page.evaluate(() => window.__scene && { standingIn: window.__scene.unitsStandingIn, missing: window.__scene.missingModels });
  check("a model whose download broke is asked for again and drawn: asked " + modelAsked + " times, " + JSON.stringify(report.scene), modelAsked > 1 && drawn);
  if (back && renderer === "webgl2") {
    await joiner.page.setViewportSize(FULL);
    await joiner.page.keyboard.down("Tab");
    await sleep(8000);
    await shoot(joiner, "scoreboard");
    await joiner.page.keyboard.up("Tab");
    await joiner.page.close();
    await host.page.setViewportSize(FULL);
    const outcome = (peer) => peer.page.evaluate(() => ({ state: document.body.dataset.appState, winner: window.__hud?.winner, won: window.__hud?.outcome }));
    const over = () => document.body.dataset.appState === "Over" && window.__hud?.winner != null;
    await waitFor(host, "the end of a match one side has left", over, null, 1200000);
    await sleep(5000);
    await shoot(host, "end-host-overview");
    await press(host, "Post(Scoreboard)");
    await sleep(5000);
    await shoot(host, "end-host-scoreboard");
    report.hostOutcome = await outcome(host);
    check("the side that stayed has won: " + JSON.stringify(report.hostOutcome), report.hostOutcome.won === true);
    joiner = await openPage(joiner.page.context(), "joiner", invite.href);
    await joiner.page.setViewportSize(FULL);
    await waitFor(joiner, "the finished match for the player who comes back late", over, null, 1200000);
    await sleep(5000);
    await shoot(joiner, "end-joiner");
    report.joinerOutcome = await outcome(joiner);
    check("the player who came back late sees the defeat: " + JSON.stringify(report.joinerOutcome), report.joinerOutcome.won === false);
    check("the player who came back late has the tabs of the result window", await joiner.page.evaluate(() => window.__hud.buttons.some((button) => button.act === "Post(Scoreboard)")));
  }
} catch (error) {
  check(String(error.message).split("\n")[0], false);
} finally {
  for (const peer of [host, joiner].filter(Boolean)) {
    await peer.page.screenshot({ path: path.join(outDir, peer.label + ".jpg"), type: "jpeg", quality: 70, timeout: 60000 }).catch(() => {});
    report[peer.label + "End"] = await read(peer).catch((error) => ({ error: String(error) }));
    report[peer.label + "Errors"] = peer.errors;
    check("no page error or failed request on the " + peer.label + (peer.errors.length ? ": " + peer.errors.slice(0, 3).join(" | ") : ""), peer.errors.length === 0);
  }
  await Promise.all([hostBrowser, joinerBrowser].map((browser) => browser.close()));
  relay.kill();
}
report.results = results;
fs.writeFileSync(path.join(outDir, "live-online.json"), JSON.stringify(report, null, 2) + "\n");
const failed = results.filter(({ ok }) => !ok).length;
console.log("SIGNALLING " + JSON.stringify({ host: report.hostEnd?.signalling, joiner: report.joinerEnd?.signalling }));
console.log("REJOINED " + JSON.stringify({ ...report.rejoined, status: undefined }));
console.log("LIVE_ONLINE " + (failed ? "FAIL " + failed : "PASS") + " of " + results.length + " " + JSON.stringify({ host: report.hostEnd, joiner: report.joinerEnd }));
process.exit(failed ? 1 : 0);
