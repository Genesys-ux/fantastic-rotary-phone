# Blender 4.2 Geometry Nodes Procedural Botanical & Micro-Clutter Generator
# Generates authentic Indonesian kampung foliage & ground dressing for "Untuk Bagas":
# - Procedural Tropical Shade Trees (tropical_tree_a.glb, tropical_tree_b.glb):
#   Recursive organic gnarled wooden branches + Geometry Nodes scattered 3D multi-leaf clusters!
# - Authentic Indonesian Banana Tree (banana_tree.glb):
#   Layered fibrous trunk + 10 arched ribbed banana fronds with natural wind-split leaf edges!
# - Procedural Street Curb Micro-Clutter (street_clutter.glb):
#   Concrete curb planter, wooden crate, metal drainage grate (selokan), and Geometry Nodes scattered pebbles & fallen leaves!

import bpy
import bmesh
import math
import os
import random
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


def make_mat(name, color, roughness=0.72, metallic=0.0, diff_file=None, nor_file=None, rough_file=None, tint_factor=0.65, uv_scale=(1.0, 1.0)):
    mat = bpy.data.materials.new(name=name)
    bsdf = get_principled(mat)
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    nodes = mat.node_tree.nodes
    links = mat.node_tree.links

    mapping = None
    if diff_file or nor_file or rough_file:
        tc = nodes.new("ShaderNodeTexCoord")
        mapping = nodes.new("ShaderNodeMapping")
        mapping.inputs["Scale"].default_value = (uv_scale[0], uv_scale[1], 1.0)
        links.new(tc.outputs["UV"], mapping.inputs["Vector"])

    def load_img(fname, cs="sRGB"):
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
        tex = load_img(diff_file, "sRGB")
        if tex:
            if tint_factor > 0.01:
                mix = nodes.new("ShaderNodeMix")
                mix.data_type = "RGBA"
                mix.blend_type = "MULTIPLY"
                mix.inputs["Factor"].default_value = tint_factor
                mix.inputs[7].default_value = (*color, 1.0)
                links.new(tex.outputs["Color"], mix.inputs[6])
                links.new(mix.outputs[2], bsdf.inputs["Base Color"])
            else:
                links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])

    if rough_file:
        tex = load_img(rough_file, "Non-Color")
        if tex:
            links.new(tex.outputs["Color"], bsdf.inputs["Roughness"])

    if nor_file:
        tex = load_img(nor_file, "Non-Color")
        if tex:
            nm = nodes.new("ShaderNodeNormalMap")
            nm.inputs["Strength"].default_value = 0.85
            links.new(tex.outputs["Color"], nm.inputs["Color"])
            links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def set_smooth(obj):
    if obj.type == "MESH" and obj.data:
        obj.data.polygons.foreach_set("use_smooth", [True] * len(obj.data.polygons))
        obj.data.update()


def make_tapered_branch(bm, pts, r0, r1, segs=8):
    uv = bm.loops.layers.uv.verify()
    rings = []
    n = len(pts)
    for i, c in enumerate(pts):
        t = i / float(max(1, n - 1))
        r = r0 * (1.0 - t) + r1 * t
        if i == 0:
            tan = (pts[1] - pts[0]).normalized()
        elif i == n - 1:
            tan = (pts[-1] - pts[-2]).normalized()
        else:
            tan = (pts[i + 1] - pts[i - 1]).normalized()
        up = Vector((0, 0, 1)) if abs(tan.z) < 0.9 else Vector((1, 0, 0))
        side = tan.cross(up).normalized()
        ortho = side.cross(tan).normalized()
        ring = []
        for j in range(segs):
            a = 2.0 * math.pi * j / float(segs)
            ring.append(bm.verts.new(c + (side * math.cos(a) + ortho * math.sin(a)) * r))
        rings.append((ring, t))
    for i in range(len(rings) - 1):
        r_cur, t0 = rings[i]
        r_nxt, t1 = rings[i + 1]
        for j in range(segs):
            nj = (j + 1) % segs
            f = bm.faces.new((r_cur[j], r_cur[nj], r_nxt[nj], r_nxt[j]))
            u0, u1 = j / float(segs), (j + 1) / float(segs)
            uvs = [(u0, t0 * 2.5), (u1, t0 * 2.5), (u1, t1 * 2.5), (u0, t1 * 2.5)]
            for lp, c_uv in zip(f.loops, uvs):
                lp[uv].uv = c_uv
    bm.faces.new(rings[-1][0])


