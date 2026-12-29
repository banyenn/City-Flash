"""
Seven flagship city blueprints for City-Flash Blender 5.3 pipeline:
  la, shanghai, newyork, hongkong, tokyo, chongqing, beijing

All coordinates use Three.js world space:
  +X = east, -X = west, +Z = south (near camera), -Z = north (horizon).
The Blender builder automatically converts (x, z, y_h) -> (x, -z, y_h) so exported
GLB meshes align 1:1 with the emitted CityConfig JSON.
"""


def _build_grid_network(avenues, streets, skip_edges=None):
    """Build orthogonal nodes & edges from avenue/street coordinate arrays."""
    skip_edges = skip_edges or set()
    nodes = []
    edges = []
    for ri, st in enumerate(streets):
        for ci, av in enumerate(avenues):
            kind = "entry" if ri == 0 else ("exit" if ri == len(streets) - 1 else "intersection")
            nodes.append({"id": f"{av['key']}_{st['key']}", "x": av["x"], "z": st["z"], "kind": kind})

    for ci, av in enumerate(avenues):
        for ri in range(len(streets) - 1):
            a = f"{av['key']}_{streets[ri]['key']}"
            b = f"{av['key']}_{streets[ri + 1]['key']}"
            if (a, b) not in skip_edges and (b, a) not in skip_edges:
                edges.append({"from": a, "to": b, "width": av["width"], "tier": av["tier"]})

    for ri, st in enumerate(streets):
        for ci in range(len(avenues) - 1):
            a = f"{avenues[ci]['key']}_{st['key']}"
            b = f"{avenues[ci + 1]['key']}_{st['key']}"
            if (a, b) not in skip_edges and (b, a) not in skip_edges:
                edges.append({"from": a, "to": b, "width": st["width"], "tier": st["tier"]})

    return nodes, edges


def _grid_blocks(avenues, streets, zone_fn, extra_x=None, z_range=(110, -340, 26)):
    blocks = []
    for ri in range(len(streets) - 1):
        z0, z1 = streets[ri]["z"], streets[ri + 1]["z"]
        zm = (z0 + z1) / 2.0
        dp = abs(z0 - z1) - max(streets[ri]["width"], streets[ri + 1]["width"]) - 2.2
        if dp < 5:
            continue
        for ci in range(len(avenues) - 1):
            x0, x1 = avenues[ci]["x"], avenues[ci + 1]["x"]
            xm = (x0 + x1) / 2.0
            wd = abs(x1 - x0) - max(avenues[ci]["width"], avenues[ci + 1]["width"]) - 2.2
            if wd < 5:
                continue
            ztype = zone_fn(xm, zm)
            if ztype is not None:
                blocks.append({"x": xm, "z": zm, "width": wd, "depth": dp, "zone": ztype})

    if extra_x:
        # Seamless dense outer city fabric with zero blank vertical corridor gaps
        lo_x = min(extra_x)
        hi_x = max(extra_x)
        inner_min = min(a["x"] for a in avenues) - 12
        inner_max = max(a["x"] for a in avenues) + 12
        dense_x = []
        x = lo_x
        while x <= inner_min:
            dense_x.append(x)
            x += 19
        x = inner_max
        while x <= hi_x:
            dense_x.append(x)
            x += 19
        z_start, z_end, _ = z_range
        for ex in dense_x:
            z = z_start
            while z >= z_end:
                ztype = zone_fn(ex, z)
                if ztype is not None:
                    blocks.append({"x": ex, "z": z, "width": 16.5, "depth": 16.5, "zone": ztype})
                z -= 19
    return blocks


def _make_standard_routes(avenues, streets, prefix, labels):
    """Create 4 varied recommended routes that always traverse valid grid edges."""
    def nid(ai, si):
        return f"{avenues[ai]['key']}_{streets[si]['key']}"

    max_a = len(avenues) - 1
    max_s = len(streets) - 1
    mid_a = max_a // 2

    # 1. Center landmark rush with gentle S-curve
    r_center = []
    a = mid_a
    for s in range(max_s + 1):
        r_center.append(nid(a, s))
        if s in (2, 5, 8) and a + 1 <= max_a:
            r_center.append(nid(a + 1, s))
            a += 1
        elif s in (4, 7) and a - 1 >= 0:
            r_center.append(nid(a - 1, s))
            a -= 1

    # 2. Wide zigzag S-bends
    r_zig = []
    go_right = True
    for s in range(max_s + 1):
        rng = range(0, max_a + 1) if go_right else range(max_a, -1, -1)
        if s <= 6 or s % 2 == 0:
            for ai in rng:
                r_zig.append(nid(ai, s))
            go_right = not go_right
        else:
            r_zig.append(nid(max_a if not go_right else 0, s))

    # 3. Left flank sweep to center exit
    r_flank = [nid(0, s) for s in range(min(4, max_s + 1))]
    for ai in range(1, mid_a + 1):
        r_flank.append(nid(ai, min(3, max_s)))
    for s in range(min(4, max_s + 1), max_s + 1):
        r_flank.append(nid(mid_a, s))

    # 4. Straight monumental axis
    r_axis = [nid(mid_a, s) for s in range(max_s + 1)]

    return [
        {"id": f"{prefix}_landmarks", "name": labels[0][0], "desc": labels[0][1], "nodeIds": r_center},
        {"id": f"{prefix}_zigzag", "name": labels[1][0], "desc": labels[1][1], "nodeIds": r_zig},
        {"id": f"{prefix}_flank", "name": labels[2][0], "desc": labels[2][1], "nodeIds": r_flank},
        {"id": f"{prefix}_axis", "name": labels[3][0], "desc": labels[3][1], "nodeIds": r_axis},
    ]


