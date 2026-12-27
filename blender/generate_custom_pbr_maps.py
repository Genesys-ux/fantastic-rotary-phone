# Procedural Indonesian Hero PBR Texture Generator (Blender 4.2 + NumPy)
# Generates crisp tangent-space Normal (_nor_gl.png), Roughness (_rough.png), and Albedo (_diff.png) maps
# directly into public/textures/ for authentic Indonesian botanical, enamelware, and storytelling props!

import os
import math
import numpy as np
import bpy

TEX_DIR = r"c:\Users\lutfi\Downloads\try\public\textures"
os.makedirs(TEX_DIR, exist_ok=True)


def save_png(filename, rgba_01, is_data=False):
    """Save a (H, W, 4) float32 numpy array [0..1] as PNG via Blender's native image writer."""
    h, w, _ = rgba_01.shape
    img = bpy.data.images.new(name=filename, width=w, height=h, alpha=True, float_buffer=False)
    img.colorspace_settings.name = "Non-Color" if is_data else "sRGB"
    # Blender images are bottom-to-top; flip Y so row 0 is top of image
    flipped = np.flipud(np.clip(rgba_01, 0.0, 1.0)).astype(np.float32)
    img.pixels.foreach_set(flipped.ravel())
    out_path = os.path.join(TEX_DIR, filename)
    img.filepath_raw = out_path
    img.file_format = "PNG"
    img.save()
    bpy.data.images.remove(img)
    print(f"[PBR MAP] Saved {filename} ({w}x{h})")


def height_to_normal_gl(hmap, strength=2.2):
    """Compute OpenGL tangent-space normal map (+Y up) from a float32 heightmap [0..1]."""
    dx = (np.roll(hmap, -1, axis=1) - np.roll(hmap, 1, axis=1)) * 0.5 * strength
    dy = (np.roll(hmap, -1, axis=0) - np.roll(hmap, 1, axis=0)) * 0.5 * strength
    # Note: image row increases downward, OpenGL normal +Y points up -> ny = +dy
    nx = -dx
    ny = dy
    nz = np.ones_like(hmap)
    inv_len = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz + 1e-8)
    r = (nx * inv_len) * 0.5 + 0.5
    g = (ny * inv_len) * 0.5 + 0.5
    b = (nz * inv_len) * 0.5 + 0.5
    a = np.ones_like(hmap)
    return np.stack([r, g, b, a], axis=-1)


