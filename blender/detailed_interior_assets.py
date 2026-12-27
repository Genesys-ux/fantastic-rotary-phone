# Blender 4.2 Detailed Interior Architecture & Hero Props Pipeline (Full PBR)
# Replaces remaining primitive interior geometry in IndonesianHomeSet.tsx with detailed beveled,
# multi-part, PBR-textured GLBs:
# - home_door_leaf.glb: Carved 4-panel teak door, molding trims, brass escutcheon lever lockset & barrel hinges
# - home_window_krepyak.glb: Teak frame, wrought-iron scroll teralis, louvered krepyak shutters & pleated linen curtains
# - vintage_wall_clock.glb: Antique Javanese carved pendulum clock case, brass bezel & textured clock dial
# - vintage_enamel_lamp.glb: Flared vintage enamel hanging lamp, ceramic socket, brass ring & filament bulb
# - ojek_jacket_hanging.glb: Sculpted draped 3D cloth ojek jacket on wooden hanger with collar, zipper & pockets
# - enamel_tableware.glb: Upgraded Blirik speckled enamel teapot + mug, fluted kerupuk jar & kecap manis bottle

import bpy
import bmesh
import math
import os
from mathutils import Vector

PROJECT_ROOT = r"c:\Users\lutfi\Downloads\try"
TEX_DIR = os.path.join(PROJECT_ROOT, "public", "textures")
OUT_DIR = os.path.join(PROJECT_ROOT, "public", "models")
os.makedirs(OUT_DIR, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def get_principled(mat):
    mat.use_nodes = True
    return next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")


def make_pbr_mat(name, base_color=(0.8, 0.8, 0.8, 1.0), roughness=0.55, metallic=0.0,
                 diff_file=None, nor_file=None, rough_file=None, uv_scale=(1.0, 1.0),
                 tint=None, emission=None, emission_strength=0.0, transmission=0.0, alpha=1.0,
                 desaturate_diff=False):
    mat = bpy.data.materials.new(name=name)
    bsdf = get_principled(mat)
    nodes = mat.node_tree.nodes
    links = mat.node_tree.links

    bsdf.inputs["Base Color"].default_value = base_color
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if "Alpha" in bsdf.inputs and alpha < 1.0:
        bsdf.inputs["Alpha"].default_value = alpha
        mat.blend_method = "BLEND" if hasattr(mat, "blend_method") else "OPAQUE"
    if transmission > 0 and "Transmission Weight" in bsdf.inputs:
        bsdf.inputs["Transmission Weight"].default_value = transmission
    if emission is not None and "Emission Color" in bsdf.inputs:
        bsdf.inputs["Emission Color"].default_value = emission
        bsdf.inputs["Emission Strength"].default_value = emission_strength

    mapping = None
    if diff_file or nor_file or rough_file:
        tc = nodes.new("ShaderNodeTexCoord")
        mapping = nodes.new("ShaderNodeMapping")
        mapping.inputs["Scale"].default_value = (uv_scale[0], uv_scale[1], 1.0)
        links.new(tc.outputs["UV"], mapping.inputs["Vector"])

    def load_tex(fname, cs="sRGB"):
        p = os.path.join(TEX_DIR, fname)
        if not os.path.exists(p):
            return None
        img = bpy.data.images.load(p, check_existing=True)
        img.colorspace_settings.name = cs
        tex = nodes.new("ShaderNodeTexImage")
        tex.image = img
        if mapping:
            links.new(mapping.outputs["Vector"], tex.inputs["Vector"])
        return tex

    if diff_file:
        t = load_tex(diff_file, "sRGB")
        if t:
            color_out = t.outputs["Color"]
            if desaturate_diff:
                bw = nodes.new("ShaderNodeRGBToBW")
                links.new(color_out, bw.inputs["Color"])
                # Lift grayscale luminance into [0.75..1.05] so woven cloth grain preserves rich target tint!
                mr = nodes.new("ShaderNodeMapRange")
                mr.inputs["From Min"].default_value = 0.0
                mr.inputs["From Max"].default_value = 1.0
                mr.inputs["To Min"].default_value = 0.72
                mr.inputs["To Max"].default_value = 1.08
                links.new(bw.outputs["Val"], mr.inputs["Value"])
                color_out = mr.outputs["Result"]
            if tint is not None:
                mix = nodes.new("ShaderNodeMix")
                mix.data_type = "RGBA"
                mix.blend_type = "MULTIPLY"
                mix.inputs["Factor"].default_value = 1.0 if desaturate_diff else 0.72
                mix.inputs[7].default_value = tint
                links.new(color_out, mix.inputs[6])
                links.new(mix.outputs[2], bsdf.inputs["Base Color"])
            else:
                links.new(color_out, bsdf.inputs["Base Color"])

    if rough_file:
        t = load_tex(rough_file, "Non-Color")
        if t:
            links.new(t.outputs["Color"], bsdf.inputs["Roughness"])

    if nor_file:
        t = load_tex(nor_file, "Non-Color")
        if t:
            nm = nodes.new("ShaderNodeNormalMap")
            nm.inputs["Strength"].default_value = 0.75
            links.new(t.outputs["Color"], nm.inputs["Color"])
            links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])

    return mat


def set_smooth(obj):
    if obj.type == "MESH" and obj.data:
        obj.data.polygons.foreach_set("use_smooth", [True] * len(obj.data.polygons))
        obj.data.update()


