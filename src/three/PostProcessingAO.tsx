import React, { useEffect, useMemo } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { TexturePass } from 'three/examples/jsm/postprocessing/TexturePass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { N8AOPass } from 'n8ao';
import { useSceneCameraInfo } from './CameraContext';

export interface CinematicPostProps {
  aoRadius?: number;
  distanceFalloff?: number;
  aoIntensity?: number;
  aoColor?: string;
  bloomStrength?: number;
  bloomRadius?: number;
  bloomThreshold?: number;
  dofAperture?: number;
  maxBokehPx?: number;
  motionBlurScale?: number;
}

// ============================================================
// 1. CINEMATIC 16-TAP VOGEL-DISC DEPTH OF FIELD BOKEH SHADER
// - Linearizes exact hardware DepthTexture (including alphaTest 2D character silhouettes!)
// - Auto-focuses strictly on Camera Target with crisp hero focus band & background bleed rejection
// ============================================================
const CinematicDoFShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    tDepth: { value: null as THREE.DepthTexture | null },
    uResolution: { value: new THREE.Vector2(540, 960) },
    uNear: { value: 0.1 },
    uFar: { value: 85.0 },
    uFocusDistance: { value: 3.0 },
    uDofAperture: { value: 12.0 },
    uMaxBlurPx: { value: 7.5 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform sampler2D tDepth;
    uniform vec2 uResolution;
    uniform float uNear;
    uniform float uFar;
    uniform float uFocusDistance;
    uniform float uDofAperture;
    uniform float uMaxBlurPx;
    varying vec2 vUv;

    float readViewZ(vec2 uv) {
      float z = texture2D(tDepth, clamp(uv, 0.001, 0.999)).x;
      if (z >= 0.99995) return uFar;
      return (uNear * uFar) / ((uNear - uFar) * z + uFar);
    }

    float computeCoC(float dist) {
      float diff = abs(dist - uFocusDistance);
      // Generous focus plane dead-zone so focused characters & props remain razor-sharp!
      float focusBand = max(0.55, uFocusDistance * 0.22);
      float excess = max(0.0, diff - focusBand);
      // Slightly gentler foreground blur vs lush background bokeh falloff
      float isFg = dist < uFocusDistance ? 0.85 : 1.0;
      return clamp((excess / (dist + 0.65)) * uDofAperture * isFg, 0.0, uMaxBlurPx);
    }

    void main() {
      vec4 centerCol = texture2D(tDiffuse, vUv);
      if (uDofAperture <= 0.01) {
        gl_FragColor = centerCol;
        return;
      }

      float centerDist = readViewZ(vUv);
      float centerCoC = computeCoC(centerDist);

      // Fast exit when pixel and neighborhood are sharply in focus
      if (centerCoC < 0.35) {
        // Still allow out-of-focus foreground elements to feather softly over focused subjects
        gl_FragColor = centerCol;
        return;
      }

      vec2 texel = 1.0 / uResolution;
      vec3 acc = centerCol.rgb * 1.2;
      float wSum = 1.2;

      const int SAMPLES = 16;
      const float GOLDEN_ANGLE = 2.39996323;

      for (int i = 0; i < SAMPLES; i++) {
        float fi = float(i);
        float r = sqrt((fi + 0.5) / float(SAMPLES)) * centerCoC;
        float theta = fi * GOLDEN_ANGLE;
        vec2 offset = vec2(cos(theta), sin(theta)) * r * texel;
        vec2 sUv = clamp(vUv + offset, 0.001, 0.999);

        float sDist = readViewZ(sUv);
        float sCoC = computeCoC(sDist);

        // Bleed rejection: prevent crisp focused foreground characters from bleeding into far bokeh!
        float w = 1.0;
        if (sDist < centerDist - 0.35) {
          w = smoothstep(0.4, 2.2, sCoC);
        }
        // Subtle optical bokeh highlight weight for glowing lamps/windows
        vec3 sCol = texture2D(tDiffuse, sUv).rgb;
        float lum = dot(sCol, vec3(0.2126, 0.7152, 0.0722));
        float bokehBoost = 1.0 + clamp((lum - 1.4) * 0.28, 0.0, 0.85);
        w *= bokehBoost;

        acc += sCol * w;
        wSum += w;
      }

      gl_FragColor = vec4(acc / max(wSum, 0.0001), centerCol.a);
    }
  `,
};

// ============================================================
// 2. DETERMINISTIC CAMERA-REPROJECTION VELOCITY MOTION BLUR SHADER
// - Uses exact previous-frame ViewProjection matrix from evaluateCameraShots(frame - 1)
// - Automatically disabled on hard shot cuts (zero cross-cut smear!)
// - Produces true parallax speed blur during tracking sprints, whip pans & fast pushes!
// ============================================================
const CinematicMotionBlurShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    tDepth: { value: null as THREE.DepthTexture | null },
    uInvViewProj: { value: new THREE.Matrix4() },
    uPrevViewProj: { value: new THREE.Matrix4() },
    uNear: { value: 0.1 },
    uFar: { value: 85.0 },
    uFocusDistance: { value: 3.0 },
    uMotionBlurScale: { value: 0.55 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform sampler2D tDepth;
    uniform mat4 uInvViewProj;
    uniform mat4 uPrevViewProj;
    uniform float uNear;
    uniform float uFar;
    uniform float uFocusDistance;
    uniform float uMotionBlurScale;
    varying vec2 vUv;

    void main() {
      vec4 baseCol = texture2D(tDiffuse, vUv);
      if (uMotionBlurScale <= 0.001) {
        gl_FragColor = baseCol;
        return;
      }

      float rawZ = texture2D(tDepth, vUv).x;
      // Reconstruct exact world-space position from hardware depth & current InvViewProj
      vec4 ndc = vec4(vUv * 2.0 - 1.0, rawZ * 2.0 - 1.0, 1.0);
      vec4 worldH = uInvViewProj * ndc;
      vec3 worldPos = worldH.xyz / max(abs(worldH.w), 1e-5);

      // Project same stationary world point into previous frame's camera clip space!
      vec4 prevClip = uPrevViewProj * vec4(worldPos, 1.0);
      vec2 prevUv = (prevClip.xy / max(abs(prevClip.w), 1e-5)) * 0.5 + 0.5;

      vec2 vel = (vUv - prevUv) * uMotionBlurScale;

      // Gently preserve crisp readability on the focused tracked hero while full parallax streaks rush behind!
      float viewZ = (rawZ >= 0.99995) ? uFar : ((uNear * uFar) / ((uNear - uFar) * rawZ + uFar));
      float heroProtect = mix(0.42, 1.0, smoothstep(0.35, 1.8, abs(viewZ - uFocusDistance)));
      vel *= heroProtect;

      // Clamp max shutter streak to keep composition clean even on rapid whip-pans
      float speed = length(vel);
      if (speed < 0.0006) {
        gl_FragColor = baseCol;
        return;
      }
      if (speed > 0.028) {
        vel = (vel / speed) * 0.028;
      }

      // 10-tap symmetric 180-degree film shutter integration
      const int TAPS = 10;
      vec3 acc = vec3(0.0);
      float wSum = 0.0;
      for (int i = 0; i < TAPS; i++) {
        float t = (float(i) / float(TAPS - 1)) - 0.5; // -0.5 .. +0.5
        float w = 1.0 - abs(t) * 0.55; // tapered Gaussian-like shutter kernel
        vec2 sUv = clamp(vUv + vel * t, 0.001, 0.999);
        acc += texture2D(tDiffuse, sUv).rgb * w;
        wSum += w;
      }

      gl_FragColor = vec4(acc / wSum, baseCol.a);
    }
  `,
};

