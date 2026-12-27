// Procedural Cinematic Audio & Foley Generator for "Untuk Bagas" (Ep 1 & Ep 2)
// Synthesizes 44.1kHz 16-bit Stereo WAV files strictly synchronized to the 60s script & Director Notes:
// - Recurring motifs: Tudung saji bamboo thump & creaking wooden door (derit pintu)
// - Exact 2-second dramatic silences before "Bukan" (Ep 2 26-28s) and "Tadi sore" (Ep 2 54.5-56.5s)
// - Total silence after "AKU BUKAN BAGAS!" + single crayon rolling & falling (Ep 1 30.8-35.8s)
// - Heavy rain, motorbike horn + Doppler pass, glass shattering, emotional Indonesian drama piano score

import fs from 'node:fs';
import path from 'node:path';

const SR = 44100;
const DURATION = 60.0;
const TOTAL_SAMPLES = Math.floor(SR * DURATION);

function createBuffer() {
  return {
    L: new Float32Array(TOTAL_SAMPLES),
    R: new Float32Array(TOTAL_SAMPLES),
  };
}

// Deterministic pseudo-random for reproducible noise
function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return (s / 0xffffffff) * 2 - 1;
  };
}

function addSample(buf, idx, valL, valR = valL) {
  if (idx >= 0 && idx < TOTAL_SAMPLES) {
    buf.L[idx] += valL;
    buf.R[idx] += valR;
  }
}

// Soft felt piano note with harmonics and warm decay
function addPianoNote(buf, startSec, freq, durSec, amp = 0.14, pan = 0) {
  const start = Math.floor(startSec * SR);
  const len = Math.floor(durSec * SR);
  const gL = amp * (1 - Math.max(0, pan));
  const gR = amp * (1 - Math.max(0, -pan));
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const attack = Math.min(1, t / 0.018);
    const env = attack * Math.exp(-t * (2.6 / Math.max(0.6, durSec)));
    const s =
      Math.sin(2 * Math.PI * freq * t) * 0.68 +
      Math.sin(2 * Math.PI * freq * 2.0 * t) * 0.22 * Math.exp(-t * 2.2) +
      Math.sin(2 * Math.PI * freq * 3.0 * t) * 0.08 * Math.exp(-t * 4.5) +
      Math.sin(2 * Math.PI * freq * 0.5 * t) * 0.06;
    addSample(buf, start + i, s * env * gL, s * env * gR);
  }
}

// Warm sustained string pad chord
function addWarmPad(buf, startSec, freqs, durSec, amp = 0.06, fadeIn = 0.8, fadeOut = 1.2) {
  const start = Math.floor(startSec * SR);
  const len = Math.floor(durSec * SR);
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const envIn = Math.min(1, t / fadeIn);
    const envOut = Math.min(1, (durSec - t) / fadeOut);
    const env = envIn * envOut * envIn;
    let sumL = 0;
    let sumR = 0;
    for (let f = 0; f < freqs.length; f++) {
      const fr = freqs[f];
      const detune = 1 + (f % 2 === 0 ? 0.0025 : -0.0025);
      const vib = Math.sin(2 * Math.PI * 4.2 * t + f) * 0.002;
      const v1 = Math.sin(2 * Math.PI * fr * (1 + vib) * t);
      const v2 = Math.sin(2 * Math.PI * fr * detune * t);
      sumL += (v1 * 0.65 + v2 * 0.35);
      sumR += (v2 * 0.65 + v1 * 0.35);
    }
    const norm = (amp / freqs.length) * env;
    addSample(buf, start + i, sumL * norm, sumR * norm);
  }
}

// MOTIF 1: Tudung Saji woven bamboo clatter / lift-settle
function addTudungSaji(buf, startSec, amp = 0.32, isLift = false) {
  const rng = makeRng(Math.floor(startSec * 1000) + 17);
  const start = Math.floor(startSec * SR);
  const dur = isLift ? 0.65 : 0.45;
  const len = Math.floor(dur * SR);
  let lp = 0;
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const n = rng();
    lp = lp * 0.82 + n * 0.18;
    // Hollow woven bamboo resonance + rim tap
    const tap1 = Math.exp(-t * 28) * Math.sin(2 * Math.PI * (isLift ? 210 : 165) * t);
    const tap2 = t > 0.09 ? Math.exp(-(t - 0.09) * 35) * Math.sin(2 * Math.PI * 240 * (t - 0.09)) * 0.55 : 0;
    const scrape = Math.sin(Math.PI * Math.min(1, t / dur)) * lp * (isLift ? 0.55 : 0.30);
    const val = (tap1 * 0.55 + tap2 + scrape) * amp;
    addSample(buf, start + i, val * 0.95, val * 1.05);
  }
}

