import * as THREE from 'three';
import type { CharacterId, CharacterPose } from '../characters/Character25D';
import {
  ChildOfEvaluation,
  ChildOfSegment,
  HandGripSpec,
  HandSide,
  blendHandGrip,
  composeMatrix,
  decomposeMatrix,
  evaluateChildOfTimeline,
  interpolateObjectMatrix,
  makeCylinderGripOrientation,
  makeHandOrientationFP,
  makePinchOrientation,
  solveCharacterArmIK,
} from '../characters/handRigIK';
import {
  actionCurve,
  clamp,
  keyframeBlend,
  lerp,
  smoothstep,
  snappyEase,
  speechMouth,
} from '../characters/motionEngine';

// ============================================================
// EXACT MEASURED SURFACE HEIGHTS (FROM PUBLIC/MODELS/*.GLB)
// ============================================================
export const SURFACE = {
  FLOOR_Y: 0.0,
  DINING_TABLE_WOOD_Y: 0.75, // Plank_0..4 top: 0.732 + 0.018
  DINING_TABLE_RUNNER_Y: 0.756, // Runner_Top (|z| <= 0.15): 0.753 + 0.003
  PLATE_WELL_OFFSET_Y: 0.008, // PlateBody inner well floor above plate origin
  STUDY_DESK_Y: 0.66, // LampBase / Crayon_0 bottom = 0.660
  DRAWING_PAPER_Y: 0.6615, // Paper sheet resting cleanly on study desk
  NOTE_PAPER_Y: 0.7565, // Note sheet resting cleanly on dining table runner
  CRAYON_RADIUS: 0.0085, // Rolling red crayon radius (center = surfaceY + 0.0085)
  POS_RONDA_PLINTH_Y: 0.3645, // pos_ronda at y=0.10 + PlinthCap top 0.2645
} as const;

export interface InteractionScheduleEntry {
  episode: 1 | 2;
  objectId: string;
  objectName: string;
  characterId: CharacterId;
  handSide: HandSide;
  approachStartFrame: number;
  grabFrame: number;
  midFrame: number;
  releaseFrame: number;
  withdrawEndFrame: number;
  heldFromStart?: boolean;
  heldUntilEnd?: boolean;
  restSurfaceBeforeY: number;
  restSurfaceAfterY: number;
  objectBottomOffsetY: number; // local bottom offset (0 for GLB grounded at minY=0, -0.0085 for horizontal crayon cylinder)
}

// ============================================================
// MASTER INTERACTION SCHEDULE (EPISODE 1 & EPISODE 2)
// ============================================================
export const INTERACTION_SCHEDULE: InteractionScheduleEntry[] = [
  // --- EPISODE 1 ---
  {
    episode: 1,
    objectId: 'ep1_piring',
    objectName: 'Piring Keramik (Ep 1)',
    characterId: 'nek_sumi',
    handSide: 'right',
    approachStartFrame: 0,
    grabFrame: 10,
    midFrame: 20,
    releaseFrame: 30,
    withdrawEndFrame: 36,
    restSurfaceBeforeY: SURFACE.DINING_TABLE_RUNNER_Y,
    restSurfaceAfterY: SURFACE.DINING_TABLE_RUNNER_Y,
    objectBottomOffsetY: 0,
  },
  {
    episode: 1,
    objectId: 'ep1_tudung_nek',
    objectName: 'Tudung Saji — Nek Sumi (Ep 1)',
    characterId: 'nek_sumi',
    handSide: 'right',
    approachStartFrame: 36,
    grabFrame: 42,
    midFrame: 51,
    releaseFrame: 60,
    withdrawEndFrame: 68,
    restSurfaceBeforeY: SURFACE.DINING_TABLE_WOOD_Y,
    restSurfaceAfterY: SURFACE.DINING_TABLE_RUNNER_Y,
    objectBottomOffsetY: 0,
  },
  {
    episode: 1,
    objectId: 'ep1_paha_ayam',
    objectName: 'Paha Ayam Goreng (Ep 1)',
    characterId: 'dimas',
    handSide: 'right',
    approachStartFrame: 452,
    grabFrame: 468,
    midFrame: 488,
    releaseFrame: 510,
    withdrawEndFrame: 526,
    restSurfaceBeforeY: SURFACE.DINING_TABLE_RUNNER_Y + SURFACE.PLATE_WELL_OFFSET_Y,
    restSurfaceAfterY: SURFACE.FLOOR_Y,
    objectBottomOffsetY: 0,
  },
  {
    episode: 1,
    objectId: 'ep1_krayon',
    objectName: 'Krayon Merah (Ep 1)',
    characterId: 'dimas',
    handSide: 'right',
    approachStartFrame: 600,
    grabFrame: 614,
    midFrame: 720,
    releaseFrame: 868,
    withdrawEndFrame: 874,
    restSurfaceBeforeY: SURFACE.STUDY_DESK_Y,
    restSurfaceAfterY: SURFACE.STUDY_DESK_Y,
    objectBottomOffsetY: -SURFACE.CRAYON_RADIUS,
  },
  {
    episode: 1,
    objectId: 'ep1_kertas_gambar',
    objectName: 'Kertas Gambar (Ep 1)',
    characterId: 'dimas',
    handSide: 'left',
    approachStartFrame: 604,
    grabFrame: 620,
    midFrame: 636,
    releaseFrame: 866,
    withdrawEndFrame: 873,
    restSurfaceBeforeY: SURFACE.DRAWING_PAPER_Y,
    restSurfaceAfterY: SURFACE.DRAWING_PAPER_Y,
    objectBottomOffsetY: 0,
  },
  {
    episode: 1,
    objectId: 'ep1_tudung_dimas',
    objectName: 'Tudung Saji — Dimas (Ep 1)',
    characterId: 'dimas',
    handSide: 'right',
    approachStartFrame: 1584,
    grabFrame: 1598,
    midFrame: 1616,
    releaseFrame: 1634,
    withdrawEndFrame: 1644,
    restSurfaceBeforeY: SURFACE.DINING_TABLE_RUNNER_Y,
    restSurfaceAfterY: SURFACE.DINING_TABLE_WOOD_Y,
    objectBottomOffsetY: 0,
  },
  {
    episode: 1,
    objectId: 'ep1_kertas_catatan',
    objectName: 'Kertas Catatan "Ibu jemput Bagas." (Ep 1)',
    characterId: 'dimas',
    handSide: 'left',
    approachStartFrame: 1642,
    grabFrame: 1658,
    midFrame: 1705,
    releaseFrame: 1748,
    withdrawEndFrame: 1762,
    restSurfaceBeforeY: SURFACE.NOTE_PAPER_Y,
    restSurfaceAfterY: SURFACE.NOTE_PAPER_Y,
    objectBottomOffsetY: 0,
  },

  // --- EPISODE 2 ---
  {
    episode: 2,
    objectId: 'ep2_payung',
    objectName: 'Payung Hijau Pudar (Ep 2)',
    characterId: 'nek_sumi',
    handSide: 'right',
    approachStartFrame: 4,
    grabFrame: 22,
    midFrame: 145,
    releaseFrame: 874,
    withdrawEndFrame: 890,
    restSurfaceBeforeY: SURFACE.POS_RONDA_PLINTH_Y,
    restSurfaceAfterY: SURFACE.POS_RONDA_PLINTH_Y,
    objectBottomOffsetY: 0,
  },
  {
    episode: 2,
    objectId: 'ep2_kertas_catatan',
    objectName: 'Kertas Catatan — Flashback (Ep 2)',
    characterId: 'dimas',
    handSide: 'right',
    approachStartFrame: 210,
    grabFrame: 220,
    midFrame: 230,
    releaseFrame: 240,
    withdrawEndFrame: 247,
    restSurfaceBeforeY: SURFACE.NOTE_PAPER_Y,
    restSurfaceAfterY: SURFACE.NOTE_PAPER_Y,
    objectBottomOffsetY: 0,
  },
  {
    episode: 2,
    objectId: 'ep2_bungkusan_daun',
    objectName: 'Bungkusan Daun Pisang (Ep 2)',
    characterId: 'nek_sumi',
    handSide: 'left',
    // Placed onto Pos Ronda plinth before hug (release 1068), then picked back up via IK (approach 1244 -> grab 1260 -> lifted 1290+)!
    approachStartFrame: 1244,
    grabFrame: 1260,
    midFrame: 1295,
    releaseFrame: 1068,
    withdrawEndFrame: 1082,
    restSurfaceBeforeY: SURFACE.POS_RONDA_PLINTH_Y,
    restSurfaceAfterY: SURFACE.POS_RONDA_PLINTH_Y,
    objectBottomOffsetY: 0,
  },
  {
    episode: 2,
    objectId: 'ep2_kotak_kado_nek',
    objectName: 'Kotak Kado — Nek Sumi (Ep 2)',
    characterId: 'nek_sumi',
    handSide: 'right',
    approachStartFrame: 1392,
    grabFrame: 1412,
    midFrame: 1435,
    releaseFrame: 1458,
    withdrawEndFrame: 1474,
    restSurfaceBeforeY: SURFACE.DINING_TABLE_RUNNER_Y,
    restSurfaceAfterY: SURFACE.DINING_TABLE_RUNNER_Y,
    objectBottomOffsetY: 0,
  },
  {
    episode: 2,
    objectId: 'ep2_kotak_kado_dimas',
    objectName: 'Kotak Kado — Dimas (Ep 2)',
    characterId: 'dimas',
    handSide: 'right',
    approachStartFrame: 1474,
    grabFrame: 1492,
    midFrame: 1512,
    releaseFrame: 1536,
    withdrawEndFrame: 1550,
    restSurfaceBeforeY: SURFACE.DINING_TABLE_RUNNER_Y,
    restSurfaceAfterY: SURFACE.DINING_TABLE_RUNNER_Y,
    objectBottomOffsetY: 0,
  },
  {
    episode: 2,
    objectId: 'ep2_gelas_ratih',
    objectName: 'Gelas Minum — Ratih (Ep 2)',
    characterId: 'ratih',
    handSide: 'right',
    approachStartFrame: 1380,
    grabFrame: 1380,
    midFrame: 1480,
    releaseFrame: 1542,
    withdrawEndFrame: 1556,
    heldFromStart: true,
    restSurfaceBeforeY: 0,
    restSurfaceAfterY: 0,
    objectBottomOffsetY: 0,
  },
];

// ============================================================
// HELPER: COMPUTE HAND GRIP SPEC FROM DESIRED OBJECT MATRIX
// ============================================================
function makePlateRightRimGrip(objMat: THREE.Matrix4, gripBlend: number): HandGripSpec {
  // Nek Sumi stands at -Z facing +Z -> her RIGHT hand (-X side of plate) pinches plate outer rim
  const localRim = new THREE.Vector3(-0.129, 0.027, -0.025);
  const worldPos = localRim.clone().applyMatrix4(objMat);
  const qObj = new THREE.Quaternion();
  objMat.decompose(new THREE.Vector3(), qObj, new THREE.Vector3());
  const intoEdge = new THREE.Vector3(0.96, 0, 0.28).applyQuaternion(qObj).normalize();
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(qObj).normalize();
  const qHand = makePinchOrientation(intoEdge, up);
  return {
    worldTarget: [worldPos.x, worldPos.y, worldPos.z],
    worldQuat: [qHand.x, qHand.y, qHand.z, qHand.w],
    gripStyle: 'pinch_edge',
    gripBlend,
    gripRadius: 0.004,
    poleOffsetWorld: [0.02, -0.06, -0.22], // Natural relaxed elbow tucked behind torso, clear of tabletop & tudung!
  };
}

