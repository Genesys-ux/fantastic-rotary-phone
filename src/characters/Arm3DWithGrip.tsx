import React, { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import type { CharacterId } from './Character25D';
import type { ArmIKSolution } from './handRigIK';
import { getCircleHandRadius } from './handRigIK';

// ============================================================
// 2D-STYLE FLAT SINGLE-COLOR CURVED LINE ARM + CIRCLE DOT HAND
// Driven by True 3D Two-Bone Analytical IK & Child Of Constraint!
// - Preserves exact 2D Masking Effect character design (drawCharacter2D.ts):
//   * Arm = smooth continuous flat single-color curved line (QuadraticBezierCurve3)
//     matching exact 0.055 * headW stroke thickness & flat sleeve color inside dark-plum outline,
//     ZERO 3D specular shading, ZERO elbow/shoulder pipe seams!
//   * Hand = pure flat single-color solid dark-plum circle (ink-dot hand, #26172b),
//     ZERO fingers, ZERO thumb nub, ZERO knuckles, ZERO 3D shading!
// - Matches Character25D.tsx flat unlit tone calibration (1.38 HDR pre-ACES boost, toneMapped=false)
//   so the arm & circle hand blend 100% seamlessly with the 2D torso & legs in every lighting mood.
// ============================================================

const INK_OUTLINE_HEX = '#26172b';

function getSleeveColor(id: CharacterId, wearingJacket: boolean): string {
  if (wearingJacket && id === 'dimas') return '#1a4431';
  if (id === 'nek_sumi') return '#678069';
  if (id === 'dimas') return '#3e2920';
  return '#be644f';
}

export const Arm3DWithGrip: React.FC<{
  id: CharacterId;
  wearingJacket?: boolean;
  ik: ArmIKSolution;
}> = ({ id, wearingJacket = false, ik }) => {
  const fillHex = getSleeveColor(id, wearingJacket);
  // Match Character25D.tsx outfitHdrBoost (1.38) so flat unlit arm & ink colors match the 2D billboard!
  const fillColor = useMemo(() => new THREE.Color(fillHex).multiplyScalar(1.38), [fillHex]);
  const inkColor = useMemo(() => new THREE.Color(INK_OUTLINE_HEX).multiplyScalar(1.38), []);

  const lineRadius = ik.armRadius;
  const outlineThick = 0.0036;
  const handR = getCircleHandRadius(ik.handScale);

  // Single continuous smooth curved 2D noodle line from shoulder -> IK elbow -> circle hand center!
  const { innerGeo, outlineGeo } = useMemo(() => {
    const curve = new THREE.QuadraticBezierCurve3(
      ik.shoulder.clone(),
      ik.elbow.clone(),
      ik.wrist.clone()
    );
    const inner = new THREE.TubeGeometry(curve, 22, lineRadius, 12, false);
    const outline = new THREE.TubeGeometry(curve, 22, lineRadius + outlineThick, 12, false);
    return { innerGeo: inner, outlineGeo: outline };
  }, [
    ik.shoulder.x,
    ik.shoulder.y,
    ik.shoulder.z,
    ik.elbow.x,
    ik.elbow.y,
    ik.elbow.z,
    ik.wrist.x,
    ik.wrist.y,
    ik.wrist.z,
    lineRadius,
    outlineThick,
  ]);

  useEffect(() => {
    return () => {
      innerGeo.dispose();
      outlineGeo.dispose();
    };
  }, [innerGeo, outlineGeo]);

  return (
    <group name={`Arm2DLine_${id}_${ik.side}`}>
      {/* Seamless rounded shoulder root cap (blends smoothly into 2D torso silhouette) */}
      <group position={[ik.shoulder.x, ik.shoulder.y, ik.shoulder.z]}>
        <mesh>
          <sphereGeometry args={[lineRadius, 12, 10]} />
          <meshBasicMaterial color={fillColor} toneMapped={false} />
        </mesh>
        <mesh>
          <sphereGeometry args={[lineRadius + outlineThick, 12, 10]} />
          <meshBasicMaterial color={inkColor} side={THREE.BackSide} toneMapped={false} />
        </mesh>
      </group>

      {/* Continuous smooth flat curved 2D arm line (single color + crisp dark-plum outline) */}
      <mesh geometry={innerGeo} castShadow>
        <meshBasicMaterial color={fillColor} toneMapped={false} />
      </mesh>
      <mesh geometry={outlineGeo}>
        <meshBasicMaterial color={inkColor} side={THREE.BackSide} toneMapped={false} />
      </mesh>

      {/* Pure flat solid single-color 2D circle hand (ink-dot hand — ZERO fingers!) */}
      <mesh
        name={`HandCircle_${id}_${ik.side}`}
        position={[ik.wrist.x, ik.wrist.y, ik.wrist.z]}
        castShadow
      >
        <sphereGeometry args={[handR, 18, 14]} />
        <meshBasicMaterial color={inkColor} toneMapped={false} />
      </mesh>
    </group>
  );
};
