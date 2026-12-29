"""
Cinematic architectural PBR texture generator for City-Flash Blender 5.3 pipeline.
Generates refined, high-density curtain-wall facades with contiguous lit office bands,
subtle mullions, deep ground-contact AO, glowing streetlamp avenues, and urban ground fabric.
Uses only numpy + bpy.data.images (bundled with Blender) — zero external dependencies.
"""

import bpy
import numpy as np


def _make_blender_image(name: str, rgba: np.ndarray, colorspace: str = "sRGB") -> bpy.types.Image:
    if name in bpy.data.images:
        bpy.data.images.remove(bpy.data.images[name])
    h, w, _ = rgba.shape
    img = bpy.data.images.new(name=name, width=w, height=h, alpha=True, float_buffer=False)
    img.colorspace_settings.name = colorspace
    flat = np.clip(rgba[::-1, :, :], 0.0, 1.0).astype(np.float32).ravel()
    img.pixels.foreach_set(flat)
    img.pack()
    return img


def _hash_grid(rows: int, cols: int, seed: int) -> np.ndarray:
    rng = np.random.default_rng(seed)
    return rng.random((rows, cols), dtype=np.float32)


def generate_facade_textures(
    prefix: str,
    width: int = 384,
    height: int = 384,
    cols: int = 24,
    rows: int = 48,
    wall_rgb=(0.14, 0.17, 0.22),
    glass_rgb=(0.06, 0.10, 0.16),
    lit_warm_rgb=(1.0, 0.87, 0.66),
    lit_cool_rgb=(0.74, 0.87, 1.0),
    lit_ratio: float = 0.28,
    glass_rough: float = 0.12,
    wall_rough: float = 0.66,
    style: str = "curtain",
    seed: int = 42,
):
    """
    Generate realistic, non-blocky architectural facade textures:
      - High-density mullions with thin horizontal spandrel bands
      - Coherent office floor-band lighting (wide strips rather than noisy confetti)
      - Restrained filmic ivory/steel-blue window color palette
      - Smooth vertical AO gradient (deep shadow at street canyon base)
    """
    rng = np.random.default_rng(seed)
    y = np.linspace(0.0, 1.0, height, endpoint=False, dtype=np.float32)[:, None]
    x = np.linspace(0.0, 1.0, width, endpoint=False, dtype=np.float32)[None, :]

    # Denser realistic skyscraper grid regardless of caller defaults
    eff_cols = max(cols, 20 if style in ("historic", "residential") else 26)
    eff_rows = max(rows, 36 if style == "residential" else 52)

    cell_u = (x * eff_cols) % 1.0
    cell_v = (y * eff_rows) % 1.0
    ci = np.floor(x * eff_cols).astype(np.int32)
    ri = np.floor(y * eff_rows).astype(np.int32)

    if style == "curtain":
        pad_u, pad_v = 0.08, 0.22
    elif style == "neon":
        pad_u, pad_v = 0.08, 0.20
    elif style == "historic":
        pad_u, pad_v = 0.20, 0.28
    elif style == "residential":
        pad_u, pad_v = 0.18, 0.26
    else:
        pad_u, pad_v = 0.14, 0.24

    in_window = (
        (cell_u > pad_u)
        & (cell_u < 1.0 - pad_u)
        & (cell_v > pad_v)
        & (cell_v < 1.0 - pad_v)
    )

    # Smooth architectural variation across bays and mechanical floors
    floor_grad = 0.80 + 0.26 * (1.0 - y)
    col_var = _hash_grid(1, eff_cols, seed + 1)[0, ci]
    cell_var = _hash_grid(eff_rows, eff_cols, seed + 2)[ri, ci]
    row_var = _hash_grid(eff_rows, 1, seed + 3)[ri, 0]
    mech_floor = ((ri % 14) == 0).astype(np.float32)

    # Deep ground-contact AO + subtle sill shadow
    mullion_ao = np.where(in_window, 1.0, 0.72)
    sill_shadow = np.clip((cell_v - pad_v) / 0.22, 0.78, 1.0)
    ground_ao = 0.36 + 0.64 * np.clip((1.0 - y) / 0.28, 0.0, 1.0)
    micro = rng.normal(0.0, 0.010, (height, width)).astype(np.float32)

    base = np.zeros((height, width, 4), dtype=np.float32)
    wall_arr = np.array(wall_rgb, dtype=np.float32)
    glass_arr = np.array(glass_rgb, dtype=np.float32)

    for c in range(3):
        w_col = wall_arr[c] * (0.90 + 0.14 * row_var - 0.12 * mech_floor)
        g_col = glass_arr[c] * (0.85 + 0.28 * col_var + 0.14 * cell_var) * floor_grad
        px = np.where(in_window & (mech_floor < 0.5), g_col * sill_shadow, w_col)
        base[:, :, c] = np.clip((px + micro) * mullion_ao * ground_ao, 0.0, 1.0)
    base[:, :, 3] = 1.0

    # Coherent office-band emissive mask (groups of 3-5 adjacent bays lit together!)
    em = np.zeros((height, width, 4), dtype=np.float32)
    group_ci = np.floor((x * eff_cols) / 3.5).astype(np.int32)
    group_cols = max(1, int(np.ceil(eff_cols / 3.5)) + 1)
    band_prob = _hash_grid(eff_rows, group_cols, seed + 11)[ri, np.clip(group_ci, 0, group_cols - 1)]
    floor_on = (row_var > 0.30).astype(np.float32)
    # Dark mechanical floors break up monotony like real skyscrapers
    fine_drop = _hash_grid(eff_rows, eff_cols, seed + 17)[ri, ci]
    lit_mask = (
        in_window
        & (mech_floor < 0.5)
        & (floor_on > 0.5)
        & (band_prob < lit_ratio * 1.15)
        & (fine_drop > 0.16)
    )

    # Consistent color temperature per floor (no jarring alternating orange/blue confetti!)
    floor_temp = _hash_grid(eff_rows, 1, seed + 23)[ri, 0]
    cool_floor = (floor_temp > 0.58).astype(np.float32)
    warm_arr = np.array(lit_warm_rgb, dtype=np.float32)
    cool_arr = np.array(lit_cool_rgb, dtype=np.float32)

    # Gentle interior brightness variation + vertical blind gradient
    bay_lum = 0.42 + 0.46 * _hash_grid(eff_rows, group_cols, seed + 29)[ri, np.clip(group_ci, 0, group_cols - 1)]
    win_soft = 0.65 + 0.35 * np.sin(np.clip((cell_v - pad_v) / max(1e-4, 1.0 - 2 * pad_v), 0.0, 1.0) * np.pi)
    # Brighter upper-mid floors, dimmer street base
    height_fade = 0.62 + 0.38 * (1.0 - y)

    for c in range(3):
        lit_col = warm_arr[c] * (1.0 - cool_floor) + cool_arr[c] * cool_floor
        em[:, :, c] = np.where(lit_mask, lit_col * bay_lum * win_soft * height_fade * 0.85, 0.0)

    # Subtle architectural crown accent line near very top (thin, classy)
    if style == "neon":
        top_strip = (y > 0.014) & (y < 0.024)
        for c in range(3):
            em[:, :, c] = np.maximum(em[:, :, c], np.where(top_strip, cool_arr[c] * 0.62, 0.0))
    em[:, :, 3] = 1.0

    rough = np.zeros((height, width, 4), dtype=np.float32)
    r_val = np.where(in_window & (mech_floor < 0.5), glass_rough + 0.04 * cell_var, wall_rough + 0.06 * row_var)
    r_val = np.clip(r_val, 0.06, 0.96)
    rough[:, :, 0] = r_val
    rough[:, :, 1] = r_val
    rough[:, :, 2] = r_val
    rough[:, :, 3] = 1.0

    return (
        _make_blender_image(f"{prefix}_base", base, "sRGB"),
        _make_blender_image(f"{prefix}_em", em, "sRGB"),
        _make_blender_image(f"{prefix}_rough", rough, "Non-Color"),
    )


