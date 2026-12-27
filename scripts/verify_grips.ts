import * as THREE from 'three';
import {
  INTERACTION_SCHEDULE,
  SURFACE,
  evaluateEpisode1Frame,
  evaluateEpisode2Frame,
} from '../src/episodes/episodeInteractions';
import { solveCharacterArmIK } from '../src/characters/handRigIK';
import type { ChildOfEvaluation } from '../src/characters/handRigIK';

function getObjEval(episode: 1 | 2, objectId: string, f: number): {
  evalObj: ChildOfEvaluation;
  reachError: number;
  handBonePos: THREE.Vector3;
} {
  if (episode === 1) {
    const s = evaluateEpisode1Frame(f);
    const map: Record<string, { e: ChildOfEvaluation; ch: 'nek_sumi' | 'dimas'; side: 'left' | 'right' }> = {
      ep1_piring: { e: s.plate, ch: 'nek_sumi', side: 'right' },
      ep1_tudung_nek: { e: s.tudung, ch: 'nek_sumi', side: 'right' },
      ep1_paha_ayam: { e: s.chicken, ch: 'dimas', side: 'right' },
      ep1_krayon: { e: s.crayon, ch: 'dimas', side: 'right' },
      ep1_kertas_gambar: { e: s.drawingPaper, ch: 'dimas', side: 'left' },
      ep1_tudung_dimas: { e: s.tudung, ch: 'dimas', side: 'right' },
      ep1_kertas_catatan: { e: s.tremblingNote, ch: 'dimas', side: 'left' },
    };
    const item = map[objectId];
    const pose = item.ch === 'nek_sumi' ? s.nekPose : s.dimasPose;
    const grip = item.side === 'right' ? pose.rightGrip : pose.leftGrip;
    const ik = solveCharacterArmIK(item.ch, f, pose, item.side, grip, 0);
    return { evalObj: item.e, reachError: ik.reachError, handBonePos: ik.handBonePos };
  } else {
    const s = evaluateEpisode2Frame(f);
    const map: Record<
      string,
      { e: ChildOfEvaluation; ch: 'nek_sumi' | 'dimas' | 'ratih'; side: 'left' | 'right' }
    > = {
      ep2_payung: { e: s.umbrella, ch: 'nek_sumi', side: 'right' },
      ep2_kertas_catatan: { e: s.tremblingNote, ch: 'dimas', side: 'right' },
      ep2_bungkusan_daun: { e: s.bananaParcel, ch: 'nek_sumi', side: 'left' },
      ep2_kotak_kado_nek: { e: s.brownBox, ch: 'nek_sumi', side: 'right' },
      ep2_kotak_kado_dimas: { e: s.brownBox, ch: 'dimas', side: 'right' },
      ep2_gelas_ratih: { e: s.drinkingGlass, ch: 'ratih', side: 'right' },
    };
    const item = map[objectId];
    const pose =
      item.ch === 'nek_sumi' ? s.nekPose : item.ch === 'dimas' ? s.dimasPose : s.ratihPose;
    const grip = item.side === 'right' ? pose.rightGrip : pose.leftGrip;
    const ik = solveCharacterArmIK(item.ch, f, pose, item.side, grip, 0);
    return { evalObj: item.e, reachError: ik.reachError, handBonePos: ik.handBonePos };
  }
}

function posDist(a: [number, number, number], b: [number, number, number]): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

let allPassed = true;
console.log('========================================================================');
console.log('MATHEMATICAL KINEMATIC & CHILD-OF CONSTRAINT AUDIT (EPISODE 1 & 2)');
console.log('========================================================================');

