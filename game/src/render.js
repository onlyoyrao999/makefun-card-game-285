// render.js — draws the whole Lanternfall table from game state: duelist bars,
// opponent hand backs, the three lanes with clash powers, your hand, overlays.

import { SUITS, KEYWORDS, suitSvg } from "./cards.js";
import { LANES, MAX_ROUND, lanePower, comboHints, DIFFICULTY } from "./engine.js";

const LANE_NAMES = ["Left lane", "Centre lane", "Right lane"];
const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

export function cardHtml(card, opts = {}) {
  const suit = SUITS[card.suit];
  const kw = card.kw ? KEYWORDS[card.kw] : null;
  const classes = ["card", opts.cls || ""].join(" ").trim();
  const attrs = opts.attrs || "";
  const style = `--color:${suit.color};--deep:${suit.deep};--glow:${suit.color}55;` +
    (opts.delay ? `animation-delay:${opts.delay}ms;` : "");
  return `<div class="${classes}" style="${style}" ${attrs}
      title="${esc(card.name)} — ${suit.name}, cost ${card.cost}, power ${card.power}${kw ? `, ${kw.name}: ${kw.text}` : ""}">
    <div class="cost">${card.cost}</div>
    ${opts.key ? `<div class="key">${opts.key}</div>` : ""}
    <div class="cname">${esc(card.name)}</div>
    <div class="art">${suitSvg(card.suit, 56)}</div>
    <div class="suit-name">${suit.name}</div>
    ${kw ? `<div class="kw"><b>${kw.name}</b><span>${kw.text}</span></div>` : `<div class="kw"><span>&nbsp;</span></div>`}
    <div class="power">${card.power}<small>POWER</small></div>
  </div>`;
}

function energyHtml(who, label) {
  const pips = Array.from({ length: 8 }, (_, i) =>
    `<span class="pip ${i < who.energy ? "on" : ""}"></span>`).join("");
  return `<div class="energy" title="${label} energy">${pips}<span>&nbsp;${who.energy} energy</span></div>`;
}

function duelistBar(game, side, ui) {
  const who = game[side];
  const isAi = side === "ai";
  const lifePct = Math.max(0, Math.min(100, (who.life / who.maxLife) * 100));
  const handHtml = isAi
    ? `<div id="opp-hand">${who.hand.map((_, i) =>
        `<div class="back" style="animation-delay:${i * 70}ms"></div>`).join("")}
        <span class="count">${who.hand.length} in hand</span></div>`
    : "";
  return `<div class="duelist" id="${side}-bar">
    <div class="avatar ${isAi ? "keeper" : ""}">${isAi ? "☾" : "✦"}</div>
    <div class="who"><div class="name">${esc(who.name)}</div>
      <div class="sub">${isAi ? `${DIFFICULTY[game.difficulty].label} · ${ui.intent || ""}` : "Keeper of your own lanterns"}</div></div>
    <div class="life"><span class="heart">♥</span><span class="num">${Math.max(0, who.life)}</span>
      <div class="life-bar"><i style="width:${lifePct}%"></i></div></div>
    ${energyHtml(who, who.name)}
    <div class="piles">Deck <b>${who.deck.length}</b> · Discard <b>${who.discard.length}</b></div>
    ${handHtml}
  </div>`;
}

function laneHtml(game, lane, ui) {
  const pCard = game.player.lanes[lane], aCard = game.ai.lanes[lane];
  const selected = ui.selectedCard;
  const canTarget = ui.screen === "play" && game.phase === "player" && !ui.busy &&
    selected && !pCard && game.player.energy >= selected.cost;

  // Preview: what the selected card would clash at in this lane.
  let previewP = null;
  if (canTarget && ui.hoverLane === lane) {
    game.player.lanes[lane] = selected;
    previewP = lanePower(game, "player", lane).total;
    game.player.lanes[lane] = null;
  }
  const pPow = pCard ? lanePower(game, "player", lane).total : previewP;
  const aPow = aCard ? lanePower(game, "ai", lane).total : null;
  const powCls = (mine, theirs) => mine == null ? "even"
    : theirs == null ? "win" : mine > theirs ? "win" : mine < theirs ? "lose" : "even";
  const clash = ui.clashLanes && ui.clashLanes.includes(lane) ? " clash-hit" : "";
  const floaters = (ui.floaters || []).filter(f => f.lane === lane)
    .map(f => `<div class="floater ${f.kind}">${esc(f.text)}</div>`).join("");

  const slot = (card, side) => card
    ? `<div class="slot">${cardHtml(card, {
        cls: (ui.justPlayed && ui.justPlayed[side] === lane ? "played" : "") + clash,
        attrs: side === "player" && game.phase === "player" && !ui.busy
          ? `data-action="recall" data-lane="${lane}" title="Click to take this card back"` : "",
      })}</div>`
    : `<div class="slot empty ${side === "player" && canTarget ? "targetable" : ""}"
        ${side === "player" && canTarget ? `data-action="lane" data-lane="${lane}"` : ""}>
        ${side === "player" && canTarget ? `Play ${esc(selected.name)} here` : side === "player" ? "Your lane" : "Keeper's lane"}</div>`;

  return `<div class="lane" data-lane-col="${lane}">
    <div class="lane-name">${LANE_NAMES[lane]}</div>
    ${slot(aCard, "ai")}
    <div class="vs">
      <span class="pow ${powCls(aPow, pPow)}">${aPow ?? "–"}</span>
      <span class="x">CLASH</span>
      <span class="pow ${powCls(pPow, aPow)}">${pPow ?? "–"}</span>
    </div>
    ${slot(pCard, "player")}
    ${floaters}
  </div>`;
}

