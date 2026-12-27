import React, { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import type { TransformTRS } from '../characters/handRigIK';
import { useGLBModel, usePBRMaps } from './assets';
import { RainParticles3D } from './IndonesianHomeSet';
import { VolumetricCone } from './VolumetricCone';

// Audited Blueprint-Compliant Indonesian Motorbike (Motor Bebek / Ojek)
// Directly matching three-inspector motorcycle Reference Blueprint (spoked wheels, brake discs,
// cooling-fin cylinder, curved exhaust, telescopic forks, mirrors, bright headlight cone!)
export const PassingMotorbike3D: React.FC<{
  frame: number;
  position: [number, number, number];
  rotationY?: number;
  headlightIntensity?: number;
  wheelSpinSpeed?: number;
}> = ({
  frame,
  position,
  rotationY = 0,
  headlightIntensity = 8.0,
  wheelSpinSpeed = 0.65,
}) => {
  const bikeGLB = useGLBModel('motorbike.glb');
  const wheelAngle = frame * wheelSpinSpeed;

  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      {/* Blender realistic-poly motorbike model */}
      {bikeGLB && <primitive object={bikeGLB} />}

      {/* Dark raincoat rider silhouette seated dynamically on motorbike */}
      <group position={[-0.12, 0.92, 0]}>
        {/* Leaning dark poncho body */}
        <mesh position={[0.04, 0.28, 0]} rotation={[0, 0, -0.26]} castShadow>
          <cylinderGeometry args={[0.14, 0.24, 0.56, 12]} />
          <meshStandardMaterial color="#1d2838" roughness={0.42} />
        </mesh>
        {/* Helmeted head */}
        <mesh position={[0.14, 0.66, 0]} castShadow>
          <sphereGeometry args={[0.16, 16, 14]} />
          <meshStandardMaterial color="#1a1d24" roughness={0.28} metalness={0.2} />
        </mesh>
        {/* Helmet visor */}
        <mesh position={[0.25, 0.66, 0]}>
          <boxGeometry args={[0.09, 0.08, 0.22]} />
          <meshStandardMaterial color="#10141c" roughness={0.1} metalness={0.7} />
        </mesh>
      </group>

      {/* Blinding HDR Headlight Core (triggers dramatic UnrealBloom!), Volumetric Beam & Glowing Ruby Tail-light! */}
      <group position={[0.62, 0.99, 0]}>
        <mesh>
          <sphereGeometry args={[0.11, 16, 12]} />
          <meshBasicMaterial color={new THREE.Color(11.0, 10.2, 8.0)} toneMapped={false} />
        </mesh>
        <pointLight
          color="#fff4cc"
          intensity={headlightIntensity}
          distance={18}
          decay={1.4}
        />
        {/* Silky Fresnel-feathered volumetric headlight beam slicing through rain! */}
        <VolumetricCone
          radius={1.85}
          height={6.8}
          color="#fff6d6"
          opacity={0.42}
          position={[3.3, -0.22, 0]}
          rotation={[0, 0, Math.PI / 2 - 0.07]}
        />
      </group>
      {/* Glowing HDR ruby tail-light on rear fender (-X) */}
      <mesh position={[-0.74, 0.84, 0]}>
        <boxGeometry args={[0.05, 0.07, 0.14]} />
        <meshBasicMaterial color={new THREE.Color(6.8, 0.65, 0.35)} toneMapped={false} />
      </mesh>

      {/* Wheel spray wake splashing from wet road */}
      <mesh position={[-0.65, 0.16 + Math.sin(wheelAngle) * 0.03, 0]}>
        <sphereGeometry args={[0.14, 10, 8]} />
        <meshBasicMaterial color="#9eb2c7" transparent opacity={0.28} depthWrite={false} />
      </mesh>
    </group>
  );
};

export interface RainyStreetSetProps {
  frame: number;
  rainIntensity?: number;
  showMotorbike?: boolean;
  motorbikePos?: [number, number, number];
  motorbikeRotY?: number;
  motorbikeBeamIntensity?: number;
  posRondaWarmth?: number; // 1.0 = normal warm bulb, 1.8 = tender embrace glow
  /** World-space Child Of driven open umbrella (never disappears when set down!) */
  umbrellaTransform?: TransformTRS;
  /** World-space Child Of driven banana leaf food parcel (never disappears when set down!) */
  bananaParcelTransform?: TransformTRS;
}

