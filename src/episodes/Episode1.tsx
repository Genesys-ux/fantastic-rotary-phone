import React from 'react';
import { AbsoluteFill, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { Audio } from '@remotion/media';
import { ThreeCanvas } from '@remotion/three';
import { Character25D } from '../characters/Character25D';
import { KampungCat25D } from '../characters/KampungCat25D';
import { clamp, lerp, snappyEase } from '../characters/motionEngine';
import {
  CameraOverrideSpec,
  CameraShot,
  CinematicCamera,
  LightingMood,
  StoryLightingRig,
} from '../three/LightingAndCamera';
import { CameraPosProvider, evaluateCameraShots } from '../three/CameraContext';
import { IndonesianHomeSet } from '../three/IndonesianHomeSet';
import { CinematicOverlay, DialogueCue } from '../components/CinematicOverlay';
import { evaluateEpisode1Frame } from './episodeInteractions';

// ============================================================
// EPISODE 1: "Ayamnya Nanti Dingin" (60s = 1800 frames @ 30fps, 1080x1920)
// ============================================================

const EP1_DIALOGUES: DialogueCue[] = [
  {
    startFrame: 66,
    endFrame: 122,
    speaker: 'Nek Sumi',
    text: '“Cepat pulang, Gas. Nanti ayamnya dingin.”',
  },
  {
    startFrame: 168,
    endFrame: 206,
    speaker: 'Nek Sumi',
    text: '“Itu dia.”',
  },
  {
    startFrame: 242,
    endFrame: 298,
    speaker: 'Dimas',
    text: '“Aku Dimas, Nek.”',
  },
  {
    startFrame: 318,
    endFrame: 396,
    speaker: 'Nek Sumi',
    text: '“Iya. Cuci tangan dulu, Gas.”',
  },
  {
    startFrame: 780,
    endFrame: 866,
    speaker: 'Nek Sumi',
    text: '“Bagas, besok jangan pulang kesorean.”',
  },
  {
    startFrame: 880,
    endFrame: 954,
    speaker: 'Dimas',
    text: '“AKU BUKAN BAGAS! Ayah sudah mati!”',
    emphasis: 'shout',
  },
  {
    startFrame: 1096,
    endFrame: 1244,
    speaker: 'Nek Sumi',
    text: '“Bagas... mati? Kok Ibu tidak dikasih tahu?”',
    emphasis: 'whisper',
  },
  {
    startFrame: 1672,
    endFrame: 1762,
    text: '“Ibu jemput Bagas.”',
    emphasis: 'handwriting',
  },
];

// 17 mathematically calibrated 9:16 vertical camera shots (UNCHANGED!)
const EP1_CAMERA_SHOTS: CameraShot[] = [
  // 0:00-0:02.2: Hook — tight push-in on plate & fried chicken placed by Nek Sumi
  {
    startFrame: 0,
    endFrame: 65,
    fromPos: [0.68, 1.44, 1.24],
    toPos: [0.28, 1.32, 0.96],
    fromTarget: [0.08, 0.84, 0.04],
    toTarget: [-0.28, 0.82, 0.14],
    fromFov: 52,
    toFov: 48,
  },
  // 0:02.2-0:04.2: Smooth glide showing Buku Yasin "Mengenang Bagas" foreground & Nek Sumi speaking behind
  {
    startFrame: 65,
    endFrame: 125,
    fromPos: [-0.62, 1.34, 1.18],
    toPos: [-0.75, 1.38, 1.56],
    fromTarget: [-0.40, 0.78, 0.18],
    toTarget: [-0.08, 1.16, -0.45],
    fromFov: 48,
    toFov: 54,
    smoothTransitionFrames: 18,
  },
  // 0:04.2-0:05.6: Whip-glide to front wooden door creaking open & boyish silhouette entering
  {
    startFrame: 125,
    endFrame: 168,
    fromPos: [0.08, 1.32, 0.55],
    toPos: [0.18, 1.28, 0.82],
    fromTarget: [0.50, 1.05, 2.75],
    toTarget: [0.46, 0.98, 2.35],
    fromFov: 56,
    toFov: 52,
  },
  // 0:05.6-0:07.0: Reaction close-up on Nek Sumi beaming "Itu dia." (clean sightline left of Dimas!)
  {
    startFrame: 168,
    endFrame: 210,
    fromPos: [-0.42, 1.44, 1.18],
    toPos: [-0.32, 1.40, 0.96],
    fromTarget: [0.02, 1.18, -0.62],
    toTarget: [0.02, 1.20, -0.62],
    fromFov: 50,
    toFov: 46,
    overshoot: 0.04,
  },
  // 0:07.0-0:10.2: Reveal Dimas striding into golden light ("Aku Dimas, Nek.") (D = 2.0m clear)
  {
    startFrame: 210,
    endFrame: 305,
    fromPos: [-0.68, 1.18, -0.25],
    toPos: [-0.42, 1.12, 0.05],
    fromTarget: [0.32, 0.92, 1.65],
    toTarget: [0.22, 0.90, 1.05],
    fromFov: 56,
    toFov: 50,
  },
  // 0:10.2-0:14.2: Clean Two-Shot: Nek Sumi bustling warmly ("Cuci tangan dulu, Gas") & Dimas sighing!
  {
    startFrame: 305,
    endFrame: 425,
    fromPos: [-1.72, 1.36, 1.92],
    toPos: [-1.42, 1.30, 1.78],
    fromTarget: [0.18, 0.98, 0.18],
    toTarget: [0.35, 0.96, 0.28],
    fromFov: 58,
    toFov: 54,
    smoothTransitionFrames: 14,
  },
  // 0:14.2-0:17.2: Dimas sneaking glance & snatching chicken from plate (unobstructed front-left!)
  {
    startFrame: 425,
    endFrame: 515,
    fromPos: [-0.88, 1.24, 1.95],
    toPos: [-0.35, 1.02, 2.05],
    fromTarget: [0.22, 0.84, 0.25],
    toTarget: [0.46, 0.52, 0.58],
    fromFov: 55,
    toFov: 52,
    smoothTransitionFrames: 16,
  },
  // 0:17.2-0:20.0: Open unobstructed low angle — Dimas crouching on front-right feeding happy kampung cat!
  {
    startFrame: 515,
    endFrame: 600,
    fromPos: [1.38, 0.72, 2.08],
    toPos: [1.08, 0.62, 1.82],
    fromTarget: [0.48, 0.36, 0.68],
    toTarget: [0.54, 0.32, 0.65],
    fromFov: 54,
    toFov: 48,
  },
  // 0:20.0-0:25.4: Nighttime — Dimas intensely drawing faceless man under warm desk lamp (D = 1.9m)
  {
    startFrame: 600,
    endFrame: 762,
    fromPos: [-0.42, 1.52, 0.45],
    toPos: [-0.72, 1.32, 0.18],
    fromTarget: [-1.72, 0.76, -0.96],
    toTarget: [-1.74, 0.78, -0.92],
    fromFov: 54,
    toFov: 48,
  },
  // 0:25.4-0:29.1: Night Two-Shot from open +Z room side: Nek Sumi enters behind Dimas
  {
    startFrame: 762,
    endFrame: 874,
    fromPos: [-1.15, 1.38, 1.65],
    toPos: [-1.05, 1.34, 1.38],
    fromTarget: [-1.18, 0.98, -0.70],
    toTarget: [-1.15, 1.00, -0.72],
    fromFov: 56,
    toFov: 52,
    smoothTransitionFrames: 14,
  },
  // 0:29.1-0:32.0: EXPLOSION! Unobstructed dramatic snap push-in on Dimas shouting "AKU BUKAN BAGAS!" (D = 1.9m!)
  {
    startFrame: 874,
    endFrame: 960,
    fromPos: [-0.88, 1.24, 1.15],
    toPos: [-1.10, 1.18, 0.85],
    fromTarget: [-1.68, 0.96, -0.60],
    toTarget: [-1.68, 0.98, -0.60],
    fromFov: 54,
    toFov: 46,
    overshoot: 0.06,
  },
  // 0:32.0-0:36.0: DEAD SILENCE — clean tracking of red crayon rolling off desk & bouncing onto tiles
  {
    startFrame: 960,
    endFrame: 1080,
    fromPos: [-0.92, 0.96, 0.25],
    toPos: [-0.82, 0.44, 0.28],
    fromTarget: [-1.52, 0.62, -0.74],
    toTarget: [-1.32, 0.08, -0.56],
    fromFov: 48,
    toFov: 44,
  },
  // 0:36.0-0:41.8: Heartbreaking unobstructed close-up on Nek Sumi crying (D = 1.95m from +Z side!)
  {
    startFrame: 1080,
    endFrame: 1255,
    fromPos: [-0.95, 1.34, 1.22],
    toPos: [-0.78, 1.28, 0.96],
    fromTarget: [-0.62, 1.12, -0.82],
    toTarget: [-0.60, 1.12, -0.82],
    fromFov: 52,
    toFov: 46,
  },
  // 0:41.8-0:48.0: Emotional slow arc showing BOTH crying Nek Sumi & guilty stunned Dimas (D = 2.7m!)
  {
    startFrame: 1255,
    endFrame: 1440,
    fromPos: [-0.95, 1.38, 1.88],
    toPos: [-1.45, 1.32, 1.78],
    fromTarget: [-1.18, 0.98, -0.72],
    toTarget: [-1.18, 0.98, -0.72],
    fromFov: 58,
    toFov: 54,
    smoothTransitionFrames: 16,
  },
  // 0:48.0-0:52.2: Stormy next afternoon — wide open creaking door & empty corner where green umbrella stood
  {
    startFrame: 1440,
    endFrame: 1565,
    fromPos: [0.35, 1.32, 0.45],
    toPos: [-0.15, 1.14, 0.92],
    fromTarget: [0.42, 1.12, 2.75],
    toTarget: [-0.14, 0.72, 2.55],
    fromFov: 58,
    toFov: 54,
  },
  // 0:52.2-0:55.8: Empty plate -> Dimas rushes to far side (-Z) & lifts Tudung Saji (completely clear view!)
  {
    startFrame: 1565,
    endFrame: 1675,
    fromPos: [0.75, 1.52, 1.48],
    toPos: [0.15, 1.44, 1.18],
    fromTarget: [-0.08, 0.88, -0.04],
    toTarget: [-0.22, 0.86, -0.08],
    fromFov: 54,
    toFov: 48,
    smoothTransitionFrames: 14,
  },
  // 0:55.8-1:00.0: Chilling unobstructed overhead-angle push-in onto trembling note: "Ibu jemput Bagas."
  {
    startFrame: 1675,
    endFrame: 1800,
    fromPos: [-0.22, 1.46, 0.56],
    toPos: [-0.24, 1.24, 0.34],
    fromTarget: [-0.24, 0.76, -0.02],
    toTarget: [-0.24, 0.76, -0.02],
    fromFov: 46,
    toFov: 36,
  },
];

export const Episode1Scene: React.FC<{
  cameraOverride?: CameraOverrideSpec;
  frameOverride?: number;
}> = ({ cameraOverride, frameOverride }) => {
  const ctxFrame = useCurrentFrame();
  const frame = frameOverride ?? ctxFrame;

  // ========================================================
  // 1. DYNAMIC STORY LIGHTING (Golden Warm -> Night Desk -> Cold Blue -> Rain Grey)
  // ========================================================
  let moodA: LightingMood = 'golden_warm';
  let moodB: LightingMood = 'golden_warm';
  let moodBlend = 0;
  let rainIntensity = 0;
  let isGoldenHour = true;
  let isNight = false;

  if (frame < 600) {
    moodA = 'golden_warm';
  } else if (frame < 874) {
    moodA = 'night_desk';
    isGoldenHour = false;
    isNight = true;
  } else if (frame < 1440) {
    moodA = 'night_desk';
    moodB = 'cold_blue';
    moodBlend = snappyEase(frame, 874, 24, 0);
    isGoldenHour = false;
    isNight = true;
  } else {
    moodA = 'rain_grey_indoor';
    rainIntensity = 1.0;
    isGoldenHour = false;
    isNight = false;
  }

  // ========================================================
  // 2. TRUE 3D IK & CHILD-OF CONSTRAINT INTERACTIONS
  // ========================================================
  const state = evaluateEpisode1Frame(frame);

  // Kampung cat in Ep 1 Scene 2 (open front-right floor!)
  const catVisible = frame >= 415 && frame < 600;
  const catRun = snappyEase(frame, 445, 50, 0.05);
  const camState = cameraOverride
    ? {
        position: cameraOverride.position,
        target: cameraOverride.target,
        fov: cameraOverride.fov,
        shotIndex: 0,
        isHardCut: true,
      }
    : evaluateCameraShots(frame, EP1_CAMERA_SHOTS);
  const prevCamState = cameraOverride
    ? camState
    : evaluateCameraShots(Math.max(0, frame - 1), EP1_CAMERA_SHOTS);

  const rimColor =
    moodA === 'golden_warm'
      ? '#ffc470'
      : moodA === 'night_desk' || moodB === 'cold_blue'
        ? '#92d2ff'
        : '#c8e2ff';

  return (
    <CameraPosProvider
      position={camState.position}
      target={camState.target}
      fov={camState.fov}
      prevState={prevCamState}
      isHardCut={camState.isHardCut}
      rimColor={rimColor}
      rimStrength={0.85}
    >
      <StoryLightingRig moodA={moodA} moodB={moodB} blend={moodBlend} />
      <CinematicCamera frame={frame} shots={EP1_CAMERA_SHOTS} override={cameraOverride} />

      <IndonesianHomeSet
        frame={frame}
        doorOpenAngle={state.doorOpenAngle}
        showUmbrellaByDoor={frame < 1440}
        showOjekJacketOnHook={true}
        plateTransform={state.plate.transform}
        chickenTransform={state.chicken.transform}
        chickenVisible={state.chickenVisible}
        tudungTransform={state.tudung.transform}
        showBukuYasin={true}
        showTremblingNote={state.showTremblingNote}
        tremblingNoteTransform={state.tremblingNote.transform}
        drawingPaperTransform={state.drawingPaper.transform}
        crayonTransform={state.crayon.transform}
        rainIntensity={rainIntensity}
        isGoldenHour={isGoldenHour}
        isNight={isNight}
      />

      {state.nekVisible && (
        <Character25D id="nek_sumi" frame={frame} pose={state.nekPose} />
      )}
      {state.dimasVisible && (
        <Character25D id="dimas" frame={frame} pose={state.dimasPose} />
      )}
      {catVisible && (
        <KampungCat25D
          frame={frame}
          position={[lerp(1.42, 0.84, catRun), 0, lerp(0.88, 0.68, catRun)]}
          rotationY={-Math.PI / 2 - 0.15}
          excited={frame >= 480 && frame < 514}
          eating={frame >= 514}
        />
      )}
    </CameraPosProvider>
  );
};

export const Episode1Composition: React.FC = () => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();

  const moodTint =
    frame < 600
      ? 'rgba(255, 175, 105, 0.06)'
      : frame < 874
        ? 'rgba(30, 50, 88, 0.08)'
        : frame < 1440
          ? 'rgba(42, 85, 155, 0.14)'
          : 'rgba(85, 98, 114, 0.12)';

  const blackout =
    frame >= 1765
      ? clamp((frame - 1765) / 14, 0, 1)
      : frame < 8
        ? 1 - frame / 8
        : 0;
  const endCardOpacity = frame >= 1776 ? clamp((frame - 1776) / 12, 0, 1) : 0;

  return (
    <AbsoluteFill style={{ backgroundColor: '#0c0d14' }}>
      <Audio src={staticFile('audio/ep1_soundtrack.wav')} />
      <ThreeCanvas
        width={width}
        height={height}
        shadows="percentage"
        camera={{ fov: 44, near: 0.1, far: 80 }}
      >
        <Episode1Scene />
      </ThreeCanvas>
      <CinematicOverlay
        episodeLabel="EPISODE 1"
        episodeTitle="Ayamnya Nanti Dingin"
        dialogues={EP1_DIALOGUES}
        moodTint={moodTint}
        vignetteStrength={0.55}
        blackout={blackout}
        endCardText="Bersambung..."
        endCardOpacity={endCardOpacity}
      />
    </AbsoluteFill>
  );
};