def _la_blueprint():
    avenues = [
        {"key": "fig", "x": -42, "width": 4.8, "tier": "arterial"},
        {"key": "flower", "x": -26, "width": 4.0, "tier": "street"},
        {"key": "grand", "x": -10, "width": 4.8, "tier": "arterial"},
        {"key": "olive", "x": 6, "width": 4.2, "tier": "street"},
        {"key": "hill", "x": 22, "width": 4.6, "tier": "arterial"},
        {"key": "broad", "x": 38, "width": 4.4, "tier": "street"},
    ]
    streets = [
        {"key": "s11", "z": 96, "width": 4.4, "tier": "arterial"},
        {"key": "s10", "z": 74, "width": 3.8, "tier": "street"},
        {"key": "s9", "z": 54, "width": 4.4, "tier": "arterial"},
        {"key": "s8", "z": 34, "width": 3.8, "tier": "street"},
        {"key": "s7", "z": 14, "width": 4.2, "tier": "street"},
        {"key": "s6", "z": -6, "width": 4.8, "tier": "arterial"},
        {"key": "s5", "z": -26, "width": 4.0, "tier": "street"},
        {"key": "s4", "z": -46, "width": 4.0, "tier": "street"},
        {"key": "s3", "z": -66, "width": 4.6, "tier": "arterial"},
        {"key": "s2", "z": -96, "width": 4.0, "tier": "street"},
        {"key": "s1", "z": -132, "width": 4.2, "tier": "arterial"},
        {"key": "fwy", "z": -172, "width": 4.0, "tier": "street"},
        {"key": "far1", "z": -216, "width": 4.2, "tier": "street"},
        {"key": "far2", "z": -266, "width": 4.2, "tier": "arterial"},
    ]
    nodes, edges = _build_grid_network(avenues, streets)

    def zone_fn(x, z):
        if -56 <= z <= 12 and -40 <= x <= 34:
            return "cbd"
        if 12 < z <= 52 and -48 <= x <= 40:
            return "warehouse"
        if -94 <= z <= 12 and -50 <= x <= 42:
            return "midtown"
        return "residential"

    blocks = _grid_blocks(avenues, streets, zone_fn, extra_x=[-180, -152, -124, -96, -68, 62, 90, 118, 146, 174], z_range=(110, -310, 28))
    landmarks = [
        {"id": "wilshire_grand", "name": "Wilshire Grand Center", "kind": "wilshire_grand", "x": -34, "z": 4, "width": 10.5, "depth": 9.0, "height": 68, "mat": "glass_blue"},
        {"id": "us_bank", "name": "U.S. Bank Tower", "kind": "us_bank", "x": -18, "z": -16, "width": 11.5, "depth": 11.5, "height": 64, "mat": "glass_silver"},
        {"id": "aon_center", "name": "Aon Center", "kind": "aon_center", "x": -34, "z": -16, "width": 9.6, "depth": 9.0, "height": 56, "mat": "concrete_light"},
        {"id": "gas_company", "name": "Gas Company Tower", "kind": "setback_tower", "x": -2, "z": -16, "width": 9.5, "depth": 9.5, "height": 50, "mat": "glass_blue"},
        {"id": "fig_at_wilshire", "name": "Figueroa at Wilshire", "kind": "setback_tower", "x": -34, "z": -36, "width": 9.2, "depth": 9.2, "height": 48, "mat": "glass_teal"},
        {"id": "ca_plaza_1", "name": "One California Plaza", "kind": "setback_tower", "x": -2, "z": -36, "width": 9.0, "depth": 8.6, "height": 45, "mat": "glass_silver"},
        {"id": "bofa_plaza", "name": "Bank of America Plaza", "kind": "setback_tower", "x": 14, "z": -16, "width": 9.8, "depth": 9.0, "height": 52, "mat": "concrete_warm"},
        {"id": "city_nat", "name": "City National Plaza", "kind": "aon_center", "x": 14, "z": 4, "width": 8.8, "depth": 8.4, "height": 46, "mat": "glass_dark"},
    ]
    freeways = [
        {"points": [[-175, 4.8, 72], [-70, 5.4, 58], [0, 5.2, 62], [75, 5.4, 52], [175, 4.6, 36]], "width": 9.2},
        {"points": [[-175, 4.6, -108], [-65, 5.8, -118], [5, 5.6, -112], [82, 5.5, -124], [175, 4.5, -138]], "width": 8.6},
    ]
    routes = _make_standard_routes(avenues, streets, "la", [
        ("地标穿心", "贴脸穿过 Wilshire Grand 与 U.S. Bank Tower 峡谷"),
        ("极限蛇形", "横跨全部主干道的满幅度 S 弯"),
        ("双桥夜驰", "斜穿前后两座高速立交，视差层次最强"),
        ("闪电中轴", "沿 Grand 大道直线爆冲贯穿整座洛杉矶"),
    ])
    return {
        "id": "la", "name": "洛杉矶", "subtitle": "Downtown LA · Bunker Hill",
        "seed": 1001, "palette": "la",
        "worldWidth": 420, "worldDepth": 520,
        "cameraPos": [8, 128, 198], "cameraTarget": [-4, 16, -24], "cameraFov": 46,
        "nodes": nodes, "edges": edges, "blocks": blocks, "landmarks": landmarks,
        "freewayCurves": freeways, "waterPolys": [], "mountainZ": -360, "mountainHeight": 38,
        "heroFallbackRoute": routes[0]["nodeIds"], "recommendedRoutes": routes,
    }


