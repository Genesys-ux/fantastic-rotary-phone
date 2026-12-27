// 2D Hand-Inked Billboard Character Renderer with Continuous 360-Degree Rotation View
// + Dedicated 2D Masking-Effect Face Canvas Drawer for Zero-Slicing 3D Bean Head + Blender 3D Hair!
// - Body, detailed outfits (with highlight & shadow!), dynamic calligraphic torso & chin outline,
//   seamless connected arms (zero gap, zero chest pill), ink-dot hands, and grounded legs @ y=975!
// - Hair has ZERO outline (rendered via Blender 4.2 realistic quad-sphere hair GLB!).

import {
  clamp,
  computeGait,
  computeLivingMotion,
} from './motionEngine';
import type { CharacterId, CharacterPose } from './Character25D';

export const CANVAS_W = 600;
export const CANVAS_H = 1000;
export const FOOT_GROUND_Y = 975;

const INK_OUTLINE = '#26172b'; // Dark plum-purple (#201628 - #2f1d28)
const INK_SHADOW = '#1f1426';

export function normalizeAngle(a: number): number {
  let r = (a + Math.PI) % (Math.PI * 2);
  if (r < 0) r += Math.PI * 2;
  return r - Math.PI;
}

export interface HeadAnchor2D {
  canvasX: number;
  canvasY: number;
  headW: number;
  headH: number;
  pxPerMeter: number;
  headPitch: number;
  headYaw: number;
  headRoll: number;
  bounceOffset: number;
}

// ============================================================
// TRUE DYNAMIC CALLIGRAPHIC LINE WEIGHT RIBBON ENGINE
// Thin delicate ink on lit upper edges -> bold heavy plum-purple ink on lower shadow underside!
// ============================================================
function fillDynamicLineWeightOutline(
  ctx: CanvasRenderingContext2D,
  pts: Array<[number, number]>,
  minWidth = 3.8,
  maxWidth = 15.5,
  lightDirX = 0.42,
  lightDirY = -0.90,
  inkColor = INK_OUTLINE,
  skipTopAboveY?: number // Optional: omit outline where realistic zero-outline 3D hair sits!
) {
  const n = pts.length;
  if (n < 3) return;

  let signedArea = 0;
  for (let i = 0; i < n; i++) {
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[(i + 1) % n];
    signedArea += x0 * y1 - x1 * y0;
  }
  const normalSign = signedArea >= 0 ? 1 : -1;

  const outer: Array<[number, number]> = [];
  const inner: Array<[number, number]> = [];

  for (let i = 0; i < n; i++) {
    const prev = pts[(i - 1 + n) % n];
    const curr = pts[i];
    const next = pts[(i + 1) % n];
    let tx = next[0] - prev[0];
    let ty = next[1] - prev[1];
    const len = Math.hypot(tx, ty) || 1;
    tx /= len;
    ty /= len;

    const nx = ty * normalSign;
    const ny = -tx * normalSign;

    const lightDot = nx * lightDirX + ny * lightDirY;
    const shadowFactor = clamp((1 - lightDot) * 0.5, 0, 1);
    let w = minWidth + (maxWidth - minWidth) * Math.pow(shadowFactor, 1.55);

    // Taper smoothly to 0 where zero-outline 3D hair wraps the top crown!
    if (skipTopAboveY !== undefined && curr[1] < skipTopAboveY) {
      const fade = clamp((curr[1] - (skipTopAboveY - 26)) / 26, 0, 1);
      w *= fade;
    }

    outer.push([curr[0] + nx * w * 0.85, curr[1] + ny * w * 0.85]);
    inner.push([curr[0] - nx * w * 0.25, curr[1] - ny * w * 0.25]);
  }

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(outer[0][0], outer[0][1]);
  for (let i = 1; i < n; i++) ctx.lineTo(outer[i][0], outer[i][1]);
  ctx.closePath();

  ctx.moveTo(inner[n - 1][0], inner[n - 1][1]);
  for (let i = n - 2; i >= 0; i--) ctx.lineTo(inner[i][0], inner[i][1]);
  ctx.closePath();

  ctx.fillStyle = inkColor;
  ctx.fill('evenodd');
  ctx.restore();
}

function sampleCubic(
  p0: [number, number],
  p1: [number, number],
  p2: [number, number],
  p3: [number, number],
  steps: number,
  out: Array<[number, number]>
) {
  for (let i = 0; i < steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    out.push([
      u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
      u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1],
    ]);
  }
}

function tracePoly(ctx: CanvasRenderingContext2D, pts: Array<[number, number]>) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();
}