// MOTIF 2: Creaking Wooden Door (Derit Pintu Kayu)
function addDoorCreak(buf, startSec, durSec = 1.6, amp = 0.28, eerie = false) {
  const start = Math.floor(startSec * SR);
  const len = Math.floor(durSec * SR);
  let phase = 0;
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const p = t / durSec;
    const env = Math.sin(Math.PI * p) ** 0.7;
    // Stick-slip wooden hinge frequency wobble
    const baseFreq = eerie ? 195 + Math.sin(p * 7.5) * 48 - p * 45 : 260 + Math.sin(p * 11) * 75 + p * 60;
    const pulseRate = eerie ? 18 + Math.sin(p * 5) * 6 : 32 + p * 18;
    const stickSlip = 0.45 + 0.55 * Math.pow(Math.max(0, Math.sin(2 * Math.PI * pulseRate * t)), 2);
    phase += (2 * Math.PI * baseFreq) / SR;
    const harmonic =
      Math.sin(phase) * 0.55 +
      Math.sin(phase * 2.03) * 0.28 +
      Math.sin(phase * 3.92) * 0.14;
    const val = harmonic * stickSlip * env * amp;
    addSample(buf, start + i, val * 0.85, val * 1.15);
  }
}

// Ceramic plate gentle clink onto wooden table
function addPlateClink(buf, startSec, amp = 0.22) {
  const start = Math.floor(startSec * SR);
  const len = Math.floor(0.5 * SR);
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const ceramic =
      (Math.sin(2 * Math.PI * 1940 * t) * 0.5 +
        Math.sin(2 * Math.PI * 3180 * t) * 0.32 +
        Math.sin(2 * Math.PI * 4620 * t) * 0.18) *
      Math.exp(-t * 16);
    const woodThud = Math.sin(2 * Math.PI * 135 * t) * Math.exp(-t * 32) * 0.65;
    addSample(buf, start + i, (ceramic + woodThud) * amp);
  }
}

// Heavy tropical rainstorm bed
function addRain(buf, startSec, endSec, amp = 0.18, fadeIn = 0.8, fadeOut = 0.8) {
  const rng = makeRng(90210 + Math.floor(startSec * 100));
  const start = Math.floor(startSec * SR);
  const end = Math.min(TOTAL_SAMPLES, Math.floor(endSec * SR));
  let b0 = 0, b1 = 0, b2 = 0;
  let r0 = 0, r1 = 0;
  for (let i = start; i < end; i++) {
    const t = (i - start) / SR;
    const rem = (end - i) / SR;
    const env = Math.min(1, t / Math.max(0.05, fadeIn)) * Math.min(1, rem / Math.max(0.05, fadeOut));
    const wL = rng();
    const wR = rng();
    // Filtered rain hiss + rumble
    b0 = 0.96 * b0 + wL * 0.04;
    b1 = 0.72 * b1 + wL * 0.28;
    b2 = 0.35 * b2 + wL * 0.65;
    r0 = 0.96 * r0 + wR * 0.04;
    r1 = 0.70 * r1 + wR * 0.30;
    const drop = Math.abs(wL) > 0.996 ? Math.sign(wL) * 0.45 : 0;
    const vL = (b0 * 0.9 + (b1 - b0) * 1.1 + (b2 - b1) * 0.45 + drop) * amp * env;
    const vR = (r0 * 0.9 + (r1 - r0) * 1.15 + wR * 0.12) * amp * env;
    addSample(buf, i, vL, vR);
  }
}

// Crayon scribbling strokes
function addCrayonScribble(buf, startSec, count = 12, interval = 0.42, amp = 0.13) {
  const rng = makeRng(4411);
  for (let c = 0; c < count; c++) {
    const s0 = Math.floor((startSec + c * interval) * SR);
    const len = Math.floor(0.24 * SR);
    let lp = 0;
    for (let i = 0; i < len; i++) {
      const t = i / SR;
      const env = Math.sin(Math.PI * (t / 0.24));
      const n = rng();
      lp = lp * 0.65 + n * 0.35;
      const rasp = (n - lp) * env * amp;
      addSample(buf, s0 + i, rasp);
    }
  }
}

