import bpy
import bmesh
import math
import os
from mathutils import Vector

PROJECT_ROOT = r"c:\Users\lutfi\Downloads\try"
OUT_DIR = os.path.join(PROJECT_ROOT, "public", "models")
TEX_DIR = os.path.join(PROJECT_ROOT, "public", "textures")
os.makedirs(OUT_DIR, exist_ok=True)
os.makedirs(TEX_DIR, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def get_principled(mat):
    mat.use_nodes = True
    return next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")


def generate_hair_fiber_images(prefix, base_rgb, dark_rgb, light_rgb):
    """Generate clean procedural seamless hair-fiber diffuse & bump textures inside Blender."""
    w, h = 256, 256
    diff_path = os.path.join(TEX_DIR, f"{prefix}_diff.png")
    bump_path = os.path.join(TEX_DIR, f"{prefix}_bump.png")

    img_diff = bpy.data.images.new(f"{prefix}_diff", width=w, height=h, alpha=False)
    img_bump = bpy.data.images.new(f"{prefix}_bump", width=w, height=h, alpha=False)

    px_diff = [0.0] * (w * h * 4)
    px_bump = [0.0] * (w * h * 4)

    # Precompute ultra-soft silky fine hair strands (subtle natural sheen, ZERO zebra/watermelon stripes!)
    for y in range(h):
        v = y / float(h)
        # Soft crown-to-mid silky anisotropic-style sheen band!
        sheen = 0.94 + 0.14 * math.exp(-(((v - 0.62) / 0.22) ** 2))
        for x in range(w):
            u = x / float(w)
            # Ultra-fine subtle stochastic-like blended strand texture (very gentle contrast!)
            s1 = math.sin((u * 31.0 + v * 0.4) * math.pi * 2.0)
            s2 = math.sin((u * 53.0 - v * 0.3) * math.pi * 2.0 + 1.1)
            s3 = math.sin((u * 89.0 + v * 0.2) * math.pi * 2.0 + 2.4)
            strand = 0.5 + 0.18 * s1 + 0.16 * s2 + 0.12 * s3
            strand = max(0.0, min(1.0, strand))

            # Gentle soft tonal modulation between dark_rgb, base_rgb, and light_rgb
            if strand < 0.5:
                t = strand * 2.0
                r = (dark_rgb[0] * (1 - t) + base_rgb[0] * t) * sheen
                g = (dark_rgb[1] * (1 - t) + base_rgb[1] * t) * sheen
                b = (dark_rgb[2] * (1 - t) + base_rgb[2] * t) * sheen
            else:
                t = (strand - 0.5) * 2.0
                r = (base_rgb[0] * (1 - t) + light_rgb[0] * t) * sheen
                g = (base_rgb[1] * (1 - t) + light_rgb[1] * t) * sheen
                b = (base_rgb[2] * (1 - t) + light_rgb[2] * t) * sheen

            idx = (y * w + x) * 4
            px_diff[idx] = min(1.0, r)
            px_diff[idx + 1] = min(1.0, g)
            px_diff[idx + 2] = min(1.0, b)
            px_diff[idx + 3] = 1.0

            px_bump[idx] = 0.5
            px_bump[idx + 1] = 0.5
            px_bump[idx + 2] = 0.5
            px_bump[idx + 3] = 1.0

    img_diff.pixels = px_diff
    img_diff.filepath_raw = diff_path
    img_diff.file_format = "PNG"
    img_diff.save()

    img_bump.pixels = px_bump
    img_bump.filepath_raw = bump_path
    img_bump.file_format = "PNG"
    img_bump.save()
    return diff_path, bump_path


def make_hair_material(name, base_rgb, dark_rgb, light_rgb, roughness=0.58):
    diff_path, bump_path = generate_hair_fiber_images(name, base_rgb, dark_rgb, light_rgb)
    mat = bpy.data.materials.new(name=name)
    bsdf = get_principled(mat)
    nodes = mat.node_tree.nodes
    links = mat.node_tree.links

    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = 0.04
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.42

    tex_coord = nodes.new("ShaderNodeTexCoord")
    mapping = nodes.new("ShaderNodeMapping")
    mapping.inputs["Scale"].default_value = (1.5, 1.0, 1.0)
    links.new(tex_coord.outputs["UV"], mapping.inputs["Vector"])

    # Silky Fiber Diffuse (clean smooth sculpted shading — zero harsh bump stripes!)
    img_d = bpy.data.images.load(diff_path, check_existing=True)
    img_d.colorspace_settings.name = "sRGB"
    tex_d = nodes.new("ShaderNodeTexImage")
    tex_d.image = img_d
    links.new(mapping.outputs["Vector"], tex_d.inputs["Vector"])
    links.new(tex_d.outputs["Color"], bsdf.inputs["Base Color"])

    return mat


def make_simple_mat(name, color, roughness=0.35, metallic=0.6):
    mat = bpy.data.materials.new(name=name)
    bsdf = get_principled(mat)
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    return mat


def set_smooth(obj):
    if obj.type == "MESH" and obj.data:
        mesh = obj.data
        mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
        mesh.update()


def create_quadsphere_hair_cap(
    name,
    mat,
    rx=1.04,
    ry=1.04,
    rz=1.01,
    front_cut_z=0.34,
    back_cut_z=-0.56,
    side_cut_z=0.05,
    part_x=0.0,
    part_depth=0.04,
    wave_amp=0.016,
    wave_freq=10.0,
    thickness=0.055,
):
    """
    Create a ZERO-POLE-PINCH sculpted hair cap from a subdivided Quad-Sphere!
    Blender coords: X=left/right, Y=-front/+back (we export Y-up glTF where Blender -Y becomes Three.js +Z!).
    Wait: Let's align cleanly with Blender glTF exporter (+Y up):
      In Blender glTF export (export_yup=True):
      - Blender +X -> Three.js +X
      - Blender +Z -> Three.js +Y (UP!)
      - Blender -Y -> Three.js +Z (FRONT toward camera!)
      - Blender +Y -> Three.js -Z (BACK of head!)
    """
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)

    bm = bmesh.new()
    # Start from a cube and subdivide 4 times -> 100% PURE QUAD SPHERE (ZERO POLE PINCH EVER!)
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=8, use_grid_fill=True)

    for v in bm.verts:
        v.co.normalize()

    # Trim faces cleanly below organic hairline contour (front = -Y, back = +Y, up = +Z)
    def hairline_z(x, y):
        # y = -1 is pure front forehead, y = +1 is pure back nape, y = 0 is side temple
        if y < 0.0:
            # Blend from side temple (y=0) to front forehead (y=-1)
            t = min(1.0, -y)
            t_s = t * t * (3.0 - 2.0 * t)
            base_z = side_cut_z * (1.0 - t_s) + front_cut_z * t_s
            # Gentle curved arch over forehead
            base_z += 0.04 * (1.0 - abs(x)) * t_s
            return base_z
        else:
            # Blend smoothly from side temple (y=0) down to back nape (y=+1)
            t = min(1.0, y)
            t_s = t * t * (3.0 - 2.0 * t)
            return side_cut_z * (1.0 - t_s) + back_cut_z * t_s

    faces_to_del = []
    for f in bm.faces:
        c = f.calc_center_median()
        if c.z < hairline_z(c.x, c.y):
            faces_to_del.append(f)
    bmesh.ops.delete(bm, geom=faces_to_del, context="FACES")

    # Smooth boundary vertices cleanly onto the exact organic hairline + sculpt crown waves & parting!
    for v in bm.verts:
        p = v.co.normalized()
        hl = hairline_z(p.x, p.y)
        if p.z < hl:
            # Pull border cleanly onto smooth hairline curve
            p.z = hl
            xy_len = math.hypot(p.x, p.y)
            target_xy = math.sqrt(max(0.01, 1.0 - p.z * p.z))
            if xy_len > 1e-4:
                p.x *= target_xy / xy_len
                p.y *= target_xy / xy_len

        ang = math.atan2(p.x, -p.y)
        # Subtle sculpted combed hair waves flowing from crown down sides/back
        crown_fade = max(0.0, 1.0 - max(0.0, p.z - 0.55) * 2.0)
        wave = wave_amp * math.sin(ang * wave_freq) * crown_fade
        # Soft natural parting groove along crown top (if part_depth > 0)
        part_groove = 0.0
        if part_depth > 0.0 and p.z > 0.35 and p.y < 0.25:
            dist = abs(p.x - part_x)
            part_groove = -part_depth * math.exp(-((dist / 0.14) ** 2)) * ((p.z - 0.35) / 0.65)

        r_mul = 1.0 + wave + part_groove
        v.co = Vector((p.x * rx * r_mul, p.y * rz * r_mul, p.z * ry * r_mul))

    # Seam-free radial UV projection (unwraps faces straddling the back u=0/1 seam cleanly!)
    uv_layer = bm.loops.layers.uv.verify()
    for f in bm.faces:
        raw_u = []
        raw_v = []
        for loop in f.loops:
            co = loop.vert.co.normalized()
            u = (math.atan2(co.x, -co.y) / (2.0 * math.pi)) + 0.5
            v_coord = (co.z + 1.0) * 0.5
            raw_u.append(u)
            raw_v.append(v_coord)
        if max(raw_u) - min(raw_u) > 0.5:
            raw_u = [u + 1.0 if u < 0.5 else u for u in raw_u]
        for loop, u, v_coord in zip(f.loops, raw_u, raw_v):
            loop[uv_layer].uv = (u * 2.0, v_coord * 1.2)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()

    # Give plush soft realistic volume thickness with smooth rounded edge!
    sol = obj.modifiers.new(name="Solidify", type="SOLIDIFY")
    sol.thickness = thickness
    sol.offset = 0.72  # mostly outward from skull
    sol.use_rim = True

    sub = obj.modifiers.new(name="Subsurf", type="SUBSURF")
    sub.levels = 1
    sub.render_levels = 1

    set_smooth(obj)
    obj.data.materials.append(mat)
    return obj


