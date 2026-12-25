"use strict";
/* BotArena built-in bots. Bot interface: bid(state) -> integer cents (total
   price for the whole order), or null to pass. state carries only visible
   information: order size, price cap, cost, own remaining capacity and score,
   seat, leg, and a seeded rng stream private to this bot in this leg. */
const BOTS = [
  { id: "sprint-v1", name: "Sprint", version: "v1",
    desc: "Volume hunter: always bids cost + 1¢ to grab every order it can carry.",
    bid(s) { return (s.capacity < s.size || s.cap <= s.cost) ? null : s.cost + 1; } },
  { id: "marge-v1", name: "Marge", version: "v1",
    desc: "Margin maximiser: bids 75% of the way from cost to cap, profit over volume.",
    bid(s) {
      if (s.capacity < s.size || s.cap <= s.cost) return null;
      return Math.min(s.cap, s.cost + Math.max(1, Math.ceil((s.cap - s.cost) * 0.75)));
    } },
  { id: "marge-v2", name: "Marge", version: "v2",
    desc: "Dynamic capacity valuation: prices remaining capacity against remaining orders — when capacity is scarce it only takes orders whose margin per unit beats its ~2¢/unit reserve value and bids 95% of the way to cap; as capacity becomes surplus late in the leg the reserve falls to zero and it bids 70% to convert leftover capacity into profit.",
    bid(s) {
      if (s.capacity < s.size || s.cap <= s.cost) return null;
      const margin = s.cap - s.cost;
      // Scarcity of capacity relative to the orders still to come:
      // units-per-remaining-order <= 0.5 => fully scarce (1),
      // >= 1.5 => surplus (0). Starts at 24/30 = 0.8.
      const perOrder = s.capacity / Math.max(1, s.ordersRemaining);
      const scarcity = Math.max(0, Math.min(1, (1.5 - perOrder) / 1.0));
      // Reserve value of one capacity unit, in cents of profit: ~2¢ when
      // scarce, fading to 0 when capacity would otherwise go unused.
      // Pass on orders whose margin per unit does not beat the reserve.
      const reservePerUnit = 2 * scarcity;
      if (margin / s.size < reservePerUnit && s.ordersRemaining > 3) return null;
      // Bid fraction of the margin rises with scarcity (protect margin
      // when capacity is precious, concede price to win when it is not).
      const f = 0.7 + 0.25 * scarcity;
      return Math.min(s.cap, s.cost + Math.max(1, Math.ceil(margin * f)));
    } },
  { id: "taktik-v1", name: "Taktik", version: "v1",
    desc: "Adaptive: bids low while capacity is plentiful, raises price or passes to save capacity when it runs scarce.",
    bid(s) {
      if (s.capacity < s.size || s.cap <= s.cost) return null;
      const perOrder = s.capacity / Math.max(1, s.ordersRemaining);
      if (perOrder > 1.2) return s.cost + 1;
      if (perOrder > 0.7) return s.cost + Math.max(1, Math.round((s.cap - s.cost) * 0.3));
      if (s.cap - s.cost >= 8) return s.cost + Math.round((s.cap - s.cost) * 0.55);
      return s.ordersRemaining <= 3 ? s.cost + 1 : null;
    } },
  { id: "zufall-v1", name: "Zufall-fix", version: "v1",
    desc: "Seeded pseudo-random: uniform bid in (cost, cap] from its private seeded stream. Deterministic per seed.",
    bid(s) {
      const r = s.rng();
      if (s.capacity < s.size || s.cap <= s.cost) return null;
      return s.cost + 1 + Math.floor(r * (s.cap - s.cost));
    } },
  { id: "anker-v1", name: "Anker", version: "v1",
    desc: "Big-order specialist: ignores size 1-2, bids cost + 2¢ on size 3-5 to anchor capacity on large jobs.",
    bid(s) {
      if (s.capacity < s.size || s.cap <= s.cost || s.size < 3) return null;
      return Math.min(s.cap, s.cost + 2);
    } },
];
const botById = (id) => BOTS.find((b) => b.id === id) || null;
