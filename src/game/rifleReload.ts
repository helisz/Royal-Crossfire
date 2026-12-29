import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const portZ = .055;
const travel = .102;
const ease = THREE.MathUtils.smoothstep;
const cache = new Map<string, THREE.BufferGeometry>();

// One shared vertex-colour batch for each independently moving rigid part.
function piece(name: string, build: (add: (geo: THREE.BufferGeometry, color: number) => void) => void) {
  let geometry = cache.get(name);
  if (!geometry) {
    const pieces: THREE.BufferGeometry[] = [];
    build((g, hex) => {
      const c = new THREE.Color(hex);
      const rgb = new Float32Array(g.attributes.position.count * 3);
      for (let i = 0; i < rgb.length; i += 3) c.toArray(rgb, i);
      pieces.push(g.setAttribute('color', new THREE.BufferAttribute(rgb, 3)));
    });
    geometry = mergeGeometries(pieces)!;
    geometry.userData.shared = true;
    cache.set(name, geometry);
  }
  const part = new THREE.Mesh(geometry, new THREE.MeshToonMaterial({ vertexColors: true }));
  part.name = name;
  return part;
}

function clip(loaded: boolean) {
  return piece(loaded ? 'M1 loaded clip' : 'M1 empty clip', add => {
    // Open spring frame exposes the brass case heads from the player's angle.
    for (const end of [-1,1]) {
      add(new THREE.BoxGeometry(.036, .004, .006).translate(0, end*.031, .039), 0x828995);
    }
    for (const side of [-1, 1]) {
      add(new THREE.BoxGeometry(.003, .062, .015).translate(side*.0165, 0, .034), 0x52585e);
      add(new THREE.BoxGeometry(.004, .004, .032).translate(side*.016, .029, .024), 0xa08252);
      if (!loaded) continue;
      for (let i=0; i<4; i++) {
        const x = side*.0075, y = (i-1.5)*.015 + side*.0018;
        add(new THREE.CylinderGeometry(.0062,.007,.061,10).rotateX(-Math.PI/2).translate(x,y,.009), 0xe2ae52);
        add(new THREE.CylinderGeometry(.007,.007,.003,10).rotateX(-Math.PI/2).translate(x,y,.04), 0xffcf70);
        add(new THREE.CylinderGeometry(.003,.003,.002,8).rotateX(-Math.PI/2).translate(x,y,.042), 0x764729);
        add(new THREE.CylinderGeometry(.001,.0058,.022,10).rotateX(-Math.PI/2).translate(x,y,-.032), 0xa9572d);
      }
    }
  });
}

export function fitRifleAction(gun: THREE.Group, bolt: THREE.Object3D) {
  const receiver = piece('M1 feed guides', add => {
    add(new THREE.BoxGeometry(.051,.01,.106).translate(0,.055,portZ), 0x141822);
    for (const side of [-1,1]) {
      add(new THREE.BoxGeometry(.006,.016,.114).translate(side*.024,.058,portZ), 0x69717d);
      add(new THREE.BoxGeometry(.007,.006,.02).translate(side*.024,.065,portZ+.04), 0xbe9654);
    }
    add(new THREE.BoxGeometry(.046,.017,.108).translate(0,-.059,.127), 0x45454b);
  });
  const cover = piece('M1 breech block', add => {
    add(new THREE.BoxGeometry(.041,.006,.101), 0x838a90);
    add(new THREE.BoxGeometry(.018,.002,.074).translate(0,.003,0), 0x484954);
  });
  cover.position.set(0,.063,portZ).sub(bolt.position);
  bolt.add(cover);
  const fresh = clip(true), empty = clip(false);
  fresh.visible = empty.visible = false;
  gun.add(receiver, fresh, empty);
  return { fresh, empty };
}

export type RifleAction = ReturnType<typeof fitRifleAction>;

// All coordinates are in the receiver frame. Follow its roll, including the
// last few centimetres when the thumb presses straight down between guides.
export function riflePose(p: number) {
  const roll = ease(p,0,.21) - ease(p,.79,1);
  const open = ease(p,.035,.145) - ease(p,.746,.798);
  const lift = ease(p,.245,.51);
  const press = ease(p,.535,.668);
  const clear = ease(p,.675,.745);
  const reach = ease(p,.015,.215) - ease(p,.76,.97);
  const x = -.36*(1-lift);
  const y = -.148 + .318*lift + .125*Math.sin(Math.PI*lift) - .145*press;
  const z = portZ + .155*(1-lift);
  return {
    roll, open, reach, press, clear, x, y, z,
    handX: x - .052 - .117*clear,
    handY: y + .034 + .035*press + .046*clear,
    handZ: z + .012 - .062*clear,
    impulse: -.012 * (ease(p,.61,.67)-ease(p,.67,.734)) +
      .006*(ease(p,.765,.797)-ease(p,.797,.852)),
  };
}

export function animateRifle(action: RifleAction, bolt: THREE.Object3D, p: number, eject: boolean) {
  const pose = riflePose(p);
  bolt.position.z += travel * pose.open; // caller restores rest transform every frame
  const { fresh, empty } = action;
  fresh.visible = p >= .245 && p < .668;
  fresh.position.set(pose.x,pose.y,pose.z);
  fresh.rotation.set(0,-pose.x*1.35,-pose.x*.52);
  empty.visible = eject && p >= .145 && p < .383;
  if (empty.visible) {
    const t = (p-.145)/.238;
    empty.position.set(.33*t*t,.026 + 1.13*t - .57*t*t,portZ + .16*t);
    empty.rotation.set(5*t, 2*t, -3*t);
  }
  return pose;
}
