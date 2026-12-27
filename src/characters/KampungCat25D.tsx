import React, { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useSceneCameraPos } from '../three/CameraContext';
import { useSoftContactShadowTexture } from '../three/assets';
import { normalizeAngle } from './drawCharacter2D';

const INK = '#26172b';

// Matching 2D 360-Degree Rotation Billboard Kampung Cat (Global Rule 2D style!)
export const KampungCat25D: React.FC<{
  frame: number;
  position: [number, number, number];
  rotationY?: number;
  eating?: boolean;
  excited?: boolean;
}> = ({ frame, position, rotationY = 0, eating = false, excited = false }) => {
  const cameraPos = useSceneCameraPos();
  const softShadowTex = useSoftContactShadowTexture();
  const catHdrBoost = useMemo(() => new THREE.Color(1.42, 1.42, 1.42), []);

  const { ctx, texture, depthMaterial } = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = 480;
    c.height = 480;
    const context = c.getContext('2d')!;
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    const dMat = new THREE.MeshDepthMaterial({
      depthPacking: THREE.RGBADepthPacking,
      map: tex,
      alphaTest: 0.4,
    });
    return { ctx: context, texture: tex, depthMaterial: dMat };
  }, []);

  useEffect(() => {
    return () => {
      texture.dispose();
      depthMaterial.dispose();
    };
  }, [texture, depthMaterial]);

  const dx = cameraPos[0] - position[0];
  const dz = cameraPos[2] - position[2];
  const angleToCam = Math.atan2(dx, dz);
  const rel = normalizeAngle(angleToCam - rotationY);
  const sinA = Math.sin(rel);
  const cosA = Math.cos(rel);
  const frontDir = -sinA; // -1 left, +1 right

  // Draw crisp 2D animated kampung cat from current 360° angle!
  const t = frame / 30;
  const hop = excited ? Math.abs(Math.sin(t * 11)) * 28 : 0;
  const tailWave = Math.sin(t * (excited ? 10 : 4.5)) * 42;
  const chomp = eating ? 18 + Math.sin(t * 15) * 14 : Math.sin(t * 2.6) * 5;

  ctx.clearRect(0, 0, 480, 480);
  const cx = 240;
  const groundY = 455 - hop;

  // Tail (swings from back `-Z` around 360°)
  const tailBaseX = cx - frontDir * 78;
  const tailBaseY = groundY - 82;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(tailBaseX, tailBaseY);
  ctx.bezierCurveTo(
    tailBaseX - frontDir * 44,
    tailBaseY - 40,
    tailBaseX - frontDir * 35 + tailWave * 0.6,
    tailBaseY - 110,
    tailBaseX - frontDir * 14 + tailWave,
    tailBaseY - 142
  );
  ctx.strokeStyle = INK;
  ctx.lineWidth = 26;
  ctx.stroke();
  ctx.strokeStyle = '#d47c35';
  ctx.lineWidth = 14;
  ctx.stroke();
  ctx.restore();

  // Paws grounded cleanly
  const pawPositions = [-48, -16, 20, 52];
  for (let i = 0; i < pawPositions.length; i++) {
    const px = cx + pawPositions[i] * (0.55 + Math.abs(sinA) * 0.45);
    ctx.beginPath();
    ctx.roundRect(px - 13, groundY - 48, 26, 48, 12);
    ctx.fillStyle = i >= 2 ? '#ffffff' : '#d8823c';
    ctx.fill();
    ctx.lineWidth = 6.5;
    ctx.strokeStyle = INK;
    ctx.stroke();
  }

  // Plump ginger body (elongates naturally in side profile, rounder from front/back!)
  const bodyRx = 68 + Math.abs(sinA) * 34;
  const bodyRy = 58;
  ctx.save();
  // Thicker bottom shadow outline
  ctx.beginPath();
  ctx.ellipse(cx, groundY - 84 + 5, bodyRx + 2, bodyRy + 2, 0, 0, Math.PI * 2);
  ctx.fillStyle = INK;
  ctx.fill();
  // Main body
  ctx.beginPath();
  ctx.ellipse(cx, groundY - 84, bodyRx, bodyRy, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#de853b';
  ctx.fill();
  ctx.lineWidth = 7;
  ctx.strokeStyle = INK;
  ctx.stroke();
  ctx.restore();

  // Expressive 2D Cat Head (white Masking-Effect face + pointed ginger ears)
  const headX = cx + frontDir * 72;
  const headY = groundY - 128 + chomp;
  ctx.save();
  ctx.translate(headX, headY);

  // Pointed ginger ears
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(s * 24, -34);
    ctx.lineTo(s * 48, -76);
    ctx.lineTo(s * 6, -46);
    ctx.closePath();
    ctx.fillStyle = '#de853b';
    ctx.fill();
    ctx.lineWidth = 6.5;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = INK;
    ctx.stroke();
  }

  // Bean-shaped white head with thicker bottom outline
  ctx.beginPath();
  ctx.ellipse(0, 4, 54, 48, 0, 0, Math.PI * 2);
  ctx.fillStyle = INK;
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(0, 0, 52, 46, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.lineWidth = 7;
  ctx.strokeStyle = INK;
  ctx.stroke();

  // Small oval eyes wrapping smoothly across 360° (hidden in pure back view)
  if (cosA > -0.25) {
    const fX = frontDir * 24;
    const sp = 14 * Math.max(0.3, Math.abs(cosA));
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(fX + s * sp, -4, 5.5, 8.5, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#18101e';
      ctx.fill();
    }
  }
  ctx.restore();

  texture.needsUpdate = true;

  return (
    <group position={position}>
      {/* Soft feathered radial contact AO shadow under kampung cat */}
      <mesh position={[0, 0.005, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[0.56, 0.46]} />
        <meshBasicMaterial map={softShadowTex} transparent depthWrite={false} opacity={0.88} />
      </mesh>
      <mesh
        position={[0, 0.30, 0]}
        rotation={[0, angleToCam, 0]}
        castShadow
        customDepthMaterial={depthMaterial}
      >
        <planeGeometry args={[0.65, 0.65]} />
        <meshBasicMaterial
          map={texture}
          color={catHdrBoost}
          transparent
          alphaTest={0.12}
          side={THREE.DoubleSide}
          toneMapped={false}
        />
      </mesh>
    </group>
  );
};