def add_box_uv(obj, scale=1.0):
    if obj.type != "MESH":
        return
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    uv = bm.loops.layers.uv.verify()
    for f in bm.faces:
        n = f.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for lp in f.loops:
            co = lp.vert.co
            if az >= ax and az >= ay:
                lp[uv].uv = (co.x * scale, co.y * scale)
            elif ax >= ay and ax >= az:
                lp[uv].uv = (co.y * scale, co.z * scale)
            else:
                lp[uv].uv = (co.x * scale, co.z * scale)
    bm.to_mesh(obj.data)
    bm.free()


def add_cyl_uv(obj):
    if obj.type != "MESH":
        return
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    uv = bm.loops.layers.uv.verify()
    zs = [v.co.z for v in bm.verts]
    zmin, zmax = min(zs), max(zs)
    dz = max(1e-5, zmax - zmin)
    for f in bm.faces:
        for lp in f.loops:
            co = lp.vert.co
            u = (math.atan2(co.y, co.x) / (2.0 * math.pi)) + 0.5
            v = (co.z - zmin) / dz
            lp[uv].uv = (u, v)
    bm.to_mesh(obj.data)
    bm.free()


def make_box(name, size, loc=(0, 0, 0), rot=(0, 0, 0), mat=None, bevel=0.006, uv_scale=1.2):
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=Vector(size), verts=bm.verts)
    bm.to_mesh(mesh)
    bm.free()
    obj.location = loc
    obj.rotation_euler = rot
    if bevel > 0:
        m = obj.modifiers.new("Bevel", "BEVEL")
        m.width = bevel
        m.segments = 2
        m.limit_method = "ANGLE"
    add_box_uv(obj, uv_scale)
    set_smooth(obj)
    if mat:
        obj.data.materials.append(mat)
    return obj


def make_cyl(name, r1, depth, segs=18, loc=(0, 0, 0), rot=(0, 0, 0), mat=None, r2=None, bevel=0.003, cyl_uv=False):
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs,
                          radius1=r1, radius2=r1 if r2 is None else r2, depth=depth)
    bm.to_mesh(mesh)
    bm.free()
    obj.location = loc
    obj.rotation_euler = rot
    if bevel > 0:
        m = obj.modifiers.new("Bevel", "BEVEL")
        m.width = bevel
        m.segments = 2
    if cyl_uv:
        add_cyl_uv(obj)
    else:
        add_box_uv(obj, 2.0)
    set_smooth(obj)
    if mat:
        obj.data.materials.append(mat)
    return obj


def make_tube_curve(name, pts, radius=0.012, segs=10, mat=None, r_end=None):
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    bm = bmesh.new()
    rings = []
    n = len(pts)
    for i, c in enumerate(pts):
        t = i / float(max(1, n - 1))
        r = radius if r_end is None else radius * (1 - t) + r_end * t
        if i == 0:
            tan = (pts[1] - pts[0]).normalized()
        elif i == n - 1:
            tan = (pts[-1] - pts[-2]).normalized()
        else:
            tan = (pts[i + 1] - pts[i - 1]).normalized()
        ref = Vector((0, 0, 1)) if abs(tan.z) < 0.9 else Vector((1, 0, 0))
        s1 = tan.cross(ref).normalized()
        s2 = s1.cross(tan).normalized()
        ring = []
        for j in range(segs):
            a = 2.0 * math.pi * j / float(segs)
            ring.append(bm.verts.new(c + (s1 * math.cos(a) + s2 * math.sin(a)) * r))
        rings.append(ring)
    for i in range(len(rings) - 1):
        for j in range(segs):
            nj = (j + 1) % segs
            bm.faces.new((rings[i][j], rings[i][nj], rings[i + 1][nj], rings[i + 1][j]))
    bm.faces.new(rings[0][::-1])
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    add_box_uv(obj, 4.0)
    set_smooth(obj)
    if mat:
        obj.data.materials.append(mat)
    return obj


def export_glb(filename, ground=False, center_xy=False):
    objs = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    dg = bpy.context.evaluated_depsgraph_get()
    mins = Vector((1e9, 1e9, 1e9))
    maxs = Vector((-1e9, -1e9, -1e9))
    for o in objs:
        eo = o.evaluated_get(dg)
        m = eo.to_mesh()
        mw = o.matrix_world
        for v in m.vertices:
            w = mw @ v.co
            mins.x = min(mins.x, w.x); mins.y = min(mins.y, w.y); mins.z = min(mins.z, w.z)
            maxs.x = max(maxs.x, w.x); maxs.y = max(maxs.y, w.y); maxs.z = max(maxs.z, w.z)
        eo.to_mesh_clear()

    if ground or center_xy:
        cx = (mins.x + maxs.x) * 0.5 if center_xy else 0.0
        cy = (mins.y + maxs.y) * 0.5 if center_xy else 0.0
        dz = -mins.z if ground else 0.0
        for o in objs:
            if o.parent is None:
                o.location.x -= cx
                o.location.y -= cy
                o.location.z += dz

    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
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
        export_jpeg_quality=75,
    )
    total_polys = 0
    for o in objs:
        eo = o.evaluated_get(dg)
        m = eo.to_mesh()
        total_polys += len(m.polygons)
        eo.to_mesh_clear()
    sz = maxs - mins
    print(f"[INTERIOR GLB] {filename}: size=({sz.x:.2f}, {sz.y:.2f}, {sz.z:.2f})m, faces={total_polys}")