function makePlateLeftRimGrip(objMat: THREE.Matrix4, gripBlend: number): HandGripSpec {
  // Nek Sumi's LEFT hand (+X side of plate) pinches opposite outer rim
  const localRim = new THREE.Vector3(0.129, 0.027, -0.025);
  const worldPos = localRim.clone().applyMatrix4(objMat);
  const qObj = new THREE.Quaternion();
  objMat.decompose(new THREE.Vector3(), qObj, new THREE.Vector3());
  const intoEdge = new THREE.Vector3(-0.96, 0, 0.28).applyQuaternion(qObj).normalize();
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(qObj).normalize();
  const qHand = makePinchOrientation(intoEdge, up);
  return {
    worldTarget: [worldPos.x, worldPos.y, worldPos.z],
    worldQuat: [qHand.x, qHand.y, qHand.z, qHand.w],
    gripStyle: 'pinch_edge',
    gripBlend,
    gripRadius: 0.004,
    poleOffsetWorld: [-0.02, -0.06, -0.22], // Natural relaxed elbow tucked behind torso!
  };
}

function makeTudungHandleGrip(objMat: THREE.Matrix4, gripBlend: number, side: HandSide): HandGripSpec {
  // TopHandle arch apex is at local (0, 0.242, 0), tube radius = 0.007m, bar runs along local X!
  const localHandle = new THREE.Vector3(0, 0.242, 0);
  const worldPos = localHandle.clone().applyMatrix4(objMat);
  const qObj = new THREE.Quaternion();
  objMat.decompose(new THREE.Vector3(), qObj, new THREE.Vector3());
  const axisThumb = new THREE.Vector3(1, 0, 0).applyQuaternion(qObj).normalize();
  const palmNormal = new THREE.Vector3(0, -1, 0).applyQuaternion(qObj).normalize();
  const qHand = makeCylinderGripOrientation(axisThumb, palmNormal, side);
  return {
    worldTarget: [worldPos.x, worldPos.y, worldPos.z],
    worldQuat: [qHand.x, qHand.y, qHand.z, qHand.w],
    gripStyle: 'cylinder_wrap',
    gripBlend,
    gripRadius: 0.0075,
    poleOffsetWorld: [-0.06, 0.26, -0.06],
  };
}

function makeChickenBoneGrip(objMat: THREE.Matrix4, gripBlend: number): HandGripSpec {
  // BoneStem center at local (0.050, 0.0381, 0.0003), cylinder runs along local X, radius = 0.0078m
  const localBone = new THREE.Vector3(0.050, 0.0381, 0.0003);
  const worldPos = localBone.clone().applyMatrix4(objMat);
  const qObj = new THREE.Quaternion();
  objMat.decompose(new THREE.Vector3(), qObj, new THREE.Vector3());
  const axisThumb = new THREE.Vector3(-1, 0, 0).applyQuaternion(qObj).normalize();
  const palmNormal = new THREE.Vector3(0, -1, 0).applyQuaternion(qObj).normalize();
  const qHand = makeCylinderGripOrientation(axisThumb, palmNormal, 'right');
  return {
    worldTarget: [worldPos.x, worldPos.y, worldPos.z],
    worldQuat: [qHand.x, qHand.y, qHand.z, qHand.w],
    gripStyle: 'cylinder_wrap',
    gripBlend,
    gripRadius: 0.008,
    poleOffsetWorld: [0.18, 0.26, 0.14], // Keep right elbow cleanly outward & above table/torso!
  };
}

function makeCrayonGrip(objMat: THREE.Matrix4, gripBlend: number, uprightWeight = 1.0): HandGripSpec {
  // Red crayon cylinder along local Y (length 0.095, r = 0.0085), tip at y = -0.0475, grip near y = +0.004
  const localShaft = new THREE.Vector3(0, 0.004, 0);
  const worldPos = localShaft.clone().applyMatrix4(objMat);
  const qObj = new THREE.Quaternion();
  objMat.decompose(new THREE.Vector3(), qObj, new THREE.Vector3());
  const axisThumb = new THREE.Vector3(0, 1, 0).applyQuaternion(qObj).normalize();
  // When crayon lies flat on desk (uprightWeight=0), palm faces straight DOWN from ABOVE the desk (zero wood clipping!);
  // as it tilts upright to draw (uprightWeight=1), palm smoothly angles into natural tripod writing pose!
  const palmFlat = new THREE.Vector3(-0.22, -0.95, -0.22).normalize();
  const palmDraw = new THREE.Vector3(-0.72, -0.48, -0.50).normalize();
  const palmNormal = palmFlat.lerp(palmDraw, clamp(uprightWeight, 0, 1)).normalize();
  const qHand = makeCylinderGripOrientation(axisThumb, palmNormal, 'right');
  return {
    worldTarget: [worldPos.x, worldPos.y, worldPos.z],
    worldQuat: [qHand.x, qHand.y, qHand.z, qHand.w],
    gripStyle: 'tripod_pen',
    gripBlend,
    gripRadius: SURFACE.CRAYON_RADIUS,
    poleOffsetWorld: [0.22, 0.56, 0.08], // Keep seated elbow strictly ABOVE 0.66m study desk!
  };
}

function makePaperEdgeGrip(
  objMat: THREE.Matrix4,
  localEdge: [number, number, number],
  localIntoPaper: [number, number, number],
  gripBlend: number,
  tableFlat = false,
  poleOffsetWorld: [number, number, number] = [0, 0.36, 0]
): HandGripSpec {
  const worldPos = new THREE.Vector3(...localEdge).applyMatrix4(objMat);
  const qObj = new THREE.Quaternion();
  objMat.decompose(new THREE.Vector3(), qObj, new THREE.Vector3());
  const into = new THREE.Vector3(...localIntoPaper).applyQuaternion(qObj).normalize();
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(qObj).normalize();
  const qHand = makePinchOrientation(into, up);
  return {
    worldTarget: [worldPos.x, worldPos.y, worldPos.z],
    worldQuat: [qHand.x, qHand.y, qHand.z, qHand.w],
    gripStyle: tableFlat ? 'paper_flat' : 'pinch_edge',
    gripBlend,
    gripRadius: 0.0018,
    poleOffsetWorld, // Keep elbow & curved arm strictly ABOVE desk/tabletop!
  };
}

function makeUmbrellaHandleGrip(objMat: THREE.Matrix4, gripBlend: number): HandGripSpec {
  // umbrella_open.glb scaled 0.95: brown wooden JHandle vertical stem sits cleanly at local y = 0.095 (below steel collar!)
  const localStem = new THREE.Vector3(0, 0.096 * 0.95, 0);
  const worldPos = localStem.clone().applyMatrix4(objMat);
  const qObj = new THREE.Quaternion();
  objMat.decompose(new THREE.Vector3(), qObj, new THREE.Vector3());
  const axisThumb = new THREE.Vector3(0, 1, 0).applyQuaternion(qObj).normalize();
  const palmNormal = new THREE.Vector3(0.85, 0, -0.52).applyQuaternion(qObj).normalize();
  const qHand = makeCylinderGripOrientation(axisThumb, palmNormal, 'right');
  return {
    worldTarget: [worldPos.x, worldPos.y, worldPos.z],
    worldQuat: [qHand.x, qHand.y, qHand.z, qHand.w],
    gripStyle: 'cylinder_wrap',
    gripBlend,
    gripRadius: 0.0108,
    poleOffsetWorld: [-0.08, -0.22, -0.18], // Natural relaxed downward-back elbow when holding umbrella!
  };
}

function makeBananaParcelGrip(objMat: THREE.Matrix4, gripBlend: number): HandGripSpec {
  // banana_parcel.glb: local center (0, 0.040, 0), height 0.082m, depth 0.136m (radius ~0.048m)
  // Overhead-side grasp: palm sits cleanly ABOVE/OUTSIDE top-back leaf surface so forearm NEVER penetrates parcel or plinth!
  const localCenter = new THREE.Vector3(0, 0.040, 0);
  const worldPos = localCenter.clone().applyMatrix4(objMat);
  const qObj = new THREE.Quaternion();
  objMat.decompose(new THREE.Vector3(), qObj, new THREE.Vector3());
  // +Z palm normal points DOWN-INWARD onto top-outer leaf; +X fingerForward wraps cleanly over front curve!
  const fingerFwd = new THREE.Vector3(0.08, -0.44, 0.89).applyQuaternion(qObj).normalize();
  const palmNormal = new THREE.Vector3(-0.34, -0.86, -0.38).applyQuaternion(qObj).normalize();
  const qHand = makeHandOrientationFP(fingerFwd, palmNormal);
  // Orient left elbow pole in PARCEL/CHARACTER LOCAL SPACE so forearm ALWAYS enters from
  // behind-above-outer (+X, +Y, -Z) regardless of Nek Sumi's facing angle — zero leaf clipping & natural pose!
  const lowT = clamp((0.75 - worldPos.y) / 0.35, 0, 1);
  const poleWorld = new THREE.Vector3(0.14, lerp(0.08, 0.24, lowT), -0.22).applyQuaternion(qObj);
  return {
    worldTarget: [worldPos.x, worldPos.y, worldPos.z],
    worldQuat: [qHand.x, qHand.y, qHand.z, qHand.w],
    gripStyle: 'parcel_cradle',
    gripBlend,
    gripRadius: 0.052, // Exact ellipsoid match in Arm3DWithGrip keeps all 5 digits cleanly outside leaf!
    poleOffsetWorld: [poleWorld.x, poleWorld.y, poleWorld.z],
  };
}

function makeBoxSideGrip(
  objMat: THREE.Matrix4,
  sideSignX: 1 | -1, // +1 = box +X wall, -1 = box -X wall
  holderFacesPlusZ: boolean,
  gripBlend: number
): HandGripSpec {
  // brown_box.glb: halfW = 0.119 (with twine), height = 0.099 -> side wall at x = sideSignX * 0.121, y = 0.056
  const localWall = new THREE.Vector3(sideSignX * 0.121, 0.056, holderFacesPlusZ ? -0.015 : 0.015);
  const worldPos = localWall.clone().applyMatrix4(objMat);
  const qObj = new THREE.Quaternion();
  objMat.decompose(new THREE.Vector3(), qObj, new THREE.Vector3());
  const zDir = holderFacesPlusZ ? 1 : -1;
  const fingerFwd = new THREE.Vector3(0, -0.22, zDir * 0.975).applyQuaternion(qObj).normalize();
  const palmNormal = new THREE.Vector3(-sideSignX, 0, 0).applyQuaternion(qObj).normalize();
  const qHand = makeHandOrientationFP(fingerFwd, palmNormal);
  return {
    worldTarget: [worldPos.x, worldPos.y, worldPos.z],
    worldQuat: [qHand.x, qHand.y, qHand.z, qHand.w],
    gripStyle: 'cradle_box',
    gripBlend,
    gripRadius: 0.004,
    poleOffsetWorld: [sideSignX * 0.10, 0.28, -zDir * 0.08], // Keep elbows cleanly ABOVE table!
  };
}

