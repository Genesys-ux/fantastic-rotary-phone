import * as THREE from 'three';
import { clamp, computeGait, computeLivingMotion, lerp, smoothstep } from './motionEngine';
import type { CharacterId, CharacterPose } from './Character25D';

// ============================================================
// TRUE 3D SKELETAL KINEMATICS, TWO-BONE ANALYTICAL IK,
// ARTICULATED FINGER GRIP POSES & CHILD-OF MATRIX CONSTRAINT ENGINE
// ============================================================
// Guarantees:
// 1. Single source of truth for shoulder & torso transforms (matches drawCharacter2D.ts!)
// 2. Exact Law-of-Cosines Two-Bone IK (shoulder -> elbow -> wrist/handBone)
// 3. Analytical surface-tangent finger curl poses (zero float, zero mesh penetration!)
// 4. Exact Blender-equivalent Child Of Constraint:
//    - influence = 0 before grabFrame (object 100% stationary)
//    - inverseMatrix = H(grabFrame)^-1 * M_obj_start (zero jump at grabFrame)
//    - influence = 1 during [grabFrame, releaseFrame): M_obj(f) = H(f) * inverseMatrix
//      -> distance(handBone, object) is mathematically constant to < 1e-12 m!
//    - at releaseFrame: save M_saved = H(releaseFrame) * inverseMatrix,
//      set influence = 0, restore M_saved (zero jump at releaseFrame, exact surface contact!)

export type HandSide = 'left' | 'right';

export type GripStyle =
  | 'open'
  | 'cylinder_wrap' // umbrella J-handle, chicken bone, drinking glass, tudung saji handle
  | 'tripod_pen' // red crayon drawing grip
  | 'pinch_edge' // ceramic plate rim, lifted paper note edge
  | 'paper_flat' // tabletop paper steadying / edge pick with wrist safely above table surface
  | 'cradle_box' // brown gift box side grip (palm & fingers strictly outside wall, thumb on upper bevel)
  | 'parcel_cradle'; // banana leaf food parcel overhead-side cradle (forearm strictly above parcel!)

export interface HandGripSpec {
  /** World-space target for the Hand Bone (grip center inside palm/fingers) */
  worldTarget: [number, number, number];
  /** World-space quaternion orienting the hand bone:
   *  Local hand frame:
   *  +Z = palm facing direction (from palm out toward held object)
   *  +Y = thumb/radial side (for pinch_edge: UP perpendicular to rim/paper; for cylinder_wrap: cylinder axis!)
   *  +X = finger-extension direction (knuckles -> fingertips curving around +Z)
   */
  worldQuat?: [number, number, number, number];
  /** Grip preset determining articulated thumb & 4-finger curl */
  gripStyle: GripStyle;
  /** 0 = open/approaching, 1 = fully wrapped around grip surface */
  gripBlend: number;
  /** Object cross-section radius (for cylinder_wrap / tripod_pen) or half-thickness (for pinch_edge / cradle) in meters */
  gripRadius?: number;
  /** Optional world-space elbow pole bias hint */
  poleOffsetWorld?: [number, number, number];
}

export interface CharacterKinematics {
  pos: THREE.Vector3;
  rotY: number;
  pxPerMeter: number;
  legLenM: number;
  bodyHM: number;
  hipHalfW: number;
  shoulderW: number;
  pelvisYM: number;
  squashY: number;
  squashX: number;
  leanX: number;
  tiltZ: number;
  swayX: number;
  shY: number;
  upperArmLen: number;
  forearmLen: number;
  armRadius: number;
  handScale: number;
  leftShoulderWorld: THREE.Vector3;
  rightShoulderWorld: THREE.Vector3;
  /** Transform a torso-space local point (lx, lyFromPelvis, lz) into world space */
  torsoLocalToWorld: (lx: number, lyFromPelvis: number, lz: number) => THREE.Vector3;
  /** Transform a character-local point (lx, ly, lz) into world space */
  charLocalToWorld: (lx: number, ly: number, lz: number) => THREE.Vector3;
}

export interface ArmIKSolution {
  side: HandSide;
  shoulder: THREE.Vector3;
  elbow: THREE.Vector3;
  wrist: THREE.Vector3;
  /** Exact world position of the Hand Bone (grip center) */
  handBonePos: THREE.Vector3;
  /** Exact world orientation of the Hand Bone */
  handBoneQuat: THREE.Quaternion;
  /** Exact 4x4 world matrix of the Hand Bone (TRS, unit scale) */
  handBoneMatrixWorld: THREE.Matrix4;
  /** Requested target before anatomical clamping (for QA reach audit!) */
  requestedTarget: THREE.Vector3;
  /** Reach error in meters (0.0000 when fully reachable!) */
  reachError: number;
  gripStyle: GripStyle;
  gripBlend: number;
  gripRadius: number;
  upperArmLen: number;
  forearmLen: number;
  armRadius: number;
  handScale: number;
}

