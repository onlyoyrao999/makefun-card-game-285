// main.js — Lanternfall Duel flow: screens, input (mouse + keyboard), the Keeper's
// animated turns, clash sequencing, and deterministic ?shot= screenshot states.

import { makeCard, mulberry32 } from "./cards.js";
import { newGame, playCard, cycleCard, resolveClash, endRound } from "./engine.js";
import { chooseAiPlays, aiIntent } from "./ai.js";
import { tableHtml, titleHtml, helpHtml, endHtml } from "./render.js";
import { sfx, setMuted, isMuted } from "./audio.js";

const app = document.getElementById("app");
const params = new URLSearchParams(location.search);
const sleep = ms => new Promise(r => setTimeout(r, ms));

const ui = {
  screen: "title", difficulty: "sharp", selectedUid: null, hoverLane: null,
  message: "", intent: "", busy: false, muted: false, help: false,
  justPlayed: {}, clashLanes: [], floaters: [],
  get selectedCard() {
    return game ? game.player.hand.find(c => c.uid === this.selectedUid) || null : null;
  },
};
let game = null;
let runId = 0; // bumped on restart so stale async sequences stop

function render() {
  if (ui.screen === "title") {
    if (!game) game = seededTable();
    app.innerHTML = tableHtml(game, ui) + titleHtml(ui);
    return;
  }
  app.innerHTML = tableHtml(game, ui)
    + (ui.help ? helpHtml() : "")
    + (game.phase === "over" ? endHtml(game, ui) : "");
}

function say(html) { ui.message = html; }

function startGame(difficulty) {
  runId++;
  ui.difficulty = difficulty;
  ui.screen = "play"; ui.help = false; ui.selectedUid = null;
  ui.floaters = []; ui.clashLanes = []; ui.busy = false;
  game = newGame(difficulty);
  ui.intent = "watching your hands";
  sfx.deal();
  say(`Round 1 — you commit first. Click a card, then a lane. <span class="hint">Cover lanes or concede them; unspent ◆ banks up to 2.</span>`);
  render();
}

async function aiTurn(myRun) {
  ui.busy = true; ui.selectedUid = null;
  say("The Lantern Keeper considers its hand…");
  render();
  await sleep(650); if (myRun !== runId) return;
  const plays = chooseAiPlays(game);
  for (const p of plays) {
    if (myRun !== runId) return;
    playCard(game, "ai", p.cardUid, p.lane);
    ui.justPlayed = { ai: p.lane };
    sfx.play();
    render();
    await sleep(560);
  }
  ui.justPlayed = {};
  ui.intent = aiIntent(game);
  ui.busy = false;
}

async function clash(myRun) {
  game.phase = "clash";
  ui.busy = true; ui.selectedUid = null;
  ui.clashLanes = [0, 1, 2];
  const report = resolveClash(game);
  ui.floaters = [];
  report.lanes.forEach(l => {
    if (l.toAi > 0) ui.floaters.push({ lane: l.lane, kind: "good", text: `−${l.toAi} ♥ Keeper` });
    if (l.toPlayer > 0) ui.floaters.push({ lane: l.lane, kind: "", text: `−${l.toPlayer} ♥ You` });
    if (l.note) ui.floaters.push({ lane: l.lane, kind: "info", text: l.note });
  });
  const bits = [];
  if (report.aiDamage) bits.push(`Keeper takes <b>${report.aiDamage}</b>`);
  if (report.playerDamage) bits.push(`you take <b>${report.playerDamage}</b>`);
  say(`⚔ Clash! ${bits.length ? bits.join(" · ") : "No damage either way."}`);
  sfx.clash();
  if (report.playerDamage) setTimeout(() => sfx.hurt(), 260);
  render();
  await sleep(1750); if (myRun !== runId) return;
  ui.floaters = []; ui.clashLanes = [];
  const winner = endRound(game);
  ui.busy = false;
  if (winner) {
    say(winner === "player" ? "The Keeper's last lantern gutters out." : "The duel is decided.");
    if (winner === "player") sfx.win(); else if (winner === "ai") sfx.loss();
    render();
    return;
  }
  sfx.deal();
  if (game.phase === "ai") {
    say(`Round ${game.round} — the Keeper commits first. Watch its lanes, then counter.`);
    render();
    await aiTurn(myRun); if (myRun !== runId) return;
    game.phase = "player";
    say(`Round ${game.round} — counter the Keeper's lanes. <span class="hint">${ui.intent}</span>`);
    sfx.turn();
    render();
  } else {
    ui.intent = "watching your hands";
    say(`Round ${game.round} — you commit first. <span class="hint">The Keeper will counter what it sees, so spread your suits.</span>`);
    sfx.turn();
    render();
  }
}

