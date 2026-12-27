import React from 'react';
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from 'remotion';
import { ThreeCanvas } from '@remotion/three';
import { Episode1Scene } from './Episode1';
import { Episode2Scene } from './Episode2';

export interface GripShotItem {
  filename: string;
  episode: 1 | 2;
  targetFrame: number;
  camPos: [number, number, number];
  camTarget: [number, number, number];
  fov: number;
  label: string;
  phaseLabel: string;
  influence: 0 | 1;
}

export interface GripCloseupQAProps {
  shots?: GripShotItem[];
}

const DEFAULT_SHOT: GripShotItem = {
  filename: 'ep1_piring_2_grab.png',
  episode: 1,
  targetFrame: 10,
  camPos: [0.32, 1.02, 0.38],
  camTarget: [0.16, 0.76, -0.04],
  fov: 38,
  label: 'Ep1 Piring',
  phaseLabel: 'Saat Pegang',
  influence: 1,
};

export const GripCloseupQA: React.FC<GripCloseupQAProps> = ({ shots = [DEFAULT_SHOT] }) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const shot = shots[Math.min(frame, shots.length - 1)] ?? DEFAULT_SHOT;
  const cameraOverride = {
    position: shot.camPos,
    target: shot.camTarget,
    fov: shot.fov,
  };

  return (
    <AbsoluteFill style={{ backgroundColor: '#0c0d14' }}>
      <ThreeCanvas
        width={width}
        height={height}
        shadows="percentage"
        camera={{ fov: shot.fov, near: 0.04, far: 80 }}
      >
        {shot.episode === 1 ? (
          <Episode1Scene cameraOverride={cameraOverride} frameOverride={shot.targetFrame} />
        ) : (
          <Episode2Scene cameraOverride={cameraOverride} frameOverride={shot.targetFrame} />
        )}
      </ThreeCanvas>
      <div
        style={{
          position: 'absolute',
          top: 14,
          left: 14,
          right: 14,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          pointerEvents: 'none',
          fontFamily: 'system-ui, -apple-system, sans-serif',
        }}
      >
        <div
          style={{
            background: 'rgba(12, 14, 22, 0.82)',
            color: '#fff8ec',
            padding: '6px 14px',
            borderRadius: 10,
            fontSize: 17,
            fontWeight: 700,
            border: '1px solid rgba(255,220,165,0.35)',
          }}
        >
          {shot.label} · {shot.phaseLabel} (f{shot.targetFrame})
        </div>
        <div
          style={{
            background: shot.influence === 1 ? 'rgba(26, 118, 62, 0.90)' : 'rgba(92, 62, 34, 0.90)',
            color: '#ffffff',
            padding: '6px 12px',
            borderRadius: 10,
            fontSize: 15,
            fontWeight: 700,
          }}
        >
          Child Of: {shot.influence}
        </div>
      </div>
    </AbsoluteFill>
  );
};
