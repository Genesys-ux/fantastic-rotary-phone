import path from 'path';
import fs from 'fs';
import { execSync } from 'child_process';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const { selectComposition, renderStill, renderFrames, openBrowser } = require('@remotion/renderer');

const ARTIFACT_DIR =
  'C:/Users/lutfi/.gemini/antigravity/brain/490a26d7-cfca-4045-8ae8-7dfc0f5fd8eb';
const OUT_DIR = path.join(ARTIFACT_DIR, 'qa_closeups');
const BUNDLE_DIR = path.join(ARTIFACT_DIR, 'scratch', 'remotion_bundle');
fs.mkdirSync(OUT_DIR, { recursive: true });

// Compile episodeInteractions to compute exact live object centers for every macro close-up camera!
execSync(
  `node -e "require('esbuild').buildSync({entryPoints:['src/episodes/episodeInteractions.ts'], bundle:true, platform:'node', outfile:'${ARTIFACT_DIR}/scratch/ep_inter.cjs'});"`,
  { cwd: 'c:/Users/lutfi/Downloads/try', stdio: 'inherit' }
);
const { evaluateEpisode1Frame, evaluateEpisode2Frame } = require(
  path.join(ARTIFACT_DIR, 'scratch', 'ep_inter.cjs')
);

// Helper: aim macro close-up camera right at object grip zone with crisp clearance!
function makeShot(episode, id, label, phaseKey, phaseLabel, targetFrame, influence, offset, fov = 38) {
  let objPos = [0, 0.8, 0];
  if (episode === 1) {
    const s = evaluateEpisode1Frame(targetFrame);
    if (id === 'ep1_piring') objPos = s.plate.transform.position;
    else if (id === 'ep1_tudung_nek' || id === 'ep1_tudung_dimas') {
      const p = s.tudung.transform.position;
      objPos = [p[0], p[1] + 0.16, p[2]];
    } else if (id === 'ep1_paha_ayam') objPos = s.chicken.transform.position;
    else if (id === 'ep1_krayon') objPos = s.crayon.transform.position;
    else if (id === 'ep1_kertas_gambar') {
      const p = s.drawingPaper.transform.position;
      objPos = [p[0] - 0.08, p[1] + 0.015, p[2] + 0.10];
    } else if (id === 'ep1_kertas_catatan') {
      const p = s.tremblingNote.transform.position;
      objPos = [p[0] + 0.07, p[1] + 0.01, p[2] - 0.02];
    }
  } else {
    const s = evaluateEpisode2Frame(targetFrame);
    if (id === 'ep2_payung') {
      const p = s.umbrella.transform.position;
      objPos = [p[0], p[1] + 0.12, p[2]];
    } else if (id === 'ep2_kertas_catatan') {
      const p = s.tremblingNote.transform.position;
      objPos = [p[0] + 0.08, p[1] + 0.01, p[2] + 0.02];
    } else if (id === 'ep2_bungkusan_daun') {
      const p = s.bananaParcel.transform.position;
      objPos = [p[0], p[1] + 0.04, p[2]];
    } else if (id === 'ep2_kotak_kado_nek' || id === 'ep2_kotak_kado_dimas') {
      const p = s.brownBox.transform.position;
      objPos = [p[0], p[1] + 0.055, p[2]];
    } else if (id === 'ep2_gelas_ratih') {
      const p = s.drinkingGlass.transform.position;
      objPos = [p[0], p[1] + 0.06, p[2]];
    }
  }
  return {
    filename: `${id}_${phaseKey}.png`,
    episode,
    targetFrame,
    camPos: [objPos[0] + offset[0], objPos[1] + offset[1], objPos[2] + offset[2]],
    camTarget: objPos,
    fov,
    label,
    phaseLabel,
    influence,
  };
}