async function endTurn() {
  if (!game || game.phase !== "player" || ui.busy) return;
  const myRun = runId;
  ui.selectedUid = null;
  if (game.first === "player") {
    game.phase = "ai";
    render();
    await aiTurn(myRun); if (myRun !== runId) return;
  }
  await clash(myRun);
}

function playerPlay(uid, lane) {
  if (game.phase !== "player" || ui.busy) return;
  const events = playCard(game, "player", uid, lane);
  if (!events) { sfx.deny(); return; }
  ui.selectedUid = null;
  ui.justPlayed = { player: lane };
  sfx.play();
  if (events.some(e => e.type === "draw")) setTimeout(() => sfx.deal(), 180);
  say(`<b>${events[0].card.name}</b> takes the ${["left", "centre", "right"][lane]} lane. ${game.player.energy}◆ left.`);
  render();
  setTimeout(() => { ui.justPlayed = {}; }, 450);
}

function recall(lane) {
  if (game.phase !== "player" || ui.busy) return;
  const card = game.player.lanes[lane];
  if (!card) return;
  if (card.kw === "surge") { sfx.deny(); say("A Surge card already drew its card — it stays committed."); render(); return; }
  game.player.lanes[lane] = null;
  game.player.energy += card.cost;
  game.player.hand.push(card);
  sfx.cycle();
  say(`<b>${card.name}</b> returns to your hand (+${card.cost}◆).`);
  render();
}

function cycle() {
  const card = ui.selectedCard;
  if (!card || ui.busy) return;
  const events = cycleCard(game, "player", card.uid);
  if (!events) { sfx.deny(); return; }
  ui.selectedUid = null;
  sfx.cycle();
  say(`Cycled <b>${card.name}</b> away and drew a fresh card.`);
  render();
}

// ---------- deterministic screenshot states ----------
function seededTable() {
  const g = newGame("sharp", mulberry32(20261218));
  return g;
}
function shotState(kind) {
  const g = seededTable();
  const C = (name, suit, cost, power, kw) => makeCard({ name, suit, cost, power, kw });
  g.round = 4; g.first = "ai"; g.phase = "player";
  g.player.life = 18; g.ai.life = 14;
  g.player.energy = 5; g.ai.energy = 1;
  g.player.discard = g.player.deck.slice(17, 23); g.ai.discard = g.ai.deck.slice(16, 23);
  g.player.deck = g.player.deck.slice(0, 17); g.ai.deck = g.ai.deck.slice(0, 16);
  g.ai.lanes = [C("Forge Bull", "ember", 3, 6, null), null, C("Thorn Matron", "thorn", 3, 5, "ward")];
  g.player.lanes = [null, C("Moon Cartographer", "star", 3, 5, "surge"), null];
  g.player.hand = [
    C("Deep Current", "tide", 4, 8, null),       // counters Forge Bull (Tide > Ember)
    C("Coal Dancer", "ember", 2, 4, null),       // counters Thorn Matron
    C("Lantern Page", "star", 2, 3, "drain"),
    C("Hedge Knight", "thorn", 2, 3, "ward"),
    C("Cinder Pup", "ember", 1, 2, "spark"),
  ];
  g.ai.hand = g.ai.hand.slice(0, 4);
  ui.intent = aiIntent(g);
  ui.selectedUid = g.player.hand[0].uid;
  ui.hoverLane = 0;
  say(`Round 4 — counter the Keeper's lanes. <span class="hint">Tide beats Ember: Deep Current clashes at 10 in the left lane.</span>`);
  if (kind === "win" || kind === "loss") {
    g.phase = "over"; g.round = 7;
    g.player.damageDealt = kind === "win" ? 26 : 15;
    g.player.lanesWon = kind === "win" ? 13 : 7;
    if (kind === "win") { g.winner = "player"; g.player.life = 12; g.ai.life = 0; }
    else { g.winner = "ai"; g.player.life = 0; g.ai.life = 9; }
    ui.selectedUid = null; ui.hoverLane = null;
  }
  return g;
}