function makeGlassGrip(objMat: THREE.Matrix4, gripBlend: number): HandGripSpec {
  // drinking_glass.glb scaled 1.15: cylinder radius ~0.035 * 1.15 = 0.040m, mid height y = 0.058 * 1.15 = 0.067m
  const localMid = new THREE.Vector3(0, 0.064, 0);
  const worldPos = localMid.clone().applyMatrix4(objMat);
  const qObj = new THREE.Quaternion();
  objMat.decompose(new THREE.Vector3(), qObj, new THREE.Vector3());
  const axisThumb = new THREE.Vector3(0, 1, 0).applyQuaternion(qObj).normalize();
  const palmNormal = new THREE.Vector3(0.35, 0, -0.94).applyQuaternion(qObj).normalize();
  const qHand = makeCylinderGripOrientation(axisThumb, palmNormal, 'right');
  return {
    worldTarget: [worldPos.x, worldPos.y, worldPos.z],
    worldQuat: [qHand.x, qHand.y, qHand.z, qHand.w],
    gripStyle: 'cylinder_wrap',
    gripBlend,
    gripRadius: 0.039,
  };
}

// ============================================================
// EPISODE 1 FULL INTERACTION SOLVER
// ============================================================

export interface Episode1FrameState {
  nekVisible: boolean;
  dimasVisible: boolean;
  nekPose: CharacterPose;
  dimasPose: CharacterPose;
  plate: ChildOfEvaluation;
  chicken: ChildOfEvaluation;
  chickenVisible: boolean;
  tudung: ChildOfEvaluation;
  crayon: ChildOfEvaluation;
  drawingPaper: ChildOfEvaluation;
  tremblingNote: ChildOfEvaluation;
  showTremblingNote: boolean;
  doorOpenAngle: number;
}

// Base character poses for Episode 1 (preserving exact story beats & camera framing!)
function getEp1BasePoses(frame: number): {
  nekVisible: boolean;
  dimasVisible: boolean;
  nekPose: CharacterPose;
  dimasPose: CharacterPose;
} {
  // --- NEK SUMI ---
  let nekVisible = true;
  let nekPose: CharacterPose = {
    position: [0.02, 0, -0.58],
    rotationY: 0,
    expression: 'warm_smile',
    livingEnergy: 1.0,
  };

  if (frame < 210) {
    const placeT = snappyEase(frame, 10, 20, 0.04);
    const tudungT = snappyEase(frame, 42, 18, 0.04);
    const hearDoor = snappyEase(frame, 126, 18, 0.09);
    const joyClasp = snappyEase(frame, 162, 16, 0.12);
    // Stand comfortably close to back edge of dining table (-0.44) while placing plate & tudung!
    const tableStepBack = snappyEase(frame, 66, 26, 0);
    const leanForPlate = 0.24 * (1 - hearDoor);

    nekPose = {
      position: [
        lerp(0.10, 0.02, placeT) - tudungT * 0.08 + tableStepBack * 0.08,
        0,
        lerp(-0.52, -0.62, tableStepBack),
      ],
      rotationY: lerp(0.05, 0.24, hearDoor),
      torsoLeanX: leanForPlate + 0.06 * hearDoor - joyClasp * 0.04,
      headYaw: lerp(-0.12, 0.26, hearDoor),
      headPitch: lerp(0.28, -0.06, hearDoor),
      headRoll: Math.sin(frame * 0.08) * 0.04 + joyClasp * 0.08,
      eyeLookX: hearDoor * 0.5,
      expression: 'warm_smile',
      mouthOpen: Math.max(
        speechMouth(frame, 66, 122, 3),
        speechMouth(frame, 168, 206, 9)
      ),
      rightHandTarget:
        frame < 68
          ? [-0.14, 0.42, 0.24]
          : [
              lerp(-0.22, -0.09, joyClasp),
              lerp(0.36, 0.48, joyClasp),
              lerp(0.28, 0.26, joyClasp),
            ],
      leftHandTarget:
        frame < 126
          ? [0.18, 0.36 + Math.sin(frame * 0.12) * 0.02, 0.24]
          : [
              lerp(0.22, 0.09, joyClasp),
              lerp(0.34, 0.48, joyClasp),
              lerp(0.30, 0.26, joyClasp),
            ],
    };
  } else if (frame < 425) {
    const walkAway = snappyEase(frame, 365, 58, 0);
    const gest = Math.sin((frame - 315) * 0.24) * 0.08 * (frame >= 312 && frame < 385 ? 1 : 0);
    nekPose = {
      position: [lerp(0.06, 2.25, walkAway), 0, lerp(-0.56, -0.25, walkAway)],
      rotationY: lerp(0.18, Math.PI / 2, snappyEase(frame, 360, 18, 0.05)),
      walkWeight: frame >= 362 ? 1.0 : 0.12,
      torsoLeanX: 0.08,
      headYaw: lerp(0.15, -0.1, walkAway),
      headPitch: Math.sin(frame * 0.18) * 0.06,
      expression: 'warm_smile',
      mouthOpen: speechMouth(frame, 318, 396, 5),
      rightHandTarget: frame < 365 ? [-0.18 + gest, 0.44 + gest * 0.6, 0.36] : undefined,
      leftHandTarget: frame < 365 ? [0.20, 0.36 - gest * 0.4, 0.24] : undefined,
    };
  } else if (frame < 600) {
    nekVisible = false;
  } else if (frame < 1440) {
    const enterT = snappyEase(frame, 750, 58, 0);
    const shockT = actionCurve(frame, 882, 18, 0.10, 0.14);
    const cryT = snappyEase(frame, 1085, 32, 0.04);
    const sobCycle = Math.sin(frame * 0.34);

    nekPose = {
      position: [
        lerp(0.65, -0.78, enterT) + shockT * 0.20,
        0,
        lerp(-0.55, -0.82, enterT) - shockT * 0.04,
      ],
      rotationY: -0.78,
      walkWeight: frame >= 750 && frame < 808 ? 0.95 : 0,
      torsoLeanX: frame < 882 ? 0.14 : lerp(-0.12, 0.28, cryT),
      torsoTiltZ: cryT * sobCycle * 0.06,
      headPitch:
        frame < 882
          ? 0.16 + Math.sin(frame * 0.12) * 0.04
          : lerp(-0.10, 0.24 + sobCycle * 0.05, cryT),
      headYaw: Math.sin(frame * 0.11) * (cryT > 0.3 ? 0.14 : 0.04),
      expression: frame < 880 ? 'warm_smile' : frame < 1090 ? 'shocked' : 'crying',
      mouthOpen: Math.max(
        speechMouth(frame, 780, 866, 11),
        speechMouth(frame, 1096, 1244, 15)
      ),
      tearsAmount: cryT,
      rightHandTarget:
        frame < 880
          ? [-0.16, 0.42 + Math.sin(frame * 0.16) * 0.04, 0.32]
          : frame < 1090
            ? [-0.11, 0.58, 0.26]
            : [-0.09 + Math.sin(frame * 0.28) * 0.03, 0.64 + Math.cos(frame * 0.28) * 0.03, 0.25],
      leftHandTarget:
        frame < 880
          ? [0.18, 0.34, 0.24]
          : frame < 1090
            ? [0.11, 0.56, 0.26]
            : [0.10, 0.52 + sobCycle * 0.03, 0.24],
    };
  } else {
    nekVisible = false;
  }

  // --- DIMAS ---
  let dimasVisible = true;
  let dimasPose: CharacterPose = {
    position: [0.46, 0, 2.95],
    rotationY: Math.PI,
    expression: 'annoyed',
  };

  if (frame < 130) {
    dimasVisible = false;
  } else if (frame < 425) {
    const walkIn = snappyEase(frame, 130, 105, 0);
    const pointSelf = actionCurve(frame, 238, 22, 0.15, 0.15);
    const exasperated = snappyEase(frame, 355, 22, 0.06);

    dimasPose = {
      position: [lerp(0.46, 0.22, walkIn), 0, lerp(2.95, 1.02, walkIn)],
      rotationY: Math.PI + 0.12,
      walkWeight: frame >= 130 && frame < 236 ? 1.0 : 0,
      torsoLeanX: lerp(0.06, -0.06, pointSelf) + exasperated * 0.16,
      squashY: 1 - exasperated * 0.05,
      headPitch: lerp(0.0, -0.06, pointSelf) + exasperated * 0.18,
      headYaw: Math.sin(frame * 0.14) * 0.08,
      eyeLookY: exasperated * 0.6,
      expression: 'annoyed',
      mouthOpen: speechMouth(frame, 242, 298, 7),
      rightHandTarget:
        frame >= 235 && frame < 320
          ? [lerp(-0.22, -0.05, pointSelf), lerp(0.28, 0.42, pointSelf), lerp(0.12, 0.26, pointSelf)]
          : undefined,
      leftHandTarget: frame >= 350 ? [0.22, 0.28, 0.10] : undefined,
    };
  } else if (frame < 600) {
    // Steps right up to front edge of dining table (z = 0.50) to grab chicken bone cleanly ->
    // turns & crouches at [0.42, 0, 0.66] to set chicken flush onto floor at [0.64, 0, 0.68] for cat!
    const toTable = smoothstep(425, 456, frame);
    const toCat = smoothstep(470, 506, frame);
    const crouch = smoothstep(478, 508, frame);
    const lookAround = keyframeBlend(frame, [
      [425, 0.0],
      [442, 0.72],
      [454, -0.35],
      [472, 0.15],
    ]);

    const px = lerp(lerp(0.22, 0.22, toTable), 0.44, toCat);
    const pz = lerp(lerp(1.02, 0.49, toTable), 0.64, toCat);
    const ry = lerp(lerp(Math.PI + 0.12, Math.PI + 0.16, toTable), Math.PI / 2 - 0.06, toCat);

    dimasPose = {
      position: [px, 0, pz],
      rotationY: ry,
      walkWeight: (frame >= 425 && frame < 458) || (frame >= 472 && frame < 502) ? 0.85 : 0,
      crouchY: crouch * 0.29,
      torsoLeanX: lerp(0.26 * toTable, 0.48, crouch),
      headYaw: lookAround * (1 - toCat),
      headPitch: lerp(0.18 * toTable, 0.34, crouch),
      expression: frame >= 522 ? 'warm_smile' : 'deadpan',
      rightHandTarget: [-0.14, lerp(0.32, 0.16, crouch), 0.22],
      leftHandTarget: [0.20, lerp(0.30, 0.18, crouch), 0.22],
    };
  } else if (frame < 1440) {
    const explodeUp = actionCurve(frame, 872, 16, 0.18, 0.16);
    const slam = actionCurve(frame, 880, 14, 0.22, 0.15);
    const turnToNek = snappyEase(frame, 876, 14, 0.10);
    const guiltRecoil = snappyEase(frame, 1085, 34, 0.04);

    // Seated study chair height (+0.09m while sitting) keeps Dimas's shoulders cleanly ABOVE 0.66m desk top!
    dimasPose = {
      position: [-1.72, frame < 878 ? 0.09 : 0, lerp(-0.64, -0.58, explodeUp)],
      rotationY: lerp(Math.PI, 0.85, turnToNek),
      isSitting: frame < 878,
      torsoLeanX:
        frame < 874
          ? 0.28 + Math.sin(frame * 0.22) * 0.02
          : lerp(0.24, -0.08, guiltRecoil),
      squashY: frame >= 872 && frame < 892 ? 1 + Math.sin((frame - 872) * 0.3) * 0.10 : 1,
      headYaw: frame < 874 ? Math.sin(frame * 0.15) * 0.08 : lerp(0.12, -0.06, guiltRecoil),
      headPitch: frame < 874 ? 0.36 : lerp(-0.08, 0.16, guiltRecoil),
      expression: frame < 872 ? 'deadpan' : frame < 965 ? 'angry_shout' : 'shocked',
      mouthOpen: speechMouth(frame, 880, 954, 19),
      rightHandTarget:
        frame < 874
          ? [-0.12, 0.44, 0.24]
          : frame < 965
            ? [-0.26, 0.54 - slam * 0.24, 0.36]
            : [-0.18, 0.26, 0.12],
      leftHandTarget:
        frame < 874
          ? [0.16, 0.44, 0.22]
          : frame < 965
            ? [0.28, 0.48, 0.30]
            : [0.18, 0.26, 0.12],
      livingEnergy: frame >= 965 ? 1.15 : 1.0,
    };
  } else {
    // Scene 5 Cliffhanger: rushes right behind dining table edge (z = -0.49) to lift Tudung Saji & inspect note!
    const rushIn = smoothstep(1555, 1588, frame);
    dimasPose = {
      position: [lerp(-0.95, -0.26, rushIn), 0, lerp(0.45, -0.49, rushIn)],
      rotationY: lerp(Math.PI / 2, 0.06, rushIn),
      walkWeight: frame >= 1555 && frame < 1588 ? 1.0 : 0,
      isRunning: frame >= 1555 && frame < 1578,
      torsoLeanX: 0.26,
      headPitch: 0.34,
      expression: 'shocked',
      rightHandTarget: [-0.14, 0.34, 0.24],
      leftHandTarget: [0.16, 0.32, 0.24],
    };
  }

  return { nekVisible, dimasVisible, nekPose, dimasPose };
}

