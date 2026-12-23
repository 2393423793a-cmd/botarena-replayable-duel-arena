// BotArena build script — Node 22+, standard library only.
// Run:  node main.ts          (Node 22.6+ may need: node --experimental-strip-types main.ts)
// Writes output/game/index.html, output/screenshots/*.png and output/dossier.json.
// The build is deterministic: running it twice produces byte-identical output
// (no timestamps, no randomness outside the seeded engine).
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";

const root: string = dirname(fileURLToPath(import.meta.url));

// Integrity checks: fail loudly before writing anything if a required
// deliverable is missing, or the screenshot count is outside the brief's 3-4.
const requiredFiles: string[] = ["game/index.html", "README.md", "LICENSE"];
const missing: string[] = requiredFiles.filter((f: string) => !existsSync(join(root, f)));
if (missing.length > 0) throw new Error("missing required file(s): " + missing.join(", "));
const shots: string[] = existsSync(join(root, "assets", "screenshots"))
  ? readdirSync(join(root, "assets", "screenshots")).filter((f: string) => f.endsWith(".png")).sort()
  : [];
if (shots.length < 3 || shots.length > 4) {
  throw new Error("expected 3-4 screenshots in assets/screenshots, found " + shots.length);
}

const gameHtml: string = readFileSync(join(root, "game", "index.html"), "utf8");

// Load the exact engine embedded in the game page so the dossier can never
// drift from the shipped game logic.
const engineMatch: RegExpMatchArray | null = gameHtml.match(/<script id="engine">([\s\S]*?)<\/script>/);
if (!engineMatch) throw new Error("engine script not found in game/index.html");
const sandbox: Record<string, unknown> = { module: { exports: {} } };
runInNewContext(engineMatch[1], sandbox);
const engine: any = (sandbox.module as any).exports;

mkdirSync(join(root, "output", "game"), { recursive: true });
// Clear only output/screenshots so stale screenshots from a previous build
// can never linger in the deliverable.
rmSync(join(root, "output", "screenshots"), { recursive: true, force: true });
mkdirSync(join(root, "output", "screenshots"), { recursive: true });
writeFileSync(join(root, "output", "game", "index.html"), gameHtml);

for (const shot of shots) {
  copyFileSync(join(root, "assets", "screenshots", shot), join(root, "output", "screenshots", shot));
}

const sampleSeed = "arena-2026";
const sample = engine.runDuel(engine.botById("sprint-v1"), engine.botById("marge-v2"), sampleSeed);
const leaderboard = engine.runLeaderboard("league-1");
const comparison = engine.compareVersions(
  engine.botById("marge-v1"),
  engine.botById("marge-v2"),
  [engine.botById("sprint-v1"), engine.botById("taktik-v1"), engine.botById("zufall-v1")],
  "cmp-1",
);

const dossier = {
  title: "BotArena — Sealed-Bid Delivery Duels",
  description:
    "Complete playable browser game: two bots bid hidden integer prices on 30 delivery orders per leg, " +
    "lowest valid bid wins, same order sequence replayed with seats swapped. Offline single-file HTML, deterministic per seed.",
  rules: {
    ordersPerLeg: engine.ORDERS_PER_LEG,
    legsPerDuel: 2,
    seatsSwappedInSecondLeg: true,
    orderSizeUnits: "1-5",
    priceCapCents: "8-28",
    costPerUnitCents: engine.COST_PER_UNIT,
    startCapacityPerLeg: engine.START_CAPACITY,
    validBid: "integer > cost, <= price cap, capacity >= order size; otherwise pass",
    winner: "lowest valid bid; ties decided by fixed seat priority (seat 1)",
    profit: "winning bid - cost; winner spends order-size capacity",
    duelWinner: "higher total profit over both legs; equal totals draw",
  },
  bots: engine.BOTS.map((b: any) => ({ id: b.id, name: b.name, version: b.version, strategy: b.desc })),
  views: ["Arena / live duel", "Replay", "Leaderboard", "Version comparison", "Developer"],
  sampleDuel: {
    seed: sample.seed,
    bots: sample.bots,
    totals: sample.totals,
    winner: sample.winner,
    duelLogHash: sample.hash,
  },
  leaderboardSeed: "league-1",
  leaderboard: leaderboard.map((r: any) => ({
    bot: r.id, wins: r.w, draws: r.d, losses: r.l,
    leaguePoints: r.points, avgScorePerDuel: Math.round(r.avgScore * 10) / 10, duels: r.duels,
  })),
  versionComparison: {
    botX: comparison.botX,
    botY: comparison.botY,
    baseSeed: comparison.baseSeed,
    rows: comparison.rows.map((r: any) => ({
      opponent: r.opponent, seed: r.seed, scoreX: r.scoreX, scoreY: r.scoreY,
      changedOrders: r.changed.length, hashX: r.hashX, hashY: r.hashY,
    })),
  },
  files: [
    "main.ts",
    "README.md",
    "LICENSE",
    "test-determinism.mjs",
    "game/index.html",
    "output/game/index.html",
    ...shots.map((s: string) => "output/screenshots/" + s),
    "output/dossier.json",
  ],
  determinism: "Same seed + same two bots always produce the identical duel log and short hash; build output is byte-identical across runs.",
};

writeFileSync(join(root, "output", "dossier.json"), JSON.stringify(dossier, null, 2) + "\n");
console.log("BotArena build complete:");
console.log("  output/game/index.html (" + gameHtml.length + " bytes)");
console.log("  output/screenshots/ (" + shots.length + " screenshots)");
console.log("  output/dossier.json (sample duel hash #" + sample.hash + ")");
