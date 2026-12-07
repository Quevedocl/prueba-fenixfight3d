import * as THREE from './vendor/three.module.js';
import { clone as skClone } from './vendor/SkeletonUtils.js';
import { buildProceduralCharacter } from './procedural-character.js';

const TAGS = [
  { c: new THREE.Color(0.93, 0.76, 0.62), k: 'skin' },
  { c: new THREE.Color(0.16, 0.12, 0.10), k: 'hair' },
  { c: new THREE.Color(0.62, 0.63, 0.68), k: 'top' },
  { c: new THREE.Color(0.90, 0.90, 0.92), k: 'inner' },
  { c: new THREE.Color(0.22, 0.25, 0.34), k: 'bottom' },
  { c: new THREE.Color(0.10, 0.10, 0.13), k: 'shoe' },
  { c: new THREE.Color(0.85, 0.22, 0.20), k: 'accent' },
  { c: new THREE.Color(0.55, 0.58, 0.62), k: 'metal' },
  { c: new THREE.Color(0.07, 0.07, 0.09), k: 'eye' },
  { c: new THREE.Color(0.97, 0.97, 0.97), k: 'white' },
  { c: new THREE.Color(0.34, 0.36, 0.41), k: 'trim' }
];
const TAG_COLORS = TAGS.map(t => t.c);

function gradientMap() {
  const data = new Uint8Array([82, 152, 255]);
  const tex = new THREE.DataTexture(data, 3, 1, THREE.RedFormat);
  tex.minFilter = tex.magFilter = THREE.NearestFilter;
  tex.needsUpdate = true;
  return tex;
}
const TOON_GRAD = gradientMap();

const LIGHTS = [
  { dur: 0.30, act: 0.10, dmg: 34, range: 1.72, arc: 0.55, pose: 0, kb: 1.2, guard: 7 },
  { dur: 0.30, act: 0.10, dmg: 36, range: 1.72, arc: 0.55, pose: 1, kb: 1.2, guard: 7 },
  { dur: 0.34, act: 0.11, dmg: 42, range: 1.78, arc: 0.6, pose: 2, kb: 1.8, guard: 9 },
  { dur: 0.46, act: 0.16, dmg: 62, range: 1.95, arc: 0.8, pose: 3, kb: 3.4, guard: 14, launcher: true }
];
const HEAVY = { dur: 0.52, act: 0.24, dmg: 92, range: 2.0, arc: 0.75, pose: 4, kb: 3.2, guard: 42 };

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const damp = (k, dt) => 1 - Math.exp(-k * dt);

export class Fighter {
  constructor(match, data, playerIndex, gltf, spawn, facing) {
    this.match = match;
    this.data = data;
    this.playerIndex = playerIndex;
    this.gltf = gltf;
    this.pos = new THREE.Vector3(spawn.x, 0, spawn.z);
    this.vel = new THREE.Vector3();
    this.yaw = facing;
    this.targetYaw = facing;
    this.scale = data.scale || 1;

    this.maxHp = data.stats.hp;
    this.hp = this.maxHp;
    this.maxEnergy = 100;
    this.energy = 20;
    this.guard = 100;
    this.maxGuard = 100;
    this.lockOn = true;
    this.dodgeCharges = 3;
    this.dodgeTimer = 0;
    this.dashCd = 0;
    this.dashTime = 0;
    this.attack = null;
    this.comboStep = 0;
    this.comboWindow = 0;
    this.bufferLight = 0;
    this.bufferHeavy = 0;
    this.hitstun = 0;
    this.blocking = false;
    this.guardBroken = 0;
    this.state = 'idle';
    this.stateT = 0;
    this.vy = 0;
    this.airborne = false;
    this.ko = false;
    this.koT = 0;
    this.invuln = 0;
    this.buffT = 0;
    this.defBuffT = 0;
    this.status = { blind: 0, confuse: 0, freeze: 0, burn: 0, slow: 0 };
    this.combo = 0;
    this.comboT = 0;
    this.hitFlash = 0;
    this.afterimages = [];
    this.animT = Math.random() * 10;
    this.magnetT = 0;
    this.magnetDir = new THREE.Vector3();
    this.awakened = false;
    this.auraT = 0;
    this.counterReady = 0;
    this.airCombo = 0;

    // MANU usa su modelo GLB riggeado; el resto del roster conserva su modelo
    // procedural 3D y todos siguen compartiendo estado, hitboxes y mecánicas.
    if (this.data.model3d && gltf?.scene) this.buildModel(gltf);
    else this.buildProceduralModel();
    this.buildShadow();
    this.applyTransform();
  }

  buildProceduralModel() {
    const built = buildProceduralCharacter(this.data);
    this.model = built.root;
    this.heightScale = (this.data.height || 1) * (this.data.scale || 1);
    this.model.scale.setScalar(this.heightScale);
    this.bones = built.bones;
    this.body = built.body;
    this.mat = built.mat;
    this.proceduralCleanup = built.dispose;
    this.aura = built.aura;
    this.hairGroup = built.hairGroup;
    this.coat = built.coatTails;
    this.heightScale = 1;
    this.model.scale.setScalar(1);
    this.match.scene.add(this.model);
  }

  buildSprite() {
    const root = new THREE.Group();
    root.name = 'FenixSprite_' + this.data.id;
    const texture = Fighter.texture(this.data.battleSprite);
    const accent = new THREE.Color(this.data.palette?.accent || '#ff8a3c');
    const mat = new THREE.MeshBasicMaterial({ map: texture, color: 0xffffff, transparent: true, opacity: 1, depthWrite: false, depthTest: true, side: THREE.DoubleSide, fog: true });
    mat.alphaTest = 0.01;
    const height = 3.05 * (this.data.height || 1) * (this.data.scale || 1);
    const width = height * (this.data.battleSpriteAspect || 0.75) * (this.data.build || 1);
    // Las láminas aportan vistas frontales: el plano mira a la cámara fija de
    // combate. El yaw lógico sigue girando hacia el rival para física/ataques.
    const geometry = new THREE.PlaneGeometry(width, height);
    // Pivote en los pies: escala y rotación de derrota no desplazan el anclaje.
    geometry.translate(0, height * 0.5, 0);
    const sprite = new THREE.Mesh(geometry, mat);
    sprite.renderOrder = 3;
    root.add(sprite);

    // Luz de borde controlada: no genera copias translúcidas del personaje.
    const glowMat = new THREE.MeshBasicMaterial({ map: texture, color: accent, transparent: true, opacity: 0.055, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true, side: THREE.DoubleSide, fog: true });
    const glow = new THREE.Mesh(geometry, glowMat);
    glow.scale.set(1.018, 1.018, 1);
    glow.renderOrder = 2;
    root.add(glow);
    const light = new THREE.PointLight(accent, 0.34, 3.8, 2);
    light.position.y = height * 0.46;
    root.add(light);

    this.model = root;
    this.sprite = sprite;
    this.spriteGlow = glow;
    this.spriteGeometry = geometry;
    this.spriteMat = mat;
    this.spriteGlowMat = glowMat;
    this.spriteLight = light;
    this.spriteBase = { width, height };
    this.spritePose = { sx: 1, sy: 1, rz: 0, lift: 0 };
    this.texture = texture;
    this.bones = {};
    this.body = null;
    this.model.scale.setScalar(1);
    this.match.scene.add(root);
  }

  static texture(path) {
    if (!Fighter.textureCache) Fighter.textureCache = new Map();
    const key = String(path || '').split('?')[0];
    if (Fighter.textureCache.has(key)) return Fighter.textureCache.get(key);
    const texture = new THREE.TextureLoader().load(path + (path.includes('?') ? '&' : '?') + 'v=11');
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
    texture.magFilter = THREE.LinearFilter;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.generateMipmaps = true;
    Fighter.textureCache.set(key, texture);
    return texture;
  }

  buildModel(gltf) {
    const asset = skClone(gltf.scene);
    asset.updateMatrixWorld(true);
    const originalBounds = new THREE.Box3().setFromObject(asset);
    const sourceHeight = Math.max(0.01, originalBounds.max.y - originalBounds.min.y);
    const targetHeight = 3.02 * (this.data.height || 1) * (this.data.scale || 1);
    const fitScale = targetHeight / sourceHeight;
    asset.scale.setScalar(fitScale);
    asset.position.y = -originalBounds.min.y * fitScale;
    // Corrección fija del piloto; el root exterior sigue controlando yaw de gameplay.
    asset.rotation.y = -Math.PI / 2;
    asset.traverse(o => {
      if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; }
    });

