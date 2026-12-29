import { readFileSync } from 'node:fs';
import { expect, it, vi } from 'vitest';
import { DoubleSide, Mesh, Raycaster, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as castle from '../world/buildDeCastle';
import { World } from '../world/World';

// Read the shipped geometry without decoding textures in Node.
async function readCastle(name: string) {
  const data = readFileSync('public/maps/' + name + '.glb');
  const length = data.readUInt32LE(12);
  const doc = JSON.parse(data.toString('utf8',20,20+length));
  delete doc.images;
  delete doc.textures;
  delete doc.extensionsRequired;
  doc.materials = doc.materials.map(() => ({doubleSided: true}));
  data.write(JSON.stringify(doc).padEnd(length),20,length);
  return new GLTFLoader().parseAsync(Uint8Array.from(data).buffer, '');
}

it.each(['de_castle','de_castle_mobile'])('%s shots match the visible statue from all sides', async name => {
  const model = await readCastle(name);
  const spy = vi.spyOn(castle,'getLoadedCastleGltf').mockReturnValue(model);
  const world = new World('de-castle');
  try {
    const surfaces: Mesh[] = [];
    model.scene.traverse(m => {
      if (m instanceof Mesh && !/cascade|water_dark/.test(m.name)) {
        m.material.side = DoubleSide;
        surfaces.push(m);
      }
    });
    const ref = new Raycaster();
    ref.far = 7;
    let through = 0, blocked = 0;
    for (let i=0; i<16; i++) {
      const a = i*Math.PI/8;
      const dir = new Vector3(Math.cos(a),0,Math.sin(a));
      const side = new Vector3(-dir.z,0,dir.x);
      for (const h of [.48,.88,1.32,1.56,1.76,1.96,2.4,3.55]) {
        for (const offset of [-.91,-.49,-.14,.17,.42,.86]) {
          const origin = new Vector3(.65,h,-.325).addScaledVector(dir,-3.5).addScaledVector(side,offset);
          ref.set(origin,dir);
          const expected = ref.intersectObjects(surfaces,false)[0];
          const hit = world.raycast(origin,dir,7);
          if (expected) expect(hit?.distance).toBeCloseTo(expected.distance,4);
          else expect(hit).toBeNull();
          if (h>1.21 && h<2) {
            if (hit) blocked++; else through++;
          }
        }
      }
    }
    expect(through).toBeGreaterThan(100);
    expect(blocked).toBeGreaterThan(30);
  } finally {
    spy.mockRestore();
    world.dispose();
  }
});