// Single crayon rolling across wood and clattering onto tiled floor
function addCrayonRollDrop(buf, startSec, amp = 0.32) {
  const rng = makeRng(7712);
  // Rolling chatter on wooden desk (1.2s)
  const rollStart = Math.floor(startSec * SR);
  const rollLen = Math.floor(1.15 * SR);
  for (let i = 0; i < rollLen; i++) {
    const t = i / SR;
    const speed = 7 + t * 8;
    const bump = Math.pow(Math.max(0, Math.sin(2 * Math.PI * speed * t)), 6);
    const wood = Math.sin(2 * Math.PI * 520 * t) * 0.45 + rng() * 0.25;
    const val = bump * wood * (0.35 + t * 0.4) * amp * 0.55;
    addSample(buf, rollStart + i, val * 0.9, val * 1.1);
  }
  // Drop clatter onto terracotta tile (3 crisp bounces)
  const bounces = [
    { dt: 1.38, a: 1.0, f: 1120 },
    { dt: 1.56, a: 0.55, f: 1280 },
    { dt: 1.69, a: 0.28, f: 1410 },
  ];
  for (const b of bounces) {
    const s = Math.floor((startSec + b.dt) * SR);
    const len = Math.floor(0.14 * SR);
    for (let i = 0; i < len; i++) {
      const t = i / SR;
      const click = (Math.sin(2 * Math.PI * b.f * t) * 0.6 + Math.sin(2 * Math.PI * b.f * 2.3 * t) * 0.4) * Math.exp(-t * 48);
      addSample(buf, s + i, click * b.a * amp);
    }
  }
}

// Table slam for "AKU BUKAN BAGAS!"
function addTableSlam(buf, startSec, amp = 0.55) {
  const rng = makeRng(555);
  const start = Math.floor(startSec * SR);
  const len = Math.floor(0.55 * SR);
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const boom = Math.sin(2 * Math.PI * (92 * Math.exp(-t * 5) + 42) * t) * Math.exp(-t * 10);
    const crack = rng() * Math.exp(-t * 45) * 0.5;
    addSample(buf, start + i, (boom + crack) * amp);
  }
}

// Motorbike engine Doppler pass + long horn (Klakson Panjang)
function addMotorbikeHorn(buf, startSec, durSec = 3.2, amp = 0.34) {
  const start = Math.floor(startSec * SR);
  const len = Math.floor(durSec * SR);
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const p = t / durSec;
    const env = Math.min(1, t / 0.08) * Math.min(1, (durSec - t) / 0.12) * (0.45 + 0.65 * p);
    // Classic Indonesian motorbike dual-tone piercing horn (~415 Hz + 520 Hz)
    const f1 = 415 * (1 + 0.04 * p);
    const f2 = 522 * (1 + 0.04 * p);
    const s =
      Math.tanh(
        (Math.sin(2 * Math.PI * f1 * t) +
          Math.sin(2 * Math.PI * f2 * t) * 0.78 +
          Math.sin(2 * Math.PI * f1 * 3 * t) * 0.32 +
          Math.sin(2 * Math.PI * f2 * 3 * t) * 0.25) *
          1.4
      ) * 0.5;
    addSample(buf, start + i, s * env * amp);
  }
}

function addMotorbikePass(buf, startSec, durSec = 2.6, amp = 0.26) {
  const rng = makeRng(8821);
  const start = Math.floor(startSec * SR);
  const len = Math.floor(durSec * SR);
  let phase = 0;
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const p = t / durSec;
    const peak = Math.exp(-Math.pow((p - 0.45) * 4.2, 2));
    const doppler = 1.18 - 0.38 * (1 / (1 + Math.exp(-(p - 0.45) * 10)));
    const engineHz = 68 * doppler;
    phase += (2 * Math.PI * engineHz) / SR;
    const eng = (Math.sin(phase) * 0.5 + Math.sin(phase * 2) * 0.35 + Math.sin(phase * 3) * 0.2) * peak;
    const splash = rng() * peak * 0.35;
    const pan = (p - 0.45) * 1.8;
    const gL = Math.max(0.15, Math.min(1, 0.7 - pan * 0.5));
    const gR = Math.max(0.15, Math.min(1, 0.7 + pan * 0.5));
    addSample(buf, start + i, (eng + splash) * amp * gL, (eng + splash) * amp * gR);
  }
}