# ============================================================
# 1. CARVED INDONESIAN TEAK PANEL DOOR (Pivoted cleanly at hinge x=0, z=0!)
# ============================================================
def build_home_door_leaf():
    clear_scene()
    teak = make_pbr_mat("DoorTeak", (0.36, 0.21, 0.12, 1), 0.48, 0,
                        "oak_wood_planks_diff_1k.jpg", "oak_wood_planks_nor_gl_1k.jpg", "oak_wood_planks_rough_1k.jpg",
                        (1.6, 1.6), tint=(0.62, 0.40, 0.24, 1))
    teak_dark = make_pbr_mat("DoorPanelDark", (0.28, 0.16, 0.09, 1), 0.52, 0,
                             "wood_table_worn_diff_1k.jpg", "wood_table_worn_nor_gl_1k.jpg", "wood_table_worn_rough_1k.jpg",
                             (1.4, 1.4), tint=(0.56, 0.36, 0.22, 1))
    brass = make_pbr_mat("DoorBrass", (0.85, 0.67, 0.28, 1), 0.22, 0.92)

    # Door spans x = -0.98..0.0 (hinge at x=0!), y = -0.028..+0.028, z = 0..2.18
    W, H, T = 0.98, 2.18, 0.056
    # Outer vertical stiles (left lock stile & right hinge stile)
    make_box("StileHinge", (0.12, T, H), (-0.06, 0, H / 2), mat=teak, bevel=0.005)
    make_box("StileLock", (0.12, T, H), (-W + 0.06, 0, H / 2), mat=teak, bevel=0.005)
    # Center vertical mullion
    make_box("CenterMullion", (0.09, T - 0.004, H - 0.34), (-W / 2, 0, H / 2 + 0.02), mat=teak, bevel=0.005)
    # Horizontal rails (top rail, lock rail, bottom kick rail)
    make_box("RailTop", (W - 0.20, T, 0.14), (-W / 2, 0, H - 0.07), mat=teak, bevel=0.005)
    make_box("RailMid", (W - 0.20, T, 0.16), (-W / 2, 0, 1.02), mat=teak, bevel=0.005)
    make_box("RailBot", (W - 0.20, T, 0.20), (-W / 2, 0, 0.10), mat=teak, bevel=0.005)

    # 4 Beveled Raised-Center Recessed Wood Panels + Decorative Molding Frames (both sides!)
    panel_specs = [
        (-0.28, 1.56, 0.32, 0.86),
        (-0.70, 1.56, 0.32, 0.86),
        (-0.28, 0.57, 0.32, 0.68),
        (-0.70, 0.57, 0.32, 0.68),
    ]
    for i, (px, pz, pw, ph) in enumerate(panel_specs):
        # Inner recessed panel core
        make_box(f"PanelCore_{i}", (pw + 0.02, 0.022, ph + 0.02), (px, 0, pz), mat=teak_dark, bevel=0.002)
        # Raised chamfered center boss protruding slightly on front & back
        make_box(f"PanelBoss_{i}", (pw - 0.06, 0.044, ph - 0.06), (px, 0, pz), mat=teak, bevel=0.012)
        # Beaded perimeter trim molding
        for sy in (-0.024, 0.024):
            make_box(f"TrimT_{i}_{sy}", (pw, 0.014, 0.022), (px, sy, pz + ph / 2 - 0.01), mat=teak_dark, bevel=0.003)
            make_box(f"TrimB_{i}_{sy}", (pw, 0.014, 0.022), (px, sy, pz - ph / 2 + 0.01), mat=teak_dark, bevel=0.003)

    # Vintage Brass Escutcheon Backplates + Curved Lever Handles + Keyhole on BOTH faces (y = ±0.032)
    hx, hz = -0.89, 1.02
    for sy in (-1, 1):
        make_box(f"Escutcheon_{sy}", (0.046, 0.010, 0.20), (hx, sy * 0.032, hz), mat=brass, bevel=0.004)
        make_cyl(f"HandleStem_{sy}", 0.013, 0.048, segs=12, loc=(hx, sy * 0.056, hz + 0.03), rot=(math.pi / 2, 0, 0), mat=brass, bevel=0.002)
        # Curved brass lever grip sweeping toward center
        make_tube_curve(f"LeverGrip_{sy}", [
            Vector((hx, sy * 0.078, hz + 0.03)),
            Vector((hx + 0.05, sy * 0.082, hz + 0.03)),
            Vector((hx + 0.115, sy * 0.075, hz + 0.024)),
        ], radius=0.011, segs=10, mat=brass, r_end=0.009)
        make_cyl(f"KeyCylinder_{sy}", 0.011, 0.014, segs=10, loc=(hx, sy * 0.038, hz - 0.045), rot=(math.pi / 2, 0, 0), mat=brass, bevel=0.002)

    # 3 Realistic Brass Barrel Hinges along hinge edge (x = 0.002)
    for bz in (0.34, 1.08, 1.84):
        make_cyl(f"HingePin_{bz}", 0.010, 0.11, segs=10, loc=(0.002, 0.026, bz), mat=brass, bevel=0.002)

    export_glb("home_door_leaf.glb", ground=False, center_xy=False)