// Draw a curved 2D noodle limb seamlessly rooted into the torso (ZERO floating gap, ZERO chest pill!)
function draw2DLimb(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  cx: number,
  cy: number,
  ex: number,
  ey: number,
  thickness: number,
  innerColor: string,
  highlightColor: string,
  endStyle: 'ink_dot_hand' | 'shoe',
  endRadius: number,
  facingSign: number
) {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Tapered lower-shadow ink weight
  ctx.beginPath();
  ctx.moveTo(sx, sy + 2.5);
  ctx.quadraticCurveTo(cx, cy + 3.8, ex, ey + 2.4);
  ctx.strokeStyle = INK_SHADOW;
  ctx.lineWidth = thickness + 8.0;
  ctx.stroke();

  // Crisp plum outline
  ctx.beginPath();
  ctx.moveTo(sx, sy);
  ctx.quadraticCurveTo(cx, cy, ex, ey);
  ctx.strokeStyle = INK_OUTLINE;
  ctx.lineWidth = thickness + 4.8;
  ctx.stroke();

  // Inner limb color core
  ctx.beginPath();
  ctx.moveTo(sx, sy);
  ctx.quadraticCurveTo(cx, cy, ex, ey);
  ctx.strokeStyle = innerColor;
  ctx.lineWidth = Math.max(3.5, thickness - 3.2);
  ctx.stroke();

  // Subtle lit highlight edge along upper curve
  ctx.beginPath();
  ctx.moveTo(sx, sy - 1.8);
  ctx.quadraticCurveTo(cx, cy - 2.0, ex, ey - 1.6);
  ctx.strokeStyle = highlightColor;
  ctx.lineWidth = Math.max(1.8, thickness * 0.24);
  ctx.stroke();

  if (endStyle === 'ink_dot_hand') {
    ctx.beginPath();
    ctx.arc(ex, ey, endRadius, 0, Math.PI * 2);
    ctx.fillStyle = INK_OUTLINE;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(
      ex + facingSign * endRadius * 0.52,
      ey - endRadius * 0.34,
      endRadius * 0.44,
      0,
      Math.PI * 2
    );
    ctx.fillStyle = INK_OUTLINE;
    ctx.fill();
  } else {
    const shoeW = endRadius * 1.58;
    const shoeH = endRadius * 0.88;
    const toeShift = facingSign * shoeW * 0.36;
    ctx.beginPath();
    ctx.ellipse(ex + toeShift, ey - shoeH * 0.10, shoeW + 1.5, shoeH + 2.5, 0, 0, Math.PI * 2);
    ctx.fillStyle = INK_SHADOW;
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(ex + toeShift, ey - shoeH * 0.16, shoeW, shoeH, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#2d2236';
    ctx.fill();
    ctx.lineWidth = 6.0;
    ctx.strokeStyle = INK_OUTLINE;
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(ex + toeShift * 1.1, ey - shoeH * 0.52, shoeW * 0.42, shoeH * 0.24, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 240, 220, 0.22)';
    ctx.fill();
  }

  ctx.restore();
}

function projectLocal3D(
  lx: number,
  ly: number,
  lz: number,
  relAngle: number,
  originX: number,
  originY: number,
  pxPerMeter: number
): { x: number; y: number; depth: number } {
  const s = Math.sin(relAngle);
  const c = Math.cos(relAngle);
  const camRight = lx * c - lz * s;
  const depth = lx * s + lz * c;
  return {
    x: originX + camRight * pxPerMeter,
    y: originY - ly * pxPerMeter,
    depth,
  };
}

// ============================================================
// DEDICATED 512x512 TRANSPARENT 2D MASKING EFFECT FACE DRAWER
// Wrapped directly onto the front of the 3D unlit white bean skull!
// Zero nose, zero blush, high & close small black oval eyes under flat eyelids,
// deadpan / expressive mouth + animated 2D teardrops!
// ============================================================
export function drawFace2D(
  ctx: CanvasRenderingContext2D,
  id: CharacterId,
  frame = 0,
  pose: CharacterPose = {}
): void {
  const safePose = pose ?? {};
  ctx.clearRect(0, 0, 512, 512);

  const isDimas = id === 'dimas';
  const isNek = id === 'nek_sumi';
  const seed = isDimas ? 7 : isNek ? 23 : 41;
  const expr = safePose.expression ?? 'deadpan';
  const isCrying = expr === 'crying' || (safePose.tearsAmount ?? 0) > 0.2;
  const living = computeLivingMotion(frame, seed, safePose.livingEnergy ?? 1.0, isNek, isCrying);

  const cx = 256;
  const eyeY = 196; // cleanly below the Blender 3D bangs!
  const eyeSpread = 56; // high & close oval eyes!

  const lookX = (safePose.eyeLookX ?? 0) * 18 + living.eyeSaccadeX * 22;
  const lookY = (safePose.eyeLookY ?? 0) * 14 + living.eyeSaccadeY * 14;

  let lidDrop = 0.25;
  let lidTilt = 0;
  let eyeH = 26;
  if (expr === 'warm_smile' || expr === 'relieved_smile') {
    lidDrop = 0.42;
    lidTilt = -0.14;
    eyeH = 22;
  } else if (expr === 'annoyed') {
    lidDrop = 0.46;
    lidTilt = 0.28;
    eyeH = 23;
  } else if (expr === 'angry_shout') {
    lidDrop = 0.36;
    lidTilt = 0.44;
    eyeH = 29;
  } else if (expr === 'shocked') {
    lidDrop = -0.16;
    eyeH = 33;
  } else if (expr === 'crying') {
    lidDrop = 0.44;
    lidTilt = -0.34;
    eyeH = 23;
  } else if (expr === 'vacant_drift') {
    lidDrop = 0.58;
    lidTilt = -0.06;
    eyeH = 20;
  }

  const blink = expr === 'shocked' ? 0 : living.blink;
  const finalEyeH = Math.max(3.5, eyeH * (1 - blink * 0.9));
  const tears = safePose.tearsAmount ?? (expr === 'crying' ? 0.9 : 0);

  for (const sgn of [-1, 1]) {
    const ex = cx + sgn * eyeSpread + lookX;
    const ey = eyeY + lookY;

    ctx.save();
    ctx.translate(ex, ey);

    // Small black oval eye
    ctx.beginPath();
    ctx.ellipse(0, 5, 16, finalEyeH, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#18101e';
    ctx.fill();

    // Crisp flat upper eyelid (correct Y-down angle sign: -sgn!)
    ctx.save();
    ctx.translate(0, -finalEyeH * 0.70 + lidDrop * 18 + blink * 15);
    ctx.rotate(-sgn * lidTilt);
    ctx.beginPath();
    ctx.moveTo(-27, 0);
    ctx.lineTo(27, 0);
    ctx.strokeStyle = INK_OUTLINE;
    ctx.lineWidth = 10.5;
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.restore();

    // Animated 2D glistening teardrops when crying
    if (tears > 0.08) {
      for (let ti = 0; ti < 2; ti++) {
        const dp = (frame * 0.07 + ti * 0.5 + (sgn > 0 ? 0.22 : 0)) % 1;
        const ty = 24 + dp * 112;
        const tr = Math.sin(dp * Math.PI) * 12.5 * tears;
        if (tr > 2) {
          ctx.beginPath();
          ctx.ellipse(sgn * 6, ty, tr * 0.72, tr * 1.25, 0, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(138, 206, 255, 0.94)';
          ctx.fill();
          ctx.lineWidth = 3.6;
          ctx.strokeStyle = '#3b6fa0';
          ctx.stroke();
        }
      }
    }
    ctx.restore();
  }

  // Minimalist deadpan / expressive mouth (STRICTLY NO NOSE, NO BLUSH!)
  const mouthX = cx + lookX * 0.45;
  const mouthY = 286 + lookY * 0.35;
  const mOpen = safePose.mouthOpen ?? 0;

  ctx.save();
  ctx.translate(mouthX, mouthY);
  ctx.strokeStyle = INK_OUTLINE;
  ctx.fillStyle = INK_OUTLINE;
  ctx.lineCap = 'round';

  if (expr === 'angry_shout' || mOpen > 0.28) {
    const mw = expr === 'angry_shout' ? 44 : 24 + mOpen * 16;
    const mh = expr === 'angry_shout' ? 40 : 14 + mOpen * 24;
    ctx.beginPath();
    ctx.ellipse(0, 4, mw, mh, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (expr === 'warm_smile' || expr === 'relieved_smile') {
    ctx.lineWidth = 10.5;
    ctx.beginPath();
    ctx.arc(0, -14, 30, 0.22 * Math.PI, 0.78 * Math.PI);
    ctx.stroke();
  } else if (expr === 'crying') {
    ctx.lineWidth = 10.5;
    const wob = living.tremble * 85;
    ctx.beginPath();
    ctx.arc(0, 28 + wob, 28, 1.22 * Math.PI, 1.78 * Math.PI);
    ctx.stroke();
  } else if (expr === 'shocked') {
    ctx.beginPath();
    ctx.ellipse(0, 4, 17, 22, 0, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.lineWidth = 10.5;
    ctx.beginPath();
    ctx.moveTo(-36, 6);
    ctx.quadraticCurveTo(0, expr === 'annoyed' ? -6 : 0, 36, 6);
    ctx.stroke();
  }
  ctx.restore();
}

export function drawCharacter2D(
  ctx: CanvasRenderingContext2D,
  id: CharacterId,
  frame = 0,
  pose: CharacterPose = {},
  relAngleRaw = 0,
  rimColor = '#ffd499',
  rimStrength = 0.72,
  hide2DArms: { left?: boolean; right?: boolean } = {}
): HeadAnchor2D {
  pose = pose ?? {};
  ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);

  const relAngle = normalizeAngle(relAngleRaw);
  const sinA = Math.sin(relAngle);
  const cosA = Math.cos(relAngle);
  const frontScreenDir = -sinA;

  const isDimas = id === 'dimas';
  const isNek = id === 'nek_sumi';
  const seed = isDimas ? 7 : isNek ? 23 : 41;
  const wearingJacket = Boolean(pose.wearingOjekJacket && isDimas);

  const expr = pose.expression ?? 'deadpan';
  const isCrying = expr === 'crying' || (pose.tearsAmount ?? 0) > 0.2;
  const living = computeLivingMotion(frame, seed, pose.livingEnergy ?? 1.0, isNek, isCrying);
  const livingLag = computeLivingMotion(frame - 2.5, seed, pose.livingEnergy ?? 1.0, isNek, isCrying);

  const pxPerMeter = isDimas ? 640 : isNek ? 565 : 535;
  const headH = isDimas ? 236 : isNek ? 248 : 244;
  const headW = headH / 0.93;
  const limbThick = headW * 0.055;
  const handDotR = limbThick * 0.88;

  const legLenM = isDimas ? 0.44 : isNek ? 0.48 : 0.56;
  const bodyHM = isDimas ? 0.50 : isNek ? 0.58 : 0.64;
  const hipHalfW = isDimas ? 0.088 : isNek ? 0.098 : 0.104;

  const walkW = pose.walkWeight ?? 0;
  const gait = computeGait(
    frame,
    walkW,
    pose.isRunning ?? false,
    pose.walkCadence ?? 1.0,
    hipHalfW,
    legLenM
  );

  const sittingDrop = pose.isSitting ? legLenM * 0.40 : 0;
  const crouchY = pose.crouchY ?? 0;
  const pelvisYM = legLenM - sittingDrop - crouchY + gait.hipBobY;
  const squashY = living.squashY * (pose.squashY ?? 1.0);
  const squashX = 1 / Math.sqrt(Math.max(0.76, squashY));

  const elderlyHunch = isNek ? 0.14 : 0;
  const leanX = elderlyHunch + (pose.torsoLeanX ?? 0) + gait.torsoLeanX + living.breath * 0.025;
  const tiltZ = (pose.torsoTiltZ ?? 0) + living.swayRotZ + gait.hipRollZ;

  // Exact torso contour width at shoulder height (t=0.77) -> shoulders lock right on the edge with ZERO gap!
  const profileSlim = 1 - Math.abs(sinA) * 0.14;
  const baseBotW = (wearingJacket ? 142 : isNek ? 124 : 114) * squashX * profileSlim;
  const baseTopW = (wearingJacket ? 88 : 72) * squashX * profileSlim;
  const torsoWidthAtShoulderPx = baseBotW * 0.24 + baseTopW * 0.76;
  const shoulderW = (torsoWidthAtShoulderPx * 0.95) / pxPerMeter;

  const originX = CANVAS_W * 0.5 + living.swayX * pxPerMeter * 0.55;
  const originY = FOOT_GROUND_Y;

  const torsoOffset = (lx: number, lyFromPelvis: number, lz: number): [number, number, number] => {
    const sy = lyFromPelvis * squashY;
    const sx = lx * squashX;
    const y1 = sy * Math.cos(leanX) - lz * Math.sin(leanX);
    const z1 = sy * Math.sin(leanX) + lz * Math.cos(leanX);
    const x2 = sx * Math.cos(tiltZ) - y1 * Math.sin(tiltZ);
    const y2 = sx * Math.sin(tiltZ) + y1 * Math.cos(tiltZ);
    return [x2, pelvisYM + y2, z1];
  };

  // Project joints
  const lFootL: [number, number, number] = pose.isSitting
    ? [-hipHalfW * 1.02, 0.02, 0.28]
    : [gait.leftFoot[0], Math.max(0.015, gait.leftFoot[1] + 0.015), gait.leftFoot[2]];
  const rFootL: [number, number, number] = pose.isSitting
    ? [hipHalfW * 1.02, 0.02, 0.26]
    : [gait.rightFoot[0], Math.max(0.015, gait.rightFoot[1] + 0.015), gait.rightFoot[2]];

  const lHipL: [number, number, number] = [-hipHalfW * 0.72, pelvisYM + 0.07, 0];
  const rHipL: [number, number, number] = [hipHalfW * 0.72, pelvisYM + 0.07, 0];

  const lKneeL: [number, number, number] = pose.isSitting
    ? [-hipHalfW * 1.0, pelvisYM * 0.92, 0.24]
    : [
        (lHipL[0] + lFootL[0]) * 0.5,
        (lHipL[1] + lFootL[1]) * 0.5 + 0.02,
        Math.max(lFootL[2] * 0.5 + 0.06, gait.leftKneeHint[2]),
      ];
  const rKneeL: [number, number, number] = pose.isSitting
    ? [hipHalfW * 1.0, pelvisYM * 0.92, 0.23]
    : [
        (rHipL[0] + rFootL[0]) * 0.5,
        (rHipL[1] + rFootL[1]) * 0.5 + 0.02,
        Math.max(rFootL[2] * 0.5 + 0.06, gait.rightKneeHint[2]),
      ];

  const shY = bodyHM * 0.77 + living.shoulderLift;
  const lShLocal: [number, number, number] = [shoulderW, shY, 0.01];
  const rShLocal: [number, number, number] = [-shoulderW, shY, 0.01];

  const defLHand: [number, number, number] = [
    shoulderW + 0.085 + livingLag.swayX * 0.45,
    shY - 0.25 + Math.abs(gait.armSwingL) * 0.08 + livingLag.breath * 0.025,
    0.05 + gait.armSwingL * 0.28 + livingLag.tremble,
  ];
  const defRHand: [number, number, number] = [
    -(shoulderW + 0.085) + livingLag.swayX * 0.45,
    shY - 0.25 + Math.abs(gait.armSwingR) * 0.08 - livingLag.breath * 0.02,
    0.05 + gait.armSwingR * 0.28 - livingLag.tremble,
  ];

  const lHandLocal = pose.leftHandTarget ?? defLHand;
  const rHandLocal = pose.rightHandTarget ?? defRHand;

  const lElbLocal: [number, number, number] = pose.leftElbowBias ?? [
    (lShLocal[0] + lHandLocal[0]) * 0.5 + 0.075,
    (lShLocal[1] + lHandLocal[1]) * 0.5 - 0.05,
    (lShLocal[2] + lHandLocal[2]) * 0.5 - 0.04,
  ];
  const rElbLocal: [number, number, number] = pose.rightElbowBias ?? [
    (rShLocal[0] + rHandLocal[0]) * 0.5 - 0.075,
    (rShLocal[1] + rHandLocal[1]) * 0.5 - 0.05,
    (rShLocal[2] + rHandLocal[2]) * 0.5 - 0.04,
  ];

  const pLHip = projectLocal3D(...lHipL, relAngle, originX, originY, pxPerMeter);
  const pLKnee = projectLocal3D(...lKneeL, relAngle, originX, originY, pxPerMeter);
  const pLFoot = projectLocal3D(...lFootL, relAngle, originX, originY, pxPerMeter);

  const pRHip = projectLocal3D(...rHipL, relAngle, originX, originY, pxPerMeter);
  const pRKnee = projectLocal3D(...rKneeL, relAngle, originX, originY, pxPerMeter);
  const pRFoot = projectLocal3D(...rFootL, relAngle, originX, originY, pxPerMeter);

  const pLSh = projectLocal3D(...torsoOffset(...lShLocal), relAngle, originX, originY, pxPerMeter);
  const pLElb = projectLocal3D(...torsoOffset(...lElbLocal), relAngle, originX, originY, pxPerMeter);
  const pLHand = projectLocal3D(...torsoOffset(...lHandLocal), relAngle, originX, originY, pxPerMeter);

  const pRSh = projectLocal3D(...torsoOffset(...rShLocal), relAngle, originX, originY, pxPerMeter);
  const pRElb = projectLocal3D(...torsoOffset(...rElbLocal), relAngle, originX, originY, pxPerMeter);
  const pRHand = projectLocal3D(...torsoOffset(...rHandLocal), relAngle, originX, originY, pxPerMeter);

  const pPelvis = projectLocal3D(...torsoOffset(0, 0, 0), relAngle, originX, originY, pxPerMeter);
  const pNeck = projectLocal3D(...torsoOffset(0, bodyHM, 0), relAngle, originX, originY, pxPerMeter);
  const pHeadCenter = projectLocal3D(
    ...torsoOffset(0, bodyHM + (headH * 0.47) / pxPerMeter, 0.015),
    relAngle,
    originX,
    originY,
    pxPerMeter
  );

  // Limb styles (clean seamless shoulders without floating chest pill!)
  const legColor = '#2f2538';
  const legHighlight = 'rgba(175, 165, 200, 0.25)';
  const armColor = wearingJacket ? '#1a4431' : isNek ? '#678069' : isDimas ? '#3e2920' : '#be644f';
  const armHighlight = wearingJacket
    ? 'rgba(180, 235, 160, 0.28)'
    : isNek
      ? 'rgba(220, 240, 215, 0.28)'
      : 'rgba(255, 224, 195, 0.25)';
  const armThickFinal = wearingJacket ? limbThick * 1.46 : limbThick;

  const drawLeg = (side: 'L' | 'R') => {
    if (side === 'L') {
      draw2DLimb(
        ctx,
        pLHip.x, pLHip.y, pLKnee.x, pLKnee.y, pLFoot.x, Math.min(FOOT_GROUND_Y - 12, pLFoot.y),
        limbThick * 1.06, legColor, legHighlight, 'shoe', limbThick * 1.02, frontScreenDir
      );
    } else {
      draw2DLimb(
        ctx,
        pRHip.x, pRHip.y, pRKnee.x, pRKnee.y, pRFoot.x, Math.min(FOOT_GROUND_Y - 12, pRFoot.y),
        limbThick * 1.06, legColor, legHighlight, 'shoe', limbThick * 1.02, frontScreenDir
      );
    }
  };

  const drawArm = (side: 'L' | 'R') => {
    if (side === 'L' && hide2DArms.left) return;
    if (side === 'R' && hide2DArms.right) return;
    if (side === 'L') {
      draw2DLimb(
        ctx,
        pLSh.x, pLSh.y, pLElb.x, pLElb.y, pLHand.x, pLHand.y,
        armThickFinal, armColor, armHighlight, 'ink_dot_hand', handDotR, frontScreenDir
      );
    } else {
      draw2DLimb(
        ctx,
        pRSh.x, pRSh.y, pRElb.x, pRElb.y, pRHand.x, pRHand.y,
        armThickFinal, armColor, armHighlight, 'ink_dot_hand', handDotR, frontScreenDir
      );
    }
  };

  const legsOrder: Array<'L' | 'R'> = pLHip.depth < pRHip.depth ? ['L', 'R'] : ['R', 'L'];
  const lArmDepth = (pLSh.depth + pLHand.depth) * 0.5;
  const rArmDepth = (pRSh.depth + pRHand.depth) * 0.5;
  const torsoDepth = (pPelvis.depth + pNeck.depth) * 0.5;

  // Far arms behind torso
  if (lArmDepth < torsoDepth - 0.015) drawArm('L');
  if (rArmDepth < torsoDepth - 0.015) drawArm('R');

  // Legs back-to-front
  drawLeg(legsOrder[0]);
  drawLeg(legsOrder[1]);

  // ============================================================
  // DETAILED SHADED PEAR TORSO WITH DYNAMIC CALLIGRAPHIC LINE WEIGHT
  // ============================================================
  const drawDetailedTorso = () => {
    const bodyPxH = Math.hypot(pNeck.x - pPelvis.x, pNeck.y - pPelvis.y);
    const bodyAngle = Math.atan2(pNeck.x - pPelvis.x, pPelvis.y - pNeck.y);
    const frontSeamX = frontScreenDir * baseBotW * 0.72;

    const pearPts: Array<[number, number]> = [];
    sampleCubic([0, 20], [baseBotW * 0.96, 20], [baseBotW * 1.07, -bodyPxH * 0.28], [baseTopW, -bodyPxH], 24, pearPts);
    sampleCubic([baseTopW, -bodyPxH], [baseTopW * 0.35, -bodyPxH - 12], [-baseTopW * 0.35, -bodyPxH - 12], [-baseTopW, -bodyPxH], 14, pearPts);
    sampleCubic([-baseTopW, -bodyPxH], [-baseBotW * 1.07, -bodyPxH * 0.28], [-baseBotW * 0.96, 20], [0, 20], 24, pearPts);

    ctx.save();
    ctx.translate(pPelvis.x, pPelvis.y);
    ctx.rotate(bodyAngle);

    const baseFill = wearingJacket
      ? '#1a4431'
      : isDimas
        ? '#ece0cb'
        : isNek
          ? '#6f8770'
          : '#c76c55';

    tracePoly(ctx, pearPts);
    ctx.fillStyle = baseFill;
    ctx.fill();

    ctx.save();
    tracePoly(ctx, pearPts);
    ctx.clip();

    if (wearingJacket) {
      ctx.fillStyle = '#1f252c';
      ctx.beginPath();
      ctx.moveTo(-200, -bodyPxH - 20);
      ctx.lineTo(200, -bodyPxH - 20);
      ctx.lineTo(200, -bodyPxH * 0.68);
      ctx.quadraticCurveTo(0, -bodyPxH * 0.60, -200, -bodyPxH * 0.68);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.16)';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([7, 5]);
      ctx.beginPath();
      ctx.moveTo(-180, -bodyPxH * 0.67);
      ctx.quadraticCurveTo(0, -bodyPxH * 0.59, 180, -bodyPxH * 0.67);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = '#a4db69';
      ctx.beginPath();
      ctx.moveTo(-200, -bodyPxH * 0.60);
      ctx.quadraticCurveTo(0, -bodyPxH * 0.55, 200, -bodyPxH * 0.60);
      ctx.lineTo(200, -bodyPxH * 0.60 + 22);
      ctx.quadraticCurveTo(0, -bodyPxH * 0.55 + 22, -200, -bodyPxH * 0.60 + 22);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#e6f2eb';
      ctx.fillRect(-200, -bodyPxH * 0.58 + 20, 400, 6);

      if (cosA > -0.15) {
        const wVis = Math.max(0.28, cosA);
        ctx.fillStyle = '#153426';
        ctx.fillRect(frontSeamX - 10 * wVis, -bodyPxH, 20 * wVis, bodyPxH + 24);
        ctx.strokeStyle = INK_OUTLINE;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(frontSeamX, -bodyPxH);
        ctx.lineTo(frontSeamX, 24);
        ctx.stroke();
        ctx.fillStyle = '#cbd6d0';
        for (let by = -bodyPxH * 0.72; by < -12; by += 44) {
          ctx.beginPath();
          ctx.arc(frontSeamX + 5 * wVis, by, 3.6, 0, Math.PI * 2);
          ctx.fill();
        }
        for (const ps of [-1, 1]) {
          const px = frontSeamX + ps * 56 * wVis - 24 * wVis;
          const py = -bodyPxH * 0.28;
          ctx.fillStyle = 'rgba(12, 24, 18, 0.42)';
          ctx.fillRect(px + 2, py + 4, 48 * wVis, 42);
          ctx.fillStyle = '#143325';
          ctx.fillRect(px, py, 48 * wVis, 40);
          ctx.fillStyle = '#1d4935';
          ctx.fillRect(px - 2, py, 52 * wVis, 12);
          ctx.strokeStyle = INK_OUTLINE;
          ctx.lineWidth = 3;
          ctx.strokeRect(px, py, 48 * wVis, 40);
        }
      }

      ctx.fillStyle = '#142620';
      ctx.fillRect(-200, -20, 400, 44);
      ctx.strokeStyle = 'rgba(255,255,255,0.12)';
      ctx.lineWidth = 2;
      for (let rx = -150; rx <= 150; rx += 14) {
        ctx.beginPath();
        ctx.moveTo(rx, -18);
        ctx.lineTo(rx, 24);
        ctx.stroke();
      }
    } else if (isDimas) {
      ctx.fillStyle = '#bc4a35';
      for (let y = -bodyPxH + 18; y < -42; y += 36) {
        ctx.beginPath();
        ctx.moveTo(-180, y);
        ctx.quadraticCurveTo(0, y + 10, 180, y);
        ctx.lineTo(180, y + 16);
        ctx.quadraticCurveTo(0, y + 26, -180, y + 16);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillStyle = '#2d3c56';
      ctx.beginPath();
      ctx.moveTo(-120, -bodyPxH - 12);
      ctx.lineTo(120, -bodyPxH - 12);
      ctx.lineTo(120, -bodyPxH + 14);
      ctx.quadraticCurveTo(0, -bodyPxH + 26, -120, -bodyPxH + 14);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = INK_OUTLINE;
      ctx.lineWidth = 4;
      ctx.stroke();

      if (cosA > -0.1) {
        const wVis = Math.max(0.3, cosA);
        const pkX = frontSeamX + 26 * wVis;
        const pkY = -bodyPxH * 0.66;
        ctx.fillStyle = 'rgba(32, 20, 38, 0.22)';
        ctx.beginPath();
        ctx.roundRect(pkX + 3, pkY + 4, 34 * wVis, 34, [2, 2, 10, 10]);
        ctx.fill();
        ctx.fillStyle = '#a93f2c';
        ctx.beginPath();
        ctx.roundRect(pkX, pkY, 34 * wVis, 34, [2, 2, 10, 10]);
        ctx.fill();
        ctx.strokeStyle = INK_OUTLINE;
        ctx.lineWidth = 3.2;
        ctx.stroke();
      }

      const shortsY = -44;
      ctx.fillStyle = '#2b3954';
      ctx.fillRect(-180, shortsY, 360, 74);
      ctx.fillStyle = 'rgba(20, 14, 30, 0.34)';
      ctx.fillRect(-180, shortsY, 360, 11);
      ctx.strokeStyle = INK_OUTLINE;
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.moveTo(-180, shortsY);
      ctx.quadraticCurveTo(0, shortsY + 8, 180, shortsY);
      ctx.stroke();
    } else if (isNek) {
      const shiftX = (relAngle / Math.PI) * 70;
      ctx.fillStyle = '#5a705c';
      for (let x = -180; x <= 180; x += 26) ctx.fillRect(x + (shiftX % 26), -bodyPxH, 3.5, bodyPxH * 0.68);
      for (let y = -bodyPxH; y < -bodyPxH * 0.30; y += 26) ctx.fillRect(-180, y, 360, 3.5);
      ctx.fillStyle = 'rgba(240, 228, 200, 0.55)';
      for (let x = -165; x <= 165; x += 26) {
        for (let y = -bodyPxH + 14; y < -bodyPxH * 0.32; y += 26) {
          ctx.beginPath();
          ctx.arc(x + (shiftX % 26), y, 2.8, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      if (cosA > -0.15) {
        const wVis = Math.max(0.28, cosA);
        const wKut = 34 * wVis;
        ctx.fillStyle = 'rgba(24, 18, 32, 0.22)';
        ctx.fillRect(frontSeamX - wKut * 0.5 + 4, -bodyPxH, wKut, bodyPxH * 0.70);
        ctx.fillStyle = '#5a725c';
        ctx.fillRect(frontSeamX - wKut * 0.5, -bodyPxH, wKut, bodyPxH * 0.70);
        ctx.strokeStyle = INK_OUTLINE;
        ctx.lineWidth = 3.8;
        ctx.strokeRect(frontSeamX - wKut * 0.5, -bodyPxH, wKut, bodyPxH * 0.70);
        const broY = -bodyPxH * 0.76;
        ctx.fillStyle = '#d8aa4a';
        ctx.beginPath();
        ctx.ellipse(frontSeamX, broY, 10 * wVis, 12, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.lineWidth = 2.8;
        ctx.strokeStyle = INK_OUTLINE;
        ctx.stroke();
        ctx.fillStyle = '#fff5d2';
        ctx.beginPath();
        ctx.arc(frontSeamX - 2 * wVis, broY - 3, 2.6, 0, Math.PI * 2);
        ctx.fill();
      }

      const jarikTop = -bodyPxH * 0.32;
      ctx.fillStyle = '#4c2f1e';
      ctx.fillRect(-190, jarikTop, 380, bodyPxH * 0.48);
      ctx.fillStyle = 'rgba(20, 12, 26, 0.38)';
      ctx.fillRect(-190, jarikTop, 380, 12);
      ctx.strokeStyle = INK_OUTLINE;
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.moveTo(-190, jarikTop);
      ctx.quadraticCurveTo(0, jarikTop + 10, 190, jarikTop);
      ctx.stroke();
      ctx.fillStyle = '#d4a362';
      for (let x = -170; x <= 170; x += 30) {
        const dx = x + (shiftX % 30);
        const dy = jarikTop + 26;
        ctx.beginPath();
        ctx.moveTo(dx, dy - 10);
        ctx.lineTo(dx + 10, dy);
        ctx.lineTo(dx, dy + 10);
        ctx.lineTo(dx - 10, dy);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#4c2f1e';
        ctx.beginPath();
        ctx.arc(dx, dy, 3.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#d4a362';
      }
      ctx.strokeStyle = 'rgba(20, 12, 24, 0.32)';
      ctx.lineWidth = 3;
      for (let fx = -60; fx <= 60; fx += 24) {
        ctx.beginPath();
        ctx.moveTo(fx, jarikTop + 8);
        ctx.lineTo(fx + 4, 24);
        ctx.stroke();
      }
    } else {
      if (cosA > -0.15) {
        const wVis = Math.max(0.25, cosA);
        const panelW = 58 * wVis;
        ctx.fillStyle = '#f4ead8';
        ctx.fillRect(frontSeamX - panelW * 0.5, -bodyPxH, panelW, bodyPxH + 24);
        ctx.strokeStyle = 'rgba(140, 115, 95, 0.28)';
        ctx.lineWidth = 2.5;
        for (const off of [-10, 0, 10]) {
          ctx.beginPath();
          ctx.moveTo(frontSeamX + off * wVis, -bodyPxH + 10);
          ctx.lineTo(frontSeamX + off * wVis, 24);
          ctx.stroke();
        }
        ctx.fillStyle = 'rgba(32, 18, 28, 0.16)';
        ctx.fillRect(frontSeamX - panelW * 0.5, -bodyPxH, 7 * wVis, bodyPxH + 24);
        ctx.fillRect(frontSeamX + panelW * 0.5 - 7 * wVis, -bodyPxH, 7 * wVis, bodyPxH + 24);

        ctx.fillStyle = '#9c4c3a';
        ctx.fillRect(frontSeamX - panelW * 0.5 - 12 * wVis, -bodyPxH, 12 * wVis, bodyPxH + 24);
        ctx.fillRect(frontSeamX + panelW * 0.5, -bodyPxH, 12 * wVis, bodyPxH + 24);
        ctx.strokeStyle = INK_OUTLINE;
        ctx.lineWidth = 3.8;
        ctx.beginPath();
        ctx.moveTo(frontSeamX - panelW * 0.5, -bodyPxH);
        ctx.lineTo(frontSeamX - panelW * 0.5, 24);
        ctx.moveTo(frontSeamX + panelW * 0.5, -bodyPxH);
        ctx.lineTo(frontSeamX + panelW * 0.5, 24);
        ctx.stroke();

        for (let by = -bodyPxH * 0.72; by < -24; by += 52) {
          const bx = frontSeamX - panelW * 0.5 - 6 * wVis;
          ctx.fillStyle = '#4a2b1c';
          ctx.beginPath();
          ctx.arc(bx, by, 5.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = 'rgba(255,235,205,0.45)';
          ctx.beginPath();
          ctx.arc(bx - 1.5, by - 1.5, 1.8, 0, Math.PI * 2);
          ctx.fill();
        }
        for (const ps of [-1, 1]) {
          const px = frontSeamX + ps * (panelW * 0.5 + 32 * wVis) - 18 * wVis;
          ctx.fillStyle = '#ad5542';
          ctx.fillRect(px, -bodyPxH * 0.26, 36 * wVis, 34);
          ctx.strokeStyle = INK_OUTLINE;
          ctx.lineWidth = 3;
          ctx.strokeRect(px, -bodyPxH * 0.26, 36 * wVis, 34);
        }
      }
      ctx.fillStyle = '#994938';
      ctx.fillRect(-190, -16, 380, 40);
    }

    // Painterly Outfit Highlight + Core Shadow + Neck Cast Shadow + Cloth Folds
    const volGrad = ctx.createLinearGradient(baseBotW * 0.9, -bodyPxH * 0.85, -baseBotW * 0.95, 10);
    volGrad.addColorStop(0.0, 'rgba(255, 244, 218, 0.30)');
    volGrad.addColorStop(0.28, 'rgba(255, 238, 210, 0.08)');
    volGrad.addColorStop(0.62, 'rgba(30, 18, 42, 0.00)');
    volGrad.addColorStop(0.86, 'rgba(30, 18, 42, 0.26)');
    volGrad.addColorStop(1.0, 'rgba(24, 14, 36, 0.42)');
    ctx.fillStyle = volGrad;
    ctx.fillRect(-200, -bodyPxH - 20, 400, bodyPxH + 50);

    // Soft mood-matched 2D Fresnel Rim Light hugging the outermost lit torso silhouette edge (never a mid-shirt stripe!)
    ctx.save();
    ctx.globalAlpha = clamp(0.46 + rimStrength * 0.36, 0.32, 0.82);
    ctx.strokeStyle = rimColor;
    ctx.lineWidth = 14;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(baseTopW * 0.96, -bodyPxH + 10);
    ctx.quadraticCurveTo(baseBotW * 1.07, -bodyPxH * 0.44, baseBotW * 0.94, -18);
    ctx.stroke();
    ctx.globalAlpha = clamp(0.32 + rimStrength * 0.32, 0.24, 0.68);
    ctx.strokeStyle = '#fff9eb';
    ctx.lineWidth = 5.0;
    ctx.beginPath();
    ctx.moveTo(baseTopW * 0.99, -bodyPxH + 14);
    ctx.quadraticCurveTo(baseBotW * 1.09, -bodyPxH * 0.45, baseBotW * 0.97, -24);
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = 'rgba(28, 16, 38, 0.34)';
    ctx.beginPath();
    ctx.ellipse(0, -bodyPxH + 6, baseTopW * 1.15, 30, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(30, 18, 40, 0.22)';
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-baseBotW * 0.56, -bodyPxH * 0.36);
    ctx.quadraticCurveTo(-baseBotW * 0.22, -bodyPxH * 0.31, -baseBotW * 0.10, -bodyPxH * 0.40);
    ctx.moveTo(baseBotW * 0.48, -bodyPxH * 0.52);
    ctx.quadraticCurveTo(baseBotW * 0.26, -bodyPxH * 0.46, baseBotW * 0.14, -bodyPxH * 0.50);
    ctx.stroke();

    const botGrad = ctx.createLinearGradient(0, -28, 0, 22);
    botGrad.addColorStop(0, 'rgba(24, 14, 36, 0.0)');
    botGrad.addColorStop(1, 'rgba(24, 14, 36, 0.34)');
    ctx.fillStyle = botGrad;
    ctx.fillRect(-200, -28, 400, 56);

    ctx.restore();

    // Dynamic calligraphic line weight on Torso outline!
    fillDynamicLineWeightOutline(ctx, pearPts, 4.0, 15.0, 0.45, -0.88, INK_OUTLINE);

    if (wearingJacket) {
      ctx.beginPath();
      ctx.roundRect(-baseTopW * 0.92, -bodyPxH - 22, baseTopW * 1.84, 30, 10);
      ctx.fillStyle = '#183f2e';
      ctx.fill();
      ctx.lineWidth = 5.5;
      ctx.strokeStyle = INK_OUTLINE;
      ctx.stroke();
    }

    ctx.restore();
  };

  drawDetailedTorso();

  // ============================================================
  // DYNAMIC CALLIGRAPHIC HEAD OUTLINE ONLY (LOWER JAW/CHEEKS/CHIN)
  // - NO flat white disk at z=0 (so it NEVER slices through the 3D hair at any angle/pitch!)
  // - Outline fades smoothly to ZERO above the hair line so hair stays 100% ZERO-OUTLINE!
  // ============================================================
  const headYaw = (pose.headYaw ?? 0) + livingLag.headTurnMicro;
  const headPitch = (pose.headPitch ?? 0) + livingLag.headBob;
  const headRoll = (pose.headRoll ?? 0) - livingLag.swayRotZ * 0.65;

  const rx = headW * 0.5;
  const ry = headH * 0.5;
  const headPts: Array<[number, number]> = [];
  sampleCubic([0, -ry], [rx * 0.58, -ry], [rx, -ry * 0.55], [rx, 0], 18, headPts);
  sampleCubic([rx, 0], [rx, ry * 0.58], [rx * 0.56, ry], [0, ry], 18, headPts);
  sampleCubic([0, ry], [-rx * 0.56, ry], [-rx, ry * 0.58], [-rx, 0], 18, headPts);
  sampleCubic([-rx, 0], [-rx, -ry * 0.55], [-rx * 0.58, -ry], [0, -ry], 18, headPts);

  ctx.save();
  ctx.translate(pHeadCenter.x, pHeadCenter.y);
  ctx.rotate(headRoll);
  // Draw tapered variable-weight outline around the white cheeks & chin, fading to 0 above y = -ry*0.18 (hair zone)!
  fillDynamicLineWeightOutline(ctx, headPts, 4.0, 16.5, 0.40, -0.92, INK_OUTLINE, -ry * 0.14);
  ctx.restore();

  // Near arm(s) in front of torso
  if (lArmDepth >= torsoDepth - 0.015 && rArmDepth >= torsoDepth - 0.015) {
    if (lArmDepth < rArmDepth) {
      drawArm('L');
      drawArm('R');
    } else {
      drawArm('R');
      drawArm('L');
    }
  } else {
    if (lArmDepth >= torsoDepth - 0.015) drawArm('L');
    if (rArmDepth >= torsoDepth - 0.015) drawArm('R');
  }

  return {
    canvasX: pHeadCenter.x,
    canvasY: pHeadCenter.y,
    headW,
    headH,
    pxPerMeter,
    headPitch,
    headYaw,
    headRoll,
    bounceOffset: livingLag.headBob,
  };
}
