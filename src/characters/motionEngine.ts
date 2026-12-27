// Deterministic Anti-Statue & Anti-Robotic Biomechanical Motion Engine
// 100% driven by Remotion `frame` (NO useFrame, zero render flicker).
// Implements 12 Principles of Animation:
// - Anticipation -> Fast Exponential Acceleration -> Snappy Overshoot & Settle
// - Continuous Living Layer (breathing, weight shift, micro-saccades, irregular blinks)
// - Overlapping Action (delayed phase for head, elbows, hands, hair, jacket/props)
// - Real bipedal walk/sprint cycles grounded precisely at y = 0

export const FPS = 30;

export const clamp = (v: number, min: number, max: number) =>
  Math.max(min, Math.min(max, v));

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export const smoothstep = (edge0: number, edge1: number, x: number) => {
  const t = clamp((x - edge0) / (edge1 - edge0 || 1), 0, 1);
  return t * t * (3 - 2 * t);
};

// Snappy exponential ease-out with optional subtle organic overshoot
export function snappyEase(
  frame: number,
  startFrame: number,
  durFrames: number,
  overshoot = 0.08
): number {
  const t = clamp((frame - startFrame) / Math.max(1, durFrames), 0, 1);
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  // Fast acceleration + crisp exponential deceleration + organic spring overshoot
  const expOut = 1 - Math.pow(2, -9.5 * t);
  const bounce =
    overshoot *
    Math.sin(t * Math.PI * 1.65) *
    Math.pow(1 - t, 1.8) *
    (t > 0.25 ? 1 : t * 4);
  return expOut + bounce;
}

// Anticipation -> Snappy Action -> Settle curve (returns 0 -> -antic -> 1+over -> 1)
export function actionCurve(
  frame: number,
  startFrame: number,
  durFrames: number,
  anticipation = 0.14,
  overshoot = 0.12
): number {
  const t = clamp((frame - startFrame) / Math.max(1, durFrames), 0, 1);
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  if (t < 0.2) {
    // Crisp 20% anticipation pullback
    const p = t / 0.2;
    return -anticipation * Math.sin(p * Math.PI);
  }
  const u = (t - 0.2) / 0.8;
  const expOut = 1 - Math.pow(2, -10 * u);
  const over = overshoot * Math.sin(u * Math.PI * 1.4) * Math.pow(1 - u, 1.5);
  return expOut + over;
}

// Smoothly blend between timed keyframes with snappy easing
export function keyframeBlend(
  frame: number,
  keys: Array<[number, number]>,
  overshoot = 0.04
): number {
  if (keys.length === 0) return 0;
  if (frame <= keys[0][0]) return keys[0][1];
  for (let i = 0; i < keys.length - 1; i++) {
    const [f0, v0] = keys[i];
    const [f1, v1] = keys[i + 1];
    if (frame >= f0 && frame <= f1) {
      const t = snappyEase(frame, f0, f1 - f0, overshoot);
      return lerp(v0, v1, t);
    }
  }
  return keys[keys.length - 1][1];
}

// Non-uniform natural blinking (returns 0 = open, 1 = fully closed)
export function organicBlink(frame: number, seed = 11): number {
  const cycle = 95 + (seed % 37);
  const shifted = frame + seed * 19;
  const idx = Math.floor(shifted / cycle);
  const local = shifted % cycle;
  // Deterministic jitter per blink cycle so blinks never feel robotic
  const blinkAt = 34 + (((idx * 73 + seed * 17) % 41) + 41) % 41;
  const dt = local - blinkAt;
  if (dt >= 0 && dt <= 6) {
    // 2 frames fast shut, 4 frames smooth open
    return dt < 2 ? dt / 2 : 1 - (dt - 2) / 4;
  }
  // Occasional rapid double-blink for extra life
  if (idx % 4 === 2 && dt >= 10 && dt <= 15) {
    const d2 = dt - 10;
    return d2 < 2 ? d2 / 2 : 1 - (d2 - 2) / 3;
  }
  return 0;
}

// Continuous living micro-motion layer (NEVER frozen like a statue!)
export interface LivingMotion {
  breath: number; // chest/torso expansion [-1..1]
  squashY: number; // organic squash-and-stretch factor around 1.0
  squashXZ: number; // inverse volume-preserving squash factor
  swayX: number; // subtle weight shift on hips
  swayRotZ: number; // subtle upper body tilt
  headBob: number; // micro head nod following breath + lag
  headTurnMicro: number; // lively micro-curiosity turn
  eyeSaccadeX: number; // rapid natural eye dart
  eyeSaccadeY: number;
  blink: number; // 0 open .. 1 closed
  shoulderLift: number;
  tremble: number; // subtle tremor for crying/elderly hands
}