// --- EPISODE 1 DESIRED TRAJECTORIES (used to compute IK hand targets; objects themselves are strictly driven by Child Of!) ---
const EP1_PLATE_START = composeMatrix([0.16, SURFACE.DINING_TABLE_RUNNER_Y, -0.04], [0, 0, 0]);
const EP1_PLATE_END = composeMatrix([0.10, SURFACE.DINING_TABLE_RUNNER_Y, 0.06], [0, 0, 0]);

function ep1PlateDesired(f: number): THREE.Matrix4 {
  const t = smoothstep(10, 30, f);
  return interpolateObjectMatrix(EP1_PLATE_START, EP1_PLATE_END, t, 0.068);
}

const EP1_TUDUNG_START = composeMatrix([-0.45, SURFACE.DINING_TABLE_WOOD_Y, -0.22], [0, 0, 0]);
const EP1_TUDUNG_MID = composeMatrix([-0.24, SURFACE.DINING_TABLE_RUNNER_Y, -0.06], [0, 0, 0]);
const EP1_TUDUNG_CLIFF_START = composeMatrix([-0.24, SURFACE.DINING_TABLE_RUNNER_Y, -0.04], [0, 0, 0]);
const EP1_TUDUNG_CLIFF_END = composeMatrix([-0.50, SURFACE.DINING_TABLE_WOOD_Y, -0.22], [0, 0.22, 0]);

function ep1TudungNekDesired(f: number): THREE.Matrix4 {
  const t = smoothstep(42, 60, f);
  return interpolateObjectMatrix(EP1_TUDUNG_START, EP1_TUDUNG_MID, t, 0.075);
}

function ep1TudungDimasDesired(f: number): THREE.Matrix4 {
  const t = smoothstep(1598, 1634, f);
  return interpolateObjectMatrix(EP1_TUDUNG_CLIFF_START, EP1_TUDUNG_CLIFF_END, t, 0.18);
}

const EP1_CHICKEN_ON_PLATE_LOCAL = composeMatrix([0, SURFACE.PLATE_WELL_OFFSET_Y, 0], [0, 0.55, 0]);
const EP1_CHICKEN_FLOOR_END = composeMatrix([0.64, SURFACE.FLOOR_Y, 0.68], [0, 0.35, 0]);

function ep1ChickenDesired(f: number, startMat: THREE.Matrix4): THREE.Matrix4 {
  const t = smoothstep(468, 510, f);
  // Smooth outer-right arc so chicken & right arm swing cleanly outside Dimas's torso toward the cat!
  const m = interpolateObjectMatrix(startMat, EP1_CHICKEN_FLOOR_END, t, 0.13);
  const p = new THREE.Vector3();
  const q = new THREE.Quaternion();
  m.decompose(p, q, new THREE.Vector3());
  p.x += Math.sin(t * Math.PI) * 0.11;
  p.z += Math.sin(t * Math.PI) * 0.12;
  return new THREE.Matrix4().compose(p, q, new THREE.Vector3(1, 1, 1));
}

const EP1_CRAYON_START = composeMatrix([-1.56, SURFACE.STUDY_DESK_Y + SURFACE.CRAYON_RADIUS, -0.89], [0, 0.35, Math.PI / 2]);
const EP1_CRAYON_END_DESK = composeMatrix([-1.60, SURFACE.STUDY_DESK_Y + SURFACE.CRAYON_RADIUS, -0.88], [0, 0.42, Math.PI / 2]);

function ep1CrayonDesired(f: number): THREE.Matrix4 {
  if (f <= 614) return EP1_CRAYON_START;
  if (f >= 868) return EP1_CRAYON_END_DESK;
  // Lift cleanly into drawing posture (f 614..632), scribble briskly with tip touching paper (f 632..852), set flat on desk (f 852..868)
  const liftIn = smoothstep(614, 632, f);
  const putDown = smoothstep(852, 868, f);
  const drawW = liftIn * (1 - putDown);
  const scribX = Math.sin(f * 0.72) * 0.055 * drawW;
  const scribZ = Math.cos(f * 0.52) * 0.036 * drawW;

  // Upright angled drawing pose: crayon length 0.095m -> halfLen 0.0475m; tilted 0.42 rad -> center y = 0.662 + 0.0475*cos(0.42) = 0.705m!
  const drawMat = composeMatrix(
    [-1.70 + scribX, 0.705, -0.96 + scribZ],
    [0.32, 0.25, -0.28]
  );

  if (f < 632) {
    return interpolateObjectMatrix(EP1_CRAYON_START, drawMat, liftIn, 0.025);
  }
  if (f > 852) {
    return interpolateObjectMatrix(drawMat, EP1_CRAYON_END_DESK, putDown, 0.025);
  }
  return drawMat;
}

function ep1CrayonPostReleasePhysics(f: number, savedMat: THREE.Matrix4): THREE.Matrix4 {
  if (f < 968) return savedMat; // Motionless on desk while Dimas shouts! (Zero ghost scribbling!)
  const startPos = new THREE.Vector3();
  savedMat.decompose(startPos, new THREE.Quaternion(), new THREE.Vector3());

  if (f < 1010) {
    // Rolls across desk surface (y = 0.6685 -> bottom flush on 0.660!) toward front edge z = -0.771
    const t = clamp((f - 968) / 42, 0, 1);
    const accel = t * t;
    return composeMatrix(
      [lerp(startPos.x, -1.44, accel), SURFACE.STUDY_DESK_Y + SURFACE.CRAYON_RADIUS, lerp(startPos.z, -0.77, accel)],
      [accel * 14, 0.5, Math.PI / 2]
    );
  }
  // Falls off desk edge & bounces twice onto tiled floor, resting flush at y = 0.0085 (bottom = 0.000!)
  const ft = clamp((f - 1010) / 14, 0, 1);
  const bounce1 = f >= 1024 && f < 1038 ? Math.sin(((f - 1024) / 14) * Math.PI) * 0.085 : 0;
  const bounce2 = f >= 1038 && f < 1048 ? Math.sin(((f - 1038) / 10) * Math.PI) * 0.032 : 0;
  const floorRestY = SURFACE.FLOOR_Y + SURFACE.CRAYON_RADIUS;
  const fallY =
    f < 1024
      ? lerp(SURFACE.STUDY_DESK_Y + SURFACE.CRAYON_RADIUS, floorRestY, ft * ft)
      : floorRestY + bounce1 + bounce2;
  const rollAfter = clamp((f - 1010) / 42, 0, 1);
  return composeMatrix(
    [lerp(-1.44, -1.30, rollAfter), fallY, lerp(-0.77, -0.56, rollAfter)],
    [14 + rollAfter * 9, 0.85, Math.PI / 2]
  );
}

const EP1_DRAWING_START = composeMatrix([-1.73, SURFACE.DRAWING_PAPER_Y, -0.99], [0, -0.14, 0]);
const EP1_DRAWING_ADJUSTED = composeMatrix([-1.72, SURFACE.DRAWING_PAPER_Y, -0.97], [0, -0.05, 0]);

function ep1DrawingPaperDesired(f: number): THREE.Matrix4 {
  const t = smoothstep(620, 648, f);
  return interpolateObjectMatrix(EP1_DRAWING_START, EP1_DRAWING_ADJUSTED, t, 0.003);
}

const EP1_NOTE_REST = composeMatrix([-0.24, SURFACE.NOTE_PAPER_Y, -0.02], [0, -0.10, 0]);
const EP1_NOTE_HELD = composeMatrix([-0.23, SURFACE.NOTE_PAPER_Y + 0.068, -0.01], [0.24, -0.08, 0.03]);

function ep1NoteDesired(f: number): THREE.Matrix4 {
  if (f <= 1658 || f >= 1748) return EP1_NOTE_REST;
  const liftIn = smoothstep(1658, 1682, f);
  const putDown = smoothstep(1726, 1748, f);
  const holdW = liftIn * (1 - putDown);
  const tremble = Math.sin(f * 0.85) * 0.0022 * holdW;
  const m = interpolateObjectMatrix(EP1_NOTE_REST, EP1_NOTE_HELD, holdW, 0);
  const p = new THREE.Vector3();
  const q = new THREE.Quaternion();
  m.decompose(p, q, new THREE.Vector3());
  p.x += tremble;
  p.y += Math.cos(f * 0.7) * 0.0015 * holdW;
  return new THREE.Matrix4().compose(p, q, new THREE.Vector3(1, 1, 1));
}

// Compute idle hand reference (world pos & quat) for clean approach/withdraw blending
function getIdleHandWorld(
  id: CharacterId,
  f: number,
  basePose: CharacterPose,
  side: HandSide
): { pos: THREE.Vector3; quat: THREE.Quaternion } {
  const sol = solveCharacterArmIK(id, f, basePose, side, undefined, 0);
  return { pos: sol.handBonePos, quat: sol.handBoneQuat };
}