function handHtml(game, ui) {
  const cards = game.player.hand.map((card, i) => cardHtml(card, {
    cls: [ui.selectedUid === card.uid ? "selected" : "",
          game.player.energy < card.cost ? "unaffordable" : ""].join(" "),
    key: i + 1, delay: i * 60,
    attrs: `data-action="hand" data-uid="${card.uid}"`,
  })).join("");
  const canCycle = ui.selectedCard && game.phase === "player" && !ui.busy &&
    game.player.energy >= 1 && game.player.cycledRound !== game.round;
  const endLabel = game.phase === "player"
    ? (game.first === "player" ? "End turn ▸" : "Clash! ⚔")
    : game.phase === "ai" ? "Keeper plays…" : "Clashing…";
  return `<div id="hand-row">
    <div id="hand">${cards || `<div class="pill">No cards in hand</div>`}</div>
    <div id="actions">
      <button class="big-btn" data-action="end" ${game.phase === "player" && !ui.busy ? "" : "disabled"}>${endLabel}</button>
      <button class="small-btn" data-action="cycle" ${canCycle ? "" : "disabled"}
        title="Discard the selected card and draw a new one (1 energy, once per round)">↻ Cycle selected · 1◆</button>
      <button class="small-btn" data-action="help">? How to play</button>
    </div>
  </div>`;
}

export function tableHtml(game, ui) {
  const hints = comboHints(game.player);
  const banner = ui.message || "";
  return `
  <div id="topbar">
    <div class="brand">LANTERN<span>FALL</span> DUEL</div>
    <div class="pill">Round <b>${game.round}</b> of ${MAX_ROUND}</div>
    <div class="pill">${game.first === "player" ? "You commit first" : "Keeper commits first — counter it"}</div>
    ${hints.length ? `<div class="pill">✦ ${esc(hints.join(" · "))}</div>` : ""}
    <div class="spacer"></div>
    <button class="icon-btn" data-action="mute" title="Mute (M)">${ui.muted ? "🔇 Sound off" : "🔊 Sound on"}</button>
    <button class="icon-btn" data-action="restart" title="Restart duel">↺ Restart</button>
  </div>
  ${duelistBar(game, "ai", ui)}
  <div id="lanes">${Array.from({ length: LANES }, (_, l) => laneHtml(game, l, ui)).join("")}</div>
  <div id="banner">${banner}</div>
  <div id="hand-zone">${handHtml(game, ui)}</div>
  ${duelistBar(game, "player", ui)}`;
}

const FAN = [
  { name: "The Last Lantern", suit: "ember", cost: 5, power: 11, kw: "drain" },
  { name: "Queen of Brambles", suit: "thorn", cost: 5, power: 10, kw: "ward" },
  { name: "Falling Star", suit: "star", cost: 5, power: 11, kw: "spark" },
  { name: "The Ninth Wave", suit: "tide", cost: 5, power: 11, kw: null },
];

