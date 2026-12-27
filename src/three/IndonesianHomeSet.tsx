import React, { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import type { TransformTRS } from '../characters/handRigIK';
import {
  useBoxLabelTexture,
  useBukuYasinTexture,
  useFacelessDrawingTexture,
  useFamilyPhotoTexture,
  useGLBModel,
  usePBRMaps,
  useTremblingNoteTexture,
} from './assets';
import { VolumetricCone } from './VolumetricCone';

const IDENTITY_QUAT: [number, number, number, number] = [0, 0, 0, 1];

export interface HomeSetProps {
  frame: number;
  // Animated door & practical props
  doorOpenAngle?: number; // radians: 0 closed .. 1.35 wide open
  showUmbrellaByDoor?: boolean;
  showOjekJacketOnHook?: boolean;
  // Dining table props (exact Child Of world TRS overrides!)
  platePos?: [number, number, number];
  plateTransform?: TransformTRS;
  chickenPos?: [number, number, number];
  chickenTransform?: TransformTRS;
  chickenVisible?: boolean;
  tudungPos?: [number, number, number];
  tudungRot?: [number, number, number];
  tudungTransform?: TransformTRS;
  showBukuYasin?: boolean;
  showTremblingNote?: boolean;
  tremblingNoteTransform?: TransformTRS;
  // Night study desk props (Ep 1 Scene 3 & 4)
  showStudyDeskHighlight?: boolean;
  drawingPaperTransform?: TransformTRS;
  rollingCrayonPos?: [number, number, number];
  rollingCrayonRot?: [number, number, number];
  crayonTransform?: TransformTRS;
  // Ep 2 Finale props (Brown box "Untuk Dimas" + held/shattering glass!)
  showBrownBox?: boolean;
  brownBoxPos?: [number, number, number];
  brownBoxRot?: [number, number, number];
  brownBoxTransform?: TransformTRS;
  showHeldGlass?: boolean;
  drinkingGlassTransform?: TransformTRS;
  glassShatterProgress?: number; // 0 = intact/none, >0 = falling & shattering shards on floor!
  glassDropOrigin?: [number, number, number];
  // Outdoor rain & sky state visible through open door/window
  rainIntensity?: number; // 0..1
  isGoldenHour?: boolean;
  isNight?: boolean;
}

// Reusable 3D Animated Rain Streaks (deterministic by frame)
export const RainParticles3D: React.FC<{
  frame: number;
  intensity: number;
  center?: [number, number, number];
  spreadX?: number;
  spreadZ?: number;
  height?: number;
  count?: number;
}> = ({
  frame,
  intensity,
  center = [0, 0, 4.5],
  spreadX = 6,
  spreadZ = 5,
  height = 5.5,
  count = 140,
}) => {
  const drops = useMemo(() => {
    const arr: Array<{ x: number; z: number; phase: number; speed: number; len: number }> = [];
    for (let i = 0; i < count; i++) {
      const h1 = Math.sin(i * 127.1 + 31.7) * 43758.5453;
      const h2 = Math.sin(i * 269.5 + 18.3) * 43758.5453;
      const h3 = Math.sin(i * 419.2 + 71.1) * 43758.5453;
      const f = (v: number) => v - Math.floor(v);
      arr.push({
        x: (f(h1) - 0.5) * spreadX,
        z: (f(h2) - 0.5) * spreadZ,
        phase: f(h3),
        speed: 0.22 + f(h1 + h2) * 0.14,
        len: 0.26 + f(h2 + h3) * 0.20,
      });
    }
    return arr;
  }, [count, spreadX, spreadZ]);

  if (intensity <= 0.02) return null;

  return (
    <group position={center}>
      {drops.map((d, i) => {
        const y = height - (((frame * d.speed + d.phase * height) % height));
        const windDrift = (height - y) * 0.08;
        return (
          <mesh
            key={i}
            position={[d.x + windDrift, y, d.z]}
            rotation={[0, 0, 0.11]}
          >
            <cylinderGeometry args={[0.0068, 0.0045, d.len * 1.25, 4]} />
            <meshBasicMaterial
              color="#d8e9fa"
              transparent
              opacity={0.56 * intensity}
              depthWrite={false}
            />
          </mesh>
        );
      })}
    </group>
  );
};

// Warm floating golden afternoon dust motes (adds life in Ep 1 golden hour!)
const DustMotes: React.FC<{ frame: number; active: boolean }> = ({ frame, active }) => {
  const motes = useMemo(() => {
    const arr: Array<{ x: number; y: number; z: number; sp: number; ph: number }> = [];
    for (let i = 0; i < 36; i++) {
      const f = (n: number) => {
        const s = Math.sin(n) * 43758.5453;
        return s - Math.floor(s);
      };
      arr.push({
        x: (f(i * 19.3) - 0.5) * 3.8,
        y: 0.6 + f(i * 41.7) * 2.1,
        z: (f(i * 73.1) - 0.5) * 3.4,
        sp: 0.015 + f(i * 11.9) * 0.02,
        ph: f(i * 91.1) * Math.PI * 2,
      });
    }
    return arr;
  }, []);

  if (!active) return null;
  return (
    <group>
      {motes.map((m, i) => (
        <mesh
          key={i}
          position={[
            m.x + Math.sin(frame * m.sp + m.ph) * 0.14,
            m.y + Math.cos(frame * m.sp * 0.8 + m.ph) * 0.10,
            m.z,
          ]}
        >
          <sphereGeometry args={[0.008, 6, 6]} />
          <meshBasicMaterial color="#ffe4b5" transparent opacity={0.48} />
        </mesh>
      ))}
    </group>
  );
};

export const IndonesianHomeSet: React.FC<HomeSetProps> = ({
  frame,
  doorOpenAngle = 0,
  showUmbrellaByDoor = true,
  showOjekJacketOnHook = true,
  platePos = [0.10, 0.756, 0.06],
  plateTransform,
  chickenPos = [0.10, 0.764, 0.06],
  chickenTransform,
  chickenVisible = true,
  tudungPos = [-0.28, 0.756, -0.10],
  tudungRot = [0, 0, 0],
  tudungTransform,
  showBukuYasin = true,
  showTremblingNote = false,
  tremblingNoteTransform,
  drawingPaperTransform,
  rollingCrayonPos = [-1.62, 0.6685, -0.78],
  rollingCrayonRot = [0, 0.4, Math.PI / 2],
  crayonTransform,
  showBrownBox = false,
  brownBoxPos = [0.06, 0.756, 0.08],
  brownBoxRot = [0, 0.2, 0],
  brownBoxTransform,
  showHeldGlass = false,
  drinkingGlassTransform,
  glassShatterProgress = 0,
  glassDropOrigin = [-0.82, 0.95, 0.35],
  rainIntensity = 0,
  isGoldenHour = true,
  isNight = false,
}) => {
  // CC0 PBR textures from 3d-assets MCP (Diffuse + Normal + Roughness!)
  const floorPBR = usePBRMaps('terracotta_floor_tiles', 4, 4);
  const wallPBR = usePBRMaps('painted_plaster_wall', 3, 2);
  const woodPBR = usePBRMaps('oak_wood_planks', 2, 2);
  const concretePBR = usePBRMaps('concrete_floor_worn_001', 4, 2);
  const wickerPBR = usePBRMaps('wicker', 4, 3);

  // Blender 4.2 exported realistic-poly PBR GLB assets!
  const diningTable = useGLBModel('dining_table.glb');
  const chair1 = useGLBModel('dining_chair.glb');
  const chair2 = useGLBModel('dining_chair.glb');
  const chair3 = useGLBModel('dining_chair.glb');
  const plate = useGLBModel('plate_ceramic.glb');
  const chicken = useGLBModel('fried_chicken.glb');
  const tudung = useGLBModel('tudung_saji.glb');
  const bukuYasin = useGLBModel('buku_yasin.glb');
  const tableware = useGLBModel('enamel_tableware.glb');
  const umbrellaClosed = useGLBModel('umbrella_closed.glb');
  const studyDesk = useGLBModel('study_desk.glb');
  const pottedPlant = useGLBModel('potted_plant.glb');
  const brownBox = useGLBModel('brown_box.glb');
  const drinkingGlass = useGLBModel('drinking_glass.glb');
  const woodenBuffet = useGLBModel('wooden_buffet.glb');
  const homeDoorLeaf = useGLBModel('home_door_leaf.glb');
  const homeWindow = useGLBModel('home_window_krepyak.glb');
  const vintageClock = useGLBModel('vintage_wall_clock.glb');
  const vintageLamp = useGLBModel('vintage_enamel_lamp.glb');
  const ojekJacketHanging = useGLBModel('ojek_jacket_hanging.glb');
  const neighborHouse1 = useGLBModel('kampung_house_a.glb');
  const neighborHouse2 = useGLBModel('kampung_house_b.glb');
  const treeA = useGLBModel('tropical_tree_a.glb');
  const treeB = useGLBModel('tropical_tree_b.glb');
  const treeC = useGLBModel('tropical_tree_a.glb');
  const bananaTree = useGLBModel('banana_tree.glb');

  // Storytelling high-res CanvasTextures
  const yasinTex = useBukuYasinTexture();
  const drawingTex = useFacelessDrawingTexture();
  const noteTex = useTremblingNoteTexture();
  const boxLabelTex = useBoxLabelTexture();
  const photoTex = useFamilyPhotoTexture();

  // Boost HDR Emissive materials (> UnrealBloom threshold 3.2) so hanging lamp & neighbor house windows glow selectively!
  useEffect(() => {
    if (!vintageLamp) return;
    vintageLamp.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mat = (obj as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
        if (mat && mat.name.includes('WarmFilamentBulb')) {
          mat.emissive.set(isNight ? '#ffcb72' : '#ffe3a8');
          mat.emissiveIntensity = isNight ? 7.0 : 5.6;
          mat.toneMapped = false;
          mat.needsUpdate = true;
        }
      }
    });
  }, [vintageLamp, isNight]);

  useEffect(() => {
    const houses = [neighborHouse1, neighborHouse2];
    for (const h of houses) {
      if (!h) continue;
      h.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const mat = (obj as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
          if (mat && mat.name.includes('KH_Glow')) {
            mat.emissive.set('#ffbe6b');
            mat.emissiveIntensity = isNight || rainIntensity > 0.2 ? 5.2 : 3.6;
            mat.toneMapped = false;
            mat.needsUpdate = true;
          }
        }
      });
    }
  }, [neighborHouse1, neighborHouse2, isNight, rainIntensity]);

  const deskBulbHDR = useMemo(
    () => new THREE.Color(isNight ? 7.2 : 4.2, isNight ? 5.6 : 3.4, isNight ? 3.0 : 2.1),
    [isNight]
  );

  // Animated vintage wall clock pendulum & hands
  const clockSwing = Math.sin((frame / 30) * Math.PI * 2.0) * 0.16;

  // Deterministic glass shard trajectories when Ratih drops the glass!
  const shards = useMemo(() => {
    const arr: Array<{ vx: number; vz: number; rot: number; sz: number }> = [];
    for (let i = 0; i < 16; i++) {
      const ang = (i / 16) * Math.PI * 2 + (i % 3) * 0.25;
      const spd = 0.22 + (i % 5) * 0.11;
      arr.push({
        vx: Math.cos(ang) * spd,
        vz: Math.sin(ang) * spd,
        rot: i * 1.1,
        sz: 0.018 + (i % 3) * 0.008,
      });
    }
    return arr;
  }, []);

  const forceMatUpdate = (m: { needsUpdate: boolean }) => {
    m.needsUpdate = true;
  };

  return (
    <group name="IndonesianFamilyHome">
      {/* ======================================================== */}
      {/* LAYER 1: ARCHITECTURE (Realistic PBR Floor, Walls, Trim, Door, Window) */}
      {/* ======================================================== */}
      {/* Terracotta Ceramic Tiled Floor */}
      <mesh position={[0, 0, 0.5]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[9.0, 9.0]} />
        <meshStandardMaterial
          {...floorPBR}
          onUpdate={forceMatUpdate}
          color="#d8b99e"
          roughness={0.62}
        />
      </mesh>

      {/* Ceiling & Dark Exposed Timber Rafter Beams */}
      <mesh position={[0, 3.15, 0.5]} rotation={[Math.PI / 2, 0, 0]}>
        <planeGeometry args={[9.0, 9.0]} />
        <meshStandardMaterial color="#e0d4be" roughness={0.88} />
      </mesh>
      {[-1.8, 0.0, 1.8].map((bx) => (
        <mesh key={bx} position={[bx, 3.05, 0.5]} castShadow>
          <boxGeometry args={[0.14, 0.18, 8.8]} />
          <meshStandardMaterial {...woodPBR} onUpdate={forceMatUpdate} color="#6b442a" roughness={0.65} />
        </mesh>
      ))}

      {/* Back Wall (z = -2.4) with warm plaster + wooden wainscoting */}
      <mesh position={[0, 1.6, -2.4]} receiveShadow>
        <boxGeometry args={[8.4, 3.2, 0.16]} />
        <meshStandardMaterial {...wallPBR} onUpdate={forceMatUpdate} color="#e6d6bc" roughness={0.84} />
      </mesh>
      {/* Lower beveled wooden wainscoting with vertical paneling stiles, chair rail & baseboard */}
      <mesh position={[0, 0.45, -2.31]} receiveShadow>
        <boxGeometry args={[8.3, 0.90, 0.04]} />
        <meshStandardMaterial {...woodPBR} onUpdate={forceMatUpdate} color="#7c5234" roughness={0.62} />
      </mesh>
      <mesh position={[0, 0.92, -2.285]} castShadow>
        <boxGeometry args={[8.3, 0.062, 0.07]} />
        <meshStandardMaterial {...woodPBR} onUpdate={forceMatUpdate} color="#5e3a20" roughness={0.52} />
      </mesh>
      <mesh position={[0, 0.06, -2.285]} receiveShadow>
        <boxGeometry args={[8.3, 0.12, 0.055]} />
        <meshStandardMaterial {...woodPBR} onUpdate={forceMatUpdate} color="#54331c" roughness={0.56} />
      </mesh>
      {[-2.4, -1.6, -0.8, 0.0, 0.8, 1.6, 2.4].map((wx) => (
        <mesh key={wx} position={[wx, 0.48, -2.285]}>
          <boxGeometry args={[0.055, 0.78, 0.025]} />
          <meshStandardMaterial {...woodPBR} onUpdate={forceMatUpdate} color="#694326" roughness={0.58} />
        </mesh>
      ))}
      {/* Wooden crown cornice trim along back wall ceiling */}
      <mesh position={[0, 3.08, -2.29]}>
        <boxGeometry args={[8.3, 0.09, 0.08]} />
        <meshStandardMaterial {...woodPBR} onUpdate={forceMatUpdate} color="#5c381f" roughness={0.56} />
      </mesh>

      {/* Left Wall (x = -3.0) behind Dimas's Study Desk */}
      <mesh position={[-3.0, 1.6, 0.4]} receiveShadow>
        <boxGeometry args={[0.16, 3.2, 7.6]} />
        <meshStandardMaterial {...wallPBR} onUpdate={forceMatUpdate} color="#dfd0b6" roughness={0.85} />
      </mesh>
      <mesh position={[-2.91, 0.45, 0.4]} receiveShadow>
        <boxGeometry args={[0.04, 0.90, 7.5]} />
        <meshStandardMaterial {...woodPBR} onUpdate={forceMatUpdate} color="#784f32" roughness={0.65} />
      </mesh>

      {/* Right Wall (x = 3.0) with kitchen arch / wooden buffet shelf */}
      <mesh position={[3.0, 1.6, 0.4]} receiveShadow>
        <boxGeometry args={[0.16, 3.2, 7.6]} />
        <meshStandardMaterial {...wallPBR} onUpdate={forceMatUpdate} color="#dfd0b6" roughness={0.85} />
      </mesh>

      {/* FRONT WALL (z = 2.8) WITH REAL DOORWAY OPENING (x = -0.1..1.0) & WINDOW (x = -2.1..-0.9) */}
      {/* Left front wall pillar */}
      <mesh position={[-2.55, 1.6, 2.8]} receiveShadow castShadow>
        <boxGeometry args={[0.95, 3.2, 0.18]} />
        <meshStandardMaterial {...wallPBR} onUpdate={forceMatUpdate} color="#e2d2b8" roughness={0.84} />
      </mesh>
      {/* Under & above front louvered window */}
      <mesh position={[-1.48, 0.55, 2.8]} receiveShadow>
        <boxGeometry args={[1.22, 1.1, 0.18]} />
        <meshStandardMaterial {...wallPBR} onUpdate={forceMatUpdate} color="#e2d2b8" roughness={0.84} />
      </mesh>
      <mesh position={[-1.48, 2.75, 2.8]} receiveShadow>
        <boxGeometry args={[1.22, 0.9, 0.18]} />
        <meshStandardMaterial {...wallPBR} onUpdate={forceMatUpdate} color="#e2d2b8" roughness={0.84} />
      </mesh>
      {/* Detailed Blender 4.2 Indonesian Krepyak Window + Wrought-Iron Scroll Teralis + Pleated Linen Curtains */}
      <group position={[-1.48, 1.70, 2.8]}>
        {homeWindow && <primitive object={homeWindow} />}
      </group>

      {/* Center pier between window and front door (holds Umbrella & Bagas's Ojek Jacket!) */}
      <mesh position={[-0.45, 1.6, 2.8]} receiveShadow castShadow>
        <boxGeometry args={[0.88, 3.2, 0.18]} />
        <meshStandardMaterial {...wallPBR} onUpdate={forceMatUpdate} color="#e2d2b8" roughness={0.84} />
      </mesh>
      {/* Header lintel above front door */}
      <mesh position={[0.52, 2.72, 2.8]} receiveShadow>
        <boxGeometry args={[1.08, 0.96, 0.18]} />
        <meshStandardMaterial {...wallPBR} onUpdate={forceMatUpdate} color="#e2d2b8" roughness={0.84} />
      </mesh>
      {/* Right front wall section */}
      <mesh position={[2.04, 1.6, 2.8]} receiveShadow castShadow>
        <boxGeometry args={[1.98, 3.2, 0.18]} />
        <meshStandardMaterial {...wallPBR} onUpdate={forceMatUpdate} color="#e2d2b8" roughness={0.84} />
      </mesh>

      {/* Door Wooden Jamb Frame (PBR Oak Wood) + Vintage Wall Light Switch beside doorway */}
      <mesh position={[-0.01, 1.12, 2.8]}><boxGeometry args={[0.09, 2.24, 0.23]} /><meshStandardMaterial {...woodPBR} onUpdate={forceMatUpdate} color="#54331d" roughness={0.54} /></mesh>
      <mesh position={[1.05, 1.12, 2.8]}><boxGeometry args={[0.09, 2.24, 0.23]} /><meshStandardMaterial {...woodPBR} onUpdate={forceMatUpdate} color="#54331d" roughness={0.54} /></mesh>
      <mesh position={[0.52, 2.24, 2.8]}><boxGeometry args={[1.16, 0.09, 0.23]} /><meshStandardMaterial {...woodPBR} onUpdate={forceMatUpdate} color="#54331d" roughness={0.54} /></mesh>
      <group position={[1.26, 1.22, 2.70]}>
        <mesh><boxGeometry args={[0.09, 0.12, 0.018]} /><meshStandardMaterial color="#e8e2d5" roughness={0.42} /></mesh>
        <mesh position={[0, 0, -0.012]} rotation={[0.18, 0, 0]}><boxGeometry args={[0.028, 0.044, 0.014]} /><meshStandardMaterial color="#f5f1e6" roughness={0.35} /></mesh>
      </group>

      {/* ANIMATED HINGED CARVED TEAK PANEL DOOR (Blender 4.2 PBR GLB pivoted cleanly at x = 1.01, z = 2.76!) */}
      <group position={[1.01, 0, 2.76]} rotation={[0, doorOpenAngle, 0]}>
        {homeDoorLeaf && <primitive object={homeDoorLeaf} />}
      </group>

      {/* Coat Hook Rack next to front door (Payung Hijau Pudar & Sculpted Draped Jaket Ojek Bagas!) */}
      <group position={[-0.46, 1.48, 2.68]}>
        <mesh castShadow>
          <boxGeometry args={[0.54, 0.095, 0.038]} />
          <meshStandardMaterial {...woodPBR} color="#5a361e" roughness={0.52} />
        </mesh>
        {[-0.18, 0.0, 0.18].map((hx) => (
          <mesh key={hx} position={[hx, 0, -0.032]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.011, 0.014, 0.058, 10]} />
            <meshStandardMaterial color="#cfa54b" roughness={0.24} metalness={0.86} />
          </mesh>
        ))}
        {/* Hanging Sculpted 3D Cloth Bagas's Oversized Green Ojek Jacket (removed when Dimas grabs it in Ep 2!) */}
        {showOjekJacketOnHook && ojekJacketHanging && (
          <primitive object={ojekJacketHanging} position={[-0.18, 0.0, -0.06]} />
        )}
      </group>

      {/* Nek Sumi's Faded Green Umbrella leaning by front door (MISSING in Ep 1 Cliffhanger!) */}
      {showUmbrellaByDoor && umbrellaClosed && (
        <primitive
          object={umbrellaClosed}
          position={[-0.18, 0.0, 2.52]}
          rotation={[0.16, 0.4, -0.14]}
        />
      )}

      {/* ======================================================== */}
      {/* LAYER 1 HERO PROPS (Blender 4.2 GLB Exports!) */}
      {/* ======================================================== */}
      {/* Teak Dining Table at center (0, 0, 0) */}
      {diningTable && <primitive object={diningTable} position={[0, 0, 0]} />}

      {/* 3 Slatted Teak Dining Chairs (naturally slightly angled per Rule of Clusters!) */}
      {chair1 && <primitive object={chair1} position={[-0.45, 0, -0.58]} rotation={[0, 0.14, 0]} />}
      {chair2 && <primitive object={chair2} position={[0.42, 0, -0.60]} rotation={[0, -0.18, 0]} />}
      {chair3 && <primitive object={chair3} position={[0.88, 0, 0.05]} rotation={[0, -Math.PI / 2 - 0.12, 0]} />}

      {/* Glazed Ceramic Plate (driven by Child Of matrix!) */}
      {plate && (
        <group
          position={plateTransform ? plateTransform.position : platePos}
          quaternion={plateTransform ? plateTransform.quaternion : IDENTITY_QUAT}
        >
          <primitive object={plate} />
        </group>
      )}

      {/* Crispy Fried Chicken Drumstick (Paha Ayam Goreng — driven by Child Of matrix!) */}
      {chickenVisible && chicken && (
        chickenTransform ? (
          <group position={chickenTransform.position} quaternion={chickenTransform.quaternion}>
            <primitive object={chicken} />
          </group>
        ) : (
          <primitive object={chicken} position={chickenPos} rotation={[0, 0.55, 0.08]} />
        )
      )}

      {/* Woven Bamboo Tudung Saji (driven by Child Of matrix!) */}
      {tudung && (
        tudungTransform ? (
          <group position={tudungTransform.position} quaternion={tudungTransform.quaternion}>
            <primitive object={tudung} />
          </group>
        ) : (
          <primitive object={tudung} position={tudungPos} rotation={tudungRot} />
        )
      )}

      {/* Buku Yasin: "Mengenang Bagas" with high-res gold cover decal cleanly above cartouche */}
      {showBukuYasin && bukuYasin && (
        <group position={[-0.46, 0.750, 0.20]} rotation={[0, 0.24, 0]}>
          <primitive object={bukuYasin} />
          <mesh position={[0, 0.0268, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[0.134, 0.184]} />
            <meshStandardMaterial map={yasinTex} roughness={0.48} />
          </mesh>
        </group>
      )}

      {/* Trembling Handwritten Note under Tudung Saji: "Ibu jemput Bagas." (double-sided paper sheet driven by Child Of!) */}
      {showTremblingNote && (
        <group
          position={tremblingNoteTransform ? tremblingNoteTransform.position : [-0.24, 0.7565, -0.02]}
          quaternion={tremblingNoteTransform ? tremblingNoteTransform.quaternion : undefined}
          rotation={tremblingNoteTransform ? undefined : [0, -0.10, 0]}
        >
          <mesh rotation={[-Math.PI / 2, 0, 0]} castShadow receiveShadow>
            <planeGeometry args={[0.25, 0.17]} />
            <meshStandardMaterial map={noteTex} roughness={0.78} side={THREE.DoubleSide} />
          </mesh>
        </group>
      )}

      {/* Ep 2 Finale: Brown Paper Gift Box "Untuk Dimas" (driven by Child Of matrix!) */}
      {showBrownBox && brownBox && (
        <group
          position={brownBoxTransform ? brownBoxTransform.position : brownBoxPos}
          quaternion={brownBoxTransform ? brownBoxTransform.quaternion : undefined}
          rotation={brownBoxTransform ? undefined : brownBoxRot}
        >
          <primitive object={brownBox} />
          <mesh position={[0.032, 0.104, 0.036]} rotation={[-Math.PI / 2, 0, 0.07]}>
            <planeGeometry args={[0.125, 0.060]} />
            <meshStandardMaterial map={boxLabelTex} roughness={0.68} />
          </mesh>
        </group>
      )}

      {/* Ep 2 Finale: Ratih's Held Drinking Glass (Child Of locked until release at f 1542!) */}
      {showHeldGlass && glassShatterProgress <= 0 && drinkingGlass && drinkingGlassTransform && (
        <group position={drinkingGlassTransform.position} quaternion={drinkingGlassTransform.quaternion}>
          <primitive object={drinkingGlass} scale={1.15} />
        </group>
      )}

      {/* Ep 2 Finale: Ratih's Falling / Shattering Drinking Glass (launches from exact saved matrix_world!) */}
      {glassShatterProgress > 0 && glassShatterProgress < 0.25 && drinkingGlass && (
        <primitive
          object={drinkingGlass}
          scale={1.15}
          position={[
            glassDropOrigin[0],
            Math.max(0.0, glassDropOrigin[1] - Math.pow(glassShatterProgress / 0.25, 2) * glassDropOrigin[1]),
            glassDropOrigin[2],
          ]}
          rotation={[glassShatterProgress * 6.5, 0, glassShatterProgress * 4.2]}
        />
      )}
      {glassShatterProgress >= 0.25 && (
        <group position={[glassDropOrigin[0], 0.015, glassDropOrigin[2]]}>
          {/* Spilled tea puddle */}
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.01, 0]}>
            <circleGeometry args={[0.12 + Math.min(0.28, (glassShatterProgress - 0.25) * 0.8), 20]} />
            <meshStandardMaterial color="#6e4a22" roughness={0.12} transparent opacity={0.62} />
          </mesh>
          {/* Scattering glass shards */}
          {shards.map((sh, idx) => {
            const p = Math.min(1, (glassShatterProgress - 0.25) * 2.2);
            const ease = 1 - Math.pow(1 - p, 3);
            const bounce = Math.sin(Math.min(1, p * 2.2) * Math.PI) * 0.09 * (1 - p);
            return (
              <mesh
                key={idx}
                position={[sh.vx * ease, bounce, sh.vz * ease]}
                rotation={[sh.rot + ease * 3, sh.rot, ease * 2]}
              >
                <tetrahedronGeometry args={[sh.sz, 0]} />
                <meshStandardMaterial
                  color="#d8eef5"
                  roughness={0.08}
                  metalness={0.15}
                  transparent
                  opacity={0.85}
                />
              </mesh>
            );
          })}
        </group>
      )}

      {/* ======================================================== */}
      {/* LAYER 2: STORYTELLING PROPS (Tableware, Study Desk, Wall Photo, Clock, Buffet, Plant) */}
      {/* ======================================================== */}
      {tableware && <primitive object={tableware} position={[0.56, 0.750, -0.24]} rotation={[0, -0.35, 0]} />}

      {/* Dimas's Night Study / Drawing Desk at left-back (-1.75, 0, -1.05) */}
      <group position={[-1.75, 0, -1.05]}>
        {studyDesk && <primitive object={studyDesk} scale={[0.72, 1.0, 0.85]} />}
        {/* Glowing HDR warm bulb & soft practical light cone inside Dimas's Study Desk Lamp! */}
        <group position={[0.20, 0.99, -0.06]}>
          <mesh>
            <sphereGeometry args={[0.032, 12, 10]} />
            <meshBasicMaterial color={deskBulbHDR} toneMapped={false} />
          </mesh>
          {isNight && (
            <VolumetricCone
              radius={0.34}
              height={0.48}
              color="#ffd896"
              opacity={0.28}
              position={[-0.08, -0.22, 0.08]}
              rotation={[0.25, 0, -0.35]}
            />
          )}
        </group>
        {/* Woven Indonesian pandan floor mat (Tikar Anyam PBR!) under desk */}
        <mesh position={[0.0, 0.006, 0.35]} rotation={[-Math.PI / 2, 0, 0.04]} receiveShadow>
          <planeGeometry args={[1.45, 1.15]} />
          <meshStandardMaterial {...wickerPBR} onUpdate={forceMatUpdate} color="#c29e6c" roughness={0.86} />
        </mesh>
      </group>

      {/* Child's Crayon Drawing Paper on Desk (world-space, driven by Child Of matrix!) */}
      <group
        position={drawingPaperTransform ? drawingPaperTransform.position : [-1.73, 0.6615, -0.99]}
        quaternion={drawingPaperTransform ? drawingPaperTransform.quaternion : undefined}
        rotation={drawingPaperTransform ? undefined : [0, -0.06, 0]}
      >
        <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <planeGeometry args={[0.34, 0.25]} />
          <meshStandardMaterial map={drawingTex} roughness={0.88} side={THREE.DoubleSide} />
        </mesh>
      </group>

      {/* Separate Hero Rolling Crayon (Ep 1 0:32: Krayon menggelinding jatuh — driven by Child Of matrix!) */}
      {crayonTransform ? (
        <group position={crayonTransform.position} quaternion={crayonTransform.quaternion}>
          <mesh castShadow>
            <cylinderGeometry args={[0.0085, 0.0085, 0.095, 12]} />
            <meshStandardMaterial color="#c92e28" roughness={0.55} />
          </mesh>
          {/* Tapered crayon drawing tip at local -Y end */}
          <mesh position={[0, -0.0535, 0]} rotation={[Math.PI, 0, 0]} castShadow>
            <coneGeometry args={[0.0085, 0.014, 12]} />
            <meshStandardMaterial color="#b3221d" roughness={0.52} />
          </mesh>
          {/* Paper crayon wrapper band */}
          <mesh>
            <cylinderGeometry args={[0.0088, 0.0088, 0.052, 12]} />
            <meshStandardMaterial color="#e6c69c" roughness={0.78} />
          </mesh>
        </group>
      ) : (
        <mesh position={rollingCrayonPos} rotation={rollingCrayonRot} castShadow>
          <cylinderGeometry args={[0.0085, 0.0085, 0.095, 10]} />
          <meshStandardMaterial color="#c92e28" roughness={0.55} />
        </mesh>
      )}

      {/* Framed Family Photo on Back Wall (Beveled PBR Teak Frame + Inner Gold Mat) */}
      <group position={[-0.35, 1.72, -2.30]}>
        <mesh castShadow>
          <boxGeometry args={[0.48, 0.58, 0.038]} />
          <meshStandardMaterial {...woodPBR} color="#52311b" roughness={0.48} />
        </mesh>
        <mesh position={[0, 0, 0.018]}>
          <boxGeometry args={[0.41, 0.51, 0.008]} />
          <meshStandardMaterial color="#c49d4c" roughness={0.34} metalness={0.68} />
        </mesh>
        <mesh position={[0, 0, 0.024]}>
          <planeGeometry args={[0.38, 0.48]} />
          <meshStandardMaterial map={photoTex} roughness={0.38} />
        </mesh>
      </group>

      {/* Antique Carved Javanese Pendulum Wall Clock (Blender 4.2 PBR Case + Animated Hands & Swinging Brass Pendulum!) */}
      <group position={[0.78, 1.88, -2.28]}>
        {vintageClock && <primitive object={vintageClock} />}
        {/* Animated Clock Hands over textured dial */}
        <mesh position={[0, 0.13, 0.065]} rotation={[0, 0, -0.9]}>
          <boxGeometry args={[0.011, 0.068, 0.004]} />
          <meshStandardMaterial color="#181412" roughness={0.3} metalness={0.5} />
        </mesh>
        <mesh position={[0, 0.13, 0.067]} rotation={[0, 0, 0.4 - frame * 0.002]}>
          <boxGeometry args={[0.008, 0.088, 0.004]} />
          <meshStandardMaterial color="#181412" roughness={0.3} metalness={0.5} />
        </mesh>
        {/* Animated Swinging Brass Pendulum inside open carved bay */}
        <group position={[0, -0.02, 0.026]} rotation={[0, 0, clockSwing]}>
          <mesh position={[0, -0.095, 0]}>
            <cylinderGeometry args={[0.004, 0.004, 0.19, 8]} />
            <meshStandardMaterial color="#d8ae4e" metalness={0.9} roughness={0.22} />
          </mesh>
          <mesh position={[0, -0.19, 0]}>
            <cylinderGeometry args={[0.034, 0.034, 0.014, 18]} />
            <meshStandardMaterial color="#e8c362" metalness={0.92} roughness={0.18} />
          </mesh>
        </group>
      </group>

      {/* Procedural Javanese Teak Glass Buffet Cabinet & Vintage Radio along right wall */}
      <group position={[2.58, 0, -0.65]}>
        {woodenBuffet && (
          <primitive object={woodenBuffet} rotation={[0, -Math.PI / 2, 0]} />
        )}
        {pottedPlant && (
          <primitive object={pottedPlant} position={[-0.02, 1.145, 0.48]} scale={0.72} />
        )}
      </group>

      {/* Detailed Blender 4.2 Vintage Flared Enamel Hanging Lamp + Silky Fresnel Volumetric Halo Cone */}
      <group position={[0, 2.55, 0]}>
        {vintageLamp && <primitive object={vintageLamp} />}
        <VolumetricCone
          radius={0.95}
          height={1.15}
          color={isNight ? '#ffd282' : '#ffe3ad'}
          opacity={isNight ? 0.24 : 0.14}
          position={[0, -0.56, 0]}
        />
      </group>

      {/* ======================================================== */}
      {/* LAYER 3: MICRO CLUTTER (Slippers by door, cat food bowl, baseboard details) */}
      {/* ======================================================== */}
      {/* Pair of Indonesian rubber sandals (sandal jepit) neatly by front door */}
      {[[-0.65, 2.38, 0.12], [-0.48, 2.42, -0.08]].map(([sx, sz, sr], i) => (
        <mesh key={i} position={[sx, 0.015, sz]} rotation={[0, sr, 0]} castShadow>
          <boxGeometry args={[0.095, 0.022, 0.23]} />
          <meshStandardMaterial color={i === 0 ? '#3a728c' : '#3a728c'} roughness={0.85} />
        </mesh>
      ))}
      {/* Cat ceramic dish tucked under dining table corner */}
      <mesh position={[0.68, 0.025, -0.35]} castShadow>
        <cylinderGeometry args={[0.095, 0.08, 0.045, 16]} />
        <meshStandardMaterial color="#b85a40" roughness={0.45} />
      </mesh>
      {/* Potted plant on front porch */}
      {pottedPlant && <primitive object={pottedPlant.clone(true)} position={[-1.4, 0.0, 3.35]} scale={1.15} />}

      {/* ======================================================== */}
      {/* SET EXTENSION & DISTANT VISTA OUTSIDE FRONT DOOR & WINDOW */}
      {/* ======================================================== */}
      {/* Front Porch Weathered Concrete Floor (Full CC0 Concrete PBR!) */}
      <mesh position={[0.5, -0.03, 4.4]} receiveShadow>
        <boxGeometry args={[9.5, 0.06, 3.2]} />
        <meshStandardMaterial {...concretePBR} onUpdate={forceMatUpdate} color="#968f84" roughness={0.78} />
      </mesh>
      {/* Kampung Alley & Neighboring Houses (Set Extension!) */}
      <mesh position={[0.5, -0.05, 9.5]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[28, 12]} />
        <meshStandardMaterial color="#3c4048" roughness={rainIntensity > 0 ? 0.22 : 0.85} />
      </mesh>
      {neighborHouse1 && (
        <primitive object={neighborHouse1} position={[-2.4, -0.05, 12.6]} rotation={[0, Math.PI + 0.06, 0]} />
      )}
      {neighborHouse2 && (
        <primitive object={neighborHouse2} position={[5.2, -0.05, 12.8]} rotation={[0, Math.PI - 0.08, 0]} />
      )}
      {/* Procedural Indonesian Banana Tree & Geometry Nodes Tropical Shade Trees (Distant Vista!) */}
      {bananaTree && (
        <primitive
          object={bananaTree}
          position={[-2.75, -0.04, 6.2]}
          rotation={[0, 0.4, Math.sin(frame * 0.09) * (0.015 + rainIntensity * 0.03)]}
          scale={0.95}
        />
      )}
      {treeA && (
        <primitive object={treeA} position={[-5.4, -0.05, 15.2]} rotation={[0, 0.5, 0]} scale={0.92} />
      )}
      {treeB && (
        <primitive object={treeB} position={[1.8, -0.05, 15.8]} rotation={[0, -0.7, 0]} scale={0.96} />
      )}
      {treeC && (
        <primitive object={treeC} position={[8.6, -0.05, 15.6]} rotation={[0, 1.8, 0]} scale={0.88} />
      )}

      {/* Rain outside door/window + Warm afternoon dust motes inside */}
      <RainParticles3D frame={frame} intensity={rainIntensity} center={[0.5, 0, 5.2]} spreadX={7} spreadZ={4} />
      <DustMotes frame={frame} active={isGoldenHour && rainIntensity < 0.1} />
    </group>
  );
};
