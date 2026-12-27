# Blender 4.2 Procedural Modeling & Geometry Nodes Pipeline — Architecture & Hero Props
# Generates rich realistic-poly Indonesian architecture & props for "Untuk Bagas":
# - 3 parametric Kampung House variants (kampung_house_a/b/c.glb) with Geometry Nodes 3D instanced clay roof tiles,
#   roster ventilation blocks, louvered krepyak shutters, veranda railings, porch canopies & brick fences
# - Detailed Pos Ronda (pos_ronda.glb) with Geometry Nodes 3D clay roof tiles, rafters, umpak stone pedestals,
#   woven bamboo gedek panels, kentongan slit drum, thermos + mugs, Jadwal Ronda board, and GN scattered base pebbles
# - Javanese Teak Glass Buffet Cabinet (wooden_buffet.glb) with crown molding, glass doors, interior dishes & vintage radio
# - Indonesian Utility Pole + Alley Sign (utility_pole.glb) with ceramic insulators, streetlamp cobra head & "GG. MELATI" sign
# - Geometry-Nodes-crusted Crispy Fried Chicken Drumstick (fried_chicken.glb)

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
                 tint=None, emission=None, emission_strength=0.0, transmission=0.0):
    mat = bpy.data.materials.new(name=name)
    bsdf = get_principled(mat)
    nodes = mat.node_tree.nodes
    links = mat.node_tree.links

    bsdf.inputs["Base Color"].default_value = base_color
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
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
            if tint is not None:
                mix = nodes.new("ShaderNodeMix")
                mix.data_type = "RGBA"
                mix.blend_type = "MULTIPLY"
                mix.inputs["Factor"].default_value = 0.78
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
            nm = nodes.new("ShaderNodeNormalMap")
            nm.inputs["Strength"].default_value = 0.72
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


def make_box(name, size, loc=(0, 0, 0), rot=(0, 0, 0), mat=None, bevel=0.008, uv_scale=1.2):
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


def make_planar_front_quad(name, w, h, loc, mat):
    """Exact 0..1 UV-mapped quad facing -Y (Blender) -> +Z (Three.js) for crisp signs & chalkboards!"""
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    bm = bmesh.new()
    v0 = bm.verts.new((-w / 2, 0, -h / 2))
    v1 = bm.verts.new((w / 2, 0, -h / 2))
    v2 = bm.verts.new((w / 2, 0, h / 2))
    v3 = bm.verts.new((-w / 2, 0, h / 2))
    f = bm.faces.new((v0, v1, v2, v3))
    uv = bm.loops.layers.uv.verify()
    coords = [(0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0)]
    for lp, c in zip(f.loops, coords):
        lp[uv].uv = c
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    obj.location = loc
    set_smooth(obj)
    obj.data.materials.append(mat)
    return obj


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


def make_hollow_roster_block(name, w, d, h, loc, mat_frame, mat_void):
    """Authentic 3D perforated Indonesian concrete Roster ventilation breeze-block with inner diamond lattice!"""
    t = 0.028
    # Outer 4 concrete border walls + recessed dark interior cavity backing
    make_box(f"{name}_T", (w, d, t), (loc[0], loc[1], loc[2] + h / 2 - t / 2), mat=mat_frame, bevel=0.003)
    make_box(f"{name}_B", (w, d, t), (loc[0], loc[1], loc[2] - h / 2 + t / 2), mat=mat_frame, bevel=0.003)
    make_box(f"{name}_L", (t, d, h - t), (loc[0] - w / 2 + t / 2, loc[1], loc[2]), mat=mat_frame, bevel=0.003)
    make_box(f"{name}_R", (t, d, h - t), (loc[0] + w / 2 - t / 2, loc[1], loc[2]), mat=mat_frame, bevel=0.003)
    # Recessed dark shadow vent cavity inside block
    make_box(f"{name}_Void", (w - t * 1.4, 0.02, h - t * 1.4), (loc[0], loc[1] + d * 0.30, loc[2]), mat=mat_void, bevel=0)
    # Diagonal X / diamond concrete breeze-block crossbars!
    diag_len = math.sqrt((w - t * 2) ** 2 + (h - t * 2) ** 2) * 0.88
    ang = math.atan2(h - t * 2, w - t * 2)
    make_box(f"{name}_D1", (diag_len, d * 0.65, 0.024), (loc[0], loc[1] - 0.01, loc[2]), rot=(0, ang, 0), mat=mat_frame, bevel=0.002)
    make_box(f"{name}_D2", (diag_len, d * 0.65, 0.024), (loc[0], loc[1] - 0.01, loc[2]), rot=(0, -ang, 0), mat=mat_frame, bevel=0.002)


def make_cyl(name, r1, depth, segs=18, loc=(0, 0, 0), rot=(0, 0, 0), mat=None, r2=None, bevel=0.004, cyl_uv=False):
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


def make_gn_scatter(host_obj, inst_obj, density=12.0, seed=1, scale_min=0.7, scale_max=1.3,
                    rot_z_random=True, align_normal=True, keep_host=True, distance_min=None):
    """Blender 4.2 Geometry Nodes procedural scatter: DistributePointsOnFaces -> InstanceOnPoints -> RealizeInstances!"""
    mod = host_obj.modifiers.new(name=f"GN_Scatter_{inst_obj.name}", type="NODES")
    ng = bpy.data.node_groups.new(f"GN_{host_obj.name}_{inst_obj.name}", "GeometryNodeTree")
    mod.node_group = ng

    ng.interface.new_socket(name="Geometry", in_out="INPUT", socket_type="NodeSocketGeometry")
    ng.interface.new_socket(name="Geometry", in_out="OUTPUT", socket_type="NodeSocketGeometry")

    nodes = ng.nodes
    links = ng.links
    n_in = nodes.new("NodeGroupInput")
    n_out = nodes.new("NodeGroupOutput")

    dist = nodes.new("GeometryNodeDistributePointsOnFaces")
    dist.distribute_method = "POISSON"
    dist.inputs["Distance Min"].default_value = (
        distance_min if distance_min is not None else max(0.03, 0.38 / math.sqrt(max(1.0, density)))
    )
    dist.inputs["Density Max"].default_value = density
    dist.inputs["Seed"].default_value = seed

    oinfo = nodes.new("GeometryNodeObjectInfo")
    oinfo.inputs["Object"].default_value = inst_obj
    oinfo.transform_space = "ORIGINAL"

    r_scale = nodes.new("FunctionNodeRandomValue")
    r_scale.data_type = "FLOAT"
    r_scale.inputs["Min"].default_value = scale_min
    r_scale.inputs["Max"].default_value = scale_max
    r_scale.inputs["Seed"].default_value = seed + 31

    comb_scale = nodes.new("ShaderNodeCombineXYZ")
    links.new(r_scale.outputs["Value"], comb_scale.inputs["X"])
    links.new(r_scale.outputs["Value"], comb_scale.inputs["Y"])
    links.new(r_scale.outputs["Value"], comb_scale.inputs["Z"])

    inst = nodes.new("GeometryNodeInstanceOnPoints")
    links.new(n_in.outputs["Geometry"], dist.inputs["Mesh"])
    links.new(dist.outputs["Points"], inst.inputs["Points"])
    links.new(oinfo.outputs["Geometry"], inst.inputs["Instance"])
    links.new(comb_scale.outputs["Vector"], inst.inputs["Scale"])

    if align_normal:
        links.new(dist.outputs["Rotation"], inst.inputs["Rotation"])
    elif rot_z_random:
        r_rot = nodes.new("FunctionNodeRandomValue")
        r_rot.data_type = "FLOAT_VECTOR"
        r_rot.inputs["Min"].default_value = (-0.12, -0.12, 0.0)
        r_rot.inputs["Max"].default_value = (0.12, 0.12, math.pi * 2.0)
        r_rot.inputs["Seed"].default_value = seed + 77
        links.new(r_rot.outputs["Value"], inst.inputs["Rotation"])

    realize = nodes.new("GeometryNodeRealizeInstances")
    links.new(inst.outputs["Instances"], realize.inputs["Geometry"])

    if keep_host:
        join = nodes.new("GeometryNodeJoinGeometry")
        links.new(n_in.outputs["Geometry"], join.inputs["Geometry"])
        links.new(realize.outputs["Geometry"], join.inputs["Geometry"])
        links.new(join.outputs["Geometry"], n_out.inputs["Geometry"])
    else:
        links.new(realize.outputs["Geometry"], n_out.inputs["Geometry"])


