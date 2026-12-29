export type TouchControlId = 'fire' | 'aim' | 'reload' | 'jump' | 'swap' | 'throw' | 'skill' | 'killstreak';

export const TOUCH_CONTROL_IDS: readonly TouchControlId[] = [
  'fire',
  'aim',
  'reload',
  'jump',
  'swap',
  'throw',
  'skill',
  'killstreak',
];

export interface TouchControlPosition {
  /** Pixels from the viewport's right edge to the control's right edge. */
  right: number;
  /** Pixels from the viewport's bottom edge to the control's bottom edge. */
  bottom: number;
}

export interface TouchLayoutState {
  enabled: boolean;
  positions: Partial<Record<TouchControlId, TouchControlPosition>>;
}

export interface TouchSafeArea {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface TouchViewport {
  width: number;
  height: number;
  safe: TouchSafeArea;
}

export const TOUCH_LAYOUT_STORAGE_KEY = 'royal-crossfire:touchLayout:v1';

const ZERO_SAFE: TouchSafeArea = { top: 0, right: 0, bottom: 0, left: 0 };

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function defaultTouchLayout(): TouchLayoutState {
  return { enabled: false, positions: {} };
}

/** Reads CSS env(safe-area-inset-*) values through a hidden probe element. */
export function readSafeAreaInsets(): TouchSafeArea {
  if (typeof document === 'undefined' || !document.body) return { ...ZERO_SAFE };
  const probe = document.createElement('div');
  probe.style.cssText =
    'position:fixed;inset:0;visibility:hidden;pointer-events:none;' +
    'padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px);';
  document.body.appendChild(probe);
  const cs = getComputedStyle(probe);
  const safe: TouchSafeArea = {
    top: parseFloat(cs.paddingTop) || 0,
    right: parseFloat(cs.paddingRight) || 0,
    bottom: parseFloat(cs.paddingBottom) || 0,
    left: parseFloat(cs.paddingLeft) || 0,
  };
  probe.remove();
  return safe;
}

export function readTouchViewport(): TouchViewport {
  if (typeof window === 'undefined') {
    return { width: 1280, height: 720, safe: { ...ZERO_SAFE } };
  }
  const vv = window.visualViewport;
  const width = Math.max(1, (vv && vv.width > 0 ? vv.width : 0) || window.innerWidth || 1);
  const height = Math.max(1, (vv && vv.height > 0 ? vv.height : 0) || window.innerHeight || 1);
  return { width, height, safe: readSafeAreaInsets() };
}

/** Touch AIM diameter from CSS (`--fire-size: clamp(86.4px, 16.8vw, 115.2px)`, +20%). */
function touchAimSize(width: number): number {
  return clamp(width * 0.168, 86.4, 115.2);
}

/** FIRE / RELOAD / JUMP are 0.625 of AIM (0.5 × 1.5 = +50% vs old satellites; min 66px). */
function touchSatelliteSize(width: number): number {
  return Math.max(66, touchAimSize(width) * 0.625);
}

/** Matches the CSS clamp()/media sizes so editor defaults and clamping line up with live buttons. */
export function touchControlBoxSize(
  id: TouchControlId,
  viewport: Pick<TouchViewport, 'width' | 'height'>,
): { width: number; height: number } {
  const compact = viewport.height <= 360 || viewport.width <= 640;
  if (id === 'aim') {
    const fireSize = touchAimSize(viewport.width);
    return { width: fireSize, height: fireSize };
  }
  if (id === 'fire' || id === 'reload' || id === 'jump') {
    const satSize = touchSatelliteSize(viewport.width);
    return { width: satSize, height: satSize };
  }
  if (id === 'swap' || id === 'killstreak') {
    const size = compact ? 34 : 44;
    return { width: size, height: size };
  }
  return compact ? { width: 30, height: 34 } : { width: 44, height: 44 };
}

/**
 * Default layout matching the tactile reference image:
 * AIM is the big bottom-right button; JUMP sits above AIM (same centre x);
 * RELOAD sits upper-left of AIM and FIRE sits lower-left of AIM. Offsets are
 * proportional to AIM's diameter (reference ratios: JUMP 1.24 up, RELOAD 0.96
 * left / 0.87 up, FIRE 1.177 left / 0.184 down).
 */
export function defaultTouchControlPosition(
  id: TouchControlId,
  viewport: TouchViewport,
): TouchControlPosition {
  const compact = viewport.height <= 360 || viewport.width <= 640;
  const safe = viewport.safe;
  // Match clampTouchControlPosition's 4px edge padding so defaults are never shifted on load.
  const safeRight = Math.max(14, safe.right) + 4;
  const safeBottom = Math.max(12, safe.bottom) + 4;
  const aimSize = touchAimSize(viewport.width);
  const satSize = touchSatelliteSize(viewport.width);
  const halfSat = satSize / 2;
  if (id === 'aim') {
    // AIM is anchored to the bottom-right safe corner.
    return { right: Math.round(safeRight), bottom: Math.round(safeBottom) };
  }
  if (id === 'fire') {
    // Tightly hugging AIM's lower-left.
    return {
      right: Math.round(safeRight + aimSize * 1.33 - halfSat),
      bottom: Math.round(safeBottom + aimSize * 0.32 - halfSat),
    };
  }
  if (id === 'reload') {
    // Tightly hugging AIM's upper-left.
    return {
      right: Math.round(safeRight + aimSize * 1.20 - halfSat),
      bottom: Math.round(safeBottom + aimSize * 1.06 - halfSat),
    };
  }
  if (id === 'jump') {
    // Tightly above AIM, horizontally centred on AIM.
    return {
      right: Math.round(safeRight + (aimSize - satSize) / 2),
      bottom: Math.round(safeBottom + aimSize * 1.37 - halfSat),
    };
  }
  if (id === 'swap' || id === 'killstreak') {
    const size = compact ? 34 : 44;
    const gap = compact ? 4 : 6;
    const ksRight = Math.max(safeRight, viewport.width / 2 - 68 - size);
    return {
      right: id === 'killstreak' ? ksRight : Math.max(safeRight, ksRight - size - gap),
      bottom: (compact ? 10 : 12) + safe.bottom,
    };
  }
  const dockGap = compact ? 2 : 3;
  const skillBox = touchControlBoxSize('skill', viewport);
  const throwBox = touchControlBoxSize('throw', viewport);
  const dockRight = viewport.width / 2 + 67;
  if (id === 'skill') return { right: dockRight, bottom: (compact ? 10 : 12) + safe.bottom };
  return {
    right: dockRight + Math.max(skillBox.width, throwBox.width) + dockGap,
    bottom: (compact ? 10 : 12) + safe.bottom,
  };
}

export function clampTouchControlPosition(
  id: TouchControlId,
  position: TouchControlPosition,
  viewport: TouchViewport,
): TouchControlPosition {
  const box = touchControlBoxSize(id, viewport);
  const safe = viewport.safe;
  const minRight = safe.right + 4;
  const maxRight = Math.max(minRight, viewport.width - safe.left - box.width - 4);
  const minBottom = safe.bottom + 4;
  const maxBottom = Math.max(minBottom, viewport.height - safe.top - box.height - 4);
  return {
    right: Math.round(clamp(position.right, minRight, maxRight)),
    bottom: Math.round(clamp(position.bottom, minBottom, maxBottom)),
  };
}

export function resolveTouchControlPositions(
  layout: TouchLayoutState,
  viewport: TouchViewport,
): Record<TouchControlId, TouchControlPosition> {
  const out = {} as Record<TouchControlId, TouchControlPosition>;
  for (const id of TOUCH_CONTROL_IDS) {
    const saved = layout.positions[id];
    const base =
      saved && Number.isFinite(saved.right) && Number.isFinite(saved.bottom)
        ? saved
        : defaultTouchControlPosition(id, viewport);
    out[id] = clampTouchControlPosition(id, base, viewport);
  }
  return out;
}

export function sanitizeTouchLayout(input: unknown): TouchLayoutState {
  const raw = input && typeof input === 'object' ? (input as Record<string, unknown>) : {};
  const enabled = raw.enabled === true;
  const positions: Partial<Record<TouchControlId, TouchControlPosition>> = {};
  const rawPositions = raw.positions && typeof raw.positions === 'object'
    ? (raw.positions as Record<string, unknown>)
    : {};
  for (const id of TOUCH_CONTROL_IDS) {
    const entry = rawPositions[id] as { right?: unknown; bottom?: unknown } | null | undefined;
    if (!entry || typeof entry !== 'object') continue;
    const right = Number(entry.right);
    const bottom = Number(entry.bottom);
    if (!Number.isFinite(right) || !Number.isFinite(bottom)) continue;
    positions[id] = {
      right: Math.round(clamp(right, 0, 10000)),
      bottom: Math.round(clamp(bottom, 0, 10000)),
    };
  }
  return { enabled, positions };
}

export function parseTouchLayout(raw: string | null | undefined): TouchLayoutState {
  if (!raw) return defaultTouchLayout();
  try {
    return sanitizeTouchLayout(JSON.parse(raw));
  } catch {
    return defaultTouchLayout();
  }
}

type StorageLike = Pick<Storage, 'getItem' | 'setItem'> | null | undefined;

function browserStorage(): StorageLike {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function loadTouchLayout(storage: StorageLike = browserStorage()): TouchLayoutState {
  if (!storage) return defaultTouchLayout();
  try {
    return parseTouchLayout(storage.getItem(TOUCH_LAYOUT_STORAGE_KEY));
  } catch {
    return defaultTouchLayout();
  }
}

export function saveTouchLayout(state: TouchLayoutState, storage: StorageLike = browserStorage()): void {
  if (!storage) return;
  try {
    storage.setItem(TOUCH_LAYOUT_STORAGE_KEY, JSON.stringify(sanitizeTouchLayout(state)));
  } catch {
    // Private mode / quota failures are non-fatal; the in-memory layout still applies.
  }
}
