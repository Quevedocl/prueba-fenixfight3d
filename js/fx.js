import * as THREE from './vendor/three.module.js';

const MAX = 420;
const tmpC = new THREE.Color();

export class FX {
  constructor(scene) {
    this.scene = scene;
    this.pos = new Float32Array(MAX * 3);
    this.col = new Float32Array(MAX * 3);
    this.vel = new Float32Array(MAX * 3);
    this.life = new Float32Array(MAX);
    this.max = new Float32Array(MAX);
    this.grav = new Float32Array(MAX);
    this.base = new Float32Array(MAX * 3);
    this.cursor = 0;

    for (let i = 0; i < MAX; i++) { this.pos[i * 3 + 1] = -999; this.base[i * 3] = 1; this.base[i * 3 + 1] = 1; this.base[i * 3 + 2] = 1; }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    this.geo = g;
    const pc = document.createElement('canvas'); pc.width = pc.height = 64;
    const pg = pc.getContext('2d');
    const grad = pg.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.35, 'rgba(255,255,255,.85)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    pg.fillStyle = grad; pg.fillRect(0, 0, 64, 64);
    const ptex = new THREE.CanvasTexture(pc);
    this.mat = new THREE.PointsMaterial({ size: 0.26, map: ptex, vertexColors: true, transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
    scene.add(this.points);

    this.rings = [];
    const ringGeo = new THREE.RingGeometry(0.42, 0.52, 40);
    for (let i = 0; i < 14; i++) {
      const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }));
      m.visible = false; m.userData = { t: 0, dur: 1, size: 1 };
      scene.add(m); this.rings.push(m);
    }

    this.texts = [];
    this.textGroup = new THREE.Group(); scene.add(this.textGroup);

