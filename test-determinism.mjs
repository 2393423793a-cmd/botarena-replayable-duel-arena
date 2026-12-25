// BotArena determinism + rules tests. Run: node test-determinism.mjs
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, readdirSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";

const root = dirname(fileURLToPath(import.meta.url));
let failures = 0;
const check = (name, cond) => {
  console.log((cond ? "PASS " : "FAIL ") + name);
  if (!cond) failures++;
};

const html = readFileSync(join(root, "game", "index.html"), "utf8");
const engineSrc = ["bots.js", "engine.js", "league.js"]
  .map((f) => readFileSync(join(root, "game", f), "utf8")).join("\n");
const sandbox = { module: { exports: {} } };
runInNewContext(engineSrc, sandbox);
const E = sandbox.module.exports;

// --- order generation ranges ---
const orders = E.generateOrders("arena-2026");
check("exactly 30 orders per leg", orders.length === 30);
check("order sizes within 1-5", orders.every((o) => o.size >= 1 && o.size <= 5));
check("price caps within 8-28", orders.every((o) => o.cap >= 8 && o.cap <= 28));
check("same seed -> same orders", JSON.stringify(E.generateOrders("arena-2026")) === JSON.stringify(orders));
check("different seed -> different orders", JSON.stringify(E.generateOrders("other-seed")) !== JSON.stringify(orders));

// --- bid validity rules ---
check("bid at cost is invalid", !E.judgeBid(9, { size: 3, cap: 20 }, 24).valid);
check("bid below cost is invalid", !E.judgeBid(8, { size: 3, cap: 20 }, 24).valid);
check("bid above cap is invalid", !E.judgeBid(21, { size: 3, cap: 20 }, 24).valid);
check("bid beyond capacity is invalid", !E.judgeBid(10, { size: 3, cap: 20 }, 2).valid);
check("non-integer bid is invalid", !E.judgeBid(10.5, { size: 3, cap: 20 }, 24).valid);
check("pass is not a valid bid", !E.judgeBid(null, { size: 3, cap: 20 }, 24).valid);
check("bid cost+1 within cap is valid", E.judgeBid(10, { size: 3, cap: 20 }, 24).valid);

// --- duel structure + determinism ---
const A = E.botById("sprint-v1"), B = E.botById("marge-v2");
const log1 = E.runDuel(A, B, "arena-2026");
const log2 = E.runDuel(A, B, "arena-2026");
check("same seed + bots -> identical duel log", JSON.stringify(log1) === JSON.stringify(log2));
check("duel hash stable", log1.hash === log2.hash && /^[0-9a-f]{10}$/.test(log1.hash));
check("two legs of 30 entries", log1.legs.length === 2 && log1.legs.every((l) => l.entries.length === 30));
check("seats swapped in leg 2",
  log1.legs[0].seatBots.join() === "sprint-v1,marge-v2" && log1.legs[1].seatBots.join() === "marge-v2,sprint-v1");
check("identical order sequence in both legs",
  log1.legs[0].entries.every((e, i) => e.size === log1.legs[1].entries[i].size && e.cap === log1.legs[1].entries[i].cap));
check("totals equal leg score sums",
  log1.totals["sprint-v1"] === log1.legs[0].scores[0] + log1.legs[1].scores[1] &&
  log1.totals["marge-v2"] === log1.legs[0].scores[1] + log1.legs[1].scores[0]);
check("capacity never negative, starts at 24",
  log1.legs.every((l) => l.entries.every((e) => e.capacities.every((c) => c >= 0 && c <= 24))));