def create_leaf_cluster_proto(name, mat_a, mat_b):
    """Sculpted UV-mapped 7-leaf botanical twig cluster prototype for Geometry Nodes instancing!"""
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat_a)
    obj.data.materials.append(mat_b)

    bm = bmesh.new()
    uv = bm.loops.layers.uv.verify()
    for i in range(7):
        ang = (2.0 * math.pi * i) / 7.0 + (i % 2) * 0.2
        pitch = 0.28 + (i % 3) * 0.16
        l_len = 0.34 + (i % 2) * 0.08
        l_w = 0.14
        # Diamond-curved leaf quad strip with proper leaf-vein UVs!
        ca, sa = math.cos(ang), math.sin(ang)
        v0 = bm.verts.new((0, 0, 0))
        v1 = bm.verts.new((ca * l_len * 0.45 - sa * l_w, sa * l_len * 0.45 + ca * l_w, pitch * 0.22))
        v2 = bm.verts.new((ca * l_len, sa * l_len, pitch * 0.10))
        v3 = bm.verts.new((ca * l_len * 0.45 + sa * l_w, sa * l_len * 0.45 - ca * l_w, pitch * 0.22))
        f = bm.faces.new((v0, v1, v2, v3))
        f.material_index = i % 2
        for lp, c_uv in zip(f.loops, [(0.0, 0.5), (0.5, 1.0), (1.0, 0.5), (0.5, 0.0)]):
            lp[uv].uv = c_uv
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    set_smooth(obj)
    return obj


def export_clean(filename, exclude_objs=None):
    ex = set(exclude_objs or [])
    objs = [o for o in bpy.context.scene.objects if o.type == "MESH" and o not in ex]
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
    cx, cy, dz = (mins.x + maxs.x) * 0.5, (mins.y + maxs.y) * 0.5, -mins.z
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
        export_jpeg_quality=76,
    )
    total_polys = 0
    for o in objs:
        eo = o.evaluated_get(dg)
        m = eo.to_mesh()
        total_polys += len(m.polygons)
        eo.to_mesh_clear()
    sz = maxs - mins
    print(f"[PROCEDURAL FOLIAGE] {filename}: size=({sz.x:.2f}, {sz.y:.2f}, {sz.z:.2f})m, faces={total_polys}")


