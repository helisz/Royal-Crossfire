import { Box3, Mesh, Object3D, Ray, Triangle, Vector3 } from 'three';
import { CASTLE_TOWER_CIRCLES } from './castleColliders';

// Keep the visible triangles of the active LOD, including the spaces between
// legs. The map batches meshes by material, so isolate the fountain by footprint.
type Node = { bounds: Box3 } & ({ faces: Triangle[] } | { left: Node; right: Node });
const cache = new WeakMap<Object3D, Node>();

function partition(faces: Triangle[]): Node {
  const bounds = new Box3();
  for (const t of faces) bounds.expandByPoint(t.a).expandByPoint(t.b).expandByPoint(t.c);
  if (faces.length <= 12) return { bounds, faces };
  const size = bounds.getSize(new Vector3());
  const axis = size.x > Math.max(size.y, size.z) ? 'x' : size.y > size.z ? 'y' : 'z';
  const center = (t: Triangle) => t.a[axis] + t.b[axis] + t.c[axis];
  faces.sort((a,b) => center(a) - center(b));
  const mid = faces.length >> 1;
  return { bounds, left: partition(faces.slice(0,mid)), right: partition(faces.slice(mid)) };
}

export function monumentIndex(scene: Object3D) {
  const cached = cache.get(scene);
  if (cached) return cached;
  const pool = CASTLE_TOWER_CIRCLES.find(c => c.name === 'pool')!;
  const faces: Triangle[] = [];
  const inside = (v: Vector3) => v.y >= 0 && (v.x-pool.x)**2 + (v.z-pool.z)**2 < (pool.r+.15)**2;
  scene.updateMatrixWorld(true);
  scene.traverse(m => {
    if (!(m instanceof Mesh) || !/^DE_(stone_|bronze|patina|gold|cloth_dark)/.test(m.name)) return;
    const g = m.geometry;
    const pos = g.getAttribute('position');
    const vertex = (i: number, v: Vector3) =>
      v.fromBufferAttribute(pos, g.index ? g.index.getX(i) : i).applyMatrix4(m.matrixWorld);
    const t = new Triangle();
    for (let i=0; i<(g.index?.count ?? pos.count); i+=3) {
      if (inside(vertex(i,t.a)) && inside(vertex(i+1,t.b)) && inside(vertex(i+2,t.c))) faces.push(t.clone());
    }
  });
  if (!faces.length) return null;
  const root = partition(faces);
  cache.set(scene,root);
  return root;
}

const ray = new Ray(), point = new Vector3();
export function hitMonument(root: Node, origin: Vector3, direction: Vector3, maxDistance: number) {
  ray.set(origin,direction);
  if (!ray.intersectsBox(root.bounds)) return null;
  let nearest = maxDistance;
  function visit(node: Node): Triangle | null {
    if (!node.bounds.containsPoint(origin) && (!ray.intersectBox(node.bounds,point) ||
        origin.distanceToSquared(point) > nearest*nearest)) return null;
    if ('left' in node) {
      const left = visit(node.left);
      return visit(node.right) ?? left;
    }
    let best = null;
    for (const face of node.faces) {
      if (!ray.intersectTriangle(face.a, face.b, face.c, false, point)) continue;
      const distance = origin.distanceTo(point);
      if (distance > .0001 && distance <= nearest) {
        best = face;
        nearest = distance;
      }
    }
    return best;
  }
  const face = visit(root);
  if (!face) return null;
  const normal = face.getNormal(new Vector3());
  if (normal.dot(direction)>0) normal.negate();
  return { distance: nearest, point: ray.at(nearest,new Vector3()), normal };
}
