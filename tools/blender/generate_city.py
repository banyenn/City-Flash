"""
Headless Blender 5.3 batch city generator for City-Flash.

Usage:
  blender.exe --background --python tools/blender/generate_city.py -- \
    --cities la,shanghai,newyork,hongkong,tokyo,chongqing,beijing \
    --out-dir public/models \
    --preview-dir .tmp/city_previews

Produces for each city:
  - <out-dir>/<city_id>.glb  (aligned +Y up, -Z north, meshes named for cityLoader.ts)
  - <out-dir>/<city_id>.json (CityConfig compatible with src/config/types.ts)
  - optional <preview-dir>/<city_id>.png (9:16 vertical night aerial preview)
"""

import json
import math
import os
import random
import sys

import bmesh
import bpy
from mathutils import Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

from city_blueprints import BLUEPRINTS
from city_textures import (
    generate_facade_textures,
    generate_ground_city_texture,
    generate_road_texture,
    generate_roof_texture,
    generate_water_texture,
)
from landmarks import build_landmark


def parse_args():
    argv = sys.argv
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    else:
        argv = []
    opts = {
        "cities": list(BLUEPRINTS.keys()),
        "out_dir": os.path.join(os.getcwd(), "public", "models"),
        "preview_dir": "",
    }
    i = 0
    while i < len(argv):
        a = argv[i]
        if a == "--cities" and i + 1 < len(argv):
            opts["cities"] = [c.strip() for c in argv[i + 1].split(",") if c.strip()]
            i += 2
        elif a == "--out-dir" and i + 1 < len(argv):
            opts["out_dir"] = argv[i + 1]
            i += 2
        elif a == "--preview-dir" and i + 1 < len(argv):
            opts["preview_dir"] = argv[i + 1]
            i += 2
        else:
            i += 1
    return opts


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def _make_pbr_mat(name: str, base_img=None, em_img=None, rough_img=None, base_color=(0.3, 0.3, 0.3, 1.0), em_color=(0.0, 0.0, 0.0, 1.0), em_strength=1.0, roughness=0.65, metallic=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    out.location = (450, 0)
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.location = (120, 0)
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    bsdf.inputs["Base Color"].default_value = base_color
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if "Emission Color" in bsdf.inputs:
        bsdf.inputs["Emission Color"].default_value = em_color
    if "Emission Strength" in bsdf.inputs:
        bsdf.inputs["Emission Strength"].default_value = em_strength

    if base_img is not None:
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = base_img
        tex.location = (-280, 220)
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])

    if rough_img is not None:
        rtex = nt.nodes.new("ShaderNodeTexImage")
        rtex.image = rough_img
        rtex.location = (-280, -40)
        nt.links.new(rtex.outputs["Color"], bsdf.inputs["Roughness"])

    if em_img is not None and "Emission Color" in bsdf.inputs:
        etex = nt.nodes.new("ShaderNodeTexImage")
        etex.image = em_img
        etex.location = (-280, -300)
        nt.links.new(etex.outputs["Color"], bsdf.inputs["Emission Color"])

    return mat


def _make_solid_emissive_img(name: str, rgb):
    import numpy as np
    arr = np.zeros((16, 16, 4), dtype=np.float32)
    arr[:, :, 0] = rgb[0]
    arr[:, :, 1] = rgb[1]
    arr[:, :, 2] = rgb[2]
    arr[:, :, 3] = 1.0
    if name in bpy.data.images:
        bpy.data.images.remove(bpy.data.images[name])
    img = bpy.data.images.new(name=name, width=16, height=16, alpha=True)
    img.pixels.foreach_set(arr.ravel())
    img.pack()
    return img


