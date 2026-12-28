import * as THREE from 'three';
import { N8AOPass } from 'n8ao';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { FullScreenQuad, Pass } from 'three/addons/postprocessing/Pass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import type { MapId } from './types';

/**
 * Lightweight linear-space stylized color grading:
 * - Soft-knee highlight roll-off to eliminate harsh white clipping
 * - Subtle cool-shadow / warm-highlight split toning
 * - Restrained saturation and ultra-light vignette
 */
const COLOR_GRADE_SHADER = {
  uniforms: {
    tDiffuse: { value: null },
    uEdgeAA: { value: false },
    uSaturation: { value: 0.93 },
    uContrast: { value: 1.08 },
    uShadowTint: { value: new THREE.Color('#eef4fa') },
    uHighlightTint: { value: new THREE.Color('#fff7eb') },
    uVignette: { value: 0.09 },
    uKnee: { value: 0.85 },
    uKneeStrength: { value: 0.38 },
    uShadowLift: { value: 0.012 },
    uInkStrength: { value: 0.1 },
    uHatchStrength: { value: 0 },
    uPaperStrength: { value: 0 },
    uTexelSize: { value: new THREE.Vector2(1 / 1280, 1 / 720) },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform bool uEdgeAA;
    uniform float uSaturation;
    uniform float uContrast;
    uniform vec3 uShadowTint;
    uniform vec3 uHighlightTint;
    uniform float uVignette;
    uniform float uKnee;
    uniform float uKneeStrength;
    uniform float uShadowLift;
    uniform float uInkStrength;
    uniform float uHatchStrength;
    uniform float uPaperStrength;
    uniform vec2 uTexelSize;
    varying vec2 vUv;

    float paperHash(vec2 p) {
      return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
    }

    void main() {
      vec4 texel = texture2D(tDiffuse, vUv);
      // Reuse the four ink taps on Low instead of multisampling both composer targets.
      vec2 dx = vec2(uTexelSize.x, 0.);
      vec2 dy = vec2(0., uTexelSize.y);
      vec3 n = texture2D(tDiffuse, vUv - dy).rgb;
      vec3 s = texture2D(tDiffuse, vUv + dy).rgb;
      vec3 e = texture2D(tDiffuse, vUv + dx).rgb;
      vec3 w = texture2D(tDiffuse, vUv - dx).rgb;
      vec3 lum = vec3(.2126,.7152,.0722);
      float edge = abs(dot(n-s,lum)) + abs(dot(e-w,lum));
      vec3 col = max(texel.rgb, vec3(0.0));
      if (uEdgeAA) col = mix(col, .25 * (n+s+e+w), .36 * smoothstep(.08,.48,edge));

      // Gentle shadow lift so dark corners retain readable detail instead of crushing to black.
      col = col + uShadowLift * (1.0 - smoothstep(0.0, 0.25, col));

      // Soft-knee highlight compression in linear space to prevent eye-searing bright spots.
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      if (luma > uKnee) {
        float excess = luma - uKnee;
        float compressed = uKnee + excess / (1.0 + excess * uKneeStrength);
        col *= compressed / max(luma, 1e-4);
        luma = compressed;
      }

      // Subtle split-toning: cool slate shadows, warm ivory highlights.
      float hiMask = smoothstep(0.32, 1.15, luma);
      vec3 tint = mix(uShadowTint, uHighlightTint, hiMask);
      col *= mix(vec3(1.0), tint, 0.55);

      // Slightly punchier mid-tone contrast (pivot in scene-linear space) before saturation.
      col = max(vec3(0.0), (col - 0.18) * uContrast + 0.18);

      // Restrained cinematic saturation.
      float finalLuma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(finalLuma), col, uSaturation);

      // Illustrated ink edges: luminance gradient darkens contours/texture lines.
      float ink = smoothstep(0.045, 0.28, edge) * uInkStrength;
      col = mix(col, col * 0.14 + vec3(0.075, 0.06, 0.045), ink);

      // Hand-inked diagonal hatching in shadow/mid-tone regions. Screen-space pattern is
      // stable and costs a few ALU ops inside the existing grade pass (no extra fullscreen pass).
      if (uHatchStrength > 0.001) {
        vec2 hp = gl_FragCoord.xy;
        vec2 paperP = gl_FragCoord.xy;
        float shadowMask = 1.0 - smoothstep(0.1, 0.48, finalLuma);
        float deepMask = 1.0 - smoothstep(0.06, 0.34, finalLuma);
        float diag1 = abs(fract((hp.x + hp.y) * 0.125) - 0.5) * 2.0;
        float line1 = 1.0 - smoothstep(0.0, 0.12, diag1);
        float diag2 = abs(fract((hp.x - hp.y) * 0.125) - 0.5) * 2.0;
        float line2 = 1.0 - smoothstep(0.0, 0.12, diag2);
        float hatch = max(line1, line2 * deepMask);
        col *= 1.0 - hatch * shadowMask * uHatchStrength * 0.42;
        // Fine stipple in the darkest crevices.
        float stipple = step(0.88, paperHash(floor(paperP * 0.72)));
        col *= 1.0 - stipple * deepMask * uHatchStrength * 0.1;
      }

      // Warm parchment grain + faint paper fibre mottling.
      if (uPaperStrength > 0.001) {
        vec2 pp = gl_FragCoord.xy;
        float grain = (paperHash(pp) - 0.5) * 0.03;
        float fibre = (sin(pp.x * 0.31 + pp.y * 0.07) + sin(pp.y * 0.47 - pp.x * 0.05)) * 0.006;
        col += vec3(grain + fibre) * uPaperStrength;
        col *= mix(vec3(1.0), vec3(1.028, 1.0, 0.95), uPaperStrength * 0.5);
      }

      // Ultra-light edge vignette to anchor focus on the reticle.
      vec2 centered = vUv - 0.5;
      float vig = smoothstep(0.38, 0.92, length(centered) * 1.35);
      col *= 1.0 - vig * uVignette;

      gl_FragColor = vec4(col, texel.a);
      #ifdef CASTLE_OUTPUT
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      #endif
    }
  `,
};

/**
 * Ultra-light 5-tap Contrast Adaptive Sharpening (CAS) in sRGB space:
 * restores crisp weapon silhouettes and texture micro-detail without ringing halos.
 */
const SHARPEN_SHADER = {
  uniforms: {
    tDiffuse: { value: null },
    uTexelSize: { value: new THREE.Vector2(1 / 1280, 1 / 720) },
    uSharpness: { value: 0.42 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 uTexelSize;
    uniform float uSharpness;
    varying vec2 vUv;

    void main() {
      vec4 center = texture2D(tDiffuse, vUv);
      vec3 c = center.rgb;
      vec3 n = texture2D(tDiffuse, vUv + vec2(0.0, uTexelSize.y)).rgb;
      vec3 s = texture2D(tDiffuse, vUv - vec2(0.0, uTexelSize.y)).rgb;
      vec3 e = texture2D(tDiffuse, vUv + vec2(uTexelSize.x, 0.0)).rgb;
      vec3 w = texture2D(tDiffuse, vUv - vec2(uTexelSize.x, 0.0)).rgb;

      vec3 mn = min(c, min(min(n, s), min(e, w)));
      vec3 mx = max(c, max(max(n, s), max(e, w)));
      // Contrast-adaptive weight: dampens sharpening on high-contrast edges to avoid halos.
      vec3 amp = clamp(min(mn, 1.0 - mx) / max(mx, vec3(1e-4)), 0.0, 1.0);
      amp = sqrt(amp);
      vec3 weight = -amp * (0.14 * uSharpness);
      vec3 sharpened = (c + (n + s + e + w) * weight) / (1.0 + 4.0 * weight);

      gl_FragColor = vec4(clamp(sharpened, 0.0, 1.0), center.a);
    }
  `,
};