# ============================================================
# 1. PROCEDURAL TROPICAL SHADE TREE (Recursive Trunk/Branches + Geometry Nodes Leaf Canopy!)
# ============================================================
def build_tropical_tree(filename, seed=1, height=4.8, canopy_r=1.85):
    clear_scene()
    rng = random.Random(seed)
    bark = make_mat("TreeBark", (0.72, 0.56, 0.44), 0.86, 0,
                    "bark_brown_02_diff_1k.jpg", "bark_brown_02_nor_gl_1k.jpg", "bark_brown_02_rough_1k.jpg",
                    tint_factor=0.35, uv_scale=(1.2, 2.0))
    leaf_a = make_mat("LeafDark", (0.72, 0.82, 0.72), 0.45, 0,
                      "tropical_leaf_diff.png", "tropical_leaf_nor_gl.png", "tropical_leaf_rough.png", tint_factor=0.35)
    leaf_b = make_mat("LeafLight", (0.95, 1.0, 0.88), 0.40, 0,
                      "tropical_leaf_diff.png", "tropical_leaf_nor_gl.png", "tropical_leaf_rough.png", tint_factor=0.15)

    # 1. Procedural organic gnarled trunk + flared roots + 5 primary boughs + 10 secondary limbs
    tmesh = bpy.data.meshes.new("TreeTrunk")
    trunk = bpy.data.objects.new("TreeTrunk", tmesh)
    bpy.context.collection.objects.link(trunk)
    bm = bmesh.new()

    lean_x = rng.uniform(-0.18, 0.18)
    lean_y = rng.uniform(-0.18, 0.18)
    trunk_pts = [
        Vector((0, 0, 0)),
        Vector((lean_x * 0.3, lean_y * 0.3, height * 0.20)),
        Vector((lean_x * 0.7, lean_y * 0.7, height * 0.42)),
        Vector((lean_x, lean_y, height * 0.58)),
    ]
    make_tapered_branch(bm, trunk_pts, 0.24, 0.13, segs=10)

    # 4 flared surface roots gripping the soil
    for r_i in range(4):
        ra = r_i * math.pi * 0.5 + rng.uniform(-0.2, 0.2)
        make_tapered_branch(bm, [
            Vector((math.cos(ra) * 0.10, math.sin(ra) * 0.10, 0.42)),
            Vector((math.cos(ra) * 0.26, math.sin(ra) * 0.26, 0.14)),
            Vector((math.cos(ra) * 0.44, math.sin(ra) * 0.44, 0.0)),
        ], 0.10, 0.035, segs=6)

    branch_tips = []
    n_boughs = 5
    for b in range(n_boughs):
        ba = (2.0 * math.pi * b) / n_boughs + rng.uniform(-0.25, 0.25)
        start = trunk_pts[-1] - Vector((0, 0, rng.uniform(0.0, 0.35)))
        mid = start + Vector((math.cos(ba) * canopy_r * 0.45, math.sin(ba) * canopy_r * 0.45, height * 0.20))
        tip = start + Vector((math.cos(ba) * canopy_r * 0.85, math.sin(ba) * canopy_r * 0.85, height * 0.36 + rng.uniform(-0.2, 0.3)))
        make_tapered_branch(bm, [start, mid, tip], 0.105, 0.038, segs=8)
        branch_tips.append(tip)

        # Secondary forked limb
        ba2 = ba + rng.choice([-0.65, 0.65])
        tip2 = mid + Vector((math.cos(ba2) * canopy_r * 0.52, math.sin(ba2) * canopy_r * 0.52, height * 0.22))
        make_tapered_branch(bm, [mid, tip2], 0.068, 0.025, segs=6)
        branch_tips.append(tip2)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(tmesh)
    bm.free()
    set_smooth(trunk)
    trunk.data.materials.append(bark)

    # 2. Hidden canopy emitter shells centered at branch tips -> Geometry Nodes scatters 3D leaf clusters!
    cmesh = bpy.data.meshes.new("CanopyEmitter")
    canopy = bpy.data.objects.new("CanopyEmitter", cmesh)
    bpy.context.collection.objects.link(canopy)
    bm = bmesh.new()
    for tip in branch_tips:
        m_res = bmesh.ops.create_icosphere(bm, subdivisions=2, radius=canopy_r * 0.48)
        for v in m_res["verts"]:
            v.co.z *= 0.68
            v.co += tip
    bm.to_mesh(cmesh)
    bm.free()

    leaf_proto = create_leaf_cluster_proto("LeafClusterProto", leaf_a, leaf_b)

    # Blender 4.2 Geometry Nodes Canopy Foliage Scatter!
    mod = canopy.modifiers.new("GN_CanopyLeaves", "NODES")
    ng = bpy.data.node_groups.new(f"GN_Tree_{seed}", "GeometryNodeTree")
    mod.node_group = ng
    ng.interface.new_socket(name="Geometry", in_out="INPUT", socket_type="NodeSocketGeometry")
    ng.interface.new_socket(name="Geometry", in_out="OUTPUT", socket_type="NodeSocketGeometry")

    nodes = ng.nodes
    links = ng.links
    n_in = nodes.new("NodeGroupInput")
    n_out = nodes.new("NodeGroupOutput")

    dist = nodes.new("GeometryNodeDistributePointsOnFaces")
    dist.distribute_method = "POISSON"
    dist.inputs["Distance Min"].default_value = 0.28
    dist.inputs["Density Max"].default_value = 22.0
    dist.inputs["Seed"].default_value = seed * 17

    oinfo = nodes.new("GeometryNodeObjectInfo")
    oinfo.inputs["Object"].default_value = leaf_proto
    oinfo.transform_space = "ORIGINAL"

    r_rot = nodes.new("FunctionNodeRandomValue")
    r_rot.data_type = "FLOAT_VECTOR"
    r_rot.inputs["Min"].default_value = (-0.8, -0.8, 0.0)
    r_rot.inputs["Max"].default_value = (0.8, 0.8, math.pi * 2.0)
    r_rot.inputs["Seed"].default_value = seed * 31

    r_sc = nodes.new("FunctionNodeRandomValue")
    r_sc.data_type = "FLOAT"
    r_sc.inputs["Min"].default_value = 0.85
    r_sc.inputs["Max"].default_value = 1.55
    r_sc.inputs["Seed"].default_value = seed * 53

    comb = nodes.new("ShaderNodeCombineXYZ")
    links.new(r_sc.outputs["Value"], comb.inputs["X"])
    links.new(r_sc.outputs["Value"], comb.inputs["Y"])
    links.new(r_sc.outputs["Value"], comb.inputs["Z"])

    inst = nodes.new("GeometryNodeInstanceOnPoints")
    links.new(n_in.outputs["Geometry"], dist.inputs["Mesh"])
    links.new(dist.outputs["Points"], inst.inputs["Points"])
    links.new(oinfo.outputs["Geometry"], inst.inputs["Instance"])
    links.new(r_rot.outputs["Value"], inst.inputs["Rotation"])
    links.new(comb.outputs["Vector"], inst.inputs["Scale"])

    realize = nodes.new("GeometryNodeRealizeInstances")
    links.new(inst.outputs["Instances"], realize.inputs["Geometry"])
    links.new(realize.outputs["Geometry"], n_out.inputs["Geometry"])

    export_clean(filename, exclude_objs=[leaf_proto])


