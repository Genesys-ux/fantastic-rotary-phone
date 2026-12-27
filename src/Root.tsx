import React from 'react';
import { Composition } from 'remotion';
import { Episode1Composition } from './episodes/Episode1';
import { Episode2Composition } from './episodes/Episode2';
import { CharacterTurnaround360 } from './episodes/CharacterTurnaround360';
import { GripCloseupQA } from './episodes/GripCloseupQA';

// Format Vertikal 9:16 (1080x1920), 30 fps
export const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition
        id="Episode1-AyamnyaNantiDingin"
        component={Episode1Composition}
        durationInFrames={1800}
        fps={30}
        width={1080}
        height={1920}
      />
      <Composition
        id="Episode2-Jemputan"
        component={Episode2Composition}
        durationInFrames={1800}
        fps={30}
        width={1080}
        height={1920}
      />
      <Composition
        id="CharacterTurnaround360"
        component={CharacterTurnaround360}
        durationInFrames={180}
        fps={30}
        width={1080}
        height={1920}
      />
      <Composition
        id="GripCloseupQA"
        component={GripCloseupQA as unknown as React.FC<Record<string, unknown>>}
        durationInFrames={64}
        fps={30}
        width={640}
        height={640}
        defaultProps={{}}
      />
    </>
  );
};
