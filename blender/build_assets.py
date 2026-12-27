import bpy
import bmesh
import math
import os
from mathutils import Vector, Euler, Matrix

PROJECT_ROOT = r"c:\Users\lutfi\Downloads\try"
TEX_DIR = os.path.join(PROJECT_ROOT, "public", "textures")
OUT_DIR = os.path.join(PROJECT_ROOT, "public", "models")
RAW_MODELS_DIR = os.path.join(PROJECT_ROOT, "assets", "models")

os.makedirs(OUT_DIR, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def get_principled(mat):
    mat.use_nodes = True
    return next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")


def make_pbr_mat(name, base_color=(0.8, 0.8, 0.8, 1.0), roughness=0.5, metallic=0.0,
                 diff_file=None, nor_file=None, rough_file=None, uv_scale=(1.0, 1.0),
                 tint=None, emission=None, emission_strength=0.0, transmission=0.0, ior=1.45):
    mat = bpy.data.materials.new(name=name)
    bsdf = get_principled(mat)
    nodes = mat.node_tree.nodes
    links = mat.node_tree.links

    bsdf.inputs["Base Color"].default_value = base_color
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if "IOR" in bsdf.inputs:
        bsdf.inputs["IOR"].default_value = ior
    if transmission > 0 and "Transmission Weight" in bsdf.inputs:
        bsdf.inputs["Transmission Weight"].default_value = transmission
    if emission is not None and "Emission Color" in bsdf.inputs:
        bsdf.inputs["Emission Color"].default_value = emission
        bsdf.inputs["Emission Strength"].default_value = emission_strength

    mapping = None
    if diff_file or nor_file or rough_file:
        tex_coord = nodes.new("ShaderNodeTexCoord")
        mapping = nodes.new("ShaderNodeMapping")
        mapping.inputs["Scale"].default_value = (uv_scale[0], uv_scale[1], 1.0)
        links.new(tex_coord.outputs["UV"], mapping.inputs["Vector"])

    def load_tex(fname, colorspace="sRGB"):
        path = os.path.join(TEX_DIR, fname)
        if not os.path.exists(path):
            return None
        img = bpy.data.images.load(path, check_existing=True)
        img.colorspace_settings.name = colorspace
        tex = nodes.new("ShaderNodeTexImage")
        tex.image = img
        if mapping:
            links.new(mapping.outputs["Vector"], tex.inputs["Vector"])
        return tex

    if diff_file:
        t = load_tex(diff_file, "sRGB")
        if t:
            if tint is not None:
                mix = nodes.new("ShaderNodeMix")
                mix.data_type = "RGBA"
                mix.blend_type = "MULTIPLY"
                mix.inputs["Factor"].default_value = 0.75
                mix.inputs[7].default_value = tint
                links.new(t.outputs["Color"], mix.inputs[6])
                links.new(mix.outputs[2], bsdf.inputs["Base Color"])
            else:
                links.new(t.outputs["Color"], bsdf.inputs["Base Color"])

    if rough_file:
        t = load_tex(rough_file, "Non-Color")
        if t:
            links.new(t.outputs["Color"], bsdf.inputs["Roughness"])

    if nor_file:
        t = load_tex(nor_file, "Non-Color")
        if t:
            nmap = nodes.new("ShaderNodeNormalMap")
            nmap.inputs["Strength"].default_value = 0.75
            links.new(t.outputs["Color"], nmap.inputs["Color"])
            links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])

    return mat


def set_smooth(obj):
    if obj.type == "MESH" and obj.data:
        mesh = obj.data
        mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
        mesh.update()


def add_box_uv(obj, scale=1.0):
    if obj.type != "MESH":
        return
    mesh = obj.data
    bm = bmesh.new()
    bm.from_mesh(mesh)
    uv_layer = bm.loops.layers.uv.verify()
    for f in bm.faces:
        n = f.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in f.loops:
            co = loop.vert.co
            if az >= ax and az >= ay:
                u, v = co.x * scale, co.y * scale
            elif ax >= ay and ax >= az:
                u, v = co.y * scale, co.z * scale
            else:
                u, v = co.x * scale, co.z * scale
            loop[uv_layer].uv = (u, v)
    bm.to_mesh(mesh)
    bm.free()


def add_bevel(obj, width=0.008, segments=2):
    mod = obj.modifiers.new(name="Bevel", type="BEVEL")
    mod.width = width
    mod.segments = segments
    mod.limit_method = "ANGLE"
    mod.angle_limit = math.radians(32)


def make_box(name, size, loc=(0, 0, 0), rot=(0, 0, 0), mat=None, bevel=0.006, uv_scale=1.5):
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
        add_bevel(obj, width=bevel, segments=2)
    add_box_uv(obj, scale=uv_scale)
    set_smooth(obj)
    if mat:
        obj.data.materials.append(mat)
    return obj


def make_cyl(name, radius, depth, segs=24, loc=(0, 0, 0), rot=(0, 0, 0),
             mat=None, radius2=None, bevel=0.004, uv_scale=2.0):
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    bm = bmesh.new()
    r2 = radius if radius2 is None else radius2
    bmesh.ops.create_cone(
        bm, cap_ends=True, cap_tris=False, segments=segs,
        radius1=radius, radius2=r2, depth=depth
    )
    bm.to_mesh(mesh)
    bm.free()
    obj.location = loc
    obj.rotation_euler = rot
    if bevel > 0:
        add_bevel(obj, width=bevel, segments=2)
    add_box_uv(obj, scale=uv_scale)
    set_smooth(obj)
    if mat:
        obj.data.materials.append(mat)
    return obj


def make_lathe(name, profile_rz, segs=32, loc=(0, 0, 0), rot=(0, 0, 0),
               mat=None, close_bottom=True, close_top=True, uv_scale=1.0):
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    bm = bmesh.new()
    rings = []
    for r, z in profile_rz:
        if r < 1e-4:
            v = bm.verts.new((0.0, 0.0, z))
            rings.append([v])
        else:
            ring = []
            for i in range(segs):
                ang = (2.0 * math.pi * i) / segs
                ring.append(bm.verts.new((r * math.cos(ang), r * math.sin(ang), z)))
            rings.append(ring)

    for k in range(len(rings) - 1):
        r0, r1 = rings[k], rings[k + 1]
        if len(r0) == 1 and len(r1) == segs:
            for i in range(segs):
                bm.faces.new((r0[0], r1[(i + 1) % segs], r1[i]))
        elif len(r0) == segs and len(r1) == 1:
            for i in range(segs):
                bm.faces.new((r0[i], r0[(i + 1) % segs], r1[0]))
        elif len(r0) == segs and len(r1) == segs:
            for i in range(segs):
                ni = (i + 1) % segs
                bm.faces.new((r0[i], r0[ni], r1[ni], r1[i]))

    if close_bottom and len(rings[0]) == segs:
        bm.faces.new(list(reversed(rings[0])))
    if close_top and len(rings[-1]) == segs:
        bm.faces.new(rings[-1])

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()

    obj.location = loc
    obj.rotation_euler = rot
    # Cylindrical UVs
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    uv_layer = bm.loops.layers.uv.verify()
    for f in bm.faces:
        for loop in f.loops:
            co = loop.vert.co
            ang = (math.atan2(co.y, co.x) / (2.0 * math.pi)) + 0.5
            loop[uv_layer].uv = (ang * uv_scale * 2.0, co.z * uv_scale * 3.0)
    bm.to_mesh(obj.data)
    bm.free()

    set_smooth(obj)
    if mat:
        obj.data.materials.append(mat)
    return obj


def make_tube(name, points, radius=0.012, segs=12, mat=None, closed=False):
    curve_data = bpy.data.curves.new(name + "_curve", type="CURVE")
    curve_data.dimensions = "3D"
    curve_data.bevel_depth = radius
    curve_data.bevel_resolution = max(2, segs // 4)
    curve_data.use_fill_caps = not closed
    spline = curve_data.splines.new("POLY")
    spline.points.add(len(points) - 1)
    for i, pt in enumerate(points):
        spline.points[i].co = (pt[0], pt[1], pt[2], 1.0)
    spline.use_cyclic_u = closed
    obj = bpy.data.objects.new(name, curve_data)
    bpy.context.collection.objects.link(obj)
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.convert(target="MESH")
    obj = bpy.context.active_object
    obj.select_set(False)
    add_box_uv(obj, scale=2.0)
    set_smooth(obj)
    if mat:
        obj.data.materials.append(mat)
    return obj


def world_bbox(objs):
    depsgraph = bpy.context.evaluated_depsgraph_get()
    mins = Vector((1e9, 1e9, 1e9))
    maxs = Vector((-1e9, -1e9, -1e9))
    for obj in objs:
        if obj.type != "MESH":
            continue
        eo = obj.evaluated_get(depsgraph)
        mesh = eo.to_mesh()
        mat = obj.matrix_world
        for v in mesh.vertices:
            w = mat @ v.co
            mins.x = min(mins.x, w.x)
            mins.y = min(mins.y, w.y)
            mins.z = min(mins.z, w.z)
            maxs.x = max(maxs.x, w.x)
            maxs.y = max(maxs.y, w.y)
            maxs.z = max(maxs.z, w.z)
        eo.to_mesh_clear()
    return mins, maxs


def ground_and_export(filename, center_xy=True):
    objs = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    if not objs:
        return
    mins, maxs = world_bbox(objs)
    cx = (mins.x + maxs.x) * 0.5 if center_xy else 0.0
    cy = (mins.y + maxs.y) * 0.5 if center_xy else 0.0
    dz = -mins.z
    for o in bpy.context.scene.objects:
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
        export_jpeg_quality=82,
    )
    mins2, maxs2 = world_bbox(objs)
    sz = maxs2 - mins2
    print(f"[EXPORTED] {filename}: size=({sz.x:.3f}, {sz.y:.3f}, {sz.z:.3f}) m, tris~{sum(len(o.data.polygons) for o in objs)}")