def create_ribbon_strand(
    name,
    points_threejs,
    width_start,
    width_mid,
    width_end,
    thickness_ratio=0.34,
    mat=None,
    segs=20,
    radial=10,
):
    """
    Create a flat, soft, realistic sculpted hair ribbon (crescent cross-section, NOT a fat round sausage!)
    Points are specified in Three.js space (X=right, Y=up, Z=front) and automatically converted to Blender (X, -Z, Y)!
    Starts tapered & embedded smoothly inside the hair crown so there are NEVER blunt open ends!
    """
    # Convert Three.js (x, y, z) -> Blender (x, -z, y)
    pts = [Vector((p[0], -p[2], p[1])) for p in points_threejs]

    # Catmull-Rom smooth interpolation
    def eval_catmull(t):
        n = len(pts) - 1
        u = t * n
        i = min(n - 1, int(u))
        f = u - i
        p0 = pts[max(0, i - 1)]
        p1 = pts[i]
        p2 = pts[min(n, i + 1)]
        p3 = pts[min(n, i + 2)]
        f2 = f * f
        f3 = f2 * f
        return 0.5 * (
            (2.0 * p1)
            + (-p0 + p2) * f
            + (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * f2
            + (-p0 + 3.0 * p1 - 3.0 * p2 + p3) * f3
        )

    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    bm = bmesh.new()

    rings = []
    centers = [eval_catmull(i / float(segs)) for i in range(segs + 1)]

    for i in range(segs + 1):
        t = i / float(segs)
        c = centers[i]
        if i == 0:
            tan = (centers[1] - centers[0]).normalized()
        elif i == segs:
            tan = (centers[-1] - centers[-2]).normalized()
        else:
            tan = (centers[i + 1] - centers[i - 1]).normalized()

        # Outward normal points radially away from head center (0,0,0) -> ribbon lies FLAT against the skull!
        out_n = c.normalized()
        # Orthogonalize out_n against tangent
        out_n = (out_n - tan * out_n.dot(tan))
        if out_n.length < 1e-4:
            out_n = Vector((0, 0, 1))
        out_n.normalize()
        side_b = tan.cross(out_n).normalized()

        # Smooth artistic taper: thin hidden root -> wide soft middle -> delicate tapered tip!
        if t < 0.35:
            u = t / 0.35
            w = width_start + (width_mid - width_start) * math.sin(u * math.pi * 0.5)
        else:
            u = (t - 0.35) / 0.65
            w = width_mid + (width_end - width_mid) * (u ** 1.45)

        th = w * thickness_ratio
        ring = []
        for j in range(radial):
            ang = 2.0 * math.pi * j / float(radial)
            # Soft arched crescent ribbon cross-section (flat underside, gently domed silky top!)
            sx = math.cos(ang) * w
            sy = math.sin(ang) * th + (0.28 * th * (1.0 - math.cos(ang) ** 2))
            v_pos = c + side_b * sx + out_n * sy
            ring.append(bm.verts.new(v_pos))
        rings.append(ring)

    # Connect rings + smoothly cap BOTH root & tip to close manifold cleanly
    root_tip = bm.verts.new(centers[0] - (centers[1] - centers[0]).normalized() * 0.01)
    end_tip = bm.verts.new(centers[-1] + (centers[-1] - centers[-2]).normalized() * 0.015)

    for j in range(radial):
        nj = (j + 1) % radial
        bm.faces.new((root_tip, rings[0][nj], rings[0][j]))
    for i in range(segs):
        for j in range(radial):
            nj = (j + 1) % radial
            bm.faces.new((rings[i][j], rings[i][nj], rings[i + 1][nj], rings[i + 1][j]))
    for j in range(radial):
        nj = (j + 1) % radial
        bm.faces.new((rings[-1][j], rings[-1][nj], end_tip))

    # Clean fiber UVs along ribbon length!
    uv_layer = bm.loops.layers.uv.verify()
    for f in bm.faces:
        for loop in f.loops:
            co = loop.vert.co
            loop[uv_layer].uv = (co.x * 1.6 + co.y * 1.6, co.z * 1.4)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()

    set_smooth(obj)
    if mat:
        obj.data.materials.append(mat)
    return obj


def export_hair_glb(filename):
    bpy.ops.object.select_all(action="SELECT")
    out_path = os.path.join(OUT_DIR, filename)
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_materials="EXPORT",
        export_texcoords=True,
        export_normals=True,
        export_yup=True,
        export_image_format="JPEG",
        export_jpeg_quality=88,
    )
    tris = sum(len(o.data.polygons) for o in bpy.context.scene.objects if o.type == "MESH")
    print(f"[HAIR EXPORTED] {filename}: faces={tris}")


