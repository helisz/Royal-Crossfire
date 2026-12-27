import assaultBg from '../assets/characters/class_assault.webp?url';
import supportBg from '../assets/characters/class_support.webp?url';
import reconBg from '../assets/characters/class_recon.webp?url';
import type { TdmClassId } from '../game/types';

/** Class-select full-bleed backgrounds (order: assault, support, recon). */
export const CLASS_BACKGROUNDS: Record<TdmClassId, string> = {
  assault: assaultBg,
  support: supportBg,
  recon: reconBg,
};

const preloadPromises = new Map<string, Promise<void>>();
let started = false;

function preloadOne(url: string): Promise<void> {
  const existing = preloadPromises.get(url);
  if (existing) return existing;
  const img = new Image();
  img.decoding = 'async';
  const promise = new Promise<void>((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      resolve();
    };
    img.onload = () => {
      if (typeof img.decode === 'function') {
        img.decode().then(done).catch(done);
      } else {
        done();
      }
    };
    img.onerror = done;
    img.src = url;
    // In case the image is already in the memory cache and load fires synchronously.
    if (img.complete && img.naturalWidth > 0) {
      if (typeof img.decode === 'function') img.decode().then(done).catch(done);
      else done();
    }
  });
  preloadPromises.set(url, promise);
  return promise;
}

/**
 * Fetch + decode all three class-select backgrounds ahead of time so opening the
 * class picker and switching tabs only toggles opacity (no network/decode hitch).
 */
export function preloadClassBackgrounds(): Promise<void> {
  if (!started) {
    started = true;
    return Promise.all(Object.values(CLASS_BACKGROUNDS).map(preloadOne)).then(() => undefined);
  }
  return Promise.all([...preloadPromises.values()]).then(() => undefined);
}

if (typeof window !== 'undefined') {
  void preloadClassBackgrounds();
}