// Running footsteps splashing in rain
function addRunningSteps(buf, startSec, count = 11, stepInterval = 0.34, amp = 0.22) {
  const rng = makeRng(3319);
  for (let k = 0; k < count; k++) {
    const s0 = Math.floor((startSec + k * stepInterval) * SR);
    const len = Math.floor(0.16 * SR);
    const pan = k % 2 === 0 ? -0.25 : 0.25;
    for (let i = 0; i < len; i++) {
      const t = i / SR;
      const thud = Math.sin(2 * Math.PI * 115 * t) * Math.exp(-t * 36) * 0.6;
      const splash = rng() * Math.exp(-t * 24) * 0.55;
      const v = (thud + splash) * amp;
      addSample(buf, s0 + i, v * (1 - pan), v * (1 + pan));
    }
  }
}

// Shattering glass (Ratih menjatuhkan gelas!)
function addGlassShatter(buf, startSec, amp = 0.48) {
  const rng = makeRng(9941);
  const start = Math.floor(startSec * SR);
  const crashLen = Math.floor(1.35 * SR);
  const freqs = [2480, 3120, 3890, 4520, 5380, 6240, 7180, 8450];
  for (let i = 0; i < crashLen; i++) {
    const t = i / SR;
    let sum = 0;
    for (let f = 0; f < freqs.length; f++) {
      sum += Math.sin(2 * Math.PI * freqs[f] * t + f) * Math.exp(-t * (12 + f * 2.2));
    }
    const burst = rng() * Math.exp(-t * 28) * 1.4;
    const val = (sum * 0.16 + burst * 0.45) * amp;
    addSample(buf, start + i, val * 1.05, val * 0.95);
  }
  // Secondary scattering glass tinkles
  for (let k = 0; k < 12; k++) {
    const dt = 0.12 + k * 0.09 + Math.abs(rng()) * 0.05;
    const f = 3200 + Math.abs(rng()) * 4200;
    const s = Math.floor((startSec + dt) * SR);
    const len = Math.floor(0.11 * SR);
    const pan = rng() * 0.7;
    const a = amp * (0.28 * Math.exp(-k * 0.16));
    for (let i = 0; i < len; i++) {
      const t = i / SR;
      const v = Math.sin(2 * Math.PI * f * t) * Math.exp(-t * 36) * a;
      addSample(buf, s + i, v * (1 - Math.max(0, pan)), v * (1 - Math.max(0, -pan)));
    }
  }
}

// Gentle cat meow for Episode 1
function addCatMeow(buf, startSec, amp = 0.18) {
  const start = Math.floor(startSec * SR);
  const dur = 0.55;
  const len = Math.floor(dur * SR);
  let ph = 0;
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    const p = t / dur;
    const freq = 520 + Math.sin(p * Math.PI) * 260 - p * 120;
    ph += (2 * Math.PI * freq) / SR;
    const env = Math.sin(Math.PI * p) ** 1.1;
    const v = (Math.sin(ph) * 0.65 + Math.sin(ph * 2) * 0.25 + Math.sin(ph * 3) * 0.1) * env * amp;
    addSample(buf, start + i, v * 0.9, v * 1.1);
  }
}

function writeWav(filePath, buf) {
  const numChannels = 2;
  const bytesPerSample = 2;
  const dataSize = TOTAL_SAMPLES * numChannels * bytesPerSample;
  const out = Buffer.alloc(44 + dataSize);

  out.write('RIFF', 0);
  out.writeUInt32LE(36 + dataSize, 4);
  out.write('WAVE', 8);
  out.write('fmt ', 12);
  out.writeUInt32LE(16, 16);
  out.writeUInt16LE(1, 20);
  out.writeUInt16LE(numChannels, 22);
  out.writeUInt32LE(SR, 24);
  out.writeUInt32LE(SR * numChannels * bytesPerSample, 28);
  out.writeUInt16LE(numChannels * bytesPerSample, 32);
  out.writeUInt16LE(16, 34);
  out.write('data', 36);
  out.writeUInt32LE(dataSize, 40);

  let offset = 44;
  for (let i = 0; i < TOTAL_SAMPLES; i++) {
    const sL = Math.max(-1, Math.min(1, Math.tanh(buf.L[i] * 1.15)));
    const sR = Math.max(-1, Math.min(1, Math.tanh(buf.R[i] * 1.15)));
    out.writeInt16LE(Math.round(sL * 32767), offset);
    out.writeInt16LE(Math.round(sR * 32767), offset + 2);
    offset += 4;
  }

  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, out);
  console.log(`[WAV] Written ${filePath} (${(out.length / 1024 / 1024).toFixed(2)} MB)`);
}

