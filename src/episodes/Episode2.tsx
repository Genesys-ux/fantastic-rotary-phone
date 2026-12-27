import React from 'react';
import { AbsoluteFill, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { Audio } from '@remotion/media';
import { ThreeCanvas } from '@remotion/three';
import { Character25D } from '../characters/Character25D';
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
import { RainyStreetSet } from '../three/RainyStreetSet';
import { CinematicOverlay, DialogueCue } from '../components/CinematicOverlay';
import { evaluateEpisode2Frame } from './episodeInteractions';

// ============================================================
// EPISODE 2: "Jemputan" (60s = 1800 frames @ 30fps, 1080x1920)
// STRICT DIRECTOR NOTES TIMING (UNCHANGED!):
// - 0:26.0 - 0:28.0 (f 780 - 840): EXACT 2-SECOND PAUSE before "Bukan."
// - 0:54.5 - 0:56.5 (f 1635 - 1695): EXACT 2-SECOND PAUSE before "Tadi sore."
// ============================================================

const EP2_DIALOGUES: DialogueCue[] = [
  {
    startFrame: 148,
    endFrame: 198,
    speaker: 'Nek Sumi',
    text: '“Bagas?”',
    emphasis: 'whisper',
  },
  {
    startFrame: 706,
    endFrame: 774,
    speaker: 'Dimas',
    text: '“Bu... Bagas pulang.”',
    emphasis: 'whisper',
  },
  // EXACT 2-SECOND DRAMATIC PAUSE: f 780..840 (26.0s..28.0s) — ZERO DIALOGUE!
  {
    startFrame: 840,
    endFrame: 900,
    speaker: 'Nek Sumi',
    text: '“Bukan. Kamu Dimas.”',
  },
  {
    startFrame: 912,
    endFrame: 1062,
    speaker: 'Nek Sumi',
    text: '“Kalau Ibu lupa, jangan marah, ya. Ibu cuma takut ada anak pulang dalam keadaan lapar.”',
  },
  {
    startFrame: 1082,
    endFrame: 1162,
    speaker: 'Dimas',
    text: '“Aku kangen Ayah, Nek.”',
  },
  {
    startFrame: 1170,
    endFrame: 1226,
    speaker: 'Nek Sumi',
    text: '“Ibu juga.”',
    emphasis: 'whisper',
  },
  {
    startFrame: 1278,
    endFrame: 1326,
    speaker: 'Nek Sumi',
    text: '“Makan dulu, Gas.”',
    emphasis: 'whisper',
  },
  {
    startFrame: 1332,
    endFrame: 1378,
    speaker: 'Dimas',
    text: '“Iya, Bu.”',
  },
  {
    startFrame: 1472,
    endFrame: 1528,
    text: '“Untuk Dimas”',
    emphasis: 'handwriting',
  },
  {
    startFrame: 1582,
    endFrame: 1634,
    speaker: 'Dimas',
    text: '“Nek... Ayah kasih ini kapan?”',
  },
  // EXACT 2-SECOND DRAMATIC PAUSE: f 1635..1695 (54.5s..56.5s) — ZERO DIALOGUE!
  {
    startFrame: 1695,
    endFrame: 1752,
    speaker: 'Nek Sumi',
    text: '“Tadi sore.”',
    emphasis: 'whisper',
  },
];

// 16 mathematically calibrated 9:16 vertical camera shots (UNCHANGED!)
const EP2_CAMERA_SHOTS: CameraShot[] = [
  // 0:00-0:03.2: HOOK — Nek Sumi alone in pouring rain at Pos Ronda roadside (D = 4.2m wide vertical!)
  {
    startFrame: 0,
    endFrame: 95,
    fromPos: [1.65, 1.48, 4.45],
    toPos: [0.85, 1.32, 3.55],
    fromTarget: [0.0, 0.96, 0.12],
    toTarget: [0.0, 1.02, 0.18],
    fromFov: 56,
    toFov: 52,
  },
  // 0:03.2-0:07.0: Blinding motorbike headlights rushing in — Nek Sumi stands waving smiling "Bagas?" (D = 2.65m!)
  {
    startFrame: 95,
    endFrame: 210,
    fromPos: [-1.15, 1.38, 3.25],
    toPos: [-0.88, 1.36, 2.78],
    fromTarget: [0.0, 1.05, 0.35],
    toTarget: [-0.08, 1.12, 0.42],
    fromFov: 54,
    toFov: 48,
    overshoot: 0.04,
  },
  // 0:07.0-0:10.0: Flashback inside rainy home — Dimas reads trembling note & bolts to coat hook!
  {
    startFrame: 210,
    endFrame: 300,
    fromPos: [0.65, 1.36, 0.45],
    toPos: [0.62, 1.28, 0.92],
    fromTarget: [-0.12, 0.96, 0.55],
    toTarget: [-0.30, 1.06, 2.40],
    fromFov: 56,
    toFov: 52,
  },
  // 0:10.0-0:11.8: Dimas snatches Bagas's oversized green ojek jacket & dashes out open front door!
  {
    startFrame: 300,
    endFrame: 355,
    fromPos: [0.75, 1.28, 0.72],
    toPos: [0.65, 1.24, 1.25],
    fromTarget: [-0.20, 1.04, 2.48],
    toTarget: [0.45, 1.02, 3.05],
    fromFov: 54,
    toFov: 56,
    smoothTransitionFrames: 10,
  },
  // 0:11.8-0:18.0: Dynamic side-front tracking sprint — Dimas sprinting through heavy rain in oversized jacket (D = 3.4m!)
  {
    startFrame: 355,
    endFrame: 540,
    fromPos: [-6.6, 1.18, 5.45],
    toPos: [-0.8, 1.12, 5.15],
    fromTarget: [-8.5, 0.84, 2.30],
    toTarget: [-2.6, 0.84, 2.20],
    fromFov: 56,
    toFov: 52,
  },
  // 0:18.0-0:21.5: Motorbike zooms right past Pos Ronda -> Nek Sumi is safe clutching banana leaf parcel!
  {
    startFrame: 540,
    endFrame: 645,
    fromPos: [2.45, 1.42, 4.65],
    toPos: [1.05, 1.34, 3.45],
    fromTarget: [0.0, 1.08, -0.05],
    toTarget: [0.0, 1.08, -0.05],
    fromFov: 58,
    toFov: 52,
  },
  // 0:21.5-0:26.0: Dimas skids in front of Pos Ronda: "Bu... Bagas pulang." (full 2-shot D = 3.2m!)
  {
    startFrame: 645,
    endFrame: 780,
    fromPos: [-1.55, 1.32, 3.15],
    toPos: [-1.22, 1.26, 2.65],
    fromTarget: [-0.04, 1.06, 0.25],
    toTarget: [-0.04, 1.06, 0.25],
    fromFov: 54,
    toFov: 50,
    smoothTransitionFrames: 14,
  },
  // 0:26.0-0:28.0: EXACT 2-SECOND PAUSE — intimate clear close-up on Nek Sumi studying Dimas (D = 2.05m!)
  {
    startFrame: 780,
    endFrame: 840,
    fromPos: [-0.45, 1.56, 2.08],
    toPos: [-0.32, 1.52, 1.82],
    fromTarget: [0.12, 1.42, -0.04],
    toTarget: [0.12, 1.42, -0.04],
    fromFov: 48,
    toFov: 44,
  },
  // 0:28.0-0:30.4: "Bukan. Kamu Dimas." — warm golden light blooming around both characters
  {
    startFrame: 840,
    endFrame: 912,
    fromPos: [-0.32, 1.52, 1.82],
    toPos: [-0.85, 1.42, 2.45],
    fromTarget: [0.12, 1.38, -0.04],
    toTarget: [0.0, 1.20, 0.18],
    fromFov: 44,
    toFov: 52,
    smoothTransitionFrames: 12,
  },
  // 0:30.4-0:36.0: Nek Sumi comforts Dimas under warm golden Pos Ronda bulb (D = 2.85m)
  {
    startFrame: 912,
    endFrame: 1080,
    fromPos: [1.35, 1.36, 2.75],
    toPos: [1.05, 1.30, 2.38],
    fromTarget: [-0.02, 1.16, 0.18],
    toTarget: [-0.02, 1.14, 0.18],
    fromFov: 54,
    toFov: 50,
    smoothTransitionFrames: 14,
  },
  // 0:36.0-0:41.2: Deep emotional embrace! Clean orbit keeping BOTH 2D crying faces side-by-side & unobstructed!
  {
    startFrame: 1080,
    endFrame: 1236,
    fromPos: [0.95, 1.34, 2.65],
    toPos: [-0.25, 1.30, 2.52],
    fromTarget: [-0.04, 1.16, 0.16],
    toTarget: [-0.04, 1.16, 0.16],
    fromFov: 52,
    toFov: 48,
    smoothTransitionFrames: 14,
  },
  // 0:41.2-0:46.0: Nek Sumi's gaze drifts vacant ("Makan dulu, Gas.") -> Dimas smiles ("Iya, Bu.") (D = 2.35m)
  {
    startFrame: 1236,
    endFrame: 1380,
    fromPos: [-0.88, 1.38, 2.35],
    toPos: [0.35, 1.28, 2.22],
    fromTarget: [0.04, 1.24, 0.10],
    toTarget: [-0.08, 1.14, 0.25],
    fromFov: 50,
    toFov: 48,
    smoothTransitionFrames: 14,
  },
  // 0:46.0-0:51.0: Home Finale — Nek Sumi hands brown paper box -> push-in on Bagas's writing "Untuk Dimas"
  {
    startFrame: 1380,
    endFrame: 1530,
    fromPos: [0.78, 1.48, 1.58],
    toPos: [0.22, 1.28, 0.78],
    fromTarget: [0.05, 0.94, 0.08],
    toTarget: [0.08, 0.84, 0.12],
    fromFov: 54,
    toFov: 42,
  },
  // 0:51.0-0:54.5: Ratih gasps in shock -> drops drinking glass -> SHATTERS on floor! (D = 2.65m showing face + shards!)
  {
    startFrame: 1530,
    endFrame: 1635,
    fromPos: [0.28, 1.32, 2.62],
    toPos: [-0.32, 1.05, 2.48],
    fromTarget: [-0.88, 0.98, 0.42],
    toTarget: [-0.82, 0.68, 0.46],
    fromFov: 56,
    toFov: 52,
    overshoot: 0.05,
  },
  // 0:54.5-0:56.5: EXACT 2-SECOND PAUSE — dead hush as Nek Sumi slowly turns toward closed door (D = 2.05m!)
  {
    startFrame: 1635,
    endFrame: 1695,
    fromPos: [-0.52, 1.38, 1.42],
    toPos: [-0.36, 1.36, 1.18],
    fromTarget: [0.10, 1.18, -0.58],
    toTarget: [0.12, 1.18, -0.58],
    fromFov: 50,
    toFov: 46,
  },
  // 0:56.5-1:00.0: "Tadi sore." -> Camera sweeps to wooden front door creaking slowly open ALL BY ITSELF!
  {
    startFrame: 1695,
    endFrame: 1800,
    fromPos: [-0.15, 1.28, 0.68],
    toPos: [0.32, 1.24, 1.35],
    fromTarget: [0.28, 1.16, 1.25],
    toTarget: [0.52, 1.08, 2.75],
    fromFov: 52,
    toFov: 46,
    smoothTransitionFrames: 16,
  },
];

export const Episode2Scene: React.FC<{
  cameraOverride?: CameraOverrideSpec;
  frameOverride?: number;
}> = ({ cameraOverride, frameOverride }) => {
  const ctxFrame = useCurrentFrame();
  const frame = frameOverride ?? ctxFrame;

  const camState = cameraOverride
    ? {
        position: cameraOverride.position,
        target: cameraOverride.target,
        fov: cameraOverride.fov,
        shotIndex: 0,
        isHardCut: true,
      }
    : evaluateCameraShots(frame, EP2_CAMERA_SHOTS);
  const prevCamState = cameraOverride
    ? camState
    : evaluateCameraShots(Math.max(0, frame - 1), EP2_CAMERA_SHOTS);

  // ========================================================
  // 1. TRUE 3D IK & CHILD-OF CONSTRAINT INTERACTIONS
  // ========================================================
  const state = evaluateEpisode2Frame(frame);

  // ========================================================
  // 2. DYNAMIC STORY LIGHTING
  // ========================================================
  let moodA: LightingMood = 'rain_grey_street';
  let moodB: LightingMood = 'rain_grey_street';
  let moodBlend = 0;
  let extraFlash = 0;

  if (frame < 210) {
    moodA = 'rain_grey_street';
    extraFlash = clamp((frame - 160) / 45, 0, 1) * 1.4;
  } else if (frame < 355) {
    moodA = 'rain_grey_indoor';
  } else if (frame < 840) {
    moodA = 'rain_grey_street';
  } else if (frame < 1380) {
    moodA = 'rain_grey_street';
    moodB = 'ronda_warm_hug';
    moodBlend = snappyEase(frame, 840, 48, 0);
  } else {
    moodA = 'finale_mysterious';
  }

  // ========================================================
  // 3. STREET & POS RONDA SCENE (Hook + Sprint + Reunion)
  // ========================================================
  if (state.isStreet) {
    let showBike = false;
    let bikePos: [number, number, number] = [-10, 0, 2.5];
    let beamInt = 9;
    if (frame >= 65 && frame < 210) {
      showBike = true;
      const t = clamp((frame - 65) / 145, 0, 1);
      bikePos = [lerp(-14.5, -1.5, t * t * 0.65 + t * 0.35), 0, 2.35];
      beamInt = 9 + t * 14;
    } else if (frame >= 540 && frame < 640) {
      showBike = true;
      const t = clamp((frame - 540) / 85, 0, 1);
      bikePos = [lerp(-4.5, 14.5, t), 0, 2.45];
      beamInt = 12;
    }

    return (
      <CameraPosProvider
        position={camState.position}
        target={camState.target}
        fov={camState.fov}
        prevState={prevCamState}
        isHardCut={camState.isHardCut}
        rimColor={moodBlend > 0.35 ? '#ffcf7d' : '#9ad4ff'}
        rimStrength={0.92}
      >
        <StoryLightingRig
          moodA={moodA}
          moodB={moodB}
          blend={moodBlend}
          extraFlashIntensity={extraFlash}
        />
        <CinematicCamera frame={frame} shots={EP2_CAMERA_SHOTS} override={cameraOverride} />

        <RainyStreetSet
          frame={frame}
          rainIntensity={1.0}
          showMotorbike={showBike}
          motorbikePos={bikePos}
          motorbikeBeamIntensity={beamInt}
          posRondaWarmth={1.0 + moodBlend * 0.85}
          umbrellaTransform={state.umbrella.transform}
          bananaParcelTransform={state.bananaParcel.transform}
        />

        {state.nekVisible && (
          <Character25D id="nek_sumi" frame={frame} pose={state.nekPose} />
        )}
        {state.dimasVisible && (
          <Character25D id="dimas" frame={frame} pose={state.dimasPose} />
        )}
      </CameraPosProvider>
    );
  }

  // ========================================================
  // 4. INDONESIAN HOME SCENE (Flashback f 210..354 & Finale f 1380..1800)
  // ========================================================
  return (
    <CameraPosProvider
      position={camState.position}
      target={camState.target}
      fov={camState.fov}
      prevState={prevCamState}
      isHardCut={camState.isHardCut}
      rimColor={state.isFlashback ? '#c4e0ff' : '#96c8ff'}
      rimStrength={0.88}
    >
      <StoryLightingRig moodA={moodA} moodB={moodB} blend={moodBlend} />
      <CinematicCamera frame={frame} shots={EP2_CAMERA_SHOTS} override={cameraOverride} />

      <IndonesianHomeSet
        frame={frame}
        doorOpenAngle={state.doorOpenAngle}
        showUmbrellaByDoor={false}
        showOjekJacketOnHook={state.isFlashback && frame < 306}
        platePos={state.isFlashback ? [0.10, 0.756, 0.06] : [0.42, 0.756, 0.08]}
        chickenVisible={false}
        tudungPos={state.isFlashback ? [-0.50, 0.750, -0.22] : [-0.50, 0.750, -0.24]}
        showBukuYasin={true}
        showTremblingNote={state.isFlashback}
        tremblingNoteTransform={state.isFlashback ? state.tremblingNote.transform : undefined}
        showBrownBox={!state.isFlashback}
        brownBoxTransform={!state.isFlashback ? state.brownBox.transform : undefined}
        showHeldGlass={!state.isFlashback}
        drinkingGlassTransform={!state.isFlashback ? state.drinkingGlass.transform : undefined}
        glassShatterProgress={state.glassShatterProgress}
        glassDropOrigin={state.glassDropOrigin}
        rainIntensity={state.isFlashback ? 1.0 : 0.25}
        isGoldenHour={false}
        isNight={!state.isFlashback}
      />

      <Character25D id="dimas" frame={frame} pose={state.dimasPose} />

      {!state.isFlashback && (
        <>
          <Character25D id="nek_sumi" frame={frame} pose={state.nekPose} />
          <Character25D id="ratih" frame={frame} pose={state.ratihPose} />
        </>
      )}
    </CameraPosProvider>
  );
};

export const Episode2Composition: React.FC = () => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();

  const whiteFlash =
    frame >= 194 && frame <= 222
      ? frame <= 209
        ? clamp((frame - 194) / 14, 0, 1)
        : 1 - clamp((frame - 210) / 12, 0, 1)
      : 0;

  const moodTint =
    frame < 840
      ? 'rgba(72, 86, 106, 0.13)'
      : frame < 1380
        ? 'rgba(255, 192, 118, 0.08)'
        : 'rgba(38, 56, 86, 0.12)';

  const blackout =
    frame >= 1776
      ? clamp((frame - 1776) / 10, 0, 1)
      : frame < 6
        ? 1 - frame / 6
        : 0;
  const endCardOpacity = frame >= 1784 ? clamp((frame - 1784) / 10, 0, 1) : 0;

  return (
    <AbsoluteFill style={{ backgroundColor: '#0c0d14' }}>
      <Audio src={staticFile('audio/ep2_soundtrack.wav')} />
      <ThreeCanvas
        width={width}
        height={height}
        shadows="percentage"
        camera={{ fov: 44, near: 0.1, far: 85 }}
      >
        <Episode2Scene />
      </ThreeCanvas>
      <CinematicOverlay
        episodeLabel="EPISODE 2"
        episodeTitle="Jemputan"
        dialogues={EP2_DIALOGUES}
        moodTint={moodTint}
        vignetteStrength={0.55}
        whiteFlash={whiteFlash}
        blackout={blackout}
        endCardText="Untuk Bagas."
        endCardOpacity={endCardOpacity}
        timeStampBanner={{
          startFrame: 215,
          endFrame: 280,
          text: 'Sepuluh menit sebelumnya...',
        }}
      />
    </AbsoluteFill>
  );
};
