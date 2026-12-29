import * as THREE from 'three';
import { addInkOutlines } from './inkOutline';
import { stylizeObject, toonGradientMap } from './stylized';

/** Diffuse only. Preserve atlas grain and recesses while bringing bright
 * copper, walnut and cool iron into the castle's ink and sandstone palette. */
export function finishWeapon(root: THREE.Group, firstPerson: boolean, ink = true, visible = true) {
  stylizeObject(root);
  root.traverse(obj => {
    if (!(obj instanceof THREE.Mesh)) return;
    const materials = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of materials) {
      if (!(mat instanceof THREE.MeshToonMaterial)) continue;
      mat.gradientMap = toonGradientMap();
      mat.onBeforeCompile = shader => {
        shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `
          #if defined(USE_MAP) && defined(USE_COLOR_ALPHA)
            if (vColor.r < .99) diffuseColor.rgb = vColor.rgb;
          #else
            #include <color_fragment>
          #endif
          vec3 paint = diffuseColor.rgb;
          float value = dot(paint, vec3(.28,.58,.14));
          float warmth = smoothstep(.12,.5,(paint.r-paint.b)/max(.025,paint.r));
          vec3 iron = vec3(.76,.85,.93) * value;
          vec3 walnut = vec3(2.35,1.06,.60);
          vec3 brass = vec3(1.55,1.11,.52);
          vec3 trim = mix(walnut, brass, smoothstep(.023,.105,value)) * value;
          diffuseColor.rgb = mix(iron,trim,warmth) + vec3(.009,.007,.006);
        `).replace('#include <normal_fragment_maps>', `
          #include <normal_fragment_maps>
          vec3 plane = normalize(cross(dFdx(vViewPosition),dFdy(vViewPosition)));
          normal = normalize(mix(normal,plane,.83));
        `).replace('#include <opaque_fragment>', `
          float edge = smoothstep(.09,.24,abs(dot(normal,normalize(vViewPosition))));
          outgoingLight *= mix(.46,1.,edge);
          #include <opaque_fragment>
        `);
      };
      mat.customProgramCacheKey = () => 'castle-matte-ink-v1';
    }
  });
  if (ink) addInkOutlines(root, {
    width: firstPerson ? .0028 : .003,
    maxWidth: firstPerson ? .003 : .012,
    minRadius: firstPerson ? .052 : .16,
    followMesh: true, color: '#30271f', visible,
  });
}