def build_materials(palette: str, seed: int):
    mats = {}

    facade_defs = {
        "glass_blue": dict(cols=16, rows=32, wall_rgb=(0.17, 0.24, 0.34), glass_rgb=(0.10, 0.20, 0.34), lit_warm_rgb=(1.0, 0.80, 0.45), lit_cool_rgb=(0.68, 0.88, 1.0), lit_ratio=0.40, glass_rough=0.14, wall_rough=0.55, style="curtain", metallic=0.42),
        "glass_cyan": dict(cols=18, rows=36, wall_rgb=(0.14, 0.25, 0.31), glass_rgb=(0.08, 0.22, 0.30), lit_warm_rgb=(0.95, 0.84, 0.56), lit_cool_rgb=(0.45, 0.94, 1.0), lit_ratio=0.46, glass_rough=0.12, wall_rough=0.48, style="neon" if palette in ("cyber_east", "neon_hk", "cyber_cq") else "curtain", metallic=0.48),
        "glass_silver": dict(cols=14, rows=30, wall_rgb=(0.34, 0.37, 0.41), glass_rgb=(0.20, 0.25, 0.32), lit_warm_rgb=(1.0, 0.86, 0.58), lit_cool_rgb=(0.78, 0.90, 1.0), lit_ratio=0.38, glass_rough=0.12, wall_rough=0.44, style="curtain", metallic=0.55),
        "glass_teal": dict(cols=16, rows=28, wall_rgb=(0.16, 0.24, 0.26), glass_rgb=(0.09, 0.20, 0.22), lit_warm_rgb=(1.0, 0.78, 0.44), lit_cool_rgb=(0.56, 0.92, 0.94), lit_ratio=0.36, glass_rough=0.15, wall_rough=0.58, style="curtain", metallic=0.38),
        "glass_dark": dict(cols=16, rows=34, wall_rgb=(0.11, 0.13, 0.17), glass_rgb=(0.06, 0.09, 0.14), lit_warm_rgb=(1.0, 0.72, 0.38), lit_cool_rgb=(0.64, 0.84, 1.0), lit_ratio=0.44, glass_rough=0.14, wall_rough=0.48, style="neon" if palette in ("neon_hk", "cyber_east") else "curtain", metallic=0.44),
        "concrete_light": dict(cols=12, rows=24, wall_rgb=(0.46, 0.45, 0.43), glass_rgb=(0.14, 0.19, 0.25), lit_warm_rgb=(1.0, 0.82, 0.50), lit_cool_rgb=(0.74, 0.86, 0.98), lit_ratio=0.34, glass_rough=0.22, wall_rough=0.80, style="concrete", metallic=0.10),
        "concrete_warm": dict(cols=12, rows=22, wall_rgb=(0.44, 0.37, 0.31), glass_rgb=(0.13, 0.16, 0.21), lit_warm_rgb=(1.0, 0.76, 0.40), lit_cool_rgb=(0.82, 0.86, 0.95), lit_ratio=0.36, glass_rough=0.24, wall_rough=0.82, style="historic", metallic=0.08),
        "residential": dict(cols=10, rows=16, wall_rgb=(0.35, 0.33, 0.31), glass_rgb=(0.12, 0.15, 0.20), lit_warm_rgb=(1.0, 0.75, 0.42), lit_cool_rgb=(0.88, 0.82, 0.70), lit_ratio=0.30, glass_rough=0.26, wall_rough=0.86, style="residential", metallic=0.04),
    }

    for idx, (k, cfg) in enumerate(facade_defs.items()):
        met = cfg.pop("metallic")
        b_img, e_img, r_img = generate_facade_textures(f"fac_{k}", seed=seed + idx * 31, **cfg)
        mats[k] = _make_pbr_mat(f"mat_{k}", base_img=b_img, em_img=e_img, rough_img=r_img, em_strength=1.15, metallic=met)

    road_img = generate_road_texture("road_asphalt")
    mats["road"] = _make_pbr_mat("mat_road", base_img=road_img, roughness=0.82, metallic=0.08)

    fwy_img = generate_road_texture("freeway_deck", lanes=6)
    mats["freeway"] = _make_pbr_mat("mat_freeway", base_img=fwy_img, roughness=0.78, metallic=0.10)

    roof_img = generate_roof_texture("roof_concrete")
    mats["roof"] = _make_pbr_mat("mat_roof", base_img=roof_img, roughness=0.90, metallic=0.04)

    mats["pier"] = _make_pbr_mat("mat_pier", base_color=(0.30, 0.30, 0.31, 1.0), roughness=0.88, metallic=0.02)
    ground_img = generate_ground_city_texture("urban_ground")
    mats["ground"] = _make_pbr_mat("mat_ground", base_img=ground_img, roughness=0.92, metallic=0.04)
    mats["park"] = _make_pbr_mat("mat_park", base_color=(0.06, 0.14, 0.08, 1.0), roughness=0.95, metallic=0.0)
    mats["mountain"] = _make_pbr_mat("mat_mountain", base_color=(0.12, 0.15, 0.21, 1.0), roughness=0.98, metallic=0.0)
    mats["warehouse"] = _make_pbr_mat("mat_warehouse", base_color=(0.40, 0.40, 0.38, 1.0), roughness=0.86, metallic=0.04)

    water_img = generate_water_texture("water_surface")
    mats["water"] = _make_pbr_mat("mat_water", base_img=water_img, roughness=0.14, metallic=0.82)

    # Refined architectural accent lighting (warm champagne, cool silver, subtle cyan/rose)
    glow_defs = {
        "landmark_glow": (0.82, 0.74, 0.56),
        "glow_cool": (0.62, 0.76, 0.90),
        "glow_cyan": (0.28, 0.76, 0.88),
        "glow_gold": (0.88, 0.68, 0.34),
        "glow_magenta": (0.80, 0.34, 0.62),
    }
    for gk, rgb in glow_defs.items():
        gimg = _make_solid_emissive_img(f"img_{gk}", rgb)
        mats[gk] = _make_pbr_mat(f"mat_{gk}", base_color=(*rgb, 1.0), em_img=gimg, em_strength=0.72, roughness=0.22, metallic=0.45)

    return mats