// ---------- input ----------
app.addEventListener("click", e => {
  const el = e.target.closest("[data-action]");
  if (!el) return;
  const action = el.dataset.action;
  if (action === "difficulty") { ui.difficulty = el.dataset.diff; sfx.pick(); render(); }
  else if (action === "start") startGame(ui.difficulty);
  else if (action === "rematch") startGame(game.difficulty);
  else if (action === "restart") { if (ui.screen === "play") startGame(game.difficulty); }
  else if (action === "to-title") { runId++; ui.screen = "title"; game = seededTable(); render(); }
  else if (action === "help") { ui.help = true; render(); }
  else if (action === "close-help") { ui.help = false; render(); }
  else if (action === "mute") { ui.muted = setMuted(!isMuted()); render(); }
  else if (action === "hand") {
    const uid = Number(el.dataset.uid);
    ui.selectedUid = ui.selectedUid === uid ? null : uid;
    sfx.pick(); render();
  }
  else if (action === "lane") playerPlay(ui.selectedUid, Number(el.dataset.lane));
  else if (action === "recall") recall(Number(el.dataset.lane));
  else if (action === "cycle") cycle();
  else if (action === "end") endTurn();
});
app.addEventListener("mouseover", e => {
  if (params.has("shot")) return; // keep the seeded preview steady for screenshots
  const col = e.target.closest("[data-lane-col]");
  const lane = col ? Number(col.dataset.laneCol) : null;
  if (lane !== ui.hoverLane) { ui.hoverLane = lane; if (ui.selectedCard) render(); }
});

document.addEventListener("keydown", e => {
  const k = e.key;
  if (k === "m" || k === "M") { ui.muted = setMuted(!isMuted()); render(); return; }
  if (ui.screen === "title") {
    if (k === "Enter" || k === " ") { e.preventDefault(); startGame(ui.difficulty); }
    if (k === "1") ui.difficulty = "casual";
    if (k === "2") ui.difficulty = "sharp";
    if (k === "3") ui.difficulty = "master";
    render(); return;
  }
  if (ui.help) { if (k === "Escape" || k === "Enter") { ui.help = false; render(); } return; }
  if (game.phase === "over") {
    if (k === "r" || k === "R" || k === "Enter") startGame(game.difficulty);
    if (k === "Escape") { runId++; ui.screen = "title"; game = seededTable(); render(); }
    return;
  }
  if (k >= "1" && k <= "9") {
    const card = game.player.hand[Number(k) - 1];
    if (card) { ui.selectedUid = card.uid; sfx.pick(); render(); }
  } else if (k === "ArrowLeft" || k === "ArrowRight") {
    const d = k === "ArrowLeft" ? -1 : 1;
    ui.hoverLane = ((ui.hoverLane ?? 1) + d + 3) % 3;
    render();
  } else if (k === "Enter") {
    if (ui.selectedCard && ui.hoverLane != null) playerPlay(ui.selectedUid, ui.hoverLane);
    else if (ui.selectedCard) {
      const lane = game.player.lanes.findIndex(l => !l);
      if (lane >= 0) playerPlay(ui.selectedUid, lane);
    }
  } else if (k === " ") { e.preventDefault(); endTurn(); }
  else if (k === "x" || k === "X") cycle();
  else if (k === "Escape") { ui.selectedUid = null; render(); }
});

// ---------- boot ----------
const shot = params.get("shot");
if (shot === "start") { ui.screen = "title"; game = seededTable(); render(); }
else if (shot === "play" || shot === "win" || shot === "loss") {
  ui.screen = "play"; game = shotState(shot); render();
} else {
  ui.screen = "title"; game = seededTable(); render();
}
window.__lanternfall = { get game() { return game; }, ui, startGame, endTurn, playerPlay };
