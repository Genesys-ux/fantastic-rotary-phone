import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';
import { loadFont } from '@remotion/google-fonts/PlusJakartaSans';
import { loadFont as loadSerif } from '@remotion/google-fonts/Lora';

const { fontFamily: sansFont } = loadFont('normal', {
  weights: ['600', '700', '800'],
  subsets: ['latin'],
});
const { fontFamily: serifFont } = loadSerif('italic', {
  weights: ['600'],
  subsets: ['latin'],
});

export interface DialogueCue {
  startFrame: number;
  endFrame: number;
  speaker?: string;
  text: string;
  emphasis?: 'normal' | 'shout' | 'whisper' | 'handwriting';
}

export interface OverlayProps {
  episodeLabel: string;
  episodeTitle: string;
  dialogues: DialogueCue[];
  // Dramatic full-frame transitions (blackouts, headlight whiteout, end card)
  whiteFlash?: number; // 0..1 blinding headlight whiteout
  blackout?: number; // 0..1 black fade
  endCardText?: string;
  endCardOpacity?: number;
  // Color grading tint overlay matching Global Rule ACES warmth & vignette
  moodTint?: string;
  vignetteStrength?: number;
  timeStampBanner?: { startFrame: number; endFrame: number; text: string };
}

export const CinematicOverlay: React.FC<OverlayProps> = ({
  episodeLabel,
  episodeTitle,
  dialogues,
  whiteFlash = 0,
  blackout = 0,
  endCardText,
  endCardOpacity = 0,
  moodTint = 'rgba(255, 195, 140, 0.04)',
  vignetteStrength = 0.55,
  timeStampBanner,
}) => {
  const frame = useCurrentFrame();

  // Active dialogue cue
  const activeCue = dialogues.find(
    (d) => frame >= d.startFrame && frame <= d.endFrame
  );

  // Subtle top episode badge visible in first 3.5 seconds
  const titleOpacity = interpolate(frame, [4, 20, 88, 108], [0, 0.92, 0.92, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  // Flashback timestamp banner (e.g. "Sepuluh menit sebelumnya...")
  const bannerOpacity = timeStampBanner
    ? interpolate(
        frame,
        [
          timeStampBanner.startFrame,
          timeStampBanner.startFrame + 12,
          timeStampBanner.endFrame - 14,
          timeStampBanner.endFrame,
        ],
        [0, 1, 1, 0],
        { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
      )
    : 0;

  return (
    <AbsoluteFill style={{ pointerEvents: 'none' }}>
      {/* Subtle atmospheric color-grade glaze */}
      <AbsoluteFill style={{ backgroundColor: moodTint }} />

      {/* Global Rule calibrated Vignette (0.55) keeping center-frame bright white head prominent */}
      <AbsoluteFill
        style={{
          background: `radial-gradient(ellipse at 50% 48%, rgba(0,0,0,0) 44%, rgba(12,10,18,${vignetteStrength}) 100%)`,
        }}
      />

      {/* Minimalist Top Episode Header (fades gently after hook start) */}
      {titleOpacity > 0.01 && (
        <div
          style={{
            position: 'absolute',
            top: 78,
            left: 0,
            right: 0,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            opacity: titleOpacity,
          }}
        >
          <div
            style={{
              fontFamily: sansFont,
              fontSize: 22,
              fontWeight: 700,
              letterSpacing: 5,
              textTransform: 'uppercase',
              color: 'rgba(255, 224, 178, 0.88)',
              textShadow: '0 2px 12px rgba(0,0,0,0.75)',
            }}
          >
            UNTUK BAGAS · {episodeLabel}
          </div>
          <div
            style={{
              fontFamily: serifFont,
              fontSize: 38,
              fontStyle: 'italic',
              color: '#fff8ec',
              marginTop: 6,
              textShadow: '0 3px 16px rgba(0,0,0,0.85)',
            }}
          >
            {episodeTitle}
          </div>
        </div>
      )}

      {/* Optional flashback / time banner */}
      {timeStampBanner && bannerOpacity > 0.01 && (
        <div
          style={{
            position: 'absolute',
            top: 155,
            left: 0,
            right: 0,
            textAlign: 'center',
            opacity: bannerOpacity,
          }}
        >
          <span
            style={{
              fontFamily: serifFont,
              fontStyle: 'italic',
              fontSize: 34,
              color: '#edf2fa',
              background: 'rgba(15, 22, 34, 0.58)',
              padding: '10px 28px',
              borderRadius: 999,
              letterSpacing: 1,
              border: '1px solid rgba(255,255,255,0.18)',
            }}
          >
            {timeStampBanner.text}
          </span>
        </div>
      )}

      {/* Cinematic Indonesian Dialogue Subtitle Bar (Mobile 9:16 Safe Zone!) */}
      {activeCue && (() => {
        const cueIn = interpolate(
          frame,
          [activeCue.startFrame, activeCue.startFrame + 6],
          [0, 1],
          { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
        );
        const cueOut = interpolate(
          frame,
          [activeCue.endFrame - 6, activeCue.endFrame],
          [1, 0],
          { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
        );
        const op = Math.min(cueIn, cueOut);
        const isShout = activeCue.emphasis === 'shout';
        const isHandwriting = activeCue.emphasis === 'handwriting';
        const isWhisper = activeCue.emphasis === 'whisper';
        const shakeX = isShout ? Math.sin(frame * 2.8) * 5 : 0;

        return (
          <div
            style={{
              position: 'absolute',
              bottom: 185,
              left: 56,
              right: 56,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              opacity: op,
              translate: `${shakeX}px ${(1 - cueIn) * 14}px`,
            }}
          >
            {activeCue.speaker && (
              <div
                style={{
                  fontFamily: sansFont,
                  fontSize: 22,
                  fontWeight: 700,
                  letterSpacing: 3,
                  textTransform: 'uppercase',
                  color: isShout ? '#ff9f8e' : '#ffd89e',
                  marginBottom: 8,
                  textShadow: '0 2px 10px rgba(0,0,0,0.9)',
                }}
              >
                {activeCue.speaker}
              </div>
            )}
            <div
              style={{
                fontFamily: isHandwriting ? serifFont : sansFont,
                fontStyle: isHandwriting || isWhisper ? 'italic' : 'normal',
                fontSize: isShout ? 48 : isHandwriting ? 44 : 38,
                fontWeight: isShout ? 800 : 600,
                lineHeight: 1.28,
                textAlign: 'center',
                color: isShout ? '#ffffff' : isHandwriting ? '#fff4d6' : '#f8f6f0',
                background: isShout
                  ? 'rgba(30, 10, 14, 0.72)'
                  : 'rgba(14, 16, 24, 0.62)',
                padding: isShout ? '18px 34px' : '14px 28px',
                borderRadius: 18,
                border: isShout
                  ? '2px solid rgba(255, 130, 110, 0.55)'
                  : '1px solid rgba(255, 255, 255, 0.14)',
                textShadow: '0 2px 12px rgba(0,0,0,0.85)',
                maxWidth: 920,
              }}
            >
              {activeCue.text}
            </div>
          </div>
        );
      })()}

      {/* Blinding Headlight White Flash (Ep 2 0:06.8) */}
      {whiteFlash > 0.005 && (
        <AbsoluteFill
          style={{
            backgroundColor: '#fffdf5',
            opacity: Math.min(1, whiteFlash),
          }}
        />
      )}

      {/* Dramatic Blackout */}
      {blackout > 0.005 && (
        <AbsoluteFill
          style={{
            backgroundColor: '#07080c',
            opacity: Math.min(1, blackout),
          }}
        />
      )}

      {/* End Card ("Bersambung..." / "Untuk Bagas") */}
      {endCardText && endCardOpacity > 0.01 && (
        <AbsoluteFill
          style={{
            justifyContent: 'center',
            alignItems: 'center',
            opacity: endCardOpacity,
          }}
        >
          <div
            style={{
              fontFamily: serifFont,
              fontStyle: 'italic',
              fontSize: 54,
              letterSpacing: 3,
              color: '#f5ebd6',
              textShadow: '0 4px 24px rgba(0,0,0,0.8)',
            }}
          >
            {endCardText}
          </div>
        </AbsoluteFill>
      )}
    </AbsoluteFill>
  );
};