def _shanghai_blueprint():
    avenues = [
        {"key": "bund", "x": -56, "width": 5.0, "tier": "arterial"},
        {"key": "w_ljz", "x": -18, "width": 4.4, "tier": "street"},
        {"key": "century", "x": 4, "width": 5.6, "tier": "arterial"},
        {"key": "ljz_e", "x": 26, "width": 4.4, "tier": "street"},
        {"key": "pudong", "x": 48, "width": 4.8, "tier": "arterial"},
    ]
    streets = [
        {"key": "s9", "z": 98, "width": 4.6, "tier": "arterial"},
        {"key": "s8", "z": 72, "width": 4.0, "tier": "street"},
        {"key": "s7", "z": 46, "width": 4.4, "tier": "arterial"},
        {"key": "s6", "z": 20, "width": 4.2, "tier": "street"},
        {"key": "s5", "z": -6, "width": 5.0, "tier": "arterial"},
        {"key": "s4", "z": -32, "width": 4.2, "tier": "street"},
        {"key": "s3", "z": -58, "width": 4.6, "tier": "arterial"},
        {"key": "s2", "z": -92, "width": 4.2, "tier": "street"},
        {"key": "s1", "z": -130, "width": 4.4, "tier": "arterial"},
        {"key": "far1", "z": -175, "width": 4.2, "tier": "street"},
        {"key": "far2", "z": -225, "width": 4.4, "tier": "arterial"},
    ]
    nodes, edges = _build_grid_network(avenues, streets)

    def zone_fn(x, z):
        # Huangpu River channel running around x=-36 with gentle S curve
        river_cx = -36 + 8.0 * (z / 160.0)
        if abs(x - river_cx) < 16:
            return None
        if x < river_cx - 14:
            return "historic" if -70 <= z <= 70 else "residential"
        if -75 <= z <= 35 and -16 <= x <= 56:
            return "cbd"
        return "midtown" if -120 <= z <= 80 else "residential"

    blocks = _grid_blocks(avenues, streets, zone_fn, extra_x=[-170, -142, -114, -86, 78, 106, 134, 162], z_range=(110, -290, 28))
    landmarks = [
        {"id": "shanghai_tower", "name": "上海中心大厦", "kind": "shanghai_tower", "x": 15, "z": -18, "width": 12.5, "depth": 12.5, "height": 96, "mat": "glass_cyan", "accentMat": "glow_cyan"},
        {"id": "swfc", "name": "上海环球金融中心", "kind": "swfc", "x": 36, "z": -12, "width": 12.0, "depth": 10.5, "height": 82, "mat": "glass_silver", "accentMat": "glow_cool"},
        {"id": "jin_mao", "name": "金茂大厦", "kind": "jin_mao", "x": 15, "z": 6, "width": 10.8, "depth": 10.8, "height": 72, "mat": "glass_silver", "accentMat": "glow_gold"},
        {"id": "oriental_pearl", "name": "东方明珠塔", "kind": "oriental_pearl", "x": -7, "z": -42, "width": 11.0, "depth": 11.0, "height": 86, "mat": "glass_silver", "accentMat": "glow_magenta"},
        {"id": "ifcs_sh", "name": "国金中心双塔", "kind": "setback_tower", "x": -7, "z": -10, "width": 9.8, "depth": 9.2, "height": 54, "mat": "glass_blue"},
        {"id": "bund_bank", "name": "外滩汇丰大楼", "kind": "aon_center", "x": -70, "z": 4, "width": 16.0, "depth": 12.0, "height": 28, "mat": "concrete_warm", "accentMat": "glow_gold"},
    ]
    # Huangpu River water strip
    water_polys = [
        [[-52, 160], [-20, 160], [-26, 40], [-36, -60], [-56, -180], [-74, -320], [-110, -320], [-92, -180], [-70, -60], [-60, 40]]
    ]
    freeways = [
        {"points": [[-175, 5.2, 58], [-82, 6.2, 56], [-32, 8.8, 52], [35, 6.0, 48], [175, 5.0, 42]], "width": 8.4},
        {"points": [[-175, 5.0, -108], [-90, 6.2, -104], [-42, 8.5, -102], [45, 6.0, -106], [175, 4.8, -116]], "width": 8.0},
    ]
    routes = _make_standard_routes(avenues, streets, "sh", [
        ("三件套穿心", "贴着上海中心、环球金融与金茂大厦高速穿梭"),
        ("浦江极限蛇形", "横跨外滩与陆家嘴两岸的高密度急弯"),
        ("外滩冲锋", "沿外滩万国建筑群折入东方明珠峡谷"),
        ("世纪大道中轴", "直线爆冲贯穿整个陆家嘴金融区"),
    ])
    return {
        "id": "shanghai", "name": "上海", "subtitle": "陆家嘴 · 外滩",
        "seed": 2002, "palette": "cyber_east",
        "worldWidth": 420, "worldDepth": 480,
        "cameraPos": [14, 134, 198], "cameraTarget": [-6, 18, -22], "cameraFov": 46,
        "nodes": nodes, "edges": edges, "blocks": blocks, "landmarks": landmarks,
        "freewayCurves": freeways, "waterPolys": water_polys, "mountainZ": None, "mountainHeight": 0,
        "heroFallbackRoute": routes[0]["nodeIds"], "recommendedRoutes": routes,
    }