def _add_uv_box(bm: bmesh.types.BMesh, uv_layer, cx: float, cy: float, z0: float, z1: float, w: float, d: float, u_scale=0.055, v_scale=0.042, include_top=True):
    """Append an axis-aligned box with clean per-face architectural UVs."""
    x0, x1 = cx - w / 2.0, cx + w / 2.0
    y0, y1 = cy - d / 2.0, cy + d / 2.0
    v = [
        bm.verts.new((x0, y0, z0)),
        bm.verts.new((x1, y0, z0)),
        bm.verts.new((x1, y1, z0)),
        bm.verts.new((x0, y1, z0)),
        bm.verts.new((x0, y0, z1)),
        bm.verts.new((x1, y0, z1)),
        bm.verts.new((x1, y1, z1)),
        bm.verts.new((x0, y1, z1)),
    ]
    faces_idx = [
        (0, 1, 5, 4),  # front
        (1, 2, 6, 5),  # right
        (2, 3, 7, 6),  # back
        (3, 0, 4, 7),  # left
    ]
    if include_top:
        faces_idx.append((4, 5, 6, 7))
    h = max(1e-4, z1 - z0)
    for fi, idxs in enumerate(faces_idx):
        f = bm.faces.new([v[k] for k in idxs])
        if fi == 4:
            # Sample strictly in the dark mullion border corner (no lit windows on roofs!)
            coords = [(0.002, 0.002), (0.008, 0.002), (0.008, 0.008), (0.002, 0.008)]
        else:
            side_len = w if fi in (0, 2) else d
            u_rep = max(0.35, side_len * u_scale)
            v_rep = max(0.35, h * v_scale)
            coords = [(0.0, 0.0), (u_rep, 0.0), (u_rep, v_rep), (0.0, v_rep)]
        for loop, uv in zip(f.loops, coords):
            loop[uv_layer].uv = uv


def _add_flat_cap(bm: bmesh.types.BMesh, uv_layer, cx: float, cy: float, z: float, w: float, d: float):
    """Add a clean dark gravel roof cap slightly above wall top."""
    x0, x1 = cx - w / 2.0, cx + w / 2.0
    y0, y1 = cy - d / 2.0, cy + d / 2.0
    v = [
        bm.verts.new((x0, y0, z)),
        bm.verts.new((x1, y0, z)),
        bm.verts.new((x1, y1, z)),
        bm.verts.new((x0, y1, z)),
    ]
    f = bm.faces.new(v)
    for loop, uv in zip(f.loops, [(0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0)]):
        loop[uv_layer].uv = uv


def _finish_bm(bm: bmesh.types.BMesh, name: str, mat, col, smooth=False):
    if len(bm.verts) == 0:
        bm.free()
        return None
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    if smooth:
        mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
        mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    if mat is not None:
        obj.data.materials.append(mat)
    col.objects.link(obj)
    return obj


