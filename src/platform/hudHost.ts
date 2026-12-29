import type { HudHostProfile } from '../config/types';

/**
 * 对齐 parcel-home D14 跨平台 HUD 锚点体系：
 * - douyin_feed：抖音小站推荐流，右侧辅助按钮栈锚定在右上安全区（top: 14%），
 *   子菜单向左弹出，避开右下原生互动栏和底部文案区。
 * - standalone：独立 H5 全屏态，右侧按钮栈下移至右下角拇指热区。
 */
export const HUD_HOST_STORAGE_KEY = 'city_flash_hud_profile_v1';

function isValidProfile(value: string | null | undefined): value is HudHostProfile {
  return value === 'douyin_feed' || value === 'standalone';
}

export function resolveHudHostProfile(
  search = window.location.search,
  stored?: string | null,
  userAgent = navigator.userAgent,
): HudHostProfile {
  try {
    const params = new URLSearchParams(search);
    const param = params.get('hud');
    if (isValidProfile(param)) return param;
  } catch {
    // 忽略非法查询串
  }
  if (isValidProfile(stored)) return stored;
  if (/BytedanceWebview|aweme|douyin/i.test(userAgent)) return 'douyin_feed';
  // 默认先以抖音小站态展示，便于验收位置与避让效果
  return 'douyin_feed';
}