def generate_road_texture(prefix: str = "road_asphalt", width: int = 256, height: int = 256, lanes: int = 4):
    """Dark wet-ready asphalt with crisp lane markings and subtle warm streetlamp edge pools."""
    rng = np.random.default_rng(101)
    y = np.linspace(0.0, 1.0, height, endpoint=False, dtype=np.float32)[:, None]
    x = np.linspace(0.0, 1.0, width, endpoint=False, dtype=np.float32)[None, :]

    grain = rng.normal(0.0, 0.016, (height, width)).astype(np.float32)
    edge_ao = 0.72 + 0.28 * np.sin(np.clip(x, 0.0, 1.0) * np.pi)
    base_val = np.clip((0.12 + grain) * edge_ao, 0.04, 0.24)

    rgba = np.zeros((height, width, 4), dtype=np.float32)
    rgba[:, :, 0] = base_val
    rgba[:, :, 1] = base_val * 1.04
    rgba[:, :, 2] = base_val * 1.12

    # Warm streetlamp glow pools along both sidewalks (subtle night life!)
    lamp_v = np.sin(y * np.pi * 2.0) ** 2
    lamp_side = np.exp(-((x - 0.12) / 0.10) ** 2) + np.exp(-((x - 0.88) / 0.10) ** 2)
    pool = lamp_v * lamp_side * 0.11
    rgba[:, :, 0] = np.clip(rgba[:, :, 0] + pool * 1.0, 0.0, 1.0)
    rgba[:, :, 1] = np.clip(rgba[:, :, 1] + pool * 0.78, 0.0, 1.0)
    rgba[:, :, 2] = np.clip(rgba[:, :, 2] + pool * 0.42, 0.0, 1.0)

    # Crisp edge lines & subtle center divider
    edge_line = ((x > 0.045) & (x < 0.065)) | ((x > 0.935) & (x < 0.955))
    rgba[:, edge_line[0], :3] = (0.58, 0.60, 0.62)

    center_line = ((x > 0.486) & (x < 0.495)) | ((x > 0.505) & (x < 0.514))
    rgba[:, center_line[0], :3] = (0.76, 0.60, 0.24)

    dash_v = (y * 4.0) % 1.0
    if lanes >= 4:
        dash = (dash_v < 0.42) & (((x > 0.265) & (x < 0.278)) | ((x > 0.722) & (x < 0.735)))
        rgba[dash, :3] = (0.54, 0.56, 0.58)

    rgba[:, :, 3] = 1.0
    return _make_blender_image(f"{prefix}_base", rgba, "sRGB")