# ============================================================
# 2. LOUVERED INDONESIAN WINDOW + WROUGHT-IRON TERALIS + PLEATED CURTAIN
# ============================================================
def build_home_window_krepyak():
    clear_scene()
    teak = make_pbr_mat("WinTeak", (0.32, 0.19, 0.11, 1), 0.50, 0,
                        "oak_wood_planks_diff_1k.jpg", "oak_wood_planks_nor_gl_1k.jpg", "oak_wood_planks_rough_1k.jpg",
                        (1.6, 1.6), tint=(0.64, 0.42, 0.25, 1))
    iron = make_pbr_mat("TeralisIron", (0.14, 0.15, 0.16, 1), 0.38, 0.85,
                        "corrugated_iron_diff_1k.jpg", None, "corrugated_iron_rough_1k.jpg", (2.0, 2.0),
                        tint=(0.24, 0.25, 0.28, 1))
    brass = make_pbr_mat("CurtainBrass", (0.82, 0.65, 0.28, 1), 0.25, 0.90)
    curtain_mat = make_pbr_mat("SheerCurtain", (0.94, 0.89, 0.80, 1), 0.86, 0,
                               "rough_linen_diff_1k.jpg", "rough_linen_nor_gl_1k.jpg", "rough_linen_rough_1k.jpg",
                               (2.2, 2.6), tint=(0.95, 0.89, 0.77, 1), desaturate_diff=True)

    # Centered at (0,0,0), facing -Y (inward to room -> +Z in Three.js, wait: wall is at z=+2.8, room is at z<2.8 -> Three.js -Z is inward = Blender +Y!)
    W, H = 1.24, 1.24
    # Deep profiled outer teak casing & protruding window sill
    make_box("FrameTop", (W + 0.08, 0.24, 0.08), (0, 0, H / 2), mat=teak, bevel=0.008)
    make_box("FrameBot", (W + 0.14, 0.28, 0.09), (0, 0.02, -H / 2), mat=teak, bevel=0.009)
    make_box("FrameL", (0.08, 0.24, H + 0.04), (-W / 2, 0, 0), mat=teak, bevel=0.008)
    make_box("FrameR", (0.08, 0.24, H + 0.04), (W / 2, 0, 0), mat=teak, bevel=0.008)
    make_box("CenterMullion", (0.06, 0.16, H - 0.08), (0, 0, 0), mat=teak, bevel=0.006)

    # Ornate Indonesian Wrought-Iron Teralis (vertical bars + horizontal crossbars + ornamental diamond scrolls!)
    for tx in (-0.42, -0.22, 0.22, 0.42):
        make_cyl(f"BarV_{tx}", 0.009, H - 0.08, segs=8, loc=(tx, 0.0, 0), mat=iron, bevel=0)
    for tz in (-0.36, 0.0, 0.36):
        make_cyl(f"BarH_{tz}", 0.008, W - 0.08, segs=8, loc=(0, 0.0, tz), rot=(0, math.pi / 2, 0), mat=iron, bevel=0)
    # Ornamental S-scroll wrought iron rings between vertical bars
    for sx in (-0.32, 0.32):
        for sz in (-0.18, 0.18):
            pts = []
            for k in range(13):
                a = (k / 12.0) * math.pi * 2.0
                pts.append(Vector((sx + math.cos(a) * 0.085, 0.0, sz + math.sin(a) * 0.085)))
            make_tube_curve(f"Scroll_{sx}_{sz}", pts, radius=0.0065, segs=6, mat=iron)

    # Twin Wooden Louvered Shutters (Jendela Krepyak) swung slightly open on exterior side (-Y -> Three.js +Z outside!)
    for side in (-1, 1):
        sw = 0.56
        hinge_x = side * (W / 2 - 0.03)
        open_ang = side * 0.45
        cx = hinge_x - side * (sw / 2) * math.cos(open_ang)
        cy = -0.10 - (sw / 2) * math.sin(abs(open_ang))
        # Shutter stiles & horizontal rails
        make_box(f"ShFrame_{side}", (sw, 0.035, H - 0.10), (cx, cy, 0), rot=(0, 0, open_ang), mat=teak, bevel=0.004)
        # 9 angled louvered krepyak slats
        for s_i in range(9):
            sz = -0.44 + s_i * 0.11
            make_box(f"Slat_{side}_{s_i}", (sw - 0.10, 0.045, 0.022), (cx, cy, sz),
                     rot=(0.48, 0, open_ang), mat=teak, bevel=0.002)

    # Interior Curtain Rod + Brass Finials + Sculpted Pleated Woven Linen Curtains (on +Y interior side!)
    rod_y = 0.17
    make_cyl("CurtainRod", 0.014, W + 0.34, segs=12, loc=(0, rod_y, H / 2 + 0.09), rot=(0, math.pi / 2, 0), mat=brass, bevel=0.002)
    for sx in (-1, 1):
        bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=8, radius=0.028, location=(sx * (W / 2 + 0.18), rod_y, H / 2 + 0.09))
        fin = bpy.context.active_object
        set_smooth(fin)
        fin.data.materials.append(brass)

    # Sculpted pleated curtain drape gathered neatly on left & right interior edges!
    for side in (-1, 1):
        cmesh = bpy.data.meshes.new(f"CurtainDrape_{side}")
        cobj = bpy.data.objects.new(f"CurtainDrape_{side}", cmesh)
        bpy.context.collection.objects.link(cobj)
        bm = bmesh.new()
        nx, nz = 18, 14
        grid = []
        base_x = side * (W / 2 - 0.14)
        cw = 0.36
        ch = 1.44
        for iz in range(nz + 1):
            v = iz / float(nz)  # 0=top at rod, 1=bottom hem
            z = (H / 2 + 0.08) - v * ch
            # Tie-back cinch pinch slightly around v=0.62!
            cinch = 1.0 - 0.22 * math.exp(-((v - 0.62) / 0.18) ** 2)
            row = []
            for ix in range(nx + 1):
                u = ix / float(nx)
                x = base_x + ((u - 0.5) * cw * cinch) + side * (0.04 * (1.0 - cinch))
                # Soft sinusoidal fabric pleats deepening smoothly downward
                pleat = math.sin(u * math.pi * 5.0) * (0.026 + 0.018 * v)
                y = rod_y + pleat + 0.012 * math.sin(v * math.pi)
                row.append(bm.verts.new((x, y, z)))
            grid.append(row)
        uv = bm.loops.layers.uv.verify()
        for iz in range(nz):
            for ix in range(nx):
                f = bm.faces.new((grid[iz][ix], grid[iz][ix + 1], grid[iz + 1][ix + 1], grid[iz + 1][ix]))
                for lp in f.loops:
                    lp[uv].uv = ((lp.vert.co.x - base_x + 0.25) * 1.8, (lp.vert.co.z + 0.8) * 1.4)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(cmesh)
        bm.free()
        sol = cobj.modifiers.new("Solidify", "SOLIDIFY")
        sol.thickness = 0.008
        set_smooth(cobj)
        cobj.data.materials.append(curtain_mat)

    export_glb("home_window_krepyak.glb", ground=False, center_xy=False)