def build_ground_and_mountains(bp: dict, mats: dict, col):
    # Large continuous ground plane so no horizon cliff is ever visible
    bm = bmesh.new()
    uv = bm.loops.layers.uv.verify()
    gw, gd = 960.0, 1080.0
    z_center = -60.0  # Three.js Z center -> Blender Y center = +60
    yc = -z_center
    v = [
        bm.verts.new((-gw / 2, yc - gd / 2, 0.0)),
        bm.verts.new((gw / 2, yc - gd / 2, 0.0)),
        bm.verts.new((gw / 2, yc + gd / 2, 0.0)),
        bm.verts.new((-gw / 2, yc + gd / 2, 0.0)),
    ]
    f = bm.faces.new(v)
    for loop, c in zip(f.loops, [(0, 0), (14, 0), (14, 16), (0, 16)]):
        loop[uv].uv = c
    _finish_bm(bm, "terrain_ground", mats["ground"], col)

    # Distant sculpted mountain ridge
    mz = bp.get("mountainZ")
    mh = bp.get("mountainHeight", 0)
    if mz is not None and mh > 0:
        bm_m = bmesh.new()
        seg_x, seg_y = 64, 12
        mw, md = 920.0, 140.0
        by_start = -mz - md / 2.0
        grid = []
        for iy in range(seg_y + 1):
            row = []
            ty = iy / seg_y
            env = math.sin(math.pi * ty) ** 0.78
            by = by_start + ty * md
            for ix in range(seg_x + 1):
                tx = ix / seg_x
                bx = -mw / 2.0 + tx * mw
                n = (
                    abs(math.sin(bx * 0.011 + 0.7)) * 0.55
                    + math.sin(bx * 0.025 + 1.4) * 0.25
                    + abs(math.cos(bx * 0.052 - 0.5)) * 0.20
                )
                hz = max(0.0, env * mh * (0.45 + 0.85 * n) - 0.5)
                row.append(bm_m.verts.new((bx, by, hz)))
            grid.append(row)
        for iy in range(seg_y):
            for ix in range(seg_x):
                bm_m.faces.new([grid[iy][ix], grid[iy][ix + 1], grid[iy + 1][ix + 1], grid[iy + 1][ix]])
        _finish_bm(bm_m, "terrain_mountains", mats["mountain"], col, smooth=True)


def build_water(bp: dict, mats: dict, col):
    polys = bp.get("waterPolys", [])
    if not polys:
        return
    bm = bmesh.new()
    uv = bm.loops.layers.uv.verify()
    for poly in polys:
        verts = [bm.verts.new((pt[0], -pt[1], 0.08)) for pt in poly]
        f = bm.faces.new(verts)
        for loop in f.loops:
            co = loop.vert.co
            loop[uv].uv = (co.x * 0.025, co.y * 0.025)
    _finish_bm(bm, "water_surface", mats["water"], col)


def build_roads(bp: dict, mats: dict, col):
    node_map = {n["id"]: n for n in bp["nodes"]}
    bm = bmesh.new()
    uv = bm.loops.layers.uv.verify()
    for edge in bp["edges"]:
        a = node_map.get(edge["from"])
        b = node_map.get(edge["to"])
        if not a or not b:
            continue
        p0 = Vector((a["x"], -a["z"], 0.14))
        p1 = Vector((b["x"], -b["z"], 0.14))
        d = p1 - p0
        length = d.length
        if length < 0.1:
            continue
        dir_v = d.normalized()
        perp = Vector((-dir_v.y, dir_v.x, 0.0)) * (edge["width"] / 2.0)
        v0 = bm.verts.new(p0 - perp)
        v1 = bm.verts.new(p0 + perp)
        v2 = bm.verts.new(p1 + perp)
        v3 = bm.verts.new(p1 - perp)
        f = bm.faces.new([v0, v1, v2, v3])
        rep = max(1.0, length / 18.0)
        for loop, c in zip(f.loops, [(0.0, 0.0), (1.0, 0.0), (1.0, rep), (0.0, rep)]):
            loop[uv].uv = c
    _finish_bm(bm, "roads_grid", mats["road"], col)