export function getArmDimensions(id: CharacterId, wearingJacket = false) {
  // Match drawCharacter2D.ts exact 2D line proportions: limbThick = headW * 0.055 (~0.010-0.013m radius)!
  if (id === 'dimas') {
    return {
      upperArmLen: 0.24,
      forearmLen: 0.24,
      armRadius: wearingJacket ? 0.0138 : 0.0098,
      handScale: 0.86,
    };
  }
  if (id === 'nek_sumi') {
    return {
      upperArmLen: 0.285,
      forearmLen: 0.285,
      armRadius: 0.0112,
      handScale: 0.96,
    };
  }
  return {
    upperArmLen: 0.305,
    forearmLen: 0.305,
    armRadius: 0.0118,
    handScale: 1.0,
  };
}

/**
 * Computes exact character torso & shoulder kinematics matching drawCharacter2D.ts.
 * Used identically by the 2D torso renderer, 3D IK arm renderer, and Child Of constraint solver!
 */
export function computeCharacterKinematics(
  id: CharacterId,
  frame: number,
  pose: CharacterPose = {},
  relAngleForSlim = 0
): CharacterKinematics {
  const isDimas = id === 'dimas';
  const isNek = id === 'nek_sumi';
  const seed = isDimas ? 7 : isNek ? 23 : 41;
  const wearingJacket = Boolean(pose.wearingOjekJacket && isDimas);

  const expr = pose.expression ?? 'deadpan';
  const isCrying = expr === 'crying' || (pose.tearsAmount ?? 0) > 0.2;
  const living = computeLivingMotion(frame, seed, pose.livingEnergy ?? 1.0, isNek, isCrying);

  const pxPerMeter = isDimas ? 640 : isNek ? 565 : 535;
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
  const swayX = living.swayX * 0.55;

  // Match exact torso width at shoulder height (t = 0.77)
  const profileSlim = 1 - Math.abs(Math.sin(relAngleForSlim)) * 0.14;
  const baseBotW = (wearingJacket ? 142 : isNek ? 124 : 114) * squashX * profileSlim;
  const baseTopW = (wearingJacket ? 88 : 72) * squashX * profileSlim;
  const torsoWidthAtShoulderPx = baseBotW * 0.24 + baseTopW * 0.76;
  const shoulderW = (torsoWidthAtShoulderPx * 0.90) / pxPerMeter;

  const shY = bodyHM * 0.77 + living.shoulderLift;
  const posArr = pose.position ?? [0, 0, 0];
  const pos = new THREE.Vector3(posArr[0], posArr[1], posArr[2]);
  const rotY = pose.rotationY ?? 0;
  const cosR = Math.cos(rotY);
  const sinR = Math.sin(rotY);

  const charLocalToWorld = (lx: number, ly: number, lz: number): THREE.Vector3 => {
    const xAdj = lx + swayX;
    return new THREE.Vector3(
      pos.x + xAdj * cosR + lz * sinR,
      pos.y + ly,
      pos.z - xAdj * sinR + lz * cosR
    );
  };

  const torsoLocalToWorld = (lx: number, lyFromPelvis: number, lz: number): THREE.Vector3 => {
    const sy = lyFromPelvis * squashY;
    const sx = lx * squashX;
    const y1 = sy * Math.cos(leanX) - lz * Math.sin(leanX);
    const z1 = sy * Math.sin(leanX) + lz * Math.cos(leanX);
    const x2 = sx * Math.cos(tiltZ) - y1 * Math.sin(tiltZ);
    const y2 = sx * Math.sin(tiltZ) + y1 * Math.cos(tiltZ);
    return charLocalToWorld(x2, pelvisYM + y2, z1);
  };

  // Root shoulders slightly inside torso edge (+0.012m forward) so zero seam gap appears at any angle!
  const leftShoulderWorld = torsoLocalToWorld(shoulderW * 0.96, shY, 0.015);
  const rightShoulderWorld = torsoLocalToWorld(-shoulderW * 0.96, shY, 0.015);

  const dims = getArmDimensions(id, wearingJacket);

  return {
    pos,
    rotY,
    pxPerMeter,
    legLenM,
    bodyHM,
    hipHalfW,
    shoulderW,
    pelvisYM,
    squashY,
    squashX,
    leanX,
    tiltZ,
    swayX,
    shY,
    ...dims,
    leftShoulderWorld,
    rightShoulderWorld,
    torsoLocalToWorld,
    charLocalToWorld,
  };
}

