import React, { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useGLBModel } from '../three/assets';
import { drawFace2D } from './drawCharacter2D';
import type { CharacterId, CharacterPose } from './Character25D';

// Unified 3D Unlit Bean Head + Crisp 2D Masking Effect Face + Blender-Sculpted Zero-Outline 3D Hair!
// Why this solves 100% of clipping & broken-frame artifacts forever:
// - The white head volume is a pure unlit #ffffff 3D bean ellipsoid (visually 100% flat 2D Masking Effect!)
// - Because it has real 3D spherical curvature matching the Blender 3D hair cap, pitching/nodding/turning 360°
//   can NEVER slice a flat white plane through the hair on any frame!
// - Hair is realistic Blender 4.2 Quad-Sphere + flat crescent ribbons + procedural hair-fiber PBR diffuse & bump,
//   with ZERO outline (strictly obeying "hilangkan outline dirambut")!
// - The 2D hand-inked Masking Effect face (oval eyes, flat eyelids, mouth, 2D tears, NO nose, NO blush)
//   wraps tightly on the front hemisphere of the unlit bean head and rotates as one rigid unit across all 360°!

interface UnifiedHead3DProps {
  id: CharacterId;
  frame?: number;
  pose?: CharacterPose;
  headRx: number;
  headRy: number;
  position: [number, number, number];
  rotation: [number, number, number];
  bounceOffset?: number;
}

const HAIR_FILE: Record<CharacterId, string> = {
  dimas: 'hair_dimas.glb',
  nek_sumi: 'hair_nek_sumi.glb',
  ratih: 'hair_ratih.glb',
};

export const DetailedHair3D: React.FC<UnifiedHead3DProps> = ({
  id,
  frame = 0,
  pose = {},
  headRx,
  headRy,
  position,
  rotation,
  bounceOffset = 0,
}) => {
  const hairGLB = useGLBModel(HAIR_FILE[id]);

  // Tune hair PBR roughness slightly silkier so directional Rim Lighting carves crisp halo ribbons!
  useEffect(() => {
    if (!hairGLB) return;
    hairGLB.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mat = (obj as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
        if (mat && mat.isMeshStandardMaterial) {
          mat.roughness = id === 'nek_sumi' ? 0.36 : 0.34;
          mat.metalness = 0.05;
          mat.needsUpdate = true;
        }
      }
    });
  }, [hairGLB, id]);

  // Persistent 512x512 transparent canvas for crisp 2D Masking Effect eyes/eyelids/mouth/tears
  const { faceCtx, faceTex } = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    const context = c.getContext('2d')!;
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    return { faceCtx: context, faceTex: tex };
  }, []);

  useEffect(() => {
    return () => {
      faceTex.dispose();
    };
  }, [faceTex]);

  // Paint crisp 2D Masking Effect face synchronously for current frame
  drawFace2D(faceCtx, id, frame, pose);
  faceTex.needsUpdate = true;

  // Front face curved spherical patch aligned cleanly to +Z (phi centered at +PI/2 in Three.js SphereGeometry!)
  // Three.js SphereGeometry point: x = -r cos(phi) sin(theta), y = r cos(theta), z = r sin(phi) sin(theta)
  // So +Z center is phi = PI/2! Spanning phi in [PI/2 - 0.85, PI/2 + 0.85] puts UV u=0.5 squarely on +Z!
  const faceCapGeo = useMemo(() => {
    return new THREE.SphereGeometry(
      1.012,
      28,
      20,
      Math.PI * 0.5 - 0.82,
      1.64,
      Math.PI * 0.28,
      Math.PI * 0.52
    );
  }, []);

  const headRz = headRx * 0.96;
  // Calibrated HDR white (2.35 < UnrealBloom threshold 3.2) so white Masking Effect head stays crisp bright white with ZERO bloom halo!
  const luminousWhite = useMemo(() => new THREE.Color(2.35, 2.35, 2.35), []);

  return (
    <group position={position} rotation={rotation}>
      {/* 1. Pure Flat Unlit White 3D Bean Skull (#ffffff — brightest focal anchor in ACES frame, ZERO slicing!) */}
      <mesh scale={[headRx, headRy, headRz]} castShadow>
        <sphereGeometry args={[1.0, 36, 26]} />
        <meshBasicMaterial color={luminousWhite} toneMapped={false} />
      </mesh>

      {/* 2. Crisp 2D Hand-Inked Masking Effect Face (eyes, flat eyelids, mouth, 2D tears — NO nose, NO blush!) */}
      <mesh geometry={faceCapGeo} scale={[headRx, headRy, headRz]}>
        <meshBasicMaterial
          map={faceTex}
          transparent
          alphaTest={0.05}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>

      {/* 3. Realistic Blender 4.2 Sculpted 3D Hair GLB — ZERO OUTLINE, silky fiber PBR! */}
      {hairGLB && (
        <group
          scale={[headRx, headRy, headRz]}
          rotation={[bounceOffset * 0.35, 0, bounceOffset * 0.2]}
        >
          <primitive object={hairGLB} />
        </group>
      )}
    </group>
  );
};