def _newyork_blueprint():
    avenues = [
        {"key": "a8", "x": -46, "width": 4.6, "tier": "arterial"},
        {"key": "a7", "x": -28, "width": 4.2, "tier": "street"},
        {"key": "bway", "x": -10, "width": 5.0, "tier": "arterial"},
        {"key": "a5", "x": 8, "width": 5.0, "tier": "arterial"},
        {"key": "mad", "x": 26, "width": 4.2, "tier": "street"},
        {"key": "lex", "x": 44, "width": 4.6, "tier": "arterial"},
    ]
    streets = [
        {"key": "st28", "z": 102, "width": 4.2, "tier": "street"},
        {"key": "st34", "z": 74, "width": 4.8, "tier": "arterial"},
        {"key": "st38", "z": 50, "width": 3.8, "tier": "street"},
        {"key": "st42", "z": 24, "width": 5.0, "tier": "arterial"},
        {"key": "st46", "z": 0, "width": 3.8, "tier": "street"},
        {"key": "st50", "z": -24, "width": 4.4, "tier": "arterial"},
        {"key": "st54", "z": -48, "width": 3.8, "tier": "street"},
        {"key": "st57", "z": -72, "width": 4.8, "tier": "arterial"},
        {"key": "st59", "z": -100, "width": 4.6, "tier": "arterial"},
        {"key": "cp1", "z": -142, "width": 4.2, "tier": "street"},
        {"key": "cp2", "z": -188, "width": 4.4, "tier": "arterial"},
        {"key": "cp3", "z": -238, "width": 4.4, "tier": "arterial"},
    ]
    nodes, edges = _build_grid_network(avenues, streets)

    def zone_fn(x, z):
        # Central Park green corridor in the north
        if z < -104 and -24 <= x <= 28:
            return "park"
        if -92 <= z <= 64 and -48 <= x <= 48:
            return "cbd"
        return "midtown" if -140 <= z <= 95 else "residential"

    blocks = _grid_blocks(avenues, streets, zone_fn, extra_x=[-174, -146, -118, -90, -64, 68, 96, 124, 152], z_range=(110, -290, 26))
    landmarks = [
        {"id": "empire_state", "name": "Empire State Building", "kind": "empire_state", "x": 17, "z": 38, "width": 12.2, "depth": 10.6, "height": 90, "mat": "concrete_warm", "accentMat": "glow_gold"},
        {"id": "chrysler", "name": "Chrysler Building", "kind": "chrysler", "x": 35, "z": 12, "width": 10.5, "depth": 10.5, "height": 76, "mat": "glass_silver", "accentMat": "glow_cool"},
        {"id": "one_wtc", "name": "One Vanderbilt", "kind": "one_wtc", "x": 17, "z": 12, "width": 11.4, "depth": 11.4, "height": 84, "mat": "glass_blue", "accentMat": "glow_cyan"},
        {"id": "rock_plaza", "name": "30 Rockefeller Plaza", "kind": "setback_tower", "x": -1, "z": -12, "width": 11.0, "depth": 10.5, "height": 64, "mat": "concrete_light"},
        {"id": "central_park_t", "name": "Central Park Tower", "kind": "aon_center", "x": -19, "z": -60, "width": 9.0, "depth": 8.8, "height": 88, "mat": "glass_cyan", "accentMat": "glow_cyan"},
        {"id": "steinway", "name": "111 W 57th", "kind": "setback_tower", "x": -1, "z": -60, "width": 7.4, "depth": 8.4, "height": 78, "mat": "concrete_warm", "accentMat": "glow_gold"},
        {"id": "times_sq", "name": "Times Square Tower", "kind": "aon_center", "x": -19, "z": 12, "width": 10.2, "depth": 10.2, "height": 58, "mat": "glass_dark", "accentMat": "glow_magenta"},
    ]
    routes = _make_standard_routes(avenues, streets, "ny", [
        ("帝国穿心", "紧贴帝国大厦与克莱斯勒大厦中城峡谷"),
        ("百老汇蛇形", "横穿曼哈顿 6 条纵轴大道的极限折返"),
        ("时代广场绕行", "经第八大道突入中城霓虹核心"),
        ("第五大道中轴", "笔直贯穿第五大道直抵中央公园南缘"),
    ])
    return {
        "id": "newyork", "name": "纽约", "subtitle": "曼哈顿中城 · 下城",
        "seed": 3003, "palette": "manhattan",
        "worldWidth": 420, "worldDepth": 490,
        "cameraPos": [0, 128, 198], "cameraTarget": [0, 18, -22], "cameraFov": 46,
        "nodes": nodes, "edges": edges, "blocks": blocks, "landmarks": landmarks,
        "freewayCurves": [], "waterPolys": [], "mountainZ": None, "mountainHeight": 0,
        "heroFallbackRoute": routes[0]["nodeIds"], "recommendedRoutes": routes,
    }