# ============================================================
# 1. DINING TABLE (Indonesian Teak Table - Meja Makan)
# ============================================================
def build_dining_table():
    clear_scene()
    wood_top = make_pbr_mat(
        "TeakTop", (0.45, 0.27, 0.14, 1.0), 0.42, 0.0,
        diff_file="wood_table_worn_diff_1k.jpg",
        nor_file="wood_table_worn_nor_gl_1k.jpg",
        rough_file="wood_table_worn_rough_1k.jpg",
        uv_scale=(1.2, 1.2), tint=(0.88, 0.68, 0.50, 1.0)
    )
    wood_frame = make_pbr_mat(
        "TeakFrame", (0.34, 0.19, 0.09, 1.0), 0.48, 0.0,
        diff_file="oak_wood_planks_diff_1k.jpg",
        nor_file="oak_wood_planks_nor_gl_1k.jpg",
        rough_file="oak_wood_planks_rough_1k.jpg",
        uv_scale=(1.5, 1.5), tint=(0.72, 0.52, 0.36, 1.0)
    )
    brass = make_pbr_mat("BrassCorner", (0.78, 0.60, 0.28, 1.0), 0.30, 0.85)
    runner = make_pbr_mat("TableRunner", (0.76, 0.67, 0.54, 1.0), 0.85, 0.0)

    # 5 individual beveled tabletop planks for realistic detail
    W, D, H = 1.46, 0.88, 0.75
    plank_d = D / 5.0 - 0.003
    for i in range(5):
        y = -D / 2.0 + (i + 0.5) * (D / 5.0)
        make_box(f"Plank_{i}", (W, plank_d, 0.036), (0, y, H - 0.018), mat=wood_top, bevel=0.005, uv_scale=0.9)

    # Apron rails under tabletop
    ap_h = 0.075
    ap_z = H - 0.036 - ap_h / 2.0
    make_box("Apron_F", (W - 0.14, 0.028, ap_h), (0, -D / 2 + 0.07, ap_z), mat=wood_frame, bevel=0.004)
    make_box("Apron_B", (W - 0.14, 0.028, ap_h), (0, D / 2 - 0.07, ap_z), mat=wood_frame, bevel=0.004)
    make_box("Apron_L", (0.028, D - 0.14, ap_h), (-W / 2 + 0.07, 0, ap_z), mat=wood_frame, bevel=0.004)
    make_box("Apron_R", (0.028, D - 0.14, ap_h), (W / 2 - 0.07, 0, ap_z), mat=wood_frame, bevel=0.004)

    # 4 tapered chamfered legs with brass foot ferrules
    leg_h = H - 0.036
    for sx in (-1, 1):
        for sy in (-1, 1):
            lx = sx * (W / 2 - 0.075)
            ly = sy * (D / 2 - 0.075)
            make_cyl(f"Leg_{sx}_{sy}", 0.026, leg_h, segs=8, loc=(lx, ly, leg_h / 2),
                     rot=(0, 0, math.pi / 8), mat=wood_frame, radius2=0.034, bevel=0.003)
            make_cyl(f"Ferrule_{sx}_{sy}", 0.028, 0.045, segs=12, loc=(lx, ly, 0.0225),
                     mat=brass, radius2=0.029, bevel=0.002)
            make_box(f"Bracket_{sx}_{sy}", (0.04, 0.04, 0.03),
                     (lx - sx * 0.025, ly - sy * 0.025, ap_z), mat=brass, bevel=0.002)

    # Lower H-stretcher bars
    make_box("Stretch_L", (0.028, D - 0.15, 0.032), (-W / 2 + 0.075, 0, 0.19), mat=wood_frame, bevel=0.004)
    make_box("Stretch_R", (0.028, D - 0.15, 0.032), (W / 2 - 0.075, 0, 0.19), mat=wood_frame, bevel=0.004)
    make_box("Stretch_Mid", (W - 0.15, 0.032, 0.028), (0, 0, 0.19), mat=wood_frame, bevel=0.004)

    # Woven cloth table runner draped slightly over ends
    make_box("Runner_Top", (W + 0.01, 0.30, 0.006), (0, 0, H + 0.003), mat=runner, bevel=0.002)
    make_box("Runner_DropL", (0.007, 0.30, 0.13), (-W / 2 - 0.003, 0, H - 0.062), mat=runner, bevel=0.002)
    make_box("Runner_DropR", (0.007, 0.30, 0.13), (W / 2 + 0.003, 0, H - 0.062), mat=runner, bevel=0.002)

    ground_and_export("dining_table.glb")


# ============================================================
# 2. DINING CHAIR (Kursi Kayu Jati Slatted)
# ============================================================
def build_dining_chair():
    clear_scene()
    wood = make_pbr_mat(
        "ChairWood", (0.38, 0.22, 0.11, 1.0), 0.44, 0.0,
        diff_file="oak_wood_planks_diff_1k.jpg",
        nor_file="oak_wood_planks_nor_gl_1k.jpg",
        rough_file="oak_wood_planks_rough_1k.jpg",
        uv_scale=(1.6, 1.6), tint=(0.78, 0.56, 0.38, 1.0)
    )
    cushion = make_pbr_mat("SeatPad", (0.52, 0.36, 0.24, 1.0), 0.82, 0.0)

    SW, SD, SH = 0.44, 0.43, 0.45
    # Front legs
    for sx in (-1, 1):
        make_box(f"FLeg_{sx}", (0.038, 0.038, SH), (sx * (SW / 2 - 0.022), -SD / 2 + 0.022, SH / 2), mat=wood, bevel=0.005)
    # Back posts (continuous up to backrest, slightly angled back)
    for sx in (-1, 1):
        make_box(f"BLeg_{sx}", (0.038, 0.040, SH), (sx * (SW / 2 - 0.022), SD / 2 - 0.022, SH / 2), mat=wood, bevel=0.005)
        make_box(f"BStile_{sx}", (0.036, 0.036, 0.44), (sx * (SW / 2 - 0.022), SD / 2 - 0.005, SH + 0.21),
                 rot=(-0.09, 0, 0), mat=wood, bevel=0.005)

    # Seat apron & recessed planks
    make_box("SeatBase", (SW, SD, 0.034), (0, 0, SH), mat=wood, bevel=0.006)
    make_box("SeatPadMesh", (SW - 0.05, SD - 0.05, 0.022), (0, -0.008, SH + 0.022), mat=cushion, bevel=0.009)

    # Stretchers
    make_box("Str_F", (SW - 0.05, 0.024, 0.026), (0, -SD / 2 + 0.022, 0.16), mat=wood, bevel=0.003)
    make_box("Str_B", (SW - 0.05, 0.024, 0.026), (0, SD / 2 - 0.022, 0.18), mat=wood, bevel=0.003)
    for sx in (-1, 1):
        make_box(f"Str_S_{sx}", (0.024, SD - 0.05, 0.026), (sx * (SW / 2 - 0.022), 0, 0.17), mat=wood, bevel=0.003)

    # Backrest top crest rail + lower rail + 4 vertical slats
    make_box("CrestRail", (SW - 0.02, 0.030, 0.072), (0, SD / 2 + 0.015, SH + 0.405),
             rot=(-0.09, 0, 0), mat=wood, bevel=0.007)
    make_box("LowRail", (SW - 0.06, 0.026, 0.038), (0, SD / 2 - 0.008, SH + 0.115),
             rot=(-0.09, 0, 0), mat=wood, bevel=0.004)
    for i in range(4):
        sx = -0.125 + i * 0.083
        make_box(f"Slat_{i}", (0.034, 0.016, 0.27), (sx, SD / 2 + 0.003, SH + 0.26),
                 rot=(-0.09, 0, 0), mat=wood, bevel=0.003)

    ground_and_export("dining_chair.glb")


# ============================================================
# 3. CERAMIC PLATE (Piring Keramik Klasik)
# ============================================================
def build_plate():
    clear_scene()
    porcelain = make_pbr_mat("PorcelainWhite", (0.94, 0.92, 0.88, 1.0), 0.14, 0.0)
    rim_blue = make_pbr_mat("PorcelainBlueRim", (0.14, 0.27, 0.50, 1.0), 0.16, 0.0)

    profile = [
        (0.0, 0.002),
        (0.062, 0.002),
        (0.068, 0.0),
        (0.074, 0.0),
        (0.078, 0.006),
        (0.112, 0.016),
        (0.132, 0.024),
        (0.135, 0.028),
        (0.128, 0.029),
        (0.105, 0.020),
        (0.065, 0.008),
        (0.0, 0.008),
    ]
    make_lathe("PlateBody", profile, segs=40, mat=porcelain)
    # Decorative blue rim stripe
    rim_prof = [(0.118, 0.0255), (0.128, 0.0288), (0.129, 0.0295), (0.117, 0.0262)]
    make_lathe("PlateBlueBand", rim_prof, segs=40, mat=rim_blue, close_bottom=False, close_top=False)
    ground_and_export("plate_ceramic.glb")


