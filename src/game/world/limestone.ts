import * as THREE from 'three';

// Authored in map metres via the GLB UVs. The pen work lives in mipmaps, so it
// recedes with distance and doesn't swim across the screen as the camera turns.
const sheets = new Map<string, THREE.CanvasTexture>();
export function limestone(paving: boolean, mobile: boolean) {
  const key = [paving, mobile].join('/');
  const cached = sheets.get(key);
  if (cached) return cached;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = mobile ? 512 : 1024;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(canvas.width / 1024, canvas.height / 1024);
  let seed = paving ? 37 : 125;
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  ctx.fillStyle = paving ? '#958269' : '#917f6c';
  ctx.fillRect(0, 0, 1024, 1024);
  ctx.lineJoin = ctx.lineCap = 'round';
  const rows = paving ? 6 : 12;
  const h = 1024 / rows;
  for (let j = 0; j < rows; j++) {
    const cols = (paving ? 5 : 7) + Math.floor(rand() * 3);
    const w = 1024 / cols;
    const offset = rand() * w * 0.86;
    const cuts = Array.from({ length: cols }, (_, i) => offset + w * i + (rand() - 0.5) * w * 0.22);
    cuts.push(cuts[0] + 1024);
    for (let i = 0; i < cols; i++) {
      // Record one tile and replay the same strokes on the other edge.
      const tileSeed = seed;
      for (const shift of cuts[i + 1] >= 1024 ? [0, -1024] : [0]) {
        seed = tileSeed;
        const x = cuts[i] + shift + 1.15,
          y = j * h + 1.2;
        const width = cuts[i + 1] - cuts[i] - 2.3,
          height = h - 2.4;
        const chip = () => 1 + rand() ** 3 * 10;
        const c = chip(),
          d = chip(),
          e = chip(),
          f = chip();
        ctx.save();
        ctx.translate(x, y);
        const shape = new Path2D();
        shape.moveTo(c, 0);
        shape.lineTo(width * 0.63, rand() * 1.8);
        shape.lineTo(width - d, 0);
        shape.lineTo(width, d * 0.7);
        shape.lineTo(width - 1, height - e);
        shape.lineTo(width - e, height);
        shape.lineTo(width * 0.37, height - rand() * 1.8);
        shape.lineTo(f, height);
        shape.lineTo(0, height - f);
        shape.lineTo(0, c);
        shape.closePath();
        const v = rand() * 26 + (paving ? 2 : 0);
        const wash = ctx.createLinearGradient(0, 0, 0, height);
        wash.addColorStop(0, `rgb(${205 + v},${191 + v},${167 + v})`);
        wash.addColorStop(0.72, `rgb(${194 + v},${178 + v},${154 + v})`);
        wash.addColorStop(1, `rgb(${186 + v},${170 + v},${147 + v})`);
        ctx.fillStyle = wash;
        ctx.fill(shape);
        ctx.strokeStyle = 'rgba(64,44,32,.55)';
        ctx.lineWidth = 1.4;
        ctx.stroke(shape);
        ctx.clip(shape);
        ctx.strokeStyle = 'rgba(255,246,212,.68)';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(1, height * 0.74);
        ctx.lineTo(2, c);
        ctx.lineTo(c, 2);
        ctx.lineTo(width * 0.88, 2);
        ctx.stroke();
        for (let l = 0; l < 26; l++) {
          const a = rand() * width,
            b = rand() * height;
          ctx.fillStyle = l % 2 ? 'rgba(255,244,211,.09)' : 'rgba(95,73,54,.046)';
          ctx.beginPath();
          ctx.moveTo(a, b);
          for (let k = 0; k < 6; k++) ctx.lineTo(a + (rand() - 0.5) * 55, b + (rand() - 0.5) * 28);
          ctx.fill();
        }
        // Broken lips along the joints. Bake the recessed face, sunlit edge and
        // tapered pen strokes together so they share the stone's mip chain.
        if (rand() < (paving ? 0.46 : 0.32)) {
          const start = width * (0.1 + rand() * 0.5);
          const span = 12 + rand() * 28;
          const depth = 3 + rand() * 6;
          ctx.save();
          ctx.translate(start, height);
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(span * 0.24, -depth * 0.75);
          ctx.lineTo(span * 0.48, -depth);
          ctx.lineTo(span * 0.59, -depth * 0.55);
          ctx.lineTo(span, 0);
          ctx.fillStyle = 'rgba(94,65,44,.38)';
          ctx.fill();
          ctx.strokeStyle = 'rgba(255,239,197,.74)';
          ctx.lineWidth = 1.45;
          ctx.stroke();
          ctx.strokeStyle = 'rgba(58,40,32,.58)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          for (let t = 0.2; t < 0.62; t += 0.08) {
            ctx.moveTo(span * t, 0);
            ctx.lineTo(span * t + 2, -depth * (0.32 + rand() * 0.35));
          }
          ctx.stroke();
          ctx.restore();
        }
        if (rand() < 0.42) {
          const a = rand() * width;
          ctx.lineWidth = 0.95;
          ctx.strokeStyle = 'rgba(78,56,39,.62)';
          ctx.beginPath();
          ctx.moveTo(a, height);
          ctx.lineTo(a - 6, height - 6);
          ctx.lineTo(a - 4, height - 9);
          ctx.lineTo(a - 14, height - 16);
          ctx.stroke();
        }
        const a = rand() * width;
        for (let k = 0; k < 9; k++) {
          const b = a + k * 2.2;
          ctx.strokeStyle = 'rgba(62,49,39,.32)';
          ctx.lineWidth = 0.85;
          ctx.beginPath();
          ctx.moveTo(b, height);
          ctx.lineTo(b + 3, height - 2 - rand() * 6);
          ctx.stroke();
        }
        ctx.restore();
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(paving ? .48 : .56, .5);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = false;
  tex.anisotropy = mobile ? 2 : 4;
  sheets.set(key, tex);
  return tex;
}