export function titleHtml(ui) {
  const diffs = Object.entries(DIFFICULTY).map(([id, d]) =>
    `<button class="diff-btn ${ui.difficulty === id ? "chosen" : ""}" data-action="difficulty" data-diff="${id}">
       <b>${d.label}</b><span>${d.blurb} · Keeper ♥${d.aiLife}</span></button>`).join("");
  return `<div class="overlay"><div class="panel">
    <div class="lanterns">✦ ✦ ✦</div>
    <h1>LANTERNFALL<span class="thin">D U E L</span></h1>
    <p class="tagline">Nine rounds. Three lanes. Keep your lanterns lit — snuff out the Keeper's.</p>
    <div class="fan">${FAN.map(c => cardHtml(c)).join("")}</div>
    <div class="howto">
      <div><b>1 · Commit</b>Spend ◆ energy to play cards into the three lanes. Who commits
        first swaps each round — second player gets to counter.</div>
      <div><b>2 · Clash</b>Each lane compares power. The loser takes the difference to
        ♥ life. Empty lanes take full damage, so cover or concede wisely.</div>
      <div><b>3 · Combine</b>Kindred pairs, prism trios and twin values add +1.
        Unspent energy banks up to 2. Cycle a dead card for 1◆.</div>
    </div>
    <div class="suit-cycle"><span class="s-ember">▲ Ember</span> beats <span class="s-thorn">❧ Thorn</span>
      beats <span class="s-star">★ Star</span> beats <span class="s-tide">● Tide</span>
      beats <span class="s-ember">▲ Ember</span> &nbsp;·&nbsp; winning suit +2 power</div>
    <div class="diff-row">${diffs}</div>
    <div style="margin-top:16px"><button class="big-btn" data-action="start" style="padding:16px 54px;font-size:23px">
      Light the lanterns ▸</button></div>
    <p class="keys"><kbd>1</kbd>–<kbd>9</kbd> select card · <kbd>←</kbd><kbd>→</kbd> lane ·
      <kbd>Enter</kbd> play · <kbd>Space</kbd> end turn · <kbd>X</kbd> cycle · <kbd>M</kbd> mute</p>
  </div></div>`;
}

export function helpHtml() {
  return `<div class="overlay"><div class="panel" style="width:720px">
    <h1 style="font-size:40px">HOW TO PLAY</h1>
    <div class="howto" style="grid-template-columns:1fr 1fr">
      <div><b>The duel</b>You and the Lantern Keeper each start at ♥24 (Keeper varies by
        difficulty). Nine rounds at most; drop the Keeper to 0, or hold more life after round 9.</div>
      <div><b>Energy</b>◆ grows 3, 4, 5 … up to 8. Cards cost the ◆ in their corner.
        Up to 2 unspent ◆ bank into next round.</div>
      <div><b>Suits</b>Ember &gt; Thorn &gt; Star &gt; Tide &gt; Ember. A card whose suit beats
        the opposing lane card gains +2 power. Read the Keeper's lanes and counter them.</div>
      <div><b>Keywords</b>Ward blocks 2 damage · Drain heals what the lane deals ·
        Surge draws on play · Spark is +2 when it fights alone.</div>
      <div><b>Combos</b>Two of a suit (Kindred), three different suits (Prism) and equal
        powers (Twins) each grant +1 to the cards involved.</div>
      <div><b>Controls</b>Click a card, then a glowing lane. Click your lane card to take
        it back. Keys: 1–9 select, ←/→ lane, Enter play, Space end, X cycle, Esc cancel, M mute.</div>
    </div>
    <button class="big-btn" data-action="close-help" style="padding:13px 40px">Back to the duel</button>
  </div></div>`;
}

export function endHtml(game, ui) {
  const won = game.winner === "player", drew = game.winner === "draw";
  const title = won ? "✦ VICTORY ✦" : drew ? "TWO LANTERNS, EQUAL" : "THE LIGHT FADES";
  const line = won
    ? "The Keeper bows and trims your wick. Every lantern on the river is yours tonight."
    : drew ? "Neither flame yields. The river keeps both your lights."
    : "The Keeper gathers your lanterns one by one. The river goes dark — this time.";
  return `<div class="overlay"><div class="panel" style="width:760px">
    <div class="lanterns">${won ? "✦ ✦ ✦ ✦ ✦" : drew ? "✦ · ✦" : "· · ·"}</div>
    <h2 class="end-title ${won ? "win" : "loss"}">${title}</h2>
    <p class="tagline">${line}</p>
    <div class="end-stats">
      <div><b>♥ ${Math.max(0, game.player.life)} – ${Math.max(0, game.ai.life)}</b><span>Final life</span></div>
      <div><b>${game.round}</b><span>Rounds fought</span></div>
      <div><b>${game.player.damageDealt}</b><span>Damage dealt</span></div>
      <div><b>${game.player.lanesWon}</b><span>Lanes won</span></div>
    </div>
    <div class="end-btns">
      <button class="big-btn" data-action="rematch">↺ Rematch (${DIFFICULTY[game.difficulty].label})</button>
      <button class="small-btn" data-action="to-title" style="padding:15px 26px;font-size:17px">Change difficulty</button>
    </div>
    <p class="keys"><kbd>R</kbd> rematch · <kbd>Esc</kbd> title screen</p>
  </div></div>`;
}