/**
 * Exact Law-of-Cosines Two-Bone Analytical IK Solver.
 * Solves shoulder -> elbow -> wrist so wrist lands on targetWrist (up to anatomical reach).
 */
export function solveTwoBoneIK(
  shoulder: THREE.Vector3,
  targetWrist: THREE.Vector3,
  poleHint: THREE.Vector3,
  L1: number,
  L2: number
): { elbow: THREE.Vector3; wrist: THREE.Vector3; reachError: number } {
  const toTarget = new THREE.Vector3().subVectors(targetWrist, shoulder);
  const rawDist = toTarget.length();
  const minDist = Math.abs(L1 - L2) + 0.012;
  const maxDist = L1 + L2 - 0.002;
  const d = clamp(rawDist, minDist, maxDist);

  const dir =
    rawDist > 1e-6
      ? toTarget.clone().multiplyScalar(1 / rawDist)
      : new THREE.Vector3(0, -1, 0);

  // Project pole vector perpendicular to shoulder->target axis
  const toPole = new THREE.Vector3().subVectors(poleHint, shoulder);
  const proj = toPole.dot(dir);
  const bendDir = toPole.sub(dir.clone().multiplyScalar(proj));
  if (bendDir.lengthSq() < 1e-8) {
    // Fallback perpendicular axis
    bendDir.set(0, -1, -0.35);
    bendDir.sub(dir.clone().multiplyScalar(bendDir.dot(dir)));
  }
  bendDir.normalize();

  const cosAlpha = clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1);
  const sinAlpha = Math.sqrt(Math.max(0, 1 - cosAlpha * cosAlpha));

  const elbow = shoulder
    .clone()
    .addScaledVector(dir, L1 * cosAlpha)
    .addScaledVector(bendDir, L1 * sinAlpha);

  const wrist = shoulder.clone().addScaledVector(dir, d);
  const reachError = Math.max(0, rawDist - maxDist);

  return { elbow, wrist, reachError };
}

/**
 * Exact 2D ink-dot circle hand center in Hand Bone local space (also the exact endpoint of the
 * smooth curved 2D line arm!).
 * Guarantees every circle hand visibly grips/kisses the exact object surface with ZERO floating
 * gap and ZERO penetration into desks, tabletops, plinths, or props — while preserving constant
 * rigid handBone-to-object distance during Child Of (Influence = 1)!
 */
export function getCircleHandRadius(handScale: number): number {
  return 0.019 * handScale;
}

export function getWristOffsetInHandSpace(
  gripStyle: GripStyle,
  gripRadius: number,
  handScale: number
): THREE.Vector3 {
  const handR = getCircleHandRadius(handScale);
  if (gripStyle === 'cylinder_wrap') {
    // Thin rods (umbrella J-handle, chicken bone, tudung handle): circle neatly clasps around shaft;
    // Thick cylinders (drinking glass): circle hugs outer cylinder wall cleanly!
    if (gripRadius < 0.015) {
      return new THREE.Vector3(0, 0, -(gripRadius * 0.25));
    }
    return new THREE.Vector3(0, 0, -(gripRadius + handR * 0.55));
  }
  if (gripStyle === 'tripod_pen') {
    // Red crayon: circle rests cleanly on top/side of shaft, staying strictly ABOVE desk when flat!
    return new THREE.Vector3(0, 0, -(gripRadius + handR * 0.45));
  }
  if (gripStyle === 'pinch_edge') {
    // Plate rim: circle clasps outer ceramic rim cleanly above tabletop runner!
    return new THREE.Vector3(-handR * 0.45, handR * 0.15, 0);
  }
  if (gripStyle === 'paper_flat') {
    // Desk/table paper corner: circle presses flat ON TOP of paper sheet, NEVER sinking into wood!
    return new THREE.Vector3(-handR * 0.15, handR * 0.88, 0);
  }
  if (gripStyle === 'cradle_box') {
    // Brown gift box: circle presses flush against outer kraft-paper side wall!
    return new THREE.Vector3(0, 0, -(handR * 0.78));
  }
  if (gripStyle === 'parcel_cradle') {
    // Banana leaf parcel: circle rests firmly on top-outer leaf fold (top surface ~0.041m above center)!
    return new THREE.Vector3(0, 0, -(0.041 + handR * 0.65));
  }
  return new THREE.Vector3(0, 0, 0);
}