# ============================================================
# 4. FRIED CHICKEN DRUMSTICK (Paha Ayam Goreng)
# ============================================================
def build_fried_chicken():
    clear_scene()
    crust = make_pbr_mat("CrispyChicken", (0.68, 0.34, 0.10, 1.0), 0.42, 0.0)
    crust_dark = make_pbr_mat("CrispyBits", (0.48, 0.20, 0.05, 1.0), 0.50, 0.0)
    bone = make_pbr_mat("ChickenBone", (0.88, 0.83, 0.72, 1.0), 0.55, 0.0)

    # Drumstick meat profile along Z then rotate onto X
    meat_prof = [
        (0.0, -0.055),
        (0.018, -0.052),
        (0.032, -0.038),
        (0.036, -0.015),
        (0.032, 0.012),
        (0.021, 0.034),
        (0.012, 0.048),
        (0.009, 0.055),
    ]
    meat = make_lathe("ChickenMeat", meat_prof, segs=24, mat=crust, rot=(0, math.pi / 2, 0))
    # Organic crispy bumps on meat vertices
    bm = bmesh.new()
    bm.from_mesh(meat.data)
    for v in bm.verts:
        p = v.co
        bump = (
            math.sin(p.x * 95.0) * math.cos(p.y * 85.0) * 0.0022
            + math.sin(p.z * 110.0 + p.x * 60.0) * 0.0018
        )
        v.co += v.normal * bump
        v.co.y *= 0.88  # slightly flatter where it rests
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(meat.data)
    bm.free()
    set_smooth(meat)

    # Protruding bone stem & twin knuckle condyles
    make_cyl("BoneStem", 0.0065, 0.038, segs=12, loc=(0.068, 0, 0), rot=(0, math.pi / 2, 0), mat=bone, radius2=0.0075, bevel=0.001)
    for sy in (-0.006, 0.006):
        mesh = bpy.data.meshes.new(f"Knuckle_{sy}")
        obj = bpy.data.objects.new(f"Knuckle_{sy}", mesh)
        bpy.context.collection.objects.link(obj)
        bm = bmesh.new()
        bmesh.ops.create_uvsphere(bm, u_segments=12, v_segments=8, radius=0.0085)
        bm.to_mesh(mesh)
        bm.free()
        obj.location = (0.087, sy, 0.0)
        set_smooth(obj)
        obj.data.materials.append(bone)

    # Extra crispy fried skin ridges
    for i, (px, py, pz, r) in enumerate([
        (-0.02, 0.022, 0.022, 0.011),
        (0.005, -0.020, 0.024, 0.010),
        (-0.035, -0.012, 0.016, 0.012),
        (0.018, 0.014, 0.018, 0.009),
    ]):
        mesh = bpy.data.meshes.new(f"Crisp_{i}")
        obj = bpy.data.objects.new(f"Crisp_{i}", mesh)
        bpy.context.collection.objects.link(obj)
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=2, radius=r)
        bm.to_mesh(mesh)
        bm.free()
        obj.location = (px, py, pz)
        obj.scale = (1.3, 0.9, 0.65)
        set_smooth(obj)
        obj.data.materials.append(crust_dark if i % 2 == 0 else crust)

    ground_and_export("fried_chicken.glb")


# ============================================================
# 5. TUDUNG SAJI (Woven Bamboo Dome Food Cover)
# ============================================================
def build_tudung_saji():
    clear_scene()
    wicker = make_pbr_mat(
        "TudungWicker", (0.76, 0.59, 0.34, 1.0), 0.72, 0.0,
        diff_file="wicker_diff_1k.jpg",
        nor_file="wicker_nor_gl_1k.jpg",
        rough_file="wicker_rough_1k.jpg",
        uv_scale=(2.5, 2.5), tint=(0.95, 0.80, 0.56, 1.0)
    )
    rim_wood = make_pbr_mat("TudungRim", (0.48, 0.31, 0.14, 1.0), 0.62, 0.0)
    red_band = make_pbr_mat("TudungAccent", (0.58, 0.20, 0.14, 1.0), 0.68, 0.0)

    # Smooth bell dome profile
    prof = []
    steps = 16
    R_max, H_max = 0.225, 0.215
    for i in range(steps + 1):
        t = i / steps
        ang = t * (math.pi * 0.5)
        r = R_max * math.cos(ang * 0.96)
        z = H_max * math.sin(ang)
        prof.append((max(r, 0.008), z))
    prof.append((0.0, H_max + 0.004))

    dome = make_lathe("TudungDome", prof, segs=36, mat=wicker, close_bottom=False, close_top=True, uv_scale=1.6)
    sol = dome.modifiers.new("Solidify", type="SOLIDIFY")
    sol.thickness = 0.006

    # Braided bottom bamboo hoop
    pts = [(R_max * math.cos(2 * math.pi * i / 36), R_max * math.sin(2 * math.pi * i / 36), 0.009) for i in range(36)]
    make_tube("BottomHoop", pts, radius=0.010, segs=10, mat=rim_wood, closed=True)

    # Traditional woven decorative band around mid-height
    r_mid = R_max * 0.82
    pts_mid = [(r_mid * math.cos(2 * math.pi * i / 36), r_mid * math.sin(2 * math.pi * i / 36), 0.125) for i in range(36)]
    make_tube("AccentBand", pts_mid, radius=0.0045, segs=8, mat=red_band, closed=True)

    # Top lifting arch handle
    handle_pts = []
    for i in range(13):
        a = -math.pi * 0.1 + (math.pi * 1.2) * (i / 12)
        handle_pts.append((0.036 * math.cos(a), 0.0, H_max - 0.005 + 0.040 * math.sin(a)))
    make_tube("TopHandle", handle_pts, radius=0.007, segs=10, mat=rim_wood, closed=False)

    ground_and_export("tudung_saji.glb")


# ============================================================
# 6. BUKU YASIN (Memorial Prayer Book - Mengenang Bagas)
# ============================================================
def build_buku_yasin():
    clear_scene()
    cover = make_pbr_mat("YasinGreen", (0.07, 0.25, 0.16, 1.0), 0.58, 0.05)
    gold = make_pbr_mat("YasinGold", (0.86, 0.69, 0.28, 1.0), 0.28, 0.85)
    pages = make_pbr_mat("YasinPages", (0.93, 0.89, 0.79, 1.0), 0.82, 0.0)
    ribbon = make_pbr_mat("YasinRibbon", (0.68, 0.14, 0.14, 1.0), 0.45, 0.0)

    W, L, T = 0.135, 0.185, 0.022
    # Bottom board, page block, top board, spine
    make_box("CoverBot", (W, L, 0.003), (0, 0, 0.0015), mat=cover, bevel=0.001)
    make_box("PageBlock", (W - 0.008, L - 0.008, T - 0.006), (0.002, 0, T / 2), mat=pages, bevel=0.0005)
    make_box("CoverTop", (W, L, 0.0035), (0, 0, T - 0.00175), mat=cover, bevel=0.0012)
    make_cyl("Spine", T / 2 + 0.001, L, segs=16, loc=(-W / 2 + 0.001, 0, T / 2), rot=(math.pi / 2, 0, 0), mat=cover, bevel=0.0)

    # Gold ornamental frame border on top cover
    z_top = T + 0.0008
    make_box("Border_T", (W - 0.024, 0.004, 0.0015), (0.002, L / 2 - 0.014, z_top), mat=gold, bevel=0.0004)
    make_box("Border_B", (W - 0.024, 0.004, 0.0015), (0.002, -L / 2 + 0.014, z_top), mat=gold, bevel=0.0004)
    make_box("Border_L", (0.004, L - 0.028, 0.0015), (-W / 2 + 0.014, 0, z_top), mat=gold, bevel=0.0004)
    make_box("Border_R", (0.004, L - 0.028, 0.0015), (W / 2 - 0.010, 0, z_top), mat=gold, bevel=0.0004)
    # Central ornamental gold medallion plaque
    make_box("GoldCartouche", (0.078, 0.056, 0.0015), (0.002, 0.012, z_top), mat=gold, bevel=0.001)
    # Corner brass tips
    for sx in (-1, 1):
        for sy in (-1, 1):
            make_box(f"Corner_{sx}_{sy}", (0.014, 0.014, 0.004),
                     (sx * (W / 2 - 0.007), sy * (L / 2 - 0.007), T - 0.001), mat=gold, bevel=0.0008)
    # Satin ribbon bookmark peeking out bottom
    make_box("Ribbon", (0.008, 0.048, 0.0012), (0.012, -L / 2 - 0.016, T * 0.45), rot=(0.06, 0, 0.14), mat=ribbon, bevel=0.0)

    ground_and_export("buku_yasin.glb")