// Solve Episode 1 hand grips for Nek Sumi & Dimas at any frame f
function evalEp1HandGrips(frame: number, basePoses: ReturnType<typeof getEp1BasePoses>) {
  let nekRightGrip: HandGripSpec | undefined;
  let nekLeftGrip: HandGripSpec | undefined;
  let dimasRightGrip: HandGripSpec | undefined;
  let dimasLeftGrip: HandGripSpec | undefined;

  // 1. Nek Sumi Right & Left hands: Plate (f 0..36) -> Tudung Saji Right hand (f 34..68)
  if (frame <= 36) {
    const idleR = getIdleHandWorld('nek_sumi', frame, basePoses.nekPose, 'right');
    const idleL = getIdleHandWorld('nek_sumi', frame, basePoses.nekPose, 'left');
    nekRightGrip = blendHandGrip(
      frame,
      idleR.pos,
      idleR.quat,
      0,
      10,
      30,
      36,
      (f) => makePlateRightRimGrip(ep1PlateDesired(f), 1.0)
    );
    nekLeftGrip = blendHandGrip(
      frame,
      idleL.pos,
      idleL.quat,
      0,
      10,
      30,
      36,
      (f) => makePlateLeftRimGrip(ep1PlateDesired(f), 1.0)
    );
  }
  if (frame >= 36 && frame <= 68) {
    const idleR = getIdleHandWorld('nek_sumi', frame, basePoses.nekPose, 'right');
    nekRightGrip = blendHandGrip(
      frame,
      idleR.pos,
      idleR.quat,
      36,
      42,
      60,
      68,
      (f) => makeTudungHandleGrip(ep1TudungNekDesired(f), 1.0, 'right'),
      false,
      false,
      0.20, // High vertical arc cleanly OVER the woven bamboo dome (zero clipping!)
      0.14
    );
  }

  // 2. Dimas Right hand: Fried Chicken Drumstick (f 452..526)
  if (frame >= 452 && frame <= 526) {
    const idleR = getIdleHandWorld('dimas', frame, basePoses.dimasPose, 'right');
    const chickenStartMat = new THREE.Matrix4().multiplyMatrices(EP1_PLATE_END, EP1_CHICKEN_ON_PLATE_LOCAL);
    dimasRightGrip = blendHandGrip(
      frame,
      idleR.pos,
      idleR.quat,
      452,
      468,
      510,
      526,
      (f) => makeChickenBoneGrip(ep1ChickenDesired(f, chickenStartMat), 1.0)
    );
  }

  // 3. Dimas Right hand: Red Crayon (f 600..874) & Left hand: Drawing Paper (f 604..873)
  if (frame >= 600 && frame <= 874) {
    const idleR = getIdleHandWorld('dimas', frame, basePoses.dimasPose, 'right');
    dimasRightGrip = blendHandGrip(
      frame,
      idleR.pos,
      idleR.quat,
      600,
      614,
      868,
      874,
      (f) => {
        const upW = smoothstep(614, 632, f) * (1 - smoothstep(852, 868, f));
        return makeCrayonGrip(ep1CrayonDesired(f), 1.0, upW);
      },
      false,
      false,
      0.08,
      0.06
    );
  }
  if (frame >= 604 && frame <= 873) {
    const idleL = getIdleHandWorld('dimas', frame, basePoses.dimasPose, 'left');
    dimasLeftGrip = blendHandGrip(
      frame,
      idleL.pos,
      idleL.quat,
      604,
      620,
      866,
      873,
      // Front-left corner of drawing paper (clear of stacked notebooks!), seated elbow strictly ABOVE 0.66m desk!
      (f) => makePaperEdgeGrip(ep1DrawingPaperDesired(f), [-0.085, 0, 0.112], [0.48, 0, -0.88], 1.0, true, [-0.20, 0.56, 0.06]),
      false,
      false,
      0.07,
      0.06
    );
  }

  // 4. Dimas Right hand: Cliffhanger Tudung Saji (f 1584..1644) & Left hand: Trembling Note (f 1642..1762)
  if (frame >= 1584 && frame <= 1644) {
    const idleR = getIdleHandWorld('dimas', frame, basePoses.dimasPose, 'right');
    dimasRightGrip = blendHandGrip(
      frame,
      idleR.pos,
      idleR.quat,
      1584,
      1598,
      1634,
      1644,
      (f) => makeTudungHandleGrip(ep1TudungDimasDesired(f), 1.0, 'right'),
      false,
      false,
      0.18,
      0.12
    );
  }
  if (frame >= 1642 && frame <= 1762) {
    const idleL = getIdleHandWorld('dimas', frame, basePoses.dimasPose, 'left');
    dimasLeftGrip = blendHandGrip(
      frame,
      idleL.pos,
      idleL.quat,
      1642,
      1658,
      1748,
      1762,
      // Dimas stands at -Z facing +Z -> tabletop-safe paper_flat grip keeps forearm strictly ABOVE table!
      (f) => makePaperEdgeGrip(ep1NoteDesired(f), [0.118, 0, -0.042], [-0.90, 0, 0.44], 1.0, true),
      false,
      false,
      0.08,
      0.07
    );
  }

  return { nekRightGrip, nekLeftGrip, dimasRightGrip, dimasLeftGrip };
}

function evalEp1HandBoneWorld(id: CharacterId, side: HandSide, f: number): THREE.Matrix4 {
  const base = getEp1BasePoses(f);
  const grips = evalEp1HandGrips(f, base);
  const pose = id === 'nek_sumi' ? base.nekPose : base.dimasPose;
  const grip =
    id === 'nek_sumi'
      ? side === 'right'
        ? grips.nekRightGrip
        : grips.nekLeftGrip
      : side === 'right'
        ? grips.dimasRightGrip
        : grips.dimasLeftGrip;
  return solveCharacterArmIK(id, f, pose, side, grip, 0).handBoneMatrixWorld;
}

export function evaluateEpisode1Frame(frame: number): Episode1FrameState {
  const base = getEp1BasePoses(frame);
  const grips = evalEp1HandGrips(frame, base);

  const nekPose: CharacterPose = {
    ...base.nekPose,
    rightGrip: grips.nekRightGrip,
    leftGrip: grips.nekLeftGrip,
  };
  const dimasPose: CharacterPose = {
    ...base.dimasPose,
    rightGrip: grips.dimasRightGrip,
    leftGrip: grips.dimasLeftGrip,
  };

  // --- CHILD OF CONSTRAINTS FOR ALL EPISODE 1 INTERACTED OBJECTS ---
  const plateSegments: ChildOfSegment[] = [
    {
      label: 'ep1_piring',
      approachStartFrame: 0,
      grabFrame: 10,
      releaseFrame: 30,
      withdrawEndFrame: 36,
      evalHandBoneMatrix: (f) => evalEp1HandBoneWorld('nek_sumi', 'right', f),
    },
  ];
  const plate = evaluateChildOfTimeline(frame, EP1_PLATE_START, plateSegments);

  // Chicken rests on plate during f 0..467 (riding with plate seamlessly), then grabbed by Dimas via Child Of!
  const plateAtGrab468 = evaluateChildOfTimeline(468, EP1_PLATE_START, plateSegments).transform.matrixWorld;
  const chickenStartOnPlate = new THREE.Matrix4().multiplyMatrices(plateAtGrab468, EP1_CHICKEN_ON_PLATE_LOCAL);
  let chicken: ChildOfEvaluation;
  if (frame < 468) {
    // Rides flush in plate inner well (influence = 0 relative to hand until Dimas touches it at f 468!)
    const rideMat = new THREE.Matrix4().multiplyMatrices(plate.transform.matrixWorld, EP1_CHICKEN_ON_PLATE_LOCAL);
    chicken = {
      transform: decomposeMatrix(rideMat),
      influence: 0,
      activeSegmentIndex: -1,
      activeHandBoneMatrix: null,
      activeInverseMatrix: null,
    };
  } else {
    chicken = evaluateChildOfTimeline(frame, chickenStartOnPlate, [
      {
        label: 'ep1_paha_ayam',
        approachStartFrame: 452,
        grabFrame: 468,
        releaseFrame: 510,
        withdrawEndFrame: 526,
        evalHandBoneMatrix: (f) => evalEp1HandBoneWorld('dimas', 'right', f),
      },
    ]);
  }

  // Tudung Saji: Scene 1 (Nek Sumi f 42..60) & Scene 5 Cliffhanger (Dimas f 1598..1634)
  const tudung =
    frame < 1440
      ? evaluateChildOfTimeline(frame, EP1_TUDUNG_START, [
          {
            label: 'ep1_tudung_nek',
            approachStartFrame: 36,
            grabFrame: 42,
            releaseFrame: 60,
            withdrawEndFrame: 68,
            evalHandBoneMatrix: (f) => evalEp1HandBoneWorld('nek_sumi', 'right', f),
          },
        ])
      : evaluateChildOfTimeline(frame, EP1_TUDUNG_CLIFF_START, [
          {
            label: 'ep1_tudung_dimas',
            approachStartFrame: 1584,
            grabFrame: 1598,
            releaseFrame: 1634,
            withdrawEndFrame: 1644,
            evalHandBoneMatrix: (f) => evalEp1HandBoneWorld('dimas', 'right', f),
          },
        ]);

  // Red Crayon (Dimas Right Hand f 614..868, then rolls & bounces off desk f 968..1055!)
  const crayon = evaluateChildOfTimeline(frame, EP1_CRAYON_START, [
    {
      label: 'ep1_krayon',
      approachStartFrame: 600,
      grabFrame: 614,
      releaseFrame: 868,
      withdrawEndFrame: 874,
      evalHandBoneMatrix: (f) => evalEp1HandBoneWorld('dimas', 'right', f),
      evalPostReleaseMatrix: ep1CrayonPostReleasePhysics,
    },
  ]);

  // Drawing Paper on study desk (Dimas Left Hand f 620..866)
  const drawingPaper = evaluateChildOfTimeline(frame, EP1_DRAWING_START, [
    {
      label: 'ep1_kertas_gambar',
      approachStartFrame: 604,
      grabFrame: 620,
      releaseFrame: 866,
      withdrawEndFrame: 873,
      evalHandBoneMatrix: (f) => evalEp1HandBoneWorld('dimas', 'left', f),
    },
  ]);

  // Trembling Note under Tudung Saji (Dimas Left Hand f 1658..1748)
  const tremblingNote = evaluateChildOfTimeline(frame, EP1_NOTE_REST, [
    {
      label: 'ep1_kertas_catatan',
      approachStartFrame: 1642,
      grabFrame: 1658,
      releaseFrame: 1748,
      withdrawEndFrame: 1762,
      evalHandBoneMatrix: (f) => evalEp1HandBoneWorld('dimas', 'left', f),
    },
  ]);

  // Animated Door Angle (unchanged from original Episode 1)
  let doorOpenAngle = 0;
  if (frame >= 122 && frame < 600) {
    doorOpenAngle =
      snappyEase(frame, 122, 42, 0.04) * 1.05 -
      snappyEase(frame, 245, 50, 0) * 0.92;
  } else if (frame >= 1440) {
    doorOpenAngle = 1.18 + Math.sin(frame * 0.09) * 0.08;
  }

  return {
    nekVisible: base.nekVisible,
    dimasVisible: base.dimasVisible,
    nekPose,
    dimasPose,
    plate,
    chicken,
    chickenVisible: frame < 1440,
    tudung,
    crayon,
    drawingPaper,
    tremblingNote,
    showTremblingNote: frame >= 1440,
    doorOpenAngle,
  };
}

