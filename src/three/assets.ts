import { useEffect, useMemo, useState } from 'react';
import { continueRender, delayRender, staticFile } from 'remotion';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const glbCache = new Map<string, THREE.Group>();
const glbPromises = new Map<string, Promise<THREE.Group>>();
const texCache = new Map<string, THREE.Texture>();
const texPromises = new Map<string, Promise<THREE.Texture>>();

const gltfLoader = new GLTFLoader();
const textureLoader = new THREE.TextureLoader();

function loadGLBCached(filename: string): Promise<THREE.Group> {
  if (glbCache.has(filename)) {
    return Promise.resolve(glbCache.get(filename)!);
  }
  if (glbPromises.has(filename)) {
    return glbPromises.get(filename)!;
  }
  const url = staticFile(`models/${filename}`);
  const p = new Promise<THREE.Group>((resolve, reject) => {
    gltfLoader.load(
      url,
      (gltf) => {
        const root = gltf.scene;
        root.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            const m = obj as THREE.Mesh;
            m.castShadow = true;
            m.receiveShadow = true;
          }
        });
        glbCache.set(filename, root);
        resolve(root);
      },
      undefined,
      (err) => reject(err)
    );
  });
  glbPromises.set(filename, p);
  return p;
}

function loadTexCached(
  filename: string,
  isColor: boolean,
  repX = 1,
  repY = 1
): Promise<THREE.Texture> {
  const key = `${filename}_${isColor}_${repX}_${repY}`;
  if (texCache.has(key)) {
    return Promise.resolve(texCache.get(key)!);
  }
  if (texPromises.has(key)) {
    return texPromises.get(key)!;
  }
  const url = staticFile(`textures/${filename}`);
  const p = new Promise<THREE.Texture>((resolve, reject) => {
    textureLoader.load(
      url,
      (tex) => {
        tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(repX, repY);
        tex.needsUpdate = true;
        texCache.set(key, tex);
        resolve(tex);
      },
      undefined,
      (err) => reject(err)
    );
  });
  texPromises.set(key, p);
  return p;
}

let cachedContactShadowTex: THREE.CanvasTexture | null = null;

/**
 * Shared Gaussian-feathered radial contact shadow texture for seamless soft ground AO beneath feet & paws!
 */