# ============================================================
# 1. DIMAS HAIR (10yo Indonesian Boy — Soft Layered Tousled Short Hair)
# Normalized around unit bean skull (rx=1.0, ry=1.0, rz=0.96)
# ============================================================
def build_dimas_hair():
    clear_scene()
    hair_mat = make_hair_material(
        "DimasHairMat",
        base_rgb=(0.135, 0.082, 0.066),
        dark_rgb=(0.105, 0.062, 0.050),
        light_rgb=(0.185, 0.115, 0.092),
        roughness=0.56,
    )

    # Full smooth quad-sphere hair volume (high clean forehead at z=0.38, full nape at z=-0.52!)
    create_quadsphere_hair_cap(
        "DimasHairBase",
        hair_mat,
        rx=1.03,
        ry=1.04,
        rz=0.99,
        front_cut_z=0.38,
        side_cut_z=0.06,
        back_cut_z=-0.50,
        part_x=-0.18,
        part_depth=0.035,
        wave_amp=0.018,
        wave_freq=11.0,
        thickness=0.052,
    )

    # 7 delicate, flat overlapping front bangs (embedded deep inside crown -> sweeping softly ABOVE eyebrows!)
    bang_specs = [
        # (points in Three.js space [x, y, z], wStart, wMid, wEnd)
        ([[-0.22, 0.90, 0.20], [-0.30, 0.76, 0.72], [-0.24, 0.50, 0.96], [-0.14, 0.34, 0.97]], 0.06, 0.17, 0.015),
        ([[-0.06, 0.92, 0.24], [-0.04, 0.78, 0.76], [0.02, 0.52, 0.98], [0.06, 0.36, 0.97]], 0.06, 0.18, 0.015),
        ([[0.12, 0.90, 0.22], [0.24, 0.74, 0.74], [0.28, 0.48, 0.94], [0.20, 0.34, 0.94]], 0.06, 0.17, 0.015),
        ([[0.32, 0.84, 0.18], [0.54, 0.66, 0.64], [0.64, 0.42, 0.78], [0.60, 0.26, 0.78]], 0.05, 0.16, 0.015),
        ([[-0.38, 0.82, 0.18], [-0.60, 0.64, 0.62], [-0.68, 0.38, 0.76], [-0.62, 0.24, 0.76]], 0.05, 0.16, 0.015),
        # Soft side temple locks hugging sides cleanly
        ([[-0.64, 0.62, 0.06], [-0.90, 0.36, 0.28], [-0.96, 0.10, 0.26], [-0.90, -0.10, 0.24]], 0.05, 0.14, 0.014),
        ([[0.64, 0.62, 0.06], [0.90, 0.36, 0.28], [0.96, 0.10, 0.26], [0.90, -0.10, 0.24]], 0.05, 0.14, 0.014),
    ]
    for i, (pts, ws, wm, we) in enumerate(bang_specs):
        create_ribbon_strand(f"DimasBang_{i}", pts, ws, wm, we, thickness_ratio=0.30, mat=hair_mat)

    # 2 soft small boyish crown wisps (natural hair cowlicks, NOT spikes!)
    create_ribbon_strand(
        "DimasWisp_0",
        [[-0.08, 0.94, 0.02], [-0.04, 1.07, 0.06], [0.14, 1.13, 0.12], [0.26, 1.08, 0.16]],
        0.04, 0.095, 0.010, thickness_ratio=0.35, mat=hair_mat,
    )
    create_ribbon_strand(
        "DimasWisp_1",
        [[-0.22, 0.92, -0.06], [-0.28, 1.04, -0.02], [-0.42, 1.07, 0.04]],
        0.035, 0.075, 0.009, thickness_ratio=0.35, mat=hair_mat,
    )

    export_hair_glb("hair_dimas.glb")


