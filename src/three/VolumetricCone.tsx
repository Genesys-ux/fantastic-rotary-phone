import React, { useMemo } from 'react';
import * as THREE from 'three';

/**
 * Cinema-grade Volumetric Light Cone using a custom GLSL Fresnel-edge + vertical-falloff ShaderMaterial!
 * - Eliminates ALL hard triangular side edges and sharp bottom circular cuts of raw coneGeometry.
 * - Softly fades along silhouette grazing angles AND smoothly tapers to zero opacity at the bottom rim.
 */
export const VolumetricCone: React.FC<{
  radius: number;
  height: number;
  color: string;
  opacity?: number;
  position?: [number, number, number];
  rotation?: [number, number, number];
}> = ({
  radius,
  height,
  color,
  opacity = 0.22,
  position = [0, 0, 0],
  rotation = [0, 0, 0],
}) => {
  const material = useMemo(() => {
    return new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(color) },
        uOpacity: { value: opacity },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vNormalView;
        varying vec3 vViewPos;
        void main() {
          vUv = uv;
          vNormalView = normalize(normalMatrix * normal);
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          vViewPos = -mvPos.xyz;
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        uniform float uOpacity;
        varying vec2 vUv;
        varying vec3 vNormalView;
        varying vec3 vViewPos;
        void main() {
          // vUv.y = 1.0 at cone apex (lamp bulb), 0.0 at bottom open rim!
          float topFade = smoothstep(1.0, 0.86, vUv.y);
          float bottomFade = pow(clamp(vUv.y, 0.0, 1.0), 1.9);
          // Smooth grazing-angle Fresnel edge falloff -> ZERO hard straight cone silhouette lines!
          vec3 n = normalize(vNormalView);
          vec3 v = normalize(vViewPos);
          float edgeSoft = pow(abs(dot(n, v)), 1.75);
          float alpha = uOpacity * topFade * bottomFade * edgeSoft;
          gl_FragColor = vec4(uColor, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
  }, []);

  material.uniforms.uColor.value.set(color);
  material.uniforms.uOpacity.value = opacity;

  return (
    <mesh position={position} rotation={rotation} material={material}>
      <coneGeometry args={[radius, height, 28, 1, true]} />
    </mesh>
  );
};