/** Draws the first-person weapon scene over the world buffer after the depth buffer has been cleared. */
class ViewModelPass extends Pass {
  constructor(
    private readonly scene: THREE.Scene,
    private readonly camera: THREE.Camera,
  ) {
    super();
    this.needsSwap = false;
  }

  override render(
    renderer: THREE.WebGLRenderer,
    _writeBuffer: THREE.WebGLRenderTarget,
    readBuffer: THREE.WebGLRenderTarget,
  ): void {
    const autoClear = renderer.autoClear;
    renderer.autoClear = false;
    renderer.setRenderTarget(this.renderToScreen ? null : readBuffer);
    renderer.clearDepth();
    renderer.render(this.scene, this.camera);
    renderer.autoClear = autoClear;
  }
}

/**
 * Selective emissive bloom: renders only castle emissive meshes (windows, rose glass,
 * flames, forge glow) into a quarter-res HDR buffer, blurs it, and adds it back.
 * This gives crisp halation/glare without clipping bright non-emissive surfaces
 * (the old global bloom turned white banners into huge blobs).
 */
class SelectiveBloomPass extends Pass {
  override enabled = true;
  private sourceScene: THREE.Scene | null = null;
  private readonly bloomScene = new THREE.Scene();
  private items: Array<{ src: THREE.Mesh; clone: THREE.Mesh; mat: THREE.MeshBasicMaterial }> = [];
  private occluders: Array<{ src: THREE.Mesh; clone: THREE.Mesh }> = [];
  private readonly depthMat: THREE.MeshBasicMaterial;
  private readonly rtA: THREE.WebGLRenderTarget;
  private readonly rtB: THREE.WebGLRenderTarget;
  private readonly blurMat: THREE.ShaderMaterial;
  private readonly compositeMat: THREE.ShaderMaterial;
  private readonly quad = new FullScreenQuad();
  private width = 256;
  private height = 256;
  intensity = 0.9;