// ============================================================
// EPISODE 2 FULL INTERACTION SOLVER
// ============================================================

export interface Episode2FrameState {
  isStreet: boolean;
  isFlashback: boolean;
  nekVisible: boolean;
  dimasVisible: boolean;
  ratihVisible: boolean;
  nekPose: CharacterPose;
  dimasPose: CharacterPose;
  ratihPose: CharacterPose;
  umbrella: ChildOfEvaluation;
  bananaParcel: ChildOfEvaluation;
  tremblingNote: ChildOfEvaluation;
  brownBox: ChildOfEvaluation;
  drinkingGlass: ChildOfEvaluation;
  glassShatterProgress: number;
  glassDropOrigin: [number, number, number];
  doorOpenAngle: number;
}

function getEp2BasePoses(frame: number): {
  isStreet: boolean;
  isFlashback: boolean;
  nekVisible: boolean;
  dimasVisible: boolean;
  ratihVisible: boolean;
  nekPose: CharacterPose;
  dimasPose: CharacterPose;
  ratihPose: CharacterPose;
} {
  const isStreet = frame < 210 || (frame >= 355 && frame < 1380);
  const isFlashback = frame >= 210 && frame < 355;

  let nekVisible = true;
  let dimasVisible = true;
  let ratihVisible = !isStreet && !isFlashback;

  let nekPose: CharacterPose = {
    position: [0.06, 0.36, -0.35],
    rotationY: 0,
    expression: 'deadpan',
  };
  let dimasPose: CharacterPose = {
    position: [-8.5, 0, 2.3],
    rotationY: Math.PI / 2,
    wearingOjekJacket: true,
  };
  let ratihPose: CharacterPose = {
    position: [-1.12, 0, 0.54],
    rotationY: 0.92,
    expression: 'deadpan',
  };

  if (isStreet) {
    // --- NEK SUMI AT POS RONDA ---
    if (frame < 210) {
      const standUp = actionCurve(frame, 118, 28, 0.10, 0.12);
      // Slight gentle bend at f 4..28 so right hand easily reaches umbrella J-handle resting on plinth!
      const pickBend = smoothstep(4, 20, frame) * (1 - smoothstep(24, 42, frame));
      nekPose = {
        position: [0.0, lerp(0.36, 0.10, standUp), lerp(0.05, 0.55, standUp)],
        rotationY: lerp(-0.18, -0.62, standUp),
        isSitting: frame < 126,
        crouchY: pickBend * 0.13,
        torsoLeanX: lerp(0.18, 0.04, standUp) + pickBend * 0.30,
        headYaw: lerp(Math.sin(frame * 0.12) * 0.25, -0.22, standUp),
        headPitch: lerp(0.15, -0.08, standUp) + pickBend * 0.16,
        expression: frame >= 122 ? 'warm_smile' : 'vacant_drift',
        mouthOpen: speechMouth(frame, 148, 198, 21),
        rightHandTarget: [-0.20, 0.48, 0.24],
        leftHandTarget: [0.12, 0.38, 0.24],
      };
    } else if (frame < 540) {
      nekPose = {
        position: [0.06, 0.36, -0.35],
        rotationY: -0.2,
        isSitting: true,
        expression: 'vacant_drift',
        leftHandTarget: [0.10, 0.38, 0.26],
        rightHandTarget: [-0.22, 0.46, 0.22],
      };
    } else {
      const stepForward = snappyEase(frame, 610, 32, 0.04);
      const headShake =
        frame >= 816 && frame < 850
          ? Math.sin(((frame - 816) / 34) * Math.PI * 2.5) * 0.32
          : 0;
      const comfortBend = snappyEase(frame, 910, 28, 0.05);
      const hugT = snappyEase(frame, 1096, 26, 0.06);
      const driftT = snappyEase(frame, 1248, 36, 0);
      const backPat = hugT * Math.sin(frame * 0.25) * 0.05;

      // Gentle ergonomic crouch/bend while setting umbrella down (f 850..888), setting parcel down (f 1044..1080), & picking parcel back up (f 1244..1278)!
      const umbBend = smoothstep(848, 872, frame) * (1 - smoothstep(876, 892, frame));
      const parcelSetBend = smoothstep(1044, 1066, frame) * (1 - smoothstep(1070, 1086, frame));
      const parcelPickBend = smoothstep(1244, 1258, frame) * (1 - smoothstep(1262, 1284, frame));
      const extraBend = Math.max(umbBend, parcelSetBend, parcelPickBend);

      nekPose = {
        position: [0.30, 0.36, lerp(-0.28, 0.04, stepForward)],
        rotationY: lerp(-0.18, -0.58, stepForward),
        crouchY: extraBend * 0.34,
        torsoLeanX: 0.08 + comfortBend * 0.12 + hugT * 0.14 - driftT * 0.12 + extraBend * 0.44,
        torsoTiltZ: hugT * Math.sin(frame * 0.12) * 0.06,
        headYaw: headShake + driftT * 0.24,
        headPitch: lerp(0.08, 0.22, comfortBend) - driftT * 0.18 + extraBend * 0.20,
        eyeLookX: driftT * 0.45,
        expression:
          frame < 836
            ? 'deadpan'
            : frame < 1095
              ? 'warm_smile'
              : frame < 1245
                ? 'crying'
                : 'vacant_drift',
        tearsAmount: frame >= 1110 && frame < 1245 ? 0.85 : 0,
        mouthOpen: Math.max(
          speechMouth(frame, 840, 900, 31),
          speechMouth(frame, 912, 1062, 33),
          speechMouth(frame, 1170, 1226, 37),
          speechMouth(frame, 1278, 1326, 39)
        ),
        rightHandTarget:
          hugT > 0.2 && driftT < 0.5
            ? [-0.24, 0.42 + backPat, 0.42]
            : comfortBend > 0.2 && driftT < 0.5
              ? [-0.18, 0.36 + Math.sin(frame * 0.22) * 0.04, 0.42]
              : [-0.22, 0.44, 0.24],
        leftHandTarget:
          hugT > 0.2 && driftT < 0.5
            ? [0.22, 0.40 - backPat, 0.42]
            : [0.16, 0.36, 0.24],
      };
    }

    // --- DIMAS ON RAINY STREET & POS RONDA ---
    dimasVisible = frame >= 355;
    if (frame >= 355 && frame < 540) {
      const sprintT = clamp((frame - 355) / 185, 0, 1);
      dimasPose = {
        position: [lerp(-8.8, -2.5, sprintT), 0, lerp(2.35, 2.15, sprintT)],
        rotationY: Math.PI / 2 - 0.08,
        walkWeight: 1.0,
        isRunning: true,
        walkCadence: 1.25,
        wearingOjekJacket: true,
        headYaw: Math.sin(frame * 0.24) * 0.35,
        expression: 'shocked',
        livingEnergy: 1.35,
      };
    } else if (frame >= 540) {
      const runUp = snappyEase(frame, 575, 85, 0.04);
      const hugRush = actionCurve(frame, 1085, 28, 0.12, 0.08);
      const stepBackSlightly = snappyEase(frame, 1265, 30, 0.03);
      const nodYes =
        frame >= 1332 && frame < 1375
          ? Math.sin(((frame - 1332) / 43) * Math.PI * 2) * 0.24
          : 0;

      dimasPose = {
        position: [
          lerp(-2.4, -0.38, runUp) + hugRush * 0.02,
          lerp(0.0, 0.36, snappyEase(frame, 635, 28, 0)),
          lerp(1.95, 0.50, runUp) - hugRush * 0.20 + stepBackSlightly * 0.18,
        ],
        rotationY: lerp(Math.PI / 2 + 0.4, 1.05, snappyEase(frame, 600, 40, 0.05)),
        walkWeight: frame >= 575 && frame < 660 ? 1.0 : 0,
        isRunning: frame >= 575 && frame < 635,
        wearingOjekJacket: true,
        torsoLeanX:
          frame < 700
            ? 0.22
            : lerp(0.06, 0.24, hugRush) - stepBackSlightly * 0.16,
        headPitch: -0.14 + nodYes,
        expression:
          frame < 842
            ? 'deadpan'
            : frame < 1075
              ? 'shocked'
              : frame < 1318
                ? 'crying'
                : 'relieved_smile',
        tearsAmount: frame >= 1070 && frame < 1335 ? 0.92 : 0,
        mouthOpen: Math.max(
          speechMouth(frame, 706, 774, 41),
          speechMouth(frame, 1082, 1162, 43),
          speechMouth(frame, 1332, 1378, 45)
        ),
        rightHandTarget:
          hugRush > 0.2 && stepBackSlightly < 0.6
            ? [-0.24, 0.44, 0.38]
            : frame >= 695 && frame < 840
              ? [-0.14, 0.48, 0.24]
              : undefined,
        leftHandTarget:
          hugRush > 0.2 && stepBackSlightly < 0.6
            ? [0.24, 0.44, 0.38]
            : frame >= 1310 && frame < 1345
              ? [0.08, 0.62, 0.24]
              : undefined,
        livingEnergy: frame < 780 ? 1.3 : 1.0,
      };
    }
  } else if (isFlashback) {
    // --- INDONESIAN HOME FLASHBACK (f 210..354) ---
    nekVisible = false;
    const toHook = snappyEase(frame, 248, 56, 0.04);
    const snatch = actionCurve(frame, 296, 22, 0.15, 0.12);
    const boltOut = snappyEase(frame, 326, 28, 0);
    dimasPose = {
      position: [
        lerp(-0.14, -0.44, toHook) + boltOut * 0.92,
        0,
        lerp(0.49, 2.38, toHook) + boltOut * 1.15,
      ],
      rotationY: lerp(Math.PI + 0.08, 0.12, snappyEase(frame, 246, 16, 0.06)),
      walkWeight: frame >= 248 ? 1.0 : 0,
      isRunning: frame >= 252,
      torsoLeanX: frame < 248 ? 0.24 : 0.18,
      wearingOjekJacket: frame >= 316,
      expression: 'shocked',
      rightHandTarget:
        frame >= 294 && frame < 326
          ? [-0.18, lerp(0.36, 0.72, snatch), 0.34]
          : [-0.14, 0.34, 0.22],
      livingEnergy: 1.35,
    };
  } else {
    // --- INDONESIAN HOME FINALE (f 1380..1800) ---
    const slideBox = smoothstep(1412, 1458, frame);
    const turnToDoor = snappyEase(frame, 1644, 48, 0.02);
    const lookRatih = snappyEase(frame, 1542, 12, 0.10);
    const lookNek = snappyEase(frame, 1576, 16, 0.08);
    const lookDoor = snappyEase(frame, 1718, 22, 0.05);

    // Dimas stays at z = 0.66 during Nek Sumi's handover (keeps Shot 13 unobstructed!), then leans slightly forward to receive box at f 1474..1536!
    const dimasStepIn = smoothstep(1468, 1488, frame) * (1 - smoothstep(1536, 1554, frame));
    dimasPose = {
      position: [0.09, 0, lerp(0.66, 0.56, dimasStepIn)],
      rotationY: Math.PI + lookRatih * 0.55 - lookNek * 0.50 + lookDoor * 2.4,
      torsoLeanX: lerp(0.16, 0.02, lookNek) + dimasStepIn * 0.12,
      headPitch: lerp(0.24, -0.06, lookNek),
      expression: frame < 1538 ? 'relieved_smile' : 'shocked',
      mouthOpen: speechMouth(frame, 1582, 1634, 51),
      rightHandTarget: [-0.16, 0.34, 0.08], // Cleanly behind table front edge (z=0.44) while waiting!
      leftHandTarget: [0.16, 0.34, 0.08],
    };

    // Nek Sumi stands behind table (z = -0.52) leaning forward to smoothly hand over brown box!
    const nekStepBack = smoothstep(1464, 1490, frame);
    nekPose = {
      position: [0.08, 0, lerp(-0.51, -0.60, nekStepBack)],
      rotationY: lerp(0.0, 0.34, turnToDoor),
      torsoLeanX: lerp(0.26, 0.04, nekStepBack) + slideBox * 0.08 * (1 - nekStepBack),
      headYaw: lerp(0.0, 0.42, turnToDoor),
      headPitch: lerp(0.22, -0.04, turnToDoor),
      eyeLookX: turnToDoor * 0.55,
      expression: frame >= 1665 ? 'vacant_drift' : 'warm_smile',
      mouthOpen: speechMouth(frame, 1695, 1752, 57),
      rightHandTarget: [-0.16, 0.34, 0.22],
      leftHandTarget: [0.16, 0.34, 0.22],
    };

    // Ratih walks beside table holding tea glass -> gasps & drops glass at f 1542!
    const ratihWalk = snappyEase(frame, 1410, 68, 0.03);
    const ratihShock = actionCurve(frame, 1536, 16, 0.14, 0.14);
    const ratihLookDoor = snappyEase(frame, 1720, 22, 0.05);
    ratihPose = {
      position: [lerp(-1.58, -1.12, ratihWalk), 0, lerp(0.08, 0.54, ratihWalk)],
      rotationY: lerp(Math.PI / 2 - 0.15, 0.92, ratihWalk) - ratihLookDoor * 0.85,
      walkWeight: frame >= 1410 && frame < 1478 ? 0.85 : 0,
      torsoLeanX: lerp(0.10, -0.12, ratihShock),
      headPitch: lerp(0.16, -0.06, ratihShock),
      expression: frame < 1534 ? 'deadpan' : 'shocked',
      rightHandTarget:
        frame < 1542
          ? [-0.16, 0.44, 0.34]
          : [-0.24, 0.56, 0.26],
      leftHandTarget:
        frame < 1538
          ? [0.18, 0.34, 0.22]
          : [0.14, 0.54, 0.26],
    };
  }

  return { isStreet, isFlashback, nekVisible, dimasVisible, ratihVisible, nekPose, dimasPose, ratihPose };
}