export const RainyStreetSet: React.FC<RainyStreetSetProps> = ({
  frame,
  rainIntensity = 1.0,
  showMotorbike = false,
  motorbikePos = [-8, 0, 2.4],
  motorbikeRotY = 0,
  motorbikeBeamIntensity = 10,
  posRondaWarmth = 1.0,
  umbrellaTransform,
  bananaParcelTransform,
}) => {
  // CC0 PBR wet high-density asphalt & weathered concrete sidewalk textures (Diffuse + Normal + Roughness!)
  const asphaltPBR = usePBRMaps('asphalt_02', 16, 4);
  const concretePBR = usePBRMaps('concrete_floor_worn_001', 14, 2);

  // Blender 4.2 Geometry Nodes Procedural Pos Ronda, Kampung House Variants, Utility Poles, Foliage & Street Clutter!
  const posRonda = useGLBModel('pos_ronda.glb');
  const houseA = useGLBModel('kampung_house_a.glb');
  const houseB = useGLBModel('kampung_house_b.glb');
  const houseC = useGLBModel('kampung_house_c.glb');
  const houseD = useGLBModel('kampung_house_b.glb');
  const poleLeft = useGLBModel('utility_pole.glb');
  const poleRight = useGLBModel('utility_pole.glb');
  const bananaLeft = useGLBModel('banana_tree.glb');
  const bananaRight = useGLBModel('banana_tree.glb');
  const tree1 = useGLBModel('tropical_tree_a.glb');
  const tree2 = useGLBModel('tropical_tree_b.glb');
  const tree3 = useGLBModel('tropical_tree_a.glb');
  const tree4 = useGLBModel('tropical_tree_b.glb');
  const clutterLeft = useGLBModel('street_clutter.glb');
  const clutterRight = useGLBModel('street_clutter.glb');
  const umbrellaOpen = useGLBModel('umbrella_open.glb');
  const bananaParcel = useGLBModel('banana_parcel.glb');

  // Boost HDR Emissive sources (> UnrealBloom threshold 3.2) for cinematic night-rain glowing bulbs & windows!
  useEffect(() => {
    if (!posRonda) return;
    posRonda.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mat = (obj as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
        if (mat && mat.name.includes('RondaBulb')) {
          mat.emissive.set('#ffd27d');
          mat.emissiveIntensity = 7.4 * posRondaWarmth;
          mat.toneMapped = false;
          mat.needsUpdate = true;
        }
      }
    });
  }, [posRonda, posRondaWarmth]);

  useEffect(() => {
    for (const h of [houseA, houseB, houseC, houseD]) {
      if (!h) continue;
      h.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const mat = (obj as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
          if (mat && mat.name.includes('KH_Glow')) {
            mat.emissive.set('#ffbd66');
            mat.emissiveIntensity = 4.9;
            mat.toneMapped = false;
            mat.needsUpdate = true;
          }
        }
      });
    }
  }, [houseA, houseB, houseC, houseD]);

  useEffect(() => {
    for (const p of [poleLeft, poleRight]) {
      if (!p) continue;
      p.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const mat = (obj as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
          if (mat && mat.name.includes('StreetBulbEmit')) {
            mat.emissive.set('#ffd080');
            mat.emissiveIntensity = 7.2;
            mat.toneMapped = false;
            mat.needsUpdate = true;
          }
        }
      });
    }
  }, [poleLeft, poleRight]);

  // Animated rain puddle ripple rings on wet asphalt
  const ripples = useMemo(() => {
    const arr: Array<{ x: number; z: number; ph: number; speed: number }> = [];
    for (let i = 0; i < 22; i++) {
      const f = (n: number) => {
        const s = Math.sin(n) * 43758.5453;
        return s - Math.floor(s);
      };
      arr.push({
        x: (f(i * 23.1) - 0.5) * 10,
        z: 1.5 + f(i * 57.7) * 3.8,
        ph: f(i * 89.3),
        speed: 0.045 + f(i * 17.3) * 0.025,
      });
    }
    return arr;
  }, []);

  // Gentle wind sway on hanging cables & trees
  const windSway = Math.sin((frame / 30) * 2.8) * 0.05;
  const forceMatUpdate = (m: { needsUpdate: boolean }) => {
    m.needsUpdate = true;
  };

  return (
    <group name="RainyKampungStreetAndPosRonda">
      {/* ======================================================== */}
      {/* WET ASPHALT ROAD, WEATHERED CONCRETE SIDEWALK & INDONESIAN KANSTIN KERBSTONES! */}
      {/* ======================================================== */}
      <mesh position={[0, 0, 3.2]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[36, 7.2]} />
        <meshStandardMaterial
          {...asphaltPBR}
          onUpdate={forceMatUpdate}
          color="#464d57"
          roughness={0.24}
          metalness={0.14}
        />
      </mesh>
      {/* Faded weathered dashed street center lines */}
      {[-12, -8, -4, 0, 4, 8, 12].map((lx) => (
        <mesh key={lx} position={[lx, 0.004, 3.15]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[1.65, 0.11]} />
          <meshStandardMaterial color="#8f949a" roughness={0.45} transparent opacity={0.42} />
        </mesh>
      ))}
      {/* Weathered PBR concrete sidewalk strip under Pos Ronda & houses */}
      <mesh position={[0, 0.05, -0.95]} receiveShadow>
        <boxGeometry args={[36, 0.10, 2.8]} />
        <meshStandardMaterial {...concretePBR} onUpdate={forceMatUpdate} color="#7a7f86" roughness={0.52} />
      </mesh>
      {/* Authentic Indonesian alternating black-and-white painted concrete kerbstones (Kanstin Kampung, clear of Pos Ronda step!) */}
      {Array.from({ length: 30 }).map((_, ki) => {
        const kx = -14.5 + ki * 1.0;
        if (Math.abs(kx) < 1.1) return null;
        const isWhite = ki % 2 === 0;
        return (
          <mesh key={ki} position={[kx, 0.068, 0.45]} castShadow receiveShadow>
            <boxGeometry args={[0.96, 0.135, 0.16]} />
            <meshStandardMaterial
              {...concretePBR}
              onUpdate={forceMatUpdate}
              color={isWhite ? '#adb2b8' : '#292e36'}
              roughness={0.42}
            />
          </mesh>
        );
      })}
      {/* Opposite side concrete kerb & wet grass verge */}
      <mesh position={[0, 0.04, 7.8]} receiveShadow>
        <boxGeometry args={[36, 0.08, 3.2]} />
        <meshStandardMaterial {...concretePBR} onUpdate={forceMatUpdate} color="#3c4640" roughness={0.78} />
      </mesh>

      {/* Reflective rain puddle sheets & expanding raindrop ripple rings */}
      {[-2.4, 0.4, 3.1].map((px, i) => (
        <mesh key={i} position={[px, 0.006, 2.5 + (i % 2) * 0.8]} rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[1.15 + i * 0.25, 24]} />
          <meshStandardMaterial color="#596b82" roughness={0.04} metalness={0.65} transparent opacity={0.55} />
        </mesh>
      ))}
      {ripples.map((rp, i) => {
        const p = (frame * rp.speed + rp.ph) % 1;
        const rad = 0.03 + p * 0.22;
        return (
          <mesh key={i} position={[rp.x, 0.01, rp.z]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[rad, rad + 0.012, 16]} />
            <meshBasicMaterial color="#b4cce0" transparent opacity={(1 - p) * 0.35 * rainIntensity} />
          </mesh>
        );
      })}

      {/* ======================================================== */}
      {/* HERO SET: POS RONDA (Blender 4.2 GLB with Clay Genteng Roof, HDR Bulb Glow & Halo Cone!) */}
      {/* ======================================================== */}
      <group position={[0, 0.10, -0.55]}>
        {posRonda && <primitive object={posRonda} />}
        {/* Warm hanging Pos Ronda bulb glow (key sanctuary pool in the rain!) */}
        <pointLight
          position={[0, 1.92, 0.12]}
          color="#ffbe68"
          intensity={3.8 * posRondaWarmth}
          distance={7.5}
          decay={1.5}
        />
        {/* Silky Fresnel-faded golden lantern cone pooling down from Pos Ronda enamel dome! */}
        <VolumetricCone
          radius={1.35}
          height={1.75}
          color="#ffcf82"
          opacity={0.22 * posRondaWarmth}
          position={[0, 1.08, 0.14]}
        />
      </group>

      {/* ======================================================== */}
      {/* SET EXTENSION: PROCEDURAL UTILITY POLES, STREETLAMPS, CABLES & KAMPUNG HOUSES */}
      {/* ======================================================== */}
      {[
        { px: -4.2, model: poleLeft, rotY: 0.0 },
        { px: 4.4, model: poleRight, rotY: 0.0 },
      ].map(({ px, model, rotY }, idx) => (
        <group key={idx} position={[px, 0, 0.48]} rotation={[0, rotY, 0]}>
          {model && <primitive object={model} />}
          {/* Silky Fresnel volumetric warm streetlight cone in rain */}
          <VolumetricCone
            radius={2.45}
            height={4.8}
            color="#ffd699"
            opacity={0.20}
            position={[0, 2.65, 1.36]}
          />
          <pointLight position={[0, 4.72, 1.36]} color="#ffc678" intensity={3.2} distance={10} decay={1.6} />
        </group>
      ))}

      {/* Overhead sagging power cables connecting utility pole porcelain cross-arms (y=5.55) */}
      {[5.46, 5.64].map((cy, idx) => (
        <mesh key={idx} position={[0.1, cy - 0.14 + windSway * 0.4, 0.48]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.012, 0.012, 8.8, 6]} />
          <meshBasicMaterial color="#1a1f28" />
        </mesh>
      ))}

      {/* Procedural Street Curb Micro-Clutter (Drainage Grate, Wooden Crate, Concrete Planter + GN Shrubs) */}
      {clutterLeft && (
        <primitive object={clutterLeft} position={[-2.95, 0.01, 0.62]} rotation={[0, 0.03, 0]} />
      )}
      {clutterRight && (
        <primitive object={clutterRight} position={[2.95, 0.01, 0.62]} rotation={[0, -0.04, 0]} />
      )}

      {/* 3 Parametric Procedural Kampung House Variants (Geometry Nodes 3D Genteng Roofs, Roster Blocks & Gates!) */}
      {houseA && <primitive object={houseA} position={[-6.4, 0, -5.6]} rotation={[0, 0.04, 0]} />}
      {houseB && <primitive object={houseB} position={[6.4, 0, -5.4]} rotation={[0, -0.05, 0]} />}
      {houseC && <primitive object={houseC} position={[-13.4, 0, -5.8]} rotation={[0, 0.06, 0]} />}
      {houseD && <primitive object={houseD} position={[13.4, 0, -5.7]} rotation={[0, -0.04, 0]} />}

      {/* Authentic Indonesian Banana Trees flanking Pos Ronda (gently swaying in heavy rain!) */}
      {bananaLeft && (
        <primitive
          object={bananaLeft}
          position={[-2.65, 0.08, -1.65]}
          rotation={[0, 0.7, windSway * 0.55]}
          scale={0.96}
        />
      )}
      {bananaRight && (
        <primitive
          object={bananaRight}
          position={[2.45, 0.08, -1.45]}
          rotation={[0, -1.1, -windSway * 0.55]}
          scale={1.05}
        />
      )}

      {/* Distant Vista: Procedural Geometry Nodes Tropical Shade Trees (Vertical Horizon Breakers!) */}
      {tree1 && (
        <primitive object={tree1} position={[-9.8, 0, -9.2]} rotation={[0, 0.4, windSway * 0.35]} scale={1.08} />
      )}
      {tree2 && (
        <primitive object={tree2} position={[-2.3, 0, -6.8]} rotation={[0, -0.9, -windSway * 0.35]} scale={1.02} />
      )}
      {tree3 && (
        <primitive object={tree3} position={[2.6, 0, -7.2]} rotation={[0, 1.3, windSway * 0.35]} scale={1.05} />
      )}
      {tree4 && (
        <primitive object={tree4} position={[9.8, 0, -8.8]} rotation={[0, -1.6, -windSway * 0.35]} scale={1.0} />
      )}

      {/* Foreground Framing Layer (dark silhouetted rain-wet fence post / banana leaves near lens) */}
      <mesh position={[-3.3, 0.85, 5.8]} rotation={[0, 0, windSway * 1.4]}>
        <boxGeometry args={[0.18, 2.2, 0.18]} />
        <meshStandardMaterial color="#192028" roughness={0.85} />
      </mesh>

      {/* World-space Child Of driven Hero Props: Faded Green Umbrella & Banana Leaf Food Parcel! */}
      {umbrellaTransform && umbrellaOpen && (
        <group
          name="PayungHijauPudar"
          position={umbrellaTransform.position}
          quaternion={umbrellaTransform.quaternion}
        >
          <primitive object={umbrellaOpen} scale={0.95} />
        </group>
      )}
      {bananaParcelTransform && bananaParcel && (
        <group
          name="BungkusanDaunPisang"
          position={bananaParcelTransform.position}
          quaternion={bananaParcelTransform.quaternion}
        >
          <primitive object={bananaParcel} />
        </group>
      )}

      {/* Passing Motorbike with Blinding Headlight Cone */}
      {showMotorbike && (
        <PassingMotorbike3D
          frame={frame}
          position={motorbikePos}
          rotationY={motorbikeRotY}
          headlightIntensity={motorbikeBeamIntensity}
        />
      )}

      {/* Dense 3D Slanted Rain Storm */}
      <RainParticles3D
        frame={frame}
        intensity={rainIntensity}
        center={[0, 0, 1.5]}
        spreadX={12}
        spreadZ={9}
        height={6.5}
        count={220}
      />
    </group>
  );
};
