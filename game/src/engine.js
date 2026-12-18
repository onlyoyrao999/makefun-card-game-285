// engine.js — Lanternfall Duel rules: rounds, lanes, energy, combos and the clash.
// Each round both duelists commit cards to three lanes (one per lane), then the
// lanes clash: the higher effective power deals the difference to the loser's life.
// Who commits first alternates every round, so the counter-play advantage rotates.

import { SUITS, buildDeck } from "./cards.js";

export const LANES = 3;
export const MAX_ROUND = 9;
export const START_LIFE = 24;

export const DIFFICULTY = {
  casual: { label: "Casual", aiLife: 22, blunder: 0.35, blurb: "The Keeper plays loose" },
  sharp:  { label: "Sharp",  aiLife: 24, blunder: 0.12, blurb: "A fair duel" },
  master: { label: "Master", aiLife: 26, blunder: 0.0,  blurb: "The Keeper wastes nothing" },
};

export function newDuelist(name, life, rng) {
  return {
    name, life, maxLife: life,
    deck: buildDeck(rng), hand: [], discard: [],
    lanes: [null, null, null], energy: 0, carry: 0,
    damageDealt: 0, lanesWon: 0,
  };
}

export function newGame(difficulty = "sharp", rng = Math.random) {
  const d = DIFFICULTY[difficulty] || DIFFICULTY.sharp;
  const game = {
    difficulty, round: 1, phase: "player", // player | ai | clash | over
    first: "player", winner: null, log: [],
    player: newDuelist("You", START_LIFE, rng),
    ai: newDuelist("The Lantern Keeper", d.aiLife, rng),
    lastClash: null,
  };
  draw(game.player, 5); draw(game.ai, 5);
  startRound(game);
  return game;
}

export function draw(who, n) {
  let drew = 0;
  for (let i = 0; i < n && who.deck.length; i++) { who.hand.push(who.deck.pop()); drew++; }
  return drew;
}

export function roundEnergy(round) { return Math.min(3 + round - 1, 8); }

export function startRound(game) {
  for (const side of [game.player, game.ai]) {
    side.lanes = [null, null, null];
    side.energy = roundEnergy(game.round) + side.carry;
    side.carry = 0;
  }
  game.first = game.round % 2 === 1 ? "player" : "ai";
  game.phase = game.first;
  game.lastClash = null;
}

export function canPlay(who, card, lane) {
  return card && lane >= 0 && lane < LANES && !who.lanes[lane] && who.energy >= card.cost;
}

// Play a card from hand into a lane. Returns an event list for sound/animation.
export function playCard(game, side, cardUid, lane) {
  const who = game[side];
  const idx = who.hand.findIndex(c => c.uid === cardUid);
  if (idx < 0) return null;
  const card = who.hand[idx];
  if (!canPlay(who, card, lane)) return null;
  who.hand.splice(idx, 1);
  who.energy -= card.cost;
  who.lanes[lane] = card;
  const events = [{ type: "play", side, lane, card }];
  if (card.kw === "surge") {
    const drew = draw(who, 1);
    if (drew) events.push({ type: "draw", side, count: drew });
  }
  return events;
}

// Cycle: discard a hand card to draw a fresh one, for 1 energy. Once per round.
export function cycleCard(game, side, cardUid) {
  const who = game[side];
  if (who.energy < 1 || who.cycledRound === game.round) return null;
  const idx = who.hand.findIndex(c => c.uid === cardUid);
  if (idx < 0) return null;
  const [gone] = who.hand.splice(idx, 1);
  who.discard.push(gone);
  who.energy -= 1;
  who.cycledRound = game.round;
  draw(who, 1);
  return [{ type: "cycle", side, card: gone }];
}