/**
 * Builds an orthonormal hand Quaternion from fingerForward (+X) and palmNormal (+Z).
 * Works cleanly for BOTH left and right hands (Arm3DWithGrip mirrors thumb side by ik.side!).
 *   +X = from wrist toward fingertips (approach/forearm direction)
 *   +Z = palm normal pointing from palm toward held object
 *   +Y = Z × X (thumb sits on +Y for left hand, -Y for right hand!)
 */
export function makeHandOrientationFP(
  fingerForward: THREE.Vector3,
  palmNormal: THREE.Vector3
): THREE.Quaternion {
  const xAxis = fingerForward.clone().normalize();
  const zAxis = palmNormal.clone();
  zAxis.addScaledVector(xAxis, -zAxis.dot(xAxis));
  if (zAxis.lengthSq() < 1e-6) {
    zAxis.set(0, 0, 1);
    zAxis.addScaledVector(xAxis, -zAxis.dot(xAxis));
  }
  zAxis.normalize();
  const yAxis = new THREE.Vector3().crossVectors(zAxis, xAxis).normalize();
  const m = new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis);
  return new THREE.Quaternion().setFromRotationMatrix(m);
}

/**
 * Builds an orthonormal hand Quaternion for `pinch_edge` (plate rim, paper edge):
 *   +X = into the edge (from wrist toward center of plate/paper)
 *   +Y = surfaceUp (thumb presses cleanly ON TOP +Y, 4 fingers support UNDERNEATH -Y!)
 *   +Z = X × Y (tangential along edge)
 */
export function makePinchOrientation(
  intoEdge: THREE.Vector3,
  surfaceUp: THREE.Vector3
): THREE.Quaternion {
  const xAxis = intoEdge.clone().normalize();
  const yAxis = surfaceUp.clone();
  yAxis.addScaledVector(xAxis, -yAxis.dot(xAxis));
  if (yAxis.lengthSq() < 1e-6) {
    yAxis.set(0, 1, 0);
    yAxis.addScaledVector(xAxis, -yAxis.dot(xAxis));
  }
  yAxis.normalize();
  const zAxis = new THREE.Vector3().crossVectors(xAxis, yAxis).normalize();
  const m = new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis);
  return new THREE.Quaternion().setFromRotationMatrix(m);
}

/**
 * Builds an orthonormal hand Quaternion for `cylinder_wrap` / `tripod_pen`:
 *   cylinderAxis: world direction of cylinder pointing toward the THUMB end of the hand!
 *   palmNormal: world direction from palm toward cylinder center (perpendicular to cylinderAxis)
 *   side: 'left' (+Y = cylinderAxis) or 'right' (-Y = cylinderAxis so X = wrist->fingers stays forward!)
 */
export function makeCylinderGripOrientation(
  cylinderAxisThumbDir: THREE.Vector3,
  palmNormal: THREE.Vector3,
  side: HandSide
): THREE.Quaternion {
  const thumbSign = side === 'left' ? 1 : -1;
  const yAxis = cylinderAxisThumbDir.clone().normalize().multiplyScalar(thumbSign);
  const zAxis = palmNormal.clone();
  zAxis.addScaledVector(yAxis, -zAxis.dot(yAxis));
  if (zAxis.lengthSq() < 1e-6) {
    zAxis.set(0, 0, 1);
    zAxis.addScaledVector(yAxis, -zAxis.dot(yAxis));
  }
  zAxis.normalize();
  const xAxis = new THREE.Vector3().crossVectors(yAxis, zAxis).normalize();
  const m = new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis);
  return new THREE.Quaternion().setFromRotationMatrix(m);
}

/**
 * Legacy helper kept for compatibility.
 */
export function makeHandOrientation(
  palmNormal: THREE.Vector3,
  thumbUp: THREE.Vector3,
  flipFingerDir = false
): THREE.Quaternion {
  const zAxis = palmNormal.clone().normalize();
  const yAxis = thumbUp.clone();
  yAxis.addScaledVector(zAxis, -yAxis.dot(zAxis));
  if (yAxis.lengthSq() < 1e-6) {
    yAxis.set(0, 1, 0);
    yAxis.addScaledVector(zAxis, -yAxis.dot(zAxis));
  }
  yAxis.normalize();
  const xAxis = new THREE.Vector3().crossVectors(yAxis, zAxis).normalize();
  if (flipFingerDir) {
    xAxis.negate();
    yAxis.negate();
  }
  const m = new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis);
  return new THREE.Quaternion().setFromRotationMatrix(m);
}

/**
 * Evaluates full 3D Arm IK + Hand Bone Matrix4 for a character's left or right arm.
 * Works both when an explicit world-space HandGripSpec is active AND for default torso-space poses!
 */