// 4 close-ups per interacted object: Sebelum Pegang, Saat Pegang, Tengah Gerakan, Setelah Dilepas!
const SHOTS = [
  // 1. Ep 1 — Piring (Nek Sumi)
  makeShot(1, 'ep1_piring', 'Ep1 Piring', '1_pre', 'Sebelum Pegang', 4, 0, [0.16, 0.28, 0.44], 40),
  makeShot(1, 'ep1_piring', 'Ep1 Piring', '2_grab', 'Saat Pegang', 10, 1, [0.16, 0.26, 0.42], 38),
  makeShot(1, 'ep1_piring', 'Ep1 Piring', '3_mid', 'Tengah Gerakan', 20, 1, [0.18, 0.24, 0.44], 38),
  makeShot(1, 'ep1_piring', 'Ep1 Piring', '4_post', 'Setelah Dilepas', 34, 0, [0.18, 0.24, 0.44], 40),

  // 2. Ep 1 — Paha Ayam (Dimas) — clear unobstructed front-side macro views!
  makeShot(1, 'ep1_paha_ayam', 'Ep1 Paha Ayam', '1_pre', 'Sebelum Pegang', 460, 0, [-0.26, 0.22, 0.34], 38),
  makeShot(1, 'ep1_paha_ayam', 'Ep1 Paha Ayam', '2_grab', 'Saat Pegang', 468, 1, [-0.18, 0.26, 0.34], 36),
  makeShot(1, 'ep1_paha_ayam', 'Ep1 Paha Ayam', '3_mid', 'Tengah Gerakan', 488, 1, [0.36, 0.06, 0.16], 38),
  makeShot(1, 'ep1_paha_ayam', 'Ep1 Paha Ayam', '4_post', 'Setelah Dilepas', 518, 0, [0.22, 0.22, 0.38], 38),

  // 3. Ep 1 — Krayon Merah (Dimas) — glare-free high-left angle!
  makeShot(1, 'ep1_krayon', 'Ep1 Krayon', '1_pre', 'Sebelum Pegang', 608, 0, [-0.20, 0.28, 0.34], 38),
  makeShot(1, 'ep1_krayon', 'Ep1 Krayon', '2_grab', 'Saat Pegang', 614, 1, [-0.18, 0.24, 0.30], 34),
  makeShot(1, 'ep1_krayon', 'Ep1 Krayon', '3_mid', 'Tengah Gerakan', 720, 1, [0.26, 0.24, 0.24], 34),
  makeShot(1, 'ep1_krayon', 'Ep1 Krayon', '4_post', 'Setelah Dilepas', 872, 0, [0.22, 0.24, -0.22], 36),

  // 4. Ep 1 — Kertas Gambar (Dimas Left Hand) — unobstructed top-back-left desk angle (never inside Dimas's head!)
  makeShot(1, 'ep1_kertas_gambar', 'Ep1 Kertas Gambar', '1_pre', 'Sebelum Pegang', 612, 0, [-0.22, 0.34, -0.26], 38),
  makeShot(1, 'ep1_kertas_gambar', 'Ep1 Kertas Gambar', '2_grab', 'Saat Pegang', 620, 1, [-0.20, 0.30, -0.24], 36),
  makeShot(1, 'ep1_kertas_gambar', 'Ep1 Kertas Gambar', '3_mid', 'Tengah Gerakan', 638, 1, [-0.20, 0.30, -0.24], 36),
  makeShot(1, 'ep1_kertas_gambar', 'Ep1 Kertas Gambar', '4_post', 'Setelah Dilepas', 870, 0, [-0.22, 0.32, -0.26], 38),

  // 5. Ep 1 — Kertas Catatan "Ibu jemput Bagas." (Dimas Left Hand)
  makeShot(1, 'ep1_kertas_catatan', 'Ep1 Kertas Catatan', '1_pre', 'Sebelum Pegang', 1648, 0, [0.22, 0.28, 0.36], 38),
  makeShot(1, 'ep1_kertas_catatan', 'Ep1 Kertas Catatan', '2_grab', 'Saat Pegang', 1658, 1, [0.20, 0.26, 0.34], 36),
  makeShot(1, 'ep1_kertas_catatan', 'Ep1 Kertas Catatan', '3_mid', 'Tengah Gerakan', 1705, 1, [0.20, 0.26, 0.36], 36),
  makeShot(1, 'ep1_kertas_catatan', 'Ep1 Kertas Catatan', '4_post', 'Setelah Dilepas', 1754, 0, [0.22, 0.28, 0.36], 38),

  // 6. Ep 1 — Tudung Saji (Nek Sumi & Dimas)
  makeShot(1, 'ep1_tudung_nek', 'Ep1 Tudung (Nek)', '1_pre', 'Sebelum Pegang', 40, 0, [0.28, 0.24, 0.44], 42),
  makeShot(1, 'ep1_tudung_nek', 'Ep1 Tudung (Nek)', '2_grab', 'Saat Pegang', 42, 1, [0.26, 0.22, 0.42], 40),
  makeShot(1, 'ep1_tudung_nek', 'Ep1 Tudung (Nek)', '3_mid', 'Tengah Gerakan', 51, 1, [0.28, 0.22, 0.44], 42),
  makeShot(1, 'ep1_tudung_nek', 'Ep1 Tudung (Nek)', '4_post', 'Setelah Dilepas', 64, 0, [0.28, 0.22, 0.44], 42),

  // 7. Ep 2 — Payung Hijau Pudar (Nek Sumi)
  makeShot(2, 'ep2_payung', 'Ep2 Payung', '1_pre', 'Sebelum Pegang', 16, 0, [-0.34, 0.22, 0.50], 42),
  makeShot(2, 'ep2_payung', 'Ep2 Payung', '2_grab', 'Saat Pegang', 22, 1, [-0.26, 0.16, 0.40], 38),
  makeShot(2, 'ep2_payung', 'Ep2 Payung', '3_mid', 'Tengah Gerakan', 145, 1, [-0.34, 0.16, 0.48], 42),
  makeShot(2, 'ep2_payung', 'Ep2 Payung', '4_post', 'Setelah Dilepas', 882, 0, [-0.32, 0.22, 0.48], 42),

  // 8. Ep 2 — Kertas Catatan Flashback (Dimas)
  makeShot(2, 'ep2_kertas_catatan', 'Ep2 Kertas Catatan', '1_pre', 'Sebelum Pegang', 214, 0, [0.24, 0.26, 0.34], 38),
  makeShot(2, 'ep2_kertas_catatan', 'Ep2 Kertas Catatan', '2_grab', 'Saat Pegang', 220, 1, [0.22, 0.24, 0.32], 36),
  makeShot(2, 'ep2_kertas_catatan', 'Ep2 Kertas Catatan', '3_mid', 'Tengah Gerakan', 230, 1, [0.22, 0.24, 0.34], 36),
  makeShot(2, 'ep2_kertas_catatan', 'Ep2 Kertas Catatan', '4_post', 'Setelah Dilepas', 244, 0, [0.24, 0.26, 0.34], 38),

  // 9. Ep 2 — Bungkusan Daun Pisang (Nek Sumi)
  makeShot(2, 'ep2_bungkusan_daun', 'Ep2 Bungkusan Daun', '1_pre', 'Sebelum Pegang', 1254, 0, [0.34, 0.28, 0.46], 42),
  makeShot(2, 'ep2_bungkusan_daun', 'Ep2 Bungkusan Daun', '2_grab', 'Saat Pegang', 1260, 1, [0.28, 0.22, 0.40], 38),
  makeShot(2, 'ep2_bungkusan_daun', 'Ep2 Bungkusan Daun', '3_mid', 'Tengah Gerakan', 1295, 1, [0.32, 0.18, 0.44], 40),
  makeShot(2, 'ep2_bungkusan_daun', 'Ep2 Bungkusan Daun', '4_post', 'Setelah Dilepas', 1076, 0, [0.32, 0.26, 0.46], 42),

  // 10. Ep 2 — Kotak Kado "Untuk Dimas" (Nek Sumi Handover + Dimas Receive — unobstructed angles!)
  makeShot(2, 'ep2_kotak_kado_nek', 'Ep2 Kotak Kado (Nek)', '1_pre', 'Sebelum Pegang', 1400, 0, [0.28, 0.28, 0.44], 40),
  makeShot(2, 'ep2_kotak_kado_nek', 'Ep2 Kotak Kado (Nek)', '2_grab', 'Saat Pegang', 1412, 1, [0.28, 0.26, 0.42], 38),
  makeShot(2, 'ep2_kotak_kado_nek', 'Ep2 Kotak Kado (Nek)', '3_mid', 'Tengah Gerakan', 1435, 1, [0.30, 0.26, 0.42], 38),
  makeShot(2, 'ep2_kotak_kado_nek', 'Ep2 Kotak Kado (Nek)', '4_post', 'Setelah Dilepas', 1466, 0, [0.30, 0.26, 0.42], 40),

  makeShot(2, 'ep2_kotak_kado_dimas', 'Ep2 Kotak Kado (Dimas)', '1_pre', 'Sebelum Pegang', 1482, 0, [0.36, 0.30, 0.30], 40),
  makeShot(2, 'ep2_kotak_kado_dimas', 'Ep2 Kotak Kado (Dimas)', '2_grab', 'Saat Pegang', 1492, 1, [0.34, 0.28, 0.28], 38),
  makeShot(2, 'ep2_kotak_kado_dimas', 'Ep2 Kotak Kado (Dimas)', '3_mid', 'Tengah Gerakan', 1512, 1, [0.36, 0.30, 0.28], 38),
  makeShot(2, 'ep2_kotak_kado_dimas', 'Ep2 Kotak Kado (Dimas)', '4_post', 'Setelah Dilepas', 1548, 0, [0.36, 0.30, 0.30], 40),
];

