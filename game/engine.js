"use strict";
/* ================= BotArena engine (pure, deterministic, no DOM) =================
 Sealed-bid delivery orders:
 - A duel = the same sequence of 30 orders played twice (two legs), seats swapped.
 - Each order: size 1-5 capacity units, price cap 8-28 cents, cost 3 cents/unit.
 - Each bot starts a leg with 24 capacity. Both bots see the order size, the cap
   and their own remaining capacity, then submit a hidden integer bid or pass.
 - A bid is valid iff bid > cost, bid <= cap and capacity >= size.
 - Lowest valid bid wins the order; ties are decided by fixed seat priority
   (seat 1 wins ties). The winner spends `size` capacity and earns bid - cost.
 - Higher total profit over both legs wins the duel; equal totals are a draw.
 Same seed + same two bots => byte-identical duel log, always. */
const ORDERS_PER_LEG = 30;
const START_CAPACITY = 24;
const COST_PER_UNIT = 3;

function hashSeed(str) {
  let h = 0x811c9dc5;
  const s = String(str);
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function shortHash(text) {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return ((h2 >>> 0).toString(16).padStart(8, "0") + (h1 >>> 0).toString(16).padStart(8, "0")).slice(0, 10);
}

function generateOrders(seed) {
  const rng = mulberry32(hashSeed("orders:" + seed));
  const orders = [];
  for (let i = 0; i < ORDERS_PER_LEG; i++) {
    orders.push({ size: 1 + Math.floor(rng() * 5), cap: 8 + Math.floor(rng() * 21) });
  }
  return orders;
}

function judgeBid(bid, order, capacity) {
  const cost = order.size * COST_PER_UNIT;
  if (bid === null || bid === undefined) return { valid: false, reason: "pass" };
  if (!Number.isInteger(bid)) return { valid: false, reason: "bid is not an integer" };
  if (capacity < order.size) return { valid: false, reason: "insufficient capacity" };
  if (bid <= cost) return { valid: false, reason: "bid not above cost (" + cost + "¢)" };
  if (bid > order.cap) return { valid: false, reason: "bid above price cap (" + order.cap + "¢)" };
  return { valid: true, reason: "valid" };
}

function runLeg(seatBots, orders, seed, legIndex) {
  const capacities = [START_CAPACITY, START_CAPACITY];
  const scores = [0, 0];
  const rngs = seatBots.map((b, seat) => mulberry32(hashSeed("bot:" + seed + ":" + b.id + ":leg" + legIndex + ":seat" + seat)));
  const entries = [];
  orders.forEach((order, i) => {
    const cost = order.size * COST_PER_UNIT;
    const bids = seatBots.map((bot, seat) => {
      const state = {
        orderIndex: i, ordersTotal: ORDERS_PER_LEG, ordersRemaining: ORDERS_PER_LEG - i,
        size: order.size, cap: order.cap, cost,
        capacity: capacities[seat], score: scores[seat], seat, leg: legIndex, rng: rngs[seat],
      };
      let bid = null;
      try { bid = bot.bid(state); } catch (e) { bid = null; }
      return (bid === undefined) ? null : bid;
    });
    const judged = bids.map((bid, seat) => judgeBid(bid, order, capacities[seat]));
    let winnerSeat = null, reason;
    const v0 = judged[0].valid, v1 = judged[1].valid;
    if (v0 && v1) {
      if (bids[0] < bids[1]) { winnerSeat = 0; reason = "lowest valid bid wins"; }
      else if (bids[1] < bids[0]) { winnerSeat = 1; reason = "lowest valid bid wins"; }
      else { winnerSeat = 0; reason = "tie at " + bids[0] + "¢ — fixed seat priority (seat 1) decides"; }
    } else if (v0 || v1) {
      winnerSeat = v0 ? 0 : 1;
      const loser = judged[1 - winnerSeat];
      reason = loser.reason === "pass" ? "only valid bid (opponent passed)"
                                       : "only valid bid (opponent: " + loser.reason + ")";
    } else {
      reason = (judged[0].reason === "pass" && judged[1].reason === "pass")
        ? "no valid bids — both passed" : "no valid bids";
    }
    let profit = 0;
    if (winnerSeat !== null) {
      profit = bids[winnerSeat] - cost;
      capacities[winnerSeat] -= order.size;
      scores[winnerSeat] += profit;
    }
    entries.push({
      i, size: order.size, cap: order.cap, cost,
      bids, valid: [v0, v1], invalidReasons: [judged[0].reason, judged[1].reason],
      winnerSeat, winnerBot: winnerSeat === null ? null : seatBots[winnerSeat].id,
      profit, capacities: capacities.slice(), scores: scores.slice(), reason,
    });
  });
  return { leg: legIndex, seatBots: seatBots.map((b) => b.id), entries, scores, capacities };
}

function runDuel(botA, botB, seed) {
  const orders = generateOrders(seed);
  const legs = [runLeg([botA, botB], orders, seed, 0), runLeg([botB, botA], orders, seed, 1)];
  const totals = {
    [botA.id]: legs[0].scores[0] + legs[1].scores[1],
    [botB.id]: legs[0].scores[1] + legs[1].scores[0],
  };
  const winner = totals[botA.id] > totals[botB.id] ? botA.id
               : totals[botB.id] > totals[botA.id] ? botB.id : null;
  const log = {
    game: "BotArena sealed-bid delivery duel", formatVersion: 1,
    seed: String(seed), bots: [botA.id, botB.id],
    rules: { ordersPerLeg: ORDERS_PER_LEG, startCapacity: START_CAPACITY, costPerUnit: COST_PER_UNIT },
    orders, legs, totals, winner,
  };
  log.hash = shortHash(JSON.stringify(log));
  return log;
}

const BotArenaEngine = { ORDERS_PER_LEG, START_CAPACITY, COST_PER_UNIT, BOTS, botById,
  generateOrders, judgeBid, runLeg, runDuel, shortHash, hashSeed };
