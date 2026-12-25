"use strict";
/* ================= BotArena UI ================= */
const E = BotArenaEngine;
const $ = (sel, el) => (el || document).querySelector(sel);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const botLabel = (id) => { const b = E.botById(id); return b ? b.name + " " + b.version : id; };
const customBots = [];
const allBots = () => E.BOTS.concat(customBots);
const findBot = (id) => allBots().find((b) => b.id === id) || E.BOTS[0];
window.BotArena = {
  engine: E,
  registerBot(bot) {
    if (!bot || typeof bot.bid !== "function" || !bot.id) throw new Error("registerBot({id, name, version, bid})");
    customBots.push({ version: "custom", desc: "", ...bot });
    refreshBotSelects();
    return bot.id;
  },
};

function botOptions(selected) {
  return allBots().map((b) =>
    `<option value="${esc(b.id)}"${b.id === selected ? " selected" : ""}>${esc(b.name)} ${esc(b.version)}</option>`).join("");
}
function refreshBotSelects() {
  document.querySelectorAll("select.botselect").forEach((sel) => { const v = sel.value; sel.innerHTML = botOptions(v); sel.value = v; });
}

/* ---------- shared duel viewer (arena + replay) ---------- */
const RULES_BAR = `<div class="rulesbar"><span>30 ORDERS × 2 LEGS</span><span>CAPACITY 24</span>` +
  `<span>LOWEST VALID BID WINS</span><span>LEG 2 · SEATS SWAPPED</span></div>`;
function duelViewerHTML(prefix) {
  return (prefix === "arena" ? RULES_BAR : "") + `
  <div class="panel">` + (prefix === "replay" ? `<div class="verifybar" id="replay-verify"></div>` : "") + `
    <div class="controls">
      <label>Bot A<select class="botselect" id="${prefix}-a"></select></label>
      <label>Bot B<select class="botselect" id="${prefix}-b"></select></label>
      <label>Seed<input class="seed" type="text" id="${prefix}-seed" value="arena-2026"></label>
      <button class="action" id="${prefix}-load">${prefix === "arena" ? "New duel" : "Load replay"}</button>
    </div>
    <div class="meta" id="${prefix}-meta"></div>
    <div class="duelgrid" id="${prefix}-grid"></div>
    <div class="reason" id="${prefix}-reason"></div>
    <div class="transport">
      <button class="ghost" id="${prefix}-back">◀ Step back</button>
      <button class="action" id="${prefix}-play">▶ Play</button>
      <button class="ghost" id="${prefix}-fwd">Step forward ▶</button>
      <input type="range" id="${prefix}-slider" min="0" max="60" value="0">
      <span class="pos" id="${prefix}-pos"></span>
    </div>
  </div>`;
}

