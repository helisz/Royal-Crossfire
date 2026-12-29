/**
 * Responsive UI scale factor so menus, HUD, typography, weapon artwork, and vector
 * silhouettes scale synchronously across display resolutions and browser zoom levels.
 *
 * - Desktop baseline: 1280×720 (scale = 1.0), scaling proportionally up to 2.2× on 4K
 *   and down to 0.72× on compact windows.
 * - Touch landscape baseline: 844×390 (scale = 1.0), floored at 0.96× so compact
 *   phones (667×375) retain ergonomic touch target sizes while tablets scale up.
 */
export const DESKTOP_UI_BASE_W = 1280;
export const DESKTOP_UI_BASE_H = 720;
export const TOUCH_UI_BASE_W = 844;
export const TOUCH_UI_BASE_H = 390;

export function computeResponsiveUiScale(
  viewportWidth: number,
  viewportHeight: number,
  isTouchUi: boolean,
): number {
  if (!Number.isFinite(viewportWidth) || !Number.isFinite(viewportHeight) || viewportWidth <= 0 || viewportHeight <= 0) {
    return 1;
  }
  if (isTouchUi) {
    const raw = Math.min(viewportWidth / TOUCH_UI_BASE_W, viewportHeight / TOUCH_UI_BASE_H);
    return Math.round(Math.min(1.4, Math.max(0.96, raw)) * 1000) / 1000;
  }
  const raw = Math.min(viewportWidth / DESKTOP_UI_BASE_W, viewportHeight / DESKTOP_UI_BASE_H);
  return Math.round(Math.min(2.2, Math.max(0.72, raw)) * 1000) / 1000;
}