# ============================================================
# 7. PAYUNG HIJAU PUDAR (Open & Closed Faded Green Umbrella)
# ============================================================
def build_umbrellas():
    # --- OPEN UMBRELLA ---
    clear_scene()
    canopy_mat = make_pbr_mat("FadedGreenCanopy", (0.36, 0.49, 0.39, 1.0), 0.72, 0.0)
    wood_handle = make_pbr_mat("UmbrellaWood", (0.36, 0.21, 0.10, 1.0), 0.38, 0.0)
    metal = make_pbr_mat("UmbrellaSteel", (0.28, 0.29, 0.31, 1.0), 0.35, 0.85)
    brass = make_pbr_mat("UmbrellaBrass", (0.76, 0.61, 0.30, 1.0), 0.28, 0.88)

    # 8-rib scalloped dome canopy
    mesh = bpy.data.meshes.new("Canopy")
    obj = bpy.data.objects.new("Canopy", mesh)
    bpy.context.collection.objects.link(obj)
    bm = bmesh.new()
    n_ribs = 8
    sub_per_rib = 4
    total_segs = n_ribs * sub_per_rib
    rings = []
    top_z = 0.82
    apex = bm.verts.new((0, 0, top_z))
    for k in range(1, 7):
        t = k / 6.0
        r_base = 0.50 * t
        z_base = top_z - 0.24 * (t ** 1.65)
        ring = []
        for i in range(total_segs):
            ang = 2.0 * math.pi * i / total_segs
            # Slight concave scallop between ribs
            rib_phase = abs(((i % sub_per_rib) / sub_per_rib) - 0.5) * 2.0
            sag = (1.0 - rib_phase) * 0.018 * (t ** 1.5)
            r = r_base - sag * 0.6
            z = z_base + sag * 0.7
            ring.append(bm.verts.new((r * math.cos(ang), r * math.sin(ang), z)))
        rings.append(ring)

    for i in range(total_segs):
        bm.faces.new((apex, rings[0][i], rings[0][(i + 1) % total_segs]))
    for k in range(len(rings) - 1):
        for i in range(total_segs):
            ni = (i + 1) % total_segs
            bm.faces.new((rings[k][i], rings[k + 1][i], rings[k + 1][ni], rings[k][ni]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    sol = obj.modifiers.new("Solidify", type="SOLIDIFY")
    sol.thickness = 0.004
    add_box_uv(obj, scale=2.0)
    set_smooth(obj)
    obj.data.materials.append(canopy_mat)

    # 8 interior ribs + central shaft + finial + curved J-handle
    make_cyl("Shaft", 0.0065, 0.76, segs=12, loc=(0, 0, 0.46), mat=metal, bevel=0.0)
    make_cyl("Finial", 0.007, 0.075, segs=12, loc=(0, 0, top_z + 0.036), mat=brass, radius2=0.0025, bevel=0.0)
    make_cyl("Runner", 0.013, 0.04, segs=12, loc=(0, 0, 0.58), mat=brass, bevel=0.002)
    for r_i in range(n_ribs):
        ang = 2.0 * math.pi * r_i / n_ribs
        pts = [(0, 0, 0.59), (0.28 * math.cos(ang), 0.28 * math.sin(ang), 0.72),
               (0.49 * math.cos(ang), 0.49 * math.sin(ang), top_z - 0.24)]
        make_tube(f"Rib_{r_i}", pts, radius=0.0028, segs=6, mat=metal)

    j_pts = [(0, 0, 0.14), (0, 0, 0.055)]
    for i in range(1, 11):
        a = math.pi + math.pi * (i / 10)
        j_pts.append((0.042 + 0.042 * math.cos(a), 0, 0.055 + 0.042 * math.sin(a)))
    j_pts.append((0.084, 0, 0.095))
    make_tube("JHandle", j_pts, radius=0.011, segs=10, mat=wood_handle)
    ground_and_export("umbrella_open.glb", center_xy=False)

    # --- CLOSED UMBRELLA ---
    clear_scene()
    canopy_mat = make_pbr_mat("FadedGreenCanopy", (0.36, 0.49, 0.39, 1.0), 0.72, 0.0)
    strap_mat = make_pbr_mat("StrapDark", (0.25, 0.35, 0.27, 1.0), 0.75, 0.0)
    wood_handle = make_pbr_mat("UmbrellaWood", (0.36, 0.21, 0.10, 1.0), 0.38, 0.0)
    brass = make_pbr_mat("UmbrellaBrass", (0.76, 0.61, 0.30, 1.0), 0.28, 0.88)

    # Fluted folded canopy
    prof = [(0.004, 0.0), (0.012, 0.09), (0.024, 0.24), (0.036, 0.42), (0.040, 0.56), (0.025, 0.66), (0.011, 0.72)]
    body = make_lathe("FoldedCanopy", prof, segs=24, mat=canopy_mat)
    bm = bmesh.new()
    bm.from_mesh(body.data)
    for v in bm.verts:
        ang = math.atan2(v.co.y, v.co.x)
        r = math.hypot(v.co.x, v.co.y)
        if r > 0.014:
            pleat = 1.0 + 0.14 * math.sin(ang * 8.0)
            v.co.x *= pleat
            v.co.y *= pleat
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(body.data)
    bm.free()
    set_smooth(body)

    make_cyl("FerruleTip", 0.008, 0.09, segs=12, loc=(0, 0, 0.045), mat=brass, radius2=0.004, bevel=0.0)
    make_cyl("Strap", 0.039, 0.026, segs=20, loc=(0, 0, 0.44), mat=strap_mat, bevel=0.002)
    j_pts = [(0, 0, 0.71), (0, 0, 0.81)]
    for i in range(1, 11):
        a = math.pi - math.pi * (i / 10)
        j_pts.append((0.040 + 0.040 * math.cos(a), 0, 0.81 + 0.040 * math.sin(a)))
    j_pts.append((0.080, 0, 0.77))
    make_tube("JHandleClosed", j_pts, radius=0.011, segs=10, mat=wood_handle)
    ground_and_export("umbrella_closed.glb")


# ============================================================
# 8. BUNGKUSAN DAUN PISANG (Banana Leaf Food Parcel)
# ============================================================
def build_banana_parcel():
    clear_scene()
    leaf = make_pbr_mat("BananaLeaf", (0.18, 0.36, 0.13, 1.0), 0.36, 0.0)
    leaf_edge = make_pbr_mat("BananaLeafFold", (0.24, 0.43, 0.17, 1.0), 0.40, 0.0)
    lidi = make_pbr_mat("BambooPin", (0.68, 0.54, 0.32, 1.0), 0.65, 0.0)

    # Pillowy central parcel body
    mesh = bpy.data.meshes.new("ParcelBody")
    obj = bpy.data.objects.new("ParcelBody", mesh)
    bpy.context.collection.objects.link(obj)
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=24, v_segments=16, radius=1.0)
    for v in bm.verts:
        x, y, z = v.co.x * 0.105, v.co.y * 0.068, v.co.z * 0.042
        if z < -0.025:
            z = -0.028 + (z + 0.025) * 0.25  # flat underside
        # Crisp folded ridge along top
        z += 0.008 * math.exp(-((y * 28.0) ** 2)) * max(0, v.co.z)
        v.co = Vector((x, y, z + 0.032))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    add_box_uv(obj, scale=4.0)
    set_smooth(obj)
    obj.data.materials.append(leaf)

    # Folded triangular banana-leaf ears on left & right ends
    for sx in (-1, 1):
        make_box(f"LeafEar_{sx}", (0.045, 0.095, 0.014), (sx * 0.095, 0, 0.056),
                 rot=(0.12 * sx, -0.45 * sx, 0.08 * sx), mat=leaf_edge, bevel=0.003)
    # Top overlapping flap & 2 bamboo lidi skewer pins
    make_box("TopFlap", (0.14, 0.075, 0.008), (0, 0.012, 0.074), rot=(0.14, 0, 0.03), mat=leaf_edge, bevel=0.002)
    make_cyl("Lidi_1", 0.0022, 0.085, segs=8, loc=(-0.038, 0.005, 0.078), rot=(0.18, 1.38, 0.35), mat=lidi, bevel=0.0)
    make_cyl("Lidi_2", 0.0022, 0.085, segs=8, loc=(0.040, -0.004, 0.078), rot=(-0.15, 1.42, -0.28), mat=lidi, bevel=0.0)

    ground_and_export("banana_parcel.glb")


# ============================================================
# 9. KOTAK KERTAS COKELAT (Brown Paper Gift Box - Untuk Dimas)
# ============================================================
def build_brown_box():
    clear_scene()
    kraft = make_pbr_mat("KraftPaper", (0.58, 0.41, 0.25, 1.0), 0.78, 0.0)
    twine = make_pbr_mat("JuteTwine", (0.76, 0.65, 0.45, 1.0), 0.86, 0.0)
    label = make_pbr_mat("NoteLabel", (0.94, 0.90, 0.80, 1.0), 0.75, 0.0)

    W, D, H = 0.23, 0.17, 0.095
    make_box("BoxBody", (W, D, H), (0, 0, H / 2), mat=kraft, bevel=0.005)
    # Subtle paper seam overlap
    make_box("PaperFold", (W + 0.002, 0.025, 0.002), (0, 0.02, H + 0.0005), mat=kraft, bevel=0.0005)
    # Crossed twine string
    make_box("TwineX", (W + 0.008, 0.007, H + 0.008), (0, 0, H / 2), mat=twine, bevel=0.002)
    make_box("TwineY", (0.007, D + 0.008, H + 0.008), (0, 0, H / 2), mat=twine, bevel=0.002)
    # Knot + bow loops on top
    for sx in (-1, 1):
        pts = [(0, 0, H + 0.006), (sx * 0.028, 0.016, H + 0.018), (sx * 0.036, 0.0, H + 0.014),
               (sx * 0.022, -0.014, H + 0.010), (0, 0, H + 0.006)]
        make_tube(f"BowLoop_{sx}", pts, radius=0.0032, segs=6, mat=twine)
    # Label card tucked under twine
    make_box("LabelCard", (0.11, 0.052, 0.0025), (0.032, -0.036, H + 0.002), rot=(0, 0, -0.07), mat=label, bevel=0.0006)
    ground_and_export("brown_box.glb")


# ============================================================
# 10. DRINKING GLASS & SHARDS (Gelas Belimbing Ratih)
# ============================================================
def build_drinking_glass():
    clear_scene()
    glass = make_pbr_mat("ClearGlass", (0.86, 0.94, 0.96, 1.0), 0.06, 0.0, transmission=0.88, ior=1.52)
    water = make_pbr_mat("TeaWater", (0.64, 0.42, 0.16, 1.0), 0.08, 0.0, transmission=0.65, ior=1.33)
    prof = [
        (0.0, 0.0), (0.030, 0.0), (0.032, 0.014), (0.038, 0.105),
        (0.038, 0.112), (0.034, 0.112), (0.028, 0.018), (0.0, 0.018)
    ]
    make_lathe("GlassBody", prof, segs=16, mat=glass)  # 16 facets like classic gelas belimbing
    make_cyl("TeaFill", 0.032, 0.058, segs=16, loc=(0, 0, 0.048), mat=water, radius2=0.034, bevel=0.0)
    ground_and_export("drinking_glass.glb")


# ============================================================
# 11. ENAMEL TABLEWARE SET (Teko Blirik, Toples Kerupuk, Kecap)
# ============================================================
def build_enamel_tableware():
    clear_scene()
    enamel_green = make_pbr_mat("EnamelGreen", (0.16, 0.36, 0.24, 1.0), 0.22, 0.12)
    enamel_rim = make_pbr_mat("EnamelDarkRim", (0.10, 0.14, 0.12, 1.0), 0.25, 0.25)
    red_lid = make_pbr_mat("TinLidRed", (0.72, 0.18, 0.14, 1.0), 0.32, 0.25)
    glass_jar = make_pbr_mat("JarGlass", (0.88, 0.93, 0.92, 1.0), 0.12, 0.0, transmission=0.72)
    kerupuk = make_pbr_mat("KerupukCream", (0.91, 0.85, 0.72, 1.0), 0.85, 0.0)
    kecap = make_pbr_mat("KecapDark", (0.12, 0.07, 0.05, 1.0), 0.18, 0.0)

    # Enamel teapot (Teko Blirik) at x = -0.14
    teko_prof = [(0, 0), (0.068, 0), (0.074, 0.03), (0.070, 0.11), (0.052, 0.165), (0.055, 0.175), (0.048, 0.178), (0.042, 0.192), (0, 0.195)]
    make_lathe("TekoBody", teko_prof, segs=24, loc=(-0.14, 0, 0), mat=enamel_green)
    make_cyl("TekoKnob", 0.012, 0.016, segs=12, loc=(-0.14, 0, 0.203), mat=enamel_rim, bevel=0.003)
    # Spout & Handle
    make_tube("TekoSpout", [(-0.08, 0, 0.07), (-0.045, 0, 0.11), (-0.025, 0, 0.165)], radius=0.011, segs=8, mat=enamel_green)
    make_tube("TekoHandle", [(-0.205, 0, 0.15), (-0.255, 0, 0.135), (-0.255, 0, 0.055), (-0.205, 0, 0.045)], radius=0.008, segs=8, mat=enamel_rim)

    # Glass Kerupuk Jar at x = 0.08
    make_cyl("JarBody", 0.064, 0.18, segs=20, loc=(0.08, 0.02, 0.09), mat=glass_jar, bevel=0.008)
    make_cyl("JarLid", 0.067, 0.026, segs=20, loc=(0.08, 0.02, 0.19), mat=red_lid, bevel=0.004)
    for k in range(3):
        make_cyl(f"Kerupuk_{k}", 0.046, 0.024, segs=12, loc=(0.08 + (k - 1) * 0.008, 0.02, 0.04 + k * 0.042),
                 rot=(0.15 * k, 0.1, k), mat=kerupuk, bevel=0.004)

    # Kecap Manis bottle at x = 0.20
    kecap_prof = [(0, 0), (0.028, 0), (0.030, 0.11), (0.014, 0.165), (0.013, 0.205), (0, 0.205)]
    make_lathe("KecapBottle", kecap_prof, segs=18, loc=(0.20, -0.05, 0), mat=kecap)
    make_cyl("KecapCap", 0.015, 0.022, segs=14, loc=(0.20, -0.05, 0.215), mat=red_lid, bevel=0.002)

    ground_and_export("enamel_tableware.glb", center_xy=False)


# ============================================================
# 12. POS RONDA (Authentic Indonesian Guard Post Shelter)
# ============================================================
def build_pos_ronda():
    clear_scene()
    timber = make_pbr_mat(
        "RondaTimber", (0.34, 0.21, 0.12, 1.0), 0.65, 0.0,
        diff_file="oak_wood_planks_diff_1k.jpg",
        nor_file="oak_wood_planks_nor_gl_1k.jpg",
        rough_file="oak_wood_planks_rough_1k.jpg",
        uv_scale=(2.0, 2.0), tint=(0.68, 0.50, 0.36, 1.0)
    )
    plinth = make_pbr_mat(
        "RondaPlinth", (0.48, 0.45, 0.42, 1.0), 0.78, 0.0,
        diff_file="plaster_brick_pattern_diff_1k.jpg",
        nor_file="plaster_brick_pattern_nor_gl_1k.jpg",
        rough_file="plaster_brick_pattern_rough_1k.jpg",
        uv_scale=(2.2, 1.2)
    )
    roof_mat = make_pbr_mat(
        "RondaGenteng", (0.62, 0.28, 0.16, 1.0), 0.62, 0.0,
        diff_file="clay_roof_tiles_02_diff_1k.jpg",
        nor_file="clay_roof_tiles_02_nor_gl_1k.jpg",
        rough_file="clay_roof_tiles_02_rough_1k.jpg",
        uv_scale=(2.8, 2.2), tint=(0.95, 0.68, 0.54, 1.0)
    )
    bamboo = make_pbr_mat("KentonganBamboo", (0.64, 0.49, 0.26, 1.0), 0.50, 0.0)
    dark_wood = make_pbr_mat("RondaBoard", (0.16, 0.20, 0.17, 1.0), 0.78, 0.0)
    lamp_shade = make_pbr_mat("RondaShade", (0.14, 0.32, 0.20, 1.0), 0.30, 0.25)
    bulb_mat = make_pbr_mat("RondaBulb", (1.0, 0.90, 0.65, 1.0), 0.15, 0.0,
                            emission=(1.0, 0.82, 0.48, 1.0), emission_strength=4.5)

    W, D, PH = 2.45, 2.05, 0.26
    # Raised brick/concrete plinth & front concrete entry step
    make_box("PlinthBase", (W, D, PH), (0, 0, PH / 2), mat=plinth, bevel=0.015, uv_scale=0.8)
    make_box("FrontStep", (1.20, 0.36, 0.14), (0, -D / 2 - 0.16, 0.07), mat=plinth, bevel=0.012, uv_scale=0.8)

    # 4 corner timber posts
    post_h = 2.05
    px, py = W / 2 - 0.12, D / 2 - 0.12
    for sx in (-1, 1):
        for sy in (-1, 1):
            make_box(f"Post_{sx}_{sy}", (0.12, 0.12, post_h), (sx * px, sy * py, PH + post_h / 2), mat=timber, bevel=0.008)
            # Diagonal knee braces near top
            make_box(f"BraceX_{sx}_{sy}", (0.07, 0.07, 0.46),
                     (sx * (px - 0.18), sy * py, PH + post_h - 0.22), rot=(0, sx * 0.78, 0), mat=timber, bevel=0.005)
            make_box(f"BraceY_{sx}_{sy}", (0.07, 0.07, 0.46),
                     (sx * px, sy * (py - 0.18), PH + post_h - 0.22), rot=(-sy * 0.78, 0, 0), mat=timber, bevel=0.005)

    # Top ring beams
    top_z = PH + post_h
    make_box("Beam_F", (W, 0.13, 0.14), (0, -py, top_z), mat=timber, bevel=0.006)
    make_box("Beam_B", (W, 0.13, 0.14), (0, py, top_z), mat=timber, bevel=0.006)
    make_box("Beam_L", (0.13, D, 0.14), (-px, 0, top_z), mat=timber, bevel=0.006)
    make_box("Beam_R", (0.13, D, 0.14), (px, 0, top_z), mat=timber, bevel=0.006)

    # Built-in wooden bench along back & left sides (where Nek Sumi sits!)
    bench_z = PH + 0.44
    for i in range(4):
        make_box(f"BackBenchPlank_{i}", (W - 0.24, 0.105, 0.036), (0, py - 0.10 - i * 0.12, bench_z), mat=timber, bevel=0.005)
    # Bench legs
    for bx in (-0.75, 0.0, 0.75):
        make_box(f"BenchLeg_{bx}", (0.07, 0.46, 0.44), (bx, py - 0.28, PH + 0.22), mat=timber, bevel=0.005)

    # Back & side wooden balustrade railings
    rail_z = PH + 0.96
    make_box("Rail_Back", (W - 0.16, 0.08, 0.07), (0, py, rail_z), mat=timber, bevel=0.005)
    make_box("Rail_Left", (0.08, D - 0.16, 0.07), (-px, 0, rail_z), mat=timber, bevel=0.005)
    make_box("Rail_Right", (0.08, D - 0.16, 0.07), (px, 0, rail_z), mat=timber, bevel=0.005)
    for i in range(9):
        rx = -px + 0.22 + i * ((W - 0.68) / 8.0)
        make_box(f"BackBaluster_{i}", (0.042, 0.032, 0.92), (rx, py, PH + 0.48), mat=timber, bevel=0.004)
    for sy_side in (-1, 1):
        for i in range(6):
            ry = -py + 0.26 + i * ((D - 0.76) / 5.0)
            make_box(f"SideBal_{sy_side}_{i}", (0.032, 0.042, 0.92), (sy_side * px, ry, PH + 0.48), mat=timber, bevel=0.004)

    # Pyramidal hip roof (Atap Limasan Genteng)
    mesh = bpy.data.meshes.new("GentengRoof")
    roof = bpy.data.objects.new("GentengRoof", mesh)
    bpy.context.collection.objects.link(roof)
    bm = bmesh.new()
    ow, od = W / 2 + 0.48, D / 2 + 0.48
    eave_z = top_z + 0.02
    peak_z = top_z + 0.95
    v0 = bm.verts.new((-ow, -od, eave_z))
    v1 = bm.verts.new((ow, -od, eave_z))
    v2 = bm.verts.new((ow, od, eave_z))
    v3 = bm.verts.new((-ow, od, eave_z))
    r0 = bm.verts.new((-0.42, 0, peak_z))
    r1 = bm.verts.new((0.42, 0, peak_z))
    bm.faces.new((v0, v1, r1, r0))
    bm.faces.new((v1, v2, r1))
    bm.faces.new((v2, v3, r0, r1))
    bm.faces.new((v3, v0, r0))
    bm.faces.new((v3, v2, v1, v0))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    sol = roof.modifiers.new("Solidify", type="SOLIDIFY")
    sol.thickness = 0.07
    add_box_uv(roof, scale=0.8)
    set_smooth(roof)
    roof.data.materials.append(roof_mat)

    # Roof ridge cap & fascia eaves
    make_cyl("RidgeCap", 0.075, 0.92, segs=12, loc=(0, 0, peak_z + 0.03), rot=(0, math.pi / 2, 0), mat=roof_mat, bevel=0.005)
    make_box("Fascia_F", (ow * 2 + 0.04, 0.04, 0.14), (0, -od, eave_z - 0.03), mat=timber, bevel=0.004)
    make_box("Fascia_B", (ow * 2 + 0.04, 0.04, 0.14), (0, od, eave_z - 0.03), mat=timber, bevel=0.004)
    make_box("Fascia_L", (0.04, od * 2 + 0.04, 0.14), (-ow, 0, eave_z - 0.03), mat=timber, bevel=0.004)
    make_box("Fascia_R", (0.04, od * 2 + 0.04, 0.14), (ow, 0, eave_z - 0.03), mat=timber, bevel=0.004)

    # Hanging Bamboo Kentongan on front-right post
    kx, ky = px + 0.14, -py
    make_box("KentonganArm", (0.28, 0.05, 0.05), (px + 0.10, ky, top_z - 0.16), mat=timber, bevel=0.004)
    make_cyl("KentonganRope", 0.006, 0.24, segs=8, loc=(kx, ky, top_z - 0.30), mat=bamboo, bevel=0.0)
    make_cyl("KentonganBody", 0.068, 0.56, segs=18, loc=(kx, ky, top_z - 0.68), mat=bamboo, bevel=0.006)
    make_box("KentonganSlit", (0.028, 0.04, 0.34), (kx, ky - 0.055, top_z - 0.68), mat=dark_wood, bevel=0.002)
    make_cyl("KentonganStick", 0.014, 0.28, segs=10, loc=(kx + 0.09, ky, top_z - 0.72), rot=(0.2, 0.15, 0), mat=bamboo, bevel=0.002)

    # Jadwal Ronda chalkboard on back-left
    make_box("JadwalFrame", (0.58, 0.035, 0.42), (-0.52, py - 0.05, PH + 1.48), mat=timber, bevel=0.005)
    make_box("JadwalBoard", (0.52, 0.02, 0.36), (-0.52, py - 0.062, PH + 1.48), mat=dark_wood, bevel=0.002)

    # Center hanging enamel lamp
    make_cyl("LampCord", 0.006, 0.48, segs=8, loc=(0, -0.15, top_z - 0.20), mat=dark_wood, bevel=0.0)
    shade_prof = [(0.025, 0.08), (0.14, 0.02), (0.17, 0.0), (0.16, -0.006), (0.022, 0.072)]
    make_lathe("LampShade", shade_prof, segs=24, loc=(0, -0.15, top_z - 0.48), mat=lamp_shade, close_bottom=False, close_top=True)
    mesh = bpy.data.meshes.new("BulbMesh")
    bobj = bpy.data.objects.new("BulbMesh", mesh)
    bpy.context.collection.objects.link(bobj)
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=16, v_segments=10, radius=0.042)
    bm.to_mesh(mesh)
    bm.free()
    bobj.location = (0, -0.15, top_z - 0.50)
    set_smooth(bobj)
    bobj.data.materials.append(bulb_mat)

    ground_and_export("pos_ronda.glb")


