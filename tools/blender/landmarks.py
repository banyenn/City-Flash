"""
Detailed architectural landmark sculptors for Blender 5.3.
Every landmark is built with proper four-sided massing, podiums, setbacks,
roof crowns, mechanical penthouses, and glowing emissive accents so close-up
chase and hero-low cameras never see bare boxes.
"""

import math
import bmesh
import bpy
from mathutils import Matrix


def _box_uv(bm: bmesh.types.BMesh, uv_scale_u: float = 0.055, uv_scale_v: float = 0.045):
    """Assign clean box-projected UVs; horizontal faces map to dark mullion margin so roofs never glow."""
    uv_layer = bm.loops.layers.uv.verify()
    for face in bm.faces:
        n = face.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in face.loops:
            co = loop.vert.co
            if az >= ax and az >= ay:
                u, v = 0.003, 0.003
            elif ax >= ay:
                u, v = co.y * uv_scale_u, co.z * uv_scale_v
            else:
                u, v = co.x * uv_scale_u, co.z * uv_scale_v
            loop[uv_layer].uv = (u, v)


def _create_mesh_obj(name: str, bm: bmesh.types.BMesh, mat, col, loc=(0, 0, 0), rot_z=0.0):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    _box_uv(bm)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.location = loc
    obj.rotation_euler = (0.0, 0.0, rot_z)
    if mat is not None:
        obj.data.materials.append(mat)
    col.objects.link(obj)
    return obj


def _add_prism(bm: bmesh.types.BMesh, z0: float, z1: float, w0: float, d0: float, w1: float = None, d1: float = None, twist: float = 0.0, ox: float = 0.0, oy: float = 0.0, ox1: float = None, oy1: float = None):
    if w1 is None:
        w1 = w0
    if d1 is None:
        d1 = d0
    if ox1 is None:
        ox1 = ox
    if oy1 is None:
        oy1 = oy
    ct, st = math.cos(twist), math.sin(twist)
    base_pts = [(-w0 / 2, -d0 / 2), (w0 / 2, -d0 / 2), (w0 / 2, d0 / 2), (-w0 / 2, d0 / 2)]
    top_pts = []
    for px, py in [(-w1 / 2, -d1 / 2), (w1 / 2, -d1 / 2), (w1 / 2, d1 / 2), (-w1 / 2, d1 / 2)]:
        rx = px * ct - py * st
        ry = px * st + py * ct
        top_pts.append((rx, ry))
    bv = [bm.verts.new((px + ox, py + oy, z0)) for px, py in base_pts]
    tv = [bm.verts.new((px + ox1, py + oy1, z1)) for px, py in top_pts]
    bm.faces.new(bv[::-1])
    bm.faces.new(tv)
    for i in range(4):
        ni = (i + 1) % 4
        bm.faces.new([bv[i], bv[ni], tv[ni], tv[i]])


def _add_cylinder(bm: bmesh.types.BMesh, z0: float, z1: float, r0: float, r1: float = None, segs: int = 16, ox: float = 0.0, oy: float = 0.0):
    if r1 is None:
        r1 = r0
    bv = []
    tv = []
    for i in range(segs):
        a = 2.0 * math.pi * i / segs
        ca, sa = math.cos(a), math.sin(a)
        bv.append(bm.verts.new((ox + ca * r0, oy + sa * r0, z0)))
        tv.append(bm.verts.new((ox + ca * r1, oy + sa * r1, z1)))
    bm.faces.new(bv[::-1])
    bm.faces.new(tv)
    for i in range(segs):
        ni = (i + 1) % segs
        bm.faces.new([bv[i], bv[ni], tv[ni], tv[i]])


def _add_sphere(bm: bmesh.types.BMesh, cx: float, cy: float, cz: float, radius: float, segs: int = 16, rings: int = 10):
    bmesh.ops.create_uvsphere(
        bm,
        u_segments=segs,
        v_segments=rings,
        radius=radius,
        matrix=Matrix.Translation((cx, cy, cz)),
    )


