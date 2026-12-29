// Auto-generated from cs_assault_with_real_light.glb by scripts/build-royal-assault-assets.py
import type { SpawnDef } from './mapData';
import type { LadderDef } from './triMeshCollider';

export const ROYAL_ASSAULT_HALF_X = 35.41;
export const ROYAL_ASSAULT_HALF_Z = 38.32;

export const ROYAL_ASSAULT_NAV_CELL = 0.8;
export const ROYAL_ASSAULT_NAV_MIN_X = -35.2;
export const ROYAL_ASSAULT_NAV_MIN_Z = -34.4;
export const ROYAL_ASSAULT_NAV_COLS = 83;
export const ROYAL_ASSAULT_NAV_ROWS = 87;

/** Solid blocker boxes sealing air ducts/vents and the upper Hostage Room. */
export const ROYAL_ASSAULT_SEAL_BOXES: ReadonlyArray<{
  minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number; label: string;
}> = [
  { minX: 0.2, maxX: 5.5, minY: 2.0, maxY: 7.6, minZ: -32.2, maxZ: -21.8, label: 'hostage-room' },
  { minX: 11.6, maxX: 14.6, minY: 6.4, maxY: 12.5, minZ: -24.0, maxZ: -21.0, label: 'vent-roof-entry' },
  { minX: 1.5, maxX: 14.6, minY: 6.4, maxY: 11.2, minZ: -32.5, maxZ: -25.2, label: 'vent-duct-core' },
  { minX: 11.6, maxX: 14.6, minY: 6.4, maxY: 11.2, minZ: -32.5, maxZ: -23.5, label: 'vent-duct-north' },
];

/** Climbable vertical ladders (street rooftop, warehouse roof, and interior catwalk). */
export const ROYAL_ASSAULT_LADDERS: readonly LadderDef[] = [
  { x: 25.4, z: 11.0, radius: 1.1, minY: 0.0, maxY: 9.8, exitX: 26.8, exitZ: 11.0 },
  { x: 26.5, z: -13.35, radius: 1.05, minY: 0.0, maxY: 7.2, exitX: 24.8, exitZ: -13.35 },
  { x: 0.2, z: -9.3, radius: 1.05, minY: 0.0, maxY: 6.9, exitX: 1.6, exitZ: -9.3 },
  { x: 21.1, z: -11.4, radius: 1.05, minY: 0.0, maxY: 5.7, exitX: 21.1, exitZ: -12.6 },
  { x: 7.3, z: -12.4, radius: 1.05, minY: 0.0, maxY: 5.9, exitX: 7.3, exitZ: -13.5 },
  { x: 1.2, z: -22.0, radius: 1.05, minY: 0.0, maxY: 7.0, exitX: 2.4, exitZ: -21.2 },
];

export const ROYAL_ASSAULT_BLUE_SPAWNS: SpawnDef[] = [
  { x: -16.0, z: 25.6 },
  { x: -16.0, z: 21.6 },
  { x: -16.0, z: 17.6 },
  { x: -12.0, z: 16.0 },
  { x: -8.0, z: 16.0 },
  { x: -3.2, z: 16.0 },
  { x: 1.6, z: 16.0 },
  { x: -14.4, z: 11.2 },
  { x: -20.0, z: 11.2 },
  { x: -20.8, z: 13.6 },
];

export const ROYAL_ASSAULT_RED_SPAWNS: SpawnDef[] = [
  { x: 4.0, z: -16.8 },
  { x: 7.2, z: -16.8 },
  { x: 10.4, z: -16.8 },
  { x: 14.4, z: -16.8 },
  { x: 18.4, z: -16.8 },
  { x: 21.6, z: -16.8 },
  { x: 5.6, z: -19.2 },
  { x: 10.4, z: -19.2 },
  { x: 16.0, z: -19.2 },
  { x: 20.8, z: -19.2 },
];

export const ROYAL_ASSAULT_NAV_RLE_B64 = 'AP8A/wD/AP8A/wBjAhoAAwIGAB0CBwABAiUAAwIBAAICAwAdAgcAAgIkAAMCAQACAgMAHQIIAAECJAADAgEAAgIDAB0CBgABAiYAAwIBAAICAwAdAgYAAQImAAMCAQACAgMAHQIGAAECKgACAgMAHwIEAAECKgACAgMAJAILACECAwAkAgsAIQIDACQCCwAhAgMAJAILACECAwAkAgsAIQIDACQCCwAhAgMAJAIFACcCAwAkAgUABwIjACQCBQAHAiMAJAIFAAcCIwAkAi8AJAIvACQCKwAoAgEABgIkACgCAQAGAiQAKAIBAAYCJAAoAgEABgIkACgCKwAoAisAKAIrACgCBQASAhQAHIcGAAYCBQASAhQAHHsGAAYCBQASAhQAHG8GAAYCBQASAgsAJWMGAAYCBQASAgsAJVcGAAYCBQASAgsAJUsGAAYCCAAPAgoAJj8GAAYCCAAPAgkAAQIBACUzBgAGAgUAEgIKACYnBgAGAgUAEgILACUbBgAGAgUAEgILACELAQADDwYABgIFABICCwAhCwIAAgMGAAYCBQASAgsAIQsDAi0ABwIEABgLAwItAAcCBAAYCwMCLQAHAgcADQsLAi0ABwIHAA0LCwIyAAECCAAVCwMCOwAVCwMCOwAVCwMCOwAVCwMCCAsfAgYLCwAYCwMCCAsfAgYLCwAYCwMCCAsHEwEcBRMBCxECBgsLABgLAwIIAAgcBQASAgUAJAsDAggACBwFABICBQAkCwMCCAAIHAUAEgIFACQLAwIIAEgLAwIIAEgLAwIIAEgLAwIIAEgLAwIIAEgLAwIIAEgLAwIIAEgLAwIIAEgLAwIIAEgLAwIIAEgLAwIIAEgLAwIIAEgLAwIIAEgLAwIIAEgLAwIIAEgLAwIIADY=';