// --- EPISODE 2 DESIRED OBJECT TRAJECTORIES ---
// 1. Payung Hijau Pudar (Ep 2 Street & Pos Ronda)
const EP2_UMBRELLA_START = composeMatrix([-0.20, SURFACE.POS_RONDA_PLINTH_Y, 0.24], [0, 0, 0]);
const EP2_UMBRELLA_SETDOWN = composeMatrix([0.14, SURFACE.POS_RONDA_PLINTH_Y, -0.06], [0, -0.45, 0]);

function ep2UmbrellaDesired(f: number, nekPose: CharacterPose): THREE.Matrix4 {
  if (f <= 22) return EP2_UMBRELLA_START;
  if (f >= 874) return EP2_UMBRELLA_SETDOWN;

  const pos = nekPose.position ?? [0, 0.36, 0];
  const rotY = nekPose.rotationY ?? 0;

  // Held posture relative to Nek Sumi's shoulder/hand area (always within comfortable IK reach!)
  const cosR = Math.cos(rotY);
  const sinR = Math.sin(rotY);
  const toWorld = (lx: number, ly: number, lz: number): [number, number, number] => [
    pos[0] + lx * cosR + lz * sinR,
    pos[1] + ly,
    pos[2] - lx * sinR + lz * cosR,
  ];

  let heldMat: THREE.Matrix4;
  if (f < 210) {
    const standUp = actionCurve(f, 118, 28, 0.10, 0.12);
    const wave = Math.sin(f * 0.42) * 0.09 * clamp((f - 135) / 20, 0, 1);
    const localY = lerp(0.56, 0.94, standUp);
    const p = toWorld(-0.22 + wave, localY, 0.26);
    heldMat = composeMatrix(p, [0.08, rotY, 0.06 + wave * 0.45]);
  } else if (f < 540) {
    const p = toWorld(-0.22, 0.62, 0.22);
    heldMat = composeMatrix(p, [0.08, rotY, 0.05]);
  } else {
    const p = toWorld(-0.22, 0.80, 0.24);
    heldMat = composeMatrix(p, [0.10, rotY, 0.08]);
  }

  if (f < 42) {
    // Smoothly lift umbrella up off plinth after grabFrame = 22!
    return interpolateObjectMatrix(EP2_UMBRELLA_START, heldMat, smoothstep(22, 42, f), 0.04);
  }
  if (f > 848) {
    // Smoothly lower umbrella cleanly onto Pos Ronda plinth (y = 0.3645) before releaseFrame = 874!
    return interpolateObjectMatrix(heldMat, EP2_UMBRELLA_SETDOWN, smoothstep(848, 874, f), 0.05);
  }
  return heldMat;
}

// 2. Bungkusan Daun Pisang (Ep 2 Street & Pos Ronda)
const EP2_PARCEL_PLINTH_REST = composeMatrix([0.34, SURFACE.POS_RONDA_PLINTH_Y, 0.16], [0, -0.58, 0]);

function ep2ParcelHeldPose(f: number, nekPose: CharacterPose): THREE.Matrix4 {
  const pos = nekPose.position ?? [0, 0.36, 0];
  const rotY = nekPose.rotationY ?? 0;
  const cosR = Math.cos(rotY);
  const sinR = Math.sin(rotY);
  const sitDrop = nekPose.isSitting ? 0.19 : 0;
  const offerFwd = f >= 1272 ? smoothstep(1272, 1300, f) * 0.09 : 0;
  const lx = 0.13;
  const ly = 0.80 - sitDrop + (f >= 1272 ? 0.05 : 0);
  const lz = 0.27 + offerFwd;
  return composeMatrix(
    [pos[0] + lx * cosR + lz * sinR, pos[1] + ly, pos[2] - lx * sinR + lz * cosR],
    [0.14, rotY + 0.18, 0.04]
  );
}

function ep2ParcelDesired(f: number, nekPose: CharacterPose): THREE.Matrix4 {
  const held = ep2ParcelHeldPose(f, nekPose);
  if (f < 1044) return held;
  if (f < 1068) {
    return interpolateObjectMatrix(held, EP2_PARCEL_PLINTH_REST, smoothstep(1044, 1068, f), 0.04);
  }
  if (f <= 1260) return EP2_PARCEL_PLINTH_REST;
  if (f < 1286) {
    return interpolateObjectMatrix(EP2_PARCEL_PLINTH_REST, held, smoothstep(1260, 1286, f), 0.05);
  }
  return held;
}

// 3. Kertas Catatan Flashback (Ep 2 f 210..248)
const EP2_NOTE_REST = composeMatrix([-0.24, SURFACE.NOTE_PAPER_Y, -0.02], [0, -0.10, 0]);
const EP2_NOTE_LIFT = composeMatrix([-0.22, SURFACE.NOTE_PAPER_Y + 0.075, 0.02], [-0.22, -0.08, 0.02]);

function ep2NoteDesired(f: number): THREE.Matrix4 {
  if (f <= 220 || f >= 240) return EP2_NOTE_REST;
  const liftIn = smoothstep(220, 229, f);
  const putDown = smoothstep(232, 240, f);
  return interpolateObjectMatrix(EP2_NOTE_REST, EP2_NOTE_LIFT, liftIn * (1 - putDown), 0);
}

// 4. Kotak Kado "Untuk Dimas" (Ep 2 Finale f 1380..1800)
const EP2_BOX_START = composeMatrix([0.06, SURFACE.DINING_TABLE_RUNNER_Y, -0.14], [0, 0.08, 0]);
const EP2_BOX_MID = composeMatrix([0.08, SURFACE.DINING_TABLE_RUNNER_Y, 0.10], [0, 0.04, 0]);
const EP2_BOX_INSPECT = composeMatrix([0.08, SURFACE.DINING_TABLE_RUNNER_Y + 0.048, 0.13], [-0.20, 0.04, 0]);

function ep2BoxNekDesired(f: number): THREE.Matrix4 {
  const t = smoothstep(1412, 1458, f);
  return interpolateObjectMatrix(EP2_BOX_START, EP2_BOX_MID, t, 0.026);
}

function ep2BoxDimasDesired(f: number): THREE.Matrix4 {
  if (f <= 1492 || f >= 1536) return EP2_BOX_MID;
  const liftIn = smoothstep(1492, 1510, f);
  const putDown = smoothstep(1522, 1536, f);
  return interpolateObjectMatrix(EP2_BOX_MID, EP2_BOX_INSPECT, liftIn * (1 - putDown), 0);
}

// 5. Gelas Minum Ratih (Ep 2 Finale f 1380..1542)
function ep2GlassHeldDesired(f: number, ratihPose: CharacterPose): THREE.Matrix4 {
  const pos = ratihPose.position ?? [-1.12, 0, 0.54];
  const rotY = ratihPose.rotationY ?? 0.92;
  const cosR = Math.cos(rotY);
  const sinR = Math.sin(rotY);
  // Positioned right where Ratih naturally holds a warm tea glass in her right hand!
  const lx = -0.18;
  const ly = 0.96;
  const lz = 0.34;
  return composeMatrix(
    [pos[0] + lx * cosR + lz * sinR, pos[1] + ly, pos[2] - lx * sinR + lz * cosR],
    [0, rotY, 0]
  );
}

