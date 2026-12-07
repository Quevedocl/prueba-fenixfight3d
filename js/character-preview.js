import * as THREE from './vendor/three.module.js';
import { clone as skClone } from './vendor/SkeletonUtils.js';
import { buildProceduralCharacter, withPaletteVariant } from './procedural-character.js';

/** Mini-render 3D reutilizable: sólo se ejecuta al cambiar una selección y guarda el resultado en caché. */
export class CharacterPreviewRenderer {
  constructor(renderer) {
    this.renderer = renderer;
    this.width = 256; this.height = 320;
    this.liveWidth = 384; this.liveHeight = 512;
    this.liveTarget = new THREE.WebGLRenderTarget(this.liveWidth, this.liveHeight, { depthBuffer: true, stencilBuffer: false, samples: 0 });
    this.liveTarget.texture.colorSpace = THREE.SRGBColorSpace;
    this.live = [0, 1].map(i => {
      const image = document.getElementById(`p${i + 1}-img`);
      const canvas = document.createElement('canvas'); canvas.width = this.liveWidth; canvas.height = this.liveHeight;
      canvas.className = 'live-3d-preview'; canvas.setAttribute('aria-label', `Previsualización 3D animada jugador ${i + 1}`);
      image?.parentElement?.appendChild(canvas);
      return { canvas, ctx: canvas.getContext('2d', { alpha: true }), image, slot: null };
    });
    this.livePixels = new Uint8Array(this.liveWidth * this.liveHeight * 4);
    this.liveImageData = this.live.map(s => s.ctx.createImageData(this.liveWidth, this.liveHeight));
    this.liveElapsed = 0; this.liveRenderAccum = 0;
    this.target = new THREE.WebGLRenderTarget(this.width, this.height, {
      depthBuffer: true, stencilBuffer: false, samples: 0
    });
    this.target.texture.colorSpace = THREE.SRGBColorSpace;
    this.scene = new THREE.Scene();
    this.scene.background = null;
    this.scene.add(new THREE.HemisphereLight(0xfff0da, 0x202b41, 1.75));
    const key = new THREE.DirectionalLight(0xfff0de, 2.15); key.position.set(-3, 6, 5); this.scene.add(key);
    const fill = new THREE.DirectionalLight(0x9acbff, 1.05); fill.position.set(4, 2, 4); this.scene.add(fill);
    const rim = new THREE.DirectionalLight(0xff9b57, 1.35); rim.position.set(0, 4, -4); this.scene.add(rim);
    this.camera = new THREE.OrthographicCamera(-1.18, 1.18, 1.48, -1.48, 0.1, 30);
    this.camera.position.set(0.10, 1.38, 6.4); this.camera.lookAt(0, 1.30, 0);
    this.cache = new Map();
    this.canvas = document.createElement('canvas'); this.canvas.width = this.width; this.canvas.height = this.height;
    this.ctx = this.canvas.getContext('2d', { alpha: true, willReadFrequently: true });
    this.pixels = new Uint8Array(this.width * this.height * 4);
  }

  render(data, variant = 0) {
    if (!data) return '';
    const visual = variant && !data.fenixVariant ? withPaletteVariant(data, variant) : data;
    const paletteKey = Object.keys(visual.palette || {}).sort().map(k => `${k}=${visual.palette[k]}`).join('|');
    const key = `${visual.id}:${visual.fenixVariant || 0}:${paletteKey}:${visual.hair}:${visual.accessory}:${visual.outfit}`;
    if (this.cache.has(key)) return this.cache.get(key);

    const built = buildProceduralCharacter(visual);
    const root = built.root;
    // Pose de guardia neutra; usa exactamente el mismo rig/piezas que en combate.
    const pose = (name, x, y, z) => { if (built.bones[name]) built.bones[name].rotation.set(x, y, z); };
    pose('spine', .03, 0, 0); pose('chest', .02, .12, 0); pose('head', -.02, -.08, 0);
    pose('upperArmL', -.28, .10, -.34); pose('foreArmL', -1.95, 0, 0);
    pose('upperArmR', -.22, -.10, .34); pose('foreArmR', -2.05, 0, 0);
    pose('thighL', -.22, 0, .05); pose('shinL', .30, 0, 0);
    pose('thighR', .16, 0, -.05); pose('shinR', .12, 0, 0);

    root.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(root);
    const height = Math.max(2.35, bounds.max.y - bounds.min.y);
    root.position.y -= bounds.min.y;
    root.rotation.y = 0.10;
    root.updateMatrixWorld(true);
    const centerY = height * 0.51;
    const frustumHeight = Math.max(2.85, height * 1.17);
    const aspect = this.width / this.height;
    this.camera.top = frustumHeight * 0.5; this.camera.bottom = -frustumHeight * 0.5;
    this.camera.left = -frustumHeight * aspect * 0.5; this.camera.right = frustumHeight * aspect * 0.5;
    this.camera.position.set(.12, centerY + .08, 6.4); this.camera.lookAt(0, centerY, 0);
    this.camera.updateProjectionMatrix();
    this.scene.add(root);

    const r = this.renderer;
    const oldTarget = r.getRenderTarget();
    const oldColor = r.getClearColor(new THREE.Color()).clone();
    const oldAlpha = r.getClearAlpha();
    const oldAutoClear = r.autoClear;
    try {
      r.autoClear = true; r.setRenderTarget(this.target); r.setClearColor(0x000000, 0);
      r.clear(true, true, true); r.render(this.scene, this.camera);
      r.readRenderTargetPixels(this.target, 0, 0, this.width, this.height, this.pixels);
      const image = this.ctx.createImageData(this.width, this.height);
      const rowBytes = this.width * 4;
      for (let y = 0; y < this.height; y++) {
        const src = y * rowBytes, dst = (this.height - 1 - y) * rowBytes;
        image.data.set(this.pixels.subarray(src, src + rowBytes), dst);
      }
      this.ctx.putImageData(image, 0, 0);
      const url = this.canvas.toDataURL('image/png');
      this.cache.set(key, url);
      return url;
    } finally {
      r.setRenderTarget(oldTarget); r.setClearColor(oldColor, oldAlpha); r.autoClear = oldAutoClear;
      this.scene.remove(root); built.dispose();
    }
  }