# ============================================================
# 13. INDONESIAN MOTORBIKE (Motor Bebek / Ojek - Realistic Poly)
# ============================================================
def build_motorbike():
    clear_scene()
    body_paint = make_pbr_mat("MotoBodyPaint", (0.12, 0.16, 0.24, 1.0), 0.22, 0.45)
    body_accent = make_pbr_mat("MotoSilver", (0.72, 0.74, 0.76, 1.0), 0.28, 0.75)
    chrome = make_pbr_mat("MotoChrome", (0.86, 0.88, 0.90, 1.0), 0.14, 0.95)
    rubber = make_pbr_mat("MotoTire", (0.08, 0.08, 0.09, 1.0), 0.78, 0.0)
    seat_mat = make_pbr_mat("MotoSeat", (0.11, 0.10, 0.11, 1.0), 0.62, 0.0)
    dark_metal = make_pbr_mat("MotoEngine", (0.20, 0.21, 0.23, 1.0), 0.42, 0.75)
    headlight_glow = make_pbr_mat("HeadlightEmit", (1.0, 0.97, 0.85, 1.0), 0.08, 0.0,
                                  emission=(1.0, 0.96, 0.82, 1.0), emission_strength=9.0)
    taillight_glow = make_pbr_mat("TaillightEmit", (0.95, 0.12, 0.08, 1.0), 0.12, 0.0,
                                  emission=(0.95, 0.10, 0.05, 1.0), emission_strength=5.0)

    # Bike faces +Y (or +X? Let's face +X so side profile is X-Z, wheel axis along Y!)
    def build_wheel(prefix, wx, wz=0.31):
        # Torus tire
        pts = [(wx + 0.255 * math.cos(2 * math.pi * i / 32), 0.0, wz + 0.255 * math.sin(2 * math.pi * i / 32)) for i in range(32)]
        make_tube(f"{prefix}_Tire", pts, radius=0.056, segs=12, mat=rubber, closed=True)
        # Alloy rim ring
        pts_r = [(wx + 0.205 * math.cos(2 * math.pi * i / 28), 0.0, wz + 0.205 * math.sin(2 * math.pi * i / 28)) for i in range(28)]
        make_tube(f"{prefix}_Rim", pts_r, radius=0.018, segs=8, mat=body_accent, closed=True)
        # Central hub & brake disc
        make_cyl(f"{prefix}_Hub", 0.052, 0.09, segs=16, loc=(wx, 0, wz), rot=(math.pi / 2, 0, 0), mat=dark_metal, bevel=0.003)
        make_cyl(f"{prefix}_Disc", 0.115, 0.010, segs=20, loc=(wx, -0.052, wz), rot=(math.pi / 2, 0, 0), mat=chrome, bevel=0.001)
        # 5 connected spokes from hub to rim
        for s in range(5):
            a = 2 * math.pi * s / 5
            make_box(f"{prefix}_Spoke_{s}", (0.19, 0.022, 0.020),
                     (wx + 0.11 * math.cos(a), 0, wz + 0.11 * math.sin(a)),
                     rot=(0, -a, 0), mat=body_accent, bevel=0.003)

    front_x, rear_x = 0.64, -0.60
    build_wheel("FrontWheel", front_x, 0.31)
    build_wheel("RearWheel", rear_x, 0.31)

    # Connected central underbone spine frame + headstock steering column
    make_tube("MainFrameSpine", [
        (front_x - 0.18, 0, 0.86),
        (front_x - 0.24, 0, 0.56),
        (0.05, 0, 0.42),
        (-0.28, 0, 0.54),
        (-0.68, 0, 0.72),
    ], radius=0.036, segs=10, mat=dark_metal)

    # Front telescopic forks (connecting axle to triple tree & handlebar cowl)
    for sy in (-0.075, 0.075):
        make_tube(f"Fork_{sy}", [
            (front_x, sy, 0.31),
            (front_x - 0.10, sy, 0.62),
            (front_x - 0.18, sy, 0.90),
        ], radius=0.018, segs=10, mat=chrome)
    # Triple tree clamp + front axle
    make_cyl("FrontAxle", 0.016, 0.18, segs=10, loc=(front_x, 0, 0.31), rot=(math.pi / 2, 0, 0), mat=dark_metal, bevel=0.0)
    make_box("TripleClamp", (0.07, 0.19, 0.04), (front_x - 0.11, 0, 0.64), rot=(0, -0.28, 0), mat=dark_metal, bevel=0.005)

    # Front mudguard fender wrapping smoothly over front wheel
    fender_pts = [(front_x + 0.33 * math.cos(a), 0, 0.31 + 0.33 * math.sin(a)) for a in [0.45, 0.85, 1.25, 1.65, 2.05]]
    make_tube("FrontFender", fender_pts, radius=0.048, segs=10, mat=body_paint)

    # Sculpted Front Leg-Shield Fairing (Sayap Motor Bebek)
    make_box("FrontCowlCenter", (0.16, 0.26, 0.42), (front_x - 0.12, 0, 0.70), rot=(0, -0.28, 0), mat=body_paint, bevel=0.032)
    for sy in (-1, 1):
        make_box(f"LegShield_{sy}", (0.12, 0.15, 0.44), (front_x - 0.15, sy * 0.16, 0.62),
                 rot=(sy * 0.16, -0.25, sy * 0.24), mat=body_accent, bevel=0.022)

    # Handlebar head cowl + Headlight + Handlebars + Mirrors
    make_box("HeadCowl", (0.20, 0.28, 0.17), (front_x - 0.19, 0, 0.98), rot=(0, -0.15, 0), mat=body_paint, bevel=0.032)
    make_box("HeadlightLens", (0.04, 0.19, 0.10), (front_x - 0.09, 0, 0.99), rot=(0, -0.18, 0), mat=headlight_glow, bevel=0.012)
    make_box("HeadlightVisor", (0.14, 0.22, 0.045), (front_x - 0.19, 0, 1.075), rot=(0, -0.35, 0), mat=dark_metal, bevel=0.008)
    for sy in (-1, 1):
        make_cyl(f"Handlebar_{sy}", 0.014, 0.26, segs=10, loc=(front_x - 0.21, sy * 0.22, 0.97),
                 rot=(math.pi / 2 + sy * 0.12, 0, -sy * 0.15), mat=rubber, bevel=0.003)
        # Mirror stalk + mirror head
        make_tube(f"MirrorStalk_{sy}", [
            (front_x - 0.20, sy * 0.14, 1.03),
            (front_x - 0.21, sy * 0.24, 1.15),
            (front_x - 0.22, sy * 0.30, 1.17),
        ], radius=0.006, segs=6, mat=dark_metal)
        make_box(f"MirrorHead_{sy}", (0.028, 0.11, 0.068), (front_x - 0.22, sy * 0.33, 1.17),
                 rot=(0, 0, sy * 0.2), mat=dark_metal, bevel=0.010)

    # Side fairings & tail body panels
    make_box("CenterBody", (0.72, 0.24, 0.20), (-0.18, 0, 0.62), rot=(0, -0.14, 0), mat=body_paint, bevel=0.036)
    make_box("TailCowl", (0.36, 0.22, 0.16), (-0.64, 0, 0.72), rot=(0, -0.18, 0), mat=body_paint, bevel=0.028)
    make_box("Taillight", (0.04, 0.15, 0.085), (-0.82, 0, 0.72), rot=(0, -0.15, 0), mat=taillight_glow, bevel=0.008)

    # Stepped Dual Seat
    make_box("SeatFront", (0.38, 0.25, 0.10), (-0.08, 0, 0.76), rot=(0, -0.05, 0), mat=seat_mat, bevel=0.032)
    make_box("SeatRear", (0.40, 0.26, 0.11), (-0.42, 0, 0.80), rot=(0, -0.08, 0), mat=seat_mat, bevel=0.034)
    # Rear chrome grab rail
    make_tube("RearGrabRail", [
        (-0.56, -0.11, 0.78), (-0.78, -0.12, 0.81), (-0.84, 0, 0.82), (-0.78, 0.12, 0.81), (-0.56, 0.11, 0.78)
    ], radius=0.012, segs=8, mat=chrome)

    # Engine block, swingarm, dual rear shock absorbers, footpegs, exhaust muffler
    make_box("EngineBlock", (0.30, 0.22, 0.22), (0.06, 0, 0.34), mat=dark_metal, bevel=0.022)
    make_cyl("EngineCylinder", 0.075, 0.16, segs=12, loc=(0.24, 0, 0.38), rot=(0, 1.35, 0), mat=body_accent, bevel=0.006)
    make_cyl("FootpegBar", 0.014, 0.44, segs=10, loc=(0.06, 0, 0.24), rot=(math.pi / 2, 0, 0), mat=rubber, bevel=0.002)
    for sy in (-0.09, 0.09):
        make_box(f"Swingarm_{sy}", (0.58, 0.032, 0.048), (-0.30, sy, 0.31), mat=dark_metal, bevel=0.006)
        # Rear coil-over shock connecting swingarm to tail frame
        make_cyl(f"Shock_{sy}", 0.022, 0.36, segs=10, loc=(-0.56, sy * 1.15, 0.49), rot=(0, -0.22, 0), mat=chrome, bevel=0.003)
    make_cyl("RearAxle", 0.016, 0.22, segs=10, loc=(rear_x, 0, 0.31), rot=(math.pi / 2, 0, 0), mat=dark_metal, bevel=0.0)
    # Exhaust pipe & angled muffler on right side (y = -0.16)
    make_tube("ExhaustHeader", [
        (0.22, -0.05, 0.28), (0.14, -0.14, 0.20), (-0.18, -0.16, 0.24), (-0.64, -0.16, 0.38)
    ], radius=0.020, segs=8, mat=dark_metal)
    make_cyl("MufflerCan", 0.046, 0.48, segs=14, loc=(-0.50, -0.17, 0.35), rot=(0, 1.32, 0), mat=chrome, radius2=0.038, bevel=0.008)
    # Rear mudguard + plate
    make_box("RearMudguard", (0.10, 0.16, 0.24), (-0.82, 0, 0.56), rot=(0, 0.42, 0), mat=dark_metal, bevel=0.008)

    ground_and_export("motorbike.glb")