export function computeLivingMotion(
  frame: number,
  seed = 1,
  energy = 1.0,
  isElderly = false,
  isCrying = false
): LivingMotion {
  const t = frame / FPS;
  const breathRate = isCrying ? 4.4 : isElderly ? 2.1 : 2.65;
  // Asymmetric breathing wave (inhale slightly quicker than exhale)
  const breath =
    Math.sin(t * breathRate + seed) * 0.72 +
    Math.sin(t * breathRate * 2.0 + seed * 1.4) * 0.22;

  // Lagged phase for overlapping action (head follows torso 2.5 frames behind)
  const tLag = (frame - 2.5) / FPS;
  const breathLag = Math.sin(tLag * breathRate + seed);

  // Organic weight shift between feet
  const shiftRate = isElderly ? 0.75 : 1.15;
  const swayX =
    (Math.sin(t * shiftRate + seed * 2.1) * 0.018 +
      Math.sin(t * shiftRate * 2.3 + seed) * 0.007) *
    energy;
  const swayRotZ =
    (Math.sin(t * shiftRate + seed * 2.1 - 0.35) * 0.032 +
      Math.cos(t * 1.9 + seed) * 0.012) *
    energy;

  // Quick micro-saccades (snappy eye glances every ~1.4-2.2s)
  const sacStep = Math.floor((frame + seed * 13) / 48);
  const sacLocal = (frame + seed * 13) % 48;
  const hashA = Math.sin(sacStep * 127.1 + seed * 311.7) * 43758.5453;
  const hashB = Math.sin(sacStep * 269.5 + seed * 183.3) * 43758.5453;
  const nextHashA = Math.sin((sacStep + 1) * 127.1 + seed * 311.7) * 43758.5453;
  const frac = (x: number) => x - Math.floor(x);
  const prevX = (frac(hashA) - 0.5) * 0.24;
  const nextX = (frac(nextHashA) - 0.5) * 0.24;
  const sacT = snappyEase(sacLocal, 0, 6, 0.05);
  const eyeSaccadeX = lerp(prevX, nextX, sacT) * energy;
  const eyeSaccadeY = (frac(hashB) - 0.5) * 0.14 * energy;

  // Volume-preserving subtle squash & stretch
  const cryingSob = isCrying ? Math.pow(Math.max(0, Math.sin(t * 5.8 + seed)), 3) * 0.045 : 0;
  const squashY = 1 + breath * 0.018 * energy - cryingSob;
  const squashXZ = 1 / Math.sqrt(Math.max(0.85, squashY));

  const tremble = isCrying
    ? Math.sin(t * 28 + seed) * 0.016
    : isElderly
      ? Math.sin(t * 14 + seed) * 0.0045
      : 0;

  return {
    breath,
    squashY,
    squashXZ,
    swayX,
    swayRotZ,
    headBob: breathLag * 0.035 * energy + cryingSob * 1.4,
    headTurnMicro: Math.sin(t * 1.4 + seed * 3.1) * 0.055 * energy,
    eyeSaccadeX,
    eyeSaccadeY,
    blink: organicBlink(frame, seed),
    shoulderLift: breath * 0.014 * energy + cryingSob * 0.65,
    tremble,
  };
}

// Fast speech articulation (syllable-driven mouth openness 0..1)
export function speechMouth(frame: number, startFrame: number, endFrame: number, seed = 1): number {
  if (frame < startFrame - 1 || frame > endFrame) return 0;
  const fadeIn = smoothstep(startFrame - 1, startFrame + 2, frame);
  const fadeOut = 1 - smoothstep(endFrame - 3, endFrame, frame);
  const t = (frame - startFrame) / FPS;
  // Rapid natural Indonesian syllable cadence (~4.5-6 syllables/sec)
  const syl =
    0.5 +
    0.35 * Math.sin(t * 24 + seed) +
    0.25 * Math.sin(t * 37 + seed * 2.1) +
    0.15 * Math.cos(t * 15 + seed * 0.7);
  return clamp(syl, 0.08, 1.0) * fadeIn * fadeOut;
}

// Bipedal walk / run gait (grounded feet, lively bounce, arm counter-swing)
export interface GaitPose {
  leftFoot: [number, number, number];
  rightFoot: [number, number, number];
  leftKneeHint: [number, number, number];
  rightKneeHint: [number, number, number];
  hipBobY: number;
  hipRollZ: number;
  torsoTwistY: number;
  torsoLeanX: number;
  armSwingL: number;
  armSwingR: number;
}

export function computeGait(
  frame: number,
  activeWeight: number, // 0 = standing, 1 = full locomotion
  isRunning = false,
  cadence = 1.0,
  hipHalfW = 0.11,
  legLen = 0.56
): GaitPose {
  const t = (frame / FPS) * (isRunning ? 10.5 : 6.4) * cadence;
  const strideZ = (isRunning ? 0.34 : 0.20) * activeWeight;
  const liftY = (isRunning ? 0.16 : 0.085) * activeWeight;

  const phaseL = t;
  const phaseR = t + Math.PI;

  const footLZ = Math.sin(phaseL) * strideZ;
  const footLY = Math.max(0, Math.cos(phaseL)) * liftY;
  const footRZ = Math.sin(phaseR) * strideZ;
  const footRY = Math.max(0, Math.cos(phaseR)) * liftY;

  // Double-frequency hip bounce + squash on foot contact
  const hipBobY = (Math.abs(Math.sin(phaseL)) * (isRunning ? 0.065 : 0.028) - (isRunning ? 0.03 : 0.01)) * activeWeight;
  const hipRollZ = Math.sin(phaseL) * (isRunning ? 0.09 : 0.05) * activeWeight;
  const torsoTwistY = Math.sin(phaseL) * (isRunning ? 0.24 : 0.12) * activeWeight;
  const torsoLeanX = (isRunning ? 0.32 : 0.09) * activeWeight;

  return {
    leftFoot: [-hipHalfW, footLY, footLZ],
    rightFoot: [hipHalfW, footRY, footRZ],
    leftKneeHint: [-hipHalfW, legLen * 0.52 + footLY * 0.5, footLZ * 0.5 + 0.14 * activeWeight],
    rightKneeHint: [hipHalfW, legLen * 0.52 + footRY * 0.5, footRZ * 0.5 + 0.14 * activeWeight],
    hipBobY,
    hipRollZ,
    torsoTwistY,
    torsoLeanX,
    armSwingL: Math.sin(phaseR) * (isRunning ? 0.85 : 0.42) * activeWeight,
    armSwingR: Math.sin(phaseL) * (isRunning ? 0.85 : 0.42) * activeWeight,
  };
}