  updateSelection(characters, dt = 1 / 60, variants = [0, 0]) {
    const visible = Array.isArray(characters) && characters.length === 2 && characters.every(Boolean);
    for (let i = 0; i < 2; i++) {
      const live = this.live[i];
      if (!live) continue;
      live.canvas.style.display = visible ? 'block' : 'none';
      if (live.image) live.image.style.visibility = visible ? 'hidden' : '';
    }
    if (!visible) { this.liveElapsed = 0; return; }
    this.liveElapsed += Math.min(dt, 0.05);
    this.liveRenderAccum += Math.min(dt, 0.05);
    // Previews sólo se actualizan en pantalla de selección; limita el coste del readback.
    if (this.liveRenderAccum < 1 / 12) return;
    const frameDt = this.liveRenderAccum; this.liveRenderAccum = 0;
    for (let i = 0; i < 2; i++) {
      const variant = variants[i] || 0;
      const visual = variant ? withPaletteVariant(characters[i], variant) : characters[i];
      const paletteKey = Object.keys(visual.palette || {}).sort().map(k => `${k}=${visual.palette[k]}`).join('|');
      const key = `${visual.id}:${visual.fenixVariant || 0}:${paletteKey}:${visual.hair}:${visual.accessory}:${visual.outfit}`;
      let slot = this.live[i].slot;
      if (!slot || slot.key !== key) {
        if (slot) { this.scene.remove(slot.root); slot.built.dispose(); }
        const built = visual.model3d && this.modelGLTF ? this.buildLiveCharacter(visual) : buildProceduralCharacter(visual);
        const root = built.root;
        if (!visual.model3d || !this.modelGLTF) root.scale.setScalar((visual.height || 1) * (visual.scale || 1));
        root.rotation.y = 0.10;
        root.updateMatrixWorld(true);
        const bounds = new THREE.Box3().setFromObject(root);
        root.position.y -= bounds.min.y;
        this.scene.add(root);
        slot = this.live[i].slot = { key, root, built, time: this.liveElapsed, height: bounds.max.y - bounds.min.y, baseY: root.position.y };
      }
      slot.time += frameDt;
      this.applyArmsCrossedPose(slot, frameDt);
      this.renderLiveSlot(i, slot);
    }
  }


  buildLiveCharacter(data) {
    const asset = skClone(this.modelGLTF.scene);
    asset.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(asset);
    const sourceHeight = Math.max(0.01, bounds.max.y - bounds.min.y);
    const targetHeight = 3.02 * (data.height || 1) * (data.scale || 1);
    const fitScale = targetHeight / sourceHeight;
    asset.scale.setScalar(fitScale); asset.position.y = -bounds.min.y * fitScale;
    // Fija el frontal del asset sin interferir con el yaw del root visual.
    asset.rotation.y = -Math.PI / 2;
    const root = new THREE.Group(); root.add(asset);
    const byName = {};
    root.traverse(o => { if (o.isBone) byName[o.name] = o; });
    const pick = (...names) => names.map(n => byName[n]).find(Boolean);
    const bones = {
      root: pick('Root'), hips: pick('Hip', 'Pelvis'), spine: pick('Waist', 'Spine01'),
      chest: pick('Spine02', 'Spine01'), head: pick('Head'),
      upperArmL: pick('L_Upperarm'), foreArmL: pick('L_Forearm'), upperArmR: pick('R_Upperarm'), foreArmR: pick('R_Forearm'),
      thighL: pick('L_Thigh'), thighR: pick('R_Thigh')
    };
    for (const k of Object.keys(bones)) if (!bones[k]) delete bones[k];
    const baseBoneQuaternions = Object.fromEntries(Object.entries(bones).map(([n, b]) => [n, b.quaternion.clone()]));
    return { root, bones, baseBoneQuaternions, isRigged: true, dispose() {} };
  }