for (const entry of INTERACTION_SCHEDULE) {
  const {
    episode,
    objectId,
    objectName,
    approachStartFrame,
    grabFrame,
    releaseFrame,
    heldFromStart,
    restSurfaceBeforeY,
    restSurfaceAfterY,
    objectBottomOffsetY,
  } = entry;

  // Special case: banana parcel releases at 1068, rests 1068..1260, then grabs at 1260..1379!
  const isParcelDual = objectId === 'ep2_bungkusan_daun';

  const checkHeldRange = (startF: number, endF: number, tag: string) => {
    let minD = Infinity;
    let maxD = -Infinity;
    let maxReachErr = 0;
    let infFailures = 0;
    for (let f = startF; f < endF; f++) {
      // Skip frames where Ep 2 street is inactive (flashback 210..354)
      if (episode === 2 && (objectId === 'ep2_payung' || objectId === 'ep2_bungkusan_daun') && f >= 210 && f < 355) {
        continue;
      }
      const { evalObj, reachError, handBonePos } = getObjEval(episode, objectId, f);
      if (evalObj.influence !== 1) infFailures++;
      const objPos = evalObj.transform.position;
      const d = posDist([handBonePos.x, handBonePos.y, handBonePos.z], objPos);
      minD = Math.min(minD, d);
      maxD = Math.max(maxD, d);
      maxReachErr = Math.max(maxReachErr, reachError);
    }
    const drift = maxD - minD;
    const ok = drift < 1e-6 && maxReachErr < 0.0005 && infFailures === 0;
    if (!ok) allPassed = false;
    console.log(
      `  [${ok ? 'PASS' : 'FAIL'}] ${tag} (f ${startF}..${endF - 1}): hand->obj dist=${minD.toFixed(6)}m, drift=${drift.toExponential(2)}m, maxIKReachErr=${maxReachErr.toFixed(5)}m, infErr=${infFailures}`
    );
  };

  console.log(`\n>> ${objectName} [${objectId}]`);

  if (isParcelDual) {
    // Hold 1: f 0..1068
    checkHeldRange(0, 1068, 'Hold #1');
    // Check jump at release 1068 & resting surface on Pos Ronda plinth (f 1068..1259)
    const beforeRel = getObjEval(2, objectId, 1067).evalObj.transform.position;
    const atRel = getObjEval(2, objectId, 1068).evalObj.transform.position;
    let maxRestDrift = 0;
    let maxSurfErr = 0;
    let preGrabInfErr = 0;
    for (let f = 1068; f < 1260; f++) {
      const { evalObj } = getObjEval(2, objectId, f);
      if (evalObj.influence !== 0) preGrabInfErr++;
      maxRestDrift = Math.max(maxRestDrift, posDist(atRel, evalObj.transform.position));
      const botY = evalObj.transform.position[1] + objectBottomOffsetY;
      maxSurfErr = Math.max(maxSurfErr, Math.abs(botY - restSurfaceAfterY));
    }
    const atGrab = getObjEval(2, objectId, 1260).evalObj.transform.position;
    const jumpGrab = posDist(atRel, atGrab);
    const okRest = maxRestDrift < 1e-6 && maxSurfErr < 0.001 && preGrabInfErr === 0 && jumpGrab < 1e-6;
    if (!okRest) allPassed = false;
    console.log(
      `  [${okRest ? 'PASS' : 'FAIL'}] Rest on plinth (f 1068..1259): moveBeforeGrab=${maxRestDrift.toExponential(2)}m, surfErr=${maxSurfErr.toFixed(5)}m, jumpAtGrab1260=${jumpGrab.toExponential(2)}m, relStep=${posDist(beforeRel, atRel).toFixed(4)}m`
    );
    // Hold 2: f 1260..1379
    checkHeldRange(1260, 1379, 'Hold #2 (after pickup)');
    continue;
  }

  // 1. Pre-grab stationary & zero-jump check (for objects not heldFromStart)
  if (!heldFromStart) {
    const startPos = getObjEval(episode, objectId, approachStartFrame).evalObj.transform.position;
    let maxPreMove = 0;
    let preInfErr = 0;
    for (let f = approachStartFrame; f < grabFrame; f++) {
      const { evalObj } = getObjEval(episode, objectId, f);
      if (evalObj.influence !== 0) preInfErr++;
      maxPreMove = Math.max(maxPreMove, posDist(startPos, evalObj.transform.position));
    }
    const grabPos = getObjEval(episode, objectId, grabFrame).evalObj.transform.position;
    const jumpAtGrab = posDist(startPos, grabPos);
    const surfErrBefore = Math.abs(startPos[1] + objectBottomOffsetY - restSurfaceBeforeY);
    const okPre = maxPreMove < 1e-6 && preInfErr === 0 && jumpAtGrab < 1e-6 && surfErrBefore < 0.001;
    if (!okPre) allPassed = false;
    console.log(
      `  [${okPre ? 'PASS' : 'FAIL'}] Pre-grab (f ${approachStartFrame}..${grabFrame - 1}): preMove=${maxPreMove.toExponential(2)}m, jumpAtGrab=${jumpAtGrab.toExponential(2)}m, surfBeforeErr=${surfErrBefore.toFixed(5)}m, infErr=${preInfErr}`
    );
  }

  // 2. Held constant distance & IK reach check
  checkHeldRange(grabFrame, releaseFrame, 'Held (Child Of = 1)');

  // 3. Release matrix_world preservation & surface grounding check
  const atRelEval = getObjEval(episode, objectId, releaseFrame).evalObj;
  const afterRelEval = getObjEval(episode, objectId, releaseFrame + 4).evalObj;
  const relPos = atRelEval.transform.position;
  const afterPos = afterRelEval.transform.position;
  const postMove = posDist(relPos, afterPos);
  const infZeroOk = atRelEval.influence === 0 && afterRelEval.influence === 0;
  const isGlassDrop = objectId === 'ep2_gelas_ratih';
  const surfErrAfter = isGlassDrop
    ? 0
    : Math.abs(relPos[1] + objectBottomOffsetY - restSurfaceAfterY);
  const okPost = infZeroOk && postMove < 1e-6 && surfErrAfter < 0.001;
  if (!okPost) allPassed = false;
  console.log(
    `  [${okPost ? 'PASS' : 'FAIL'}] Release (f ${releaseFrame}): inf=${atRelEval.influence}, postRestDrift=${postMove.toExponential(2)}m, surfAfterErr=${surfErrAfter.toFixed(5)}m (y=${relPos[1].toFixed(4)} vs target=${(restSurfaceAfterY - objectBottomOffsetY).toFixed(4)})`
  );
}

// Also verify crayon floor rest after rolling off desk (f 1055)
const crayonFloor = evaluateEpisode1Frame(1055).crayon.transform.position;
const crayonFloorErr = Math.abs(crayonFloor[1] - SURFACE.CRAYON_RADIUS - SURFACE.FLOOR_Y);
const okCrayonFloor = crayonFloorErr < 0.0005;
if (!okCrayonFloor) allPassed = false;
console.log(
  `\n>> Crayon Final Floor Rest (f 1055): [${okCrayonFloor ? 'PASS' : 'FAIL'}] y=${crayonFloor[1].toFixed(4)}, bottom=${(crayonFloor[1] - SURFACE.CRAYON_RADIUS).toFixed(4)} (err=${crayonFloorErr.toFixed(5)}m)`
);

console.log('\n========================================================================');
console.log(allPassed ? 'OVERALL AUDIT: 100% PASSED!' : 'OVERALL AUDIT: SOME CHECKS FAILED!');
console.log('========================================================================');
process.exit(allPassed ? 0 : 1);