def create_single_clay_tile(name, mat, tile_w=0.24, tile_l=0.34):
    """Authentic curved Indonesian S-profile clay genteng roof tile prototype for Geometry Nodes instancing!"""
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    bm = bmesh.new()
    nx, ny = 4, 2
    grid = []
    for iy in range(ny + 1):
        row = []
        v = iy / float(ny)
        y = (v - 0.5) * tile_l
        for ix in range(nx + 1):
            u = ix / float(nx)
            x = (u - 0.5) * tile_w
            # Classic Javanese genteng wave S-curve + slight overlap tilt along Y!
            z = 0.022 * math.sin(u * math.pi * 2.0) + v * 0.018
            row.append(bm.verts.new((x, y, z)))
        grid.append(row)
    for iy in range(ny):
        for ix in range(nx):
            bm.faces.new((grid[iy][ix], grid[iy][ix + 1], grid[iy + 1][ix + 1], grid[iy + 1][ix]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    sol = obj.modifiers.new("Solidify", "SOLIDIFY")
    sol.thickness = 0.014
    add_box_uv(obj, 2.5)
    set_smooth(obj)
    obj.data.materials.append(mat)
    return obj


def build_gn_tiled_roof_slope(name, width, slope_len, pitch_rad, loc, yaw_rad, tile_proto,
                              tile_w=0.23, tile_l=0.28, seed=1):
    """
    Uses Blender 4.2 Geometry Nodes MeshGrid -> InstanceOnPoints(tile_proto) -> RealizeInstances
    to procedurally generate crisp rows of overlapping 3D clay genteng tiles with organic tilt variation!
    """
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.location = loc
    obj.rotation_euler = (pitch_rad, 0.0, yaw_rad)

    mod = obj.modifiers.new("GN_RoofTiles", "NODES")
    ng = bpy.data.node_groups.new(f"GN_Roof_{name}", "GeometryNodeTree")
    mod.node_group = ng
    ng.interface.new_socket(name="Geometry", in_out="INPUT", socket_type="NodeSocketGeometry")
    ng.interface.new_socket(name="Geometry", in_out="OUTPUT", socket_type="NodeSocketGeometry")

    nodes = ng.nodes
    links = ng.links
    n_out = nodes.new("NodeGroupOutput")

    cols = max(3, int(round(width / tile_w)))
    rows = max(3, int(round(slope_len / tile_l)))

    grid = nodes.new("GeometryNodeMeshGrid")
    grid.inputs["Size X"].default_value = width - tile_w * 0.5
    grid.inputs["Size Y"].default_value = slope_len - tile_l * 0.5
    grid.inputs["Vertices X"].default_value = cols
    grid.inputs["Vertices Y"].default_value = rows

    oinfo = nodes.new("GeometryNodeObjectInfo")
    oinfo.inputs["Object"].default_value = tile_proto
    oinfo.transform_space = "ORIGINAL"

    # Subtle hand-laid organic clay tile angle jitter (+/- 2 deg) so roof looks genuinely lived-in!
    r_rot = nodes.new("FunctionNodeRandomValue")
    r_rot.data_type = "FLOAT_VECTOR"
    r_rot.inputs["Min"].default_value = (-0.03, -0.025, -0.02)
    r_rot.inputs["Max"].default_value = (0.03, 0.025, 0.02)
    r_rot.inputs["Seed"].default_value = seed

    inst = nodes.new("GeometryNodeInstanceOnPoints")
    links.new(grid.outputs["Mesh"], inst.inputs["Points"])
    links.new(oinfo.outputs["Geometry"], inst.inputs["Instance"])
    links.new(r_rot.outputs["Value"], inst.inputs["Rotation"])

    realize = nodes.new("GeometryNodeRealizeInstances")
    links.new(inst.outputs["Instances"], realize.inputs["Geometry"])
    links.new(realize.outputs["Geometry"], n_out.inputs["Geometry"])
    return obj


def world_bbox(objs):
    dg = bpy.context.evaluated_depsgraph_get()
    mins = Vector((1e9, 1e9, 1e9))
    maxs = Vector((-1e9, -1e9, -1e9))
    for o in objs:
        if o.type != "MESH" or o.hide_viewport:
            continue
        eo = o.evaluated_get(dg)
        m = eo.to_mesh()
        mw = o.matrix_world
        for v in m.vertices:
            w = mw @ v.co
            mins.x = min(mins.x, w.x)
            mins.y = min(mins.y, w.y)
            mins.z = min(mins.z, w.z)
            maxs.x = max(maxs.x, w.x)
            maxs.y = max(maxs.y, w.y)
            maxs.z = max(maxs.z, w.z)
        eo.to_mesh_clear()
    return mins, maxs


def ground_and_export(filename, exclude_objs=None, center_xy=True):
    ex = set(exclude_objs or [])
    objs = [o for o in bpy.context.scene.objects if o.type == "MESH" and o not in ex]
    if not objs:
        return
    mins, maxs = world_bbox(objs)
    cx = (mins.x + maxs.x) * 0.5 if center_xy else 0.0
    cy = (mins.y + maxs.y) * 0.5 if center_xy else 0.0
    dz = -mins.z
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
        export_jpeg_quality=72,
    )
    dg = bpy.context.evaluated_depsgraph_get()
    total_polys = 0
    for o in objs:
        eo = o.evaluated_get(dg)
        m = eo.to_mesh()
        total_polys += len(m.polygons)
        eo.to_mesh_clear()
    sz = maxs - mins
    print(f"[PROCEDURAL GLB] {filename}: size=({sz.x:.2f}, {sz.y:.2f}, {sz.z:.2f})m, faces={total_polys}")


# ============================================================
# 1. PROCEDURAL POS RONDA (Geometry Nodes 3D Genteng Roof + Rafters + Gedek + Kentongan + Thermos + Pebbles!)
# ============================================================
def build_procedural_pos_ronda():
    clear_scene()
    timber = make_pbr_mat("RondaTimber", (0.34, 0.21, 0.12, 1), 0.62, 0,
                          "oak_wood_planks_diff_1k.jpg", "oak_wood_planks_nor_gl_1k.jpg", "oak_wood_planks_rough_1k.jpg",
                          (2.0, 2.0), tint=(0.72, 0.52, 0.36, 1))
    plinth = make_pbr_mat("RondaPlinth", (0.50, 0.47, 0.44, 1), 0.78, 0,
                          "plaster_brick_pattern_diff_1k.jpg", "plaster_brick_pattern_nor_gl_1k.jpg", "plaster_brick_pattern_rough_1k.jpg",
                          (2.4, 1.2))
    gedek = make_pbr_mat("RondaGedek", (0.72, 0.56, 0.35, 1), 0.78, 0,
                         "wicker_diff_1k.jpg", "wicker_nor_gl_1k.jpg", "wicker_rough_1k.jpg",
                         (3.0, 2.0), tint=(0.86, 0.72, 0.50, 1))
    clay_tile = make_pbr_mat("ClayGenteng", (0.64, 0.27, 0.14, 1), 0.58, 0,
                             "clay_roof_tiles_02_diff_1k.jpg", "clay_roof_tiles_02_nor_gl_1k.jpg", "clay_roof_tiles_02_rough_1k.jpg",
                             (1.0, 1.0), tint=(0.98, 0.68, 0.52, 1))
    stone = make_pbr_mat("UmpakStone", (0.48, 0.49, 0.50, 1), 0.78, 0,
                         "concrete_floor_worn_001_diff_1k.jpg", "concrete_floor_worn_001_nor_gl_1k.jpg",
                         "concrete_floor_worn_001_rough_1k.jpg", (1.6, 1.6), tint=(0.68, 0.70, 0.72, 1))
    bamboo = make_pbr_mat("KentonganBamboo", (0.68, 0.52, 0.27, 1), 0.45, 0,
                          "oak_wood_planks_diff_1k.jpg", "oak_wood_planks_nor_gl_1k.jpg", None,
                          (1.2, 2.4), tint=(0.88, 0.68, 0.36, 1))
    board = make_pbr_mat("JadwalBoard", (0.14, 0.21, 0.17, 1), 0.80, 0)
    jadwal_face = make_pbr_mat("JadwalFace", (1, 1, 1, 1), 0.82, 0, diff_file="jadwal_ronda_diff.png")
    enamel = make_pbr_mat("RondaEnamel", (0.12, 0.35, 0.22, 1), 0.22, 0.25)
    blirik = make_pbr_mat("RondaBlirik", (1, 1, 1, 1), 0.20, 0.25,
                          diff_file="enamel_blirik_diff.png", rough_file="enamel_blirik_rough.png", uv_scale=(1.4, 1.0))
    red_thermos = make_pbr_mat("ThermosVintage", (1, 1, 1, 1), 0.26, 0.28, diff_file="thermos_vintage_diff.png")
    silver_trim = make_pbr_mat("ThermosSilver", (0.82, 0.84, 0.86, 1), 0.22, 0.90)
    ceramic_mug = make_pbr_mat("CoffeeMug", (0.90, 0.87, 0.80, 1), 0.20, 0)
    bulb = make_pbr_mat("RondaBulb", (1, 0.92, 0.68, 1), 0.15, 0, emission=(1, 0.84, 0.50, 1), emission_strength=5.5)

    W, D, PH = 2.52, 2.12, 0.24
    # Brick plinth + beveled edge cap (exact floor top = 0.26m so sidewalk 0.10 + 0.26 = 0.36m!) + front step
    make_box("PlinthBase", (W, D, PH), (0, 0, PH / 2), mat=plinth, bevel=0.015, uv_scale=0.8)
    make_box("PlinthCap", (W + 0.06, D + 0.06, 0.04), (0, 0, PH), mat=stone, bevel=0.01)
    make_box("FrontStep", (1.28, 0.40, 0.14), (0, -D / 2 - 0.18, 0.07), mat=plinth, bevel=0.012, uv_scale=0.8)

    # 4 Carved Stone Umpak Pedestals + Chamfered Timber Posts + Carved Knee Braces
    post_h = 2.06
    px, py = W / 2 - 0.14, D / 2 - 0.14
    for sx in (-1, 1):
        for sy in (-1, 1):
            # Traditional Javanese tapered stone umpak base
            make_cyl(f"Umpak_{sx}_{sy}", 0.11, 0.16, segs=8, loc=(sx * px, sy * py, PH + 0.08),
                     rot=(0, 0, math.pi / 8), mat=stone, r2=0.085, bevel=0.008)
            make_box(f"Post_{sx}_{sy}", (0.125, 0.125, post_h), (sx * px, sy * py, PH + 0.12 + post_h / 2), mat=timber, bevel=0.009)
            make_box(f"BraceX_{sx}_{sy}", (0.075, 0.075, 0.48),
                     (sx * (px - 0.18), sy * py, PH + post_h - 0.14), rot=(0, sx * 0.78, 0), mat=timber, bevel=0.006)
            make_box(f"BraceY_{sx}_{sy}", (0.075, 0.075, 0.48),
                     (sx * px, sy * (py - 0.18), PH + post_h - 0.14), rot=(-sy * 0.78, 0, 0), mat=timber, bevel=0.006)

    top_z = PH + 0.12 + post_h
    make_box("Beam_F", (W + 0.10, 0.14, 0.15), (0, -py, top_z), mat=timber, bevel=0.007)
    make_box("Beam_B", (W + 0.10, 0.14, 0.15), (0, py, top_z), mat=timber, bevel=0.007)
    make_box("Beam_L", (0.14, D + 0.10, 0.15), (-px, 0, top_z), mat=timber, bevel=0.007)
    make_box("Beam_R", (0.14, D + 0.10, 0.15), (px, 0, top_z), mat=timber, bevel=0.007)

    # Slatted bench + woven bamboo gedek lower backrest panels + balustrades
    bench_z = PH + 0.46
    for i in range(4):
        make_box(f"BenchPlank_{i}", (W - 0.24, 0.108, 0.036), (0, py - 0.10 - i * 0.122, bench_z), mat=timber, bevel=0.005)
    for bx in (-0.82, 0.0, 0.82):
        make_box(f"BenchLeg_{bx}", (0.075, 0.48, 0.46), (bx, py - 0.28, PH + 0.23), mat=timber, bevel=0.005)

    # Woven bamboo gedek back/side skirts + top wooden handrail
    make_box("GedekBack", (W - 0.28, 0.035, 0.62), (0, py, PH + 0.34), mat=gedek, bevel=0.004, uv_scale=1.2)
    make_box("GedekLeft", (0.035, D - 0.28, 0.62), (-px, 0, PH + 0.34), mat=gedek, bevel=0.004, uv_scale=1.2)
    make_box("GedekRight", (0.035, D - 0.28, 0.62), (px, 0, PH + 0.34), mat=gedek, bevel=0.004, uv_scale=1.2)

    rail_z = PH + 0.98
    make_box("Rail_Back", (W - 0.14, 0.09, 0.07), (0, py, rail_z), mat=timber, bevel=0.006)
    make_box("Rail_Left", (0.09, D - 0.14, 0.07), (-px, 0, rail_z), mat=timber, bevel=0.006)
    make_box("Rail_Right", (0.09, D - 0.14, 0.07), (px, 0, rail_z), mat=timber, bevel=0.006)
    for i in range(8):
        rx = -px + 0.24 + i * ((W - 0.74) / 7.0)
        make_box(f"SpindleB_{i}", (0.04, 0.03, 0.34), (rx, py, PH + 0.80), mat=timber, bevel=0.004)

    # Exposed timber roof rafters (usuk) under eaves + solid dark roof decking
    ow, od = W / 2 + 0.54, D / 2 + 0.54
    pitch = 0.52  # ~30 degree classic tropical rain pitch
    slope_d = od / math.cos(pitch)
    peak_z = top_z + od * math.tan(pitch) + 0.10

    # Gable / Pitch roof rafters (front & back slopes!)
    for i in range(9):
        rx = -ow + 0.14 + i * ((ow * 2 - 0.28) / 8.0)
        make_box(f"RafterF_{i}", (0.055, slope_d + 0.08, 0.075), (rx, -od / 2, (top_z + peak_z) / 2 - 0.03),
                 rot=(pitch, 0, 0), mat=timber, bevel=0.004)
        make_box(f"RafterB_{i}", (0.055, slope_d + 0.08, 0.075), (rx, od / 2, (top_z + peak_z) / 2 - 0.03),
                 rot=(-pitch, 0, 0), mat=timber, bevel=0.004)

    # Wooden gable end triangles + ornamental lisplang eaves fascia
    make_box("RoofDeckF", (ow * 2, slope_d, 0.035), (0, -od / 2, (top_z + peak_z) / 2 + 0.02), rot=(pitch, 0, 0), mat=timber, bevel=0)
    make_box("RoofDeckB", (ow * 2, slope_d, 0.035), (0, od / 2, (top_z + peak_z) / 2 + 0.02), rot=(-pitch, 0, 0), mat=timber, bevel=0)
    make_box("LisplangF", (ow * 2 + 0.06, 0.04, 0.15), (0, -od, top_z + 0.02), mat=timber, bevel=0.005)
    make_box("LisplangB", (ow * 2 + 0.06, 0.04, 0.15), (0, od, top_z + 0.02), mat=timber, bevel=0.005)

    # GEOMETRY NODES 3D OVERLAPPING CLAY GENTENG TILES ON BOTH SLOPES!
    tile_proto = create_single_clay_tile("GentengProto", clay_tile, tile_w=0.25, tile_l=0.34)

    build_gn_tiled_roof_slope("RondaTilesF", ow * 2 + 0.06, slope_d + 0.08, pitch,
                              (0, -od / 2, (top_z + peak_z) / 2 + 0.065), 0.0, tile_proto, 0.24, 0.28, seed=11)
    build_gn_tiled_roof_slope("RondaTilesB", ow * 2 + 0.06, slope_d + 0.08, pitch,
                              (0, od / 2, (top_z + peak_z) / 2 + 0.065), math.pi, tile_proto, 0.24, 0.28, seed=23)

    # Terracotta ridge cap (bubungan) + twin Javanese ridge end finials (mahkota genteng!)
    make_cyl("RidgeCap", 0.095, ow * 2 + 0.12, segs=12, loc=(0, 0, peak_z + 0.06), rot=(0, math.pi / 2, 0), mat=clay_tile, bevel=0.006)
    for sx in (-1, 1):
        make_cyl(f"Finial_{sx}", 0.065, 0.24, segs=10, loc=(sx * (ow - 0.05), 0, peak_z + 0.18), mat=clay_tile, r2=0.015, bevel=0.004)

    # Storytelling Props inside Pos Ronda: Kentongan, Jadwal Ronda, Thermos + 2 Coffee Mugs, Hanging Enamel Lamp!
    kx, ky = px + 0.16, -py
    make_box("KentArm", (0.30, 0.055, 0.055), (px + 0.10, ky, top_z - 0.18), mat=timber, bevel=0.004)
    make_cyl("KentRope", 0.008, 0.24, segs=8, loc=(kx, ky, top_z - 0.32), mat=bamboo, bevel=0)
    make_cyl("KentBody", 0.072, 0.58, segs=20, loc=(kx, ky, top_z - 0.70), mat=bamboo, bevel=0.008)
    make_box("KentSlit", (0.030, 0.05, 0.36), (kx, ky - 0.056, top_z - 0.70), mat=board, bevel=0.002)
    make_cyl("KentStriker", 0.016, 0.30, segs=10, loc=(kx + 0.10, ky, top_z - 0.72), rot=(0.2, 0.18, 0), mat=bamboo, bevel=0.003)

    # Jadwal Ronda notice board with authentic handwritten chalk schedule texture & chalk tray!
    make_box("JadwalFrame", (0.64, 0.042, 0.46), (-0.54, py - 0.06, PH + 1.50), mat=timber, bevel=0.006)
    make_box("JadwalInner", (0.56, 0.025, 0.38), (-0.54, py - 0.072, PH + 1.50), mat=board, bevel=0.002)
    make_planar_front_quad("JadwalChalkQuad", 0.55, 0.37, (-0.54, py - 0.088, PH + 1.50), jadwal_face)
    make_box("ChalkTray", (0.60, 0.06, 0.025), (-0.54, py - 0.095, PH + 1.28), mat=timber, bevel=0.003)
    make_cyl("ChalkStick", 0.007, 0.065, segs=8, loc=(-0.44, py - 0.105, PH + 1.30), rot=(0, math.pi / 2, 0.15), mat=ceramic_mug, bevel=0)

    # Vintage Floral Thermos (with curved handle & chrome collar) + 2 Blirik Enamel Mugs (with D-handles!)
    tx, ty = 0.88, py - 0.22
    make_cyl("ThermosBody", 0.056, 0.25, segs=20, loc=(tx, ty, bench_z + 0.145), mat=red_thermos, bevel=0.004, cyl_uv=True)
    make_cyl("ThermosCollar", 0.058, 0.024, segs=20, loc=(tx, ty, bench_z + 0.270), mat=silver_trim, r2=0.044, bevel=0.003)
    make_cyl("ThermosCap", 0.044, 0.056, segs=18, loc=(tx, ty, bench_z + 0.305), mat=ceramic_mug, r2=0.040, bevel=0.004)
    make_box("ThermosHandleTop", (0.045, 0.016, 0.016), (tx + 0.065, ty, bench_z + 0.23), mat=ceramic_mug, bevel=0.003)
    make_box("ThermosHandleV", (0.016, 0.016, 0.15), (tx + 0.082, ty, bench_z + 0.155), mat=ceramic_mug, bevel=0.003)
    make_box("ThermosHandleBot", (0.045, 0.016, 0.016), (tx + 0.065, ty, bench_z + 0.085), mat=ceramic_mug, bevel=0.003)

    # Twin Blirik speckled enamel mugs with handles!
    for mx, my, mrot, mmat in [(0.73, py - 0.26, 0.4, blirik), (0.61, py - 0.18, -0.7, blirik)]:
        make_cyl(f"MugBody_{mx}", 0.037, 0.086, segs=18, loc=(mx, my, bench_z + 0.061), mat=mmat, bevel=0.003, cyl_uv=True)
        make_box(f"MugHandle_{mx}", (0.028, 0.010, 0.048), (mx + math.cos(mrot) * 0.044, my + math.sin(mrot) * 0.044, bench_z + 0.062),
                 rot=(0, 0, mrot), mat=enamel, bevel=0.003)

    # Hanging vintage enamel dome lamp + glowing bulb
    make_cyl("LampWire", 0.007, 0.56, segs=8, loc=(0, -0.14, top_z - 0.16), mat=board, bevel=0)
    make_cyl("LampShade", 0.18, 0.09, segs=22, loc=(0, -0.14, top_z - 0.46), mat=enamel, r2=0.038, bevel=0.004)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=14, ring_count=10, radius=0.045, location=(0, -0.14, top_z - 0.50))
    bobj = bpy.context.active_object
    bobj.name = "BulbMesh"
    set_smooth(bobj)
    bobj.data.materials.append(bulb)

    # GEOMETRY NODES MICRO-CLUTTER: Scatter weathered pebbles along ground perimeter strips around Pos Ronda base!
    pmesh = bpy.data.meshes.new("PebbleStrip")
    pstrip = bpy.data.objects.new("PebbleStrip", pmesh)
    bpy.context.collection.objects.link(pstrip)
    bm = bmesh.new()
    # Flat emitter border strips outside left/right/front base edge at z = 0.015
    for sx, sy, w_s, d_s in [
        (-W / 2 - 0.16, 0.0, 0.28, D + 0.35),
        (W / 2 + 0.16, 0.0, 0.28, D + 0.35),
        (-0.95, -D / 2 - 0.18, 0.56, 0.30),
        (0.95, -D / 2 - 0.18, 0.56, 0.30),
    ]:
        v0 = bm.verts.new((sx - w_s / 2, sy - d_s / 2, 0.012))
        v1 = bm.verts.new((sx + w_s / 2, sy - d_s / 2, 0.012))
        v2 = bm.verts.new((sx + w_s / 2, sy + d_s / 2, 0.012))
        v3 = bm.verts.new((sx - w_s / 2, sy + d_s / 2, 0.012))
        bm.faces.new((v0, v1, v2, v3))
    bm.to_mesh(pmesh)
    bm.free()

    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=0.026, location=(0, 0, 0))
    pebble_proto = bpy.context.active_object
    pebble_proto.name = "PebbleProto"
    pebble_proto.scale = (1.35, 0.95, 0.48)
    bpy.ops.object.transform_apply(scale=True)
    set_smooth(pebble_proto)
    pebble_proto.data.materials.append(stone)
    make_gn_scatter(pstrip, pebble_proto, density=14.0, seed=42, scale_min=0.55, scale_max=1.35,
                    align_normal=False, rot_z_random=True, keep_host=False, distance_min=0.14)

    ground_and_export("pos_ronda.glb", exclude_objs=[tile_proto, pebble_proto], center_xy=False)