def _add_spire(bm: bmesh.types.BMesh, z0: float, height: float, r0: float = 0.5, ox: float = 0.0, oy: float = 0.0):
    _add_cylinder(bm, z0, z0 + height, r0, r0 * 0.16, segs=8, ox=ox, oy=oy)


def build_landmark(spec: dict, mats: dict, col):
    """
    Build a named landmark mesh in Blender coordinates.
    spec uses Three.js (x, z) ground coords; converted to Blender (x, -z, 0).
    Mesh name always contains 'landmark_' so cityLoader.ts detects it for
    night emissive switching and raycast occlusion.
    """
    kind = spec["kind"]
    name = f"landmark_{spec['id']}"
    loc = (spec["x"], -spec["z"], 0.0)
    rot_z = math.radians(spec.get("rotDeg", 0.0))
    w = spec.get("width", 10.0)
    d = spec.get("depth", 10.0)
    h = spec.get("height", 60.0)
    mat_main = mats.get(spec.get("mat", "glass_blue"), mats["glass_blue"])
    mat_accent = mats.get(spec.get("accentMat", "landmark_glow"), mats["landmark_glow"])

    bm = bmesh.new()
    bm_acc = bmesh.new()

    if kind == "wilshire_grand":
        # Podium + curved-taper glass shaft + iconic sail crown & offset spire
        _add_prism(bm, 0, h * 0.14, w * 1.18, d * 1.16, w * 1.08, d * 1.08)
        _add_prism(bm, h * 0.14, h * 0.72, w, d, w * 0.90, d * 0.88)
        _add_prism(bm, h * 0.72, h * 0.92, w * 0.90, d * 0.88, w * 0.62, d * 0.72, ox1=-w * 0.12)
        _add_prism(bm_acc, h * 0.90, h * 0.94, w * 0.68, d * 0.74, w * 0.56, d * 0.64, ox=-w * 0.08, ox1=-w * 0.12)
        _add_spire(bm_acc, h * 0.92, h * 0.30, 0.55, ox=-w * 0.16)

    elif kind == "us_bank":
        # Cylindrical stepped crown (classic Library Tower silhouette)
        _add_prism(bm, 0, h * 0.12, w * 1.14, d * 1.14)
        _add_cylinder(bm, h * 0.12, h * 0.70, w * 0.56, w * 0.54, segs=16)
        _add_cylinder(bm, h * 0.70, h * 0.86, w * 0.46, w * 0.44, segs=16)
        _add_cylinder(bm, h * 0.86, h * 0.98, w * 0.34, w * 0.31, segs=16)
        _add_cylinder(bm_acc, h * 0.92, h * 0.95, w * 0.355, w * 0.345, segs=16)

    elif kind == "aon_center":
        _add_prism(bm, 0, h * 0.97, w, d)
        _add_prism(bm_acc, h * 0.915, h * 0.935, w * 1.025, d * 1.025)

    elif kind == "shanghai_tower":
        # Iconic twisted tapering spiral skyscraper
        segs = 8
        for i in range(segs):
            t0 = i / segs
            t1 = (i + 1) / segs
            r0 = w * (0.58 - 0.19 * t0)
            r1 = w * (0.58 - 0.19 * t1)
            _add_prism(bm, h * t0, h * t1, r0 * 1.85, r0 * 1.38, r1 * 1.85, r1 * 1.38, twist=math.radians(15.0))
        _add_cylinder(bm_acc, h * 0.92, h * 0.99, w * 0.34, w * 0.28, segs=12)

    elif kind == "swfc":
        # Shanghai World Financial Center (trapezoidal bottle-opener)
        _add_prism(bm, 0, h * 0.78, w, d, w * 0.94, d * 0.38)
        # Two side pillars around the sky portal
        _add_prism(bm, h * 0.78, h * 0.93, w * 0.20, d * 0.38, w * 0.20, d * 0.30, ox=-w * 0.37)
        _add_prism(bm, h * 0.78, h * 0.93, w * 0.20, d * 0.38, w * 0.20, d * 0.30, ox=w * 0.37)
        _add_prism(bm, h * 0.93, h * 1.00, w * 0.94, d * 0.32, w * 0.94, d * 0.22)
        _add_prism(bm_acc, h * 0.91, h * 0.935, w * 0.56, d * 0.32)

    elif kind == "jin_mao":
        # Stepped neo-pagoda silhouette
        tiers = 6
        for i in range(tiers):
            t0 = i / tiers
            t1 = (i + 1) / tiers
            s = 1.0 - 0.11 * i
            _add_prism(bm, h * 0.84 * t0, h * 0.84 * t1, w * s, d * s, w * s, d * s)
        _add_spire(bm_acc, h * 0.84, h * 0.22, 0.75)

    elif kind == "oriental_pearl":
        # Three iconic angled legs + lower sphere + main upper sphere + observation pod + spire
        for a_deg in (0, 120, 240):
            a = math.radians(a_deg)
            _add_prism(bm, 0, h * 0.28, w * 0.18, w * 0.18, w * 0.14, w * 0.14, ox=math.cos(a) * w * 0.65, oy=math.sin(a) * w * 0.65, ox1=0, oy1=0)
        _add_cylinder(bm, 0, h * 0.78, w * 0.19, w * 0.14, segs=12)
        _add_sphere(bm_acc, 0, 0, h * 0.28, w * 0.58)
        _add_sphere(bm_acc, 0, 0, h * 0.62, w * 0.44)
        _add_sphere(bm_acc, 0, 0, h * 0.77, w * 0.22)
        _add_spire(bm_acc, h * 0.78, h * 0.26, 0.48)

    elif kind == "empire_state":
        _add_prism(bm, 0, h * 0.14, w * 1.35, d * 1.22)
        _add_prism(bm, h * 0.14, h * 0.58, w * 0.96, d * 0.82)
        _add_prism(bm, h * 0.58, h * 0.76, w * 0.72, d * 0.62)
        _add_prism(bm, h * 0.76, h * 0.88, w * 0.44, d * 0.40)
        _add_cylinder(bm_acc, h * 0.88, h * 0.96, w * 0.18, w * 0.14, segs=10)
        _add_spire(bm_acc, h * 0.96, h * 0.24, 0.45)

    elif kind == "chrysler":
        _add_prism(bm, 0, h * 0.20, w * 1.18, d * 1.12)
        _add_prism(bm, h * 0.20, h * 0.68, w * 0.88, d * 0.84)
        # Terraced Art Deco crown
        for i in range(5):
            s = 0.82 - i * 0.12
            _add_cylinder(bm_acc if i >= 2 else bm, h * (0.68 + i * 0.048), h * (0.728 + i * 0.048), w * s * 0.52, w * s * 0.44, segs=12)
        _add_spire(bm_acc, h * 0.92, h * 0.22, 0.42)

    elif kind == "one_wtc":
        _add_prism(bm, 0, h * 0.18, w, d)
        _add_prism(bm, h * 0.18, h * 0.86, w, d, w * 0.74, d * 0.74, twist=math.radians(45.0))
        _add_cylinder(bm_acc, h * 0.86, h * 0.90, w * 0.40, w * 0.34, segs=12)
        _add_spire(bm_acc, h * 0.90, h * 0.24, 0.48)

    elif kind == "boc_hk":
        # Bank of China Tower Hong Kong — stepped triangular prism stack
        _add_prism(bm, 0, h * 0.28, w * 1.05, d * 1.05)
        _add_prism(bm, h * 0.28, h * 0.50, w * 0.95, d * 0.95, w * 0.95, d * 0.95, twist=math.radians(45.0))
        _add_prism(bm, h * 0.50, h * 0.72, w * 0.72, d * 0.72, w * 0.72, d * 0.72, ox=w * 0.12, oy=d * 0.10)
        _add_prism(bm, h * 0.72, h * 0.92, w * 0.48, d * 0.48, w * 0.12, d * 0.12, ox=-w * 0.12, oy=-d * 0.10)
        _add_spire(bm_acc, h * 0.90, h * 0.26, 0.42, ox=-w * 0.10)
        _add_spire(bm_acc, h * 0.72, h * 0.22, 0.35, ox=w * 0.24)

    elif kind == "ifc_hk":
        _add_prism(bm, 0, h * 0.86, w, d, w * 0.84, d * 0.84)
        for sx in (-0.34, 0.34):
            for sy in (-0.34, 0.34):
                _add_prism(bm_acc, h * 0.86, h * 0.97, w * 0.18, d * 0.18, w * 0.12, d * 0.12, ox=w * sx, oy=d * sy)

    elif kind == "tokyo_metro":
        # Twin Gothic-modern towers atop a shared wide podium (zero z-fighting!)
        _add_prism(bm, 0, h * 0.56, w * 1.35, d * 0.82)
        _add_prism(bm, h * 0.56, h * 0.97, w * 0.46, d * 0.68, ox=-w * 0.38)
        _add_prism(bm, h * 0.56, h * 0.97, w * 0.46, d * 0.68, ox=w * 0.38)
        _add_prism(bm_acc, h * 0.915, h * 0.935, w * 0.485, d * 0.705, ox=-w * 0.38)
        _add_prism(bm_acc, h * 0.915, h * 0.935, w * 0.485, d * 0.705, ox=w * 0.38)

    elif kind == "cocoon_tokyo":
        # Mode Gakuen Cocoon Tower (tapering oval diagrid)
        _add_cylinder(bm, 0, h * 0.48, w * 0.44, w * 0.58, segs=16)
        _add_cylinder(bm, h * 0.48, h * 0.96, w * 0.58, w * 0.28, segs=16)
        _add_cylinder(bm_acc, h * 0.92, h * 0.95, w * 0.32, w * 0.30, segs=16)

    elif kind == "raffles_cq":
        # Chongqing Raffles City — four curved towers bridged by a horizontal crystal sky-conservatory!
        for i in range(4):
            ox = (i - 1.5) * w * 0.44
            th = h * (0.94 if i in (1, 2) else 0.78)
            _add_prism(bm, 0, th, w * 0.30, d * 0.62, w * 0.26, d * 0.50, ox=ox, ox1=ox * 0.96)
        # Sleek horizontal glowing crystal skybridge spanning all 4 towers along X
        _add_prism(bm_acc, h * 0.69, h * 0.77, w * 1.92, d * 0.48, w * 1.88, d * 0.44)

    elif kind == "china_zun":
        # Beijing CITIC Tower (Zun wine-vessel hourglass profile)
        _add_cylinder(bm, 0, h * 0.36, w * 0.58, w * 0.42, segs=16)
        _add_cylinder(bm, h * 0.36, h * 0.76, w * 0.42, w * 0.48, segs=16)
        _add_cylinder(bm, h * 0.76, h * 0.98, w * 0.48, w * 0.60, segs=16)
        # Thin glowing halo band near the top lip
        _add_cylinder(bm_acc, h * 0.94, h * 0.97, w * 0.62, w * 0.63, segs=16)

    elif kind == "cctv_hq":
        # Iconic Beijing CCTV tilted loop
        _add_prism(bm, 0, h * 0.82, w * 0.40, d * 0.54, w * 0.36, d * 0.50, ox=-w * 0.48, ox1=-w * 0.30)
        _add_prism(bm, 0, h * 0.82, w * 0.40, d * 0.54, w * 0.36, d * 0.50, ox=w * 0.48, ox1=w * 0.30)
        _add_prism(bm, h * 0.70, h * 0.96, w * 1.18, d * 0.52, w * 1.06, d * 0.48)
        _add_prism(bm_acc, h * 0.68, h * 0.72, w * 1.18, d * 0.56)

    elif kind == "canton_tower":
        # Guangzhou Canton Tower — iconic hyperboloid waisted tower + tall spire
        _add_cylinder(bm, 0, h * 0.44, w * 0.62, w * 0.28, segs=16)
        _add_cylinder(bm, h * 0.44, h * 0.80, w * 0.28, w * 0.42, segs=16)
        _add_cylinder(bm_acc, h * 0.78, h * 0.83, w * 0.44, w * 0.40, segs=16)
        _add_spire(bm_acc, h * 0.80, h * 0.34, 0.50)

    elif kind == "ping_an":
        # Shenzhen Ping An Finance Centre — crisp faceted taper + crown ring
        _add_prism(bm, 0, h * 0.16, w * 1.12, d * 1.12)
        _add_prism(bm, h * 0.16, h * 0.86, w, d, w * 0.66, d * 0.66)
        _add_prism(bm, h * 0.86, h * 0.96, w * 0.66, d * 0.66, w * 0.36, d * 0.36)
        _add_prism(bm_acc, h * 0.91, h * 0.935, w * 0.56, d * 0.56)

    elif kind == "gate_east":
        # Suzhou Gate to the East — iconic twin-leg monumental arch frame
        _add_prism(bm, 0, h * 0.76, w * 0.46, d * 0.82, w * 0.42, d * 0.74, ox=-w * 0.46, ox1=-w * 0.34)
        _add_prism(bm, 0, h * 0.76, w * 0.46, d * 0.82, w * 0.42, d * 0.74, ox=w * 0.46, ox1=w * 0.34)
        _add_prism(bm, h * 0.68, h * 0.96, w * 1.48, d * 0.78, w * 1.38, d * 0.68)
        _add_prism(bm_acc, h * 0.66, h * 0.70, w * 1.05, d * 0.80)

    elif kind == "twin_towers":
        # Chengdu Financial City symmetrical glowing twin towers
        _add_prism(bm, 0, h * 0.95, w * 0.44, d * 0.62, ox=-w * 0.48)
        _add_prism(bm, 0, h * 0.95, w * 0.44, d * 0.62, ox=w * 0.48)
        _add_prism(bm_acc, h * 0.92, h * 0.955, w * 0.46, d * 0.65, ox=-w * 0.48)
        _add_prism(bm_acc, h * 0.92, h * 0.955, w * 0.46, d * 0.65, ox=w * 0.48)

    elif kind == "golden_globe":
        # Hangzhou InterContinental golden sphere resting snugly on its podium
        podium_h = h * 0.18
        sphere_r = w * 0.62
        _add_cylinder(bm, 0, podium_h, w * 0.72, w * 0.62, segs=18)
        _add_sphere(bm_acc, 0, 0, podium_h + sphere_r * 0.88, sphere_r, segs=20, rings=14)

    elif kind == "lotus_stadium":
        # Hangzhou Olympic Lotus Bowl (dark stadium core + glowing cyan outer rim)
        _add_cylinder(bm, 0, h * 0.44, w * 0.84, w * 0.98, segs=20)
        _add_cylinder(bm_acc, h * 0.40, h * 0.47, w * 1.03, w * 0.96, segs=20)
        _add_cylinder(bm, h * 0.44, h * 0.49, w * 0.88, w * 0.84, segs=20)

    elif kind == "pagoda":
        # Xi'an Wild Goose Pagoda / Wuhan Yellow Crane Tower stepped traditional silhouette
        tiers = 5
        for i in range(tiers):
            z0 = h * 0.82 * (i / tiers)
            z1 = h * 0.82 * ((i + 1) / tiers)
            s = 1.0 - 0.14 * i
            _add_prism(bm, z0, z1, w * s, d * s, w * s * 0.92, d * s * 0.92)
            # Flared eave overhang
            _add_prism(bm_acc, z1 - h * 0.025, z1, w * s * 1.24, d * s * 1.24, w * s * 1.02, d * s * 1.02)
        _add_spire(bm_acc, h * 0.82, h * 0.24, 0.42)

    elif kind == "bell_tower":
        # Xi'an Bell Tower on broad city square plinth
        _add_prism(bm, 0, h * 0.34, w * 1.35, d * 1.35)
        _add_prism(bm, h * 0.34, h * 0.68, w * 0.96, d * 0.96)
        _add_prism(bm_acc, h * 0.64, h * 0.72, w * 1.18, d * 1.18, w * 0.86, d * 0.86)
        _add_prism(bm, h * 0.72, h * 0.92, w * 0.72, d * 0.72, w * 0.18, d * 0.18)

    elif kind == "ferris_wheel":
        # Tianjin Eye — giant glowing wheel ring standing upright over the river bridge
        _add_prism(bm, 0, h * 0.22, w * 1.25, d * 0.45)
        segs = 20
        r_outer = w * 0.88
        cz = h * 0.58
        for i in range(segs):
            a0 = 2.0 * math.pi * i / segs
            a1 = 2.0 * math.pi * (i + 1) / segs
            mx = 0.5 * (math.cos(a0) + math.cos(a1)) * r_outer
            mz = cz + 0.5 * (math.sin(a0) + math.sin(a1)) * r_outer
            _add_prism(bm_acc, mz - 1.1, mz + 1.1, 2.2, d * 0.22, ox=mx)
        # Support A-frame legs
        _add_prism(bm, 0, cz, 1.4, 1.4, 1.0, 1.0, ox=-r_outer * 0.55, ox1=0.0)
        _add_prism(bm, 0, cz, 1.4, 1.4, 1.0, 1.0, ox=r_outer * 0.55, ox1=0.0)

    elif kind == "the_shard":
        # London The Shard — razor-sharp tapered glass pyramid
        _add_prism(bm, 0, h * 0.94, w, d, w * 0.16, d * 0.16)
        _add_prism(bm_acc, h * 0.92, h * 0.99, w * 0.20, d * 0.20, w * 0.08, d * 0.08)

    elif kind == "gherkin":
        # London 30 St Mary Axe (The Gherkin) — bullet-shaped diagrid tower
        _add_cylinder(bm, 0, h * 0.36, w * 0.44, w * 0.58, segs=16)
        _add_cylinder(bm, h * 0.36, h * 0.78, w * 0.58, w * 0.42, segs=16)
        _add_cylinder(bm, h * 0.78, h * 0.96, w * 0.42, w * 0.14, segs=16)
        _add_cylinder(bm_acc, h * 0.92, h * 0.96, w * 0.24, w * 0.20, segs=16)

    elif kind == "zifeng":
        # Nanjing Zifeng Tower — stepped asymmetrical spire tower
        _add_prism(bm, 0, h * 0.48, w * 1.10, d * 0.96, w * 0.96, d * 0.88)
        _add_prism(bm, h * 0.48, h * 0.82, w * 0.82, d * 0.76, w * 0.62, d * 0.62, ox=-w * 0.10)
        _add_prism(bm_acc, h * 0.80, h * 0.83, w * 0.66, d * 0.66, ox=-w * 0.10)
        _add_spire(bm_acc, h * 0.82, h * 0.28, 0.45, ox=-w * 0.14)

    elif kind == "setback_tower":
        _add_prism(bm, 0, h * 0.22, w * 1.16, d * 1.14)
        _add_prism(bm, h * 0.22, h * 0.72, w * 0.92, d * 0.90)
        _add_prism(bm, h * 0.72, h * 0.97, w * 0.66, d * 0.64)
        _add_prism(bm_acc, h * 0.915, h * 0.935, w * 0.685, d * 0.665)

    else:
        # Clean chamfered modern tower with glowing crown band
        _add_prism(bm, 0, h * 0.14, w * 1.12, d * 1.12)
        _add_prism(bm, h * 0.14, h * 0.94, w, d)
        _add_prism(bm_acc, h * 0.92, h * 0.97, w * 1.02, d * 1.02)

    objs = []
    if len(bm.verts) > 0:
        objs.append(_create_mesh_obj(name, bm, mat_main, col, loc=loc, rot_z=rot_z))
    else:
        bm.free()
    if len(bm_acc.verts) > 0:
        objs.append(_create_mesh_obj(f"{name}_crown", bm_acc, mat_accent, col, loc=loc, rot_z=rot_z))
    else:
        bm_acc.free()
    return objs