# ============================================================
# 3. ANTIQUE JAVANESE PENDULUM WALL CLOCK (Jam Dinding Kayu Ukir)
# ============================================================
def build_vintage_wall_clock():
    clear_scene()
    teak = make_pbr_mat("ClockTeak", (0.28, 0.15, 0.08, 1), 0.36, 0,
                        "wood_table_worn_diff_1k.jpg", "wood_table_worn_nor_gl_1k.jpg", "wood_table_worn_rough_1k.jpg",
                        (1.8, 1.8), tint=(0.58, 0.36, 0.22, 1))
    dark_in = make_pbr_mat("ClockInterior", (0.10, 0.06, 0.04, 1), 0.78, 0)
    brass = make_pbr_mat("ClockBrass", (0.88, 0.70, 0.30, 1), 0.20, 0.94)
    dial_mat = make_pbr_mat("ClockDial", (0.95, 0.90, 0.78, 1), 0.42, 0, diff_file="clock_dial_diff.png", uv_scale=(1.0, 1.0))

    # Front of clock faces -Y in Blender -> +Z in Three.js (matching back wall at z=-2.28 facing +Z!)
    # Recessed wooden case with open pendulum cavity so animated pendulum swings cleanly inside!
    make_box("BackPanel", (0.32, 0.03, 0.56), (0, 0.045, 0), mat=dark_in, bevel=0.003)
    make_box("SideL", (0.042, 0.12, 0.56), (-0.15, 0.0, 0), mat=teak, bevel=0.005)
    make_box("SideR", (0.042, 0.12, 0.56), (0.15, 0.0, 0), mat=teak, bevel=0.005)
    make_box("TopBox", (0.34, 0.13, 0.05), (0, 0.0, 0.27), mat=teak, bevel=0.006)
    make_box("BotBox", (0.34, 0.13, 0.05), (0, 0.0, -0.27), mat=teak, bevel=0.006)

    # Carved stepped crown pediment & 3 classic Javanese turned finials on top + lower skirt!
    make_box("CrownTier", (0.38, 0.15, 0.04), (0, -0.005, 0.305), mat=teak, bevel=0.008)
    make_box("CrownArch", (0.22, 0.11, 0.065), (0, -0.01, 0.35), mat=teak, bevel=0.014)
    for fx, fh in [(-0.15, 0.075), (0.0, 0.10), (0.15, 0.075)]:
        make_cyl(f"Finial_{fx}", 0.016, fh, segs=12, loc=(fx, -0.02, 0.34 + fh * 0.45), mat=teak, r2=0.005, bevel=0.002)
    make_box("LowerDrop", (0.24, 0.10, 0.045), (0, -0.01, -0.305), mat=teak, bevel=0.008)

    # Fluted half-column pilasters framing front door
    for sx in (-1, 1):
        make_cyl(f"Pilaster_{sx}", 0.020, 0.52, segs=12, loc=(sx * 0.155, -0.056, 0), mat=teak, bevel=0.003)

    # Upper clockface surround + Spun Brass Bezel + UV-mapped textured Roman/Tick Dial!
    make_box("UpperFacePlate", (0.28, 0.025, 0.26), (0, -0.045, 0.13), mat=teak, bevel=0.004)
    # Circular brass bezel ring (torus-like segmented tube)
    bpts = [Vector((math.cos(2 * math.pi * k / 28) * 0.116, -0.062, 0.13 + math.sin(2 * math.pi * k / 28) * 0.116)) for k in range(29)]
    make_tube_curve("BrassBezel", bpts, radius=0.010, segs=10, mat=brass)

    # Textured Clock Dial Disc facing -Y (Blender) -> +Z (Three.js)
    dmesh = bpy.data.meshes.new("ClockDialDisc")
    dobj = bpy.data.objects.new("ClockDialDisc", dmesh)
    bpy.context.collection.objects.link(dobj)
    bm = bmesh.new()
    segs = 32
    center_v = bm.verts.new((0, -0.060, 0.13))
    ring_v = []
    for i in range(segs):
        a = 2.0 * math.pi * i / float(segs)
        ring_v.append(bm.verts.new((math.cos(a) * 0.112, -0.060, 0.13 + math.sin(a) * 0.112)))
    uv = bm.loops.layers.uv.verify()
    for i in range(segs):
        ni = (i + 1) % segs
        f = bm.faces.new((center_v, ring_v[ni], ring_v[i]))
        for lp in f.loops:
            co = lp.vert.co
            lp[uv].uv = (co.x / 0.224 + 0.5, (co.z - 0.13) / 0.224 + 0.5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(dmesh)
    bm.free()
    set_smooth(dobj)
    dobj.data.materials.append(dial_mat)

    # Lower framed wooden window border around pendulum bay
    make_box("PendBarMid", (0.28, 0.025, 0.028), (0, -0.056, -0.005), mat=teak, bevel=0.003)
    make_box("PendBarBot", (0.28, 0.025, 0.028), (0, -0.056, -0.24), mat=teak, bevel=0.003)

    export_glb("vintage_wall_clock.glb", ground=False, center_xy=False)


# ============================================================
# 4. VINTAGE HANGING ENAMEL DOME LAMP (Lampu Gantung Enamel Klasik)
# ============================================================
def build_vintage_enamel_lamp():
    clear_scene()
    enamel_green = make_pbr_mat("EnamelGreenOut", (0.11, 0.34, 0.21, 1), 0.18, 0.25)
    enamel_white = make_pbr_mat("EnamelWhiteIn", (0.95, 0.93, 0.88, 1), 0.20, 0.05)
    brass = make_pbr_mat("LampBrass", (0.80, 0.62, 0.28, 1), 0.26, 0.88)
    ceramic = make_pbr_mat("PorcelainSocket", (0.94, 0.92, 0.89, 1), 0.16, 0)
    cord_mat = make_pbr_mat("BraidedCord", (0.14, 0.12, 0.10, 1), 0.82, 0)
    bulb_emit = make_pbr_mat("WarmFilamentBulb", (1.0, 0.93, 0.75, 1), 0.10, 0,
                             emission=(1.0, 0.86, 0.56, 1), emission_strength=4.5)

    # Origin at shade center (z=0), cord rises to ceiling at z=+0.62!
    make_cyl("CeilingRose", 0.068, 0.032, segs=20, loc=(0, 0, 0.60), mat=ceramic, r2=0.052, bevel=0.004)
    make_cyl("Cord", 0.006, 0.50, segs=8, loc=(0, 0, 0.34), mat=cord_mat, bevel=0)
    make_cyl("BrassCollar", 0.028, 0.045, segs=16, loc=(0, 0, 0.095), mat=brass, r2=0.022, bevel=0.003)
    make_cyl("PorcelainCap", 0.040, 0.055, segs=18, loc=(0, 0, 0.055), mat=ceramic, r2=0.028, bevel=0.004)

    # Lathe-revolved classic curved vintage bell-flared enamel shade (green top, white glossy underside!)
    smesh = bpy.data.meshes.new("EnamelShade")
    sobj = bpy.data.objects.new("EnamelShade", smesh)
    bpy.context.collection.objects.link(sobj)
    sobj.data.materials.append(enamel_green)
    sobj.data.materials.append(enamel_white)
    bm = bmesh.new()
    # Profile (radius, z) from neck -> flare -> rolled rim -> inner white reflector!
    prof = [
        (0.034, 0.052),
        (0.052, 0.046),
        (0.115, 0.028),
        (0.185, -0.005),
        (0.242, -0.046),
        (0.258, -0.062),
        (0.252, -0.068),  # rolled lip edge
        (0.182, -0.012),
        (0.112, 0.020),
        (0.036, 0.044),
    ]
    segs = 32
    rings = []
    for r, z in prof:
        ring = []
        for j in range(segs):
            a = 2.0 * math.pi * j / float(segs)
            ring.append(bm.verts.new((math.cos(a) * r, math.sin(a) * r, z)))
        rings.append(ring)
    for i in range(len(rings) - 1):
        mat_idx = 0 if i < 6 else 1
        for j in range(segs):
            nj = (j + 1) % segs
            f = bm.faces.new((rings[i][j], rings[i][nj], rings[i + 1][nj], rings[i + 1][j]))
            f.material_index = mat_idx
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(smesh)
    bm.free()
    set_smooth(sobj)

    # Glowing pear-shaped Edison lightbulb inside shade
    make_cyl("BulbNeck", 0.018, 0.032, segs=14, loc=(0, 0, -0.015), mat=brass, bevel=0.002)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=12, radius=0.044, location=(0, 0, -0.056))
    bobj = bpy.context.active_object
    bobj.scale = (0.95, 0.95, 1.18)
    bpy.ops.object.transform_apply(scale=True)
    set_smooth(bobj)
    bobj.data.materials.append(bulb_emit)

    export_glb("vintage_enamel_lamp.glb", ground=False, center_xy=False)


