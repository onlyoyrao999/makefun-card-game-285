// ai.js — the Lantern Keeper: enumerates legal commitments and scores each by
// expected clash damage, suit counters and combo value. When it commits first
// it spreads pressure; when it commits second it counters what it can see.

import { LANES, lanePower, DIFFICULTY } from "./engine.js";

// Score a hypothetical AI board against the player's current board.
function scoreBoard(game, aiLanes) {
  const saved = game.ai.lanes;
  game.ai.lanes = aiLanes;
  let score = 0;
  for (let lane = 0; lane < LANES; lane++) {
    const a = lanePower(game, "ai", lane).total;
    const p = lanePower(game, "player", lane).total;
    const diff = a - p;
    // Damage dealt is worth more than damage prevented once ahead on life.
    score += diff > 0 ? diff * 1.15 : diff * 0.95;
    if (a > 0 && p === 0) score += 0.6;        // an unanswered lane pressures life
    if (a === 0 && p > 0) score -= 0.4;        // conceding a lane entirely
    const card = aiLanes[lane];
    if (card && card.kw === "ward" && diff < 0) score += 1.2;
    if (card && card.kw === "drain" && diff > 0) score += Math.min(diff, 4) * 0.35;
  }
  game.ai.lanes = saved;
  return score;
}

// All ways to pick up to 3 cards from hand and assign them to lanes within energy.
function* commitments(hand, energy) {
  const lanes = [null, null, null];
  function* rec(lane, budget, used) {
    if (lane === LANES) { yield lanes.slice(); return; }
    yield* rec(lane + 1, budget, used); // leave this lane empty
    for (let i = 0; i < hand.length; i++) {
      if (used.has(i) || hand[i].cost > budget) continue;
      lanes[lane] = hand[i]; used.add(i);
      yield* rec(lane + 1, budget - hand[i].cost, used);
      lanes[lane] = null; used.delete(i);
    }
  }
  yield* rec(0, energy, new Set());
}

// Choose the Keeper's commitment: list of {cardUid, lane} in play order.
export function chooseAiPlays(game, rng = Math.random) {
  const ai = game.ai;
  const diff = DIFFICULTY[game.difficulty] || DIFFICULTY.sharp;
  const goingFirst = game.first === "ai";
  const scored = [];
  for (const lanes of commitments(ai.hand, ai.energy)) {
    const spent = lanes.filter(Boolean).reduce((s, c) => s + c.cost, 0);
    let score = scoreBoard(game, lanes);
    score += Math.min(2, ai.energy - spent) * 0.25;      // banked energy keeps value
    score -= spent * 0.06;                               // prefer efficient lines
    if (goingFirst) {
      // No counters to read yet: value raw pressure and suit diversity (harder to counter).
      const suits = new Set(lanes.filter(Boolean).map(c => c.suit));
      score += suits.size * 0.35;
      score += lanes.filter(Boolean).length * 0.3;
    }
    // Lethal awareness: push hard when the player is nearly out of lanterns.
    if (game.player.life <= 8) score += Math.max(0, score) * 0.4;
    scored.push({ lanes, score });
  }
  scored.sort((x, y) => y.score - x.score);
  let pick = scored[0];
  if (scored.length > 4 && rng() < diff.blunder) {
    pick = scored[1 + Math.floor(rng() * Math.min(6, scored.length - 1))];
  }
  const plays = [];
  pick.lanes.forEach((card, lane) => { if (card) plays.push({ cardUid: card.uid, lane }); });
  return plays;
}

// A one-line read of the Keeper's intent, shown so its choices can be countered.
export function aiIntent(game) {
  const lanes = game.ai.lanes;
  const filled = lanes.filter(Boolean);
  if (!filled.length) return "The Keeper holds its lanterns close…";
  const suits = [...new Set(filled.map(c => c.suit))];
  if (suits.length === 1 && filled.length > 1) return `The Keeper leans hard on ${suits[0]} — counter that suit.`;
  const big = filled.reduce((m, c) => (c.power > m.power ? c : m), filled[0]);
  const laneName = ["left", "centre", "right"][lanes.indexOf(big)];
  return `The Keeper's weight sits ${laneName} (${big.name}, ${big.power}).`;
}