function evalEp2HandGrips(frame: number, base: ReturnType<typeof getEp2BasePoses>) {
  let nekRightGrip: HandGripSpec | undefined;
  let nekLeftGrip: HandGripSpec | undefined;
  let dimasRightGrip: HandGripSpec | undefined;
  let dimasLeftGrip: HandGripSpec | undefined;
  let ratihRightGrip: HandGripSpec | undefined;

  if (base.isStreet) {
    // 1. Nek Sumi Right Hand: Umbrella (approach f 4..22, grab f 22, held f 22..874, release f 874, withdraw f 874..890)
    if (frame >= 4 && frame <= 890) {
      const idleR = getIdleHandWorld('nek_sumi', frame, base.nekPose, 'right');
      nekRightGrip = blendHandGrip(
        frame,
        idleR.pos,
        idleR.quat,
        4,
        22,
        874,
        890,
        (f) => {
          const b = getEp2BasePoses(f);
          return makeUmbrellaHandleGrip(ep2UmbrellaDesired(f, b.nekPose), 1.0);
        }
      );
    }

    // 2. Nek Sumi Left Hand: Banana Leaf Parcel
    // Segment 1: held f 0..1068, released onto plinth at f 1068, withdraw f 1068..1082
    // Segment 2: approach f 1244..1260, grabbed at f 1260, lifted & offered f 1260..1379!
    if (frame <= 1082) {
      const idleL = getIdleHandWorld('nek_sumi', frame, base.nekPose, 'left');
      nekLeftGrip = blendHandGrip(
        frame,
        idleL.pos,
        idleL.quat,
        0,
        0,
        1068,
        1082,
        (f) => {
          const b = getEp2BasePoses(f);
          return makeBananaParcelGrip(ep2ParcelDesired(f, b.nekPose), 1.0);
        },
        true,
        false
      );
    } else if (frame >= 1244) {
      const idleL = getIdleHandWorld('nek_sumi', frame, base.nekPose, 'left');
      nekLeftGrip = blendHandGrip(
        frame,
        idleL.pos,
        idleL.quat,
        1244,
        1260,
        1380,
        1380,
        (f) => {
          const b = getEp2BasePoses(f);
          return makeBananaParcelGrip(ep2ParcelDesired(f, b.nekPose), 1.0);
        },
        false,
        true
      );
    }
  } else if (base.isFlashback) {
    // 3. Dimas Right Hand: Trembling Note in Flashback (f 210..247)
    if (frame >= 210 && frame <= 247) {
      const idleR = getIdleHandWorld('dimas', frame, base.dimasPose, 'right');
      dimasRightGrip = blendHandGrip(
        frame,
        idleR.pos,
        idleR.quat,
        210,
        220,
        240,
        247,
        // Dimas stands at +Z facing -Z -> tabletop-safe paper_flat grip keeps forearm strictly ABOVE table!
        (f) => makePaperEdgeGrip(ep2NoteDesired(f), [0.118, 0, 0.036], [-0.90, 0, -0.44], 1.0, true),
        false,
        false,
        0.07,
        0.06
      );
    }
  } else {
    // 4. Home Finale: Brown Gift Box "Untuk Dimas"
    // Nek Sumi hands over (f 1392..1474, BOTH hands gripping box sides!)
    if (frame >= 1392 && frame <= 1474) {
      const idleR = getIdleHandWorld('nek_sumi', frame, base.nekPose, 'right');
      const idleL = getIdleHandWorld('nek_sumi', frame, base.nekPose, 'left');
      nekRightGrip = blendHandGrip(
        frame,
        idleR.pos,
        idleR.quat,
        1392,
        1412,
        1458,
        1474,
        (f) => makeBoxSideGrip(ep2BoxNekDesired(f), -1, true, 1.0)
      );
      nekLeftGrip = blendHandGrip(
        frame,
        idleL.pos,
        idleL.quat,
        1392,
        1412,
        1458,
        1474,
        (f) => makeBoxSideGrip(ep2BoxNekDesired(f), 1, true, 1.0)
      );
    }

    // Dimas receives & inspects (f 1474..1550, BOTH hands gripping box sides!)
    if (frame >= 1474 && frame <= 1550) {
      const idleR = getIdleHandWorld('dimas', frame, base.dimasPose, 'right');
      const idleL = getIdleHandWorld('dimas', frame, base.dimasPose, 'left');
      // Dimas faces -Z -> his RIGHT hand is on world +X side (+1), his LEFT hand is on world -X side (-1)!
      dimasRightGrip = blendHandGrip(
        frame,
        idleR.pos,
        idleR.quat,
        1474,
        1492,
        1536,
        1550,
        (f) => makeBoxSideGrip(ep2BoxDimasDesired(f), 1, false, 1.0),
        false,
        false,
        0.10, // Smooth upward arc clearing wooden table front lip cleanly!
        0.10
      );
      dimasLeftGrip = blendHandGrip(
        frame,
        idleL.pos,
        idleL.quat,
        1474,
        1492,
        1536,
        1550,
        (f) => makeBoxSideGrip(ep2BoxDimasDesired(f), -1, false, 1.0),
        false,
        false,
        0.10,
        0.10
      );
    }

    // 5. Ratih Right Hand: Drinking Glass (held f 1380..1542, released into gravity drop at f 1542!)
    if (frame >= 1380 && frame <= 1556) {
      const idleR = getIdleHandWorld('ratih', frame, base.ratihPose, 'right');
      ratihRightGrip = blendHandGrip(
        frame,
        idleR.pos,
        idleR.quat,
        1380,
        1380,
        1542,
        1556,
        (f) => {
          const b = getEp2BasePoses(f);
          return makeGlassGrip(ep2GlassHeldDesired(f, b.ratihPose), 1.0);
        },
        true,
        false
      );
    }
  }

  return { nekRightGrip, nekLeftGrip, dimasRightGrip, dimasLeftGrip, ratihRightGrip };
}

function evalEp2HandBoneWorld(id: CharacterId, side: HandSide, f: number): THREE.Matrix4 {
  const base = getEp2BasePoses(f);
  const grips = evalEp2HandGrips(f, base);
  const pose = id === 'nek_sumi' ? base.nekPose : id === 'dimas' ? base.dimasPose : base.ratihPose;
  const grip =
    id === 'nek_sumi'
      ? side === 'right'
        ? grips.nekRightGrip
        : grips.nekLeftGrip
      : id === 'dimas'
        ? side === 'right'
          ? grips.dimasRightGrip
          : grips.dimasLeftGrip
        : grips.ratihRightGrip;
  return solveCharacterArmIK(id, f, pose, side, grip, 0).handBoneMatrixWorld;
}

export function evaluateEpisode2Frame(frame: number): Episode2FrameState {
  const base = getEp2BasePoses(frame);
  const grips = evalEp2HandGrips(frame, base);

  const nekPose: CharacterPose = {
    ...base.nekPose,
    rightGrip: grips.nekRightGrip,
    leftGrip: grips.nekLeftGrip,
  };
  const dimasPose: CharacterPose = {
    ...base.dimasPose,
    rightGrip: grips.dimasRightGrip,
    leftGrip: grips.dimasLeftGrip,
  };
  const ratihPose: CharacterPose = {
    ...base.ratihPose,
    rightGrip: grips.ratihRightGrip,
  };

  // --- CHILD OF CONSTRAINTS FOR ALL EPISODE 2 INTERACTED OBJECTS ---
  const umbrella = evaluateChildOfTimeline(frame, EP2_UMBRELLA_START, [
    {
      label: 'ep2_payung',
      approachStartFrame: 4,
      grabFrame: 22,
      releaseFrame: 874,
      withdrawEndFrame: 890,
      evalHandBoneMatrix: (f) => evalEp2HandBoneWorld('nek_sumi', 'right', f),
    },
  ]);

  const parcelStartMat = ep2ParcelHeldPose(0, getEp2BasePoses(0).nekPose);
  const bananaParcel = evaluateChildOfTimeline(frame, parcelStartMat, [
    {
      label: 'ep2_bungkusan_daun_hold1',
      approachStartFrame: 0,
      grabFrame: 0,
      releaseFrame: 1068,
      withdrawEndFrame: 1082,
      heldFromStart: true,
      evalHandBoneMatrix: (f) => evalEp2HandBoneWorld('nek_sumi', 'left', f),
    },
    {
      label: 'ep2_bungkusan_daun_pickup2',
      approachStartFrame: 1244,
      grabFrame: 1260,
      releaseFrame: 1380,
      withdrawEndFrame: 1380,
      heldUntilEnd: true,
      evalHandBoneMatrix: (f) => evalEp2HandBoneWorld('nek_sumi', 'left', f),
    },
  ]);

  const tremblingNote = evaluateChildOfTimeline(frame, EP2_NOTE_REST, [
    {
      label: 'ep2_kertas_catatan',
      approachStartFrame: 210,
      grabFrame: 220,
      releaseFrame: 240,
      withdrawEndFrame: 247,
      evalHandBoneMatrix: (f) => evalEp2HandBoneWorld('dimas', 'right', f),
    },
  ]);

  const brownBox = evaluateChildOfTimeline(frame, EP2_BOX_START, [
    {
      label: 'ep2_kotak_kado_nek',
      approachStartFrame: 1392,
      grabFrame: 1412,
      releaseFrame: 1458,
      withdrawEndFrame: 1474,
      evalHandBoneMatrix: (f) => evalEp2HandBoneWorld('nek_sumi', 'right', f),
    },
    {
      label: 'ep2_kotak_kado_dimas',
      approachStartFrame: 1474,
      grabFrame: 1492,
      releaseFrame: 1536,
      withdrawEndFrame: 1550,
      evalHandBoneMatrix: (f) => evalEp2HandBoneWorld('dimas', 'right', f),
    },
  ]);

  const glassStartMat = ep2GlassHeldDesired(1380, getEp2BasePoses(1380).ratihPose);
  const drinkingGlass = evaluateChildOfTimeline(frame, glassStartMat, [
    {
      label: 'ep2_gelas_ratih',
      approachStartFrame: 1380,
      grabFrame: 1380,
      releaseFrame: 1542,
      withdrawEndFrame: 1556,
      heldFromStart: true,
      evalHandBoneMatrix: (f) => evalEp2HandBoneWorld('ratih', 'right', f),
    },
  ]);

  // Exact saved matrix_world at releaseFrame = 1542 launches the falling & shattering glass seamlessly!
  const glassAtRelease = evaluateChildOfTimeline(1542, glassStartMat, [
    {
      label: 'ep2_gelas_ratih',
      approachStartFrame: 1380,
      grabFrame: 1380,
      releaseFrame: 1542,
      withdrawEndFrame: 1556,
      heldFromStart: true,
      evalHandBoneMatrix: (f) => evalEp2HandBoneWorld('ratih', 'right', f),
    },
  ]);
  const glassDropOrigin = glassAtRelease.transform.position;
  const glassShatterProgress =
    !base.isFlashback && !base.isStreet && frame >= 1542 ? clamp((frame - 1542) / 52, 0, 1) : 0;

  const doorOpenAngle = base.isFlashback
    ? 1.18 + Math.sin(frame * 0.1) * 0.06
    : snappyEase(frame, 1720, 62, 0.02) * 0.62;

  return {
    isStreet: base.isStreet,
    isFlashback: base.isFlashback,
    nekVisible: base.nekVisible,
    dimasVisible: base.dimasVisible,
    ratihVisible: base.ratihVisible,
    nekPose,
    dimasPose,
    ratihPose,
    umbrella,
    bananaParcel,
    tremblingNote,
    brownBox,
    drinkingGlass,
    glassShatterProgress,
    glassDropOrigin,
    doorOpenAngle,
  };
}