# ============================================================
# 5. SCULPTED DRAPED OVERSIZED OJEK JACKET ON WOODEN HANGER
# ============================================================
def build_ojek_jacket_hanging():
    clear_scene()
    jacket_green = make_pbr_mat("OjekGreenCloth", (0.11, 0.30, 0.20, 1), 0.84, 0,
                                "rough_linen_diff_1k.jpg", "rough_linen_nor_gl_1k.jpg", "rough_linen_rough_1k.jpg",
                                (2.8, 2.8), tint=(0.11, 0.34, 0.20, 1), desaturate_diff=True)
    yoke_black = make_pbr_mat("OjekBlackYoke", (0.11, 0.13, 0.15, 1), 0.78, 0,
                              "rough_linen_diff_1k.jpg", "rough_linen_nor_gl_1k.jpg", None,
                              (2.6, 2.6), tint=(0.14, 0.16, 0.18, 1), desaturate_diff=True)
    stripe_lime = make_pbr_mat("OjekReflectLime", (0.68, 0.88, 0.42, 1), 0.32, 0.18)
    zipper_mat = make_pbr_mat("OjekZipper", (0.72, 0.74, 0.76, 1), 0.32, 0.85)
    wood_hanger = make_pbr_mat("HangerWood", (0.48, 0.30, 0.16, 1), 0.52, 0)

    # Origin at top wall-hook point (0,0,0), hanging downward along -Z, front facing +Y (inward toward room in Three.js -Z!)
    # Wooden hanger hook & arched shoulders
    make_tube_curve("HangerBar", [
        Vector((-0.20, 0, -0.09)),
        Vector((-0.10, 0, -0.05)),
        Vector((0.0, 0, -0.03)),
        Vector((0.10, 0, -0.05)),
        Vector((0.20, 0, -0.09)),
    ], radius=0.011, segs=8, mat=wood_hanger)
    make_tube_curve("HangerHook", [
        Vector((0, 0, -0.03)),
        Vector((0, 0, 0.015)),
        Vector((0, -0.025, 0.025)),
    ], radius=0.004, segs=6, mat=zipper_mat)

    # Sculpted organic draped jacket torso (soft natural cloth folds & gravity weight!)
    jmesh = bpy.data.meshes.new("JacketTorso")
    jobj = bpy.data.objects.new("JacketTorso", jmesh)
    bpy.context.collection.objects.link(jobj)
    jobj.data.materials.append(jacket_green)
    jobj.data.materials.append(yoke_black)
    jobj.data.materials.append(stripe_lime)

    bm = bmesh.new()
    nu, nv = 24, 16
    rings = []
    for iv in range(nv + 1):
        v = iv / float(nv)  # 0=collar/shoulder -> 1=ribbed hem at z=-0.68
        z = -0.05 - v * 0.63
        # Silhouette envelope: narrow at neck -> wide shoulders -> gentle hang -> slightly cinched ribbed waist
        if v < 0.14:
            rx = 0.08 + (v / 0.14) * 0.14
            ry = 0.045 + (v / 0.14) * 0.035
        else:
            rx = 0.22 - 0.015 * math.sin((v - 0.14) * math.pi)
            ry = 0.080 * (1.0 - 0.22 * v)
        ring = []
        for iu in range(nu):
            a = 2.0 * math.pi * iu / float(nu)
            # Soft gravity fabric drapes deepening toward bottom hem
            fold = math.sin(a * 4.0 + 0.5) * 0.012 * v + math.cos(a * 6.0) * 0.006 * v
            x = math.cos(a) * (rx + fold)
            y = math.sin(a) * (ry + fold * 0.6)
            ring.append(bm.verts.new((x, y, z)))
        rings.append(ring)

    uv = bm.loops.layers.uv.verify()
    for iv in range(nv):
        v_mid = (iv + 0.5) / float(nv)
        # Material zones: upper shoulder yoke black, bright reflective chest stripe, deep ojek green lower body!
        if v_mid < 0.28:
            midx = 1
        elif 0.34 < v_mid < 0.43:
            midx = 2
        else:
            midx = 0
        for iu in range(nu):
            niu = (iu + 1) % nu
            f = bm.faces.new((rings[iv][iu], rings[iv][niu], rings[iv + 1][niu], rings[iv + 1][iu]))
            f.material_index = midx
            for lp in f.loops:
                lp[uv].uv = (lp.vert.co.x * 2.5 + 0.5, lp.vert.co.z * 2.0)
    bm.faces.new(rings[0][::-1]).material_index = 1
    bm.faces.new(rings[-1]).material_index = 0
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(jmesh)
    bm.free()
    set_smooth(jobj)

    # Stand-up black windbreaker collar, vertical center front zipper strip & 2 stitched hip patch pockets!
    make_cyl("CollarRing", 0.085, 0.065, segs=18, loc=(0, 0.005, -0.04), mat=yoke_black, r2=0.078, bevel=0.006)
    make_box("CenterZipper", (0.014, 0.018, 0.60), (0, 0.074, -0.36), mat=zipper_mat, bevel=0.003)
    for sx in (-1, 1):
        make_box(f"Pocket_{sx}", (0.105, 0.018, 0.115), (sx * 0.105, 0.068, -0.52), rot=(0, 0, sx * 0.04), mat=jacket_green, bevel=0.005)
        make_box(f"PocketFlap_{sx}", (0.110, 0.022, 0.025), (sx * 0.105, 0.072, -0.465), mat=yoke_black, bevel=0.004)
        # Soft drooping curved oversized sleeves
        make_tube_curve(f"Sleeve_{sx}", [
            Vector((sx * 0.20, 0.0, -0.14)),
            Vector((sx * 0.25, 0.01, -0.32)),
            Vector((sx * 0.24, 0.015, -0.52)),
            Vector((sx * 0.22, 0.01, -0.66)),
        ], radius=0.056, segs=12, mat=jacket_green, r_end=0.044)
        # Black cuff trim
        make_cyl(f"Cuff_{sx}", 0.046, 0.042, segs=12, loc=(sx * 0.22, 0.01, -0.67), mat=yoke_black, bevel=0.004)

    export_glb("ojek_jacket_hanging.glb", ground=False, center_xy=False)