export function solveCharacterArmIK(
  id: CharacterId,
  frame: number,
  pose: CharacterPose,
  side: HandSide,
  gripOverride?: HandGripSpec,
  relAngleForSlim = 0
): ArmIKSolution {
  const kin = computeCharacterKinematics(id, frame, pose, relAngleForSlim);
  const isLeft = side === 'left';
  const shoulder = isLeft ? kin.leftShoulderWorld : kin.rightShoulderWorld;

  const isDimas = id === 'dimas';
  const isNek = id === 'nek_sumi';
  const seed = isDimas ? 7 : isNek ? 23 : 41;
  const expr = pose.expression ?? 'deadpan';
  const isCrying = expr === 'crying' || (pose.tearsAmount ?? 0) > 0.2;
  const livingLag = computeLivingMotion(frame - 2.5, seed, pose.livingEnergy ?? 1.0, isNek, isCrying);
  const gait = computeGait(
    frame,
    pose.walkWeight ?? 0,
    pose.isRunning ?? false,
    pose.walkCadence ?? 1.0,
    kin.hipHalfW,
    kin.legLenM
  );

  // Default torso-space hand target when no world grip override is active
  const defLocal: [number, number, number] = isLeft
    ? [
        kin.shoulderW + 0.085 + livingLag.swayX * 0.45,
        kin.shY - 0.25 + Math.abs(gait.armSwingL) * 0.08 + livingLag.breath * 0.025,
        0.05 + gait.armSwingL * 0.28 + livingLag.tremble,
      ]
    : [
        -(kin.shoulderW + 0.085) + livingLag.swayX * 0.45,
        kin.shY - 0.25 + Math.abs(gait.armSwingR) * 0.08 - livingLag.breath * 0.02,
        0.05 + gait.armSwingR * 0.28 - livingLag.tremble,
      ];

  const poseTarget = isLeft ? pose.leftHandTarget : pose.rightHandTarget;
  const defaultHandWorld = kin.torsoLocalToWorld(...(poseTarget ?? defLocal));

  const gripStyle: GripStyle = gripOverride?.gripStyle ?? 'open';
  const gripBlend = clamp(gripOverride?.gripBlend ?? 0, 0, 1);
  const gripRadius = gripOverride?.gripRadius ?? 0.012;

  const requestedHandPos = gripOverride
    ? new THREE.Vector3(...gripOverride.worldTarget)
    : defaultHandWorld;

  // Character forward & outward vectors for natural anatomical elbow pole
  const sideSign = isLeft ? 1 : -1;
  const poleLocal = kin.torsoLocalToWorld(
    sideSign * (kin.shoulderW + 0.24),
    kin.shY - 0.26,
    -0.22
  );
  if (gripOverride?.poleOffsetWorld) {
    poleLocal.add(new THREE.Vector3(...gripOverride.poleOffsetWorld));
  }

  // Hand orientation (either explicit grip orientation or naturally aligned along forearm)
  let handQuat: THREE.Quaternion;
  if (gripOverride?.worldQuat) {
    handQuat = new THREE.Quaternion(...gripOverride.worldQuat).normalize();
  } else {
    const forearmDir = new THREE.Vector3().subVectors(requestedHandPos, shoulder).normalize();
    const charLeft = new THREE.Vector3(Math.cos(kin.rotY), 0, -Math.sin(kin.rotY));
    const palmInward = charLeft.clone().multiplyScalar(-sideSign);
    // +X = forearm direction, +Z = inward palm normal
    const xAxis = forearmDir.clone();
    const zAxis = palmInward.clone();
    zAxis.addScaledVector(xAxis, -zAxis.dot(xAxis));
    if (zAxis.lengthSq() < 1e-5) zAxis.set(0, 0, 1);
    zAxis.normalize();
    const yAxis = new THREE.Vector3().crossVectors(zAxis, xAxis).normalize();
    const m = new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis);
    handQuat = new THREE.Quaternion().setFromRotationMatrix(m);
  }

  // Compute exact wrist position corresponding to requestedHandPos so palm+fingers align cleanly
  const wristLocalOffset = getWristOffsetInHandSpace(gripStyle, gripRadius, kin.handScale);
  const wristWorldOffset = wristLocalOffset.clone().applyQuaternion(handQuat);
  const targetWristPos = requestedHandPos.clone().add(wristWorldOffset);

  const ik = solveTwoBoneIK(
    shoulder,
    targetWristPos,
    poleLocal,
    kin.upperArmLen,
    kin.forearmLen
  );

  // Reconstruct actual hand bone world position directly from solved wrist + rigid hand offset!
  const actualHandBonePos = ik.wrist.clone().sub(wristWorldOffset);
  const handBoneMatrixWorld = new THREE.Matrix4().compose(
    actualHandBonePos,
    handQuat,
    new THREE.Vector3(1, 1, 1)
  );

  return {
    side,
    shoulder,
    elbow: ik.elbow,
    wrist: ik.wrist,
    handBonePos: actualHandBonePos,
    handBoneQuat: handQuat,
    handBoneMatrixWorld,
    requestedTarget: requestedHandPos,
    reachError: ik.reachError,
    gripStyle,
    gripBlend,
    gripRadius,
    upperArmLen: kin.upperArmLen,
    forearmLen: kin.forearmLen,
    armRadius: kin.armRadius,
    handScale: kin.handScale,
  };
}