  constructor(private readonly cameraRef: THREE.Camera) {
    super();
    this.needsSwap = false;
    this.clear = false;
    this.rtA = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType,
      depthBuffer: true,
      stencilBuffer: false,
    });
    this.rtB = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType,
      depthBuffer: false,
      stencilBuffer: false,
    });
    // Depth-only castle geometry is rendered into the bloom target first so glowing
    // windows/torches behind walls do NOT bleed through walls during the composite.
    this.depthMat = new THREE.MeshBasicMaterial({
      colorWrite: false,
      depthWrite: true,
      depthTest: true,
      side: THREE.DoubleSide,
      fog: false,
      toneMapped: false,
    });
    this.blurMat = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null },
        uDir: { value: new THREE.Vector2() },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D tDiffuse;
        uniform vec2 uDir;
        varying vec2 vUv;
        void main() {
          vec3 c = texture2D(tDiffuse, vUv).rgb * 0.227027;
          c += (texture2D(tDiffuse, vUv + uDir * 1.3846).rgb + texture2D(tDiffuse, vUv - uDir * 1.3846).rgb) * 0.316216;
          c += (texture2D(tDiffuse, vUv + uDir * 3.2308).rgb + texture2D(tDiffuse, vUv - uDir * 3.2308).rgb) * 0.070270;
          gl_FragColor = vec4(c, 1.0);
        }
      `,
      depthTest: false,
      depthWrite: false,
    });
    this.compositeMat = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null },
        uIntensity: { value: this.intensity },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D tDiffuse;
        uniform float uIntensity;
        varying vec2 vUv;
        void main() {
          gl_FragColor = vec4(texture2D(tDiffuse, vUv).rgb * uIntensity, 1.0);
        }
      `,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
  }

  setScene(scene: THREE.Scene): void {
    if (scene === this.sourceScene) return;
    this.sourceScene = scene;
    this.rebuild();
  }

  private rebuild(): void {
    for (const it of this.items) {
      it.mat.dispose();
      this.bloomScene.remove(it.clone);
    }
    this.items = [];
    for (const oc of this.occluders) this.bloomScene.remove(oc.clone);
    this.occluders = [];
    if (!this.sourceScene) return;
    const matRegex = /DE_(flame|forge_glow|window_glow|rose_window|stained_glass)/;
    const deRegex = /\bDE_/;
    this.sourceScene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh || !mesh.geometry) return;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const source = mats[0] as THREE.MeshStandardMaterial | undefined;
      if (!source) return;
      const ident = `${source.name ?? ''} ${mesh.name ?? ''}`;
      if (!deRegex.test(ident)) return;
      if (!matRegex.test(ident)) {
        const oc = new THREE.Mesh(mesh.geometry, this.depthMat);
        oc.matrixAutoUpdate = false;
        oc.frustumCulled = false;
        oc.renderOrder = 0;
        this.bloomScene.add(oc);
        this.occluders.push({ src: mesh, clone: oc });
        return;
      }
      const color = new THREE.Color(1, 0.8, 0.55);
      if (source.emissive && source.emissive.r + source.emissive.g + source.emissive.b > 0.02) {
        color.copy(source.emissive).multiplyScalar(Math.min(2.4, source.emissiveIntensity ?? 1));
      }
      if (color.r + color.g + color.b < 0.08) color.set(1, 0.8, 0.55);
      const mat = new THREE.MeshBasicMaterial({
        map: source.emissiveMap ?? source.map ?? null,
        color,
        blending: THREE.AdditiveBlending,
        transparent: true,
        depthTest: true,
        depthWrite: false,
        toneMapped: false,
        fog: false,
        side: THREE.DoubleSide,
      });
      const clone = new THREE.Mesh(mesh.geometry, mat);
      clone.matrixAutoUpdate = false;
      clone.frustumCulled = false;
      clone.renderOrder = 2;
      clone.visible = false;
      this.bloomScene.add(clone);
      this.items.push({ src: mesh, clone, mat });
    });
  }

  setBloomSize(width: number, height: number, pixelRatio: number): void {
    const w = Math.max(32, Math.min(640, Math.round(width * pixelRatio * 0.25)));
    const h = Math.max(32, Math.min(640, Math.round(height * pixelRatio * 0.25)));
    if (w === this.width && h === this.height) return;
    this.width = w;
    this.height = h;
    this.rtA.setSize(w, h);
    this.rtB.setSize(w, h);
  }

  override render(
    renderer: THREE.WebGLRenderer,
    _writeBuffer: THREE.WebGLRenderTarget,
    readBuffer: THREE.WebGLRenderTarget,
  ): void {
    if (!this.enabled || this.items.length === 0) return;
    let anyVisible = false;
    for (const oc of this.occluders) {
      oc.src.updateWorldMatrix(true, false);
      oc.clone.matrix.copy(oc.src.matrixWorld);
      oc.clone.matrixWorldNeedsUpdate = true;
      oc.clone.visible = oc.src.visible;
    }
    for (const it of this.items) {
      it.src.updateWorldMatrix(true, false);
      it.clone.matrix.copy(it.src.matrixWorld);
      it.clone.matrixWorldNeedsUpdate = true;
      it.clone.visible = it.src.visible;
      if (it.src.visible) anyVisible = true;
    }
    if (!anyVisible) return;
    const prevTarget = renderer.getRenderTarget();
    const prevAutoClear = renderer.autoClear;
    const prevColor = renderer.getClearColor(new THREE.Color());
    const prevAlpha = renderer.getClearAlpha();
    renderer.autoClear = false;
    renderer.setClearColor(0x000000, 0);
    renderer.setRenderTarget(this.rtA);
    renderer.setClearColor(0x000000, 0);
    renderer.clear(true, true, false);
    renderer.render(this.bloomScene, this.cameraRef);
    // Two ping-pong blur iterations at quarter res for a soft wide glow.
    for (let i = 0; i < 2; i++) {
      this.blurMat.uniforms.tDiffuse.value = this.rtA.texture;
      (this.blurMat.uniforms.uDir.value as THREE.Vector2).set(1 / this.width, 0);
      this.quad.material = this.blurMat;
      renderer.setRenderTarget(this.rtB);
      this.quad.render(renderer);
      this.blurMat.uniforms.tDiffuse.value = this.rtB.texture;
      (this.blurMat.uniforms.uDir.value as THREE.Vector2).set(0, 1 / this.height);
      renderer.setRenderTarget(this.rtA);
      this.quad.render(renderer);
    }
    this.compositeMat.uniforms.tDiffuse.value = this.rtA.texture;
    this.compositeMat.uniforms.uIntensity.value = this.intensity;
    this.quad.material = this.compositeMat;
    renderer.setRenderTarget(readBuffer);
    this.quad.render(renderer);
    renderer.setRenderTarget(prevTarget);
    renderer.setClearColor(prevColor, prevAlpha);
    renderer.autoClear = prevAutoClear;
  }

  override dispose(): void {
    for (const it of this.items) it.mat.dispose();
    this.items = [];
    this.rtA.dispose();
    this.rtB.dispose();
    this.depthMat.dispose();
    this.blurMat.dispose();
    this.compositeMat.dispose();
  }
}

