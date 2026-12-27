import React, { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import {
  CANVAS_H,
  CANVAS_W,
  FOOT_GROUND_Y,
  drawCharacter2D,
} from './drawCharacter2D';
import { DetailedHair3D } from './DetailedHair3D';
import { Arm3DWithGrip } from './Arm3DWithGrip';
import { HandGripSpec, solveCharacterArmIK } from './handRigIK';
import { useSceneCameraInfo } from '../three/CameraContext';
import { useSoftContactShadowTexture } from '../three/assets';

// 2D Billboard Character Component with Continuous 360-Degree Rotation View,
// Detailed 3D Sculpted Hair, AND True 3D Two-Bone IK 2D-Style Curved Line Arms + Circle Ink-Dot Hands!
// - 600x1000 px hand-inked 2D torso & legs (unchanged character design, dynamic calligraphic outlines)
// - Real sculpted 3D multi-lock hair (DetailedHair3D) mathematically locked to bean head center
// - Flat single-color 2D curved line arms + solid circle ink-dot hands (ZERO fingers) driven by
//   3D Two-Bone Analytical IK & Child Of matrix constraints!

export type CharacterId = 'dimas' | 'nek_sumi' | 'ratih';

export type FacialExpression =
  | 'deadpan'
  | 'warm_smile'
  | 'annoyed'
  | 'angry_shout'
  | 'shocked'
  | 'crying'
  | 'vacant_drift'
  | 'relieved_smile';

export interface CharacterPose {
  position?: [number, number, number];
  rotationY?: number;
  torsoLeanX?: number;
  torsoTiltZ?: number;
  torsoTwistY?: number;
  crouchY?: number;
  squashY?: number;
  headPitch?: number;
  headYaw?: number;
  headRoll?: number;
  eyeLookX?: number;
  eyeLookY?: number;
  expression?: FacialExpression;
  mouthOpen?: number;
  tearsAmount?: number;
  leftHandTarget?: [number, number, number];
  rightHandTarget?: [number, number, number];
  leftElbowBias?: [number, number, number];
  rightElbowBias?: [number, number, number];
  /** World-space 3D IK & articulated finger grip targets */
  leftGrip?: HandGripSpec;
  rightGrip?: HandGripSpec;
  walkWeight?: number;
  isRunning?: boolean;
  walkCadence?: number;
  isSitting?: boolean;
  wearingOjekJacket?: boolean;
  livingEnergy?: number;
}

interface Character25DProps {
  id: CharacterId;
  frame: number;
  pose: CharacterPose;
  rightHandProp?: React.ReactNode;
  leftHandProp?: React.ReactNode;
  shadowEnabled?: boolean;
}

export const Character25D: React.FC<Character25DProps> = ({
  id,
  frame,
  pose,
  rightHandProp,
  leftHandProp,
}) => {
  const camInfo = useSceneCameraInfo();
  const cameraPos = camInfo.position;
  const softShadowTex = useSoftContactShadowTexture();
  // Gentle HDR compensation (1.38 < bloom threshold 3.2) so 2D outfits & rim crescents stay crisp through ACES!
  const outfitHdrBoost = useMemo(() => new THREE.Color(1.38, 1.38, 1.38), []);

  const { ctx, texture, depthMaterial } = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = CANVAS_W;
    c.height = CANVAS_H;
    const context = c.getContext('2d')!;
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;

    const dMat = new THREE.MeshDepthMaterial({
      depthPacking: THREE.RGBADepthPacking,
      map: tex,
      alphaTest: 0.45,
    });

    return { ctx: context, texture: tex, depthMaterial: dMat };
  }, []);

  useEffect(() => {
    return () => {
      texture.dispose();
      depthMaterial.dispose();
    };
  }, [texture, depthMaterial]);

  const pos = pose.position ?? [0, 0, 0];
  const charRotY = pose.rotationY ?? 0;

  const dx = cameraPos[0] - pos[0];
  const dz = cameraPos[2] - pos[2];
  const angleToCam = Math.atan2(dx, dz);
  const relAngle = angleToCam - charRotY;

  // Render true 3D Two-Bone IK arms seamlessly on every frame (zero 2D/3D transition pop!)
  const leftArmIK = solveCharacterArmIK(id, frame, pose, 'left', pose.leftGrip, 0);
  const rightArmIK = solveCharacterArmIK(id, frame, pose, 'right', pose.rightGrip, 0);

  // Draw crisp 2D 600x1000 torso/legs/outfits/dynamic-outlines (2D arms replaced seamlessly by 3D IK arms!)
  const headAnchor = drawCharacter2D(
    ctx,
    id,
    frame,
    pose,
    relAngle,
    camInfo.rimColor,
    camInfo.rimStrength,
    { left: true, right: true }
  );
  texture.needsUpdate = true;

  const pxPerMeter = headAnchor.pxPerMeter;
  const planeW = CANVAS_W / pxPerMeter;
  const planeH = CANVAS_H / pxPerMeter;
  const planeCenterY = (FOOT_GROUND_Y - CANVAS_H * 0.5) / pxPerMeter;

  // Convert exact 2D canvas pixel center of bean head -> billboard-space 3D meters (ZERO parallax drift!)
  const hairLocalX = (headAnchor.canvasX - CANVAS_W * 0.5) / pxPerMeter;
  const hairLocalY = (FOOT_GROUND_Y - headAnchor.canvasY) / pxPerMeter;
  const headRxWorld = (headAnchor.headW * 0.5) / pxPerMeter;
  const headRyWorld = (headAnchor.headH * 0.5) / pxPerMeter;

  return (
    <group>
      {/* Character root group for ground contact shadow, 2D billboard torso/legs & 3D head/hair */}
      <group position={pos}>
        {/* Gaussian-feathered radial ground contact AO shadow */}
        <mesh position={[0, 0.005, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[id === 'dimas' ? 0.66 : 0.78, id === 'dimas' ? 0.54 : 0.64]} />
          <meshBasicMaterial
            map={softShadowTex}
            transparent
            depthWrite={false}
            opacity={0.92}
          />
        </mesh>

        {/* Camera-facing 2D 600x1000 Billboard + Mathematically Locked Detailed 3D Sculpted Hair */}
        <group rotation={[0, angleToCam, 0]}>
          <mesh
            position={[0, planeCenterY, 0]}
            castShadow
            customDepthMaterial={depthMaterial}
          >
            <planeGeometry args={[planeW, planeH]} />
            <meshBasicMaterial
              map={texture}
              color={outfitHdrBoost}
              transparent
              alphaTest={0.12}
              side={THREE.DoubleSide}
              toneMapped={false}
            />
          </mesh>

          {/* Unified Unlit White Bean Head + Crisp 2D Face + Realistic Zero-Outline Blender 3D Hair */}
          <DetailedHair3D
            id={id}
            frame={frame}
            pose={pose}
            headRx={headRxWorld}
            headRy={headRyWorld}
            position={[hairLocalX, hairLocalY, 0]}
            rotation={[
              headAnchor.headPitch,
              -(relAngle - headAnchor.headYaw),
              -headAnchor.headRoll,
            ]}
            bounceOffset={headAnchor.bounceOffset}
          />
        </group>
      </group>

      {/* True 3D World-Space Two-Bone IK 2D-Style Curved Line Arms & Solid Circle Ink-Dot Hands */}
      <Arm3DWithGrip id={id} wearingJacket={Boolean(pose.wearingOjekJacket)} ik={leftArmIK} />
      <Arm3DWithGrip id={id} wearingJacket={Boolean(pose.wearingOjekJacket)} ik={rightArmIK} />

      {/* Optional directly attached hand props anchored to exact solved Hand Bone world matrix */}
      {rightHandProp && (
        <group
          position={[rightArmIK.handBonePos.x, rightArmIK.handBonePos.y, rightArmIK.handBonePos.z]}
          quaternion={rightArmIK.handBoneQuat}
        >
          {rightHandProp}
        </group>
      )}
      {leftHandProp && (
        <group
          position={[leftArmIK.handBonePos.x, leftArmIK.handBonePos.y, leftArmIK.handBonePos.z]}
          quaternion={leftArmIK.handBoneQuat}
        >
          {leftHandProp}
        </group>
      )}
    </group>
  );
};