export const ROYAL_ASSAULT_MINIMAP_RECTS: ReadonlyArray<readonly [number, number, number, number]> = [
  [1.6, -21.6, 20.8, 1.6],
  [24.0, -21.6, 6.4, 1.6],
  [-14.4, -20.0, 6.4, 1.6],
  [-6.4, -20.0, 28.8, 1.6],
  [24.0, -20.0, 1.6, 1.6],
  [27.2, -20.0, 3.2, 1.6],
  [-14.4, -18.4, 36.8, 1.6],
  [24.0, -18.4, 1.6, 1.6],
  [27.2, -18.4, 3.2, 1.6],
  [-14.4, -16.8, 40.0, 1.6],
  [27.2, -16.8, 3.2, 1.6],
  [-8.0, -15.2, 9.6, 1.6],
  [27.2, -15.2, 3.2, 1.6],
  [-8.0, -13.6, 9.6, 1.6],
  [27.2, -13.6, 3.2, 1.6],
  [-8.0, -12.0, 9.6, 1.6],
  [27.2, -12.0, 3.2, 1.6],
  [-8.0, -10.4, 4.8, 1.6],
  [27.2, -10.4, 3.2, 1.6],
  [-8.0, -8.8, 4.8, 1.6],
  [1.6, -8.8, 28.8, 1.6],
  [-8.0, -7.2, 38.4, 1.6],
  [-8.0, -5.6, 35.2, 1.6],
  [-8.0, -4.0, 1.6, 1.6],
  [-3.2, -4.0, 30.4, 1.6],
  [-8.0, -2.4, 1.6, 1.6],
  [-3.2, -2.4, 30.4, 1.6],
  [-8.0, -0.8, 35.2, 1.6],
  [-8.0, 0.8, 4.8, 1.6],
  [9.6, 0.8, 17.6, 1.6],
  [-17.6, 2.4, 4.8, 1.6],
  [-8.0, 2.4, 4.8, 1.6],
  [9.6, 2.4, 17.6, 1.6],
  [-17.6, 4.0, 4.8, 1.6],
  [-8.0, 4.0, 4.8, 1.6],
  [9.6, 4.0, 9.6, 1.6],
  [-17.6, 5.6, 4.8, 1.6],
  [-8.0, 5.6, 6.4, 1.6],
  [9.6, 5.6, 9.6, 1.6],
  [-17.6, 7.2, 4.8, 1.6],
  [-8.0, 7.2, 4.8, 1.6],
  [9.6, 7.2, 9.6, 1.6],
  [-17.6, 8.8, 4.8, 1.6],
  [-8.0, 8.8, 4.8, 1.6],
  [9.6, 8.8, 9.6, 1.6],
  [-20.8, 10.4, 1.6, 1.6],
  [-17.6, 10.4, 4.8, 1.6],
  [-8.0, 10.4, 4.8, 1.6],
  [9.6, 10.4, 9.6, 1.6],
  [-20.8, 12.0, 38.4, 1.6],
  [22.4, 12.0, 4.8, 1.6],
  [-27.2, 13.6, 44.8, 1.6],
  [22.4, 13.6, 6.4, 1.6],
  [-20.8, 15.2, 49.6, 1.6],
  [-20.8, 16.8, 49.6, 1.6],
  [-20.8, 18.4, 48.0, 1.6],
  [-20.8, 20.0, 9.6, 1.6],
  [-6.4, 20.0, 4.8, 1.6],
  [12.8, 20.0, 4.8, 1.6],
  [-20.8, 21.6, 9.6, 1.6],
  [-6.4, 21.6, 4.8, 1.6],
  [12.8, 21.6, 4.8, 1.6],
  [-20.8, 23.2, 9.6, 1.6],
  [-20.8, 24.8, 9.6, 1.6],
  [-20.8, 26.4, 9.6, 1.6],
  [-20.8, 28.0, 9.6, 1.6],
  [-20.8, 29.6, 9.6, 1.6],
  [-20.8, 31.2, 9.6, 1.6],
  [-20.8, 32.8, 9.6, 1.6],
];