# ============================================================
# 2. NEK SUMI HAIR (72yo Javanese Grandmother — Silky Combed Silver Hair + Classic Sanggul & Tusuk Konde!)
# ============================================================
def build_nek_sumi_hair():
    clear_scene()
    silver_mat = make_hair_material(
        "NekSumiSilverHair",
        base_rgb=(0.74, 0.71, 0.67),
        dark_rgb=(0.68, 0.65, 0.61),
        light_rgb=(0.82, 0.79, 0.76),
        roughness=0.58,
    )
    wood_pin = make_simple_mat("KondeWood", (0.28, 0.15, 0.08), roughness=0.42, metallic=0.05)
    brass_pin = make_simple_mat("KondeBrass", (0.82, 0.64, 0.28), roughness=0.28, metallic=0.82)

    # Smooth silky center-parted combed hair dome (subtle carved comb grooves baked directly into quad-sphere!)
    create_quadsphere_hair_cap(
        "NekSumiHairBase",
        silver_mat,
        rx=1.03,
        ry=1.03,
        rz=0.99,
        front_cut_z=0.36,
        side_cut_z=0.04,
        back_cut_z=-0.52,
        part_x=0.0,
        part_depth=0.055,
        wave_amp=0.015,
        wave_freq=18.0,
        thickness=0.048,
    )

    # Gentle thin flat-ribbon temple sweeps hugging snugly along forehead -> behind ears -> into sanggul!
    for sgn in (-1, 1):
        create_ribbon_strand(
            f"NekTempleWave_{sgn}",
            [
                [sgn * 0.05, 0.88, 0.44],
                [sgn * 0.46, 0.68, 0.74],
                [sgn * 0.86, 0.38, 0.42],
                [sgn * 0.94, 0.06, -0.18],
                [sgn * 0.56, -0.12, -0.78],
                [sgn * 0.14, -0.14, -0.96],
            ],
            0.05, 0.14, 0.07, thickness_ratio=0.22, mat=silver_mat, segs=24,
        )
        # Delicate soft loose wisps by cheeks
        create_ribbon_strand(
            f"NekSoftWisp_{sgn}",
            [
                [sgn * 0.72, 0.34, 0.52],
                [sgn * 0.88, 0.14, 0.42],
                [sgn * 0.86, -0.06, 0.36],
            ],
            0.025, 0.055, 0.008, thickness_ratio=0.28, mat=silver_mat, segs=12,
        )

    # Authentic Javanese Sanggul (smooth ovoid chignon sculpted from quad-sphere with subtle coiled hair texture!)
    mesh = bpy.data.meshes.new("NekSanggul")
    bun = bpy.data.objects.new("NekSanggul", mesh)
    bpy.context.collection.objects.link(bun)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=6, use_grid_fill=True)
    for v in bm.verts:
        p = v.co.normalized()
        # Subtle horizontal woven twist grooves on sanggul
        ang = math.atan2(p.x, p.z)
        grooves = 1.0 + 0.028 * math.sin(ang * 14.0 + p.y * 6.0)
        # Blender +Y is back (-Z in Three.js), +Z is up (+Y in Three.js)
        v.co = Vector((p.x * 0.44 * grooves, 1.04 + p.y * 0.28 * grooves, -0.12 + p.z * 0.36 * grooves))
    uv_layer = bm.loops.layers.uv.verify()
    for f in bm.faces:
        for loop in f.loops:
            co = loop.vert.co
            loop[uv_layer].uv = (co.x * 2.5, co.z * 2.5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    set_smooth(bun)
    bun.data.materials.append(silver_mat)

    # Slender elegant Javanese Tusuk Konde hairpin piercing the sanggul cleanly
    bpy.ops.mesh.primitive_cylinder_add(vertices=14, radius=0.022, depth=1.18, location=(0.0, 1.14, -0.12), rotation=(0.14, 0.42, 0.0))
    pin = bpy.context.active_object
    pin.name = "TusukKondeStem"
    set_smooth(pin)
    pin.data.materials.append(wood_pin)

    bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=12, radius=0.065, location=(0.24, 1.18, 0.41))
    bead = bpy.context.active_object
    bead.name = "TusukKondeHead"
    set_smooth(bead)
    bead.data.materials.append(brass_pin)

    export_hair_glb("hair_nek_sumi.glb")