# ============================================================
# 6. UPGRADED ENAMEL TABLEWARE (Blirik Teapot + Fluted Kerupuk Jar + Kecap Bottle!)
# ============================================================
def build_upgraded_enamel_tableware():
    clear_scene()
    blirik = make_pbr_mat("BlirikEnamel", (1, 1, 1, 1), 0.20, 0.25,
                          diff_file="enamel_blirik_diff.png", rough_file="enamel_blirik_rough.png", uv_scale=(1.5, 1.0))
    enamel_rim = make_pbr_mat("EnamelDarkRim", (0.07, 0.14, 0.10, 1), 0.22, 0.35)
    glass_jar = make_pbr_mat("KerupukGlass", (0.90, 0.95, 0.94, 1), 0.08, 0.05, transmission=0.68, alpha=0.55)
    red_lid = make_pbr_mat("RedPlasticLid", (0.76, 0.16, 0.14, 1), 0.32, 0.05)
    kerupuk_mat = make_pbr_mat("KerupukCrisp", (0.94, 0.86, 0.68, 1), 0.78, 0)
    kecap_glass = make_pbr_mat("KecapDarkGlass", (0.10, 0.04, 0.02, 1), 0.12, 0.12)
    kecap_label = make_pbr_mat("KecapLabel", (0.86, 0.72, 0.32, 1), 0.45, 0)
    brass = make_pbr_mat("TeapotBrass", (0.82, 0.65, 0.28, 1), 0.25, 0.88)

    # A. Vintage Indonesian Blirik Enamel Teapot (Teko Blirik) at x=-0.16
    tx, ty = -0.16, 0.0
    make_cyl("TeapotBody", 0.078, 0.155, segs=24, loc=(tx, ty, 0.078), mat=blirik, r2=0.062, bevel=0.008, cyl_uv=True)
    make_cyl("TeapotRim", 0.064, 0.012, segs=24, loc=(tx, ty, 0.156), mat=enamel_rim, bevel=0.002)
    make_cyl("TeapotLid", 0.060, 0.026, segs=22, loc=(tx, ty, 0.168), mat=blirik, r2=0.024, bevel=0.004, cyl_uv=True)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=8, radius=0.012, location=(tx, ty, 0.188))
    kb = bpy.context.active_object
    set_smooth(kb)
    kb.data.materials.append(brass)
    # Curved S-spout
    make_tube_curve("TeapotSpout", [
        Vector((tx + 0.066, ty, 0.055)),
        Vector((tx + 0.105, ty, 0.088)),
        Vector((tx + 0.124, ty, 0.145)),
        Vector((tx + 0.136, ty, 0.162)),
    ], radius=0.016, segs=10, mat=blirik, r_end=0.009)
    # Curved ergonomic D-handle
    make_tube_curve("TeapotHandle", [
        Vector((tx - 0.062, ty, 0.138)),
        Vector((tx - 0.115, ty, 0.132)),
        Vector((tx - 0.120, ty, 0.078)),
        Vector((tx - 0.074, ty, 0.042)),
    ], radius=0.009, segs=8, mat=enamel_rim)

    # B. Ribbed Glass Kerupuk Jar (Toples Kerupuk) at x=+0.05
    jx, jy = 0.05, 0.03
    make_cyl("JarBody", 0.066, 0.175, segs=22, loc=(jx, jy, 0.088), mat=glass_jar, bevel=0.008)
    make_cyl("JarLid", 0.069, 0.028, segs=22, loc=(jx, jy, 0.186), mat=red_lid, bevel=0.005)
    # 4 Crispy wavy kerupuk putih stacked inside!
    for k in range(4):
        make_cyl(f"Kerupuk_{k}", 0.048, 0.022, segs=14, loc=(jx + (k % 2 - 0.5) * 0.012, jy, 0.032 + k * 0.036),
                 rot=(0.14 * (k % 2 - 0.5), 0.12, k * 0.8), mat=kerupuk_mat, bevel=0.006)

    # C. Indonesian Kecap Manis Bottle at x=+0.19
    kx, ky = 0.19, -0.02
    make_cyl("KecapBase", 0.029, 0.135, segs=18, loc=(kx, ky, 0.068), mat=kecap_glass, bevel=0.005)
    make_cyl("KecapShoulder", 0.029, 0.042, segs=18, loc=(kx, ky, 0.155), mat=kecap_glass, r2=0.013, bevel=0.004)
    make_cyl("KecapNeck", 0.013, 0.055, segs=14, loc=(kx, ky, 0.200), mat=kecap_glass, bevel=0.002)
    make_cyl("KecapCap", 0.015, 0.022, segs=14, loc=(kx, ky, 0.232), mat=red_lid, bevel=0.003)
    make_cyl("KecapLabelWrap", 0.0305, 0.062, segs=18, loc=(kx, ky, 0.072), mat=kecap_label, bevel=0)

    export_glb("enamel_tableware.glb", ground=True, center_xy=True)


if __name__ == "__main__":
    print("=== BUILDING DETAILED PBR INTERIOR ARCHITECTURE & PROPS ===")
    build_home_door_leaf()
    build_home_window_krepyak()
    build_vintage_wall_clock()
    build_vintage_enamel_lamp()
    build_ojek_jacket_hanging()
    build_upgraded_enamel_tableware()
    print("=== ALL DETAILED INTERIOR GLBs EXPORTED ===")