def generate_ground_city_texture(prefix: str = "urban_ground", width: int = 256, height: int = 256):
    """Tiled dark city-grid ground texture with faint street lighting so no blank flat gaps appear."""
    y = np.linspace(0.0, 1.0, height, endpoint=False, dtype=np.float32)[:, None]
    x = np.linspace(0.0, 1.0, width, endpoint=False, dtype=np.float32)[None, :]
    gu = (x * 8.0) % 1.0
    gv = (y * 8.0) % 1.0
    road_mask = (gu < 0.14) | (gv < 0.14)
    rgba = np.zeros((height, width, 4), dtype=np.float32)
    rgba[:, :, 0] = np.where(road_mask, 0.11, 0.065)
    rgba[:, :, 1] = np.where(road_mask, 0.12, 0.075)
    rgba[:, :, 2] = np.where(road_mask, 0.15, 0.105)
    # Soft warm street intersection glints
    inter = ((gu < 0.14) & (gv < 0.14)).astype(np.float32)
    rgba[:, :, 0] = np.clip(rgba[:, :, 0] + inter * 0.14, 0.0, 1.0)
    rgba[:, :, 1] = np.clip(rgba[:, :, 1] + inter * 0.10, 0.0, 1.0)
    rgba[:, :, 2] = np.clip(rgba[:, :, 2] + inter * 0.05, 0.0, 1.0)
    rgba[:, :, 3] = 1.0
    return _make_blender_image(f"{prefix}_base", rgba, "sRGB")


def generate_roof_texture(prefix: str = "roof_gravel", width: int = 256, height: int = 256):
    rng = np.random.default_rng(202)
    y = np.linspace(0.0, 1.0, height, endpoint=False, dtype=np.float32)[:, None]
    x = np.linspace(0.0, 1.0, width, endpoint=False, dtype=np.float32)[None, :]
    noise = rng.normal(0.0, 0.02, (height, width)).astype(np.float32)
    dist_edge = np.minimum(np.minimum(x, 1.0 - x), np.minimum(y, 1.0 - y))
    parapet_ao = 0.52 + 0.48 * np.clip(dist_edge / 0.16, 0.0, 1.0)
    val = np.clip((0.18 + noise) * parapet_ao, 0.07, 0.34)
    rgba = np.zeros((height, width, 4), dtype=np.float32)
    rgba[:, :, 0] = val * 1.00
    rgba[:, :, 1] = val * 1.02
    rgba[:, :, 2] = val * 1.08
    rgba[:, :, 3] = 1.0
    return _make_blender_image(f"{prefix}_base", rgba, "sRGB")


def generate_water_texture(prefix: str = "water_surface", width: int = 256, height: int = 256):
    y = np.linspace(0.0, 2.0 * np.pi, height, endpoint=False, dtype=np.float32)[:, None]
    x = np.linspace(0.0, 2.0 * np.pi, width, endpoint=False, dtype=np.float32)[None, :]
    wave = (
        0.5
        + 0.22 * np.sin(x * 3.0 + np.cos(y * 2.0))
        + 0.16 * np.sin(y * 5.0 - x * 1.0)
        + 0.12 * np.cos(x * 7.0 + y * 4.0)
    )
    rgba = np.zeros((height, width, 4), dtype=np.float32)
    rgba[:, :, 0] = np.clip(0.03 + 0.04 * wave, 0.0, 1.0)
    rgba[:, :, 1] = np.clip(0.08 + 0.07 * wave, 0.0, 1.0)
    rgba[:, :, 2] = np.clip(0.15 + 0.11 * wave, 0.0, 1.0)
    rgba[:, :, 3] = 1.0
    return _make_blender_image(f"{prefix}_base", rgba, "sRGB")
