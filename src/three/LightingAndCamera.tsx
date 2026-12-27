import React, { useEffect } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { clamp, lerp } from '../characters/motionEngine';
import { evaluateCameraShots } from './CameraContext';
import { AmbientOcclusionPass } from './PostProcessingAO';

// Global Rule ACES Lighting Calibration + Director Notes Dynamic Story Lighting:
// - Golden Hour Warm (jingga hangat): low sun #FFB36B vs blue-purple shadow #444380
// - Cold Emotional Blue (biru dingin setelah bentakan): chilly nocturnal indigo #3e608f
// - Rain Storm Grey (abu-abu saat hujan): misty slate #627082 + wet speculars
// - Warm Pos Ronda Embrace: cozy amber overhead bulb vs cold rainy surround
// - Target overall luma ~112/255 so white character heads remain the brightest readable anchor!

export type LightingMood =
  | 'golden_warm'
  | 'night_desk'
  | 'cold_blue'
  | 'rain_grey_indoor'
  | 'rain_grey_street'
  | 'ronda_warm_hug'
  | 'finale_mysterious';

interface MoodConfig {
  bg: string;
  fogColor: string;
  fogNear: number;
  fogFar: number;
  exposure: number;
  sunColor: string;
  sunIntensity: number;
  sunPos: [number, number, number];
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  rimColor: string;
  rimIntensity: number;
  rimPos: [number, number, number];
  kickerColor: string;
  kickerIntensity: number;
  kickerPos: [number, number, number];
  practicalColor: string;
  practicalIntensity: number;
  practicalPos: [number, number, number];
  envIntensity: number;
  aoRadius: number;
  aoIntensity: number;
  aoColor: string;
  bloomStrength: number;
  dofAperture: number;
  motionBlurScale: number;
}