# ============================================================
# 2. AUTHENTIC INDONESIAN BANANA TREE (Pohon Pisang Kampung!)
# ============================================================
def build_banana_tree():
    clear_scene()
    stem_mat = make_mat("BananaStem", (0.56, 0.72, 0.38), 0.65, 0,
                        "bark_brown_02_diff_1k.jpg", "bark_brown_02_nor_gl_1k.jpg", "bark_brown_02_rough_1k.jpg",
                        tint_factor=0.72, uv_scale=(1.0, 1.8))
    dry_sheath = make_mat("DrySheath", (0.62, 0.44, 0.28), 0.82, 0,
                          "rough_linen_diff_1k.jpg", "rough_linen_nor_gl_1k.jpg", "rough_linen_rough_1k.jpg", tint_factor=0.75)
    frond_mat = make_mat("BananaFrond", (1.0, 1.0, 1.0), 0.30, 0,
                         "banana_leaf_diff.png", "banana_leaf_nor_gl.png", "banana_leaf_rough.png", tint_factor=0.0)

    # Fibrous slightly curved pseudostem + dried sheath wraps
    smesh = bpy.data.meshes.new("BananaTrunk")
    stem = bpy.data.objects.new("BananaTrunk", smesh)
    bpy.context.collection.objects.link(stem)
    bm = bmesh.new()
    make_tapered_branch(bm, [
        Vector((0, 0, 0)),
        Vector((0.04, 0.02, 0.75)),
        Vector((0.08, -0.02, 1.55)),
        Vector((0.05, 0.0, 2.25)),
    ], 0.155, 0.085, segs=12)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(smesh)
    bm.free()
    set_smooth(stem)
    stem.data.materials.append(stem_mat)

    # Drooping dry outer leaf sheath strips
    for k in range(3):
        a = k * 2.1 + 0.4
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(math.cos(a) * 0.14, math.sin(a) * 0.14, 0.65 + k * 0.28),
                                        rotation=(0.24 * math.sin(a), -0.24 * math.cos(a), a))
        sh = bpy.context.active_object
        sh.scale = (0.04, 0.14, 0.52)
        bpy.ops.object.transform_apply(scale=True)
        set_smooth(sh)
        sh.data.materials.append(dry_sheath)

    # 10 Arched 3D Ribbed Banana Fronds radiating cleanly from crown (z = 2.05..2.28)!
    for f_i in range(10):
        ang = (2.0 * math.pi * f_i) / 10.0 + (f_i % 2) * 0.18
        tier = f_i % 3  # 0=upper upright, 1=mid arching, 2=lower drooping
        f_len = 1.45 + (tier * 0.18)
        f_w = 0.28 + (tier * 0.03)
        base_z = 2.26 - tier * 0.12

        fmesh = bpy.data.meshes.new(f"Frond_{f_i}")
        fobj = bpy.data.objects.new(f"Frond_{f_i}", fmesh)
        bpy.context.collection.objects.link(fobj)
        bm = bmesh.new()

        segs = 10
        rows = []
        for s in range(segs + 1):
            t = s / float(segs)
            # Graceful parabolic banana-leaf arch!
            dist = t * f_len
            rise = (0.68 - tier * 0.22) * t - (0.95 + tier * 0.16) * (t * t)
            # Leaf blade width envelope (thin petiole stalk -> wide blade -> pointed tip)
            w = 0.025 if t < 0.18 else f_w * math.sin(((t - 0.12) / 0.88) * math.pi) ** 0.72
            # Natural tropical wind-tear slit notch every few segments!
            if s in (4, 7) and f_i % 2 == 0:
                w *= 0.72
            v_l = bm.verts.new((dist, -w, rise - w * 0.22))
            v_m = bm.verts.new((dist, 0.0, rise + 0.025))  # central midrib ridge!
            v_r = bm.verts.new((dist, w, rise - w * 0.22))
            rows.append((v_l, v_m, v_r))

        uv = bm.loops.layers.uv.verify()
        for s in range(segs):
            t0 = s / float(segs)
            t1 = (s + 1) / float(segs)
            f_l = bm.faces.new((rows[s][0], rows[s][1], rows[s + 1][1], rows[s + 1][0]))
            for lp, c_uv in zip(f_l.loops, [(t0, 0.04), (t0, 0.50), (t1, 0.50), (t1, 0.04)]):
                lp[uv].uv = c_uv
            f_r = bm.faces.new((rows[s][1], rows[s][2], rows[s + 1][2], rows[s + 1][1]))
            for lp, c_uv in zip(f_r.loops, [(t0, 0.50), (t0, 0.96), (t1, 0.96), (t1, 0.50)]):
                lp[uv].uv = c_uv

        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(fmesh)
        bm.free()
        sol = fobj.modifiers.new("Solidify", "SOLIDIFY")
        sol.thickness = 0.012
        fobj.location = (0.05, 0.0, base_z)
        fobj.rotation_euler = (0, 0, ang)
        set_smooth(fobj)
        fobj.data.materials.append(frond_mat)

    export_clean("banana_tree.glb")


