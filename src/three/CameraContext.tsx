import React, { createContext, useContext } from 'react';
import { clamp, lerp, snappyEase } from '../characters/motionEngine';
import type { CameraShot } from './LightingAndCamera';

export interface CameraState {
  position: [number, number, number];
  target: [number, number, number];
  fov: number;
  shotIndex: number;
  isHardCut: boolean;
}

// Pure deterministic camera solver so CinematicCamera, 2D 360-view characters,
// Depth-of-Field auto-focus, and Reprojection Velocity Motion Blur stay 100% synced per frame!
export function evaluateCameraShots(frame: number, shots: CameraShot[]): CameraState {
  if (shots.length === 0) {
    return {
      position: [0, 1.3, 3.0],
      target: [0, 1.0, 0],
      fov: 50,
      shotIndex: 0,
      isHardCut: false,
    };
  }
  const f = Math.max(0, frame);
  let activeIdx = 0;
  for (let i = 0; i < shots.length; i++) {
    if (f >= shots[i].startFrame) activeIdx = i;
  }
  const shot = shots[activeIdx];
  const dur = Math.max(1, shot.endFrame - shot.startFrame);
  const localT = clamp((f - shot.startFrame) / dur, 0, 1);

  const eased =
    shot.overshoot && shot.overshoot > 0
      ? snappyEase(f, shot.startFrame, dur, shot.overshoot)
      : localT < 0.5
        ? 2 * localT * localT
        : 1 - Math.pow(-2 * localT + 2, 2) / 2;

  let px = lerp(shot.fromPos[0], shot.toPos[0], eased);
  let py = lerp(shot.fromPos[1], shot.toPos[1], eased);
  let pz = lerp(shot.fromPos[2], shot.toPos[2], eased);
  let tx = lerp(shot.fromTarget[0], shot.toTarget[0], eased);
  let ty = lerp(shot.fromTarget[1], shot.toTarget[1], eased);
  let tz = lerp(shot.fromTarget[2], shot.toTarget[2], eased);
  let fov = lerp(shot.fromFov ?? 50, shot.toFov ?? 46, eased);

  if (
    activeIdx > 0 &&
    shot.smoothTransitionFrames &&
    f - shot.startFrame < shot.smoothTransitionFrames
  ) {
    const prev = shots[activeIdx - 1];
    const bt = snappyEase(f, shot.startFrame, shot.smoothTransitionFrames, 0.03);
    px = lerp(prev.toPos[0], px, bt);
    py = lerp(prev.toPos[1], py, bt);
    pz = lerp(prev.toPos[2], pz, bt);
    tx = lerp(prev.toTarget[0], tx, bt);
    ty = lerp(prev.toTarget[1], ty, bt);
    tz = lerp(prev.toTarget[2], tz, bt);
    fov = lerp(prev.toFov ?? 46, fov, bt);
  }

  // Flag hard shot cuts (frames 0..1 of a non-blended shot) so motion blur never smears across a cut!
  const isHardCut =
    f <= 0 || (f - shot.startFrame < 1 && !shot.smoothTransitionFrames);

  return {
    position: [px, py, pz],
    target: [tx, ty, tz],
    fov,
    shotIndex: activeIdx,
    isHardCut,
  };
}

export interface SceneCameraInfo {
  position: [number, number, number];
  target: [number, number, number];
  fov: number;
  prevPosition: [number, number, number];
  prevTarget: [number, number, number];
  prevFov: number;
  isHardCut: boolean;
  focusDistance: number;
  rimColor: string;
  rimStrength: number;
}

const DEFAULT_CAMERA_INFO: SceneCameraInfo = {
  position: [0, 1.3, 3.0],
  target: [0, 1.0, 0],
  fov: 50,
  prevPosition: [0, 1.3, 3.0],
  prevTarget: [0, 1.0, 0],
  prevFov: 50,
  isHardCut: true,
  focusDistance: 3.0,
  rimColor: '#ffd499',
  rimStrength: 0.7,
};

export const SceneCameraContext = createContext<SceneCameraInfo>(DEFAULT_CAMERA_INFO);

export const CameraPosProvider: React.FC<{
  position: [number, number, number];
  target?: [number, number, number];
  fov?: number;
  prevState?: CameraState;
  isHardCut?: boolean;
  rimColor?: string;
  rimStrength?: number;
  children: React.ReactNode;
}> = ({
  position,
  target = [0, 1.0, 0],
  fov = 50,
  prevState,
  isHardCut = false,
  rimColor = '#ffd499',
  rimStrength = 0.72,
  children,
}) => {
  const dx = position[0] - target[0];
  const dy = position[1] - target[1];
  const dz = position[2] - target[2];
  const focusDistance = Math.max(0.5, Math.hypot(dx, dy, dz));

  const value: SceneCameraInfo = {
    position,
    target,
    fov,
    prevPosition: prevState ? prevState.position : position,
    prevTarget: prevState ? prevState.target : target,
    prevFov: prevState ? prevState.fov : fov,
    isHardCut: isHardCut || !prevState,
    focusDistance,
    rimColor,
    rimStrength,
  };

  return (
    <SceneCameraContext.Provider value={value}>
      {children}
    </SceneCameraContext.Provider>
  );
};

export function useSceneCameraPos(): [number, number, number] {
  return useContext(SceneCameraContext).position;
}

export function useSceneCameraInfo(): SceneCameraInfo {
  return useContext(SceneCameraContext);
}