const MOODS: Record<LightingMood, MoodConfig> = {
  golden_warm: {
    bg: '#c7885a',
    fogColor: '#cf9366',
    fogNear: 8,
    fogFar: 30,
    exposure: 0.84,
    sunColor: '#FFB36B',
    sunIntensity: 2.55,
    sunPos: [4.5, 2.8, 5.2], // low afternoon sun through front door/window
    hemiSky: '#7d92cf', // cool blue sky fill
    hemiGround: '#4a354f', // warm-purple shadow bounce
    hemiIntensity: 0.48,
    rimColor: '#ffc26e', // blazing sunset amber-gold rim backlight!
    rimIntensity: 3.35,
    rimPos: [-2.8, 2.5, -2.6],
    kickerColor: '#ffe0a8', // warm door-bounce edge kicker
    kickerIntensity: 1.45,
    kickerPos: [2.6, 1.9, 3.2],
    practicalColor: '#ffc278',
    practicalIntensity: 2.4,
    practicalPos: [0, 2.35, 0],
    envIntensity: 0.55, // Global Rule RoomEnvironment strength 0.55
    aoRadius: 0.58,
    aoIntensity: 3.4,
    aoColor: '#1a0e22',
    bloomStrength: 0.42,
    dofAperture: 13.5,
    motionBlurScale: 0.65,
  },
  night_desk: {
    bg: '#1c2840',
    fogColor: '#1f2d47',
    fogNear: 7,
    fogFar: 24,
    exposure: 0.74,
    sunColor: '#6d8cc2',
    sunIntensity: 0.90,
    sunPos: [3.2, 4.0, 4.0],
    hemiSky: '#4a6499',
    hemiGround: '#1c2136',
    hemiIntensity: 0.42,
    rimColor: '#82c5ff', // cool nocturnal moonlight rim!
    rimIntensity: 3.1,
    rimPos: [-2.5, 2.4, -2.2],
    kickerColor: '#ffc97a', // warm study lamp side kicker
    kickerIntensity: 1.65,
    kickerPos: [-1.8, 1.5, -0.5],
    practicalColor: '#ffc675', // warm desk lamp pool
    practicalIntensity: 3.8,
    practicalPos: [-1.45, 1.35, -0.65],
    envIntensity: 0.30,
    aoRadius: 0.54,
    aoIntensity: 3.5,
    aoColor: '#0e1426',
    bloomStrength: 0.50,
    dofAperture: 14.5,
    motionBlurScale: 0.65,
  },
  cold_blue: {
    bg: '#1d304f',
    fogColor: '#253c61',
    fogNear: 6,
    fogFar: 22,
    exposure: 0.74,
    sunColor: '#82aee8', // stark emotional cold blue after Dimas shouts!
    sunIntensity: 1.50,
    sunPos: [2.8, 3.6, 4.5],
    hemiSky: '#5f87c4',
    hemiGround: '#1c2740',
    hemiIntensity: 0.46,
    rimColor: '#96d4ff', // stark electric icy-blue rim carving tragic silhouettes!
    rimIntensity: 3.5,
    rimPos: [-2.4, 2.3, -2.0],
    kickerColor: '#b8dcff',
    kickerIntensity: 1.5,
    kickerPos: [2.4, 2.1, 2.8],
    practicalColor: '#8cb4e8',
    practicalIntensity: 1.25,
    practicalPos: [-1.45, 1.35, -0.65],
    envIntensity: 0.32,
    aoRadius: 0.58,
    aoIntensity: 3.6,
    aoColor: '#0d1528',
    bloomStrength: 0.46,
    dofAperture: 15.0,
    motionBlurScale: 0.72,
  },
  rain_grey_indoor: {
    bg: '#4e5b6b',
    fogColor: '#5b6a7a',
    fogNear: 6,
    fogFar: 24,
    exposure: 0.76,
    sunColor: '#b8c8db', // stormy overcast grey rain light from open door
    sunIntensity: 1.50,
    sunPos: [1.5, 2.6, 5.8],
    hemiSky: '#8394ab',
    hemiGround: '#323845',
    hemiIntensity: 0.46,
    rimColor: '#c4e0ff', // stormy backlit doorway rim!
    rimIntensity: 3.2,
    rimPos: [0.4, 2.3, 3.8],
    kickerColor: '#ffda9e',
    kickerIntensity: 1.15,
    kickerPos: [-2.2, 2.2, -1.8],
    practicalColor: '#ebd8b5',
    practicalIntensity: 1.45,
    practicalPos: [0, 2.35, 0],
    envIntensity: 0.38,
    aoRadius: 0.60,
    aoIntensity: 3.4,
    aoColor: '#121824',
    bloomStrength: 0.46,
    dofAperture: 13.5,
    motionBlurScale: 0.75,
  },
  rain_grey_street: {
    bg: '#384557',
    fogColor: '#455366',
    fogNear: 8,
    fogFar: 34,
    exposure: 0.80,
    sunColor: '#a6bad4',
    sunIntensity: 1.25,
    sunPos: [-5, 7, 6],
    hemiSky: '#6a7f9c',
    hemiGround: '#27303d',
    hemiIntensity: 0.48,
    rimColor: '#9cd2ff', // rain-wet cyan-silver moonlight rim on banana leaves, genteng & hair!
    rimIntensity: 3.2,
    rimPos: [4.5, 4.5, -5.5],
    kickerColor: '#ffba66', // sodium streetlamp warm side-rim kicker!
    kickerIntensity: 2.1,
    kickerPos: [-4.5, 3.8, -2.0],
    practicalColor: '#ffc678', // warm Pos Ronda & streetlamp glow
    practicalIntensity: 5.4,
    practicalPos: [0.0, 2.12, -0.18],
    envIntensity: 0.36,
    aoRadius: 0.76,
    aoIntensity: 3.4,
    aoColor: '#101624',
    bloomStrength: 0.56, // rich streetlamp, glowing windows & blinding headlight bloom!
    dofAperture: 15.0,
    motionBlurScale: 0.92, // punchy sprint & passing motorbike tracking motion blur!
  },
  ronda_warm_hug: {
    bg: '#324154',
    fogColor: '#405063',
    fogNear: 8,
    fogFar: 32,
    exposure: 0.82,
    sunColor: '#91accf',
    sunIntensity: 1.02,
    sunPos: [-4, 6, 5],
    hemiSky: '#687e9e',
    hemiGround: '#382f2b',
    hemiIntensity: 0.44,
    rimColor: '#ffcb78', // warm golden sanctuary halo rim framing the emotional embrace!
    rimIntensity: 3.8,
    rimPos: [0.6, 2.5, -2.0],
    kickerColor: '#8ec2ff', // cool rain contrast rim from the street side
    kickerIntensity: 1.45,
    kickerPos: [-3.5, 2.6, 2.5],
    practicalColor: '#ffc26e', // comforting warm golden embrace light inside Pos Ronda
    practicalIntensity: 7.2,
    practicalPos: [0.0, 2.10, 0.08],
    envIntensity: 0.42,
    aoRadius: 0.68,
    aoIntensity: 3.3,
    aoColor: '#1a111d',
    bloomStrength: 0.54,
    dofAperture: 16.5, // intimate shallow cinematic bokeh isolating the embrace!
    motionBlurScale: 0.55,
  },
  finale_mysterious: {
    bg: '#242f42',
    fogColor: '#2d3a4f',
    fogNear: 6,
    fogFar: 24,
    exposure: 0.74,
    sunColor: '#9cb6d9',
    sunIntensity: 1.20,
    sunPos: [1.2, 2.6, 5.5],
    hemiSky: '#657ca1',
    hemiGround: '#2f272e',
    hemiIntensity: 0.42,
    rimColor: '#96c8ff', // eerie moonlit silver-blue rim pouring through the creaking front door!
    rimIntensity: 3.45,
    rimPos: [0.8, 2.4, 4.2],
    kickerColor: '#ffd494', // subtle warm dining lamp edge
    kickerIntensity: 1.35,
    kickerPos: [-2.0, 2.2, -1.6],
    practicalColor: '#fac682',
    practicalIntensity: 2.9,
    practicalPos: [0, 2.35, 0],
    envIntensity: 0.34,
    aoRadius: 0.58,
    aoIntensity: 3.5,
    aoColor: '#111626',
    bloomStrength: 0.50,
    dofAperture: 15.5,
    motionBlurScale: 0.65,
  },
};