/**
 * Post-processing pipeline supporting WebGL2 4x MSAA, half-resolution N8AO + UnrealBloom,
 * crisp post-bloom first-person viewmodel, optional stylized color grading, OutputPass
 * ACES tone mapping, sRGB fallback SMAA, and lightweight CAS sharpening.
 */
export class PostFX {
  private readonly composer: EffectComposer;
  private readonly renderPass: RenderPass;
  private readonly aoPass: N8AOPass;
  private readonly bloomPass: UnrealBloomPass;
  private readonly selectiveBloomPass: SelectiveBloomPass;
  private readonly viewModelPass: ViewModelPass;
  private readonly colorGradePass: ShaderPass;
  private readonly outputPass: OutputPass;
  private readonly smaaPass: SMAAPass;
  private readonly sharpenPass: ShaderPass;
  private readonly msaaActive: boolean;
  private postProcessingEnabled = false;
  private gradingEnabled = false;
  private castleStyle = false;
  private stylePass = false;
  private mapId: MapId = 'ice-arena';

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    worldScene: THREE.Scene,
    camera: THREE.Camera,
    viewModelScene: THREE.Scene,
    viewModelCamera: THREE.Camera,
  ) {
    const isWebGL2 = renderer.capabilities.isWebGL2;
    this.msaaActive = isWebGL2;
    const renderTarget = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType,
      samples: isWebGL2 ? 4 : 0,
    });
    this.composer = new EffectComposer(renderer, renderTarget);
    this.renderPass = new RenderPass(worldScene, camera);
    this.renderPass.enabled = false;
    this.aoPass = new N8AOPass(worldScene, camera, 1, 1);
    this.aoPass.setQualityMode('Low');
    this.aoPass.configuration.gammaCorrection = false;
    // The world has many small transparent effects; keep AO single-pass for speed.
    this.aoPass.configuration.transparencyAware = false;
    this.aoPass.configuration.halfRes = true;
    this.aoPass.configuration.distanceFalloff = 1.0;
    this.aoPass.configuration.aoRadius = 1.05;
    this.aoPass.configuration.intensity = 1.15;
    this.aoPass.configuration.color = new THREE.Color('#1d2733');
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.16, 0.34, 1.7);
    this.selectiveBloomPass = new SelectiveBloomPass(camera);
    this.selectiveBloomPass.enabled = false;
    this.selectiveBloomPass.setScene(worldScene);
    this.viewModelPass = new ViewModelPass(viewModelScene, viewModelCamera);
    this.colorGradePass = new ShaderPass(COLOR_GRADE_SHADER);
    this.colorGradePass.enabled = false;
    this.outputPass = new OutputPass();
    this.smaaPass = new SMAAPass();
    this.sharpenPass = new ShaderPass(SHARPEN_SHADER);
    this.sharpenPass.enabled = false;

    this.composer.addPass(this.renderPass);
    this.composer.addPass(this.aoPass);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(this.selectiveBloomPass);
    // Draw the first-person weapon after world bloom so optics and receivers stay sharp.
    this.composer.addPass(this.viewModelPass);
    this.composer.addPass(this.colorGradePass);
    this.composer.addPass(this.outputPass);
    // Fallback SMAA runs after OutputPass in perceptual sRGB space when WebGL2 MSAA is unavailable.
    this.composer.addPass(this.smaaPass);
    this.composer.addPass(this.sharpenPass);
  }

  setWorld(scene: THREE.Scene): void {
    this.renderPass.scene = scene;
    this.aoPass.scene = scene;
    this.selectiveBloomPass.setScene(scene);
  }

  setColorGrading(enabled: boolean): void {
    this.gradingEnabled = enabled;
    this.colorGradePass.enabled = (this.postProcessingEnabled && enabled) || (this.stylePass && this.castleStyle);
  }

  /** Toggle the castle hand-drawn hatching / paper grain treatment independently of the preset. */
  setInkStyle(opts: { hatch: boolean; paper: boolean; tier: 'high' | 'balanced' | 'low' }): void {
    const u = this.colorGradePass.uniforms;
    const low = opts.tier === 'low';
    const mapId = this.mapId;
    const castle = mapId === 'de-castle';
    const spooky = mapId === 'spooky-house';
    const hatchBase = castle ? 0.085 : spooky ? 0.26 : 0.28;
    const paperBase = castle ? 0.33 : spooky ? 0.26 : 0.28;
    const scale = low ? 0.75 : 1;
    u.uHatchStrength.value = opts.hatch ? hatchBase * scale : 0;
    u.uPaperStrength.value = opts.paper ? paperBase * scale : 0;
    if (this.stylePass) {
      // Hatching/paper is part of the illustrated style pass even when post-processing is off.
      this.colorGradePass.enabled = true;
    }
  }

  /** Per-map illustrated look preset: flat parchment grading + ink edge for every map. */
  setMapStyle(mapId: MapId): void {
    this.mapId = mapId;
    const castle = mapId === 'de-castle';
    const spooky = mapId === 'spooky-house';
    this.castleStyle = true;
    this.bloomPass.enabled = false;
    this.selectiveBloomPass.enabled = this.postProcessingEnabled && castle;
    this.selectiveBloomPass.intensity = castle ? 0.65 : 0.55;
    // Illustrated style relies on baked colour/AO + ink outlines instead of N8AO.
    this.aoPass.enabled = false;
    const u = this.colorGradePass.uniforms;
    const grade =
      mapId === 'ice-arena'
        ? { sat: 0.9, vig: 0.1, knee: 0.86, kneeStr: 0.38, lift: 0.018, ink: 0.26, shadow: '#7b93aa', light: '#f1eee2', sharp: 0.36, contrast: 1.08 }
        : mapId === 'shipment'
          ? { sat: 0.84, vig: 0.12, knee: 0.84, kneeStr: 0.42, lift: 0.02, ink: 0.3, shadow: '#6f7b85', light: '#f1e6ce', sharp: 0.38, contrast: 1.1 }
          : mapId === 'italian-town'
            ? { sat: 0.68, vig: 0.11, knee: 0.86, kneeStr: 0.4, lift: 0.02, ink: 0.28, shadow: '#81878f', light: '#f6e5c4', sharp: 0.36, contrast: 1.09 }
            : spooky
              ? { sat: 0.88, vig: 0.12, knee: 0.86, kneeStr: 0.38, lift: 0.042, ink: 0.28, shadow: '#707380', light: '#ffe8c4', sharp: 0.36, contrast: 1.08 }
              : { sat: 0.93, vig: 0.085, knee: 0.92, kneeStr: 0.39, lift: 0.038, ink: 0.31, shadow: '#acb6c6', light: '#fff0da', sharp: 0.24, contrast: 1.045 };
    u.uSaturation.value = grade.sat;
    u.uContrast.value = grade.contrast;
    u.uVignette.value = grade.vig;
    u.uKnee.value = grade.knee;
    u.uKneeStrength.value = grade.kneeStr;
    u.uShadowLift.value = grade.lift;
    u.uInkStrength.value = grade.ink;
    (u.uShadowTint.value as THREE.Color).set(grade.shadow);
    (u.uHighlightTint.value as THREE.Color).set(grade.light);
    u.uHatchStrength.value = castle ? 0.085 : spooky ? 0.26 : 0.28;
    u.uPaperStrength.value = castle ? 0.33 : spooky ? 0.26 : 0.28;
    this.sharpenPass.uniforms.uSharpness.value = grade.sharp;
  }

  setOptions(opts: { postProcessing: boolean; antiAlias: boolean; stylePass?: boolean; low?: boolean }): void {
    this.postProcessingEnabled = opts.postProcessing;
    this.stylePass = !!opts.stylePass;
    const full = opts.postProcessing;
    const style = this.stylePass && this.castleStyle;
    // N8AOPass renders the world when enabled; enabling RenderPass instead when AO is off.
    this.renderPass.enabled = !full || style;
    this.aoPass.enabled = full && !this.castleStyle;
    // Castle uses selective emissive bloom + additive halos instead of global bloom.
    this.bloomPass.enabled = false;
    this.selectiveBloomPass.enabled = full && this.castleStyle && this.mapId === 'de-castle';
    this.colorGradePass.enabled = (full && this.gradingEnabled) || style;
    // Hardware 4x MSAA keeps silhouettes crisp without SMAA's slight softening; fall back to SMAA on WebGL1.
    this.smaaPass.enabled = opts.antiAlias && !this.msaaActive;
    const compact = this.mapId === 'de-castle' && !!opts.low && !full && style;
    const samples = this.msaaActive && (this.mapId !== 'de-castle' || (opts.antiAlias && !compact)) ? 4 : 0;
    const target = this.composer.renderTarget1;
    if (samples !== target.samples) {
      const replacement = target.clone();
      replacement.samples = samples;
      this.composer.reset(replacement);
    }
    this.colorGradePass.uniforms.uEdgeAA.value = compact && opts.antiAlias;
    if (this.outputPass.enabled === compact) {
      const material = this.colorGradePass.material;
      if (compact) material.defines.CASTLE_OUTPUT = 1;
      else delete material.defines.CASTLE_OUTPUT;
      material.needsUpdate = true;
    }
    this.outputPass.enabled = !compact;
    this.sharpenPass.enabled = !compact && (full || style);
  }

  setSize(width: number, height: number, pixelRatio: number): void {
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(width, height);
    this.selectiveBloomPass.setBloomSize(width, height, pixelRatio);
    const pw = Math.max(1, width * pixelRatio);
    const ph = Math.max(1, height * pixelRatio);
    (this.sharpenPass.uniforms.uTexelSize.value as THREE.Vector2).set(1 / pw, 1 / ph);
    (this.colorGradePass.uniforms.uTexelSize.value as THREE.Vector2).set(1 / pw, 1 / ph);
  }

  render(showViewModel: boolean): void {
    this.viewModelPass.enabled = showViewModel;
    const autoClear = this.renderer.autoClear;
    this.renderer.autoClear = true;
    this.composer.render();
    this.renderer.autoClear = autoClear;
  }

  dispose(): void {
    for (const pass of this.composer.passes) {
      const disposable = pass as unknown as { dispose?: () => void };
      disposable.dispose?.();
    }
    this.composer.dispose();
  }
}