// ============================================================
// BUILD EPISODE 1: "Ayamnya Nanti Dingin" (60s)
// ============================================================
function buildEpisode1() {
  const buf = createBuffer();

  // 0:00-0:07 HOOK (Warm golden afternoon)
  addPlateClink(buf, 0.55, 0.28);
  addTudungSaji(buf, 1.85, 0.30, false); // Motif #1
  addWarmPad(buf, 0.2, [146.83, 220.0, 293.66, 369.99], 7.0, 0.075); // Dmaj warm
  addPianoNote(buf, 0.6, 587.33, 2.2, 0.13, -0.2);
  addPianoNote(buf, 1.9, 554.37, 2.2, 0.11, 0.15);
  addPianoNote(buf, 3.1, 440.0, 2.4, 0.12, -0.1);
  addDoorCreak(buf, 4.1, 1.45, 0.32, false); // Motif #2: Pintu berderit

  // 0:07-0:20 Bukan Bagas
  addWarmPad(buf, 7.2, [146.83, 220.0, 329.63], 12.2, 0.065);
  const ep1Melody = [
    [7.4, 440.0], [8.6, 493.88], [10.0, 369.99], [11.6, 329.63],
    [13.4, 293.66], [15.0, 369.99], [16.5, 329.63], [18.2, 293.66],
  ];
  for (const [t, f] of ep1Melody) addPianoNote(buf, t, f, 2.0, 0.11, 0.1);
  addCatMeow(buf, 15.8, 0.22); // Dimas diam-diam beri ayam ke kucing

  // 0:20-0:36 Ledakan (Night, crayon drawing -> slam -> DEAD SILENCE -> crayon rolls & falls)
  addWarmPad(buf, 20.2, [110.0, 164.81, 220.0], 9.2, 0.055); // A minor tension
  addCrayonScribble(buf, 20.6, 14, 0.56, 0.14);
  addPianoNote(buf, 21.0, 329.63, 2.4, 0.09);
  addPianoNote(buf, 24.5, 293.66, 2.4, 0.09);
  addPianoNote(buf, 27.2, 261.63, 2.0, 0.10);
  // 29.4s: "AKU BUKAN BAGAS! Ayah sudah mati!" -> table slam!
  addTableSlam(buf, 29.55, 0.58);
  // 30.8-35.8s: ALL SOUND GONE except single rolling crayon dropping at 32.3s!
  addCrayonRollDrop(buf, 32.3, 0.38);

  // 0:36-0:48 Kabar pertama, sekali lagi (Cold blue heartbreaking solo piano)
  addWarmPad(buf, 36.4, [110.0, 130.81, 164.81, 246.94], 11.4, 0.075, 1.2, 1.0); // Am9 heartbreak
  const cryNotes = [
    [36.8, 329.63], [38.6, 293.66], [40.2, 261.63], [42.0, 246.94],
    [43.8, 220.0], [45.6, 261.63], [46.8, 196.0],
  ];
  for (const [t, f] of cryNotes) addPianoNote(buf, t, f, 2.8, 0.13, -0.15);

  // 0:48-1:00 PENASARAN (Heavy rainstorm, open creaking door, lifted tudung saji, trembling note)
  addRain(buf, 48.0, 59.7, 0.24, 0.9, 0.5);
  addDoorCreak(buf, 49.4, 1.85, 0.34, true); // Motif #2 in storm wind
  addTudungSaji(buf, 53.2, 0.35, true); // Motif #1 tudung saji revealed
  addWarmPad(buf, 48.8, [98.0, 146.83, 185.0, 220.0], 10.6, 0.085, 1.0, 0.5);
  addPianoNote(buf, 54.4, 293.66, 3.2, 0.14);
  addPianoNote(buf, 56.2, 261.63, 3.2, 0.15);
  addPianoNote(buf, 57.9, 220.0, 1.8, 0.16);

  writeWav(path.resolve('public/audio/ep1_soundtrack.wav'), buf);
}