// Effective power of one lane card, given both boards (combos + suit advantage).
export function lanePower(game, side, lane) {
  const who = game[side], foe = game[side === "player" ? "ai" : "player"];
  const card = who.lanes[lane];
  if (!card) return { total: 0, parts: [] };
  const parts = [{ label: "Power", value: card.power }];
  let total = card.power;
  const foeCard = foe.lanes[lane];
  if (foeCard && SUITS[card.suit].beats === foeCard.suit) {
    total += 2; parts.push({ label: `${SUITS[card.suit].name} beats ${SUITS[foeCard.suit].name}`, value: 2 });
  }
  const mine = who.lanes.filter(Boolean);
  const suitCount = mine.filter(c => c.suit === card.suit).length;
  if (suitCount >= 2) { total += 1; parts.push({ label: "Kindred pair", value: 1 }); }
  if (mine.length === 3 && new Set(mine.map(c => c.suit)).size === 3) {
    total += 1; parts.push({ label: "Prism trio", value: 1 });
  }
  const valueCount = mine.filter(c => c.power === card.power).length;
  if (valueCount >= 2) { total += 1; parts.push({ label: "Twin values", value: 1 }); }
  if (card.kw === "spark" && mine.length === 1) {
    total += 2; parts.push({ label: "Spark, alone", value: 2 });
  }
  return { total, parts };
}

// Resolve all three lanes. Mutates life totals; returns a clash report.
export function resolveClash(game) {
  const report = { lanes: [], playerDamage: 0, aiDamage: 0 };
  for (let lane = 0; lane < LANES; lane++) {
    const p = lanePower(game, "player", lane);
    const a = lanePower(game, "ai", lane);
    const pCard = game.player.lanes[lane], aCard = game.ai.lanes[lane];
    let toPlayer = 0, toAi = 0, note = "";
    if (p.total > a.total) {
      toAi = p.total - a.total;
      if (aCard && aCard.kw === "ward") { toAi = Math.max(0, toAi - 2); note = "Ward blocked 2"; }
      if (pCard && pCard.kw === "drain" && toAi > 0) {
        game.player.life = Math.min(game.player.maxLife, game.player.life + toAi);
        note = (note ? note + " · " : "") + `Drain healed ${toAi}`;
      }
      game.player.lanesWon++;
    } else if (a.total > p.total) {
      toPlayer = a.total - p.total;
      if (pCard && pCard.kw === "ward") { toPlayer = Math.max(0, toPlayer - 2); note = "Ward blocked 2"; }
      if (aCard && aCard.kw === "drain" && toPlayer > 0) {
        game.ai.life = Math.min(game.ai.maxLife, game.ai.life + toPlayer);
        note = (note ? note + " · " : "") + `Drain healed ${toPlayer}`;
      }
      game.ai.lanesWon++;
    } else if (pCard && aCard) {
      note = "Dead even — no damage";
    }
    report.lanes.push({ lane, pPower: p.total, aPower: a.total, toPlayer, toAi, note });
    report.playerDamage += toPlayer;
    report.aiDamage += toAi;
  }
  game.player.life -= report.playerDamage;
  game.ai.life -= report.aiDamage;
  game.player.damageDealt += report.aiDamage;
  game.ai.damageDealt += report.playerDamage;
  game.lastClash = report;
  return report;
}

// After a clash: bank unspent energy (max 2), discard lane cards, draw up, advance.
export function endRound(game) {
  for (const side of [game.player, game.ai]) {
    side.carry = Math.min(2, side.energy);
    for (const c of side.lanes) if (c) side.discard.push(c);
    side.lanes = [null, null, null];
  }
  const pDead = game.player.life <= 0, aDead = game.ai.life <= 0;
  if (pDead || aDead || game.round >= MAX_ROUND) {
    game.phase = "over";
    game.winner = pDead && aDead
      ? (game.player.life === game.ai.life ? "draw" : game.player.life > game.ai.life ? "player" : "ai")
      : aDead ? "player" : pDead ? "ai"
      : game.player.life === game.ai.life ? "draw"
      : game.player.life > game.ai.life ? "player" : "ai";
    return game.winner;
  }
  game.round++;
  draw(game.player, 2); draw(game.ai, 2);
  startRound(game);
  return null;
}

export function comboHints(who) {
  const mine = who.lanes.filter(Boolean);
  const hints = [];
  const suits = {};
  for (const c of mine) suits[c.suit] = (suits[c.suit] || 0) + 1;
  for (const [s, n] of Object.entries(suits)) if (n >= 2) hints.push(`Kindred ${SUITS[s].name} +1 each`);
  if (mine.length === 3 && new Set(mine.map(c => c.suit)).size === 3) hints.push("Prism trio +1 each");
  const vals = {};
  for (const c of mine) vals[c.power] = (vals[c.power] || 0) + 1;
  if (Object.values(vals).some(n => n >= 2)) hints.push("Twin values +1 each");
  return hints;
}