    const root = new THREE.Group(); root.name = `FenixGLB_${this.data.id}`; root.add(asset);
    this.heightScale = 1; this.model = root; this.model.scale.setScalar(1);
    const byName = {};
    root.traverse(o => { if (o.isBone) byName[o.name] = o; });
    const pick = (...names) => names.map(n => byName[n]).find(Boolean);
    this.bones = {
      root: pick('Root'), hips: pick('Hip', 'Pelvis'), spine: pick('Waist', 'Spine01'),
      chest: pick('Spine02', 'Spine01'), neck: pick('NeckTwist01', 'Neck'), head: pick('Head'),
      upperArmL: pick('L_Upperarm'), foreArmL: pick('L_Forearm'), handL: pick('L_Hand'),
      upperArmR: pick('R_Upperarm'), foreArmR: pick('R_Forearm'), handR: pick('R_Hand'),
      thighL: pick('L_Thigh'), shinL: pick('L_Calf'), footL: pick('L_Foot'),
      thighR: pick('R_Thigh'), shinR: pick('R_Calf'), footR: pick('R_Foot')
    };
    for (const k of Object.keys(this.bones)) if (!this.bones[k]) delete this.bones[k];
    // Las poses son deltas respecto de la pose bind; conservar las orientaciones del GLB.
    this.baseBoneQuaternions = Object.fromEntries(Object.entries(this.bones).map(([n, b]) => [n, b.quaternion.clone()]));
    this.body = null; this.mat = null; this.outline = null;
    this.match.scene.add(this.model);
  }

  tint(geo, pal) {
    const colors = geo.attributes.color;
    if (!colors) return;
    const arr = colors.array;
    const map = {};
    for (const k in pal) map[k] = new THREE.Color(pal[k]);
    if (!map.top) map.top = new THREE.Color(0x8a9099);
    if (!map.inner) map.inner = map.top.clone().lerp(new THREE.Color(0xffffff), 0.55);
    if (!map.trim) map.trim = map.top.clone().multiplyScalar(0.55);
    if (!map.metal) map.metal = new THREE.Color(0x8a9099);
    if (!map.white) map.white = new THREE.Color(0xf2f2f2);
    const cache = [];
    for (let i = 0; i < arr.length; i += 3) {
      const r = arr[i], g = arr[i + 1], b = arr[i + 2];
      let best = 0, bd = 1e9;
      for (let t = 0; t < TAG_COLORS.length; t++) {
        const c = TAG_COLORS[t];
        const d = (c.r - r) ** 2 + (c.g - g) ** 2 + (c.b - b) ** 2;
        if (d < bd) { bd = d; best = t; }
      }
      const key = TAGS[best].k;
      let col = cache[best];
      if (!col) { col = cache[best] = map[key] || TAGS[best].c; }
      arr[i] = col.r; arr[i + 1] = col.g; arr[i + 2] = col.b;
    }
    colors.needsUpdate = true;
  }

  hairMat(col) { return new THREE.MeshToonMaterial({ color: new THREE.Color(col ?? this.data.palette.hair), gradientMap: TOON_GRAD }); }

  // contorno simple para piezas procedurales (pelo, ropa, accesorios)
  rim(mesh, k = 1.055) {
    const om = new THREE.MeshBasicMaterial({ color: 0x0a0c12, side: THREE.BackSide });
    const m = new THREE.Mesh(mesh.geometry, om);
    m.scale.setScalar(k);
    m.castShadow = false;
    mesh.add(m);
    return mesh;
  }

  addHair() {
    const head = this.bones.head; if (!head) return;
    const g = new THREE.Group(); g.name = 'hairFX'; g.position.y = 0.135;
    const pal = this.data.palette;
    const style = this.data.hair || 'short';
    const hm = this.hairMat(pal.hair);
    const hm2 = this.hairMat(new THREE.Color(pal.hair).multiplyScalar(0.78));
    const acc = new THREE.MeshToonMaterial({ color: new THREE.Color(pal.accent), gradientMap: TOON_GRAD });
    const add = (geo, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1, m = hm) => {
      const mesh = new THREE.Mesh(geo, m);
      mesh.position.set(x, y, z); mesh.rotation.set(rx, ry, rz); mesh.scale.set(sx, sy, sz);
      mesh.castShadow = true;
      g.add(this.rim(mesh, 1.03));
      return mesh;
    };
    // casquete base: cubre craneo, baja por la nuca
    const cap = (r = 0.131, th = 0.355, sy = 1.02, m = hm) =>
      add(new THREE.SphereGeometry(r, 26, 16, 0, Math.PI * 2, 0, Math.PI * th), 0, 0.004, -0.006, 0.12, 0, 0, 1.015, sy, 1.03, m);
    const fringe = (m = hm, y = 0.100, z = 0.098, h = 0.030) => {
      add(new THREE.BoxGeometry(0.118, h, 0.024), 0, y, z, 0.55, 0, 0, 1, 1, 1, m);
      add(new THREE.BoxGeometry(0.044, h * 1.25, 0.022), 0.066, y - 0.018, z - 0.004, 0.34, 0.3, -0.12, 1, 1, 1, m);
      add(new THREE.BoxGeometry(0.044, h * 1.25, 0.022), -0.066, y - 0.018, z - 0.004, 0.34, -0.3, 0.12, 1, 1, 1, m);
    };
    const sideburns = (m = hm) => {
      add(new THREE.BoxGeometry(0.026, 0.070, 0.034), 0.110, 0.020, 0.050, 0, 0.2, 0.06, 1, 1, 1, m);
      add(new THREE.BoxGeometry(0.026, 0.070, 0.034), -0.110, 0.020, 0.050, 0, -0.2, -0.06, 1, 1, 1, m);
    };

    if (style === 'short') { cap(); fringe(); sideburns(); }
    else if (style === 'spiky') {
      cap(0.132, 0.50);
      fringe(hm, 0.066, 0.100, 0.040);
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2;
        const rr = 0.075 + (i % 3) * 0.018;
        add(new THREE.ConeGeometry(0.034, 0.13 + (i % 3) * 0.035, 5),
          Math.cos(a) * rr, 0.108 + (i % 2) * 0.022, Math.sin(a) * rr - 0.02,
          Math.cos(a) * 0.55, 0, -Math.sin(a) * 0.55, 1, 1, 1, i % 3 === 0 ? hm2 : hm);
      }
    } else if (style === 'slick') {
      cap(0.131, 0.50, 0.96);
      add(new THREE.BoxGeometry(0.190, 0.045, 0.075), 0, 0.098, 0.055, -0.30, 0, 0, 1, 1, 1, hm2);
      add(new THREE.BoxGeometry(0.160, 0.040, 0.060), 0, 0.118, -0.010, -0.10, 0, 0, 1, 1, 1, hm);
      sideburns();
    } else if (style === 'long') {
      cap(0.134, 0.56);
      fringe();
      add(new THREE.BoxGeometry(0.235, 0.40, 0.115), 0, -0.155, -0.078, 0.10, 0, 0, 1, 1, 1, hm);
      add(new THREE.BoxGeometry(0.245, 0.16, 0.125), 0, -0.360, -0.060, 0.16, 0, 0, 1, 1, 1, hm2);
      add(new THREE.BoxGeometry(0.072, 0.30, 0.080), 0.128, -0.110, 0.020, 0.05, 0, 0.10, 1, 1, 1, hm);
      add(new THREE.BoxGeometry(0.072, 0.30, 0.080), -0.128, -0.110, 0.020, 0.05, 0, -0.10, 1, 1, 1, hm);
    } else if (style === 'ponytail') {
      cap(0.133, 0.54); fringe(); sideburns();
      add(new THREE.SphereGeometry(0.048, 10, 8), 0, 0.070, -0.128, 0, 0, 0, 1, 1, 1, hm2);
      add(new THREE.ConeGeometry(0.058, 0.34, 8), 0, -0.075, -0.185, -2.55, 0, 0, 1, 1, 1, hm);
    } else if (style === 'bun') {
      cap(0.133, 0.54); fringe(); sideburns();
      add(new THREE.SphereGeometry(0.070, 12, 10), 0, 0.118, -0.118, 0, 0, 0, 1, 0.95, 1, hm);
      add(new THREE.TorusGeometry(0.044, 0.013, 6, 12), 0, 0.082, -0.108, 1.2, 0, 0, 1, 1, 1, acc);
    } else if (style === 'buzz') {
      cap(0.129, 0.40, 0.94, hm2);
      add(new THREE.BoxGeometry(0.150, 0.030, 0.028), 0, 0.058, 0.104, 0.25, 0, 0, 1, 1, 1, hm2);
    } else if (style === 'afro') {
      add(new THREE.SphereGeometry(0.172, 16, 12), 0, 0.050, -0.020, 0, 0, 0, 1.06, 0.94, 1.04, hm);
      fringe(hm2, 0.070, 0.108, 0.036);
    } else if (style === 'cap') {
      cap(0.132, 0.46, 0.96, hm2);
      add(new THREE.SphereGeometry(0.150, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.44), 0, 0.026, 0, 0.06, 0, 0, 1.03, 0.92, 1.03, acc);
      add(new THREE.BoxGeometry(0.215, 0.024, 0.130), 0, 0.082, 0.142, 0.10, 0, 0, 1, 1, 1, acc);
      add(new THREE.BoxGeometry(0.150, 0.030, 0.030), 0, 0.055, 0.100, 0.2, 0, 0, 1, 1, 1, hm2);
    } else if (style === 'beanie') {
      cap(0.130, 0.44, 0.96, hm2);
      add(new THREE.SphereGeometry(0.142, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.46), 0, 0.030, -0.004, 0.05, 0, 0, 1.02, 1.0, 1.02, acc);
      add(new THREE.CylinderGeometry(0.144, 0.148, 0.048, 18, 1, true), 0, 0.042, -0.004, 0.04, 0, 0, 1, 1, 1, acc);
      add(new THREE.SphereGeometry(0.026, 8, 6), 0, 0.166, -0.010, 0, 0, 0, 1, 1, 1, acc);
      add(new THREE.BoxGeometry(0.140, 0.034, 0.030), 0, 0.052, 0.104, 0.22, 0, 0, 1, 1, 1, hm2);
    } else if (style === 'bald') {
      add(new THREE.SphereGeometry(0.124, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.34), 0, 0.016, -0.010, 0.1, 0, 0, 1.02, 0.55, 1.0, hm2);
    }

    head.add(g);
    this.hairGroup = g;
    this.hairBase = g.rotation.clone();
  }

  addAccessory() {
    const head = this.bones.head; if (!head) return;
    const g = new THREE.Group(); g.position.y = 0.135;
    const acc = this.data.accessory || 'none';
    const dark = new THREE.MeshToonMaterial({ color: 0x14161c, gradientMap: TOON_GRAD });
    const accent = new THREE.MeshToonMaterial({ color: new THREE.Color(this.data.palette.accent), gradientMap: TOON_GRAD });
    const metal = new THREE.MeshToonMaterial({ color: 0xbfc6cf, gradientMap: TOON_GRAD });
    const add = (geo, x, y, z, rx = 0, ry = 0, rz = 0, m = dark) => {
      const mesh = new THREE.Mesh(geo, m);
      mesh.position.set(x, y, z); mesh.rotation.set(rx, ry, rz);
      mesh.castShadow = true; g.add(this.rim(mesh, 1.05)); return mesh;
    };
    if (acc === 'glasses' || acc === 'glasses2') {
      for (const s of [1, -1]) {
        add(new THREE.BoxGeometry(0.062, 0.038, 0.010), 0.055 * s, 0.008, 0.118);
        add(new THREE.BoxGeometry(0.012, 0.012, 0.075), 0.112 * s, 0.010, 0.070);
      }
      add(new THREE.BoxGeometry(0.040, 0.007, 0.010), 0, 0.010, 0.120);
    }
    if (acc === 'beard' || acc === 'bald') {
      const bm = this.hairMat(this.data.palette.hair);
      add(new THREE.BoxGeometry(0.100, 0.048, 0.046), 0, -0.140, 0.062, 0.14, 0, 0, bm);
      add(new THREE.BoxGeometry(0.082, 0.014, 0.022), 0, -0.098, 0.104, 0.20, 0, 0, bm);
      add(new THREE.BoxGeometry(0.026, 0.075, 0.045), 0.062, -0.060, 0.070, 0, 0.2, 0, bm);
      add(new THREE.BoxGeometry(0.026, 0.075, 0.045), -0.062, -0.060, 0.070, 0, -0.2, 0, bm);
    }
    if (acc === 'headband') {
      add(new THREE.CylinderGeometry(0.132, 0.132, 0.032, 18, 1, true), 0, 0.062, 0, 0.10, 0, 0, accent);
      add(new THREE.BoxGeometry(0.070, 0.034, 0.014), 0, 0.062, 0.118, 0.10, 0, 0, metal);
      add(new THREE.BoxGeometry(0.042, 0.150, 0.014), 0.090, 0.010, -0.116, 0.15, 0.25, 0.10, accent);
      add(new THREE.BoxGeometry(0.042, 0.150, 0.014), 0.112, -0.020, -0.120, 0.15, 0.25, -0.10, accent);
    }
    if (acc === 'scarf') {
      add(new THREE.TorusGeometry(0.086, 0.030, 8, 16), 0, -0.128, 0.004, Math.PI / 2, 0, 0, accent);
      add(new THREE.BoxGeometry(0.095, 0.290, 0.038), 0.075, -0.260, 0.048, 0.10, 0.15, -0.12, accent);
    }
    if (acc === 'sash') {
      add(new THREE.BoxGeometry(0.055, 0.360, 0.028), 0.090, -0.400, 0.128, 0.06, 0, 0.10, accent);
    }
    head.add(g);
    this.accGroup = g;
  }

  // ropa por capas: da silueta propia a cada personaje
  addOutfit() {
    const pal = this.data.palette;
    const kind = this.data.outfit || 'none';
    if (kind === 'none') return;
    const b = this.bones;
    const base = new THREE.Color(pal.top);
    const outer = new THREE.MeshToonMaterial({ color: base.clone().multiplyScalar(0.86), gradientMap: TOON_GRAD });
    const trim = new THREE.MeshToonMaterial({ color: new THREE.Color(pal.accent), gradientMap: TOON_GRAD });
    const inner = new THREE.MeshToonMaterial({ color: new THREE.Color(pal.inner || 0xdddddd), gradientMap: TOON_GRAD });
    const dark = new THREE.MeshToonMaterial({ color: base.clone().multiplyScalar(0.5), gradientMap: TOON_GRAD });
    const metalMat = () => new THREE.MeshToonMaterial({ color: 0x9aa3ad, gradientMap: TOON_GRAD });
    const g = new THREE.Group();
    const put = (parent, geo, m, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => {
      if (!parent) return null;
      const mesh = new THREE.Mesh(geo, m);
      mesh.position.set(x, y, z); mesh.rotation.set(rx, ry, rz); mesh.scale.set(sx, sy, sz);
      mesh.castShadow = true; mesh.userData.rx = rx; parent.add(this.rim(mesh, 1.03)); return mesh;
    };

    if (kind === 'coat') {
      // abrigo largo: cola trasera y dos delanteras que se mueven con la cadera
      this.coat = [];
      for (const s of [1, -1]) {
        const p = put(b.hips, new THREE.BoxGeometry(0.190, 0.640, 0.050), outer, 0.100 * s, -0.330, 0.040, 0.05, 0, 0.04 * s);
        if (p) this.coat.push(p);
      }
      const back = put(b.hips, new THREE.BoxGeometry(0.360, 0.700, 0.055), outer, 0, -0.350, -0.090, -0.06);
      if (back) this.coat.push(back);
      put(b.chest, new THREE.BoxGeometry(0.330, 0.130, 0.250), outer, 0, 0.105, -0.010);
      put(b.chest, new THREE.BoxGeometry(0.052, 0.230, 0.052), outer, 0.112, 0.150, 0.048, 0, 0, 0.12);
      put(b.chest, new THREE.BoxGeometry(0.052, 0.230, 0.052), outer, -0.112, 0.150, 0.048, 0, 0, -0.12);
      put(b.hips, new THREE.BoxGeometry(0.360, 0.055, 0.230), dark, 0, 0.030, 0);
    }
    if (kind === 'jacket') {
      put(b.chest, new THREE.BoxGeometry(0.014, 0.270, 0.014), metalMat(), 0, 0.020, 0.150);
      put(b.chest, new THREE.BoxGeometry(0.046, 0.046, 0.016), trim, 0.096, 0.092, 0.126, 0, 0.3, 0.35);
      put(b.spine, new THREE.BoxGeometry(0.300, 0.028, 0.020), trim, 0, -0.020, 0.150);
    }
    if (kind === 'hoodie') {
      put(b.chest, new THREE.SphereGeometry(0.150, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.62), outer, 0, 0.090, -0.095, 0.55, 0, 0, 1.05, 1.0, 0.85);
      put(b.spine, new THREE.BoxGeometry(0.240, 0.110, 0.040), dark, 0, -0.020, 0.155);
      put(b.chest, new THREE.BoxGeometry(0.012, 0.150, 0.012), inner, 0.048, 0.030, 0.150, 0.1, 0, 0.1);
      put(b.chest, new THREE.BoxGeometry(0.012, 0.150, 0.012), inner, -0.048, 0.030, 0.150, 0.1, 0, -0.1);
    }
    if (kind === 'vest') {
      put(b.chest, new THREE.BoxGeometry(0.150, 0.290, 0.060), outer, 0.080, 0.040, 0.115, 0, 0.10, 0);
      put(b.chest, new THREE.BoxGeometry(0.150, 0.290, 0.060), outer, -0.080, 0.040, 0.115, 0, -0.10, 0);
      put(b.chest, new THREE.BoxGeometry(0.150, 0.290, 0.055), outer, 0.080, 0.040, -0.115, 0, -0.10, 0);
      put(b.chest, new THREE.BoxGeometry(0.150, 0.290, 0.055), outer, -0.080, 0.040, -0.115, 0, 0.10, 0);
      for (const s of [1, -1]) put(b.spine, new THREE.BoxGeometry(0.085, 0.075, 0.045), dark, 0.115 * s, -0.070, 0.140);
      put(b.spine, new THREE.BoxGeometry(0.330, 0.040, 0.022), trim, 0, 0.060, 0.150);
    }
    if (kind === 'jersey') {
      put(b.chest, new THREE.BoxGeometry(0.052, 0.190, 0.300), outer, 0.145, 0.055, 0, 0, 0, 0.10);
      put(b.chest, new THREE.BoxGeometry(0.052, 0.190, 0.300), outer, -0.145, 0.055, 0, 0, 0, -0.10);
      put(b.chest, new THREE.BoxGeometry(0.150, 0.150, 0.020), trim, 0, 0.030, -0.148);
      put(b.chest, new THREE.BoxGeometry(0.120, 0.022, 0.018), inner, 0, 0.030, -0.152);
      put(b.chest, new THREE.BoxGeometry(0.320, 0.030, 0.024), trim, 0, 0.155, 0.140);
    }
    if (kind === 'suit') {
      put(b.chest, new THREE.BoxGeometry(0.030, 0.270, 0.026), outer, 0.072, 0.010, 0.148, 0, 0.12, 0.10);
      put(b.chest, new THREE.BoxGeometry(0.030, 0.270, 0.026), outer, -0.072, 0.010, 0.148, 0, -0.12, -0.10);
      put(b.chest, new THREE.BoxGeometry(0.108, 0.190, 0.020), inner, 0, 0.060, 0.148);
      put(b.chest, new THREE.BoxGeometry(0.030, 0.120, 0.014), trim, 0, 0.030, 0.160);
      put(b.chest, new THREE.BoxGeometry(0.040, 0.030, 0.016), trim, 0, 0.098, 0.160);
    }
    if (kind === 'apron') {
      put(b.chest, new THREE.BoxGeometry(0.190, 0.320, 0.030), inner, 0, 0.020, 0.140);
      put(b.hips, new THREE.BoxGeometry(0.250, 0.330, 0.030), inner, 0, -0.130, 0.128);
      put(b.chest, new THREE.BoxGeometry(0.028, 0.230, 0.020), inner, 0.085, 0.130, 0.120, 0, 0, -0.10);
      put(b.chest, new THREE.BoxGeometry(0.028, 0.230, 0.020), inner, -0.085, 0.130, 0.120, 0, 0, 0.10);
    }
    if (kind === 'skirt') {
      put(b.hips, new THREE.CylinderGeometry(0.170, 0.290, 0.360, 16, 1, true), outer, 0, -0.160, 0);
      put(b.hips, new THREE.CylinderGeometry(0.176, 0.180, 0.040, 16, 1, true), trim, 0, 0.010, 0);
    }
    if (kind === 'shorts') {
      for (const s of [1, -1]) {
        put(b['thigh' + (s > 0 ? 'L' : 'R')], new THREE.CylinderGeometry(0.098, 0.108, 0.230, 12, 1, true), outer, 0, -0.110, 0);
      }
      put(b.hips, new THREE.CylinderGeometry(0.180, 0.185, 0.090, 16, 1, true), outer, 0, -0.030, 0);
      put(b.hips, new THREE.CylinderGeometry(0.186, 0.188, 0.026, 16, 1, true), trim, 0, 0.020, 0);
    }
    if (kind === 'armor') {
      put(b.chest, new THREE.BoxGeometry(0.300, 0.260, 0.240), outer, 0, 0.040, 0, 0.05);
      put(b.chest, new THREE.BoxGeometry(0.120, 0.090, 0.030), trim, 0, 0.070, 0.135);
      for (const s of [1, -1]) put(b['shoulder' + (s > 0 ? 'L' : 'R')], new THREE.SphereGeometry(0.100, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.6), outer, 0, 0.030, 0, 0, 0, 0, 1.1, 0.8, 1.1);
    }
    if (kind === 'shirt') {
      put(b.chest, new THREE.BoxGeometry(0.180, 0.250, 0.030), trim, 0, 0.040, 0.140, 0, 0, 0);
      put(b.chest, new THREE.BoxGeometry(0.030, 0.220, 0.020), inner, 0, 0.030, 0.152);
      for (let i = 0; i < 4; i++) put(b.chest, new THREE.BoxGeometry(0.022, 0.022, 0.014), inner, 0.030, 0.120 - i * 0.060, 0.160);
    }
    this.model.add(g);
    this.outfitGroup = g;
  }

  buildShadow() {
    if (!Fighter.shadowTex) {
      const c = document.createElement('canvas'); c.width = c.height = 128;
      const ctx = c.getContext('2d');
      const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
      g.addColorStop(0, 'rgba(0,0,0,0.85)');
      g.addColorStop(0.45, 'rgba(0,0,0,0.45)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
      Fighter.shadowTex = new THREE.CanvasTexture(c);
    }
    const geo = new THREE.PlaneGeometry(1.5, 1.5);
    const m = new THREE.MeshBasicMaterial({ map: Fighter.shadowTex, transparent: true, opacity: 0.6, depthWrite: false });
    this.shadow = new THREE.Mesh(geo, m);
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.renderOrder = 1;
    this.match.scene.add(this.shadow);
  }

  applyTransform() {
    this.model.position.copy(this.pos);
    // El esqueleto gira hacia el rival; los hitboxes y las poses usan este mismo eje.
    this.model.rotation.y = this.sprite ? 0 : this.yaw;
    this.shadow.position.set(this.pos.x, 0.02, this.pos.z);
    const h = clamp(1 - this.pos.y * 0.35, 0.45, 1);
    this.shadow.scale.setScalar(h * 1.05 * (this.heightScale || 1));
    this.shadow.material.opacity = 0.5 * h;
    if (this.aura) {
      const pulse = 1 + Math.sin(this.animT * 2.4) * 0.035 + (this.awakened ? 0.08 : 0);
      this.aura.scale.setScalar(pulse);
      this.aura.material.opacity = this.awakened ? 0.27 : this.state === 'victory' ? 0.20 : this.attack ? 0.14 : 0.07;
      this.aura.rotation.z = Math.sin(this.animT * 1.3) * 0.045;
    }
  }

  resetRound(spawn, facing) {
    this.pos.set(spawn.x, 0, spawn.z);
    this.vel.set(0, 0, 0);
    this.yaw = this.targetYaw = facing;
    this.hp = this.maxHp; this.energy = 25; this.guard = 100;
    this.attack = null; this.comboStep = 0; this.combo = 0; this.comboT = 0;
    this.hitstun = 0; this.ko = false; this.koT = 0; this.invuln = 0;
    this.victoryT = 0; this.awakened = false; this.auraT = 0;
    this.state = 'idle'; this.stateT = 0; this.vy = 0; this.airborne = false;
    this.dodgeCharges = 3; this.dodgeTimer = 0; this.dashCd = 0; this.dashTime = 0;
    this.buffT = 0; this.defBuffT = 0; this.guardBroken = 0; this.blocking = false;
    for (const k in this.status) this.status[k] = 0;
    this.model.visible = true; this.shadow.visible = true;
    this.applyTransform();
  }

  get canAct() {
    return !this.ko && this.state !== 'cinematic' && this.hitstun <= 0 && this.guardBroken <= 0 &&
      this.status.freeze <= 0 && !this.attack && this.dashTime <= 0;
  }

  faceOpponent(opp, dt, force = false) {
    if (!opp) return;
    if (force || this.lockOn) {
      this.targetYaw = Math.atan2(opp.pos.x - this.pos.x, opp.pos.z - this.pos.z);
    }
    let d = this.targetYaw - this.yaw;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    this.yaw += d * damp(14, dt);
  }

  startLight() {
    if (!this.canAct) return false;
    if (this.comboStep >= 4 || this.comboWindow <= 0) this.comboStep = 0;
    const mv = LIGHTS[Math.min(this.comboStep, 3)];
    this.attack = { kind: 'light', move: mv, t: 0, hitDone: false, step: this.comboStep };
    this.comboStep = (this.comboStep + 1) % 4;
    this.comboWindow = 0.8;
    this.state = 'attack';
    this.match.audio.whoosh();
    // magnetismo: el golpe arrastra al luchador hacia el rival si está cerca
    const opp = this.match.fighters[1 - this.playerIndex];
    if (opp && !this.airborne) {
      const d = new THREE.Vector3(opp.pos.x - this.pos.x, 0, opp.pos.z - this.pos.z);
      const dist = d.length();
      if (dist > 1.05 && dist < 3.9) {
        // arrastra hasta distancia de golpe real (cuerpo a cuerpo), no hasta el borde del rango
        const pull = Math.min(dist - 1.12, 2.6);
        this.magnetSpeed = 16;
        this.magnetT = pull / this.magnetSpeed + (mv.launcher ? 0.03 : 0);
        this.magnetDir.copy(d.normalize());
        this.match.fx.dust(this.pos.clone(), 3);
      }
    }
    return true;
  }
  startHeavy() {
    if (!this.canAct) return false;
    this.attack = { kind: 'heavy', move: HEAVY, t: 0, hitDone: false };
    this.state = 'attack';
    this.match.audio.whoosh();
    return true;
  }

  update(dt, opp, input, camYaw) {
    this.animT += dt;
    this.stateT += dt;
    if (this.comboWindow > 0) this.comboWindow -= dt;
    if (this.comboT > 0) { this.comboT -= dt; if (this.comboT <= 0) this.combo = 0; }
    if (this.dashCd > 0) this.dashCd -= dt;
    if (this.invuln > 0) this.invuln -= dt;
    if (this.counterReady > 0) this.counterReady -= dt;
    if (this.hitstun > 0) this.hitstun -= dt;
    if (this.guardBroken > 0) this.guardBroken -= dt;
    if (this.buffT > 0) this.buffT -= dt;
    if (this.defBuffT > 0) this.defBuffT -= dt;
    if (this.dodgeTimer > 0) this.dodgeTimer -= dt;
    if (this.hitFlash > 0) this.hitFlash -= dt;
    for (const k in this.status) if (this.status[k] > 0) this.status[k] -= dt;
    if (this.status.burn > 0 && Math.random() < dt * 3) {
      this.hp -= 7 * dt * 3;
      this.match.fx.burst(new THREE.Vector3(this.pos.x + (Math.random() - .5) * .4, 1 + Math.random(), this.pos.z + (Math.random() - .5) * .4), '#ff6b2c', 1, { speed: 1, up: 1.4, life: 0.4, grav: -2 });
    }
    if (this.dodgeTimer <= 0 && this.dodgeCharges < 3) { this.dodgeCharges = Math.min(3, this.dodgeCharges + dt / 3.4); }

    if (this.ko) {
      this.koT += dt;
      this.vel.multiplyScalar(0.9);
      this.pos.addScaledVector(this.vel, dt);
      this.animate(dt);
      this.applyTransform();
      return;
    }
    if (this.state === 'victory') {
      this.victoryT = (this.victoryT || 0) + dt;
      this.vel.multiplyScalar(Math.exp(-8 * dt));
      this.pos.addScaledVector(this.vel, dt);
      this.animate(dt);
      this.applyTransform();
      return;
    }
    if (this.state === 'cinematic') {
      this.animate(dt);
      this.applyTransform();
      return;
    }

    // energy & guard regen
    this.energy = clamp(this.energy + this.data.stats.regen * dt * (this.awakened ? 0.85 : 0.55), 0, 100);
    if (!this.awakened && this.hp > 0 && this.hp < this.maxHp * 0.3) {
      this.awakened = true;
      this.match.fx.text(new THREE.Vector3(this.pos.x, 2.3, this.pos.z), '¡DESPERTAR!', '#ffd166', 1.6);
      this.match.fx.ring(new THREE.Vector3(this.pos.x, 0.2, this.pos.z), '#ffcf6a', 4.2, 0.8, 'floor');
      this.match.fx.burst(new THREE.Vector3(this.pos.x, 1.1, this.pos.z), '#ffcf6a', 60, { speed: 5, up: 3, life: 1.1, grav: -1 });
      this.match.shake(0.4, 0.4); this.match.audio.powerup && this.match.audio.powerup();
      this.invuln = Math.max(this.invuln, 0.6);
    }
    if (this.awakened && !this.ko) {
      this.auraT += dt;
      if (this.mat) this.mat.emissive && this.mat.emissive.setRGB(0, 0, 0);
      if (Math.random() < dt * 26) {
        const a = Math.random() * Math.PI * 2, r = 0.45 + Math.random() * 0.25;
        this.match.fx.burst(new THREE.Vector3(this.pos.x + Math.cos(a) * r, 0.2 + Math.random() * 0.4, this.pos.z + Math.sin(a) * r), '#ffcf6a', 1, { speed: 0.4, up: 1.9, life: 0.7, grav: -1.2 });
      }
    }
    if (!this.blocking) this.guard = clamp(this.guard + dt * 12, 0, this.maxGuard);

    // input
    const frozen = this.status.freeze > 0 || this.hitstun > 0 || this.guardBroken > 0;
    let ix = input.x, iy = input.y;
    if (this.status.confuse > 0) { ix = -ix; iy = -iy; }
    this.blocking = !frozen && !this.attack && this.dashTime <= 0 && this.state !== 'dodge' && input.block && !this.airborne;

    if (!frozen && input.jump && !this.airborne && !this.attack && this.state !== 'dodge') {
      this.vy = 6.0; this.airborne = true; this.state = 'jump'; this.match.audio.jump();
      this.match.fx.dust(this.pos.clone(), 5);
    }
    if (!frozen && input.light) { if (!this.startLight()) this.bufferLight = 0.25; }
    if (!frozen && input.heavy) { if (!this.startHeavy()) this.bufferHeavy = 0.25; }
    if (!frozen && input.special && !this.attack) this.match.castSpecial(this, 0);
    if (!frozen && input.ultimate && !this.attack) this.match.castUltimate(this);
    if (!frozen && input.lock) {
      this.lockOn = !this.lockOn;
      this.match.toast(this.playerIndex, this.lockOn ? 'FIJACIÓN ACTIVA' : 'FIJACIÓN LIBRE');
      this.match.audio.ui();
    }
    if (!frozen && input.dodge && !this.attack && this.dodgeCharges >= 1 && this.dodgeTimer <= 0 && this.energy >= 10) {
      this.dodgeCharges -= 1; this.dodgeTimer = 0.5; this.energy -= 10;
      this.invuln = 0.44; this.counterReady = 0.34;
      this.state = 'dodge';
      const back = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
      const side = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
      const dir = (ix || iy) ? side.multiplyScalar(ix).add(back.multiplyScalar(iy)).normalize() : back;
      const from = this.pos.clone();
      this.match.spawnDodgeProp(this, from);
      // humo de sustitución + salto corto
      this.match.fx.burst(from.clone().setY(0.9), '#d9dde6', 26, { speed: 3.2, up: 1.4, life: 0.7, grav: -0.6 });
      this.match.fx.ring(from.clone().setY(0.3), '#e8ecf4', 1.6, 0.4, 'floor');
      this.pos.addScaledVector(dir, 1.15);
      this.vel.copy(dir.multiplyScalar(4));
      this.match.audio.whoosh();
      this.match.ui.toast(this.playerIndex, '¡SUSTITUCIÓN!');
    }
    if (!frozen && input.dash && !this.attack && this.dashCd <= 0 && opp) {
      this.dashCd = 0.85; this.dashTime = this.airborne ? 0.32 : 0.24; this.invuln = 0.18;
      const d = new THREE.Vector3().subVectors(opp.pos, this.pos);
      const chase = this.airborne || opp.airborne;
      if (!chase) d.y = 0;
      const dist = d.length();
      if (dist > 0.01) d.normalize();
      this.dashDir = d;
      if (chase) { this.airborne = true; this.vy = Math.max(0, d.y * 11); this.state = 'dash'; }
      this.state = 'dash';
      this.match.audio.whoosh();
      this.match.fx.ring(new THREE.Vector3(this.pos.x, 0.9, this.pos.z), '#8fe8ff', 1.2, 0.35);
    }

    // movement
    let speed = this.data.stats.speed * (this.status.slow > 0 ? 0.55 : 1) * (this.awakened ? 1.14 : 1);
    if (this.blocking) speed *= 0.25;
    if (this.status.freeze > 0) speed = 0;
    if (this.attack) speed *= 0.12;
    if (this.hitstun > 0) speed *= 0.2;
    const fx = -Math.sin(camYaw), fz = -Math.cos(camYaw);
    const rx = Math.cos(camYaw), rz = -Math.sin(camYaw);
    const wish = new THREE.Vector3(rx * ix + fx * -iy, 0, rz * ix + fz * -iy);
    if (wish.lengthSq() > 1) wish.normalize();
    if (this.magnetT > 0) {
      this.magnetT -= dt;
      const ms = this.magnetSpeed || 8.5;
      this.vel.x = this.magnetDir.x * ms;
      this.vel.z = this.magnetDir.z * ms;
      if (Math.random() < dt * 30) this.match.fx.dust(new THREE.Vector3(this.pos.x, 0.05, this.pos.z), 1);
    }
    if (this.dashTime > 0) {
      this.dashTime -= dt;
      this.vel.copy(this.dashDir).multiplyScalar(this.airborne ? 17 : 20);
      if (this.airborne) this.vy *= 0.72;
      this.match.fx.burst(new THREE.Vector3(this.pos.x, 1, this.pos.z), '#8fe8ff', 3, { speed: 1, up: 0.4, life: 0.3, grav: 0 });
      if (this.dashTime <= 0) this.state = 'idle';
    } else if (this.state === 'dodge' && this.stateT < 0.3) {
      this.vel.multiplyScalar(0.88);
    } else {
      const targetV = wish.multiplyScalar(speed);
      this.vel.x += (targetV.x - this.vel.x) * damp(12, dt);
      this.vel.z += (targetV.z - this.vel.z) * damp(12, dt);
      if (wish.lengthSq() > 0.01 && !this.attack && !this.blocking && !this.lockOn) this.targetYaw = Math.atan2(wish.x, wish.z);
      if (this.state === 'dodge' && this.stateT > 0.3) this.state = 'idle';
    }
    this.pos.addScaledVector(this.vel, dt);

    // jump physics
    if (this.airborne) {
      this.vy -= 17 * dt;
      this.pos.y += this.vy * dt;
      if (this.pos.y <= 0) {
        this.pos.y = 0; this.airborne = false; this.vy = 0;
        if (this.state === 'jump') this.state = 'idle';
        this.match.fx.dust(this.pos.clone(), 7);
        this.match.audio.land();
      }
    }

    // attack timeline
    if (this.attack) {
      this.attack.t += dt;
      if (this.attack.kind === 'light' && this.bufferLight > 0 && this.attack.t > this.attack.move.dur * 0.55 && this.comboStep < 4) {
        this.bufferLight = 0;
        const prev = this.attack.move;
        this.attack = { kind: 'light', move: LIGHTS[this.comboStep], t: 0, hitDone: false, step: this.comboStep };
        this.comboStep = (this.comboStep + 1) % 4;
        this.match.audio.whoosh();
      } else if (this.attack.t >= this.attack.move.dur) {
        this.attack = null;
        this.state = 'idle';
        if (this.bufferLight > 0) { this.bufferLight = 0; this.startLight(); }
        else if (this.bufferHeavy > 0) { this.bufferHeavy = 0; this.startHeavy(); }
      }
    }
    if (this.bufferLight > 0) this.bufferLight -= dt;
    if (this.bufferHeavy > 0) this.bufferHeavy -= dt;

    // facing
    if (this.attack || this.dashTime > 0) this.faceOpponent(opp, dt, true);
    else this.faceOpponent(opp, dt);

    // clamp to arena
    this.match.clampToArena(this.pos);
    this.match.pushOutProps(this);
    if (opp) {
      const d = this.pos.clone().sub(opp.pos); d.y = 0;
      const dl = d.length();
      if (dl > 0.001 && dl < 0.95) { d.normalize(); this.pos.addScaledVector(d, (0.95 - dl) * 0.5); }
    }
    if (!this.attack && !this.airborne && this.state !== 'dodge' && this.state !== 'dash') {
      this.state = this.blocking ? 'block' : (this.vel.lengthSq() > 1.2 ? 'run' : (this.vel.lengthSq() > 0.08 ? 'walk' : 'idle'));
    }
    this.animate(dt);
    this.applyTransform();
  }

  // ------------------------------------------------------- POSES
  setB(q, name, x, y, z, w = 1) {
    if (!this.bones[name]) return;
    const e = new THREE.Euler(x, y, z);
    const t = new THREE.Quaternion().setFromEuler(e);
    if (w >= 1) q[name] = t; else q[name] = q[name].clone().slerp(t, w);
  }

  animate(dt) {
    if (!this.bones.hips) { this.animateSprite(dt); return; }
    const q = {};
    for (const n in this.bones) q[n] = new THREE.Quaternion();
    const t = this.animT;
    const moving = this.state === 'walk' || this.state === 'run';
    const spd = this.vel.length();
    const phase = t * (this.state === 'run' ? 9 : 6);
    const breath = Math.sin(t * 2.2) * 0.02;

    // idle base
    this.setB(q, 'spine', 0.03 + breath, 0, 0);
    this.setB(q, 'chest', 0.02, 0.12, 0);
    this.setB(q, 'head', -0.02, -0.08, 0);
    this.setB(q, 'upperArmL', -0.28, 0.10, -0.34);
    this.setB(q, 'foreArmL', -1.95, 0, 0);
    this.setB(q, 'upperArmR', -0.22, -0.10, 0.34);
    this.setB(q, 'foreArmR', -2.05, 0, 0);
    this.setB(q, 'thighL', -0.22, 0, 0.05);
    this.setB(q, 'shinL', 0.30, 0, 0);
    this.setB(q, 'footL', -0.06, 0, 0);
    this.setB(q, 'thighR', 0.16, 0, -0.05);
    this.setB(q, 'shinR', 0.12, 0, 0);
    this.setB(q, 'footR', -0.04, 0, 0);
    this.setB(q, 'hair', Math.sin(t * 2) * 0.02, 0, 0);

    // Guardia neutral calibrada para el eje de hombros del rig de MANU.
    if (this.data.model3d) {
      this.setB(q, 'upperArmL', 0.10, 0, -0.65);
      this.setB(q, 'foreArmL', -1.20, 0, 0);
      this.setB(q, 'upperArmR', 0.10, 0, 0.65);
      this.setB(q, 'foreArmR', -1.20, 0, 0);
    }

    if (moving) {
      const amp = this.state === 'run' ? 0.85 : 0.5;
      this.setB(q, 'thighL', -Math.sin(phase) * amp, 0, 0.04);
      this.setB(q, 'thighR', Math.sin(phase) * amp, 0, -0.04);
      this.setB(q, 'shinL', Math.max(0, Math.sin(phase)) * 0.9, 0, 0);
      this.setB(q, 'shinR', Math.max(0, -Math.sin(phase)) * 0.9, 0, 0);
      this.setB(q, 'upperArmL', Math.sin(phase) * 0.55 - 0.25, 0, 0.25);
      this.setB(q, 'upperArmR', -Math.sin(phase) * 0.55 - 0.25, 0, -0.25);
      this.setB(q, 'foreArmL', -0.9, 0, 0); this.setB(q, 'foreArmR', -0.9, 0, 0);
      const lean = this.state === 'run' ? 0.24 : 0.12;
      this.setB(q, 'spine', lean, 0, 0); this.setB(q, 'chest', lean * 0.5, 0.18, 0);
      this.setB(q, 'hips', 0, Math.sin(phase) * 0.10, Math.sin(phase) * 0.04);
      this.setB(q, 'head', -lean * 0.7, -0.10, 0);
    }
    if (this.airborne) {
      this.setB(q, 'thighL', -0.75, 0, 0.05); this.setB(q, 'shinL', 1.15, 0, 0);
      this.setB(q, 'thighR', -0.25, 0, -0.05); this.setB(q, 'shinR', 0.55, 0, 0);
      this.setB(q, 'upperArmL', -0.4, 0, 0.7); this.setB(q, 'upperArmR', -0.4, 0, -0.7);
      this.setB(q, 'foreArmL', -0.8, 0, 0); this.setB(q, 'foreArmR', -0.8, 0, 0);
    }
    if (this.blocking) {
      this.setB(q, 'upperArmL', -0.75, 0, -0.85); this.setB(q, 'foreArmL', -2.3, 0, 0);
      this.setB(q, 'upperArmR', -0.75, 0, 0.85); this.setB(q, 'foreArmR', -2.3, 0, 0);
      this.setB(q, 'chest', 0.12, 0.05, 0); this.setB(q, 'spine', 0.12, 0, 0);
      this.setB(q, 'thighL', -0.3, 0, 0.08); this.setB(q, 'thighR', 0.2, 0, -0.08);
      this.setB(q, 'shinL', 0.5, 0, 0); this.setB(q, 'shinR', 0.3, 0, 0);
    }
    if (this.guardBroken > 0) {
      this.setB(q, 'upperArmL', -0.1, 0, 0.9); this.setB(q, 'upperArmR', -0.1, 0, -0.9);
      this.setB(q, 'foreArmL', -0.4, 0, 0); this.setB(q, 'foreArmR', -0.4, 0, 0);
      this.setB(q, 'spine', -0.15, 0, 0.1); this.setB(q, 'head', -0.25, 0, 0);
    }
    if (this.hitstun > 0) {
      this.setB(q, 'spine', -0.28, 0.1, 0); this.setB(q, 'chest', -0.22, 0.15, 0);
      this.setB(q, 'head', -0.35, 0.2, 0);
      this.setB(q, 'upperArmL', 0.3, 0, 0.6); this.setB(q, 'upperArmR', 0.4, 0, -0.6);
    }
    if (this.dashTime > 0) {
      this.setB(q, 'spine', 0.35, 0, 0); this.setB(q, 'chest', 0.2, 0, 0);
      this.setB(q, 'upperArmL', 0.6, 0, 0.9); this.setB(q, 'upperArmR', 0.6, 0, -0.9);
      this.setB(q, 'thighL', 0.5, 0, 0); this.setB(q, 'thighR', -0.3, 0, 0);
    }
    if (this.state === 'dodge') {
      this.setB(q, 'spine', -0.3, 0, 0.2); this.setB(q, 'hips', 0, 0, 0.2);
      this.setB(q, 'upperArmL', -0.9, 0, 0.6); this.setB(q, 'upperArmR', -0.9, 0, -0.6);
      this.setB(q, 'thighL', -0.5, 0, 0); this.setB(q, 'thighR', 0.3, 0, 0);
    }

    if (this.state === 'victory') this.victoryPose(q);
    if (this.attack) this.attackPose(q, this.attack);
    if (this.ko) this.koPose(q);
    if (this.match && this.match.cinematic && this.match.cinematic.target === this) {
      this.setB(q, 'spine', -0.18, 0, 0.05); this.setB(q, 'chest', -0.15, 0.1, 0);
      this.setB(q, 'head', -0.12, 0.15, 0);
      this.setB(q, 'upperArmL', -0.9, 0, -0.7); this.setB(q, 'foreArmL', -2.3, 0, 0);
      this.setB(q, 'upperArmR', -0.9, 0, 0.7); this.setB(q, 'foreArmR', -2.3, 0, 0);
      this.setB(q, 'thighL', -0.15, 0, 0.12); this.setB(q, 'thighR', 0.1, 0, -0.12);
    }
    if (this.match && this.match.cinematic && this.match.cinematic.fighter === this) this.ultimatePose(q, this.match.cinematic);

    // inercia secundaria: pelo y ropa responden al movimiento
    const fwdSp = this.vel.x * Math.sin(this.yaw) + this.vel.z * Math.cos(this.yaw);
    const lag = clamp(-fwdSp * 0.05 - this.vy * 0.025, -0.38, 0.30);
    if (this.hairGroup) {
      const target = lag + Math.sin(t * 3.1) * 0.016;
      this.hairGroup.rotation.x += (target - this.hairGroup.rotation.x) * damp(10, dt);
      this.hairGroup.rotation.z += (-this.vel.x * Math.cos(this.yaw) * 0.02 - this.hairGroup.rotation.z) * damp(8, dt);
    }
    if (this.coat) {
      for (const m of this.coat) {
        const base = m.userData.rx || 0;
        m.rotation.x += (base + lag * 0.85 - m.rotation.x) * damp(11, dt);
      }
    }

    const k = this.attack || this.ko ? damp(26, dt) : damp(16, dt);
    for (const n in q) {
      const b = this.bones[n];
      if (!b) continue;
      if (n === 'root') continue;
      const base = this.baseBoneQuaternions && this.baseBoneQuaternions[n];
      const target = base ? base.clone().multiply(q[n]) : q[n];
      b.quaternion.slerp(target, k);
    }
  }

  animateSprite(dt) {
    if (!this.sprite) return;
    const t = this.animT;
    const base = this.spriteBase;
    let sx = 1, sy = 1, rz = 0, lift = 0;
    const moving = this.state === 'walk' || this.state === 'run';
    const phase = t * (this.state === 'run' ? 10 : 7);
    const pulse = Math.sin(t * 2.15);
    if (this.state === 'idle') { sy += pulse * 0.018; lift = Math.max(0, pulse) * 0.018; }
    if (moving) {
      const stride = Math.abs(Math.sin(phase));
      sx += (stride - 0.5) * 0.035;
      sy -= (stride - 0.5) * 0.045;
      lift = stride * 0.025;
      rz = Math.sin(phase) * (this.state === 'run' ? 0.035 : 0.02);
    }
    if (this.airborne || this.state === 'jump') { sy += 0.045; sx -= 0.035; rz = Math.sin(t * 5) * 0.035; lift = 0.08; }
    if (this.blocking) { sx *= 0.94; sy *= 1.035; rz = this.playerIndex ? -0.025 : 0.025; }
    if (this.attack) {
      const p = clamp(this.attack.t / Math.max(0.01, this.attack.move.dur), 0, 1);
      const hit = Math.sin(Math.min(1, p * 1.8) * Math.PI);
      sx += hit * 0.10; sy -= hit * 0.075; rz += (this.playerIndex ? -1 : 1) * hit * 0.055;
      lift += hit * 0.025;
    }
    if (this.hitstun > 0 || this.guardBroken > 0) { sx *= 0.93; sy *= 1.055; rz = (this.playerIndex ? -1 : 1) * 0.10; }
    if (this.dashTime > 0) { sx *= 1.10; sy *= 0.91; rz = (this.playerIndex ? -1 : 1) * 0.07; }
    if (this.ko) { const p = clamp(this.koT / 0.7, 0, 1); sx = 1 + p * 0.12; sy = 1 - p * 0.20; rz = (this.playerIndex ? -1 : 1) * p * 0.95; lift = 0; }
    if (this.match?.cinematic?.target === this) { sx *= 0.96; sy *= 1.04; rz = (this.playerIndex ? -1 : 1) * 0.10; }
    // Amortigua entradas/salidas de bloqueo, daño y ataque; las ventanas de
    // impacto y el movimiento del juego siguen usando sus tiempos originales.
    const pose = this.spritePose;
    const ease = damp(this.attack || this.ko ? 24 : 14, dt);
    pose.sx += (sx - pose.sx) * ease; pose.sy += (sy - pose.sy) * ease;
    pose.rz += (rz - pose.rz) * ease; pose.lift += (lift - pose.lift) * ease;
    this.sprite.scale.set(pose.sx, pose.sy, 1);
    this.sprite.position.y = pose.lift;
    this.sprite.rotation.z = pose.rz;
    this.spriteGlow.scale.set(pose.sx * 1.018, pose.sy * 1.018, 1);
    this.spriteGlow.position.y = pose.lift;
    this.spriteGlow.rotation.z = pose.rz;
    this.spriteLight.position.y = base.height * 0.46 + pose.lift;
    this.spriteLight.intensity = this.awakened ? 0.62 : 0.34;
    this.spriteMat.opacity = this.hitFlash > 0 ? 0.78 : 1;
    this.spriteGlowMat.opacity = this.awakened ? 0.13 : 0.075;
  }

  attackPose(q, a) {
    const f = clamp(a.t / a.move.dur, 0, 1);
    // anticipación (wind-up) → golpe (hit) → recuperación
    const wind = f < 0.22 ? f / 0.22 : Math.max(0, 1 - (f - 0.22) / 0.12);
    const hit = f < 0.24 ? 0 : f < 0.40 ? (f - 0.24) / 0.16 : f < 0.58 ? 1 : Math.max(0, 1 - (f - 0.58) / 0.34);
    const w = hit * hit * (3 - 2 * hit); // suavizado del impacto
    const wd = wind * wind * (3 - 2 * wind);
    const step = a.step || 0;
    const rightSide = a.kind === 'heavy' || step === 0 || step === 2;

    if (wd > 0.01) {
      const sgn = rightSide ? 1 : -1;
      this.setB(q, 'hips', 0.02, -0.16 * wd * sgn, 0.03 * wd * sgn);
      this.setB(q, 'spine', -0.07 * wd, -0.16 * wd * sgn, 0);
      this.setB(q, 'chest', -0.05 * wd, -0.26 * wd * sgn, 0);
      this.setB(q, 'head', 0.04 * wd, 0.10 * wd * sgn, 0);
      if (a.kind === 'light' && step === 3) {
        this.setB(q, 'thighR', 0.34 * wd, 0, 0); this.setB(q, 'shinR', 0.55 * wd, 0, 0);
      } else if (rightSide) {
        this.setB(q, 'upperArmR', -0.75 - 0.30 * wd, 0, 0.34 * wd);
        this.setB(q, 'foreArmR', -2.15, 0, 0);
      } else {
        this.setB(q, 'upperArmL', -0.75 - 0.30 * wd, 0, -0.34 * wd);
        this.setB(q, 'foreArmL', -2.15, 0, 0);
      }
    }

    if (a.kind === 'light') {
      if (step === 0) {
        this.setB(q, 'chest', 0.02, 0.30 + w * 0.55, 0);
        this.setB(q, 'hips', 0, w * 0.18, 0);
        this.setB(q, 'upperArmR', -0.55 - w * 1.45, 0, 0.16);
        this.setB(q, 'foreArmR', -1.9 + w * 1.8, 0, 0);
        this.setB(q, 'upperArmL', -0.6, 0, -0.45); this.setB(q, 'foreArmL', -1.9, 0, 0);
      } else if (step === 1) {
        this.setB(q, 'chest', 0.02, -0.30 - w * 0.55, 0);
        this.setB(q, 'hips', 0, -w * 0.18, 0);
        this.setB(q, 'upperArmL', -0.45 - w * 1.2, 0, -0.35 - w * 0.35);
        this.setB(q, 'foreArmL', -1.9 + w * 1.7, 0, 0);
        this.setB(q, 'upperArmR', -0.6, 0, 0.45); this.setB(q, 'foreArmR', -1.9, 0, 0);
      } else if (step === 2) {
        this.setB(q, 'spine', -0.10 - w * 0.12, 0, 0);
        this.setB(q, 'chest', -0.15 - w * 0.18, 0.18, 0);
        this.setB(q, 'upperArmR', -0.3 - w * 1.95, 0, 0.15);
        this.setB(q, 'foreArmR', -2.0 + w * 1.55, 0, 0);
        this.setB(q, 'upperArmL', -0.6, 0, -0.45); this.setB(q, 'foreArmL', -1.9, 0, 0);
      } else {
        // patada ascendente = lanzamiento
        this.setB(q, 'hips', -0.12 * w, w * 0.95, 0);
        this.setB(q, 'chest', -0.10 * w, -w * 0.55, 0);
        this.setB(q, 'thighR', -0.2 - w * 1.75, 0, 0);
        this.setB(q, 'shinR', 0.2 + w * 0.25, 0, 0);
        this.setB(q, 'thighL', 0.2, 0, 0);
        this.setB(q, 'upperArmL', -0.4, 0, -0.95); this.setB(q, 'upperArmR', -0.4, 0, 0.95);
        this.setB(q, 'foreArmL', -0.9, 0, 0); this.setB(q, 'foreArmR', -0.9, 0, 0);
      }
    } else if (a.kind === 'heavy') {
      this.setB(q, 'spine', -0.15 - w * 0.30, 0, 0);
      this.setB(q, 'chest', -0.1 - w * 0.38, 0.10, 0);
      this.setB(q, 'hips', -0.05 * w, 0, 0);
      this.setB(q, 'upperArmR', -0.4 - w * 2.05, 0, -0.1);
      this.setB(q, 'foreArmR', -1.4 + w * 1.25, 0, 0);
      this.setB(q, 'upperArmL', -0.5 - w * 0.85, 0, 0.6);
      this.setB(q, 'foreArmL', -1.2, 0, 0);
      this.setB(q, 'thighL', -0.3, 0, 0); this.setB(q, 'thighR', 0.25, 0, 0);
    } else if (a.kind === 'special') {
      const type = a.move.t;
      if (type === 'projectile' || type === 'beam') {
        this.setB(q, 'chest', 0, 0.4 + w * 0.35, 0);
        this.setB(q, 'upperArmR', 0.35 - w * 1.85, 0, 0.15);
        this.setB(q, 'foreArmR', -1.7 + w * 1.55, 0, 0);
        this.setB(q, 'upperArmL', -0.5 - w * 0.6, 0, -0.45);
        this.setB(q, 'foreArmL', -1.6 + w * 0.8, 0, 0);
      } else if (type === 'aoe' || type === 'summon') {
        this.setB(q, 'spine', -0.1, 0, 0);
        this.setB(q, 'upperArmL', -1.0 - w * 0.6, 0, 0.9 + w * 0.4);
        this.setB(q, 'upperArmR', -1.0 - w * 0.6, 0, -0.9 - w * 0.4);
        this.setB(q, 'foreArmL', -0.8, 0, 0); this.setB(q, 'foreArmR', -0.8, 0, 0);
        this.setB(q, 'thighL', -0.3, 0, 0.1); this.setB(q, 'thighR', 0.25, 0, -0.1);
        this.setB(q, 'shinL', 0.4, 0, 0); this.setB(q, 'shinR', 0.3, 0, 0);
      } else if (type === 'buff') {
        this.setB(q, 'spine', -0.2, 0, 0);
        this.setB(q, 'upperArmL', -0.6, 0, 1.0); this.setB(q, 'upperArmR', -0.6, 0, -1.0);
        this.setB(q, 'foreArmL', -2.0, 0, 0); this.setB(q, 'foreArmR', -2.0, 0, 0);
      } else {
        this.setB(q, 'chest', 0, -0.4, 0);
        this.setB(q, 'upperArmR', -1.5, 0, -0.2); this.setB(q, 'foreArmR', -0.2, 0, 0);
      }
    }
    if (a.kind === 'light' && step === 3) this.setB(q, 'upperArmL', -0.3, 0, 0.9);
  }

  koPose(q) {
    const f = clamp(this.koT / 0.7, 0, 1);
    this.setB(q, 'hips', -1.4 * f, 0.2 * f, 0.1 * f);
    this.setB(q, 'spine', 0.25 * f, 0, 0);
    this.setB(q, 'chest', 0.2 * f, 0, 0);
    this.setB(q, 'head', -0.3 * f, 0.3 * f, 0);
    this.setB(q, 'upperArmL', 0.4 * f, 0, 1.0); this.setB(q, 'upperArmR', 0.5 * f, 0, -1.0);
    this.setB(q, 'foreArmL', -0.4, 0, 0); this.setB(q, 'foreArmR', -0.5, 0, 0);
    this.setB(q, 'thighL', -0.5 * f, 0, 0.2); this.setB(q, 'thighR', -0.2 * f, 0, -0.2);
  }

  // Variantes de desenlace por personaje; la mezcla usa el slerp ya existente.
  victoryPose(q) {
    const sway = Math.sin((this.victoryT || 0) * 2.1) * 0.035;
    const pose = this.data.victory || 'flex';
    this.setB(q, 'spine', -0.04 + sway, 0, 0);
    this.setB(q, 'chest', -0.02, sway, 0);
    if (pose === 'adjustGlasses' || pose === 'think') {
      this.setB(q, 'upperArmR', -1.20, 0, 0.35); this.setB(q, 'foreArmR', -1.65, 0, 0);
      this.setB(q, 'upperArmL', -0.30, 0, -0.45); this.setB(q, 'foreArmL', -1.55, 0, 0);
      if (pose === 'think') this.setB(q, 'head', -0.08, -0.16, 0);
    } else if (pose === 'armsCrossed') {
      this.setB(q, 'upperArmL', -0.92, 0, -0.72); this.setB(q, 'foreArmL', -1.85, 0, 0.18);
      this.setB(q, 'upperArmR', -0.92, 0, 0.72); this.setB(q, 'foreArmR', -1.85, 0, -0.18);
    } else if (pose === 'raiseFist' || pose === 'cross') {
      this.setB(q, 'upperArmR', pose === 'cross' ? -0.75 : -2.30, 0, 0.50);
      this.setB(q, 'foreArmR', pose === 'cross' ? -0.75 : -0.65, 0, 0);
      this.setB(q, 'upperArmL', -0.72, 0, -0.68); this.setB(q, 'foreArmL', -1.65, 0, 0);
    } else if (pose === 'hips') {
      this.setB(q, 'upperArmL', -0.25, 0, -1.02); this.setB(q, 'foreArmL', -1.35, 0, 0);
      this.setB(q, 'upperArmR', -0.25, 0, 1.02); this.setB(q, 'foreArmR', -1.35, 0, 0);
    } else if (pose === 'pose') {
      this.setB(q, 'upperArmL', -0.48, 0, -1.05); this.setB(q, 'foreArmL', -1.25, 0, 0);
      this.setB(q, 'upperArmR', -0.75, 0, 0.52); this.setB(q, 'foreArmR', -1.65, 0, 0);
    } else {
      this.setB(q, 'upperArmL', -0.70, 0, -0.80); this.setB(q, 'foreArmL', -1.95, 0, 0);
      this.setB(q, 'upperArmR', -0.70, 0, 0.80); this.setB(q, 'foreArmR', -1.95, 0, 0);
    }
  }

  ultimatePose(q, cine) {
    const f = cine.t / cine.dur;
    this.setB(q, 'spine', -0.25, 0, 0);
    this.setB(q, 'chest', -0.2, 0.3, 0);
    this.setB(q, 'upperArmR', -1.8, 0, -0.4);
    this.setB(q, 'foreArmR', -0.3, 0, 0);
    this.setB(q, 'upperArmL', -0.8, 0, 0.7);
    this.setB(q, 'thighL', -0.4, 0, 0.1); this.setB(q, 'thighR', 0.3, 0, -0.1);
    this.setB(q, 'head', -0.1, -0.2, 0);
  }

  takeHit(dmg, opt = {}) {
    if (this.ko) return 0;
    if (this.invuln > 0) {
      this.match.fx.text(new THREE.Vector3(this.pos.x, 1.9, this.pos.z), '¡ESQUIVA!', '#8fe8ff', 0.8);
      return 0;
    }
    let final = dmg * (1 / this.data.stats.defense);
    // La vibración pertenece al mando del defensor: se dispara para cada
    // impacto confirmado, también si el golpe fue bloqueado.
    const rumbleStrength = opt.heavy || opt.unblockable ? 0.9 : Math.max(0.3, Math.min(0.72, final / 120));
    this.match.input?.rumble(this.playerIndex, rumbleStrength, opt.heavy || opt.unblockable ? 135 : 85);
    const from = opt.from ? new THREE.Vector3(opt.from.pos.x, 0, opt.from.pos.z) : null;
    const to = new THREE.Vector3(this.pos.x, 0, this.pos.z);
    let facingAttacker = true;
    if (from) {
      const dir = from.clone().sub(to).normalize();
      const front = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
      facingAttacker = dir.dot(front) > 0.1;
    }
    if (this.blocking && facingAttacker && !opt.unblockable) {
      final *= 0.16;
      this.guard -= (opt.guard || 10);
      this.match.audio.block();
      this.match.fx.burst(new THREE.Vector3(this.pos.x, 1.3, this.pos.z), '#9fe8ff', 8, { speed: 2.5, up: 1, life: 0.3, grav: 2 });
      this.match.fx.ring(new THREE.Vector3(this.pos.x, 1.3, this.pos.z), '#8fe8ff', 1.2, 0.25);
      this.match.hitstop = Math.max(this.match.hitstop, 0.04);
      if (this.guard <= 0) {
        this.guard = 55; this.guardBroken = 1.3; this.hitstun = 1.3;
        this.match.fx.text(new THREE.Vector3(this.pos.x, 2.1, this.pos.z), '¡GUARDIA ROTA!', '#ff5a3c', 1.2);
        this.match.audio.hit(1.6);
        this.match.shake(0.35, 0.25);
      }
      this.hp -= final;
    } else {
      if (this.defBuffT > 0) final *= 0.5;
      this.hp -= final;
      this.hitstun = opt.stun ?? 0.28;
      this.blocking = false;
      this.hitFlash = 0.12;
      if (from) {
        const kb = from.clone().sub(to).normalize().multiplyScalar(-(opt.kb ?? 2));
        this.vel.add(kb);
      }
      if (opt.status) {
        const st = opt.status;
        if (st === 'random') {
          const opts = ['burn', 'freeze', 'confuse', 'blind', 'slow'];
          this.status[opts[Math.floor(Math.random() * opts.length)]] = 2.5;
        } else if (this.status[st] !== undefined) this.status[st] = opt.dur || 2.5;
      }
      this.match.audio.hit(opt.heavy ? 1.7 : 0.9);
      this.match.fx.burst(new THREE.Vector3(this.pos.x, 1.25, this.pos.z), opt.color || '#ffd166', opt.heavy ? 22 : 12, { speed: 4, up: 1.6, life: 0.45, grav: 8 });
      this.match.fx.slash(new THREE.Vector3(this.pos.x, 1.25, this.pos.z), opt.color || '#fff2c2', Math.random() * 3, 2.2);
      this.match.fx.text(new THREE.Vector3(this.pos.x + 0.3, 2.0, this.pos.z), String(Math.round(final)), opt.heavy ? '#ff5a3c' : '#ffd166', 1);
    }
    if (this.hp <= 0) { this.hp = 0; this.knockout(); }
    return final;
  }

  knockout() {
    if (this.ko) return;
    this.ko = true; this.koT = 0; this.attack = null; this.blocking = false;
    // Un KO siempre termina sobre el suelo: conserva la pose de derrota, no la altura del launcher.
    this.pos.y = 0; this.vy = 0; this.airborne = false;
    this.dashTime = 0; this.magnetT = 0;
    this.vel.set(0, 0, 0);
    this.state = 'ko';
    this.match.onKO(this);
  }

  heal(v) { this.hp = Math.min(this.maxHp, this.hp + v); }
  addEnergy(v) { this.energy = clamp(this.energy + v, 0, 100); }

  getActiveHit() {
    if (!this.attack || this.attack.hitDone) return null;
    const a = this.attack, m = a.move;
    if (a.t >= m.act && a.t <= m.act + 0.1) return m;
    return null;
  }
  consumeHit() { if (this.attack) this.attack.hitDone = true; }

  dispose() {
    this.match.scene.remove(this.model);
    this.match.scene.remove(this.shadow);
    if (this.proceduralCleanup) this.proceduralCleanup();
    else {
      if (this.body) this.body.geometry.dispose();
      if (this.mat) this.mat.dispose();
    }
    if (this.shadow) { this.shadow.geometry.dispose(); this.shadow.material.dispose(); }
    if (this.outline) this.outline.material.dispose();
    if (this.spriteMat) this.spriteMat.dispose();
    if (this.spriteGlowMat) this.spriteGlowMat.dispose();
    if (this.spriteGeometry) this.spriteGeometry.dispose();
  }
}