  applyArmsCrossedPose(slot, dt) {
    const t = slot.time % 4.4;
    const ease = x => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
    let cross = t < 1.05 ? ease(t / 1.05) : t < 3.25 ? 1 : 1 - ease((t - 3.25) / 1.15);
    const bones = slot.built.bones;
    const riggedPose = slot.built.isRigged;
    const set = (name, open, closed) => {
      const bone = bones[name]; if (!bone) return;
      const a = new THREE.Quaternion().setFromEuler(new THREE.Euler(...open));
      const b = new THREE.Quaternion().setFromEuler(new THREE.Euler(...closed));
      const delta = a.slerp(b, cross);
      const base = slot.built.baseBoneQuaternions?.[name];
      bone.quaternion.slerp(base ? base.clone().multiply(delta) : delta, 1 - Math.exp(-12 * dt));
    };
    set('spine', [0.02, 0, 0], [0.01, 0, 0]);
    set('chest', [0.02, 0.10, 0], [0.01, 0.03, 0]);
    set('head', [-0.02, -0.08, 0], [-0.02, -0.04, 0]);
    if (riggedPose) {
      // Estos deltas, calibrados para el bind pose de MANU, llevan las manos al bíceps opuesto.
      set('upperArmL', [0.10, 0, -0.65], [1.42, -0.24, -1.18]);
      set('foreArmL', [-1.20, 0, 0], [0.61, -1.02, -0.57]);
      set('upperArmR', [0.10, 0, 0.65], [1.625, 0.268, 0.731]);
      set('foreArmR', [-1.20, 0, 0], [-0.696, 0.935, 1.905]);
    } else {
      set('upperArmL', [-0.45, 0.08, -0.34], [-0.72, 0, -1.03]);
      set('foreArmL', [-1.75, 0, 0], [-0.28, 0, 0.38]);
      set('upperArmR', [-0.45, -0.08, 0.34], [-0.72, 0, 1.03]);
      set('foreArmR', [-1.75, 0, 0], [-0.28, 0, -0.38]);
    }
    set('thighL', [-0.18, 0, 0.04], [-0.16, 0, 0.04]);
    set('thighR', [0.14, 0, -0.04], [0.14, 0, -0.04]);
    slot.root.position.y = slot.baseY + Math.sin(slot.time * 2.1) * 0.006;
    slot.root.updateMatrixWorld(true);
  }

  renderLiveSlot(index, slot) {
    const r = this.renderer, target = this.liveTarget;
    const oldTarget = r.getRenderTarget();
    const oldColor = r.getClearColor(new THREE.Color()).clone();
    const oldAlpha = r.getClearAlpha(), oldAutoClear = r.autoClear;
    const oldTone = r.toneMapping;
    const other = this.live[1 - index]?.slot?.root;
    const otherVisible = other?.visible;
    if (other) other.visible = false;
    try {
      r.autoClear = true; r.toneMapping = THREE.ACESFilmicToneMapping;
      r.setRenderTarget(target); r.setClearColor(0x000000, 0); r.clear(true, true, true);
      const h = Math.max(2.6, slot.height * 1.12), aspect = this.liveWidth / this.liveHeight;
      this.camera.top = h * .5; this.camera.bottom = -h * .5;
      this.camera.left = -h * aspect * .5; this.camera.right = h * aspect * .5;
      this.camera.position.set(.06, h * .51 + .04, 6.2); this.camera.lookAt(0, h * .50, 0); this.camera.updateProjectionMatrix();
      r.render(this.scene, this.camera);
      r.readRenderTargetPixels(target, 0, 0, this.liveWidth, this.liveHeight, this.livePixels);
      const image = this.liveImageData[index], rowBytes = this.liveWidth * 4;
      for (let y = 0; y < this.liveHeight; y++) {
        const src = y * rowBytes, dst = (this.liveHeight - 1 - y) * rowBytes;
        image.data.set(this.livePixels.subarray(src, src + rowBytes), dst);
      }
      this.live[index].ctx.putImageData(image, 0, 0);
    } finally {
      r.setRenderTarget(oldTarget); r.setClearColor(oldColor, oldAlpha); r.autoClear = oldAutoClear; r.toneMapping = oldTone;
      if (other) other.visible = otherVisible;
    }
  }

  dispose() {
    for (const live of this.live) if (live.slot) { this.scene.remove(live.slot.root); live.slot.built.dispose(); }
    this.liveTarget.dispose(); this.target.dispose(); this.cache.clear();
  }
}