# ============================================================
# 2. PARAMETRIC KAMPUNG HOUSES (3 Distinct Variants via Geometry Nodes Roofs, Roster Blocks & Shutters!)
# ============================================================
def build_procedural_kampung_house(filename, wall_tint, accent_color, seed=1, has_awning=True, width=5.6):
    clear_scene()
    wall = make_pbr_mat("KH_Wall", (*wall_tint, 1), 0.78, 0,
                        "painted_plaster_wall_diff_1k.jpg", "painted_plaster_wall_nor_gl_1k.jpg", "painted_plaster_wall_rough_1k.jpg",
                        (2.2, 1.6), tint=(*wall_tint, 1))
    clay = make_pbr_mat("KH_Clay", (0.62, 0.27, 0.14, 1), 0.60, 0,
                        "clay_roof_tiles_02_diff_1k.jpg", "clay_roof_tiles_02_nor_gl_1k.jpg", "clay_roof_tiles_02_rough_1k.jpg",
                        (1.0, 1.0), tint=(0.96, 0.66, 0.50, 1))
    wood = make_pbr_mat("KH_Wood", (0.30, 0.19, 0.11, 1), 0.58, 0,
                        "oak_wood_planks_diff_1k.jpg", "oak_wood_planks_nor_gl_1k.jpg", "oak_wood_planks_rough_1k.jpg",
                        (1.6, 1.6), tint=(0.68, 0.48, 0.34, 1))
    fence = make_pbr_mat("KH_Fence", (0.58, 0.56, 0.52, 1), 0.80, 0,
                         "plaster_brick_pattern_diff_1k.jpg", "plaster_brick_pattern_nor_gl_1k.jpg", "plaster_brick_pattern_rough_1k.jpg",
                         (2.6, 1.0))
    accent = make_pbr_mat("KH_Accent", (*accent_color, 1), 0.72, 0,
                          "concrete_floor_worn_001_diff_1k.jpg", "concrete_floor_worn_001_nor_gl_1k.jpg",
                          "concrete_floor_worn_001_rough_1k.jpg", (1.6, 1.6), tint=(*accent_color, 1))
    void_dark = make_pbr_mat("KH_RosterVoid", (0.06, 0.06, 0.07, 1), 0.92, 0)
    iron = make_pbr_mat("KH_Iron", (0.28, 0.30, 0.32, 1), 0.44, 0.75,
                        "corrugated_iron_diff_1k.jpg", "corrugated_iron_nor_gl_1k.jpg",
                        "corrugated_iron_rough_1k.jpg", (2.6, 1.8), tint=(0.68, 0.70, 0.74, 1))
    win_glow = make_pbr_mat("KH_Glow", (1.0, 0.82, 0.48, 1), 0.18, 0, emission=(1.0, 0.76, 0.38, 1), emission_strength=2.6)

    W, D, H = width, 4.4, 3.25
    # Main house shell + lower stone foundation plinth
    make_box("HouseWall", (W, D, H), (0, 0, H / 2 + 0.16), mat=wall, bevel=0.02, uv_scale=0.38)
    make_box("PlinthWall", (W + 0.12, D + 0.12, 0.36), (0, 0, 0.18), mat=fence, bevel=0.015, uv_scale=0.6)

    # Tiled front veranda + chamfered concrete porch columns with accent capitals
    porch_d = 1.35
    make_box("PorchBase", (W + 0.20, porch_d, 0.24), (0, -D / 2 - porch_d / 2, 0.12), mat=fence, bevel=0.015)
    for px in (-W / 2 + 0.32, 0.0, W / 2 - 0.32):
        make_box(f"Col_{px:.1f}", (0.22, 0.22, 2.58), (px, -D / 2 - porch_d + 0.20, 1.50), mat=wall, bevel=0.015)
        make_box(f"ColBase_{px:.1f}", (0.30, 0.30, 0.48), (px, -D / 2 - porch_d + 0.20, 0.46), mat=accent, bevel=0.012)
        make_box(f"ColCap_{px:.1f}", (0.28, 0.28, 0.14), (px, -D / 2 - porch_d + 0.20, 2.75), mat=accent, bevel=0.010)

    # Front teak door with proud recessed door leaf, brass doorknob & Roster ventilation blocks!
    door_x = -W * 0.18
    make_box("DoorFrame", (1.14, 0.14, 2.24), (door_x, -D / 2 - 0.02, 1.32), mat=wood, bevel=0.01)
    make_box("DoorLeaf", (0.94, 0.08, 2.10), (door_x, -D / 2 - 0.08, 1.29), mat=wood, bevel=0.008)
    make_cyl("DoorKnob", 0.032, 0.06, segs=10, loc=(door_x + 0.36, -D / 2 - 0.13, 1.18), rot=(math.pi / 2, 0, 0), mat=accent, bevel=0.004)
    # 3 classic Indonesian 3D HOLLOW perforated concrete Roster ventilation blocks above door!
    for rx_i in (-0.34, 0.0, 0.34):
        make_hollow_roster_block(f"RosterD_{rx_i}", 0.27, 0.14, 0.24, (door_x + rx_i, -D / 2 - 0.04, 2.60), accent, void_dark)

    # Twin Louvered Wooden Windows (Jendela Krepyak) with proud warm glowing glass, muntins, shutters & hollow rosters!
    for wx in (W * 0.14, W * 0.34):
        make_box(f"WinFrame_{wx:.1f}", (0.82, 0.14, 1.26), (wx, -D / 2 - 0.02, 1.72), mat=wood, bevel=0.010)
        make_box(f"WinSill_{wx:.1f}", (0.94, 0.24, 0.08), (wx, -D / 2 - 0.08, 1.09), mat=accent, bevel=0.008)
        make_box(f"WinGlass_{wx:.1f}", (0.64, 0.04, 1.06), (wx, -D / 2 - 0.095, 1.72), mat=win_glow, bevel=0)
        # Window muntin crossbars proud of glass
        make_box(f"MuntV_{wx:.1f}", (0.045, 0.045, 1.10), (wx, -D / 2 - 0.115, 1.72), mat=wood, bevel=0.003)
        make_box(f"MuntH_{wx:.1f}", (0.68, 0.045, 0.045), (wx, -D / 2 - 0.115, 1.72), mat=wood, bevel=0.003)
        # Paired angled Javanese louvered wooden shutters (daun jendela krepyak) flanking each window!
        for sh_s in (-1, 1):
            make_box(f"Shutter_{wx:.1f}_{sh_s}", (0.28, 0.036, 1.14),
                     (wx + sh_s * 0.44, -D / 2 - 0.14, 1.72), rot=(0, 0, sh_s * 0.38), mat=wood, bevel=0.004)
        # 2 perforated hollow Roster ventilation blocks above each window
        for ro_s in (-0.16, 0.16):
            make_hollow_roster_block(f"RosterW_{wx:.1f}_{ro_s}", 0.28, 0.14, 0.22,
                                     (wx + ro_s, -D / 2 - 0.04, 2.54), accent, void_dark)

    # Optional corrugated porch awning (Kanopi Seng) for variety across neighbors!
    if has_awning:
        make_box("PorchCanopy", (W * 0.62, 1.15, 0.04), (W * 0.14, -D / 2 - porch_d - 0.35, 2.56),
                 rot=(0.18, 0, 0), mat=iron, bevel=0.004)
        for sx in (-W * 0.15, W * 0.42):
            make_cyl(f"CanopyPost_{sx:.1f}", 0.032, 2.48, segs=10, loc=(sx, -D / 2 - porch_d - 0.85, 1.24), mat=iron, bevel=0)

    # GEOMETRY NODES 3D TILED GABLE ROOF (Real instanced clay genteng rows + ridge cap + lisplang!)
    ow = W / 2 + 0.56
    od_f = D / 2 + porch_d + 0.42
    od_b = D / 2 + 0.55
    pitch = 0.46
    slope_f = (od_f + 0.15) / math.cos(pitch)
    slope_b = (od_b + 0.15) / math.cos(pitch)
    eave_z = H + 0.12
    peak_z = eave_z + ((od_f + od_b) * 0.5) * math.tan(pitch)
    ridge_y = (od_b - od_f) * 0.5

    # Solid timber roof deck underneath tiles + fascia boards (lisplang)
    make_box("DeckF", (ow * 2, slope_f, 0.06), (0, ridge_y - od_f * 0.5, (eave_z + peak_z) * 0.5), rot=(pitch, 0, 0), mat=wood, bevel=0)
    make_box("DeckB", (ow * 2, slope_b, 0.06), (0, ridge_y + od_b * 0.5, (eave_z + peak_z) * 0.5), rot=(-pitch, 0, 0), mat=wood, bevel=0)
    make_box("LisplangF", (ow * 2 + 0.06, 0.05, 0.18), (0, -D / 2 - porch_d - 0.38, eave_z - 0.08), mat=wood, bevel=0.005)
    # True triangular gable wall infill prisms (never pokes through sloped clay roof tiles!)
    for sx in (-1, 1):
        gmesh = bpy.data.meshes.new(f"GableSide_{sx}")
        gobj = bpy.data.objects.new(f"GableSide_{sx}", gmesh)
        bpy.context.collection.objects.link(gobj)
        bm = bmesh.new()
        x0 = sx * (W / 2 - 0.18)
        x1 = sx * (W / 2 - 0.02)
        if x0 > x1:
            x0, x1 = x1, x0
        y_front = -D / 2 - 0.05
        y_back = D / 2 + 0.05
        z_base = eave_z - 0.08
        z_top = peak_z - 0.14
        v0 = bm.verts.new((x0, y_front, z_base))
        v1 = bm.verts.new((x0, y_back, z_base))
        v2 = bm.verts.new((x0, ridge_y, z_top))
        v3 = bm.verts.new((x1, y_front, z_base))
        v4 = bm.verts.new((x1, y_back, z_base))
        v5 = bm.verts.new((x1, ridge_y, z_top))
        bm.faces.new((v0, v1, v2))
        bm.faces.new((v5, v4, v3))
        bm.faces.new((v0, v3, v4, v1))
        bm.faces.new((v1, v4, v5, v2))
        bm.faces.new((v2, v5, v3, v0))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(gmesh)
        bm.free()
        add_box_uv(gobj, 0.4)
        set_smooth(gobj)
        gobj.data.materials.append(wall)

    tile_proto = create_single_clay_tile("KH_TileProto", clay, tile_w=0.34, tile_l=0.44)

    build_gn_tiled_roof_slope("KHTilesF", ow * 2 + 0.08, slope_f, pitch,
                              (0, ridge_y - od_f * 0.5, (eave_z + peak_z) * 0.5 + 0.06), 0.0, tile_proto, 0.34, 0.40, seed=seed * 7)
    build_gn_tiled_roof_slope("KHTilesB", ow * 2 + 0.08, slope_b, pitch,
                              (0, ridge_y + od_b * 0.5, (eave_z + peak_z) * 0.5 + 0.06), math.pi, tile_proto, 0.34, 0.40, seed=seed * 13)
    make_cyl("KHRidge", 0.11, ow * 2 + 0.14, segs=12, loc=(0, ridge_y, peak_z + 0.06), rot=(0, math.pi / 2, 0), mat=clay, bevel=0.006)

    # Front brick garden fence with stone pillars & iron picket gate bars!
    fy = -D / 2 - porch_d - 1.05
    make_box("FenceL", (W * 0.38, 0.20, 1.08), (-W * 0.30, fy, 0.54), mat=fence, bevel=0.012)
    make_box("FenceR", (W * 0.38, 0.20, 1.08), (W * 0.30, fy, 0.54), mat=fence, bevel=0.012)
    for px in (-W * 0.49, -W * 0.11, W * 0.11, W * 0.49):
        make_box(f"GatePier_{px:.1f}", (0.30, 0.30, 1.32), (px, fy, 0.66), mat=accent, bevel=0.015)
    # Iron fence gate pickets
    for i in range(6):
        gx = -W * 0.09 + i * ((W * 0.18) / 5.0)
        make_cyl(f"GateBar_{i}", 0.014, 1.06, segs=6, loc=(gx, fy, 0.58), mat=iron, bevel=0)

    ground_and_export(filename, exclude_objs=[tile_proto])