function makeViewer(prefix, opts) {
  const state = { log: null, step: 0, timer: null };
  const el = (id) => document.getElementById(prefix + "-" + id);
  el("a").innerHTML = botOptions(opts.a); el("b").innerHTML = botOptions(opts.b);
  if (opts.seed) el("seed").value = opts.seed;

  function load(log) {
    stop();
    state.log = log || E.runDuel(findBot(el("a").value), findBot(el("b").value), el("seed").value || "arena-2026");
    state.step = 0;
    render();
  }
  function stop() { if (state.timer) { clearInterval(state.timer); state.timer = null; el("play").textContent = "▶ Play"; } }
  function setStep(n) { state.step = Math.max(0, Math.min(60, n)); render(); }

  function render() {
    const log = state.log; if (!log) return;
    const step = state.step;
    const legIdx = step === 0 ? 0 : Math.min(1, Math.floor((step - 1) / 30));
    const entryIdx = step === 0 ? -1 : (step - 1) % 30;
    const leg = log.legs[legIdx];
    const entry = entryIdx >= 0 ? leg.entries[entryIdx] : null;
    const nextOrder = step < 60 ? log.orders[step % 30] : null;
    const curTotal = (botId) => (legIdx === 0 ? 0
      : log.legs[0].scores[log.legs[0].seatBots.indexOf(botId)])
      + (entry ? entry.scores[leg.seatBots.indexOf(botId)] : 0);
    if (prefix === "replay") {
      el("verify").innerHTML =
        `<div><div class="vlabel">Seed</div><div class="vvalue">${esc(log.seed)}</div></div>` +
        `<div><div class="vlabel">Duel-log hash</div><div class="vvalue hash">#${esc(log.hash)}</div></div>` +
        `<span class="legbadge">LEG ${legIdx + 1} / 2${legIdx === 1 ? " · SEATS SWAPPED" : ""}</span>`;
    }
    el("meta").innerHTML =
      (prefix === "replay" ? "" :
        `<span class="chip">Seed <b class="mono">${esc(log.seed)}</b></span>` +
        `<span class="chip hashchip">Duel-log hash <b>#${esc(log.hash)}</b></span>`) +
      `<span class="chip">Leg <b>${legIdx + 1} / 2</b> (seats ${legIdx === 0 ? "as listed" : "swapped"})</span>` +
      `<span class="chip">${step === 60 ? "Totals" : "Score so far"} <b>${esc(botLabel(log.bots[0]))} ${curTotal(log.bots[0])}¢</b> : <b>${curTotal(log.bots[1])}¢ ${esc(botLabel(log.bots[1]))}</b></span>` +
      (step === 60 ? `<span class="chip">Result <b>${log.winner ? esc(botLabel(log.winner)) + " wins" : "Draw"}</b></span>` : "");
    const shownOrder = step === 60 ? null : (entry || nextOrder);
    const cards = [0, 1].map((seat) => {
      const botId = leg.seatBots[seat];
      const cap = entry ? entry.capacities[seat] : (step === 0 || step === 30 ? 24 : leg.entries[entryIdx].capacities[seat]);
      const legScore = entry ? entry.scores[seat] : 0;
      const totalSoFar = legIdx === 0 ? legScore
        : log.legs[0].scores[log.legs[0].seatBots.indexOf(botId)] + legScore;
      let bidHTML = `<div class="bid">—</div><div class="verdict lose">${step === 60 ? "duel finished" : "sealed bid hidden"}</div>`;
      if (entry) {
        const bid = entry.bids[seat];
        const won = entry.winnerSeat === seat;
        const verdict = won ? `<span class="verdict win">★ wins order (+${entry.profit}¢)</span><br>` +
            `<span class="lowtag">${entry.valid[0] && entry.valid[1] ? "LOWEST BID WINS" : "ONLY VALID BID"}</span>`
          : !entry.valid[seat] ? `<span class="verdict bad">${entry.invalidReasons[seat] === "pass" ? "no bid" : esc(entry.invalidReasons[seat])}</span>`
          : `<span class="verdict lose">valid, but not lowest</span>`;
        bidHTML = `<div class="bid">${bid === null ? "PASS" : bid + "<small>¢</small>"}</div><div class="verdict">${verdict}</div>`;
      }
      return `<div class="botcard${entry && entry.winnerSeat === seat ? " winner" : ""}">
        <div class="seat">Seat ${seat + 1}${seat === 0 ? " · tie priority" : ""}</div>
        <div class="name">${esc(botLabel(botId))}</div>
        ${bidHTML}
        <div class="score">Score <b>${totalSoFar}¢</b></div>
        <div class="capbar"><div class="capfill" style="width:${(cap / 24) * 100}%"></div></div>
        <div class="caplabel">Remaining capacity ${cap} / 24 units</div>
      </div>`;
    }).join("");
    const orderCard = shownOrder ? `<div class="ordercard">
        <div><span class="vspill">VS · SEALED BID</span></div>
        <div class="ono">${entry ? "ORDER " + (entryIdx + 1) + " / 30 · LEG " + (legIdx + 1) : "NEXT ORDER " + ((step % 30) + 1) + " / 30 · LEG " + (legIdx + 1)}</div>
        <div class="big">📦 × ${shownOrder.size}</div>
        <div class="row">
          <span>Size<b>${shownOrder.size} units</b></span>
          <span>Price cap<b>${shownOrder.cap}¢</b></span>
          <span>Cost<b>${shownOrder.size * 3}¢</b></span>
        </div>
        <div class="small" style="margin-top:10px">Valid bid: integer &gt; ${shownOrder.size * 3}¢ and ≤ ${shownOrder.cap}¢, capacity ≥ ${shownOrder.size}</div>
      </div>` : `<div class="ordercard"><div class="ono">DUEL COMPLETE</div>
        <div class="big">${log.winner ? "🏆" : "🤝"}</div>
        <div>${log.winner ? esc(botLabel(log.winner)) + " wins " + log.totals[log.winner] + "¢" : "Draw at " + log.totals[log.bots[0]] + "¢"}</div></div>`;
    el("grid").innerHTML = cards.replace(/<\/div>(\s*<div class="botcard)/, "</div>" + orderCard + "$1");
    el("reason").innerHTML = entry
      ? `Order ${entryIdx + 1} result: <b>${entry.winnerBot ? esc(botLabel(entry.winnerBot)) + " takes it" : "no winner"}</b> — ${esc(entry.reason)}.`
      : (step === 60 ? "Both legs complete. Step back to review any order." : "Press Play or Step forward to reveal the sealed bids order by order.");
    el("slider").value = step;
    el("pos").textContent = "Step " + step + " / 60 · Leg " + (legIdx + 1) + (entry ? " · Order " + (entryIdx + 1) : "");
    el("back").disabled = step === 0; el("fwd").disabled = step === 60;
  }

  el("load").addEventListener("click", () => load());
  el("back").addEventListener("click", () => { stop(); setStep(state.step - 1); });
  el("fwd").addEventListener("click", () => { stop(); setStep(state.step + 1); });
  el("slider").addEventListener("input", (ev) => { stop(); setStep(Number(ev.target.value)); });
  el("play").addEventListener("click", () => {
    if (state.timer) { stop(); return; }
    if (state.step >= 60) state.step = 0;
    el("play").textContent = "⏸ Pause";
    state.timer = setInterval(() => { if (state.step >= 60) { stop(); return; } setStep(state.step + 1); }, 750);
  });
  return { load, setStep, state, el };
}

/* ---------- views ---------- */
$("#view-arena").innerHTML = `<h2>Arena — live duel</h2>` + duelViewerHTML("arena");
$("#view-replay").innerHTML = `<h2>Replay — step through a finished duel</h2>` + duelViewerHTML("replay");

const arena = makeViewer("arena", { a: "sprint-v1", b: "marge-v2", seed: "arena-2026" });
const replay = makeViewer("replay", { a: "taktik-v1", b: "zufall-v1", seed: "arena-2026" });
arena.load(); replay.load();

/* leaderboard */
$("#view-leaderboard").innerHTML = `<h2>Leaderboard — round robin, both seat orders</h2>
  <div class="panel">
    <div class="controls">
      <label>League seed<input class="seed" type="text" id="lb-seed" value="league-1"></label>
      <button class="action" id="lb-run">Run league</button>
      <span class="small">Every pair plays in both listing orders; each duel is two legs with seats swapped.
      Win = 3 league points, draw = 1.</span>
    </div>
    <div id="lb-out" style="margin-top:16px"></div>
  </div>
  <div class="panel"><h3>Built-in bots</h3><div id="lb-bots"></div></div>`;
function renderLeaderboard() {
  const seed = $("#lb-seed").value || "league-1";
  const rows = E.runLeaderboard(seed);
  $("#lb-out").innerHTML = `<table><tr><th>#</th><th>Bot</th><th class="num">W</th><th class="num">D</th>
    <th class="num">L</th><th class="num">League points</th><th class="num">Avg score / duel</th><th class="num">Duels</th></tr>` +
    rows.map((r, i) => `<tr class="${i === 0 ? "top" : ""}"><td>${i + 1}</td><td>${esc(r.name)}</td>
      <td class="num">${r.w}</td><td class="num">${r.d}</td><td class="num">${r.l}</td>
      <td class="num"><b>${r.points}</b></td><td class="num">${r.avgScore.toFixed(1)}¢</td><td class="num">${r.duels}</td></tr>`).join("") +
    `</table><p class="small">League seed <span class="mono">${esc(seed)}</span> — same seed, same table, every time.</p>`;
  $("#lb-bots").innerHTML = `<table><tr><th>Bot</th><th>Strategy</th></tr>` +
    E.BOTS.map((b) => `<tr><td><b>${esc(b.name)} ${esc(b.version)}</b></td><td>${esc(b.desc)}</td></tr>`).join("") + `</table>`;
}
$("#lb-run").addEventListener("click", renderLeaderboard);
renderLeaderboard();

/* version comparison */
$("#view-versions").innerHTML = `<h2>Version comparison — X vs Y against the same opponents</h2>
  <div class="panel">
    <div class="controls">
      <label>Version X<select class="botselect" id="vc-x"></select></label>
      <label>Version Y<select class="botselect" id="vc-y"></select></label>
      <label>Base seed<input class="seed" type="text" id="vc-seed" value="cmp-1"></label>
      <button class="action" id="vc-run">Compare</button>
      <span class="small">Both versions face the same three opponents with identical seeds and order sequences.
      In the changed-orders tables below, ★ means that version won the order (— = it did not);
      “changed orders” are the orders where the two versions' outcome differed — a different winner,
      or the same win at a different profit.</span>
    </div>
    <div id="vc-out" style="margin-top:16px"></div>
  </div>`;
$("#vc-x").innerHTML = botOptions("marge-v1"); $("#vc-y").innerHTML = botOptions("marge-v2");
function renderCompare() {
  const x = findBot($("#vc-x").value), y = findBot($("#vc-y").value);
  const opponents = E.BOTS.filter((b) => b.id !== x.id && b.id !== y.id).slice(0, 3);
  const cmp = E.compareVersions(x, y, opponents, $("#vc-seed").value || "cmp-1");
  const result = (winner, selfId) => winner === null ? "draw" : winner === selfId ? "win" : "loss";
  let html = `<table><tr><th>Opponent</th><th class="num">${esc(botLabel(x.id))} (X)</th><th class="num">Result X</th>
    <th class="num">${esc(botLabel(y.id))} (Y)</th><th class="num">Result Y</th><th class="num">Δ score (Y−X)</th>
    <th class="num">Orders changed</th></tr>`;
  let totX = 0, totY = 0;
  cmp.rows.forEach((r) => {
    totX += r.scoreX; totY += r.scoreY;
    const d = r.scoreY - r.scoreX;
    html += `<tr><td>${esc(botLabel(r.opponent))}<br><span class="small mono">${esc(r.seed)}</span></td>
      <td class="num">${r.scoreX}¢ <span class="small">(opp ${r.oppScoreX}¢)</span></td><td class="num">${result(r.winnerX, x.id)}</td>
      <td class="num">${r.scoreY}¢ <span class="small">(opp ${r.oppScoreY}¢)</span></td><td class="num">${result(r.winnerY, y.id)}</td>
      <td class="num ${d > 0 ? "pos" : d < 0 ? "neg" : ""}">${d > 0 ? "+" : ""}${d}¢</td>
      <td class="num">${r.changed.length}</td></tr>`;
  });
  html += `<tr class="top"><td>Total vs 3 opponents</td><td class="num">${totX}¢</td><td></td>
    <td class="num">${totY}¢</td><td></td><td class="num ${totY - totX > 0 ? "pos" : totY - totX < 0 ? "neg" : ""}">${totY - totX > 0 ? "+" : ""}${totY - totX}¢</td><td></td></tr></table>`;
  cmp.rows.forEach((r) => {
    html += `<h3>Changed orders vs ${esc(botLabel(r.opponent))} — X hash <span class="mono">#${esc(r.hashX)}</span> · Y hash <span class="mono">#${esc(r.hashY)}</span></h3>`;
    if (!r.changed.length) { html += `<p class="small">No order outcomes changed.</p>`; return; }
    html += `<div class="scrollbox"><table><tr><th>Leg</th><th>Order</th><th class="num">Size</th><th class="num">Cap</th>
      <th class="num">Bid X</th><th class="num">Bid Y</th><th>Won X</th><th>Won Y</th>
      <th class="num">Profit X</th><th class="num">Profit Y</th></tr>` +
      r.changed.map((c) => `<tr><td>${c.leg}</td><td>${c.order}</td><td class="num">${c.size}</td><td class="num">${c.cap}¢</td>
        <td class="num">${c.bidX === null ? "pass" : c.bidX + "¢"}</td><td class="num">${c.bidY === null ? "pass" : c.bidY + "¢"}</td>
        <td>${c.wonX ? "★" : "—"}</td><td>${c.wonY ? "★" : "—"}</td>
        <td class="num">${c.profitX}¢</td><td class="num">${c.profitY}¢</td></tr>`).join("") + `</table></div>`;
  });
  $("#vc-out").innerHTML = html;
}
$("#vc-run").addEventListener("click", renderCompare);
renderCompare();

/* developer */
$("#view-developer").innerHTML = `<h2>Developer — bot interface &amp; duel-log JSON</h2>
<div class="grid2">
  <div class="panel">
    <h3>Bot interface</h3>
    <p>A bot is a plain JavaScript object with a <code>bid(state)</code> function. It receives only the
    visible state — order size, price cap, cost, its own remaining capacity and score — and returns an
    <b>integer bid in cents</b> or <code>null</code> to pass. Bids at or below cost, above the cap, or
    beyond remaining capacity are invalid and lose the order.</p>
    <pre>window.BotArena.registerBot({
  id: "my-bot-v1",
  name: "MyBot",
  version: "v1",
  bid(state) {
    // state: { orderIndex, ordersTotal, ordersRemaining,
    //          size, cap, cost, capacity, score,
    //          seat, leg, rng }
    if (state.capacity &lt; state.size) return null;
    if (state.cap &lt;= state.cost) return null;
    return state.cost + 2;   // integer cents, or null = pass
  }
});</pre>
    <p class="small">Reading the other views: ★ marks the bot that won an order (in the Arena/Replay
    verdict and in the Version Comparison “Won X / Won Y” columns; — means it did not win).
    “Changed orders” in Version Comparison lists every order whose outcome differed between version X
    and version Y — a different winner, or the same win at a different profit — so you can see exactly
    where a new version gained or lost ground.</p>
    <p class="small"><code>state.rng</code> is a seeded PRNG stream private to your bot in this leg —
    use it (never <code>Math.random</code>) to stay deterministic: same seed + same bots must always
    produce the identical duel log and hash.</p>
    <h3>Try a custom bot</h3>
    <div class="controls">
      <label>Name<input type="text" id="dev-botname" value="MyBot"></label>
      <button class="action" id="dev-addbot">Register bot</button>
    </div>
    <textarea id="dev-botcode" style="margin-top:10px">return state.capacity &gt;= state.size &amp;&amp; state.cap &gt; state.cost
  ? state.cost + 2
  : null;</textarea>
    <p class="small" id="dev-botmsg">The function body above receives <code>state</code>. Registered bots appear in every bot selector.</p>
  </div>
  <div class="panel">
    <h3>Export / import duel log (JSON)</h3>
    <p>Export the current Arena duel as a complete duel-log JSON (seed, orders, every bid, winner,
    reason, capacities, scores and the short hash), or paste a log to import and replay it.</p>
    <div class="controls">
      <button class="action" id="dev-export">Export arena duel</button>
      <button class="ghost" id="dev-download">Download JSON</button>
      <button class="ghost" id="dev-import">Import &amp; replay</button>
    </div>
    <textarea id="dev-json" style="margin-top:12px;min-height:300px" placeholder="Duel-log JSON appears here…"></textarea>
    <p class="small" id="dev-jsonmsg"></p>
  </div>
</div>`;
$("#dev-addbot").addEventListener("click", () => {
  const name = $("#dev-botname").value.trim() || "MyBot";
  try {
    const fn = new Function("state", $("#dev-botcode").value);
    const id = name.toLowerCase().replace(/[^a-z0-9]+/g, "-") + "-" + (customBots.length + 1);
    window.BotArena.registerBot({ id, name, version: "custom", bid: fn });
    $("#dev-botmsg").textContent = "Registered " + name + " (" + id + "). Pick it in the Arena bot selectors.";
  } catch (err) { $("#dev-botmsg").textContent = "Error: " + err.message; }
});
$("#dev-export").addEventListener("click", () => {
  $("#dev-json").value = JSON.stringify(arena.state.log, null, 2);
  $("#dev-jsonmsg").textContent = "Exported duel " + arena.state.log.seed + " · hash #" + arena.state.log.hash;
});
$("#dev-download").addEventListener("click", () => {
  const blob = new Blob([JSON.stringify(arena.state.log, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "botarena-duel-" + arena.state.log.hash + ".json";
  a.click(); URL.revokeObjectURL(a.href);
});
$("#dev-import").addEventListener("click", () => {
  try {
    const log = JSON.parse($("#dev-json").value);
    if (!log || !Array.isArray(log.legs) || log.legs.length !== 2 || !log.seed) throw new Error("not a BotArena duel log");
    replay.load(log);
    switchView("replay");
    $("#dev-jsonmsg").textContent = "Imported duel " + log.seed + " · hash #" + log.hash + " — now showing in Replay.";
  } catch (err) { $("#dev-jsonmsg").textContent = "Import failed: " + err.message; }
});

/* tabs + deep-link params for screenshots: #tab=replay&seed=x&a=sprint-v1&b=marge-v2&step=41 */
function switchView(name) {
  document.querySelectorAll("#tabs button").forEach((b) => b.classList.toggle("active", b.dataset.view === name));
  document.querySelectorAll(".view").forEach((v) => v.classList.toggle("active", v.id === "view-" + name));
}
document.querySelectorAll("#tabs button").forEach((b) => b.addEventListener("click", () => switchView(b.dataset.view)));
(function applyHash() {
  const p = new URLSearchParams(location.hash.replace(/^#/, ""));
  const tab = p.get("tab");
  const viewer = tab === "replay" ? replay : arena;
  if (p.get("a")) viewer.el("a").value = p.get("a");
  if (p.get("b")) viewer.el("b").value = p.get("b");
  if (p.get("seed")) viewer.el("seed").value = p.get("seed");
  if (p.get("a") || p.get("b") || p.get("seed")) viewer.load();
  if (p.get("step")) viewer.setStep(Number(p.get("step")));
  if (tab) switchView(tab);
})();