// ============================================================
// BUILD EPISODE 2: "Jemputan" (60s)
// ============================================================
function buildEpisode2() {
  const buf = createBuffer();

  // 0:00-0:07 HOOK: Nek Sumi in heavy rain + blinding headlight + KLAKSON PANJANG -> White flash
  addRain(buf, 0.0, 6.85, 0.26, 0.3, 0.08);
  addMotorbikePass(buf, 2.4, 4.4, 0.28);
  addMotorbikeHorn(buf, 3.65, 3.15, 0.42); // Klakson panjang!

  // 0:07-0:18 Jaket Ayah (10 minutes earlier, urgent rush in rain)
  addRain(buf, 7.2, 18.0, 0.22, 0.4, 0.2);
  addTudungSaji(buf, 7.6, 0.25, true); // Motif #1 recall
  addWarmPad(buf, 7.4, [110.0, 164.81, 220.0], 10.6, 0.07);
  addDoorCreak(buf, 11.4, 0.85, 0.26, false); // Dimas bursts out front door
  addRunningSteps(buf, 12.2, 16, 0.34, 0.26); // Running in rain!
  for (let i = 0; i < 8; i++) {
    addPianoNote(buf, 8.2 + i * 1.15, i % 2 === 0 ? 329.63 : 392.0, 1.1, 0.10);
  }

  // 0:18-0:30 Bagas pulang (Motorbike passes -> Pos Ronda -> EXACT 2s PAUSE at 26.0-28.0s before "Bukan.")
  addRain(buf, 18.0, 46.0, 0.18, 0.2, 1.2); // Rain continues softly under Pos Ronda roof
  addMotorbikePass(buf, 18.1, 2.5, 0.35);
  addWarmPad(buf, 20.5, [146.83, 220.0, 293.66], 5.2, 0.06, 0.8, 0.4); // Fades out cleanly BEFORE 26.0s!
  addPianoNote(buf, 21.8, 440.0, 2.0, 0.11);
  addPianoNote(buf, 23.6, 392.0, 2.0, 0.10);
  // [26.0s - 28.0s]: EXACT 2-SECOND PAUSE (NO music, only quiet rain on genteng!)
  // 28.0s: "Bukan. Kamu Dimas."
  addPianoNote(buf, 28.1, 587.33, 3.2, 0.14);

  // 0:30-0:46 Saat ia ingat (Deep warm emotional embrace & tears)
  addWarmPad(buf, 29.8, [146.83, 220.0, 293.66, 369.99], 16.0, 0.095, 1.2, 1.5); // Warm Dmaj7 embrace
  const hugNotes = [
    [30.5, 587.33], [32.2, 554.37], [33.8, 493.88], [35.4, 440.0],
    [37.2, 369.99], [39.0, 440.0], [40.8, 493.88], [42.6, 369.99], [44.2, 293.66],
  ];
  for (const [t, f] of hugNotes) addPianoNote(buf, t, f, 2.8, 0.14, 0.1);

  // 0:46-1:00 PENASARAN (Home -> Box "Untuk Dimas" -> Glass shatters -> 2s PAUSE at 54.5-56.5s -> "Tadi sore." -> Door creaks!)
  addWarmPad(buf, 46.2, [146.83, 220.0, 261.63], 5.4, 0.06, 0.8, 0.2);
  addPianoNote(buf, 47.0, 440.0, 2.2, 0.11);
  addPianoNote(buf, 49.0, 392.0, 2.0, 0.10);
  // 51.4s: Ratih drops the glass!
  addGlassShatter(buf, 51.4, 0.56);
  // [54.5s - 56.5s]: EXACT 2-SECOND PAUSE before "Tadi sore." (pure hush!)
  // 56.5s: "Tadi sore." + eerie low cello drone + Motif #2 door creaks open slowly!
  addWarmPad(buf, 56.45, [73.42, 110.0, 155.56], 3.3, 0.11, 0.25, 0.35);
  addPianoNote(buf, 56.6, 220.0, 2.6, 0.13);
  addDoorCreak(buf, 57.35, 2.15, 0.38, true); // Motif #2 chilling finale creak

  writeWav(path.resolve('public/audio/ep2_soundtrack.wav'), buf);
}

buildEpisode1();
buildEpisode2();