function lerpColor(hexA: string, hexB: string, t: number): string {
  const ca = new THREE.Color(hexA);
  const cb = new THREE.Color(hexB);
  ca.lerp(cb, clamp(t, 0, 1));
  return '#' + ca.getHexString();
}

export const StoryLightingRig: React.FC<{
  moodA: LightingMood;
  moodB?: LightingMood;
  blend?: number;
  extraFlashIntensity?: number;
}> = ({ moodA, moodB, blend = 0, extraFlashIntensity = 0 }) => {
  const { gl, scene } = useThree();
  const a = MOODS[moodA];
  const b = MOODS[moodB ?? moodA];
  const t = clamp(blend, 0, 1);

  const exposure = lerp(a.exposure, b.exposure, t) + extraFlashIntensity * 0.5;
  const envIntensity = lerp(a.envIntensity, b.envIntensity, t);
  const aoRadius = lerp(a.aoRadius, b.aoRadius, t);
  const aoIntensity = lerp(a.aoIntensity, b.aoIntensity, t);
  const aoColor = lerpColor(a.aoColor, b.aoColor, t);
  const bloomStrength = lerp(a.bloomStrength, b.bloomStrength, t) + extraFlashIntensity * 0.35;
  const dofAperture = lerp(a.dofAperture, b.dofAperture, t);
  const motionBlurScale = lerp(a.motionBlurScale, b.motionBlurScale, t);

  // Real physical PBR RoomEnvironment IBL (Global Rule: strength 0.55 in golden hour, mood-tuned elsewhere)
  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const roomEnv = new RoomEnvironment();
    const envRT = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envRT.texture;
    roomEnv.dispose();
    pmrem.dispose();
    return () => {
      scene.environment = null;
      envRT.dispose();
    };
  }, [gl, scene]);

  useEffect(() => {
    gl.toneMapping = THREE.ACESFilmicToneMapping;
    gl.toneMappingExposure = exposure;
    gl.shadowMap.enabled = true;
    // Three.js 0.188+ uses PCFShadowMap which honors light.shadow.radius for silky multi-tap soft penumbras!
    gl.shadowMap.type = THREE.PCFShadowMap;
    scene.environmentIntensity = envIntensity;
  }, [gl, scene, exposure, envIntensity]);

  const bg = lerpColor(a.bg, b.bg, t);
  const fogColor = lerpColor(a.fogColor, b.fogColor, t);
  const sunColor = lerpColor(a.sunColor, b.sunColor, t);
  const hemiSky = lerpColor(a.hemiSky, b.hemiSky, t);
  const hemiGround = lerpColor(a.hemiGround, b.hemiGround, t);
  const rimColor = lerpColor(a.rimColor, b.rimColor, t);
  const kickerColor = lerpColor(a.kickerColor, b.kickerColor, t);
  const pracColor = lerpColor(a.practicalColor, b.practicalColor, t);

  const sunPos: [number, number, number] = [
    lerp(a.sunPos[0], b.sunPos[0], t),
    lerp(a.sunPos[1], b.sunPos[1], t),
    lerp(a.sunPos[2], b.sunPos[2], t),
  ];
  const rimPos: [number, number, number] = [
    lerp(a.rimPos[0], b.rimPos[0], t),
    lerp(a.rimPos[1], b.rimPos[1], t),
    lerp(a.rimPos[2], b.rimPos[2], t),
  ];
  const kickerPos: [number, number, number] = [
    lerp(a.kickerPos[0], b.kickerPos[0], t),
    lerp(a.kickerPos[1], b.kickerPos[1], t),
    lerp(a.kickerPos[2], b.kickerPos[2], t),
  ];
  const pracPos: [number, number, number] = [
    lerp(a.practicalPos[0], b.practicalPos[0], t),
    lerp(a.practicalPos[1], b.practicalPos[1], t),
    lerp(a.practicalPos[2], b.practicalPos[2], t),
  ];

  return (
    <>
      <color attach="background" args={[bg]} />
      <fog
        attach="fog"
        args={[fogColor, lerp(a.fogNear, b.fogNear, t), lerp(a.fogFar, b.fogFar, t)]}
      />
      {/* Cool sky vs warm/violet ground hemisphere fill (Global Rule) */}
      <hemisphereLight
        args={[hemiSky, hemiGround, lerp(a.hemiIntensity, b.hemiIntensity, t)]}
      />
      {/* High-resolution 2048px soft-penumbra directional key sun (PCFShadowMap + shadow-radius=5.0!) */}
      <directionalLight
        position={sunPos}
        color={sunColor}
        intensity={lerp(a.sunIntensity, b.sunIntensity, t)}
        castShadow
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-radius={5.0}
        shadow-camera-near={0.5}
        shadow-camera-far={26}
        shadow-camera-left={-8}
        shadow-camera-right={8}
        shadow-camera-top={8}
        shadow-camera-bottom={-8}
        shadow-bias={-0.0003}
        shadow-normalBias={0.028}
      />
      {/* Primary Cinema Rim Backlight — carves vivid atmospheric rim separation on hair, props & silhouettes! */}
      <directionalLight
        position={rimPos}
        color={rimColor}
        intensity={lerp(a.rimIntensity, b.rimIntensity, t)}
      />
      {/* Secondary Opposite-Side Edge Kicker Rim — complementary warm/cool cross-rim sculpting! */}
      <directionalLight
        position={kickerPos}
        color={kickerColor}
        intensity={lerp(a.kickerIntensity, b.kickerIntensity, t)}
      />
      {/* Practical warm interior / desk lamp / Pos Ronda bulb casting silky soft radial shadows! */}
      <pointLight
        position={pracPos}
        color={pracColor}
        intensity={lerp(a.practicalIntensity, b.practicalIntensity, t)}
        distance={10}
        decay={1.6}
        castShadow
        shadow-mapSize-width={256}
        shadow-mapSize-height={256}
        shadow-radius={6.0}
        shadow-bias={-0.0016}
        shadow-normalBias={0.032}
      />
      {/* Unified Cinema Post-Processing: N8AO + Selective HDR UnrealBloom + Vogel DoF Bokeh + Velocity Motion Blur + SMAA + ACES */}
      <AmbientOcclusionPass
        aoRadius={aoRadius}
        distanceFalloff={0.72}
        aoIntensity={aoIntensity}
        aoColor={aoColor}
        bloomStrength={bloomStrength}
        bloomRadius={0.62}
        bloomThreshold={3.2}
        dofAperture={dofAperture}
        maxBokehPx={7.5}
        motionBlurScale={motionBlurScale}
      />
    </>
  );
};

