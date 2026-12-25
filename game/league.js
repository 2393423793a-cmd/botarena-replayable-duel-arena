"use strict";
/* BotArena league: round-robin leaderboard (every pair in both listing
   orders, each duel two legs with seats swapped; win 3 points, draw 1) and
   version comparison (X vs Y against the same opponents, identical seeds,
   every changed order listed). Attaches to BotArenaEngine from engine.js. */
function runLeaderboard(baseSeed) {
  const table = {};
  BOTS.forEach((b) => { table[b.id] = { id: b.id, name: b.name + " " + b.version, w: 0, d: 0, l: 0, points: 0, scoreSum: 0, duels: 0 }; });
  for (let i = 0; i < BOTS.length; i++) for (let j = i + 1; j < BOTS.length; j++) {
    const A = BOTS[i], B = BOTS[j];
    // Each pairing is played in both listing orders (A first, then B first),
    // each duel itself being two legs with seats swapped.
    [[A, B], [B, A]].forEach(([x, y]) => {
      const log = runDuel(x, y, "LB-" + baseSeed + "-" + x.id + "-vs-" + y.id);
      [x, y].forEach((b) => { table[b.id].duels++; table[b.id].scoreSum += log.totals[b.id]; });
      if (log.winner === null) { [x, y].forEach((b) => { table[b.id].d++; table[b.id].points += 1; }); }
      else {
        const loser = log.winner === x.id ? y : x;
        table[log.winner].w++; table[log.winner].points += 3; table[loser.id].l++;
      }
    });
  }
  return Object.values(table)
    .map((r) => ({ ...r, avgScore: r.duels ? r.scoreSum / r.duels : 0 }))
    .sort((a, b) => b.points - a.points || b.avgScore - a.avgScore || a.id.localeCompare(b.id));
}

function compareVersions(botX, botY, opponents, baseSeed) {
  const rows = opponents.map((opp) => {
    const seed = "CMP-" + baseSeed + "-" + opp.id;
    const logX = runDuel(botX, opp, seed);
    const logY = runDuel(botY, opp, seed);
    const changed = [];
    for (let leg = 0; leg < 2; leg++) for (let i = 0; i < ORDERS_PER_LEG; i++) {
      const ex = logX.legs[leg].entries[i], ey = logY.legs[leg].entries[i];
      // Compare from the version bot's perspective (its seat flips between legs).
      const xSeat = leg === 0 ? 0 : 1;
      const xWon = ex.winnerSeat === xSeat, yWon = ey.winnerSeat === xSeat;
      const xProfit = xWon ? ex.profit : 0, yProfit = yWon ? ey.profit : 0;
      if (xWon !== yWon || xProfit !== yProfit) {
        changed.push({ leg: leg + 1, order: i + 1, size: ex.size, cap: ex.cap,
          bidX: ex.bids[xSeat], bidY: ey.bids[xSeat], wonX: xWon, wonY: yWon, profitX: xProfit, profitY: yProfit });
      }
    }
    return { opponent: opp.id, seed,
      scoreX: logX.totals[botX.id], oppScoreX: logX.totals[opp.id], winnerX: logX.winner,
      scoreY: logY.totals[botY.id], oppScoreY: logY.totals[opp.id], winnerY: logY.winner,
      hashX: logX.hash, hashY: logY.hash, changed };
  });
  return { botX: botX.id, botY: botY.id, baseSeed: String(baseSeed), rows };
}

BotArenaEngine.runLeaderboard = runLeaderboard;
BotArenaEngine.compareVersions = compareVersions;
if (typeof module !== "undefined" && module.exports) module.exports = BotArenaEngine;