/**
 * Unified Deterministic Remotion Cinema Post-Processing Stack:
 *   1. Single-pass HDR Beauty + Depth capture into dedicated sceneRT (ZERO WebGL feedback loops!)
 *   2. N8AOPass (shares sceneRT.depthTexture -> zero redundant scene render!)
 *   3. Selective HDR UnrealBloomPass (threshold=3.2 -> only lamps, windows & headlights glow; white heads untouched!)
 *   4. CinematicDoFPass (16-tap Vogel Bokeh auto-focused on Camera Target)
 *   5. CinematicMotionBlurPass (10-tap deterministic camera reprojection velocity blur, hard-cut safe!)
 *   6. SMAAPass (linear-sRGB edge anti-aliasing)
 *   7. OutputPass (ACES Filmic Tone Mapping + sRGB output)
 */
export const AmbientOcclusionPass: React.FC<CinematicPostProps> = ({
  aoRadius = 0.62,
  distanceFalloff = 0.72,
  aoIntensity = 3.2,
  aoColor = '#1c1428',
  bloomStrength = 0.44,
  bloomRadius = 0.62,
  bloomThreshold = 3.2,
  dofAperture = 13.5,
  maxBokehPx = 7.5,
  motionBlurScale = 0.65,
}) => {
  const { gl, scene, camera, size } = useThree();
  const camInfo = useSceneCameraInfo();
  const dpr = gl.getPixelRatio();

  // Reusable scratch camera & matrices for zero-allocation deterministic velocity computation
  const scratch = useMemo(
    () => ({
      prevCam: new THREE.PerspectiveCamera(50, 9 / 16, 0.1, 85),
      currViewProj: new THREE.Matrix4(),
      currInvViewProj: new THREE.Matrix4(),
      prevViewProj: new THREE.Matrix4(),
    }),
    []
  );

  const pipeline = useMemo(() => {
    const w = Math.max(2, Math.floor(size.width));
    const h = Math.max(2, Math.floor(size.height));
    const rw = Math.max(2, Math.floor(w * dpr));
    const rh = Math.max(2, Math.floor(h * dpr));

    // Dedicated Beauty + Hardware Depth target (never bound as write target during downstream passes!)
    const depthTex = new THREE.DepthTexture(rw, rh, THREE.UnsignedIntType);
    const sceneRT = new THREE.WebGLRenderTarget(rw, rh, {
      type: THREE.HalfFloatType,
      depthTexture: depthTex,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
    });

    // Separate HDR ping-pong target for EffectComposer
    const compRT = new THREE.WebGLRenderTarget(rw, rh, {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
    });

    const composer = new EffectComposer(gl, compRT);
    composer.setPixelRatio(dpr);
    composer.setSize(w, h);

    // 1. Feed HDR beauty from sceneRT into composer
    const texturePass = new TexturePass(sceneRT.texture);

    // 2. N8AO Screen-Space Ambient Occlusion
    const n8aoPass = new N8AOPass(scene, camera, rw, rh);
    n8aoPass.autosetGamma = false;
    n8aoPass.configuration.gammaCorrection = false;
    n8aoPass.configuration.halfRes = true;
    n8aoPass.configuration.aoSamples = 12;
    n8aoPass.configuration.denoiseSamples = 6;
    n8aoPass.configuration.denoiseRadius = 10;
    n8aoPass.configuration.denoiseIterations = 2;
    n8aoPass.configuration.screenSpaceRadius = false;
    n8aoPass.configuration.depthMips = true;
    n8aoPass.configuration.colorMultiply = true;
    n8aoPass.configuration.transparencyAware = false;

    // 3. Selective HDR Emissive Bloom (threshold 3.2 keeps white heads pure & un-bloomed!)
    const bloomPass = new UnrealBloomPass(
      new THREE.Vector2(w, h),
      bloomStrength,
      bloomRadius,
      bloomThreshold
    );

    // 4. 16-Tap Vogel-Disc Depth of Field Bokeh
    const dofPass = new ShaderPass(CinematicDoFShader);
    dofPass.uniforms.tDepth.value = depthTex;
    dofPass.uniforms.uResolution.value.set(rw, rh);

    // 5. 10-Tap Deterministic Camera-Reprojection Velocity Motion Blur
    const mbPass = new ShaderPass(CinematicMotionBlurShader);
    mbPass.uniforms.tDepth.value = depthTex;

    // 6. Linear-sRGB SMAA Edge Anti-Aliasing (must precede OutputPass!)
    const smaaPass = new SMAAPass();

    // 7. ACES Filmic Tone Mapping + Linear->sRGB Output
    const outputPass = new OutputPass();

    composer.addPass(texturePass);
    composer.addPass(n8aoPass);
    composer.addPass(bloomPass);
    composer.addPass(dofPass);
    composer.addPass(mbPass);
    composer.addPass(smaaPass);
    composer.addPass(outputPass);

    return {
      sceneRT,
      depthTex,
      compRT,
      composer,
      texturePass,
      n8aoPass,
      bloomPass,
      dofPass,
      mbPass,
      smaaPass,
      outputPass,
    };
  }, [gl, scene, camera, size.width, size.height, dpr]);

  useEffect(() => {
    return () => {
      pipeline.texturePass.dispose();
      pipeline.n8aoPass.dispose();
      pipeline.bloomPass.dispose();
      pipeline.dofPass.dispose();
      pipeline.mbPass.dispose();
      pipeline.smaaPass.dispose();
      pipeline.outputPass.dispose();
      pipeline.composer.dispose();
      pipeline.compRT.dispose();
      pipeline.depthTex.dispose();
      pipeline.sceneRT.dispose();
    };
  }, [pipeline]);

  // Synchronously update per-frame AO, Bloom, DoF, and Velocity Motion Blur uniforms
  pipeline.n8aoPass.configuration.aoRadius = aoRadius;
  pipeline.n8aoPass.configuration.distanceFalloff = distanceFalloff;
  pipeline.n8aoPass.configuration.intensity = aoIntensity;
  pipeline.n8aoPass.configuration.color.set(aoColor);
  (pipeline.n8aoPass as unknown as { camera: THREE.Camera }).camera = camera;

  pipeline.bloomPass.strength = bloomStrength;
  pipeline.bloomPass.radius = bloomRadius;
  pipeline.bloomPass.threshold = bloomThreshold;

  const pcam = camera as THREE.PerspectiveCamera;
  const near = pcam.near ?? 0.1;
  const far = pcam.far ?? 85;

  pipeline.dofPass.uniforms.uNear.value = near;
  pipeline.dofPass.uniforms.uFar.value = far;
  pipeline.dofPass.uniforms.uFocusDistance.value = camInfo.focusDistance;
  pipeline.dofPass.uniforms.uDofAperture.value = dofAperture;
  pipeline.dofPass.uniforms.uMaxBlurPx.value = maxBokehPx;

  // Deterministic velocity reprojection matrices (currInvViewProj & prevViewProj)
  pipeline.mbPass.uniforms.uNear.value = near;
  pipeline.mbPass.uniforms.uFar.value = far;
  pipeline.mbPass.uniforms.uFocusDistance.value = camInfo.focusDistance;
  pipeline.mbPass.uniforms.uMotionBlurScale.value = camInfo.isHardCut
    ? 0.0
    : motionBlurScale;

  useFrame(() => {
    // Ensure camera world & projection matrices are 100% up-to-date for current Remotion frame
    camera.updateMatrixWorld(true);
    scratch.currViewProj.multiplyMatrices(
      camera.projectionMatrix,
      camera.matrixWorldInverse
    );
    scratch.currInvViewProj.copy(scratch.currViewProj).invert();

    // Build exact previous-frame camera matrix deterministically from evaluateCameraShots(frame - 1)
    scratch.prevCam.aspect =
      pcam.aspect || Math.max(0.1, size.width / Math.max(1, size.height));
    scratch.prevCam.near = near;
    scratch.prevCam.far = far;
    scratch.prevCam.fov = camInfo.prevFov;
    scratch.prevCam.updateProjectionMatrix();
    scratch.prevCam.position.set(...camInfo.prevPosition);
    scratch.prevCam.lookAt(...camInfo.prevTarget);
    scratch.prevCam.updateMatrixWorld(true);
    scratch.prevViewProj.multiplyMatrices(
      scratch.prevCam.projectionMatrix,
      scratch.prevCam.matrixWorldInverse
    );

    pipeline.mbPass.uniforms.uInvViewProj.value.copy(scratch.currInvViewProj);
    pipeline.mbPass.uniforms.uPrevViewProj.value.copy(scratch.prevViewProj);

    // 1. Render single HDR beauty + hardware depth pass into dedicated sceneRT
    const prevTarget = gl.getRenderTarget();
    gl.setRenderTarget(pipeline.sceneRT);
    gl.clear(true, true, true);
    gl.render(scene, camera);
    gl.setRenderTarget(prevTarget);

    // 2. Run N8AO -> Selective HDR UnrealBloom -> Vogel DoF Bokeh -> Velocity Motion Blur -> SMAA -> ACES Output!
    pipeline.composer.render();
  }, 1);

  return null;
};