def _hongkong_blueprint():
    avenues = [
        {"key": "conn", "x": -44, "width": 4.4, "tier": "street"},
        {"key": "des_voeux", "x": -22, "width": 4.8, "tier": "arterial"},
        {"key": "queens", "x": 0, "width": 5.0, "tier": "arterial"},
        {"key": "henn", "x": 22, "width": 4.6, "tier": "arterial"},
        {"key": "harbour_r", "x": 44, "width": 4.2, "tier": "street"},
    ]
    streets = [
        {"key": "s8", "z": 96, "width": 4.4, "tier": "arterial"},
        {"key": "s7", "z": 66, "width": 4.2, "tier": "street"},
        {"key": "s6", "z": 36, "width": 4.8, "tier": "arterial"},
        {"key": "s5", "z": 6, "width": 4.4, "tier": "street"},
        {"key": "s4", "z": -24, "width": 4.8, "tier": "arterial"},
        {"key": "s3", "z": -60, "width": 4.2, "tier": "street"},
        {"key": "s2", "z": -104, "width": 4.4, "tier": "arterial"},
        {"key": "s1", "z": -152, "width": 4.2, "tier": "street"},
        {"key": "far1", "z": -205, "width": 4.4, "tier": "arterial"},
    ]
    nodes, edges = _build_grid_network(avenues, streets)

    def zone_fn(x, z):
        # Victoria Harbour runs horizontally across z in [-86, -42]
        if -86 <= z <= -42:
            return None
        if -40 <= z <= 68 and -48 <= x <= 48:
            return "cbd"
        return "midtown" if z < -88 else "residential"

    blocks = _grid_blocks(avenues, streets, zone_fn, extra_x=[-168, -140, -112, -84, 76, 104, 132, 160], z_range=(106, -265, 26))
    landmarks = [
        {"id": "ifc_two", "name": "国际金融中心二期", "kind": "ifc_hk", "x": -11, "z": -22, "width": 11.8, "depth": 11.8, "height": 88, "mat": "glass_silver", "accentMat": "glow_cool"},
        {"id": "boc_hk", "name": "中银大厦", "kind": "boc_hk", "x": 11, "z": 18, "width": 11.6, "depth": 11.6, "height": 82, "mat": "glass_cyan", "accentMat": "glow_cyan"},
        {"id": "cheung_kong", "name": "长江集团中心", "kind": "aon_center", "x": -11, "z": 18, "width": 10.6, "depth": 10.6, "height": 68, "mat": "glass_blue"},
        {"id": "the_center", "name": "中环中心", "kind": "setback_tower", "x": -33, "z": 2, "width": 10.4, "depth": 10.4, "height": 74, "mat": "glass_dark", "accentMat": "glow_magenta"},
        {"id": "central_plaza", "name": "中环广场", "kind": "us_bank", "x": 33, "z": 2, "width": 10.2, "depth": 10.2, "height": 76, "mat": "glass_silver", "accentMat": "glow_gold"},
        {"id": "icc_hk", "name": "环球贸易广场 ICC", "kind": "setback_tower", "x": -32, "z": -116, "width": 12.2, "depth": 12.2, "height": 94, "mat": "glass_blue", "accentMat": "glow_cyan"},
    ]
    water_polys = [[[-220, -40], [220, -40], [220, -88], [-220, -88]]]
    freeways = [
        {"points": [[-170, 6.2, -32], [-50, 7.2, -36], [40, 7.0, -34], [170, 5.8, -28]], "width": 8.0},
    ]
    routes = _make_standard_routes(avenues, streets, "hk", [
        ("维港双雄", "穿梭中银大厦与 IFC 二期，直冲维港"),
        ("中环蛇形", "高密度霓虹摩天楼间极限折返"),
        ("海傍快闪", "从西区绕入维港海滨再切回九龙"),
        ("皇后大道中轴", "直线穿透中环核心群直抵对岸"),
    ])
    return {
        "id": "hongkong", "name": "香港", "subtitle": "维多利亚港 · 中环",
        "seed": 4004, "palette": "neon_hk",
        "worldWidth": 420, "worldDepth": 460,
        "cameraPos": [8, 128, 194], "cameraTarget": [-2, 18, -20], "cameraFov": 46,
        "nodes": nodes, "edges": edges, "blocks": blocks, "landmarks": landmarks,
        "freewayCurves": freeways, "waterPolys": water_polys, "mountainZ": -320, "mountainHeight": 42,
        "heroFallbackRoute": routes[0]["nodeIds"], "recommendedRoutes": routes,
    }