# ============================================================
# 14. KAMPUNG HOUSE MODULE (Set Extension & Distant Vista)
# ============================================================
def build_kampung_house():
    clear_scene()
    wall = make_pbr_mat(
        "KampungWall", (0.86, 0.80, 0.69, 1.0), 0.78, 0.0,
        diff_file="painted_plaster_wall_diff_1k.jpg",
        nor_file="painted_plaster_wall_nor_gl_1k.jpg",
        rough_file="painted_plaster_wall_rough_1k.jpg",
        uv_scale=(2.0, 1.5), tint=(0.94, 0.86, 0.74, 1.0)
    )
    roof_mat = make_pbr_mat(
        "KampungRoof", (0.60, 0.26, 0.15, 1.0), 0.65, 0.0,
        diff_file="clay_roof_tiles_02_diff_1k.jpg",
        nor_file="clay_roof_tiles_02_nor_gl_1k.jpg",
        rough_file="clay_roof_tiles_02_rough_1k.jpg",
        uv_scale=(3.0, 2.0)
    )
    trim = make_pbr_mat("KampungWood", (0.30, 0.19, 0.11, 1.0), 0.55, 0.0)
    win_glow = make_pbr_mat("WindowWarm", (0.98, 0.80, 0.46, 1.0), 0.20, 0.0,
                            emission=(1.0, 0.76, 0.38, 1.0), emission_strength=2.2)
    fence = make_pbr_mat(
        "KampungFence", (0.56, 0.54, 0.50, 1.0), 0.82, 0.0,
        diff_file="plaster_brick_pattern_diff_1k.jpg",
        nor_file="plaster_brick_pattern_nor_gl_1k.jpg",
        rough_file="plaster_brick_pattern_rough_1k.jpg",
        uv_scale=(2.5, 1.0)
    )

    W, D, H = 5.4, 4.4, 3.1
    make_box("HouseMain", (W, D, H), (0, 0, H / 2), mat=wall, bevel=0.02, uv_scale=0.35)
    # Front veranda pillars & overhang
    for sx in (-2.2, 0.0, 2.2):
        make_box(f"PorchPillar_{sx}", (0.22, 0.22, 2.55), (sx, -D / 2 - 0.85, 1.275), mat=wall, bevel=0.015)
    make_box("PorchFloor", (W + 0.2, 1.2, 0.22), (0, -D / 2 - 0.55, 0.11), mat=fence, bevel=0.01)

    # Pitched clay roof
    mesh = bpy.data.meshes.new("HouseRoof")
    roof = bpy.data.objects.new("HouseRoof", mesh)
    bpy.context.collection.objects.link(roof)
    bm = bmesh.new()
    ow, od = W / 2 + 0.55, D / 2 + 1.35
    v0 = bm.verts.new((-ow, -od, H - 0.15))
    v1 = bm.verts.new((ow, -od, H - 0.15))
    v2 = bm.verts.new((ow, D / 2 + 0.45, H - 0.15))
    v3 = bm.verts.new((-ow, D / 2 + 0.45, H - 0.15))
    r0 = bm.verts.new((-ow + 0.75, -0.25, H + 1.45))
    r1 = bm.verts.new((ow - 0.75, -0.25, H + 1.45))
    bm.faces.new((v0, v1, r1, r0))
    bm.faces.new((v1, v2, r1))
    bm.faces.new((v2, v3, r0, r1))
    bm.faces.new((v3, v0, r0))
    bm.faces.new((v3, v2, v1, v0))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    sol = roof.modifiers.new("Solidify", type="SOLIDIFY")
    sol.thickness = 0.10
    add_box_uv(roof, scale=0.45)
    set_smooth(roof)
    roof.data.materials.append(roof_mat)

    # Door & Glowing Windows with wood frames
    make_box("FrontDoorFrame", (1.05, 0.14, 2.15), (-0.8, -D / 2 - 0.02, 1.18), mat=trim, bevel=0.01)
    for wx in (0.95, 1.85):
        make_box(f"WinFrame_{wx}", (0.72, 0.14, 1.15), (wx, -D / 2 - 0.02, 1.62), mat=trim, bevel=0.01)
        make_box(f"WinGlass_{wx}", (0.58, 0.06, 1.00), (wx, -D / 2 - 0.05, 1.62), mat=win_glow, bevel=0.0)
    # Low front fence
    make_box("FrontFenceL", (2.1, 0.18, 1.05), (-1.65, -D / 2 - 1.75, 0.525), mat=fence, bevel=0.012)
    make_box("FrontFenceR", (2.1, 0.18, 1.05), (1.65, -D / 2 - 1.75, 0.525), mat=fence, bevel=0.012)

    ground_and_export("kampung_house.glb")


