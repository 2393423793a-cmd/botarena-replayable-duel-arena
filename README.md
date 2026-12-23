# BotArena — Sealed-Bid Delivery Duels



A complete, playable browser game about sealed-bid delivery orders. Two autonomous
bots face the same 30 delivery orders; on every order both submit a hidden integer
bid (or pass), the lowest valid bid wins the order, and the identical order
sequence is then replayed with seats swapped. Higher total profit wins.

Everything is deterministic: the same seed and the same two bots always produce
the identical duel log, verifiable by the short duel-log hash shown in the UI.

## How to open

Open `game/index.html` (or the built copy `output/game/index.html`) directly in
desktop Chrome from the local file system. No server, no build step, no network
requests — the whole game is one static HTML file.

To rebuild the `output/` folder (game, screenshots, `dossier.json`):

```sh
node main.ts
```

Node 22+ standard library only. (Early Node 22.x may need
`node --experimental-strip-types main.ts`.) Running the build twice produces
byte-identical output. To verify that yourself:

```sh
node main.ts && find output -type f | sort | xargs sha256sum > /tmp/run1.txt
node main.ts && find output -type f | sort | xargs sha256sum > /tmp/run2.txt
diff /tmp/run1.txt /tmp/run2.txt   # no output = byte-identical
```

The build first checks that `game/index.html`, `README.md` and `LICENSE`
exist and that `assets/screenshots/` holds 3–4 PNG screenshots, and clears
`output/screenshots/` before copying, so no stale screenshot can survive a
rebuild.

Run the determinism test suite with:

```sh
node test-determinism.mjs
```

## Rules

- A duel is two legs. Each leg has exactly **30 delivery orders**.
- Each order needs **1–5 capacity units** and has a **price cap of 8–28 cents**.
  Cost is **3 cents per capacity unit**.
- Each bot starts a leg with **24 capacity units**.
- On every order, both bots see the order size, the price cap and their own
  remaining capacity, then submit a hidden integer bid or pass.
- **Bid unit (no ambiguity): a bid is the total price for the whole order, in
  integer cents — not a per-unit price.** The order's cost is
  `cost = 3¢ × size`, the cap is likewise a whole-order total, and the
  winner's profit is `profit = bid − 3 × size`. Example: a size-4 order costs
  12¢; a winning bid of 17¢ earns 17 − 12 = 5¢ profit.
- A bid is **valid** iff it is an integer **above cost** (`bid > 3 × size`),
  **at or below the cap**, and the bot's remaining capacity covers the order
  size.
- The **lowest valid bid wins**; ties are decided by fixed seat priority
  (seat 1 wins ties). The winner spends `size` capacity and earns
  `bid − 3 × size`.
- The same order sequence is played again with **seats swapped**; the higher
  total profit over both legs wins, equal totals are a draw.

## Views

1. **Arena / live duel** — pick bot A, bot B and a seed; play, pause, step
   forward/back through all 60 orders with bids, winner, remaining capacity and
   live scores visible.
2. **Replay** — reopen any finished duel by seed and step through it order by
   order, with the reason each order was won or lost; seed and duel-log hash are
   always visible.
3. **Leaderboard** — round robin of all built-in bots (every pair in both seat
   orders), with wins/draws/losses, league points (win 3, draw 1) and average
   score per duel.
4. **Version comparison** — bot version X vs version Y against the same three
   opponents with identical seeds; shows score differences and lists every
   changed order (★ = that version won the order; a changed order is one where
   the winner, or the profit on the win, differed between X and Y).
5. **Developer** — bot interface documentation, register a custom bot in the
   page, and export/import the complete duel log as JSON.

Deep links for screenshots/sharing work via the URL hash, e.g.
`index.html#tab=replay&seed=arena-2026&a=taktik-v1&b=zufall-v1&step=41`.

## Built-in bots

| Bot | Strategy |
| --- | --- |
| Sprint v1 | Volume hunter: always bids cost + 1¢ |
| Marge v1 | Margin maximiser: bids 75% of the way from cost to cap |
| Marge v2 | Dynamic capacity valuation: reserve value ~2¢/unit when capacity is scarce vs remaining orders (passes orders whose margin/unit is below reserve, bids 95% toward cap), fading to a 70% bid when capacity is surplus late in the leg |
| Taktik v1 | Adaptive: price/pass behaviour follows remaining capacity per order |
| Zufall-fix v1 | Seeded pseudo-random bid in (cost, cap], deterministic per seed |
| Anker v1 | Big-order specialist: only bids on size 3–5, at cost + 2¢ |

## Bot interface

A bot is a plain JavaScript object with a `bid(state)` function. It receives
only the visible state and returns an integer bid in cents — the **total price
for the whole order** (profit if it wins: `bid − 3 × size`) — or `null` to pass:

```js
window.BotArena.registerBot({
  id: "my-bot-v1",
  name: "MyBot",
  version: "v1",
  bid(state) {
    // state: { orderIndex, ordersTotal, ordersRemaining,
    //          size, cap, cost, capacity, score, seat, leg, rng }
    if (state.capacity < state.size) return null;
    if (state.cap <= state.cost) return null;
    return state.cost + 2; // integer cents, or null = pass
  }
});
```

`state.rng` is a seeded PRNG stream private to your bot in this leg — use it
instead of `Math.random` so duels stay deterministic. Registered bots appear in
every bot selector; you can also add one permanently by appending it to the
`BOTS` array in the engine script inside `game/index.html`.

## Duel-log JSON

The Developer page exports the complete duel log (seed, order sequence, every
bid, validity, winner and reason per order, capacities, scores, totals and the
short hash) and can import a log back into the Replay view. The engine is also
exposed as `window.BotArena.engine` (`runDuel`, `runLeaderboard`,
`compareVersions`, `generateOrders`, `judgeBid`).

## Layout

```
game/index.html          the game (engine + UI, single file, offline)
main.ts                  deterministic build: writes output/
assets/screenshots/      screenshot sources copied by the build
output/game/index.html   built game
output/screenshots/      01 live duel · 02 replay · 03 leaderboard · 04 version comparison
output/dossier.json      rules, bots, sample duel, leaderboard, comparison summary
test-determinism.mjs     determinism + rules test suite
LICENSE                  MIT
```

## License

MIT — see `LICENSE`.
[![make.fun bounty](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b) [![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/2393423793a-cmd/botarena-replayable-duel-arena/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b) [![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/2393423793a-cmd/botarena-replayable-duel-arena/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