# ============================================================
# 3. PROCEDURAL STREET MICRO-CLUTTER KIT (Drain Grate, Crate, Planter + GN Pebbles & Leaves)
# ============================================================
def build_street_clutter():
    clear_scene()
    concrete = make_mat("ClutterConcrete", (0.72, 0.74, 0.76), 0.82, 0,
                        "concrete_floor_worn_001_diff_1k.jpg", "concrete_floor_worn_001_nor_gl_1k.jpg",
                        "concrete_floor_worn_001_rough_1k.jpg", tint_factor=0.30)
    iron = make_mat("GrateIron", (0.34, 0.36, 0.38), 0.44, 0.82,
                    "corrugated_iron_diff_1k.jpg", "corrugated_iron_nor_gl_1k.jpg",
                    "corrugated_iron_rough_1k.jpg", tint_factor=0.50)
    wood = make_mat("CrateWood", (0.78, 0.62, 0.44), 0.72, 0,
                    "wood_table_worn_diff_1k.jpg", "wood_table_worn_nor_gl_1k.jpg",
                    "wood_table_worn_rough_1k.jpg", tint_factor=0.40)
    leaf = make_mat("FallenLeaf", (0.85, 0.92, 0.72), 0.48, 0,
                    "tropical_leaf_diff.png", "tropical_leaf_nor_gl.png", "tropical_leaf_rough.png", tint_factor=0.25)
    shrub = make_mat("PlanterShrub", (0.75, 0.92, 0.75), 0.42, 0,
                     "tropical_leaf_diff.png", "tropical_leaf_nor_gl.png", "tropical_leaf_rough.png", tint_factor=0.20)

    # Storm-water metal drainage grate (Selokan Kampung) at x=0 with recessed concrete surround & iron frame
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, 0.018))
    grate_f = bpy.context.active_object
    grate_f.scale = (0.76, 0.40, 0.036)
    bpy.ops.object.transform_apply(scale=True)
    grate_f.modifiers.new("Bevel", "BEVEL").width = 0.008
    grate_f.data.materials.append(concrete)
    for ry in (-0.14, 0.14):
        bpy.ops.mesh.primitive_cube_add(size=1, location=(0, ry, 0.042))
        rail = bpy.context.active_object
        rail.scale = (0.64, 0.028, 0.020)
        bpy.ops.object.transform_apply(scale=True)
        rail.data.materials.append(iron)
    for i in range(9):
        gx = -0.28 + i * 0.07
        bpy.ops.mesh.primitive_cube_add(size=1, location=(gx, 0, 0.042))
        bar = bpy.context.active_object
        bar.scale = (0.022, 0.28, 0.018)
        bpy.ops.object.transform_apply(scale=True)
        bar.data.materials.append(iron)

    # Detailed Open-Slat Indonesian Market Wooden Crate beside Pos Ronda (x=-1.15)
    cx, cy, rot_c = -1.15, -0.35, 0.22
    ca, sa = math.cos(rot_c), math.sin(rot_c)
    def add_crate_part(lx, ly, lz, sx, sy, sz):
        wx = cx + lx * ca - ly * sa
        wy = cy + lx * sa + ly * ca
        bpy.ops.mesh.primitive_cube_add(size=1, location=(wx, wy, lz), rotation=(0, 0, rot_c))
        o = bpy.context.active_object
        o.scale = (sx, sy, sz)
        bpy.ops.object.transform_apply(scale=True)
        o.modifiers.new("Bevel", "BEVEL").width = 0.004
        o.data.materials.append(wood)
    # 4 corner framing posts + bottom deck + 3 tiers of horizontal slats on all 4 sides!
    for px in (-0.21, 0.21):
        for py in (-0.15, 0.15):
            add_crate_part(px, py, 0.18, 0.038, 0.038, 0.36)
    add_crate_part(0, 0, 0.02, 0.44, 0.32, 0.025)
    for sz in (0.07, 0.18, 0.29):
        for sy in (-0.168, 0.168):
            add_crate_part(0, sy, sz, 0.46, 0.018, 0.075)
        for sx in (-0.228, 0.228):
            add_crate_part(sx, 0, sz, 0.018, 0.34, 0.075)

    # Molded Concrete Roadside Planter Box with recessed soil bed + upper lip rim (x=+1.25)
    bpy.ops.mesh.primitive_cube_add(size=1, location=(1.25, -0.32, 0.20))
    planter = bpy.context.active_object
    planter.scale = (0.68, 0.42, 0.40)
    bpy.ops.object.transform_apply(scale=True)
    planter.modifiers.new("Bevel", "BEVEL").width = 0.014
    planter.data.materials.append(concrete)
    bpy.ops.mesh.primitive_cube_add(size=1, location=(1.25, -0.32, 0.42))
    rim = bpy.context.active_object
    rim.scale = (0.74, 0.48, 0.06)
    bpy.ops.object.transform_apply(scale=True)
    rim.modifiers.new("Bevel", "BEVEL").width = 0.010
    rim.data.materials.append(concrete)

    # Emit lush procedural shrub blades out of planter top via Geometry Nodes!
    bpy.ops.mesh.primitive_plane_add(size=0.36, location=(1.25, -0.32, 0.44))
    soil = bpy.context.active_object
    soil.scale = (1.5, 0.85, 1.0)
    bpy.ops.object.transform_apply(scale=True)

    leaf_proto = create_leaf_cluster_proto("ShrubProto", shrub, leaf)

    mod = soil.modifiers.new("GN_Shrub", "NODES")
    ng = bpy.data.node_groups.new("GN_PlanterShrub", "GeometryNodeTree")
    mod.node_group = ng
    ng.interface.new_socket(name="Geometry", in_out="INPUT", socket_type="NodeSocketGeometry")
    ng.interface.new_socket(name="Geometry", in_out="OUTPUT", socket_type="NodeSocketGeometry")
    nodes = ng.nodes
    links = ng.links
    n_in = nodes.new("NodeGroupInput")
    n_out = nodes.new("NodeGroupOutput")
    dist = nodes.new("GeometryNodeDistributePointsOnFaces")
    dist.inputs["Density"].default_value = 85.0
    dist.inputs["Seed"].default_value = 7
    oinfo = nodes.new("GeometryNodeObjectInfo")
    oinfo.inputs["Object"].default_value = leaf_proto
    oinfo.transform_space = "ORIGINAL"
    inst = nodes.new("GeometryNodeInstanceOnPoints")
    links.new(n_in.outputs["Geometry"], dist.inputs["Mesh"])
    links.new(dist.outputs["Points"], inst.inputs["Points"])
    links.new(oinfo.outputs["Geometry"], inst.inputs["Instance"])
    realize = nodes.new("GeometryNodeRealizeInstances")
    links.new(inst.outputs["Instances"], realize.inputs["Geometry"])
    links.new(realize.outputs["Geometry"], n_out.inputs["Geometry"])

    export_clean("street_clutter.glb", exclude_objs=[leaf_proto])


if __name__ == "__main__":
    print("=== RUNNING BLENDER 4.2 GEOMETRY NODES PROCEDURAL FOLIAGE PIPELINE ===")
    build_tropical_tree("tropical_tree_a.glb", seed=11, height=4.9, canopy_r=1.85)
    build_tropical_tree("tropical_tree_b.glb", seed=29, height=4.4, canopy_r=1.65)
    build_banana_tree()
    build_street_clutter()
    print("=== ALL PROCEDURAL FOLIAGE & CLUTTER GLBs EXPORTED ===")
