import type * as THREE from 'three';

export type MuzzleFlashWeaponType = 'pistol' | 'smg' | 'shotgun' | 'hmg' | 'lmg' | 'sniper' | 'rifle';
export type MuzzleFlashVariant = 'base' | 'castle';

export interface MuzzleFlashConfig {
  color: string;
  coreColor: string;
  lightColor: string;
  duration: number;
  adsDuration: number;
  lightIntensity: number;
  lightDistance: number;
  scaleMin: number;
  scaleMax: number;
  baseScale: [number, number, number];
  adsScale: number;
  adsZPush: number;
  adsLightMult: number;
  outlineScale: number;
  glowColor?: string;
  sparkColor?: string;
  smokeColor?: string;
  sparkCount?: number;
  smokeCount?: number;
  glowScale?: number;
  starScale?: number;
}

export const FLASH_CONFIGS: Record<'pistol' | 'smg' | 'shotgun' | 'hmg' | 'sniper' | 'rifle', MuzzleFlashConfig>;

export interface MuzzleFlashOptions {
  gold?: boolean;
  withLight?: boolean;
  renderOrder?: number;
  variant?: MuzzleFlashVariant;
  onScopeFlash?: (info: { color: string; duration: number }) => void;
}

export interface MuzzleFlashTriggerOptions {
  scopeIn?: boolean;
}

export interface MuzzleFlashInstance {
  group: THREE.Group;
  light: THREE.PointLight | null;
  trigger(isADS?: boolean, triggerOpts?: MuzzleFlashTriggerOptions): void;
  update(dt: number): void;
  dispose(): void;
}

export function burstFrames(weapon: MuzzleFlashWeaponType): THREE.DataTexture[];
export function getComicFlashTexture(): THREE.DataTexture;

export function createMuzzleFlash(
  weaponType: MuzzleFlashWeaponType,
  options?: MuzzleFlashOptions,
): MuzzleFlashInstance;