# ============================================================
# 3. JAVANESE TEAK GLASS BUFFET CABINET (Lemari Pajangan Ruang Makan!)
# ============================================================
def build_wooden_buffet():
    clear_scene()
    teak = make_pbr_mat("BuffetTeak", (0.34, 0.19, 0.10, 1), 0.45, 0,
                        "oak_wood_planks_diff_1k.jpg", "oak_wood_planks_nor_gl_1k.jpg", "oak_wood_planks_rough_1k.jpg",
                        (1.8, 1.8), tint=(0.66, 0.46, 0.30, 1))
    brass = make_pbr_mat("BuffetBrass", (0.82, 0.65, 0.30, 1), 0.25, 0.88)
    glass = make_pbr_mat("BuffetGlass", (0.86, 0.94, 0.95, 1), 0.08, 0, transmission=0.72)
    ceramic = make_pbr_mat("BuffetPlate", (0.94, 0.92, 0.87, 1), 0.18, 0)
    radio_wood = make_pbr_mat("RadioCase", (0.28, 0.18, 0.13, 1), 0.48, 0)
    radio_grille = make_pbr_mat("RadioGrille", (0.76, 0.68, 0.52, 1), 0.72, 0.1)

    W, D, H = 1.56, 0.52, 1.12
    # Main beveled carcass + raised tapered legs + decorative crown top overhang
    make_box("BuffetTop", (W + 0.06, D + 0.05, 0.048), (0, 0, H), mat=teak, bevel=0.008)
    make_box("BuffetBody", (W, D - 0.02, H - 0.16), (0, 0.01, H / 2 + 0.06), mat=teak, bevel=0.008)
    for sx in (-1, 1):
        for sy in (-1, 1):
            make_cyl(f"BLeg_{sx}_{sy}", 0.028, 0.15, segs=10, loc=(sx * (W / 2 - 0.08), sy * (D / 2 - 0.08), 0.075),
                     mat=teak, r2=0.034, bevel=0.003)

    # 3 Drawers across top tier with brass cup pulls
    for i, dx in enumerate((-0.48, 0.0, 0.48)):
        make_box(f"Drawer_{i}", (0.44, 0.03, 0.18), (dx, -D / 2 - 0.005, H - 0.15), mat=teak, bevel=0.005)
        make_box(f"Pull_{i}", (0.09, 0.025, 0.025), (dx, -D / 2 - 0.025, H - 0.15), mat=brass, bevel=0.004)

    # 3 Lower Framed Doors (center glass display window showing stacked bowls, outer paneled doors!)
    for i, dx in enumerate((-0.48, 0.0, 0.48)):
        make_box(f"DoorFrame_{i}", (0.44, 0.028, 0.64), (dx, -D / 2 - 0.004, 0.48), mat=teak, bevel=0.005)
        if i == 1:
            make_box("GlassPane", (0.34, 0.015, 0.52), (dx, -D / 2 - 0.014, 0.48), mat=glass, bevel=0)
        make_cyl(f"Knob_{i}", 0.016, 0.028, segs=12, loc=(dx + (0.16 if i != 2 else -0.16), -D / 2 - 0.025, 0.52),
                 rot=(math.pi / 2, 0, 0), mat=brass, bevel=0.003)

    # Vintage Indonesian Transistor Radio resting on left side of buffet top!
    rx, ry, rz = -0.44, 0.0, H + 0.024
    make_box("RadioBody", (0.36, 0.18, 0.22), (rx, ry, rz + 0.11), rot=(0, 0, 0.08), mat=radio_wood, bevel=0.012)
    make_box("RadioFace", (0.20, 0.02, 0.14), (rx - 0.05, ry - 0.088, rz + 0.11), rot=(0, 0, 0.08), mat=radio_grille, bevel=0.003)
    make_cyl("RadioDial1", 0.024, 0.024, segs=14, loc=(rx + 0.10, ry - 0.092, rz + 0.14), rot=(math.pi / 2, 0, 0.08), mat=brass, bevel=0.003)
    make_cyl("RadioDial2", 0.024, 0.024, segs=14, loc=(rx + 0.10, ry - 0.092, rz + 0.07), rot=(math.pi / 2, 0, 0.08), mat=brass, bevel=0.003)
    make_cyl("RadioAntenna", 0.004, 0.42, segs=6, loc=(rx + 0.14, ry + 0.04, rz + 0.36), rot=(0.15, 0.25, 0), mat=brass, bevel=0)

    # Stack of ceramic plates on center of buffet top
    for k in range(4):
        make_cyl(f"PlateStack_{k}", 0.115, 0.018, segs=20, loc=(0.08, 0.02, rz + 0.012 + k * 0.020), mat=ceramic, bevel=0.003)

    ground_and_export("wooden_buffet.glb")


