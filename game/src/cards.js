// cards.js — the four suits, the card pool and deck building for Lanternfall Duel.
// Original suits: Ember beats Thorn, Thorn beats Star, Star beats Tide, Tide beats Ember.

export const SUITS = {
  ember: { id: "ember", name: "Ember", color: "#ff7a3c", deep: "#8f2d0c", beats: "thorn",
           blurb: "Ember burns Thorn" },
  thorn: { id: "thorn", name: "Thorn", color: "#5fd068", deep: "#14532d", beats: "star",
           blurb: "Thorn snags Star" },
  star:  { id: "star",  name: "Star",  color: "#ffd94d", deep: "#7a5b00", beats: "tide",
           blurb: "Star stills Tide" },
  tide:  { id: "tide",  name: "Tide",  color: "#45c8e8", deep: "#0b4a63", beats: "ember",
           blurb: "Tide douses Ember" },
};

export const KEYWORDS = {
  ward:  { name: "Ward",  text: "Blocks 2 damage here" },
  drain: { name: "Drain", text: "Heal damage dealt" },
  surge: { name: "Surge", text: "Draw a card" },
  spark: { name: "Spark", text: "+2 if it fights alone" },
};

// One named card per suit at each cost tier. power is the clash value printed big.
const POOL = [
  // cost 1 — sparks and scouts
  { name: "Cinder Pup",    suit: "ember", cost: 1, power: 2, kw: "spark" },
  { name: "Bramble Imp",   suit: "thorn", cost: 1, power: 2, kw: "spark" },
  { name: "Comet Moth",    suit: "star",  cost: 1, power: 2, kw: "surge" },
  { name: "Puddle Sprite", suit: "tide",  cost: 1, power: 2, kw: "surge" },
  // cost 2 — steady duelists
  { name: "Coal Dancer",   suit: "ember", cost: 2, power: 4, kw: null },
  { name: "Hedge Knight",  suit: "thorn", cost: 2, power: 3, kw: "ward" },
  { name: "Lantern Page",  suit: "star",  cost: 2, power: 3, kw: "drain" },
  { name: "Reed Archer",   suit: "tide",  cost: 2, power: 4, kw: null },
  // cost 3 — lane anchors
  { name: "Forge Bull",    suit: "ember", cost: 3, power: 6, kw: null },
  { name: "Thorn Matron",  suit: "thorn", cost: 3, power: 5, kw: "ward" },
  { name: "Moon Cartographer", suit: "star", cost: 3, power: 5, kw: "surge" },
  { name: "River Oracle",  suit: "tide",  cost: 3, power: 5, kw: "drain" },
  // cost 4 — heavies
  { name: "Pyre Giant",    suit: "ember", cost: 4, power: 8, kw: null },
  { name: "Oldroot Warden",suit: "thorn", cost: 4, power: 7, kw: "ward" },
  { name: "Nova Herald",   suit: "star",  cost: 4, power: 7, kw: "drain" },
  { name: "Deep Current",  suit: "tide",  cost: 4, power: 8, kw: null },
  // cost 5 — finishers, one copy each
  { name: "The Last Lantern", suit: "ember", cost: 5, power: 11, kw: "drain" },
  { name: "Queen of Brambles",suit: "thorn", cost: 5, power: 10, kw: "ward" },
  { name: "Falling Star",  suit: "star",  cost: 5, power: 11, kw: "spark" },
  { name: "The Ninth Wave",suit: "tide",  cost: 5, power: 11, kw: null },
];

let nextId = 1;
export function makeCard(def) {
  return { uid: nextId++, name: def.name, suit: def.suit, cost: def.cost,
           power: def.power, kw: def.kw };
}

// A 30-card deck: two copies of costs 1-4, one finisher per suit, shuffled.
export function buildDeck(rng) {
  const deck = [];
  for (const def of POOL) {
    deck.push(makeCard(def));
    if (def.cost < 5) deck.push(makeCard(def));
  }
  shuffle(deck, rng);
  return deck;
}

export function shuffle(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// Deterministic RNG for screenshot seeds and reproducible shuffles.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Inline SVG suit marks, drawn by shape and colour so suits read at a glance.
export function suitSvg(suitId, size = 34) {
  const c = SUITS[suitId].color;
  const paths = {
    ember: `<path d="M17 2 C20 9 27 12 27 20 a10 10 0 1 1 -20 0 C7 13 12 10 13 5 c2 3 3 4 4 -3z" fill="${c}"/><path d="M17 14 c2 3 5 4 5 8 a5 5 0 1 1 -10 0 c0-3 3-4 5-8z" fill="#ffe3b3"/>`,
    thorn: `<path d="M17 31 C17 20 17 12 17 4" stroke="${c}" stroke-width="3" fill="none" stroke-linecap="round"/><path d="M17 22 C10 22 6 17 5 10 C12 11 16 15 17 22z" fill="${c}"/><path d="M17 16 C24 16 28 11 29 4 C22 5 18 9 17 16z" fill="${c}" opacity=".75"/>`,
    star:  `<path d="M17 2 L20.5 12.5 L31.5 12.8 L22.8 19.4 L25.8 30 L17 23.6 L8.2 30 L11.2 19.4 L2.5 12.8 L13.5 12.5 Z" fill="${c}"/>`,
    tide:  `<path d="M17 2 C21 10 27 15 27 21 a10 10 0 1 1 -20 0 C7 15 13 10 17 2z" fill="${c}"/><path d="M12 22 a5 5 0 0 0 5 5" stroke="#e6fbff" stroke-width="2.4" fill="none" stroke-linecap="round"/>`,
  };
  return `<svg width="${size}" height="${size}" viewBox="0 0 34 34" aria-hidden="true">${paths[suitId]}</svg>`;
}