def build_freeways(bp: dict, mats: dict, col):
    curves = bp.get("freewayCurves", [])
    if not curves:
        return
    bm_deck = bmesh.new()
    uv_d = bm_deck.loops.layers.uv.verify()
    bm_piers = bmesh.new()
    uv_p = bm_piers.loops.layers.uv.verify()

    for curve in curves:
        pts = [Vector((p[0], -p[2], p[1])) for p in curve["points"]]
        if len(pts) < 2:
            continue
        half_w = curve["width"] / 2.0
        thick = 0.85
        # Smooth piecewise sampling using Catmull-Rom-like subdivision
        samples = []
        steps = 8
        for i in range(len(pts) - 1):
            p0 = pts[max(0, i - 1)]
            p1 = pts[i]
            p2 = pts[i + 1]
            p3 = pts[min(len(pts) - 1, i + 2)]
            for s in range(steps):
                t = s / steps
                t2, t3 = t * t, t * t * t
                pos = 0.5 * (
                    (2 * p1)
                    + (-p0 + p2) * t
                    + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2
                    + (-p0 + 3 * p1 - 3 * p2 + p3) * t3
                )
                samples.append(pos)
        samples.append(pts[-1])

        acc_len = 0.0
        for i in range(len(samples) - 1):
            a, b = samples[i], samples[i + 1]
            seg = b - a
            sl = seg.length
            if sl < 0.05:
                continue
            dv = Vector((seg.x, seg.y, 0.0)).normalized()
            perp = Vector((-dv.y, dv.x, 0.0)) * half_w
            v0 = bm_deck.verts.new(a - perp)
            v1 = bm_deck.verts.new(a + perp)
            v2 = bm_deck.verts.new(b + perp)
            v3 = bm_deck.verts.new(b - perp)
            f = bm_deck.faces.new([v0, v1, v2, v3])
            u0, u1 = acc_len / 20.0, (acc_len + sl) / 20.0
            for loop, c in zip(f.loops, [(0.0, u0), (1.0, u0), (1.0, u1), (0.0, u1)]):
                loop[uv_d].uv = c
            acc_len += sl

            # Side fascia slab
            vb0 = bm_deck.verts.new(a - perp - Vector((0, 0, thick)))
            vb1 = bm_deck.verts.new(a + perp - Vector((0, 0, thick)))
            vb2 = bm_deck.verts.new(b + perp - Vector((0, 0, thick)))
            vb3 = bm_deck.verts.new(b - perp - Vector((0, 0, thick)))
            bm_deck.faces.new([v0, v3, vb3, vb0])
            bm_deck.faces.new([v1, vb1, vb2, v2])

            # Piers every ~4 segments
            if i % 5 == 2:
                mid = (a + b) * 0.5
                _add_uv_box(bm_piers, uv_p, mid.x, mid.y, 0.0, mid.z - thick, 1.8, 1.8)

    _finish_bm(bm_deck, "freeway_decks", mats["freeway"], col)
    _finish_bm(bm_piers, "freeway_piers", mats["pier"], col)


def _overlaps_landmark(x, z, w, d, landmarks):
    for lm in landmarks:
        dx = abs(x - lm["x"])
        dz = abs(z - lm["z"])
        if dx < (w + lm["width"]) * 0.56 and dz < (d + lm["depth"]) * 0.56:
            return True
    return False


def _near_freeway(x, z, freeways, margin=5.5):
    for curve in freeways:
        pts = curve["points"]
        hw = curve["width"] * 0.5 + margin
        for i in range(len(pts) - 1):
            ax, _, az = pts[i]
            bx, _, bz = pts[i + 1]
            dx, dz = bx - ax, bz - az
            l2 = dx * dx + dz * dz
            if l2 < 1e-4:
                continue
            t = max(0.0, min(1.0, ((x - ax) * dx + (z - az) * dz) / l2))
            px, pz = ax + t * dx, az + t * dz
            if math.hypot(x - px, z - pz) < hw:
                return True
    return False