def _tokyo_blueprint():
    avenues = [
        {"key": "w_sh", "x": -46, "width": 4.4, "tier": "street"},
        {"key": "park_a", "x": -24, "width": 4.8, "tier": "arterial"},
        {"key": "chuo", "x": -2, "width": 5.2, "tier": "arterial"},
        {"key": "koma", "x": 20, "width": 4.6, "tier": "arterial"},
        {"key": "meiji", "x": 42, "width": 4.8, "tier": "arterial"},
    ]
    streets = [
        {"key": "s9", "z": 98, "width": 4.4, "tier": "arterial"},
        {"key": "s8", "z": 70, "width": 4.0, "tier": "street"},
        {"key": "s7", "z": 42, "width": 4.4, "tier": "arterial"},
        {"key": "s6", "z": 14, "width": 4.2, "tier": "street"},
        {"key": "s5", "z": -14, "width": 4.8, "tier": "arterial"},
        {"key": "s4", "z": -42, "width": 4.2, "tier": "street"},
        {"key": "s3", "z": -74, "width": 4.6, "tier": "arterial"},
        {"key": "s2", "z": -112, "width": 4.2, "tier": "street"},
        {"key": "s1", "z": -156, "width": 4.4, "tier": "arterial"},
        {"key": "far1", "z": -208, "width": 4.4, "tier": "arterial"},
    ]
    nodes, edges = _build_grid_network(avenues, streets)

    def zone_fn(x, z):
        if -78 <= z <= 38 and -50 <= x <= 28:
            return "cbd"
        if x > 28 and -80 <= z <= 60:
            return "midtown"
        return "residential"

    blocks = _grid_blocks(avenues, streets, zone_fn, extra_x=[-174, -146, -118, -90, -64, 72, 100, 128, 156], z_range=(108, -280, 26))
    landmarks = [
        {"id": "tokyo_metro", "name": "东京都厅", "kind": "tokyo_metro", "x": -35, "z": -2, "width": 14.0, "depth": 10.5, "height": 74, "mat": "concrete_light", "accentMat": "glow_cool"},
        {"id": "cocoon_tokyo", "name": "Mode 学园茧塔", "kind": "cocoon_tokyo", "x": 9, "z": 0, "width": 10.6, "depth": 10.6, "height": 68, "mat": "glass_silver", "accentMat": "glow_cyan"},
        {"id": "park_tower", "name": "新宿公园塔", "kind": "setback_tower", "x": -35, "z": 30, "width": 11.4, "depth": 10.2, "height": 70, "mat": "glass_blue"},
        {"id": "shinjuku_mit", "name": "新宿三井大厦", "kind": "aon_center", "x": -13, "z": -28, "width": 10.2, "depth": 9.8, "height": 62, "mat": "glass_dark", "accentMat": "glow_gold"},
        {"id": "docomo_yoyogi", "name": "Docomo 代代木塔", "kind": "empire_state", "x": 31, "z": 52, "width": 9.2, "depth": 9.2, "height": 72, "mat": "concrete_warm", "accentMat": "glow_magenta"},
        {"id": "shinjuku_ctr", "name": "新宿中心大厦", "kind": "setback_tower", "x": -13, "z": 2, "width": 9.8, "depth": 9.8, "height": 58, "mat": "glass_teal"},
    ]
    freeways = [
        {"points": [[-175, 6.0, 26], [-70, 6.6, 22], [18, 6.4, 28], [95, 6.2, 20], [175, 5.8, 10]], "width": 8.4},
        {"points": [[28, 5.2, 130], [32, 5.6, 15], [30, 5.6, -90], [26, 5.2, -230]], "width": 7.6},
    ]
    routes = _make_standard_routes(avenues, streets, "tk", [
        ("新宿摩天谷", "穿梭东京都厅与茧塔，极速过首都高"),
        ("歌舞伎蛇形", "沿西新宿与东新宿高密度街区满幅折返"),
        ("公园塔绕行", "经公园大道斜切东京核心簇"),
        ("中央通中轴", "笔直贯穿西新宿高楼群"),
    ])
    return {
        "id": "tokyo", "name": "东京", "subtitle": "新宿 · 首都高",
        "seed": 5005, "palette": "cyber_east",
        "worldWidth": 420, "worldDepth": 470,
        "cameraPos": [10, 128, 196], "cameraTarget": [-4, 17, -18], "cameraFov": 46,
        "nodes": nodes, "edges": edges, "blocks": blocks, "landmarks": landmarks,
        "freewayCurves": freeways, "waterPolys": [], "mountainZ": -330, "mountainHeight": 30,
        "heroFallbackRoute": routes[0]["nodeIds"], "recommendedRoutes": routes,
    }