// Also spot-check 2 full episode camera frames!
const FULL_CHECKS = [
  { compId: 'Episode1-AyamnyaNantiDingin', frame: 18, out: 'full_ep1_f18.png' },
  { compId: 'Episode1-AyamnyaNantiDingin', frame: 488, out: 'full_ep1_f488.png' },
  { compId: 'Episode2-Jemputan', frame: 60, out: 'full_ep2_f60.png' },
  { compId: 'Episode2-Jemputan', frame: 1435, out: 'full_ep2_f1435.png' },
];

// Filter via CLI arg if passed (e.g., node render_closeup_qa.mjs ep1_piring ep1_paha_ayam full_ep1_f18)
const filterIds = process.argv.slice(2);
const activeShots =
  filterIds.length > 0
    ? SHOTS.filter((s) => filterIds.some((f) => s.filename.startsWith(f)))
    : SHOTS;
const activeFullChecks =
  filterIds.length > 0
    ? FULL_CHECKS.filter((fc) => filterIds.some((f) => fc.out.startsWith(f)))
    : FULL_CHECKS;

async function main() {
  console.log(`Bundling Remotion project once -> ${BUNDLE_DIR}`);
  execSync(`npx.cmd remotion bundle src/index.ts --out-dir="${BUNDLE_DIR}"`, {
    cwd: 'c:/Users/lutfi/Downloads/try',
    stdio: 'inherit',
  });

  const browser = await openBrowser('chrome', {
    chromiumOptions: { gl: 'angle' },
  });

  try {
    if (activeShots.length > 0) {
      console.log(`Batch-rendering ${activeShots.length} macro close-up frames in single WebGL session...`);
      const tmpFramesDir = path.join(ARTIFACT_DIR, 'scratch', 'qa_frames_tmp');
      fs.rmSync(tmpFramesDir, { recursive: true, force: true });
      fs.mkdirSync(tmpFramesDir, { recursive: true });

      const qaComp = await selectComposition({
        serveUrl: BUNDLE_DIR,
        id: 'GripCloseupQA',
        inputProps: { shots: activeShots },
        puppeteerInstance: browser,
        chromiumOptions: { gl: 'angle' },
      });

      await renderFrames({
        composition: { ...qaComp, durationInFrames: activeShots.length },
        serveUrl: BUNDLE_DIR,
        outputDir: tmpFramesDir,
        imageFormat: 'png',
        inputProps: { shots: activeShots },
        puppeteerInstance: browser,
        chromiumOptions: { gl: 'angle' },
        concurrency: 2,
        onFrameUpdate: (rendered) => {
          if (rendered % 8 === 0 || rendered === activeShots.length) {
            console.log(`  Rendered ${rendered}/${activeShots.length} close-ups...`);
          }
        },
        onStart: () => {},
      });

      // Rename element-0.png .. element-N.png -> semantic filenames in OUT_DIR!
      const renderedFiles = fs
        .readdirSync(tmpFramesDir)
        .filter((f) => f.endsWith('.png'))
        .sort((a, b) => {
          const na = parseInt(a.replace(/\D+/g, ''), 10);
          const nb = parseInt(b.replace(/\D+/g, ''), 10);
          return na - nb;
        });
      for (let i = 0; i < activeShots.length; i++) {
        const src = path.join(tmpFramesDir, renderedFiles[i]);
        const dst = path.join(OUT_DIR, activeShots[i].filename);
        fs.copyFileSync(src, dst);
      }
      console.log(`Copied all ${activeShots.length} labeled close-ups -> ${OUT_DIR}`);
    }

    for (const fc of activeFullChecks) {
      const comp = await selectComposition({
        serveUrl: BUNDLE_DIR,
        id: fc.compId,
        puppeteerInstance: browser,
        chromiumOptions: { gl: 'angle' },
      });
      await renderStill({
        composition: comp,
        serveUrl: BUNDLE_DIR,
        output: path.join(OUT_DIR, fc.out),
        frame: fc.frame,
        scale: 0.5,
        puppeteerInstance: browser,
        chromiumOptions: { gl: 'angle' },
      });
      console.log(`  [FULL] Rendered ${fc.out}`);
    }
  } finally {
    await browser.close({ silent: true });
  }
  console.log('ALL CLOSE-UP QA RENDERS COMPLETE!');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