def build_city_blocks(bp: dict, mats: dict, col):
    rng = random.Random(bp["seed"])
    landmarks = bp.get("landmarks", [])
    freeways = bp.get("freewayCurves", [])
    palette = bp.get("palette", "la")

    cbd_mats = ["glass_blue", "glass_silver", "glass_cyan", "glass_dark", "glass_teal", "concrete_light"]
    if palette in ("cyber_east", "neon_hk", "cyber_cq"):
        cbd_mats = ["glass_cyan", "glass_blue", "glass_dark", "glass_silver", "glass_cyan"]

    bms = {}
    uvs = {}

    def get_bm(key):
        if key not in bms:
            bm = bmesh.new()
            bms[key] = bm
            uvs[key] = bm.loops.layers.uv.verify()
        return bms[key], uvs[key]

    bm_roof, uv_roof = get_bm("roof")
    bm_park, uv_park = get_bm("park")

    for blk in bp["blocks"]:
        bx, bz, bw, bd, zone = blk["x"], blk["z"], blk["width"], blk["depth"], blk["zone"]
        if zone == "park":
            _add_uv_box(bm_park, uv_park, bx, -bz, 0.0, 0.22, bw, bd)
            continue

        if zone == "warehouse":
            if _near_freeway(bx, bz, freeways, margin=3.0):
                continue
            bm_w, uv_w = get_bm("warehouse")
            wh = rng.uniform(2.2, 4.0)
            _add_uv_box(bm_w, uv_w, bx, -bz, 0.0, wh, bw * 0.90, bd * 0.88, include_top=False)
            _add_flat_cap(bm_roof, uv_roof, bx, -bz, wh, bw * 0.90, bd * 0.88)
            _add_uv_box(bm_roof, uv_roof, bx + rng.uniform(-1.5, 1.5), -bz, wh, wh + 0.65, bw * 0.28, bd * 0.24)
            continue

        # Subdivide each block into distinct towers/midrises for rich skyline density
        if zone == "cbd":
            sub_cols = 2 if bw > 11 else 1
            sub_rows = 2 if bd > 11 else 1
            h_min, h_max = 16.0, 44.0
            mat_pool = cbd_mats
        elif zone == "historic":
            sub_cols, sub_rows = 1, 2
            h_min, h_max = 10.0, 22.0
            mat_pool = ["concrete_warm", "concrete_light"]
        elif zone == "midtown":
            sub_cols = 2 if bw > 12 else 1
            sub_rows = 2 if bd > 12 else 1
            h_min, h_max = 7.5, 22.0
            mat_pool = ["concrete_light", "concrete_warm", "glass_blue", "glass_teal", "residential"]
        else:
            sub_cols = 2 if bw > 13 else 1
            sub_rows = 2 if bd > 13 else 1
            h_min, h_max = 2.6, 8.2
            mat_pool = ["residential", "concrete_light", "concrete_warm"]

        cw = bw / sub_cols
        cd = bd / sub_rows
        for ic in range(sub_cols):
            for ir in range(sub_rows):
                sx = bx - bw / 2.0 + cw * (ic + 0.5)
                sz = bz - bd / 2.0 + cd * (ir + 0.5)
                fw = cw * rng.uniform(0.76, 0.90)
                fd = cd * rng.uniform(0.76, 0.90)
                if _overlaps_landmark(sx, sz, fw, fd, landmarks):
                    continue
                if _near_freeway(sx, sz, freeways, margin=3.2):
                    continue
                h = rng.uniform(h_min, h_max)
                mk = rng.choice(mat_pool)
                bm_b, uv_b = get_bm(mk)
                by = -sz
                # Main shaft with clean dark roof cap (NEVER glows!)
                _add_uv_box(bm_b, uv_b, sx, by, 0.0, h, fw, fd, include_top=False)
                _add_flat_cap(bm_roof, uv_roof, sx, by, h, fw, fd)
                # Setback upper crown / mechanical penthouse for taller buildings
                if h > 18.0 and rng.random() < 0.72:
                    th = rng.uniform(2.5, 6.5)
                    _add_uv_box(bm_b, uv_b, sx, by, h, h + th, fw * 0.68, fd * 0.68, include_top=False)
                    _add_flat_cap(bm_roof, uv_roof, sx, by, h + th, fw * 0.68, fd * 0.68)
                    _add_uv_box(bm_roof, uv_roof, sx, by, h + th, h + th + 0.85, fw * 0.34, fd * 0.34)
                elif h > 7.5:
                    _add_uv_box(bm_roof, uv_roof, sx, by, h, h + 1.0, fw * 0.42, fd * 0.42)

    for mk, bm in bms.items():
        if mk == "roof":
            _finish_bm(bm, "buildings_rooftops", mats["roof"], col)
        elif mk == "park":
            _finish_bm(bm, "terrain_parks", mats["park"], col)
        elif mk == "warehouse":
            _finish_bm(bm, "buildings_warehouse", mats["warehouse"], col)
        else:
            _finish_bm(bm, f"buildings_{mk}", mats[mk], col)