check("winner profit = bid - cost, capacity spent = size", (() => {
  for (const leg of log1.legs) {
    let caps = [24, 24];
    for (const e of leg.entries) {
      if (e.winnerSeat !== null) {
        if (e.profit !== e.bids[e.winnerSeat] - e.cost) return false;
        caps[e.winnerSeat] -= e.size;
      }
      if (caps[0] !== e.capacities[0] || caps[1] !== e.capacities[1]) return false;
    }
  }
  return true;
})());
check("lowest valid bid wins / tie to seat 1", (() => {
  for (const leg of log1.legs) for (const e of leg.entries) {
    const [v0, v1] = e.valid;
    if (v0 && v1) {
      const expect = e.bids[0] <= e.bids[1] ? 0 : 1;
      if (e.winnerSeat !== expect) return false;
    } else if (v0 || v1) {
      if (e.winnerSeat !== (v0 ? 0 : 1)) return false;
    } else if (e.winnerSeat !== null) return false;
  }
  return true;
})());
check("at least 4 built-in bots", E.BOTS.length >= 4);
check("every bot pair duels deterministically", (() => {
  for (const x of E.BOTS) for (const y of E.BOTS) {
    if (x.id === y.id) continue;
    const d1 = E.runDuel(x, y, "pair-seed"), d2 = E.runDuel(x, y, "pair-seed");
    if (d1.hash !== d2.hash) return false;
  }
  return true;
})());

// --- leaderboard + version comparison ---
const lb1 = E.runLeaderboard("league-1"), lb2 = E.runLeaderboard("league-1");
check("leaderboard deterministic", JSON.stringify(lb1) === JSON.stringify(lb2));
check("leaderboard covers all bots, points = 3W + D",
  lb1.length === E.BOTS.length && lb1.every((r) => r.points === 3 * r.w + r.d && r.w + r.d + r.l === r.duels));
const cmp = E.compareVersions(E.botById("marge-v1"), E.botById("marge-v2"),
  [E.botById("sprint-v1"), E.botById("taktik-v1"), E.botById("zufall-v1")], "cmp-1");
check("version comparison: 3 opponents, changed orders listed",
  cmp.rows.length === 3 && cmp.rows.every((r) => Array.isArray(r.changed)) &&
  cmp.rows.some((r) => r.changed.length > 0));

// --- build byte-identity (main.ts twice, official buildDossier) ---
function hashTree(dir) {
  const h = createHash("sha256");
  const walk = (d, rel) => {
    for (const name of readdirSync(d).sort()) {
      const p = join(d, name), r = rel ? rel + "/" + name : name;
      if (statSync(p).isDirectory()) walk(p, r);
      else { h.update(r); h.update(readFileSync(p)); }
    }
  };
  walk(dir, "");
  return h.digest("hex");
}
const out1 = mkdtempSync(join(tmpdir(), "botarena-out1-"));
const out2 = mkdtempSync(join(tmpdir(), "botarena-out2-"));
execFileSync(process.execPath, [join(root, "main.ts")],
  { stdio: "pipe", env: { ...process.env, MAKEFUN_OUTPUT_DIR: out1 } });
execFileSync(process.execPath, [join(root, "main.ts")],
  { stdio: "pipe", env: { ...process.env, MAKEFUN_OUTPUT_DIR: out2 } });
check("main.ts double-run output byte-identical", hashTree(out1) === hashTree(out2));

const dossier = JSON.parse(readFileSync(join(out1, "dossier.json"), "utf8"));
check("dossier.json written by buildDossier", typeof dossier === "object" && dossier !== null);
check("output screenshots are the 4 entry shots",
  readdirSync(join(out1, "screenshots")).sort().join() ===
  "1-arena.png,2-replay.png,3-leaderboard.png,4-versions.png");
check("output game equals source game",
  readFileSync(join(out1, "game", "index.html"), "utf8") === html &&
  ["bots.js", "engine.js", "league.js", "app.js"].every((f) =>
    readFileSync(join(out1, "game", f), "utf8") ===
    readFileSync(join(root, "game", f), "utf8")));
check("game has no network references",
  !/https?:\/\//.test(html + engineSrc +
    readFileSync(join(root, "game", "app.js"), "utf8")));

console.log(failures === 0 ? "\nALL TESTS PASS" : "\n" + failures + " TEST(S) FAILED");
process.exit(failures === 0 ? 0 : 1);
