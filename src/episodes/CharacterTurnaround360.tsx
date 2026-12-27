import React from 'react';
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from 'remotion';
import { ThreeCanvas } from '@remotion/three';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { Character25D } from '../characters/Character25D';
import { KampungCat25D } from '../characters/KampungCat25D';
import { StoryLightingRig } from '../three/LightingAndCamera';
import { CameraPosProvider } from '../three/CameraContext';
import { usePBRMaps } from '../three/assets';

// 360-Degree Interactive 2D Character Turnaround Showcase (180 frames = 6s @ 30fps)
// Smoothly rotates Dimas, Nek Sumi, Ratih & Kampung Cat from 0° -> 360° with lively animation!

const TurnaroundCam: React.FC<{ pos: [number, number, number]; target: [number, number, number] }> = ({
  pos,
  target,
}) => {
  const { camera } = useThree();
  camera.position.set(...pos);
  camera.lookAt(...target);
  if ((camera as THREE.PerspectiveCamera).isPerspectiveCamera) {
    const pcam = camera as THREE.PerspectiveCamera;
    pcam.fov = 52;
    pcam.updateProjectionMatrix();
  }
  return null;
};

const TurnaroundScene: React.FC = () => {
  const frame = useCurrentFrame();
  const floorPBR = usePBRMaps('terracotta_floor_tiles', 4, 4);

  // Full 0° -> 360° continuous rotation over 180 frames!
  const rotY = (frame / 180) * Math.PI * 2;
  const camPos: [number, number, number] = [0, 1.48, 3.65];

  const wave = Math.sin(frame * 0.25) * 0.14;

  return (
    <CameraPosProvider
      position={camPos}
      target={[0, 0.92, 0]}
      fov={52}
      isHardCut={true}
      rimColor="#ffc470"
      rimStrength={0.82}
    >
      <StoryLightingRig moodA="golden_warm" />
      <TurnaroundCam pos={camPos} target={[0, 0.92, 0]} />

      {/* Warm PBR Turntable Floor */}
      <mesh position={[0, 0, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <circleGeometry args={[5.5, 48]} />
        <meshStandardMaterial
          {...floorPBR}
          onUpdate={(m) => {
            m.needsUpdate = true;
          }}
          color="#d8b99e"
          roughness={0.62}
        />
      </mesh>
      {/* Turntable indicator ring */}
      <mesh position={[0, 0.006, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[1.45, 1.50, 64]} />
        <meshBasicMaterial color="#e0b878" transparent opacity={0.55} />
      </mesh>

      {/* NEK SUMI (Center-back, kebaya + jarik + sanggul rotating 360°!) */}
      <Character25D
        id="nek_sumi"
        frame={frame}
        pose={{
          position: [0.0, 0, -0.35],
          rotationY: rotY,
          expression: 'warm_smile',
          walkWeight: 0.35,
          rightHandTarget: [-0.22, 0.56 + wave, 0.22],
        }}
      />

      {/* DIMAS (Front-left, striped shirt -> switches to Ojek Jacket halfway through!) */}
      <Character25D
        id="dimas"
        frame={frame}
        pose={{
          position: [-0.72, 0, 0.35],
          rotationY: rotY,
          expression: frame > 90 ? 'relieved_smile' : 'annoyed',
          wearingOjekJacket: frame >= 90,
          walkWeight: 0.55,
          leftHandTarget: [0.22, 0.44 - wave * 0.8, 0.24],
        }}
      />

      {/* RATIH (Front-right, terracotta cardigan + cream blouse + bun rotating 360°!) */}
      <Character25D
        id="ratih"
        frame={frame}
        pose={{
          position: [0.76, 0, 0.30],
          rotationY: rotY,
          expression: 'deadpan',
          walkWeight: 0.25,
        }}
      />

      {/* KAMPUNG CAT (Front center, 2D 360° rotating & hopping!) */}
      <KampungCat25D
        frame={frame}
        position={[0.02, 0, 0.92]}
        rotationY={rotY}
        excited={true}
      />
    </CameraPosProvider>
  );
};

export const CharacterTurnaround360: React.FC = () => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const deg = Math.round(((frame / 180) * 360) % 360);
  const viewLabel =
    deg < 22 || deg >= 338
      ? 'FRONT (0°)'
      : deg < 68
        ? 'FRONT 3/4 RIGHT (45°)'
        : deg < 112
          ? 'SIDE PROFILE RIGHT (90°)'
          : deg < 158
            ? 'BACK 3/4 RIGHT (135°)'
            : deg < 202
              ? 'BACK VIEW (180°)'
              : deg < 248
                ? 'BACK 3/4 LEFT (225°)'
                : deg < 292
                  ? 'SIDE PROFILE LEFT (270°)'
                  : 'FRONT 3/4 LEFT (315°)';

  return (
    <AbsoluteFill style={{ backgroundColor: '#1a151e' }}>
      <ThreeCanvas
        width={width}
        height={height}
        shadows="percentage"
        camera={{ fov: 52, near: 0.1, far: 60 }}
      >
        <TurnaroundScene />
      </ThreeCanvas>
      <div
        style={{
          position: 'absolute',
          top: 90,
          left: 0,
          right: 0,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          pointerEvents: 'none',
          fontFamily: 'system-ui, sans-serif',
        }}
      >
        <div
          style={{
            fontSize: 24,
            fontWeight: 700,
            letterSpacing: 4,
            color: '#ffe0a8',
            textShadow: '0 2px 10px rgba(0,0,0,0.8)',
          }}
        >
          2D CHARACTER 360° ROTATION VIEW
        </div>
        <div
          style={{
            marginTop: 10,
            fontSize: 34,
            fontWeight: 800,
            color: '#ffffff',
            background: 'rgba(20, 14, 28, 0.72)',
            padding: '10px 28px',
            borderRadius: 999,
            border: '1px solid rgba(255,220,170,0.35)',
          }}
        >
          {deg}° · {viewLabel}
        </div>
      </div>
    </AbsoluteFill>
  );
};