export function useSoftContactShadowTexture(): THREE.CanvasTexture {
  return useMemo(() => {
    if (cachedContactShadowTex) return cachedContactShadowTex;
    const size = 128;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d')!;
    const cx = size / 2;
    const grad = ctx.createRadialGradient(cx, cx, 0, cx, cx, cx);
    grad.addColorStop(0.0, 'rgba(20, 13, 30, 0.58)');
    grad.addColorStop(0.32, 'rgba(20, 13, 30, 0.38)');
    grad.addColorStop(0.65, 'rgba(20, 13, 30, 0.14)');
    grad.addColorStop(1.0, 'rgba(20, 13, 30, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    cachedContactShadowTex = tex;
    return tex;
  }, []);
}

export function useGLBModel(filename: string): THREE.Group | null {
  const [model, setModel] = useState<THREE.Group | null>(() => {
    const cached = glbCache.get(filename);
    return cached ? cached.clone(true) : null;
  });

  useEffect(() => {
    const cached = glbCache.get(filename);
    if (cached) {
      setModel(cached.clone(true));
      return;
    }
    const handle = delayRender(`Loading GLB ${filename}`);
    let alive = true;
    let settled = false;
    const done = () => {
      if (!settled) {
        settled = true;
        continueRender(handle);
      }
    };
    loadGLBCached(filename)
      .then((scene) => {
        if (alive) setModel(scene.clone(true));
        done();
      })
      .catch((err) => {
        console.error(`Failed loading GLB ${filename}:`, err);
        done();
      });
    return () => {
      alive = false;
      done();
    };
  }, [filename]);

  return model;
}

export interface PBRMaps {
  map?: THREE.Texture;
  normalMap?: THREE.Texture;
  roughnessMap?: THREE.Texture;
}

export function usePBRMaps(prefix: string, repX = 2, repY = 2): PBRMaps {
  const diffKey = `${prefix}_diff_1k.jpg_true_${repX}_${repY}`;
  const norKey = `${prefix}_nor_gl_1k.jpg_false_${repX}_${repY}`;
  const roughKey = `${prefix}_rough_1k.jpg_false_${repX}_${repY}`;

  const [maps, setMaps] = useState<PBRMaps>(() => {
    const m = texCache.get(diffKey);
    const n = texCache.get(norKey);
    const r = texCache.get(roughKey);
    return m || n || r ? { map: m, normalMap: n, roughnessMap: r } : {};
  });

  useEffect(() => {
    const m0 = texCache.get(diffKey);
    const n0 = texCache.get(norKey);
    const r0 = texCache.get(roughKey);
    if (m0 && n0 && r0) {
      setMaps({ map: m0, normalMap: n0, roughnessMap: r0 });
      return;
    }
    const handle = delayRender(`Loading PBR ${prefix}`);
    let alive = true;
    let settled = false;
    const done = () => {
      if (!settled) {
        settled = true;
        continueRender(handle);
      }
    };
    Promise.all([
      loadTexCached(`${prefix}_diff_1k.jpg`, true, repX, repY).catch(() => undefined),
      loadTexCached(`${prefix}_nor_gl_1k.jpg`, false, repX, repY).catch(() => undefined),
      loadTexCached(`${prefix}_rough_1k.jpg`, false, repX, repY).catch(() => undefined),
    ]).then(([map, normalMap, roughnessMap]) => {
      if (alive) setMaps({ map, normalMap, roughnessMap });
      done();
    });
    return () => {
      alive = false;
      done();
    };
  }, [prefix, repX, repY, diffKey, norKey, roughKey]);

  return maps;
}

// ============================================================
// STORYTELLING PROCEDURAL TEXTURES (Buku Yasin, Drawing, Notes, Box Label, Family Photo)
// ============================================================

export function useBukuYasinTexture(): THREE.CanvasTexture {
  return useMemo(() => {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 680;
    const ctx = c.getContext('2d')!;
    // Rich emerald cloth background
    ctx.fillStyle = '#123e2a';
    ctx.fillRect(0, 0, 512, 680);
    // Double ornamental gold border
    ctx.strokeStyle = '#e0b857';
    ctx.lineWidth = 10;
    ctx.strokeRect(28, 28, 456, 624);
    ctx.lineWidth = 3;
    ctx.strokeRect(46, 46, 420, 588);
    // Subtle corner diamonds
    ctx.fillStyle = '#e0b857';
    for (const [cx, cy] of [[46, 46], [466, 46], [46, 634], [466, 634]]) {
      ctx.beginPath();
      ctx.arc(cx, cy, 10, 0, Math.PI * 2);
      ctx.fill();
    }
    // Ornate header arch
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ebd07e';
    ctx.font = 'bold 34px Georgia, serif';
    ctx.fillText('SURAT YASIN', 256, 148);
    ctx.font = '24px Georgia, serif';
    ctx.fillStyle = '#d2b262';
    ctx.fillText('& TAHLIL', 256, 186);

    // Ornamental divider
    ctx.fillRect(126, 224, 260, 3);

    // Central memorial dedication ("Mengenang Bagas")
    ctx.fillStyle = '#f5e1a4';
    ctx.font = 'italic 30px Georgia, serif';
    ctx.fillText('Mengenang', 256, 330);
    ctx.font = 'bold 64px Georgia, serif';
    ctx.fillStyle = '#ffdf85';
    ctx.fillText('BAGAS', 256, 412);
    ctx.font = '24px Georgia, serif';
    ctx.fillStyle = '#d4bd82';
    ctx.fillText('Bin Suryo', 256, 462);
    ctx.fillText('1987 – 2023', 256, 512);

    ctx.fillRect(156, 554, 200, 2);
    ctx.font = 'italic 20px Georgia, serif';
    ctx.fillText('Semoga husnul khatimah', 256, 594);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }, []);
}

// Dimas's child wax-crayon drawing: A tall man in an ojek jacket WITH A BLANK FACE (laki-laki tanpa wajah!)
export function useFacelessDrawingTexture(): THREE.CanvasTexture {
  return useMemo(() => {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 384;
    const ctx = c.getContext('2d')!;
    // Cream sketchbook paper
    ctx.fillStyle = '#f6f0e1';
    ctx.fillRect(0, 0, 512, 384);
    // Faint notebook margin
    ctx.strokeStyle = '#e5dcc8';
    ctx.lineWidth = 2;
    ctx.strokeRect(14, 14, 484, 356);

    // Childlike green grass scribble at bottom
    ctx.strokeStyle = '#4e8a42';
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(40, 330);
    for (let x = 40; x <= 470; x += 22) {
      ctx.lineTo(x + 11, 322 + (x % 3) * 4);
      ctx.lineTo(x + 22, 334);
    }
    ctx.stroke();

    // TALL MAN (Bagas) in dark green ojek jacket — BLANK WHITE HEAD (NO EYES, NO MOUTH!)
    ctx.fillStyle = '#255c42';
    ctx.strokeStyle = '#1b3d2d';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.roundRect(195, 160, 86, 105, 18);
    ctx.fill();
    ctx.stroke();
    // Jacket lime stripe
    ctx.strokeStyle = '#9dd468';
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(202, 195);
    ctx.lineTo(274, 195);
    ctx.stroke();
    // Legs
    ctx.strokeStyle = '#2c2f44';
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(222, 265);
    ctx.lineTo(216, 326);
    ctx.moveTo(256, 265);
    ctx.lineTo(264, 326);
    ctx.stroke();
    // Arms (one reaching down toward little Dimas)
    ctx.strokeStyle = '#255c42';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(198, 182);
    ctx.lineTo(158, 224);
    ctx.moveTo(278, 182);
    ctx.lineTo(318, 232);
    ctx.stroke();
    // COMPLETELY BLANK FACELESS HEAD (haunting emotional detail from script!)
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#2a2220';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(238, 114, 42, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Hair scribble on top ONLY — zero face features!
    ctx.strokeStyle = '#241e1c';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(238, 108, 42, Math.PI * 1.15, Math.PI * 1.88);
    ctx.stroke();

    // Small boy (Dimas) on right holding hand
    ctx.fillStyle = '#c4523b';
    ctx.beginPath();
    ctx.roundRect(326, 234, 42, 54, 10);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#2a2220';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(347, 206, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Little Dimas has two tiny eyes looking up at his faceless dad
    ctx.fillStyle = '#1b1818';
    ctx.beginPath();
    ctx.arc(338, 202, 3.2, 0, Math.PI * 2);
    ctx.arc(351, 202, 3.2, 0, Math.PI * 2);
    ctx.fill();

    // Child's red crayon label "AYAH" with scratched hesitation
    ctx.fillStyle = '#a8382c';
    ctx.font = 'bold 28px "Comic Sans MS", cursive';
    ctx.fillText('AYAH ?', 72, 92);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }, []);
}

// Trembling handwritten note under Tudung Saji: "Ibu jemput Bagas."
export function useTremblingNoteTexture(): THREE.CanvasTexture {
  return useMemo(() => {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 340;
    const ctx = c.getContext('2d')!;
    // Torn lined school notebook paper
    ctx.fillStyle = '#f3ebd8';
    ctx.fillRect(0, 0, 512, 340);
    ctx.strokeStyle = '#c5d2dd';
    ctx.lineWidth = 2;
    for (let y = 52; y < 320; y += 36) {
      ctx.beginPath();
      ctx.moveTo(20, y);
      ctx.lineTo(492, y);
      ctx.stroke();
    }
    // Slight raindrop/tear smudge
    const g = ctx.createRadialGradient(380, 230, 8, 380, 230, 55);
    g.addColorStop(0, 'rgba(130,150,175,0.22)');
    g.addColorStop(1, 'rgba(130,150,175,0)');
    ctx.fillStyle = g;
    ctx.fillRect(310, 165, 140, 140);

    // Shaky elderly blue-ink handwriting
    ctx.fillStyle = '#22304a';
    ctx.font = 'italic 52px Georgia, serif';
    ctx.save();
    ctx.translate(64, 150);
    ctx.rotate(-0.035);
    ctx.fillText('Ibu jemput', 0, 0);
    ctx.translate(48, 72);
    ctx.rotate(0.05);
    ctx.fillText('Bagas.', 0, 0);
    ctx.restore();

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }, []);
}

// Bagas's distinct neat handwriting on the brown gift box: "Untuk Dimas"
export function useBoxLabelTexture(): THREE.CanvasTexture {
  return useMemo(() => {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 240;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#f4ecd8';
    ctx.fillRect(0, 0, 512, 240);
    ctx.strokeStyle = '#b49e7a';
    ctx.lineWidth = 5;
    ctx.strokeRect(14, 14, 484, 212);

    ctx.fillStyle = '#1c1e26';
    ctx.textAlign = 'center';
    ctx.font = 'italic bold 66px Georgia, serif';
    ctx.fillText('Untuk Dimas', 256, 138);
    ctx.strokeStyle = '#1c1e26';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(116, 162);
    ctx.quadraticCurveTo(256, 174, 396, 158);
    ctx.stroke();

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }, []);
}

// Warm vintage family wall photo (Bagas smiling with young Dimas & Nek Sumi)
export function useFamilyPhotoTexture(): THREE.CanvasTexture {
  return useMemo(() => {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 320;
    const ctx = c.getContext('2d')!;
    // Warm sepia photo background
    const bg = ctx.createLinearGradient(0, 0, 0, 320);
    bg.addColorStop(0, '#c8a87e');
    bg.addColorStop(1, '#7c5d42');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 256, 320);
    // Warm silhouettes of 3 family members (Bagas tall in center in green jacket, Nek Sumi left, little Dimas right)
    const drawPerson = (x: number, y: number, s: number, bodyCol: string) => {
      ctx.fillStyle = bodyCol;
      ctx.beginPath();
      ctx.ellipse(x, y + 65 * s, 32 * s, 52 * s, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f8f3ea';
      ctx.strokeStyle = '#2a1612';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(x, y, 24 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#2a1612';
      ctx.beginPath();
      ctx.arc(x - 6 * s, y - 3 * s, 2.5 * s, 0, Math.PI * 2);
      ctx.arc(x + 6 * s, y - 3 * s, 2.5 * s, 0, Math.PI * 2);
      ctx.fill();
    };
    drawPerson(134, 128, 1.15, '#2b4f3d'); // Bagas
    drawPerson(66, 160, 0.96, '#6f7e6c'); // Nek Sumi
    drawPerson(192, 198, 0.72, '#a64d3b'); // Little Dimas
    // Photo mat border
    ctx.strokeStyle = '#efe5d2';
    ctx.lineWidth = 16;
    ctx.strokeRect(8, 8, 240, 304);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }, []);
}
