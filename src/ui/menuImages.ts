import mainMenuBg from '../assets/main_menu_bg.webp?url';
import { MODEL_WEAPON_ORDER } from '../game/config';
import { LOGO_MARK_URL } from './brand';
import { CLASS_BACKGROUNDS } from './classBackgrounds';

export const MENU_IMAGE_CACHE_NAME = 'royal-crossfire-menu-images-v1';

const ARENA_THUMB_IDS = [
  'de-castle',
  'de-dust2',
  'italian-town',
  'royal-arena',
  'royal-assault',
  'shipment',
  'spooky-house',
] as const;

export function getAllMenuImageUrls(baseUrl: string = import.meta.env.BASE_URL): string[] {
  const urls: string[] = [
    mainMenuBg,
    LOGO_MARK_URL,
    ...Object.values(CLASS_BACKGROUNDS),
    ...ARENA_THUMB_IDS.map((id) => `${baseUrl}arenas/${id}.webp`),
  ];
  for (const weapon of MODEL_WEAPON_ORDER) {
    urls.push(
      `${baseUrl}guns/${weapon}.png`,
      `${baseUrl}guns/small/${weapon}.png`,
      `${baseUrl}guns/${weapon}.svg`,
      `${baseUrl}guns/small/${weapon}.svg`,
    );
  }
  return Array.from(new Set(urls));
}

const decodedImages = new Map<string, HTMLImageElement>();
const preloadPromises = new Map<string, Promise<void>>();
let started = false;

async function warmCacheStorage(url: string): Promise<void> {
  if (typeof caches === 'undefined' || typeof fetch !== 'function') return;
  try {
    const cache = await caches.open(MENU_IMAGE_CACHE_NAME);
    const existing = await cache.match(url);
    if (existing) return;
    const response = await fetch(url, { cache: 'default' });
    if (response.ok) {
      await cache.put(url, response.clone());
    }
  } catch {
    // Cache Storage is best-effort (unavailable in some private contexts).
  }
}

function preloadAndDecodeOne(url: string): Promise<void> {
  const existing = preloadPromises.get(url);
  if (existing) return existing;

  const promise = new Promise<void>((resolve) => {
    const img = new Image();
    img.decoding = 'async';
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      resolve();
    };
    img.onload = () => {
      decodedImages.set(url, img);
      if (typeof img.decode === 'function') {
        img.decode().then(done).catch(done);
      } else {
        done();
      }
    };
    img.onerror = done;
    img.src = url;
    if (img.complete && img.naturalWidth > 0) {
      decodedImages.set(url, img);
      if (typeof img.decode === 'function') {
        img.decode().then(done).catch(done);
      } else {
        done();
      }
    }
  }).then(() => warmCacheStorage(url));

  preloadPromises.set(url, promise);
  return promise;
}

/**
 * Fetch, decode, and retain every menu image asset (title backdrop, crest,
 * class portraits, arena previews, and weapon artwork/silhouettes) at boot so
 * switching menus incurs zero image-loading or decode delay.
 */
export function preloadAllMenuImages(): Promise<void> {
  if (!started) {
    started = true;
    const urls = getAllMenuImageUrls();
    return Promise.all(urls.map(preloadAndDecodeOne)).then(() => undefined);
  }
  return Promise.all([...preloadPromises.values()]).then(() => undefined);
}

/** Drop retained decoded menu images (Cache Storage is cleared by hardRefresh). */
export function clearMenuImageCache(): void {
  decodedImages.clear();
  preloadPromises.clear();
  started = false;
}