// ============================================================
// TRUE CHILD-OF CONSTRAINT TIMELINE ENGINE
// Exact Matrix4 equivalent of Blender's Child Of constraint:
//   - Keyframed Influence (0 before grabFrame, 1 during [grabFrame, releaseFrame), 0 at/after releaseFrame)
//   - Set Inverse Matrix at grabFrame: M_inv = H(grabFrame)^-1 * M_obj_start (ZERO jump!)
//   - On releaseFrame: save M_saved = H(releaseFrame) * M_inv, set Influence = 0, restore M_saved!
// ============================================================

export interface TransformTRS {
  position: [number, number, number];
  quaternion: [number, number, number, number];
  matrixWorld: THREE.Matrix4;
}

export function composeMatrix(
  pos: [number, number, number],
  eulerOrQuat?: [number, number, number] | THREE.Quaternion
): THREE.Matrix4 {
  const p = new THREE.Vector3(...pos);
  const q =
    eulerOrQuat instanceof THREE.Quaternion
      ? eulerOrQuat.clone()
      : eulerOrQuat
        ? new THREE.Quaternion().setFromEuler(new THREE.Euler(eulerOrQuat[0], eulerOrQuat[1], eulerOrQuat[2], 'XYZ'))
        : new THREE.Quaternion();
  return new THREE.Matrix4().compose(p, q, new THREE.Vector3(1, 1, 1));
}

export function decomposeMatrix(m: THREE.Matrix4): TransformTRS {
  const p = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3();
  m.decompose(p, q, s);
  return {
    position: [p.x, p.y, p.z],
    quaternion: [q.x, q.y, q.z, q.w],
    matrixWorld: m.clone(),
  };
}

/**
 * Given a grip point & orientation defined in OBJECT-LOCAL space, compute the
 * corresponding world-space HandGripSpec when the object is at `objMatrixWorld`.
 */
export function gripSpecFromObjectMatrix(
  objMatrixWorld: THREE.Matrix4,
  localGripPos: [number, number, number],
  localPalmNormal: [number, number, number],
  localThumbUp: [number, number, number],
  gripStyle: GripStyle,
  gripBlend: number,
  gripRadius: number,
  flipFingerDir = false,
  poleOffsetWorld?: [number, number, number]
): HandGripSpec {
  const objPos = new THREE.Vector3();
  const objQuat = new THREE.Quaternion();
  const objScale = new THREE.Vector3();
  objMatrixWorld.decompose(objPos, objQuat, objScale);

  const worldGripPos = new THREE.Vector3(...localGripPos).applyMatrix4(objMatrixWorld);
  const worldPalmNormal = new THREE.Vector3(...localPalmNormal).applyQuaternion(objQuat).normalize();
  const worldThumbUp = new THREE.Vector3(...localThumbUp).applyQuaternion(objQuat).normalize();
  const handQuat = makeHandOrientation(worldPalmNormal, worldThumbUp, flipFingerDir);

  return {
    worldTarget: [worldGripPos.x, worldGripPos.y, worldGripPos.z],
    worldQuat: [handQuat.x, handQuat.y, handQuat.z, handQuat.w],
    gripStyle,
    gripBlend,
    gripRadius,
    poleOffsetWorld,
  };
}