def render_preview(bp: dict, preview_path: str):
    """Render a crisp 9:16 vertical night aerial preview via Blender EEVEE."""
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = 540
    scene.render.resolution_y = 960
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.filepath = preview_path

    # Night sky background
    world = bpy.data.worlds.new("NightWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.025, 0.045, 0.095, 1.0)
        bg.inputs["Strength"].default_value = 0.85

    # Camera matching Three.js cameraPos / cameraTarget
    cp = bp["cameraPos"]
    ct = bp["cameraTarget"]
    cam_pos = Vector((cp[0], -cp[2], cp[1]))
    cam_tgt = Vector((ct[0], -ct[2], ct[1]))
    cam_data = bpy.data.cameras.new("PreviewCam")
    cam_data.lens_unit = "FOV"
    cam_data.angle = math.radians(bp["cameraFov"] * 1.15)
    cam_data.clip_end = 2000.0
    cam_obj = bpy.data.objects.new("PreviewCam", cam_data)
    cam_obj.location = cam_pos
    direction = cam_tgt - cam_pos
    cam_obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(cam_obj)
    scene.camera = cam_obj

    # Cool moon key + warm horizon fill (preview only — NOT exported to GLB)
    sun_d = bpy.data.lights.new("MoonSun", type="SUN")
    sun_d.energy = 1.6
    sun_d.color = (0.58, 0.72, 1.0)
    sun_o = bpy.data.objects.new("MoonSun", sun_d)
    sun_o.rotation_euler = (math.radians(48), math.radians(15), math.radians(-35))
    scene.collection.objects.link(sun_o)

    fill_d = bpy.data.lights.new("CityFill", type="AREA")
    fill_d.energy = 80000.0
    fill_d.size = 180.0
    fill_d.color = (1.0, 0.84, 0.62)
    fill_o = bpy.data.objects.new("CityFill", fill_d)
    fill_o.location = (60, 80, 120)
    fill_o.rotation_euler = (math.radians(40), 0, math.radians(120))
    scene.collection.objects.link(fill_o)

    bpy.ops.render.render(write_still=True)


def export_city_json(bp: dict, out_path: str):
    """Emit CityConfig JSON compatible with src/config/types.ts."""
    data = {
        "id": bp["id"],
        "name": bp["name"],
        "subtitle": bp["subtitle"],
        "worldWidth": bp["worldWidth"],
        "worldDepth": bp["worldDepth"],
        "cameraPos": bp["cameraPos"],
        "cameraTarget": bp["cameraTarget"],
        "cameraFov": bp["cameraFov"],
        "nodes": bp["nodes"],
        "edges": bp["edges"],
        "landmarks": [
            {
                "id": lm["id"],
                "name": lm["name"],
                "kind": "setback_tower",
                "x": lm["x"],
                "z": lm["z"],
                "width": lm["width"],
                "depth": lm["depth"],
                "height": lm["height"],
            }
            for lm in bp["landmarks"]
        ],
        "blocks": bp["blocks"],
        "freewayCurves": bp["freewayCurves"],
        "heroFallbackRoute": bp["heroFallbackRoute"],
        "recommendedRoutes": bp["recommendedRoutes"],
    }
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)


def build_and_export(city_id: str, out_dir: str, preview_dir: str):
    bp = BLUEPRINTS[city_id]()
    clear_scene()
    col = bpy.data.collections.new(f"City_{city_id}")
    bpy.context.scene.collection.children.link(col)

    mats = build_materials(bp["palette"], bp["seed"])
    build_ground_and_mountains(bp, mats, col)
    build_water(bp, mats, col)
    build_roads(bp, mats, col)
    build_freeways(bp, mats, col)
    build_city_blocks(bp, mats, col)

    for lm in bp["landmarks"]:
        build_landmark(lm, mats, col)

    os.makedirs(out_dir, exist_ok=True)
    glb_path = os.path.join(out_dir, f"{city_id}.glb")
    json_path = os.path.join(out_dir, f"{city_id}.json")

    bpy.ops.export_scene.gltf(
        filepath=glb_path,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_image_format="JPEG",
        export_image_quality=72,
        use_selection=False,
    )
    export_city_json(bp, json_path)

    glb_mb = os.path.getsize(glb_path) / (1024 * 1024)
    print(f"[City-Flash] Exported {city_id}: {glb_path} ({glb_mb:.2f} MB) + {json_path}")

    if preview_dir:
        os.makedirs(preview_dir, exist_ok=True)
        prev_path = os.path.join(preview_dir, f"{city_id}.png")
        render_preview(bp, prev_path)
        print(f"[City-Flash] Rendered preview: {prev_path}")


def main():
    opts = parse_args()
    for cid in opts["cities"]:
        if cid not in BLUEPRINTS:
            print(f"[City-Flash] SKIP unknown city '{cid}'")
            continue
        build_and_export(cid, opts["out_dir"], opts["preview_dir"])


if __name__ == "__main__":
    main()