def _chongqing_blueprint():
    avenues = [
        {"key": "jiefang", "x": -40, "width": 4.4, "tier": "street"},
        {"key": "minzu", "x": -20, "width": 4.6, "tier": "arterial"},
        {"key": "xinhua", "x": 0, "width": 5.0, "tier": "arterial"},
        {"key": "binjiang", "x": 20, "width": 4.6, "tier": "arterial"},
        {"key": "nanbin", "x": 42, "width": 4.4, "tier": "street"},
    ]
    streets = [
        {"key": "s8", "z": 96, "width": 4.4, "tier": "arterial"},
        {"key": "s7", "z": 66, "width": 4.2, "tier": "street"},
        {"key": "s6", "z": 36, "width": 4.8, "tier": "arterial"},
        {"key": "s5", "z": 6, "width": 4.4, "tier": "street"},
        {"key": "s4", "z": -24, "width": 4.8, "tier": "arterial"},
        {"key": "s3", "z": -56, "width": 4.6, "tier": "arterial"},
        {"key": "s2", "z": -98, "width": 4.2, "tier": "street"},
        {"key": "s1", "z": -146, "width": 4.4, "tier": "arterial"},
        {"key": "far1", "z": -198, "width": 4.4, "tier": "arterial"},
    ]
    nodes, edges = _build_grid_network(avenues, streets)

    def zone_fn(x, z):
        # Twin rivers flanking the Yuzhong Peninsula
        if (x < -46 and z < 80) or (x > 30 and z < 60 and z > -140) or (-88 <= z <= -54):
            return None
        if -52 <= z <= 48 and -42 <= x <= 28:
            return "cbd"
        return "midtown"

    blocks = _grid_blocks(avenues, streets, zone_fn, extra_x=[-164, -134, -104, 78, 108, 138, 168], z_range=(106, -260, 28))
    landmarks = [
        {"id": "raffles_cq", "name": "重庆来福士", "kind": "raffles_cq", "x": 0, "z": -42, "width": 16.0, "depth": 11.0, "height": 76, "mat": "glass_silver", "accentMat": "glow_cyan"},
        {"id": "cq_wfc", "name": "重庆环球金融中心", "kind": "setback_tower", "x": -10, "z": 20, "width": 10.6, "depth": 10.6, "height": 78, "mat": "glass_blue", "accentMat": "glow_gold"},
        {"id": "cq_ifs", "name": "江北嘴 IFS", "kind": "aon_center", "x": -8, "z": -118, "width": 11.2, "depth": 11.2, "height": 70, "mat": "glass_cyan", "accentMat": "glow_cool"},
        {"id": "cq_jiefang", "name": "联合国际", "kind": "us_bank", "x": 10, "z": 22, "width": 9.8, "depth": 9.8, "height": 64, "mat": "glass_silver", "accentMat": "glow_magenta"},
        {"id": "cq_nanbin", "name": "喜来登双子塔", "kind": "tokyo_metro", "x": 78, "z": 4, "width": 12.0, "depth": 9.6, "height": 58, "mat": "concrete_warm", "accentMat": "glow_gold"},
    ]
    water_polys = [
        [[-108, 160], [-52, 160], [-48, -55], [-210, -55], [-210, -98], [-52, -98], [-62, -260], [-128, -260]],
        [[28, 160], [66, 160], [68, -60], [210, -60], [210, -104], [62, -104], [52, -260], [24, -260]],
    ]
    freeways = [
        {"points": [[-175, 8.6, -24], [-68, 9.2, -22], [18, 7.6, -20], [175, 6.8, -18]], "width": 8.4},
        {"points": [[-175, 8.4, 34], [-72, 9.0, 32], [28, 8.8, 30], [175, 7.6, 26]], "width": 8.0},
    ]
    routes = _make_standard_routes(avenues, streets, "cq", [
        ("两江来福士", "沿渝中半岛脊梁直穿来福士水晶连廊"),
        ("8D魔幻蛇形", "在半岛高楼与跨江高架间疯狂折返"),
        ("滨江疾驰", "掠过解放碑与双子塔夜景"),
        ("朝天门中轴", "笔直冲锋跨越朝天门江面"),
    ])
    return {
        "id": "chongqing", "name": "重庆", "subtitle": "渝中半岛 · 来福士",
        "seed": 6006, "palette": "cyber_cq",
        "worldWidth": 420, "worldDepth": 460,
        "cameraPos": [12, 132, 196], "cameraTarget": [-2, 18, -20], "cameraFov": 46,
        "nodes": nodes, "edges": edges, "blocks": blocks, "landmarks": landmarks,
        "freewayCurves": freeways, "waterPolys": water_polys, "mountainZ": -320, "mountainHeight": 46,
        "heroFallbackRoute": routes[0]["nodeIds"], "recommendedRoutes": routes,
    }