# ============================================================
# 3. RATIH HAIR (35yo Mother — Sleek Side-Parted Layered Bob + Smooth Low Chignon & Clasp)
# ============================================================
def build_ratih_hair():
    clear_scene()
    hair_mat = make_hair_material(
        "RatihHairMat",
        base_rgb=(0.125, 0.072, 0.058),
        dark_rgb=(0.095, 0.054, 0.044),
        light_rgb=(0.18, 0.106, 0.084),
        roughness=0.50,
    )
    clasp_mat = make_simple_mat("RatihClasp", (0.74, 0.32, 0.22), roughness=0.32, metallic=0.18)

    # Sleek side-parted sculpted base cap
    create_quadsphere_hair_cap(
        "RatihHairBase",
        hair_mat,
        rx=1.03,
        ry=1.04,
        rz=0.99,
        front_cut_z=0.38,
        side_cut_z=-0.02,
        back_cut_z=-0.56,
        part_x=-0.34,
        part_depth=0.05,
        wave_amp=0.014,
        wave_freq=14.0,
        thickness=0.050,
    )

    # Silky side-parted sweeping front bang (left-to-right above eyebrows!)
    create_ribbon_strand(
        "RatihSideBangMain",
        [
            [-0.36, 0.88, 0.36],
            [-0.02, 0.72, 0.84],
            [0.44, 0.52, 0.84],
            [0.82, 0.26, 0.56],
            [0.92, -0.08, 0.20],
        ],
        0.06, 0.20, 0.03, thickness_ratio=0.22, mat=hair_mat, segs=24,
    )
    # Soft left framing lock curving gracefully beside cheek
    create_ribbon_strand(
        "RatihLeftFrame",
        [
            [-0.38, 0.86, 0.32],
            [-0.76, 0.60, 0.58],
            [-0.96, 0.22, 0.34],
            [-0.94, -0.22, 0.14],
            [-0.82, -0.44, 0.06],
        ],
        0.06, 0.17, 0.024, thickness_ratio=0.24, mat=hair_mat, segs=22,
    )
    # Soft right framing lock
    create_ribbon_strand(
        "RatihRightFrame",
        [
            [0.44, 0.82, 0.26],
            [0.82, 0.54, 0.44],
            [0.96, 0.16, 0.22],
            [0.92, -0.24, 0.08],
            [0.80, -0.44, 0.02],
        ],
        0.06, 0.16, 0.024, thickness_ratio=0.24, mat=hair_mat, segs=22,
    )

    # Smooth low chignon bun at nape
    mesh = bpy.data.meshes.new("RatihChignon")
    bun = bpy.data.objects.new("RatihChignon", mesh)
    bpy.context.collection.objects.link(bun)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=5, use_grid_fill=True)
    for v in bm.verts:
        p = v.co.normalized()
        v.co = Vector((p.x * 0.36, 1.00 + p.y * 0.28, -0.28 + p.z * 0.32))
    uv_layer = bm.loops.layers.uv.verify()
    for f in bm.faces:
        for loop in f.loops:
            co = loop.vert.co
            loop[uv_layer].uv = (co.x * 2.5, co.z * 2.5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    set_smooth(bun)
    bun.data.materials.append(hair_mat)

    # Elegant curved terracotta hair clasp resting cleanly above chignon
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0.0, 1.04, -0.02), rotation=(0.24, 0.0, 0.0))
    clasp = bpy.context.active_object
    clasp.scale = (0.42, 0.08, 0.11)
    bpy.ops.object.transform_apply(scale=True)
    bev = clasp.modifiers.new("Bevel", type="BEVEL")
    bev.width = 0.025
    bev.segments = 2
    set_smooth(clasp)
    clasp.data.materials.append(clasp_mat)

    export_hair_glb("hair_ratih.glb")


if __name__ == "__main__":
    print("=== BUILDING REALISTIC ZERO-OUTLINE 3D HAIR IN BLENDER 4.2 ===")
    build_dimas_hair()
    build_nek_sumi_hair()
    build_ratih_hair()
    print("=== ALL 3 REALISTIC HAIR GLBs EXPORTED ===")