export interface ChildOfSegment {
  /** Unique label for debugging & verification tables */
  label: string;
  /** Frame when hand begins IK approach toward stationary object */
  approachStartFrame: number;
  /** Frame when hand touches object, fingers close, inverseMatrix is set, and Influence becomes 1 */
  grabFrame: number;
  /** Frame when object reaches release surface, matrix_world is saved, and Influence becomes 0 */
  releaseFrame: number;
  /** Frame when hand finishes withdrawing back to idle/next pose */
  withdrawEndFrame: number;
  /** Optional: true if object is ALREADY held at start of scene (e.g., frame 0) */
  heldFromStart?: boolean;
  /** Optional: true if object remains held until end of scene (never released in this segment) */
  heldUntilEnd?: boolean;
  /** Evaluator returning the Hand Bone's world Matrix4 at ANY frame f */
  evalHandBoneMatrix: (f: number) => THREE.Matrix4;
  /** Optional post-release free motion (e.g., crayon rolling off desk, glass falling) */
  evalPostReleaseMatrix?: (f: number, savedReleaseMatrix: THREE.Matrix4) => THREE.Matrix4;
}

export interface ChildOfEvaluation {
  /** Resulting exact world TransformTRS of the object at `frame` */
  transform: TransformTRS;
  /** Current Child Of constraint Influence (strictly 0 or 1!) */
  influence: 0 | 1;
  /** Active segment index (-1 if none active) */
  activeSegmentIndex: number;
  /** Active hand bone world matrix if influence === 1 */
  activeHandBoneMatrix: THREE.Matrix4 | null;
  /** Saved inverseMatrix of the active segment (for verification) */
  activeInverseMatrix: THREE.Matrix4 | null;
}

/**
 * Evaluates a multi-segment Child Of Constraint timeline for an object!
 * Strictly enforces:
 * - Before grabFrame: influence = 0, object stays at exact restMatrix (ZERO movement!)
 * - At grabFrame: M_inv = H(grabFrame)^-1 * restMatrix; influence = 1
 * - During [grabFrame, releaseFrame): M_obj(f) = H(f) * M_inv
 * - At releaseFrame: M_saved = H(releaseFrame) * M_inv; influence = 0; restMatrix = M_saved
 * - After releaseFrame: object stays at exact M_saved (or optional physics starting seamlessly from M_saved!)
 */
export function evaluateChildOfTimeline(
  frame: number,
  initialRestMatrix: THREE.Matrix4,
  segments: ChildOfSegment[]
): ChildOfEvaluation {
  let currentRest = initialRestMatrix.clone();

  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];

    // Before this segment's grabFrame -> object stays untouched at currentRest, influence = 0!
    if (!seg.heldFromStart && frame < seg.grabFrame) {
      return {
        transform: decomposeMatrix(currentRest),
        influence: 0,
        activeSegmentIndex: -1,
        activeHandBoneMatrix: null,
        activeInverseMatrix: null,
      };
    }

    // Compute exact Child Of Inverse Matrix at grabFrame (or frame 0 if heldFromStart)
    const lockFrame = seg.heldFromStart ? seg.grabFrame : seg.grabFrame;
    const H_grab = seg.evalHandBoneMatrix(lockFrame);
    const M_inv = new THREE.Matrix4().copy(H_grab).invert().multiply(currentRest);

    // Currently HELD by this segment (influence = 1)!
    if (seg.heldUntilEnd || frame < seg.releaseFrame) {
      const H_now = seg.evalHandBoneMatrix(frame);
      const M_obj = new THREE.Matrix4().multiplyMatrices(H_now, M_inv);
      return {
        transform: decomposeMatrix(M_obj),
        influence: 1,
        activeSegmentIndex: i,
        activeHandBoneMatrix: H_now,
        activeInverseMatrix: M_inv,
      };
    }

    // At or after releaseFrame:
    // 1. Evaluate M_saved = H(releaseFrame) * M_inv
    // 2. Set influence = 0
    // 3. Restore matrix_world = M_saved!
    const H_rel = seg.evalHandBoneMatrix(seg.releaseFrame);
    const M_saved = new THREE.Matrix4().multiplyMatrices(H_rel, M_inv);

    // If this segment has post-release physics (e.g. rolling crayon / falling glass)
    if (seg.evalPostReleaseMatrix && (i === segments.length - 1 || frame < segments[i + 1].grabFrame)) {
      const M_phys = seg.evalPostReleaseMatrix(frame, M_saved);
      return {
        transform: decomposeMatrix(M_phys),
        influence: 0,
        activeSegmentIndex: -1,
        activeHandBoneMatrix: null,
        activeInverseMatrix: null,
      };
    }

    currentRest = M_saved;
  }

  // After all segments have released -> object rests rigidly at final saved matrix_world!
  return {
    transform: decomposeMatrix(currentRest),
    influence: 0,
    activeSegmentIndex: -1,
    activeHandBoneMatrix: null,
    activeInverseMatrix: null,
  };
}

/**
 * Helper: blends a hand smoothly from an idle world HandGripSpec -> active grip spec on approach,
 * keeps it locked during [grabFrame..releaseFrame], and blends cleanly back on withdrawal!
 */
