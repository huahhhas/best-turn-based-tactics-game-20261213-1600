// Embergrid Command — WebAudio synth: a low ember drone under plucked
// strings, plus one short voice per game event. No audio files, ever.

let ctx = null;
let master = null;
let muted = false;
let musicTimer = null;
let chordStep = 0;

// D minor-ish ember chords, frequencies in Hz.
const CHORDS = [
  [146.83, 220.0, 293.66, 349.23],
  [130.81, 196.0, 261.63, 329.63],
  [174.61, 261.63, 349.23, 440.0],
  [164.81, 246.94, 329.63, 392.0],
];

export function audioReady() {
  return !!ctx;
}

export function isMuted() {
  return muted;
}

export function toggleMute() {
  muted = !muted;
  if (master) master.gain.value = muted ? 0 : 0.5;
  return muted;
}

export function ensureAudio() {
  if (ctx) {
    if (ctx.state === 'suspended') ctx.resume();
    return;
  }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 0.5;
  master.connect(ctx.destination);
  startMusic();
}

function tone(freq, dur, type, gain, slideTo) {
  if (!ctx) return;
  const t = ctx.currentTime;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g).connect(master);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

function noiseBurst(dur, gain, filterFreq) {
  if (!ctx) return;
  const t = ctx.currentTime;
  const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = filterFreq;
  const g = ctx.createGain();
  g.gain.value = gain;
  src.connect(filter).connect(g).connect(master);
  src.start(t);
}

function startMusic() {
  if (musicTimer) return;
  const playChord = () => {
    if (!ctx) return;
    const chord = CHORDS[chordStep % CHORDS.length];
    chordStep++;
    tone(chord[0] / 2, 3.4, 'sine', 0.10);
    chord.forEach((f, i) => {
      setTimeout(() => tone(f, 1.6, 'triangle', 0.035), i * 420);
    });
  };
  playChord();
  musicTimer = setInterval(playChord, 3400);
}

export function sfx(name) {
  if (!ctx || muted) return;
  switch (name) {
    case 'select': tone(660, 0.08, 'triangle', 0.08); break;
    case 'move': noiseBurst(0.12, 0.05, 900); tone(220, 0.1, 'sine', 0.04, 180); break;
    case 'sword': noiseBurst(0.16, 0.14, 3200); tone(1180, 0.14, 'sawtooth', 0.03, 420); break;
    case 'bow': tone(340, 0.18, 'triangle', 0.09, 980); break;
    case 'fire': noiseBurst(0.4, 0.16, 700); tone(140, 0.35, 'sawtooth', 0.05, 70); break;
    case 'hit': tone(180, 0.16, 'square', 0.10, 90); noiseBurst(0.1, 0.1, 1400); break;
    case 'crit': tone(880, 0.22, 'square', 0.09, 1320); noiseBurst(0.2, 0.14, 2400); break;
    case 'miss': tone(520, 0.16, 'sine', 0.06, 260); break;
    case 'heal': [523.25, 659.25, 783.99].forEach((f, i) =>
      setTimeout(() => tone(f, 0.3, 'sine', 0.07), i * 90)); break;
    case 'death': tone(320, 0.5, 'triangle', 0.11, 60); noiseBurst(0.35, 0.08, 500); break;
    case 'stun': tone(240, 0.25, 'square', 0.07, 240); break;
    case 'turn': tone(440, 0.14, 'triangle', 0.08); setTimeout(() => tone(587, 0.18, 'triangle', 0.08), 120); break;
    case 'enemyTurn': tone(233, 0.2, 'triangle', 0.09); setTimeout(() => tone(174, 0.26, 'triangle', 0.09), 140); break;
    case 'victory': [392, 523.25, 659.25, 783.99].forEach((f, i) =>
      setTimeout(() => tone(f, 0.5, 'triangle', 0.1), i * 160)); break;
    case 'defeat': [329.63, 261.63, 196, 146.83].forEach((f, i) =>
      setTimeout(() => tone(f, 0.55, 'triangle', 0.1), i * 200)); break;
    case 'chain':
      // Crackling lightning: three descending zaps, one per arc jump.
      [1560, 1180, 880].forEach((f, i) =>
        setTimeout(() => { tone(f, 0.16, 'sawtooth', 0.055, f * 0.4); noiseBurst(0.12, 0.09, 4200); }, i * 190));
      break;
    case 'guard': tone(330, 0.16, 'triangle', 0.09); setTimeout(() => tone(495, 0.2, 'triangle', 0.08), 90); break;
    case 'pulse': tone(82, 0.55, 'sine', 0.16, 48); noiseBurst(0.4, 0.1, 420); break;
    case 'click': tone(520, 0.05, 'triangle', 0.05); break;
    case 'error': tone(160, 0.14, 'square', 0.06, 130); break;
    default: break;
  }
}