# ============================================================
# 4. INDONESIAN UTILITY POLE + STREETLAMP + ALLEY SIGN (Tiang Listrik Kampung)
# ============================================================
def build_utility_pole():
    clear_scene()
    concrete = make_pbr_mat("PoleConcrete", (0.62, 0.64, 0.66, 1), 0.80, 0,
                            "concrete_floor_worn_001_diff_1k.jpg", "concrete_floor_worn_001_nor_gl_1k.jpg",
                            "concrete_floor_worn_001_rough_1k.jpg", (1.2, 5.0))
    steel = make_pbr_mat("PoleSteel", (0.34, 0.37, 0.40, 1), 0.40, 0.82,
                         "corrugated_iron_diff_1k.jpg", "corrugated_iron_nor_gl_1k.jpg",
                         "corrugated_iron_rough_1k.jpg", (2.0, 2.0), tint=(0.56, 0.60, 0.64, 1))
    ceramic = make_pbr_mat("InsulatorWhite", (0.88, 0.90, 0.92, 1), 0.18, 0)
    sign_green = make_pbr_mat("GangSignGreen", (0.10, 0.38, 0.21, 1), 0.32, 0.15)
    sign_face = make_pbr_mat("GangSignFace", (1, 1, 1, 1), 0.30, 0.12, diff_file="alley_sign_diff.png")
    lamp_emit = make_pbr_mat("StreetBulbEmit", (1.0, 0.90, 0.65, 1), 0.12, 0, emission=(1.0, 0.84, 0.52, 1), emission_strength=6.5)

    # Tapered octagonal Indonesian concrete pole with anti-climb steel rings
    make_cyl("PoleShaft", 0.145, 6.2, segs=12, loc=(0, 0, 3.1), mat=concrete, r2=0.088, bevel=0.006)
    for rz in (1.8, 3.8, 5.2):
        make_cyl(f"PoleBand_{rz}", 0.125, 0.06, segs=12, loc=(0, 0, rz), mat=steel, bevel=0.004)

    # Galvanized power cross-arm + 3 stacked porcelain insulators at z=5.55
    make_box("CrossArm", (1.35, 0.075, 0.075), (0, 0, 5.55), mat=steel, bevel=0.005)
    for sx in (-0.54, 0.0, 0.54):
        make_cyl(f"Insulator_{sx}", 0.042, 0.14, segs=12, loc=(sx, 0, 5.66), mat=ceramic, r2=0.032, bevel=0.006)
        make_cyl(f"InsSkirt_{sx}", 0.062, 0.025, segs=12, loc=(sx, 0, 5.65), mat=ceramic, bevel=0.003)

    # Curved gooseneck streetlamp arm + cobra-head housing + warm glowing lens!
    make_cyl("LampArm", 0.026, 1.48, segs=10, loc=(0, -0.68, 4.88), rot=(1.28, 0, 0), mat=steel, bevel=0.003)
    make_box("CobraHead", (0.24, 0.48, 0.11), (0, -1.36, 5.06), mat=steel, bevel=0.018)
    make_box("CobraLens", (0.18, 0.36, 0.04), (0, -1.36, 4.99), mat=lamp_emit, bevel=0.008)

    # Electrical junction meter box + authentic textured Indonesian alley name sign ("GG. MELATI RT 04")!
    make_box("MeterBox", (0.28, 0.18, 0.38), (0, -0.18, 2.25), mat=steel, bevel=0.010)
    make_box("AlleySign", (0.62, 0.026, 0.20), (0.36, -0.05, 3.15), mat=sign_green, bevel=0.004)
    make_planar_front_quad("AlleySignFace", 0.60, 0.19, (0.36, -0.066, 3.15), sign_face)

    ground_and_export("utility_pole.glb", center_xy=False)


