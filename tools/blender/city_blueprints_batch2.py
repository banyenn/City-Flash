"""
Second batch of 11 city blueprints for City-Flash Blender 5.3 pipeline:
  guangzhou, shenzhen, chengdu, hangzhou, wuhan, nanjing,
  xian, tianjin, suzhou, changsha, london
"""


def _std_avenues(keys_xs, widths=None, tiers=None):
    out = []
    for i, (k, x) in enumerate(keys_xs):
        w = widths[i] if widths else (5.0 if i in (0, len(keys_xs) // 2, len(keys_xs) - 1) else 4.4)
        t = tiers[i] if tiers else ("arterial" if w >= 4.8 else "street")
        out.append({"key": k, "x": x, "width": w, "tier": t})
    return out


def _std_streets(keys_zs):
    out = []
    for i, (k, z) in enumerate(keys_zs):
        w = 4.8 if i % 2 == 0 else 4.2
        t = "arterial" if w >= 4.6 else "street"
        out.append({"key": k, "z": z, "width": w, "tier": t})
    return out


def _build_city(helpers, cid, name, subtitle, seed, palette, avenues, streets, zone_fn, landmarks, freeways, water_polys, mountain_z, mountain_h, route_labels, extra_x=None, cam_pos=None, cam_tgt=None):
    nodes, edges = helpers["build_grid"](avenues, streets)
    ex = extra_x or [-168, -138, -108, -78, 76, 106, 136, 166]
    blocks = helpers["grid_blocks"](avenues, streets, zone_fn, extra_x=ex, z_range=(106, -270, 22))
    routes = helpers["make_routes"](avenues, streets, cid, route_labels)
    return {
        "id": cid, "name": name, "subtitle": subtitle,
        "seed": seed, "palette": palette,
        "worldWidth": 420, "worldDepth": 470,
        "cameraPos": cam_pos or [8, 130, 196],
        "cameraTarget": cam_tgt or [0, 18, -20],
        "cameraFov": 46,
        "nodes": nodes, "edges": edges, "blocks": blocks, "landmarks": landmarks,
        "freewayCurves": freeways, "waterPolys": water_polys,
        "mountainZ": mountain_z, "mountainHeight": mountain_h,
        "heroFallbackRoute": routes[0]["nodeIds"], "recommendedRoutes": routes,
    }


def make_batch2_blueprints(helpers):
    def _guangzhou():
        avs = _std_avenues([("huaxia", -46), ("zhujiang_w", -22), ("axis", 0), ("zhujiang_e", 22), ("liede", 46)])
        sts = _std_streets([("s9", 98), ("s8", 68), ("s7", 38), ("s6", 10), ("s5", -18), ("s4", -48), ("s3", -82), ("s2", -122), ("s1", -166), ("far1", -212)])
        def zf(x, z):
            if 18 <= z <= 48:
                return None  # Pearl River
            if -58 <= z <= 16 and -48 <= x <= 48:
                return "cbd"
            return "midtown" if -120 <= z <= 90 else "residential"
        lms = [
            {"id": "canton_tower", "name": "广州塔", "kind": "canton_tower", "x": 0, "z": 66, "width": 11.2, "depth": 11.2, "height": 94, "mat": "glass_silver", "accentMat": "glow_magenta"},
            {"id": "gz_ctf", "name": "周大福金融中心 (东塔)", "kind": "setback_tower", "x": 14, "z": -16, "width": 11.0, "depth": 10.6, "height": 84, "mat": "glass_cyan", "accentMat": "glow_cyan"},
            {"id": "gz_ifc", "name": "广州国际金融中心 (西塔)", "kind": "cocoon_tokyo", "x": -14, "z": -16, "width": 10.6, "depth": 10.6, "height": 76, "mat": "glass_blue", "accentMat": "glow_cool"},
            {"id": "gz_citic", "name": "中信广场", "kind": "aon_center", "x": 0, "z": -66, "width": 11.2, "depth": 10.2, "height": 68, "mat": "glass_silver", "accentMat": "glow_gold"},
        ]
        fwy = [{"points": [[-175, 6.2, 34], [-40, 7.2, 32], [46, 7.2, 30], [175, 5.8, 28]], "width": 8.4}]
        water = [[[-220, 48], [220, 48], [220, 16], [-220, 16]]]
        return _build_city(helpers, "guangzhou", "广州", "珠江新城 · 广州塔", 8008, "cyber_east", avs, sts, zf, lms, fwy, water, -330, 26, [
            ("小蛮腰冲刺", "从广州塔跨过珠江直穿花城广场东西塔"),
            ("珠江蛇形", "横跨花城大道与猎德桥的高密度 S 弯"),
            ("东塔绕行", "贴近周大福中心与珠江北岸疾驰"),
            ("花城中轴", "笔直爆冲贯穿广州新中轴线"),
        ])

    def _shenzhen():
        avs = _std_avenues([("yitian_w", -46), ("yitian", -22), ("zhongxin", 0), ("jintian", 22), ("caitian", 46)])
        sts = _std_streets([("s9", 98), ("s8", 70), ("shennan", 40), ("s6", 12), ("s5", -16), ("s4", -44), ("s3", -74), ("s2", -114), ("s1", -158), ("far1", -208)])
        def zf(x, z):
            if -64 <= z <= 48 and -50 <= x <= 50:
                return "cbd"
            return "midtown" if -120 <= z <= 90 else "residential"
        lms = [
            {"id": "ping_an", "name": "平安金融中心", "kind": "ping_an", "x": -11, "z": 6, "width": 12.6, "depth": 12.6, "height": 98, "mat": "glass_silver", "accentMat": "glow_cyan"},
            {"id": "kk100", "name": "京基 100", "kind": "wilshire_grand", "x": 34, "z": -18, "width": 10.6, "depth": 9.8, "height": 78, "mat": "glass_blue", "accentMat": "glow_cool"},
            {"id": "sz_cgn", "name": "深交所运营中心", "kind": "aon_center", "x": -34, "z": 16, "width": 11.4, "depth": 10.2, "height": 58, "mat": "glass_cyan", "accentMat": "glow_cyan"},
            {"id": "sz_zhuoyue", "name": "卓越世纪中心", "kind": "twin_towers", "x": 11, "z": 24, "width": 12.0, "depth": 9.2, "height": 62, "mat": "glass_dark", "accentMat": "glow_gold"},
        ]
        fwy = [{"points": [[-175, 4.8, 40], [-60, 5.2, 40], [60, 5.2, 40], [175, 4.8, 40]], "width": 9.2}]
        return _build_city(helpers, "shenzhen", "深圳", "平安金融中心 · 人才公园", 9009, "cyber_east", avs, sts, zf, lms, fwy, [], -340, 28, [
            ("平安穿心", "紧贴平安金融中心高密度幕墙峡谷"),
            ("深南蛇形", "横穿福田 CBD 全主干道的极速折返"),
            ("双翼疾驰", "掠过京基 100 与卓越双塔"),
            ("中心中轴", "直线贯穿深圳最密摩天楼群"),
        ])

    def _chengdu():
        avs = _std_avenues([("jiannan", -46), ("yizhou", -22), ("tianfu", 0), ("kehua", 22), ("hongxing", 46)])
        sts = _std_streets([("s9", 98), ("s8", 70), ("s7", 40), ("s6", 12), ("s5", -16), ("s4", -44), ("s3", -74), ("s2", -114), ("s1", -158), ("far1", -208)])
        def zf(x, z):
            if -60 <= z <= 40 and -48 <= x <= 48:
                return "cbd"
            return "midtown" if -120 <= z <= 90 else "residential"
        lms = [
            {"id": "cd_twins", "name": "金融城双塔", "kind": "twin_towers", "x": 0, "z": 2, "width": 16.0, "depth": 10.6, "height": 78, "mat": "glass_cyan", "accentMat": "glow_gold"},
            {"id": "cd_ifs", "name": "成都 IFS", "kind": "setback_tower", "x": 28, "z": -30, "width": 11.4, "depth": 10.6, "height": 68, "mat": "glass_silver", "accentMat": "glow_cool"},
            {"id": "cd_global", "name": "环球中心", "kind": "aon_center", "x": -34, "z": 22, "width": 16.0, "depth": 12.0, "height": 34, "mat": "glass_blue", "accentMat": "glow_cyan"},
            {"id": "cd_west", "name": "西部国际金融中心", "kind": "us_bank", "x": -12, "z": -32, "width": 10.0, "depth": 10.0, "height": 62, "mat": "glass_teal", "accentMat": "glow_cool"},
        ]
        fwy = [{"points": [[-175, 5.2, 12], [-50, 5.8, 10], [50, 5.8, 14], [175, 5.2, 12]], "width": 8.4}]
        return _build_city(helpers, "chengdu", "成都", "金融城双塔 · 天府广场", 1010, "cyber_cq", avs, sts, zf, lms, fwy, [], -330, 32, [
            ("双塔穿心", "从天府大道直穿金融城光影双子塔"),
            ("锦城蛇形", "横跨天府与剑南大道的极限 S 弯"),
            ("春熙绕行", "经环球中心折入 IFS 天际线"),
            ("天府中轴", "笔直贯穿成都核心天际线"),
        ])

    def _hangzhou():
        avs = _std_avenues([("qingchun", -46), ("fuchun", -22), ("axis", 0), ("zhijiang", 22), ("aoti", 46)])
        sts = _std_streets([("s9", 98), ("s8", 68), ("s7", 38), ("s6", 10), ("s5", -18), ("s4", -48), ("s3", -82), ("s2", -122), ("s1", -166), ("far1", -212)])
        def zf(x, z):
            if 16 <= z <= 56:
                return None  # Qiantang River
            if -60 <= z <= 14 and -48 <= x <= 48:
                return "cbd"
            return "midtown" if -120 <= z <= 90 else "residential"
        lms = [
            {"id": "hz_globe", "name": "杭州洲际酒店 (大金球)", "kind": "golden_globe", "x": 0, "z": -6, "width": 13.5, "depth": 13.5, "height": 58, "mat": "glass_silver", "accentMat": "glow_gold"},
            {"id": "hz_lotus", "name": "奥体中心大莲花", "kind": "lotus_stadium", "x": 0, "z": 78, "width": 18.0, "depth": 18.0, "height": 34, "mat": "glass_silver", "accentMat": "glow_cyan"},
            {"id": "hz_gate", "name": "杭州之门", "kind": "gate_east", "x": 28, "z": 76, "width": 15.0, "depth": 10.6, "height": 74, "mat": "glass_cyan", "accentMat": "glow_cool"},
            {"id": "hz_raffles", "name": "杭州来福士双塔", "kind": "twin_towers", "x": -24, "z": -22, "width": 14.0, "depth": 9.8, "height": 68, "mat": "glass_blue", "accentMat": "glow_cyan"},
        ]
        fwy = [{"points": [[-175, 6.2, 36], [-30, 7.6, 36], [40, 7.6, 36], [175, 6.0, 36]], "width": 8.6}]
        water = [[[-220, 56], [220, 56], [220, 16], [-220, 16]]]
        return _build_city(helpers, "hangzhou", "杭州", "钱江新城 · 大莲花", 1111, "cyber_east", avs, sts, zf, lms, fwy, water, -330, 30, [
            ("日月同辉", "从大莲花跨钱塘江直穿大金球与双塔"),
            ("钱塘蛇形", "沿钱江新城与奥体两岸满幅折返"),
            ("之门冲刺", "贴近杭州之门与来福士双塔"),
            ("新城中轴", "直线爆冲飞越钱塘江"),
        ])

    def _wuhan():
        avs = _std_avenues([("hankou", -48), ("wuchang_w", -24), ("bridge", 0), ("wuchang_e", 24), ("donghu", 48)])
        sts = _std_streets([("s9", 98), ("s8", 68), ("s7", 38), ("s6", 10), ("s5", -18), ("s4", -48), ("s3", -82), ("s2", -122), ("s1", -166), ("far1", -212)])
        def zf(x, z):
            if -20 <= z <= 22:
                return None  # Yangtze River
            if -72 <= z <= -24 and -50 <= x <= 50:
                return "cbd"
            return "midtown" if -120 <= z <= 90 else "residential"
        lms = [
            {"id": "yellow_crane", "name": "黄鹤楼", "kind": "pagoda", "x": 16, "z": 52, "width": 12.6, "depth": 12.6, "height": 54, "mat": "concrete_warm", "accentMat": "glow_gold"},
            {"id": "wh_center", "name": "武汉中心", "kind": "wilshire_grand", "x": -18, "z": -56, "width": 11.4, "depth": 10.6, "height": 84, "mat": "glass_cyan", "accentMat": "glow_cyan"},
            {"id": "wh_greenland", "name": "武汉绿地中心", "kind": "ping_an", "x": 22, "z": -56, "width": 12.2, "depth": 12.2, "height": 90, "mat": "glass_silver", "accentMat": "glow_cool"},
            {"id": "wh_tv", "name": "龟山电视塔", "kind": "canton_tower", "x": -34, "z": 48, "width": 9.0, "depth": 9.0, "height": 74, "mat": "concrete_light", "accentMat": "glow_magenta"},
        ]
        fwy = [{"points": [[-175, 7.0, 2], [-30, 8.6, 2], [40, 8.6, 2], [175, 6.8, 2]], "width": 8.8}]
        water = [[[-220, 22], [220, 22], [220, -20], [-220, -20]]]
        return _build_city(helpers, "wuhan", "武汉", "长江大桥 · 黄鹤楼", 1212, "beijing", avs, sts, zf, lms, fwy, water, -330, 24, [
            ("两江跨桥", "掠过黄鹤楼飞越长江大桥直冲绿地中心"),
            ("江城蛇形", "横跨武昌汉口两岸的极速 S 弯"),
            ("龟山绕行", "经电视塔切入汉口天际线"),
            ("大桥中轴", "笔直爆冲贯穿长江两岸"),
        ])

    def _nanjing():
        avs = _std_avenues([("hanzhong", -46), ("zhongshan_w", -22), ("zhongshan", 0), ("taiping", 22), ("longpan", 46)])
        sts = _std_streets([("s9", 98), ("s8", 70), ("s7", 40), ("s6", 12), ("s5", -16), ("s4", -44), ("s3", -74), ("s2", -114), ("s1", -158), ("far1", -208)])
        def zf(x, z):
            if z < -90 and x > 22:
                return None  # Xuanwu Lake corner
            if -64 <= z <= 48 and -48 <= x <= 48:
                return "cbd"
            return "midtown" if -120 <= z <= 90 else "residential"
        lms = [
            {"id": "zifeng", "name": "紫峰大厦", "kind": "zifeng", "x": -10, "z": -28, "width": 12.2, "depth": 11.4, "height": 90, "mat": "glass_blue", "accentMat": "glow_cyan"},
            {"id": "nj_deji", "name": "德基广场", "kind": "setback_tower", "x": 12, "z": 18, "width": 11.0, "depth": 10.4, "height": 68, "mat": "glass_silver", "accentMat": "glow_gold"},
            {"id": "nj_ifc", "name": "南京新街口中心", "kind": "aon_center", "x": -12, "z": 18, "width": 10.6, "depth": 10.2, "height": 60, "mat": "glass_cyan", "accentMat": "glow_cool"},
            {"id": "nj_golden", "name": "金陵饭店", "kind": "us_bank", "x": 14, "z": -2, "width": 10.2, "depth": 10.2, "height": 56, "mat": "concrete_warm", "accentMat": "glow_gold"},
        ]
        fwy = [{"points": [[-175, 5.0, 12], [-50, 5.5, 12], [50, 5.5, 12], [175, 5.0, 12]], "width": 8.6}]
        water = [[[22, -90], [220, -90], [220, -260], [22, -260]]]
        return _build_city(helpers, "nanjing", "南京", "新街口 · 紫峰大厦", 1313, "beijing", avs, sts, zf, lms, fwy, water, -320, 32, [
            ("紫峰穿心", "直冲紫峰大厦并俯瞰玄武湖"),
            ("金陵蛇形", "横穿新街口十字街区的极速折返"),
            ("玄武绕行", "经德基广场斜切湖畔高楼"),
            ("中山中轴", "笔直贯穿南京最繁华大道"),
        ])

    def _xian():
        avs = _std_avenues([("xidajie", -46), ("beiyuan", -22), ("axis", 0), ("dongdajie", 22), ("huancheng", 46)])
        sts = _std_streets([("s9", 98), ("s8", 70), ("s7", 40), ("s6", 12), ("s5", -16), ("s4", -44), ("s3", -74), ("s2", -114), ("s1", -158), ("far1", -208)])
        def zf(x, z):
            if -58 <= z <= 42 and -46 <= x <= 46:
                return "historic"
            return "midtown" if -120 <= z <= 90 else "residential"
        lms = [
            {"id": "bell_tower", "name": "西安钟楼", "kind": "bell_tower", "x": 0, "z": 12, "width": 14.0, "depth": 14.0, "height": 42, "mat": "concrete_warm", "accentMat": "glow_gold"},
            {"id": "wild_goose", "name": "大雁塔", "kind": "pagoda", "x": 0, "z": -56, "width": 12.6, "depth": 12.6, "height": 64, "mat": "concrete_warm", "accentMat": "glow_gold"},
            {"id": "xa_glory", "name": "国瑞西安金融中心", "kind": "ping_an", "x": -34, "z": -28, "width": 10.6, "depth": 10.6, "height": 70, "mat": "glass_blue", "accentMat": "glow_cyan"},
            {"id": "xa_maike", "name": "迈科商业中心", "kind": "setback_tower", "x": 34, "z": -26, "width": 10.4, "depth": 10.0, "height": 62, "mat": "glass_silver", "accentMat": "glow_cool"},
        ]
        fwy = [{"points": [[-175, 4.8, 40], [-60, 5.2, 40], [60, 5.2, 40], [175, 4.8, 40]], "width": 8.4}]
        return _build_city(helpers, "xian", "西安", "钟楼 · 大雁塔", 1414, "beijing", avs, sts, zf, lms, fwy, [], -340, 28, [
            ("古今穿越", "贴近钟楼飞驰直抵大雁塔"),
            ("长安蛇形", "在方正棋盘城格间极限 S 弯"),
            ("西市绕行", "掠过现代金融中心回切中轴"),
            ("中轴直冲", "笔直贯穿古城最壮观轴线"),
        ])

    def _tianjin():
        avs = _std_avenues([("heping", -46), ("haihe_w", -22), ("axis", 0), ("haihe_e", 22), ("hebei", 46)])
        sts = _std_streets([("s9", 98), ("s8", 68), ("s7", 38), ("s6", 10), ("s5", -18), ("s4", -48), ("s3", -82), ("s2", -122), ("s1", -166), ("far1", -212)])
        def zf(x, z):
            if -24 <= z <= 12:
                return None  # Haihe River
            if -64 <= z <= 48 and -48 <= x <= 48:
                return "cbd"
            return "midtown" if -120 <= z <= 90 else "residential"
        lms = [
            {"id": "tianjin_eye", "name": "天津之眼", "kind": "ferris_wheel", "x": 0, "z": -6, "width": 16.0, "depth": 8.0, "height": 58, "mat": "glass_silver", "accentMat": "glow_magenta"},
            {"id": "jin_tower", "name": "津塔", "kind": "wilshire_grand", "x": -28, "z": 36, "width": 10.8, "depth": 10.4, "height": 78, "mat": "glass_cyan", "accentMat": "glow_cyan"},
            {"id": "tj_ctf", "name": "天津周大福中心", "kind": "ping_an", "x": 28, "z": -56, "width": 12.2, "depth": 12.2, "height": 88, "mat": "glass_silver", "accentMat": "glow_cool"},
            {"id": "tj_world", "name": "天津环球金融中心", "kind": "setback_tower", "x": 22, "z": 36, "width": 10.6, "depth": 10.2, "height": 68, "mat": "glass_blue", "accentMat": "glow_gold"},
        ]
        fwy = [{"points": [[-175, 6.2, -6], [-40, 7.2, -6], [40, 7.2, -6], [175, 6.0, -6]], "width": 8.2}]
        water = [[[-220, 12], [220, 12], [220, -24], [-220, -24]]]
        return _build_city(helpers, "tianjin", "天津", "海河 · 天津之眼", 1515, "neon_hk", avs, sts, zf, lms, fwy, water, None, 0, [
            ("摩天轮飞跃", "直穿天津之眼摩天轮横跨海河"),
            ("海河蛇形", "在津塔与周大福中心间极限折返"),
            ("津门夜驰", "沿南岸绕行进入对岸高楼簇"),
            ("海河中轴", "直线穿透天津核心天际线"),
        ])

    def _suzhou():
        avs = _std_avenues([("xinggang", -46), ("hubin", -22), ("axis", 0), ("dongfang", 22), ("jinji_e", 46)])
        sts = _std_streets([("s9", 98), ("s8", 70), ("s7", 40), ("s6", 12), ("s5", -16), ("s4", -44), ("s3", -74), ("s2", -114), ("s1", -158), ("far1", -208)])
        def zf(x, z):
            if x > 20 and -86 <= z <= 38:
                return None  # Jinji Lake
            if -64 <= z <= 48 and -48 <= x <= 22:
                return "cbd"
            return "midtown" if -120 <= z <= 90 else "residential"
        lms = [
            {"id": "gate_east", "name": "东方之门", "kind": "gate_east", "x": 0, "z": -10, "width": 16.5, "depth": 11.4, "height": 84, "mat": "glass_silver", "accentMat": "glow_gold"},
            {"id": "sz_ifs", "name": "苏州国金中心", "kind": "ping_an", "x": -18, "z": -50, "width": 12.2, "depth": 12.2, "height": 90, "mat": "glass_cyan", "accentMat": "glow_cyan"},
            {"id": "sz_global", "name": "环球 188", "kind": "setback_tower", "x": -34, "z": 16, "width": 10.6, "depth": 10.4, "height": 68, "mat": "glass_blue", "accentMat": "glow_cool"},
            {"id": "sz_center", "name": "苏州中心", "kind": "twin_towers", "x": -22, "z": -16, "width": 12.6, "depth": 9.8, "height": 56, "mat": "glass_silver", "accentMat": "glow_cool"},
        ]
        fwy = [{"points": [[-175, 5.2, 42], [-50, 5.8, 40], [50, 5.8, 42], [175, 5.0, 42]], "width": 8.4}]
        water = [[[20, 38], [220, 38], [220, -86], [20, -86]]]
        return _build_city(helpers, "suzhou", "苏州", "金鸡湖 · 东方之门", 1616, "cyber_east", avs, sts, zf, lms, fwy, water, None, 0, [
            ("东方之门", "贴着金鸡湖直穿东方之门巨拱"),
            ("湖畔蛇形", "在苏州中心与国金中心间高速折返"),
            ("星港夜驰", "绕行湖西商业簇冲击天际线"),
            ("金鸡中轴", "直线穿透苏州最美湖景天际线"),
        ])

    def _changsha():
        avs = _std_avenues([("yuelu", -48), ("xiangjiang_w", -24), ("orange", 0), ("xiangjiang_e", 24), ("wuyi", 48)])
        sts = _std_streets([("s9", 98), ("s8", 68), ("s7", 38), ("s6", 10), ("s5", -18), ("s4", -48), ("s3", -82), ("s2", -122), ("s1", -166), ("far1", -212)])
        def zf(x, z):
            # Xiangjiang River split around slender green Orange Isle at x in [-6, 6]
            if -20 <= x <= -7 or 7 <= x <= 20:
                return None
            if -6 <= x <= 6 and -110 <= z <= 70:
                return "park"
            if x >= 22 and -60 <= z <= 48:
                return "cbd"
            return "midtown" if -120 <= z <= 90 else "residential"
        lms = [
            {"id": "cs_ifs", "name": "长沙国金中心 IFS", "kind": "twin_towers", "x": 36, "z": -6, "width": 16.0, "depth": 11.4, "height": 88, "mat": "glass_silver", "accentMat": "glow_cyan"},
            {"id": "cs_shimao", "name": "世茂环球金融中心", "kind": "ping_an", "x": 36, "z": -46, "width": 11.2, "depth": 11.2, "height": 74, "mat": "glass_blue", "accentMat": "glow_cool"},
            {"id": "cs_xiang", "name": "湘江财富金融中心", "kind": "setback_tower", "x": -36, "z": -16, "width": 11.2, "depth": 10.6, "height": 68, "mat": "glass_cyan", "accentMat": "glow_gold"},
        ]
        fwy = [{"points": [[-175, 6.2, 24], [-30, 7.6, 22], [30, 7.6, 24], [175, 6.0, 22]], "width": 8.4}]
        water = [[[-22, 160], [-6, 160], [-6, -260], [-22, -260]], [[6, 160], [22, 160], [22, -260], [6, -260]]]
        return _build_city(helpers, "changsha", "长沙", "湘江 · 橘子洲", 1717, "cyber_cq", avs, sts, zf, lms, fwy, water, -320, 28, [
            ("橘子洲头", "掠过橘子洲绿岛直冲长沙 IFS 双塔"),
            ("湘江蛇形", "横跨岳麓与五一商圈的高能 S 弯"),
            ("河西绕行", "经滨江金融中心切入东岸霓虹"),
            ("湘江中轴", "笔直爆冲贯穿橘子洲长岛"),
        ])

    def _london():
        avs = _std_avenues([("fleet", -46), ("cheap", -22), ("bishop", 0), ("fench", 22), ("tower_h", 46)])
        sts = _std_streets([("s9", 98), ("s8", 68), ("s7", 38), ("s6", 10), ("s5", -18), ("s4", -48), ("s3", -82), ("s2", -122), ("s1", -166), ("far1", -212)])
        def zf(x, z):
            if 18 <= z <= 50:
                return None  # River Thames
            if -60 <= z <= 14 and -46 <= x <= 46:
                return "cbd"
            return "historic" if -120 <= z <= 90 else "residential"
        lms = [
            {"id": "the_shard", "name": "碎片大厦 (The Shard)", "kind": "the_shard", "x": 0, "z": 66, "width": 12.6, "depth": 12.6, "height": 94, "mat": "glass_silver", "accentMat": "glow_cool"},
            {"id": "gherkin", "name": "小黄瓜 (The Gherkin)", "kind": "gherkin", "x": 22, "z": -16, "width": 10.6, "depth": 10.6, "height": 68, "mat": "glass_teal", "accentMat": "glow_cyan"},
            {"id": "ldn_cheese", "name": "奶酪刨大楼", "kind": "wilshire_grand", "x": 0, "z": -18, "width": 10.6, "depth": 10.2, "height": 74, "mat": "glass_silver", "accentMat": "glow_gold"},
            {"id": "ldn_22", "name": "22 Bishopsgate", "kind": "setback_tower", "x": -18, "z": -16, "width": 11.4, "depth": 10.6, "height": 78, "mat": "glass_blue", "accentMat": "glow_cool"},
            {"id": "ldn_walkie", "name": "对讲机大楼", "kind": "china_zun", "x": 16, "z": -4, "width": 9.8, "depth": 9.8, "height": 58, "mat": "glass_dark", "accentMat": "glow_gold"},
        ]
        fwy = [{"points": [[-175, 6.2, 34], [-30, 7.2, 34], [30, 7.2, 34], [175, 6.0, 34]], "width": 8.4}]
        water = [[[-220, 50], [220, 50], [220, 18], [-220, 18]]]
        return _build_city(helpers, "london", "伦敦", "金融城 · 泰晤士河", 1818, "manhattan", avs, sts, zf, lms, fwy, water, None, 0, [
            ("碎片跨河", "越过碎片大厦飞渡泰晤士河直冲金融城"),
            ("金融城蛇形", "在小黄瓜与奶酪刨间极限 S 弯"),
            ("伦敦塔绕行", "沿泰晤士北岸切入玻璃塔簇"),
            ("泰晤士中轴", "笔直爆冲贯穿新旧伦敦"),
        ])

    return {
        "guangzhou": _guangzhou,
        "shenzhen": _shenzhen,
        "chengdu": _chengdu,
        "hangzhou": _hangzhou,
        "wuhan": _wuhan,
        "nanjing": _nanjing,
        "xian": _xian,
        "tianjin": _tianjin,
        "suzhou": _suzhou,
        "changsha": _changsha,
        "london": _london,
    }