    this.slashes = [];
    const slashGeo = new THREE.PlaneGeometry(1, 1);
    // textura de estela: elipse suave, evita el cuadrado plano
    const sc = document.createElement('canvas'); sc.width = 256; sc.height = 128;
    const sx = sc.getContext('2d');
    sx.save(); sx.translate(128, 64); sx.scale(2.0, 1.0);
    const sg = sx.createRadialGradient(0, 0, 0, 0, 0, 62);
    sg.addColorStop(0, 'rgba(255,255,255,1)');
    sg.addColorStop(0.45, 'rgba(255,255,255,.85)');
    sg.addColorStop(0.75, 'rgba(255,255,255,.25)');
    sg.addColorStop(1, 'rgba(255,255,255,0)');
    sx.fillStyle = sg; sx.beginPath(); sx.arc(0, 0, 62, 0, Math.PI * 2); sx.fill(); sx.restore();
    this.slashTex = new THREE.CanvasTexture(sc);
    for (let i = 0; i < 10; i++) {
      const m = new THREE.Mesh(slashGeo, new THREE.MeshBasicMaterial({ map: this.slashTex, color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      m.visible = false; scene.add(m); this.slashes.push({ mesh: m, t: 0, dur: 0.25 });
    }
    // destellos de impacto (estrellas aditivas)
    this.flashes = [];
    const fcanvas = document.createElement('canvas'); fcanvas.width = fcanvas.height = 128;
    const fg = fcanvas.getContext('2d');
    const grd = fg.createRadialGradient(64, 64, 2, 64, 64, 64);
    grd.addColorStop(0, 'rgba(255,255,255,1)');
    grd.addColorStop(0.25, 'rgba(255,255,255,.75)');
    grd.addColorStop(0.6, 'rgba(255,255,255,.18)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    fg.fillStyle = grd; fg.beginPath(); fg.arc(64, 64, 64, 0, Math.PI * 2); fg.fill();
    fg.strokeStyle = 'rgba(255,255,255,.95)'; fg.lineCap = 'round';
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2, r0 = 12 + Math.random() * 8, r1 = 40 + Math.random() * 22;
      fg.lineWidth = i % 2 ? 3 : 6;
      fg.beginPath(); fg.moveTo(64 + Math.cos(a) * r0, 64 + Math.sin(a) * r0); fg.lineTo(64 + Math.cos(a) * r1, 64 + Math.sin(a) * r1); fg.stroke();
    }
    this.flashTex = new THREE.CanvasTexture(fcanvas);
    for (let i = 0; i < 6; i++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.flashTex, color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false }));
      sp.visible = false; sp.userData = { t: 0, dur: 0.2, size: 1 };
      scene.add(sp); this.flashes.push(sp);
    }
    this._q = new THREE.Quaternion();
  }

  burst(p, color, n = 12, opt = {}) {
    const speed = opt.speed ?? 3.2, up = opt.up ?? 1.4, life = opt.life ?? 0.55, size = opt.size ?? 1, grav = opt.grav ?? 9;
    tmpC.set(color);
    for (let k = 0; k < n; k++) {
      const i = this.cursor; this.cursor = (this.cursor + 1) % MAX;
      const a = Math.random() * Math.PI * 2, e = Math.random() * 0.9 + 0.1;
      const sp = speed * (0.4 + Math.random() * 0.9);
      this.pos[i * 3] = p.x; this.pos[i * 3 + 1] = p.y; this.pos[i * 3 + 2] = p.z;
      this.vel[i * 3] = Math.cos(a) * sp * (1 - e * 0.5);
      this.vel[i * 3 + 1] = up * (0.4 + Math.random()) * sp * 0.5;
      this.vel[i * 3 + 2] = Math.sin(a) * sp * (1 - e * 0.5);
      this.life[i] = this.max[i] = life * (0.6 + Math.random() * 0.8);
      this.grav[i] = grav;
      this.col[i * 3] = tmpC.r * (0.8 + Math.random() * 0.5);
      this.col[i * 3 + 1] = tmpC.g * (0.8 + Math.random() * 0.5);
      this.col[i * 3 + 2] = tmpC.b * (0.8 + Math.random() * 0.5);
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.color.needsUpdate = true;
  }

  ring(p, color, size = 1, dur = 0.4, orient = 'camera') {
    if (orient === 'floor') {
      // La referencia usa golpes volumétricos, no círculos planos dibujados
      // sobre el suelo: dos tajos cruzados comunican expansión e impacto.
      this.slash(p.clone().setY(p.y + 0.12), color, 0.38, size * 1.15);
      this.slash(p.clone().setY(p.y + 0.13), color, -0.38, size * 0.92);
      return;
    }
    const m = this.rings.find(r => !r.visible) || this.rings[0];
    m.visible = true; m.position.copy(p); m.scale.setScalar(size * 0.4);
    m.material.color.set(color); m.material.opacity = 0.7;
    m.userData = { t: 0, dur, size, orient };
    m.lookAt(new THREE.Vector3(0, 1.2, 10));
  }

  slash(p, color, angle = 0, size = 2.2) {
    const s = this.slashes.find(o => !o.mesh.visible) || this.slashes[0];
    s.mesh.visible = true; s.mesh.position.copy(p); s.mesh.rotation.set(0, 0, angle);
    s.mesh.scale.set(size, size * 0.55, 1);
    s.mesh.material.color.set(color); s.mesh.material.opacity = 0.9;
    s.t = 0; s.dur = 0.22;
  }

  text(p, str, color = '#ffd166', scale = 1) {
    const canvas = document.createElement('canvas');
    canvas.width = 256; canvas.height = 128;
    const c = canvas.getContext('2d');
    c.font = 'italic 900 74px Impact, Arial Black, sans-serif';
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.lineWidth = 12; c.strokeStyle = 'rgba(10,4,0,.9)'; c.strokeText(str, 128, 64);
    c.fillStyle = color; c.fillText(str, 128, 64);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: false });
    const sp = new THREE.Sprite(mat);
    sp.position.copy(p); sp.scale.set(1.25 * scale, 0.62 * scale, 1);
    sp.userData = { t: 0, dur: 0.85 };
    this.textGroup.add(sp);
    if (this.texts.length > 14) { const old = this.texts.shift(); this.textGroup.remove(old); old.material.map.dispose(); old.material.dispose(); }
    this.texts.push(sp);
  }

  flash(p, color = '#ffffff', size = 1.1) {
    const sp = this.flashes.find(f => !f.visible) || this.flashes[0];
    sp.visible = true; sp.position.copy(p);
    sp.material.color.set(color); sp.material.opacity = 0.95;
    sp.scale.setScalar(size * 0.6);
    sp.userData = { t: 0, dur: 0.22, size };
  }

  dust(p, n = 6, color = '#b9a58c') { this.burst(p, color, n, { speed: 1.6, up: 0.5, life: 0.5, grav: 2 }); }

  update(dt, camera) {
    for (const sp of this.flashes) {
      if (!sp.visible) continue;
      const u = sp.userData; u.t += dt;
      const k = u.t / u.dur;
      if (k >= 1) { sp.visible = false; continue; }
      sp.scale.setScalar(u.size * (0.6 + k * 1.7));
      sp.material.opacity = 0.95 * (1 - k) ** 1.5;
      sp.material.rotation += dt * 3.5;
    }
    for (let i = 0; i < MAX; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      if (this.life[i] <= 0) { this.pos[i * 3 + 1] = -999; continue; }
      this.vel[i * 3 + 1] -= this.grav[i] * dt;
      this.pos[i * 3] += this.vel[i * 3] * dt;
      this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      const f = this.life[i] / this.max[i];
      this.col[i * 3] *= (0.985); this.col[i * 3 + 1] *= 0.985; this.col[i * 3 + 2] *= 0.985;
      if (f < 0.25) { this.col[i * 3] *= 0.9; this.col[i * 3 + 1] *= 0.9; this.col[i * 3 + 2] *= 0.9; }
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.color.needsUpdate = true;

    for (const r of this.rings) {
      if (!r.visible) continue;
      const u = r.userData; u.t += dt;
      const f = u.t / u.dur;
      if (f >= 1) { r.visible = false; continue; }
      r.scale.setScalar(u.size * (0.5 + f * 2.4));
      r.material.opacity = (1 - f) * 0.9;
      if (u.orient === 'camera' && camera) r.quaternion.copy(camera.quaternion);
      else r.rotation.x = -Math.PI / 2;
    }
    for (const s of this.slashes) {
      if (!s.mesh.visible) continue;
      s.t += dt;
      const f = s.t / s.dur;
      if (f >= 1) { s.mesh.visible = false; continue; }
      s.mesh.material.opacity = (1 - f) * 0.9;
      if (camera) s.mesh.quaternion.copy(camera.quaternion);
    }
    for (let i = this.texts.length - 1; i >= 0; i--) {
      const sp = this.texts[i]; sp.userData.t += dt;
      const f = sp.userData.t / sp.userData.dur;
      sp.position.y += dt * 1.3;
      sp.material.opacity = f < 0.7 ? 1 : 1 - (f - 0.7) / 0.3;
      if (f >= 1) { this.textGroup.remove(sp); sp.material.map.dispose(); sp.material.dispose(); this.texts.splice(i, 1); }
    }
  }

  clear() {
    for (let i = 0; i < MAX; i++) { this.life[i] = 0; this.pos[i * 3 + 1] = -999; }
    this.geo.attributes.position.needsUpdate = true;
    for (const r of this.rings) r.visible = false;
    for (const s of this.slashes) s.mesh.visible = false;
    for (const sp of this.texts) { this.textGroup.remove(sp); sp.material.map.dispose(); sp.material.dispose(); }
    this.texts.length = 0;
  }
}