# ============================================================
# 5. GEOMETRY NODES CRISPY FRIED CHICKEN DRUMSTICK (Paha Ayam Goreng Renyah!)
# ============================================================
def build_procedural_fried_chicken():
    clear_scene()
    crust = make_pbr_mat("ChickenCrust", (0.70, 0.35, 0.10, 1), 0.44, 0)
    flake_mat = make_pbr_mat("CrispyFlake", (0.56, 0.25, 0.07, 1), 0.50, 0)
    bone = make_pbr_mat("ChickenBone", (0.90, 0.85, 0.74, 1), 0.52, 0)

    # Smooth organic sculpted drumstick meat base
    mesh = bpy.data.meshes.new("ChickenMeat")
    meat = bpy.data.objects.new("ChickenMeat", mesh)
    bpy.context.collection.objects.link(meat)
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=24, v_segments=16, radius=1.0)
    for v in bm.verts:
        x = v.co.x * 0.058
        # Teardrop taper toward protruding bone at +X
        t = (v.co.x + 1.0) * 0.5  # 0=meaty end, 1=bone end
        rad_mul = 0.036 * (1.0 - 0.65 * (t ** 1.5)) + 0.008
        y = v.co.y * rad_mul
        z = v.co.z * rad_mul * 0.92
        v.co = Vector((x, y, z))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    set_smooth(meat)
    meat.data.materials.append(crust)

    # GEOMETRY NODES CRISPY BREADING FLAKES SCATTERED OVER MEAT!
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=0.0068, location=(0, 0, 0))
    flake = bpy.context.active_object
    flake.name = "CrispyFlakeProto"
    flake.scale = (1.45, 0.92, 0.50)
    bpy.ops.object.transform_apply(scale=True)
    set_smooth(flake)
    flake.data.materials.append(flake_mat)
    make_gn_scatter(meat, flake, density=22000.0, seed=9, scale_min=0.55, scale_max=1.35,
                    align_normal=True, keep_host=True, distance_min=0.0085)

    # Anatomical white knuckle bone stem + condyles
    make_cyl("BoneStem", 0.0068, 0.042, segs=12, loc=(0.068, 0, 0), rot=(0, math.pi / 2, 0), mat=bone, r2=0.0078, bevel=0.001)
    for sy in (-0.0062, 0.0062):
        bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=8, radius=0.0088, location=(0.089, sy, 0))
        kn = bpy.context.active_object
        set_smooth(kn)
        kn.data.materials.append(bone)

    ground_and_export("fried_chicken.glb", exclude_objs=[flake])


if __name__ == "__main__":
    print("=== RUNNING BLENDER 4.2 GEOMETRY NODES PROCEDURAL ARCHITECTURE PIPELINE ===")
    build_procedural_pos_ronda()
    build_procedural_kampung_house("kampung_house_a.glb", (0.89, 0.82, 0.70), (0.62, 0.42, 0.28), seed=1, has_awning=True, width=5.6)
    build_procedural_kampung_house("kampung_house_b.glb", (0.76, 0.83, 0.78), (0.34, 0.48, 0.42), seed=2, has_awning=False, width=5.2)
    build_procedural_kampung_house("kampung_house_c.glb", (0.87, 0.77, 0.64), (0.58, 0.34, 0.26), seed=3, has_awning=True, width=5.8)
    build_wooden_buffet()
    build_utility_pole()
    build_procedural_fried_chicken()
    print("=== ALL PROCEDURAL ARCHITECTURE & PROP GLBs EXPORTED ===")