// ============================================================
// DIRECTED CONTINUOUS 3D CAMERA RIG (No random float, push-in 0.15-0.6%/frame!)
// ============================================================
export interface CameraShot {
  startFrame: number;
  endFrame: number;
  fromPos: [number, number, number];
  toPos: [number, number, number];
  fromTarget: [number, number, number];
  toTarget: [number, number, number];
  fromFov?: number;
  toFov?: number;
  overshoot?: number;
  smoothTransitionFrames?: number; // If >0, glides continuously from previous shot!
}

export interface CameraOverrideSpec {
  position: [number, number, number];
  target: [number, number, number];
  fov: number;
}

export const CinematicCamera: React.FC<{
  frame: number;
  shots: CameraShot[];
  override?: CameraOverrideSpec;
}> = ({ frame, shots, override }) => {
  const { camera } = useThree();
  const state = override
    ? { position: override.position, target: override.target, fov: override.fov }
    : evaluateCameraShots(frame, shots);

  camera.position.set(state.position[0], state.position[1], state.position[2]);
  camera.lookAt(state.target[0], state.target[1], state.target[2]);
  if ((camera as THREE.PerspectiveCamera).isPerspectiveCamera) {
    const pcam = camera as THREE.PerspectiveCamera;
    if (Math.abs(pcam.fov - state.fov) > 0.01) {
      pcam.fov = state.fov;
      pcam.updateProjectionMatrix();
    }
  }

  return null;
};