def value_noise(h, w, scale=16, seed=1):
    rng = np.random.default_rng(seed)
    gh, gw = max(2, h // scale), max(2, w // scale)
    grid = rng.random((gh, gw), dtype=np.float32)
    y = np.linspace(0, gh, h, endpoint=False)
    x = np.linspace(0, gw, w, endpoint=False)
    yi = np.floor(y).astype(int) % gh
    xi = np.floor(x).astype(int) % gw
    yi1 = (yi + 1) % gh
    xi1 = (xi + 1) % gw
    fy = (y - np.floor(y))[:, None]
    fx = (x - np.floor(x))[None, :]
    # Smoothstep
    sy = fy * fy * (3.0 - 2.0 * fy)
    sx = fx * fx * (3.0 - 2.0 * fx)
    v00 = grid[yi[:, None], xi[None, :]]
    v10 = grid[yi[:, None], xi1[None, :]]
    v01 = grid[yi1[:, None], xi[None, :]]
    v11 = grid[yi1[:, None], xi1[None, :]]
    return (v00 * (1 - sx) + v10 * sx) * (1 - sy) + (v01 * (1 - sx) + v11 * sx) * sy


def make_banana_leaf_pbr(size=512):
    """Authentic veined rain-wet Indonesian banana leaf PBR set (diff + nor_gl + rough)."""
    v = np.linspace(0.0, 1.0, size, dtype=np.float32)[:, None]  # along leaf width (0.5 = central midrib!)
    u = np.linspace(0.0, 1.0, size, dtype=np.float32)[None, :]  # along leaf length (0=petiole -> 1=tip)

    dist_mid = np.abs(v - 0.5) * 2.0  # 0 at center rib, 1 at outer leaf margin
    # Central raised yellow-green midrib
    midrib = np.exp(-((dist_mid / 0.055) ** 2))
    # Parallel pinnate lateral veins sweeping slightly forward toward tip!
    vein_phase = (u * 54.0 - dist_mid * 9.5) * math.pi * 2.0
    vein_fine = (u * 160.0 - dist_mid * 28.0) * math.pi * 2.0
    veins = (0.5 + 0.5 * np.sin(vein_phase)) ** 3.2 * (1.0 - midrib * 0.7)
    sub_veins = (0.5 + 0.5 * np.sin(vein_fine)) ** 2.0 * 0.25

    n_macro = value_noise(size, size, scale=48, seed=11)
    n_micro = value_noise(size, size, scale=12, seed=23)

    # Rich chlorophyll green with lighter midrib, sun-dappled variation & slightly yellowed edges
    edge_dry = np.clip((dist_mid - 0.84) / 0.16, 0.0, 1.0) ** 1.5
    r = 0.12 + 0.11 * veins + 0.24 * midrib + 0.06 * n_macro + 0.16 * edge_dry
    g = 0.34 + 0.14 * veins + 0.22 * midrib + 0.08 * n_macro - 0.04 * edge_dry
    b = 0.09 + 0.04 * veins + 0.09 * midrib + 0.03 * n_micro

    diff = np.stack([r, g, b, np.ones_like(r)], axis=-1)
    hmap = midrib * 0.65 + veins * 0.24 + sub_veins * 0.08 + n_micro * 0.06
    nor = height_to_normal_gl(hmap, strength=5.5)

    # Rain-wet sheen: glossy smooth blade (rough ~0.22-0.36), slightly rougher in vein troughs & edges
    rough_v = 0.22 + 0.16 * (1.0 - veins) + 0.12 * n_macro + 0.18 * edge_dry
    rough = np.stack([rough_v, rough_v, rough_v, np.ones_like(rough_v)], axis=-1)

    save_png("banana_leaf_diff.png", diff, is_data=False)
    save_png("banana_leaf_nor_gl.png", nor, is_data=True)
    save_png("banana_leaf_rough.png", rough, is_data=True)


def make_tropical_leaf_pbr(size=512):
    """Rich veined tropical shade-tree foliage PBR set (diff + nor_gl + rough)."""
    y = np.linspace(0.0, 1.0, size, dtype=np.float32)[:, None]
    x = np.linspace(0.0, 1.0, size, dtype=np.float32)[None, :]
    n1 = value_noise(size, size, scale=40, seed=37)
    n2 = value_noise(size, size, scale=14, seed=51)
    n3 = value_noise(size, size, scale=6, seed=73)

    # Herringbone leaf vein network
    mid = np.exp(-((np.abs(y - 0.5) / 0.04) ** 2))
    rib = (0.5 + 0.5 * np.sin((x * 24.0 - np.abs(y - 0.5) * 14.0) * math.pi * 2.0)) ** 3.0

    r = 0.11 + 0.09 * n1 + 0.07 * mid + 0.05 * rib
    g = 0.29 + 0.15 * n1 + 0.07 * n2 + 0.09 * mid + 0.06 * rib
    b = 0.10 + 0.05 * n2 + 0.04 * mid

    diff = np.stack([r, g, b, np.ones_like(r)], axis=-1)
    hmap = mid * 0.5 + rib * 0.25 + n2 * 0.15 + n3 * 0.10
    nor = height_to_normal_gl(hmap, strength=4.2)
    rough_v = 0.28 + 0.22 * n2 + 0.10 * (1.0 - rib)
    rough = np.stack([rough_v, rough_v, rough_v, np.ones_like(rough_v)], axis=-1)

    save_png("tropical_leaf_diff.png", diff, is_data=False)
    save_png("tropical_leaf_nor_gl.png", nor, is_data=True)
    save_png("tropical_leaf_rough.png", rough, is_data=True)


def make_enamel_blirik_pbr(size=512):
    """Classic Indonesian vintage speckled green-and-cream 'Cangkir Blirik' enamelware PBR!"""
    n1 = value_noise(size, size, scale=22, seed=91)
    n2 = value_noise(size, size, scale=9, seed=103)
    n3 = value_noise(size, size, scale=4, seed=117)
    # Organic swirling military-green & ivory enamel camouflage mottling
    swirl = n1 * 0.55 + n2 * 0.30 + n3 * 0.15
    mask = np.clip((swirl - 0.48) * 9.0, 0.0, 1.0)
    # Dark enamel rim strip at top (v < 0.09)
    y = np.linspace(0.0, 1.0, size, dtype=np.float32)[:, None]
    rim = (y < 0.08).astype(np.float32)

    # Green enamel base (0.14, 0.34, 0.22) mottled with vintage cream (0.86, 0.84, 0.74)
    r = (0.13 * (1 - mask) + 0.86 * mask) * (1 - rim) + 0.09 * rim
    g = (0.33 * (1 - mask) + 0.85 * mask) * (1 - rim) + 0.16 * rim
    b = (0.20 * (1 - mask) + 0.74 * mask) * (1 - rim) + 0.13 * rim

    diff = np.stack([r, g, b, np.ones_like(r)], axis=-1)
    rough_v = 0.16 + 0.09 * n3 + 0.08 * rim
    rough = np.stack([rough_v, rough_v, rough_v, np.ones_like(rough_v)], axis=-1)
    save_png("enamel_blirik_diff.png", diff, is_data=False)
    save_png("enamel_blirik_rough.png", rough, is_data=True)


def make_thermos_vintage_pbr(size=512):
    """Classic Indonesian vintage metallic red-and-cream floral striped Thermos PBR!"""
    y = np.linspace(0.0, 1.0, size, dtype=np.float32)[:, None]
    x = np.linspace(0.0, 1.0, size, dtype=np.float32)[None, :]
    n = value_noise(size, size, scale=10, seed=141)

    # Cream center decorative band with vintage floral polka accents
    band = ((y > 0.36) & (y < 0.64)).astype(np.float32)
    gold_line = (((np.abs(y - 0.36) < 0.018) | (np.abs(y - 0.64) < 0.018))).astype(np.float32)
    flower = ((np.sin(x * math.pi * 12.0) ** 2) * (np.sin((y - 0.36) / 0.28 * math.pi * 2.0) ** 2) > 0.62).astype(np.float32) * band

    r = 0.68 * (1 - band) + 0.92 * band - 0.24 * flower
    g = 0.15 * (1 - band) + 0.87 * band - 0.56 * flower
    b = 0.13 * (1 - band) + 0.74 * band - 0.44 * flower
    r = r * (1 - gold_line) + 0.86 * gold_line
    g = g * (1 - gold_line) + 0.70 * gold_line
    b = b * (1 - gold_line) + 0.32 * gold_line
    # Subtle patina
    r = np.clip(r - 0.05 * n, 0, 1)
    g = np.clip(g - 0.05 * n, 0, 1)
    b = np.clip(b - 0.04 * n, 0, 1)

    diff = np.stack([r, g, b, np.ones_like(r)], axis=-1)
    save_png("thermos_vintage_diff.png", diff, is_data=False)


def make_jadwal_ronda_pbr(size=512):
    """Authentic Pos Ronda weathered chalkboard ('JADWAL RONDA RT 04') with chalk table grid!"""
    y = np.linspace(0.0, 1.0, size, dtype=np.float32)[:, None]
    x = np.linspace(0.0, 1.0, size, dtype=np.float32)[None, :]
    dust = value_noise(size, size, scale=28, seed=211) * 0.65 + value_noise(size, size, scale=8, seed=223) * 0.35

    # Dark chalkboard green with chalk eraser smudges
    r = 0.09 + 0.10 * dust
    g = 0.17 + 0.12 * dust
    b = 0.13 + 0.10 * dust

    chalk = np.zeros((size, size), dtype=np.float32)
    # Outer chalk border
    border = ((x > 0.05) & (x < 0.95) & (y > 0.07) & (y < 0.93)) & ~(
        (x > 0.07) & (x < 0.93) & (y > 0.095) & (y < 0.905)
    )
    chalk[border] = 0.78

    # Header underline & bold title bar strokes
    chalk[(y > 0.21) & (y < 0.23) & (x > 0.07) & (x < 0.93)] = 0.82
    # Simulated chalk header letters ("JADWAL RONDA RT 04")
    for i in range(14):
        cx0 = 0.14 + i * 0.052
        if i in (6, 11):
            continue
        chalk[(x > cx0) & (x < cx0 + 0.032) & (y > 0.125) & (y < 0.185)] = 0.72 * (0.65 + 0.35 * dust[(x > cx0) & (x < cx0 + 0.032) & (y > 0.125) & (y < 0.185)])

    # 3 vertical table columns & 6 horizontal weekday rows
    for vx in (0.34, 0.64):
        chalk[(np.abs(x - vx) < 0.006) & (y > 0.22) & (y < 0.91)] = 0.62
    for row in range(1, 6):
        ry = 0.22 + row * 0.115
        chalk[(np.abs(y - ry) < 0.005) & (x > 0.07) & (x < 0.93)] = 0.56
        # Handwritten chalk scribble bars inside each cell!
        for col, (cx_s, cx_e) in enumerate([(0.10, 0.29), (0.38, 0.58), (0.68, 0.87)]):
            w_end = cx_s + (cx_e - cx_s) * (0.58 + 0.35 * ((row * 3 + col * 5) % 4) / 3.0)
            wave = np.sin(x * 85.0 + row * 2.1 + col) * 0.009
            m_cell = (x > cx_s) & (x < w_end) & (np.abs(y - (ry - 0.055) - wave) < 0.011)
            chalk[m_cell] = 0.64

    chalk = np.clip(chalk * (0.72 + 0.28 * dust), 0.0, 0.92)
    r = r * (1 - chalk) + 0.93 * chalk
    g = g * (1 - chalk) + 0.93 * chalk
    b = b * (1 - chalk) + 0.88 * chalk
    diff = np.stack([r, g, b, np.ones_like(r)], axis=-1)
    save_png("jadwal_ronda_diff.png", diff, is_data=False)


def make_alley_sign_pbr(size=512):
    """Authentic Indonesian glossy green kampung alley sign ('GG. MELATI RT 04')!"""
    y = np.linspace(0.0, 1.0, size, dtype=np.float32)[:, None]
    x = np.linspace(0.0, 1.0, size, dtype=np.float32)[None, :]
    n = value_noise(size, size, scale=18, seed=307)

    # Classic Indonesian road-sign green enamel
    r = np.full((size, size), 0.08, dtype=np.float32) + 0.03 * n
    g = np.full((size, size), 0.38, dtype=np.float32) + 0.04 * n
    b = np.full((size, size), 0.20, dtype=np.float32) + 0.03 * n

    white = np.zeros((size, size), dtype=np.float32)
    # Crisp white inner border
    border = ((x > 0.04) & (x < 0.96) & (y > 0.10) & (y < 0.90)) & ~(
        (x > 0.07) & (x < 0.93) & (y > 0.17) & (y < 0.83)
    )
    white[border] = 0.95
    # Bold white uppercase lettering blocks ("GG. MELATI") + bottom subtitle bar ("RT 04 / RW 02")
    for i in range(10):
        if i == 3:
            continue
        lx = 0.12 + i * 0.076
        white[(x > lx) & (x < lx + 0.052) & (y > 0.28) & (y < 0.56)] = 0.92
    for i in range(9):
        if i == 4:
            continue
        lx = 0.24 + i * 0.056
        white[(x > lx) & (x < lx + 0.036) & (y > 0.65) & (y < 0.76)] = 0.84

    r = r * (1 - white) + 0.95 * white
    g = g * (1 - white) + 0.96 * white
    b = b * (1 - white) + 0.94 * white
    diff = np.stack([r, g, b, np.ones_like(r)], axis=-1)
    save_png("alley_sign_diff.png", diff, is_data=False)


def make_clock_dial_pbr(size=512):
    """Warm aged vintage ivory Indonesian wall-clock face with concentric brass ring & 12 hour markers!"""
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    cx, cy = (xx / size - 0.5) * 2.0, (yy / size - 0.5) * 2.0
    rad = np.sqrt(cx * cx + cy * cy)
    ang = np.arctan2(cy, cx)
    n = value_noise(size, size, scale=32, seed=401)

    # Aged cream parchment with subtle warm outer vignette
    vig = np.clip(rad * 0.28, 0.0, 0.25)
    r = 0.94 - vig - 0.04 * n
    g = 0.89 - vig * 1.1 - 0.04 * n
    b = 0.76 - vig * 1.3 - 0.03 * n

    # Outer brass bezel ring + inner minute track ring
    gold_ring = (np.abs(rad - 0.86) < 0.025).astype(np.float32)
    inner_ring = (np.abs(rad - 0.62) < 0.012).astype(np.float32)
    # 12 crisp dark hour markers + 60 fine minute ticks
    hour_mod = np.abs(((ang + math.pi) % (math.pi / 6.0)) - math.pi / 12.0)
    min_mod = np.abs(((ang + math.pi) % (math.pi / 30.0)) - math.pi / 60.0)
    hour_tick = ((hour_mod > (math.pi / 12.0 - 0.042)) & (rad > 0.67) & (rad < 0.82)).astype(np.float32)
    min_tick = ((min_mod > (math.pi / 60.0 - 0.015)) & (rad > 0.80) & (rad < 0.85)).astype(np.float32)
    center_dot = (rad < 0.06).astype(np.float32)

    ink = np.clip(hour_tick + min_tick * 0.65 + inner_ring * 0.55 + center_dot, 0.0, 1.0)
    r = r * (1 - ink) + 0.14 * ink
    g = g * (1 - ink) + 0.11 * ink
    b = b * (1 - ink) + 0.09 * ink

    r = r * (1 - gold_ring) + 0.78 * gold_ring
    g = g * (1 - gold_ring) + 0.60 * gold_ring
    b = b * (1 - gold_ring) + 0.26 * gold_ring

    diff = np.stack([r, g, b, np.ones_like(r)], axis=-1)
    save_png("clock_dial_diff.png", diff, is_data=False)


if __name__ == "__main__":
    print("=== GENERATING CUSTOM INDONESIAN HERO PBR TEXTURE MAPS ===")
    make_banana_leaf_pbr(512)
    make_tropical_leaf_pbr(512)
    make_enamel_blirik_pbr(512)
    make_thermos_vintage_pbr(512)
    make_jadwal_ronda_pbr(512)
    make_alley_sign_pbr(512)
    make_clock_dial_pbr(512)
    print("=== ALL CUSTOM PBR MAPS GENERATED ===")