def _beijing_blueprint():
    avenues = [
        {"key": "jianguo_w", "x": -48, "width": 4.8, "tier": "arterial"},
        {"key": "dongsanh", "x": -24, "width": 5.2, "tier": "arterial"},
        {"key": "cbd_axis", "x": 0, "width": 5.6, "tier": "arterial"},
        {"key": "guanghua", "x": 24, "width": 4.8, "tier": "arterial"},
        {"key": "cbd_e", "x": 48, "width": 4.6, "tier": "street"},
    ]
    streets = [
        {"key": "s9", "z": 100, "width": 4.8, "tier": "arterial"},
        {"key": "s8", "z": 72, "width": 4.2, "tier": "street"},
        {"key": "changan", "z": 42, "width": 5.8, "tier": "arterial"},
        {"key": "s6", "z": 12, "width": 4.4, "tier": "street"},
        {"key": "s5", "z": -16, "width": 4.8, "tier": "arterial"},
        {"key": "s4", "z": -44, "width": 4.2, "tier": "street"},
        {"key": "s3", "z": -76, "width": 4.6, "tier": "arterial"},
        {"key": "s2", "z": -116, "width": 4.4, "tier": "street"},
        {"key": "s1", "z": -160, "width": 4.6, "tier": "arterial"},
        {"key": "far1", "z": -210, "width": 4.6, "tier": "arterial"},
    ]
    nodes, edges = _build_grid_network(avenues, streets)

    def zone_fn(x, z):
        if -80 <= z <= 56 and -52 <= x <= 52:
            return "cbd"
        return "midtown" if -140 <= z <= 95 else "residential"

    blocks = _grid_blocks(avenues, streets, zone_fn, extra_x=[-174, -144, -114, -84, 80, 110, 140, 170], z_range=(110, -280, 28))
    landmarks = [
        {"id": "china_zun", "name": "中国尊", "kind": "china_zun", "x": 12, "z": -2, "width": 12.8, "depth": 12.8, "height": 96, "mat": "glass_blue", "accentMat": "glow_gold"},
        {"id": "cctv_hq", "name": "中央广播电视总台", "kind": "cctv_hq", "x": 12, "z": -30, "width": 15.0, "depth": 11.0, "height": 68, "mat": "glass_silver", "accentMat": "glow_cool"},
        {"id": "cwtc_3a", "name": "国贸三期 A 座", "kind": "setback_tower", "x": -12, "z": 24, "width": 11.2, "depth": 11.2, "height": 74, "mat": "glass_cyan", "accentMat": "glow_cool"},
        {"id": "cwtc_3b", "name": "国贸三期 B 座", "kind": "aon_center", "x": -12, "z": -2, "width": 10.4, "depth": 10.4, "height": 60, "mat": "glass_silver"},
        {"id": "yintai_bj", "name": "北京银泰中心", "kind": "tokyo_metro", "x": -12, "z": 54, "width": 12.5, "depth": 10.5, "height": 58, "mat": "glass_dark", "accentMat": "glow_gold"},
        {"id": "fortune_plaza", "name": "财富金融中心", "kind": "setback_tower", "x": 36, "z": -2, "width": 10.6, "depth": 10.6, "height": 56, "mat": "glass_blue"},
    ]
    freeways = [
        {"points": [[-175, 4.8, 42], [-60, 5.2, 42], [60, 5.2, 42], [175, 4.8, 42]], "width": 9.6},
        {"points": [[-24, 4.8, 130], [-24, 5.2, 10], [-24, 5.2, -110], [-24, 4.8, -240]], "width": 8.6},
    ]
    routes = _make_standard_routes(avenues, streets, "bj", [
        ("国贸尊荣", "直穿中国尊与央视大裤衩地标群"),
        ("三环蛇形", "横跨长安街与东三环的宏大 S 弯"),
        ("长安街冲刺", "宽阔中轴高速折返进 CBD 核心"),
        ("CBD 中轴", "笔直穿透北京最繁华天际线"),
    ])
    return {
        "id": "beijing", "name": "北京", "subtitle": "国贸 CBD · 长安街",
        "seed": 7007, "palette": "beijing",
        "worldWidth": 420, "worldDepth": 470,
        "cameraPos": [8, 130, 198], "cameraTarget": [0, 18, -18], "cameraFov": 46,
        "nodes": nodes, "edges": edges, "blocks": blocks, "landmarks": landmarks,
        "freewayCurves": freeways, "waterPolys": [], "mountainZ": -340, "mountainHeight": 28,
        "heroFallbackRoute": routes[0]["nodeIds"], "recommendedRoutes": routes,
    }


from city_blueprints_batch2 import make_batch2_blueprints

BLUEPRINTS = {
    "la": _la_blueprint,
    "shanghai": _shanghai_blueprint,
    "newyork": _newyork_blueprint,
    "hongkong": _hongkong_blueprint,
    "tokyo": _tokyo_blueprint,
    "chongqing": _chongqing_blueprint,
    "beijing": _beijing_blueprint,
}

BLUEPRINTS.update(
    make_batch2_blueprints({
        "build_grid": _build_grid_network,
        "grid_blocks": _grid_blocks,
        "make_routes": _make_standard_routes,
    })
)
