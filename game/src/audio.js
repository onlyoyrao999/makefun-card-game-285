// audio.js — tiny WebAudio synth: card snaps, clash thuds and win/loss stingers.
// No audio files; everything is oscillators and filtered noise, created on first input.

let ctx = null;
let muted = false;

export function setMuted(value) { muted = value; return muted; }
export function isMuted() { return muted; }

function ensure() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === "suspended") ctx.resume();
  return ctx;
}

function tone(freq, dur, type = "sine", gain = 0.16, when = 0, slideTo = null) {
  const ac = ensure(); if (!ac || muted) return;
  const t = ac.currentTime + when;
  const osc = ac.createOscillator(), g = ac.createGain();
  osc.type = type; osc.frequency.setValueAtTime(freq, t);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(gain, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g).connect(ac.destination);
  osc.start(t); osc.stop(t + dur + 0.05);
}

function noise(dur, gain = 0.12, when = 0, freq = 1400) {
  const ac = ensure(); if (!ac || muted) return;
  const t = ac.currentTime + when;
  const len = Math.floor(ac.sampleRate * dur);
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ac.createBufferSource(); src.buffer = buf;
  const filter = ac.createBiquadFilter(); filter.type = "bandpass"; filter.frequency.value = freq;
  const g = ac.createGain(); g.gain.value = gain;
  src.connect(filter).connect(g).connect(ac.destination);
  src.start(t);
}

export const sfx = {
  deal()  { noise(0.09, 0.10, 0, 2200); },
  pick()  { tone(660, 0.07, "triangle", 0.08); },
  play()  { noise(0.07, 0.16, 0, 900); tone(196, 0.12, "triangle", 0.14); },
  cycle() { noise(0.12, 0.10, 0, 1600); tone(440, 0.1, "sine", 0.07, 0, 587); },
  clash() { noise(0.22, 0.22, 0, 420); tone(82, 0.3, "sine", 0.24, 0, 55); },
  hurt()  { tone(220, 0.22, "sawtooth", 0.08, 0, 147); },
  heal()  { tone(523, 0.16, "sine", 0.09); tone(784, 0.22, "sine", 0.09, 0.09); },
  deny()  { tone(160, 0.12, "square", 0.05); },
  turn()  { tone(392, 0.1, "triangle", 0.09); tone(523, 0.14, "triangle", 0.09, 0.08); },
  win()   { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.34, "triangle", 0.14, i * 0.13)); },
  loss()  { [392, 330, 262, 196].forEach((f, i) => tone(f, 0.4, "triangle", 0.13, i * 0.16)); },
};