# ============================================================
# 15. IMPORT & AUGMENT POLY HAVEN CC0 ASSETS (Plant & Study Desk)
# ============================================================
def export_polyhaven_assets():
    # Potted Plant 04 (CC0 Poly Haven)
    clear_scene()
    plant_gltf = os.path.join(RAW_MODELS_DIR, "polyhaven-potted_plant_04", "potted_plant_04_1k.gltf")
    if os.path.exists(plant_gltf):
        bpy.ops.import_scene.gltf(filepath=plant_gltf)
        objs = [o for o in bpy.context.scene.objects if o.type == "MESH"]
        mins, maxs = world_bbox(objs)
        h = maxs.z - mins.z
        if h > 1e-4:
            target_h = 0.52
            s = target_h / h
            for o in bpy.context.scene.objects:
                if o.parent is None:
                    o.scale = (o.scale.x * s, o.scale.y * s, o.scale.z * s)
        ground_and_export("potted_plant.glb")

    # Study Desk (CC0 Poly Haven WoodenTable_01 + sculpted desk lamp & crayon box!)
    clear_scene()
    desk_gltf = os.path.join(RAW_MODELS_DIR, "polyhaven-WoodenTable_01", "WoodenTable_01_1k.gltf")
    if os.path.exists(desk_gltf):
        bpy.ops.import_scene.gltf(filepath=desk_gltf)
        objs = [o for o in bpy.context.scene.objects if o.type == "MESH"]
        mins, maxs = world_bbox(objs)
        h = maxs.z - mins.z
        if h > 1e-4:
            s = 0.66 / h  # kid-sized desk height 0.66m
            for o in bpy.context.scene.objects:
                if o.parent is None:
                    o.scale = (o.scale.x * s, o.scale.y * s, o.scale.z * s)
        # Re-ground desk first so desk top is exact at z=0.66
        mins, maxs = world_bbox(objs)
        cx, cy = (mins.x + maxs.x) * 0.5, (mins.y + maxs.y) * 0.5
        for o in bpy.context.scene.objects:
            if o.parent is None:
                o.location.x -= cx
                o.location.y -= cy
                o.location.z -= mins.z

        # Add articulated warm Study Desk Lamp on right side of desk!
        desk_z = 0.66
        lamp_green = make_pbr_mat("DeskLampGreen", (0.14, 0.36, 0.28, 1.0), 0.25, 0.35)
        lamp_brass = make_pbr_mat("DeskLampBrass", (0.80, 0.64, 0.30, 1.0), 0.26, 0.85)
        bulb = make_pbr_mat("DeskBulb", (1.0, 0.92, 0.72, 1.0), 0.1, 0.0,
                            emission=(1.0, 0.86, 0.56, 1.0), emission_strength=6.0)
        lx, ly = 0.34, 0.14
        make_cyl("LampBase", 0.075, 0.024, segs=20, loc=(lx, ly, desk_z + 0.012), mat=lamp_green, radius2=0.062, bevel=0.004)
        make_tube("LampNeck", [
            (lx, ly, desk_z + 0.022),
            (lx + 0.02, ly + 0.03, desk_z + 0.22),
            (lx - 0.04, ly - 0.02, desk_z + 0.36),
            (lx - 0.11, ly - 0.05, desk_z + 0.33),
        ], radius=0.009, segs=8, mat=lamp_brass)
        shade_p = [(0.022, 0.095), (0.075, 0.035), (0.090, 0.0), (0.084, -0.004), (0.020, 0.090)]
        make_lathe("DeskShade", shade_p, segs=24, loc=(lx - 0.12, ly - 0.06, desk_z + 0.25),
                   rot=(0.35, -0.45, 0), mat=lamp_green, close_bottom=False, close_top=True)
        make_cyl("DeskBulbGlow", 0.026, 0.035, segs=12, loc=(lx - 0.13, ly - 0.06, desk_z + 0.27), mat=bulb, bevel=0.01)

        # Crayon box & colorful crayons + pencil cup on left side of desk
        box_yellow = make_pbr_mat("CrayonBoxYellow", (0.90, 0.70, 0.18, 1.0), 0.65, 0.0)
        make_box("CrayonBox", (0.11, 0.08, 0.024), (-0.28, 0.12, desk_z + 0.012), rot=(0, 0, 0.25), mat=box_yellow, bevel=0.003)
        crayon_cols = [(0.82, 0.18, 0.16, 1), (0.18, 0.44, 0.78, 1), (0.20, 0.62, 0.28, 1), (0.92, 0.56, 0.12, 1)]
        for i, col in enumerate(crayon_cols):
            cm = make_pbr_mat(f"CrayonMat_{i}", col, 0.55, 0.0)
            make_cyl(f"Crayon_{i}", 0.006, 0.085, segs=10,
                     loc=(-0.22 + i * 0.022, 0.03 + (i % 2) * 0.02, desk_z + 0.006),
                     rot=(math.pi / 2, 0, 0.35 + i * 0.18), mat=cm, bevel=0.001)
        # Stack of notebooks
        book1 = make_pbr_mat("NotebookBlue", (0.20, 0.36, 0.56, 1.0), 0.72, 0.0)
        book2 = make_pbr_mat("NotebookRed", (0.64, 0.24, 0.20, 1.0), 0.72, 0.0)
        make_box("Book1", (0.18, 0.24, 0.018), (-0.34, -0.08, desk_z + 0.009), rot=(0, 0, 0.12), mat=book1, bevel=0.002)
        make_box("Book2", (0.17, 0.23, 0.015), (-0.33, -0.07, desk_z + 0.026), rot=(0, 0, -0.06), mat=book2, bevel=0.002)

        ground_and_export("study_desk.glb", center_xy=False)


if __name__ == "__main__":
    print("=== BUILDING REALISTIC-POLY 3D ASSETS IN BLENDER 4.2 ===")
    build_dining_table()
    build_dining_chair()
    build_plate()
    build_fried_chicken()
    build_tudung_saji()
    build_buku_yasin()
    build_umbrellas()
    build_banana_parcel()
    build_brown_box()
    build_drinking_glass()
    build_enamel_tableware()
    build_pos_ronda()
    build_motorbike()
    build_kampung_house()
    export_polyhaven_assets()
    print("=== ALL 16 GLB ASSETS EXPORTED SUCCESSFULLY ===")