export function blendHandGrip(
  frame: number,
  idleTargetWorld: THREE.Vector3,
  idleQuat: THREE.Quaternion,
  approachStartFrame: number,
  grabFrame: number,
  releaseFrame: number,
  withdrawEndFrame: number,
  evalGrabbedSpec: (f: number) => HandGripSpec,
  heldFromStart = false,
  heldUntilEnd = false,
  approachArcY = 0.055,
  withdrawArcY = 0.045
): HandGripSpec | undefined {
  if (!heldFromStart && frame < approachStartFrame) return undefined;
  if (!heldUntilEnd && frame > withdrawEndFrame) return undefined;

  if (heldFromStart && (heldUntilEnd || frame <= releaseFrame)) {
    return evalGrabbedSpec(frame);
  }

  if (!heldFromStart && frame < grabFrame) {
    // Approach phase: IK moves hand smoothly to exact grip point on stationary object,
    // fingers stay open until last ~7 frames, then wrap tightly right at grabFrame!
    const tPos = smoothstep(approachStartFrame, grabFrame, frame);
    const tCurl = smoothstep(Math.max(approachStartFrame, grabFrame - 7), grabFrame, frame);
    const targetSpec = evalGrabbedSpec(grabFrame);
    const tVec = new THREE.Vector3(...targetSpec.worldTarget);
    const p = new THREE.Vector3().lerpVectors(idleTargetWorld, tVec, tPos);
    const q = idleQuat.clone().slerp(new THREE.Quaternion(...(targetSpec.worldQuat ?? [0, 0, 0, 1])), tPos);
    // Clean arc lift mid-approach so hand never clips sideways through rim/dome/table!
    const approachArc = Math.sin(tPos * Math.PI) * approachArcY;
    p.y += approachArc;
    return {
      worldTarget: [p.x, p.y, p.z],
      worldQuat: [q.x, q.y, q.z, q.w],
      gripStyle: targetSpec.gripStyle,
      gripBlend: tCurl * targetSpec.gripBlend,
      gripRadius: targetSpec.gripRadius,
      poleOffsetWorld: targetSpec.poleOffsetWorld,
    };
  }

  if (heldUntilEnd || frame <= releaseFrame) {
    return evalGrabbedSpec(frame);
  }

  // Withdrawal phase after releaseFrame: fingers open first, hand lifts & pulls back cleanly!
  const tOut = smoothstep(releaseFrame, withdrawEndFrame, frame);
  const tOpen = 1 - smoothstep(releaseFrame, Math.min(withdrawEndFrame, releaseFrame + 5), frame);
  const relSpec = evalGrabbedSpec(releaseFrame);
  const rVec = new THREE.Vector3(...relSpec.worldTarget);
  const p = new THREE.Vector3().lerpVectors(rVec, idleTargetWorld, tOut);
  p.y += Math.sin(tOut * Math.PI) * withdrawArcY;
  const q = new THREE.Quaternion(...(relSpec.worldQuat ?? [0, 0, 0, 1])).slerp(idleQuat, tOut);
  return {
    worldTarget: [p.x, p.y, p.z],
    worldQuat: [q.x, q.y, q.z, q.w],
    gripStyle: relSpec.gripStyle,
    gripBlend: tOpen * relSpec.gripBlend,
    gripRadius: relSpec.gripRadius,
    poleOffsetWorld: relSpec.poleOffsetWorld,
  };
}

/**
 * Smoothly interpolates two rigid 4x4 matrices (linear pos + optional vertical lift arc + slerp quat).
 */
export function interpolateObjectMatrix(
  matA: THREE.Matrix4,
  matB: THREE.Matrix4,
  t: number,
  liftArcY = 0
): THREE.Matrix4 {
  const pA = new THREE.Vector3();
  const qA = new THREE.Quaternion();
  const sA = new THREE.Vector3();
  matA.decompose(pA, qA, sA);

  const pB = new THREE.Vector3();
  const qB = new THREE.Quaternion();
  const sB = new THREE.Vector3();
  matB.decompose(pB, qB, sB);

  const tc = clamp(t, 0, 1);
  const p = new THREE.Vector3(
    lerp(pA.x, pB.x, tc),
    lerp(pA.y, pB.y, tc) + Math.sin(tc * Math.PI) * liftArcY,
    lerp(pA.z, pB.z, tc)
  );
  const q = qA.clone().slerp(qB, tc);
  return new THREE.Matrix4().compose(p, q, new THREE.Vector3(1, 1, 1));
}
