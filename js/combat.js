import * as THREE from './vendor/three.module.js';
import { Fighter } from './fighter.js';
import { createArena } from './arenas.js';
import { FX } from './fx.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const ROUND_TIME = 90;

function propMesh(shape, color) {
  const m = new THREE.MeshToonMaterial({ color: new THREE.Color(color) });
  const g = new THREE.Group();
  const add = (geo, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { const me = new THREE.Mesh(geo, m); me.position.set(x, y, z); me.rotation.set(rx, ry, rz); g.add(me); return me; };
  switch (shape) {
    case 'log': add(new THREE.CylinderGeometry(0.22, 0.26, 1.5, 8), 0, 0, 0, Math.PI / 2, 0, 0); add(new THREE.CylinderGeometry(0.05, 0.05, 0.3, 5), 0, 0.2, 0.5); break;
    case 'card': add(new THREE.BoxGeometry(0.42, 0.02, 0.6)); break;
    case 'shuriken': add(new THREE.TorusGeometry(0.3, 0.07, 4, 8)); break;
    case 'truck': add(new THREE.BoxGeometry(1.3, 0.9, 2.2)); add(new THREE.BoxGeometry(1.1, 0.7, 0.8), 0, 0.5, -0.9); break;
    case 'docs': for (let i = 0; i < 4; i++) add(new THREE.BoxGeometry(0.5, 0.03, 0.7), (Math.random() - .5) * .2, i * 0.06, (Math.random() - .5) * .2, 0, Math.random() * .4, 0); break;
    case 'flipflop': add(new THREE.BoxGeometry(0.34, 0.06, 0.8)); add(new THREE.TorusGeometry(0.14, 0.035, 5, 10), 0, 0.05, -0.2, Math.PI / 2); break;
    case 'saw': add(new THREE.CylinderGeometry(0.42, 0.42, 0.08, 12)); break;
    case 'tree': add(new THREE.CylinderGeometry(0.16, 0.22, 1.6, 6), 0, -0.4, 0); add(new THREE.ConeGeometry(0.7, 1.4, 7), 0, 0.9, 0); break;
    case 'bells': add(new THREE.ConeGeometry(0.5, 0.8, 10), 0, 0, 0); break;
    case 'sopaipilla': add(new THREE.CylinderGeometry(0.36, 0.36, 0.1, 10)); break;
    case 'orb': add(new THREE.IcosahedronGeometry(0.34, 1)); break;
    case 'water': add(new THREE.SphereGeometry(0.3, 10, 8)); break;
    case 'fire': add(new THREE.IcosahedronGeometry(0.32, 0)); break;
    case 'milk': add(new THREE.SphereGeometry(0.34, 10, 8)); break;
    case 'car': add(new THREE.BoxGeometry(1.1, 0.6, 2.2)); add(new THREE.BoxGeometry(0.9, 0.4, 1.0), 0, 0.45, -0.2); break;
    case 'claw': add(new THREE.ConeGeometry(0.28, 0.8, 4), 0, 0, 0, Math.PI / 2, 0, 0); break;
    default: add(new THREE.SphereGeometry(0.32, 10, 8));
  }
  g.traverse(o => { if (o.isMesh) { o.material = m; } });
  const glow = new THREE.PointLight(new THREE.Color(color), 1.2, 4); g.add(glow);
  return g;
}

export class Match {
  constructor(game) {
    this.game = game;
    this.scene = game.scene;
    this.camera = game.camera;
    this.input = game.input;
    this.audio = game.audio;
    this.ui = game.ui;
    this.fx = new FX(this.scene);
    this.fighters = [];
    this.projectiles = [];
    this.props = [];
    this.timers = [];
    this.transient = [];
    this.state = 'idle';
    this.paused = false;
    this.round = 1;
    this.wins = [0, 0];
    this.timer = ROUND_TIME;
    this.hitstop = 0;
    this.timeScale = 1;
    this.shakeAmt = 0;
    this.shakeT = 0;
    this.fovPunch = 0;
    this.camYaw = 0;
    this.camPitch = 0.15;
    this.camPos = V(0, 5, 12);
    this.camLook = V(0, 1, 0);
    this.cinematic = null;
    this.koTimer = 0;
    this.introT = 0;
    this.bannerT = 0;
    this.ray = new THREE.Raycaster();
    this.arena = null;
    this.roundEnded = false;
    this.lastHud = 0;
    // Cámara baja y cercana, pero con margen suficiente para que los dos
    // luchadores completos permanezcan visibles durante dash y lanzamiento.
    this.baseFov = 38;
    this.stickT = 0;
    this.onMatchEnd = null;
  }

  start(charA, charB, arenaId) {
    this.dispose();
    this.arena = createArena(arenaId, this.scene);
    this.scene.fog = new THREE.Fog(this.arena.fog.color, this.arena.fog.near, this.arena.fog.far);
    this.scene.background = new THREE.Color(this.arena.bg);
    const sp = this.arena.spawns;
    this.chars = [charA, charB];
    this.arenaId = arenaId;
    this.fighters = [
      new Fighter(this, charA, 0, this.game.gltf, sp[0], Math.atan2(sp[1].x - sp[0].x, sp[1].z - sp[0].z)),
      new Fighter(this, charB, 1, this.game.gltf, sp[1], Math.atan2(sp[0].x - sp[1].x, sp[0].z - sp[1].z))
    ];
    this.wins = [0, 0]; this.round = 1; this.timer = ROUND_TIME;
    this.state = 'intro'; this.introT = 0; this.roundEnded = false; this.paused = false;
    this.hitstop = 0; this.timeScale = 1; this.cinematic = null;
    this.camYaw = 0; this.camPitch = (this.arena.camPitch ?? 0.20); this.stickT = 0;
    this.camPos.set(0, 4.5, 11);
    this.fx.clear();
    this.ui.showFight(this.fighters);
    this.ui.banner('ROUND 1', '¡PELEA!', 2.0);
    this.audio.round();
    this.audio.startMusic();
  }

  restart() {
    if (!this.chars) return;
    this.start(this.chars[0], this.chars[1], this.arenaId);
  }

  dispose() {
    for (const f of this.fighters) f.dispose();
    this.fighters = [];
    for (const p of this.projectiles) this.scene.remove(p.mesh);
    this.projectiles = [];
    for (const p of this.props) this.scene.remove(p.mesh);
    this.props = [];
    for (const t of this.transient) this.scene.remove(t.mesh);
    this.transient = [];
    this.timers = [];
    if (this.arena) { this.scene.remove(this.arena.group); this.arena = null; }
    if (this.fx) this.fx.clear();
    this.state = 'idle';
  }

  schedule(t, fn) { this.timers.push({ t, fn }); }

  pause() { if (this.state === 'fight' || this.state === 'intro' || this.state === 'ko') { this.paused = true; this.ui.showPause(true); } }
  resume() { this.paused = false; this.ui.showPause(false); }

  // ---------------------------------------------------------------- UPDATE
  update(dt) {
    if (!this.fighters.length) return;
    const realDt = Math.min(dt, 0.12);
    if (this.paused) { this.updateCamera(realDt, true); this.fx.update(realDt, this.camera); return; }

    // timers (tiempo real)
    for (let i = this.timers.length - 1; i >= 0; i--) {
      const t = this.timers[i]; t.t -= realDt;
      if (t.t <= 0) { this.timers.splice(i, 1); try { t.fn(); } catch (e) { console.error(e); } }
    }

    // hitstop
    if (this.hitstop > 0) {
      this.hitstop -= realDt;
      this.fx.update(realDt, this.camera);
      this.updateCamera(realDt, false);
      this.updateTransient(realDt);
      this.pushHud();
      return;
    }
    const dtSim = Math.min(dt, 0.033) * this.timeScale;

    if (this.state === 'intro') {
      this.introT += realDt;
      if (this.introT > 2.05) { this.state = 'fight'; this.ui.bannerHide(); }
    }
    if (this.state === 'fight') {
      this.timer -= dtSim;
      if (this.timer <= 0) { this.timer = 0; this.timeUp(); }
    }
    if (this.state === 'ko') {
      this.koTimer += realDt;
      if (this.timeScale < 1) this.timeScale = Math.min(1, this.timeScale + realDt * 0.45);
      if (this.koTimer > 2.9 && !this.roundEnded) this.endRound();
    }
    if (this.cinematic) this.updateCinematic(realDt);

    // inputs
    const i0 = this.readInput(0), i1 = this.readInput(1);
    const active = this.state === 'fight' && !this.cinematic;
    const empty = { x: 0, y: 0, jump: false, light: false, heavy: false, special: false, ultimate: false, block: false, dash: false, dodge: false, lock: false, pause: false };
    const in0 = active ? i0 : empty, in1 = active ? i1 : empty;

    if (!this.cinematic) {
      this.fighters[0].update(dtSim, this.fighters[1], in0, this.camYaw);
      this.fighters[1].update(dtSim, this.fighters[0], in1, this.camYaw);
    } else {
      for (const f of this.fighters) { f.animate(dtSim); f.applyTransform(); }
    }

    // hits
    if (this.state === 'fight' && !this.cinematic) this.resolveHits();
    this.updateProjectiles(dtSim);
    this.updateProps(dtSim);
    this.updateTransient(realDt);
    if (this.arena) this.arena.update(dtSim, this);
    this.fx.update(realDt, this.camera);
    this.updateCamera(realDt, false);
    this.pushHud();
  }

  readInput(p) {
    const inp = this.game.input;
    return {
      x: inp.axis(p, 'x'), y: inp.axis(p, 'y'),
      jump: inp.pressed(p, 'jump'), light: inp.pressed(p, 'light'), heavy: inp.pressed(p, 'heavy'),
      special: inp.pressed(p, 'special'), ultimate: inp.pressed(p, 'ultimate'),
      block: inp.held(p, 'block'), dash: inp.pressed(p, 'dash'), dodge: inp.pressed(p, 'dodge'),
      lock: inp.pressed(p, 'lock'), pause: false
    };
  }

  resolveHits() {
    for (let i = 0; i < 2; i++) {
      if (this.state !== 'fight') break; // No se aceptan golpes de represalia después del K.O. definitivo.
      const a = this.fighters[i], d = this.fighters[1 - i];
      const mv = a.getActiveHit();
      if (!mv) continue;
      const dx = d.pos.x - a.pos.x, dz = d.pos.z - a.pos.z;
      const dist = Math.hypot(dx, dz);
      const facing = Math.sin(a.yaw) * (dx / (dist || 1)) + Math.cos(a.yaw) * (dz / (dist || 1));
      if (dist <= mv.range + 0.55 && facing > 0.2 && Math.abs(d.pos.y - a.pos.y) < 1.9) {
        // contraataque: esquivar en el momento justo castiga al atacante
        if (d.counterReady > 0 && d.invuln > 0.05) {
          d.counterReady = 0; a.consumeHit();
          a.attack = null; a.state = 'idle'; a.hitstun = 0.55; a.guardBroken = 0.5;
          d.addEnergy(22); d.combo++; d.comboT = 1.6;
          this.hitstop = Math.max(this.hitstop, 0.12);
          this.shake(0.5, 0.35); this.fovPunch = Math.max(this.fovPunch, 9);
          this.fx.text(V(a.pos.x, 2.15, a.pos.z), '¡CONTRA!', '#8fe8ff', 1.5);
          this.fx.ring(V(a.pos.x, 1.2, a.pos.z), '#8fe8ff', 3.2, 0.45);
          this.fx.burst(V(a.pos.x, 1.2, a.pos.z), '#ffffff', 30, { speed: 6, up: 2, life: 0.5 });
          this.ui.flash('#dff6ff', 0.28);
          this.audio.hit(1.8);
          continue;
        }
        a.consumeHit();
        const power = a.data.stats.power * (a.buffT > 0 ? 1.35 : 1) * (a.awakened ? 1.28 : 1) * (a.status.slow > 0 ? 0.9 : 1);
        const dmg = d.takeHit(mv.dmg * power, { from: a, kb: mv.kb, guard: mv.guard, color: a.data.normals.color, heavy: mv.dmg > 70 });
        if (dmg > 0) {
          a.combo++; a.comboT = 1.6; a.addEnergy(7); d.addEnergy(4);
          this.hitstop = Math.max(this.hitstop, mv.dmg > 70 ? 0.11 : 0.055);
          this.shake(mv.dmg > 70 ? 0.42 : 0.18, 0.2);
          this.fovPunch = Math.max(this.fovPunch, mv.dmg > 70 ? 7 : 3);
          this.fx.ring(V(d.pos.x, 1.2, d.pos.z), a.data.normals.color, mv.dmg > 70 ? 2.6 : 1.5, 0.3);
          this.fx.flash(V(d.pos.x, 1.25, d.pos.z), a.data.normals.color, mv.dmg > 70 ? 1.5 : 0.9);
          if (mv.dmg > 70) this.ui.flash('#ffffff', 0.18);
          // lanzamiento del 4º golpe: el rival sale volando y se persigue con dash
          if (mv.launcher) {
            d.vy = 5.6; d.airborne = true; d.hitstun = Math.max(d.hitstun, 0.55);
            d.pos.y = Math.max(d.pos.y, 0.03);
            this.fx.ring(V(d.pos.x, 0.35, d.pos.z), '#ffffff', 2.4, 0.4, 'floor');
            this.fx.burst(V(d.pos.x, 1.1, d.pos.z), a.data.normals.color, 30, { speed: 3.5, up: 4.5, life: 0.7, grav: 4 });
            this.fx.text(V(d.pos.x, 1.9, d.pos.z), '¡LANZAMIENTO!', '#ffd166', 0.95);
            this.shake(0.35, 0.3);
            a.airCombo = 1.6;
          }
          if (this.arena && this.arena.hitCrates) this.arena.hitCrates(V(d.pos.x, 0, d.pos.z), 1.6, mv.dmg, this);
        }
      }
      // crates near attack
      if (this.arena && this.arena.hitCrates && a.attack) this.arena.hitCrates(a.pos, 2.0, 8, this);
    }
  }

  // ---------------------------------------------------------------- SPECIALS
  castSpecial(f, idx) {
    if (f.ko || f.attack || this.cinematic) return;
    const data = f.data.specials[idx];
    if (!data) return;
    if (f.energy < data.c) { this.ui.toast(f.playerIndex, 'ENERGÍA INSUFICIENTE'); this.audio.back(); return; }
    f.energy -= data.c;
    const dur = data.t === 'rush' ? 0.65 : data.t === 'beam' ? 0.7 : 0.55;
    f.attack = { kind: 'special', move: { ...data, dur, act: 0.2 }, t: 0, hitDone: true };
    f.state = 'attack';
    this.audio.special();
    this.ui.toast(f.playerIndex, data.n);
    this.schedule(0.16, () => this.executeSpecial(f, data));
  }

  executeSpecial(f, data) {
    if (f.ko || !this.fighters.includes(f)) return;
    const opp = this.fighters[1 - f.playerIndex];
    const dir = V(opp.pos.x - f.pos.x, 0, opp.pos.z - f.pos.z).normalize();
    const col = data.col || '#ffd166';
    const dmg = data.d * f.data.stats.power * (f.buffT > 0 ? 1.35 : 1);
    switch (data.t) {
      case 'projectile': {
        const mesh = propMesh(data.shape, col);
        mesh.position.set(f.pos.x + dir.x * 0.7, 1.15, f.pos.z + dir.z * 0.7);
        mesh.scale.setScalar(data.shape === 'truck' || data.shape === 'car' ? 1.2 : 1);
        this.scene.add(mesh);
        this.projectiles.push({ mesh, pos: mesh.position, vel: dir.multiplyScalar(14), life: 3, dmg, owner: f, status: data.st, dur: data.dur, color: col, homing: 0.6, shape: data.shape, spin: Math.random() * 6 });
        this.audio.whoosh();
        break;
      }
      case 'rush': {
        f.dashDir = dir; f.dashTime = 0.34; f.invuln = 0.2;
        const hits = data.shape === 'chain' ? 4 : 3;
        for (let i = 0; i < hits; i++) {
          this.schedule(0.08 + i * 0.11, () => {
            if (f.ko || this.state !== 'fight') return;
            const d = V(opp.pos.x - f.pos.x, 0, opp.pos.z - f.pos.z);
            if (d.length() < 3.4) {
              opp.takeHit(dmg / hits, { from: f, kb: 0.6, guard: 12, color: col, status: data.st, dur: data.dur });
              this.hitstop = Math.max(this.hitstop, 0.04);
              this.shake(0.2, 0.15);
              f.addEnergy(3);
            }
            this.fx.burst(V(opp.pos.x, 1.2, opp.pos.z), col, 10, { speed: 4, up: 1, life: 0.4 });
          });
        }
        this.fx.ring(V(f.pos.x, 1, f.pos.z), col, 2.2, 0.3);
        break;
      }
      case 'aoe': {
        const radius = data.shape === 'bells' ? 9 : 4.4;
        this.areaDamage(f.pos.x, f.pos.z, radius, dmg, data.st, col, f);
        this.fx.ring(V(f.pos.x, 0.25, f.pos.z), col, radius * 0.9, 0.6, 'floor');
        this.fx.burst(V(f.pos.x, 1, f.pos.z), col, 34, { speed: 6, up: 2.2, life: 0.7 });
        this.shake(0.3, 0.3);
        if (data.shape === 'heal') { f.heal(120); this.fx.text(V(f.pos.x, 2.1, f.pos.z), '+120', '#8fd694'); }
        if (data.shape === 'order' || data.shape === 'guard') { f.buffT = 0; f.defBuffT = data.dur || 8; f.heal(40); }
        break;
      }
      case 'beam': {
        const dist = Math.hypot(opp.pos.x - f.pos.x, opp.pos.z - f.pos.z);
        const front = V(Math.sin(f.yaw), 0, Math.cos(f.yaw));
        const dot = front.dot(dir);
        const hit = dot > 0.3 && dist < 11;
        if (hit) {
          opp.takeHit(dmg, { from: f, kb: 4, guard: 30, color: col, heavy: true, status: data.st, dur: data.dur });
          this.hitstop = Math.max(this.hitstop, 0.1);
        }
        this.beamFX(f, opp, col, data.shape);
        this.shake(0.4, 0.35);
        this.audio.hit(1.4);
        break;
      }
      case 'buff': {
        if (data.shape === 'heal') { f.heal(140); f.defBuffT = 6; this.fx.text(V(f.pos.x, 2.2, f.pos.z), '+140', '#8fd694'); opp.status.slow = 2.2; }
        else if (data.shape === 'guard') { f.defBuffT = data.dur || 8; this.fx.text(V(f.pos.x, 2.2, f.pos.z), 'DEFENSA +60%', '#8fe8ff', 0.8); }
        else if (data.shape === 'alien') {
          f.buffT = 6; f.defBuffT = 6; f.data.stats.speed += 0.4;
          this.fx.text(V(f.pos.x, 2.2, f.pos.z), '¡TRANSFORMACIÓN!', '#5dff8a', 0.9);
          this.fx.burst(V(f.pos.x, 1.2, f.pos.z), '#5dff8a', 40, { speed: 5, up: 2, life: 0.8 });
        } else {
          f.buffT = data.dur || 8;
          this.fx.text(V(f.pos.x, 2.2, f.pos.z), '+35% DAÑO', '#48b0ff', 0.85);
        }
        this.fx.ring(V(f.pos.x, 0.2, f.pos.z), col, 3, 0.6, 'floor');
        f.addEnergy(10);
        break;
      }
      case 'summon': {
        this.schedule(0.3, () => {
          if (this.state !== 'fight') return;
          const tx = opp.pos.x, tz = opp.pos.z;
          const mesh = propMesh(data.shape, col);
          mesh.position.set(tx, 9, tz);
          mesh.scale.setScalar(data.shape === 'truck' ? 1.8 : data.shape === 'crowd' ? 1.2 : 1.3);
          this.scene.add(mesh);
          this.transient.push({ mesh, t: 0, dur: 0.5, type: 'fall', y0: 9 });
          this.schedule(0.42, () => {
            this.areaDamage(tx, tz, 3.2, dmg, data.st, col, f);
            this.fx.burst(V(tx, 0.8, tz), col, 40, { speed: 7, up: 2.5, life: 0.8 });
            this.fx.ring(V(tx, 0.2, tz), col, 5, 0.6, 'floor');
            this.shake(0.5, 0.4); this.audio.hit(1.6);
            this.ui.flash('#ffffff', 0.22);
          });
        });
        break;
      }
    }
  }

  beamFX(f, opp, color, shape) {
    const a = V(f.pos.x, 1.25, f.pos.z);
    const b = V(opp.pos.x, 1.25, opp.pos.z);
    const len = a.distanceTo(b);
    const geo = new THREE.CylinderGeometry(0.35, 0.6, len, 10, 1, true);
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(a).lerp(b, 0.5);
    mesh.quaternion.setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize());
    this.scene.add(mesh);
    this.transient.push({ mesh, t: 0, dur: 0.4, type: 'fade' });
    this.fx.burst(b, color, 40, { speed: 6, up: 2, life: 0.7 });
  }

  castUltimate(f) {
    if (f.energy < 100) { this.ui.toast(f.playerIndex, 'DEFINITIVO NO CARGADO'); this.audio.back(); return; }
    if (this.cinematic || f.ko || this.state !== 'fight') return;
    f.energy = 0;
    const opp = this.fighters[1 - f.playerIndex];
    f.attack = null; f.state = 'cinematic'; opp.state = 'cinematic'; opp.attack = null;
    this.cinematic = { t: 0, dur: 3.3, fighter: f, target: opp, move: f.data.ultimate, done: false, impact: false };
    this.state = 'cinematic';
    this.ui.showCinematic(true, f.data.ultimate.n);
    this.ui.speedlines(true);
    this.ui.slowmo(true);
    this.timeScale = 0.35;
    // fondo cambiado: el escenario se tiñe con el color del definitivo
    this._savedBg = { bg: this.scene.background, fog: this.scene.fog };
    const uc = new THREE.Color(f.data.ultimate.col || '#ff7a18');
    const dark = uc.clone().multiplyScalar(0.30);
    this.scene.background = dark;
    this.scene.fog = new THREE.Fog(dark.getHex(), 6, 34);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.fx.flashTex, color: uc, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }));
    glow.scale.setScalar(26); glow.position.set(f.pos.x, 3.4, f.pos.z - 6);
    this.scene.add(glow); this._cineGlow = glow;
    this.audio.ultimate();
    this.fx.burst(V(f.pos.x, 1.2, f.pos.z), f.data.ultimate.col, 50, { speed: 4, up: 3, life: 1.2, grav: 2 });
    this.setCinematicLights(true);
  }

  updateCinematic(dt) {
    const c = this.cinematic; if (!c) return;
    c.t += dt;
    const f = c.fighter, o = c.target;
    if (!c.impact && Math.random() < 0.6) {
      this.fx.burst(V(f.pos.x + (Math.random() - .5) * 0.8, 0.6 + Math.random() * 1.4, f.pos.z + (Math.random() - .5) * 0.8), c.move.col, 1, { speed: 0.7, up: 2.2, life: 0.8, grav: -1 });
    }
    if (c.t > 1.9 && !c.impact) {
      c.impact = true;
      this.timeScale = 0.4; // cámara lenta tras el golpe
      // El definitivo siempre quita entre 25% y 40% de la vida máxima del
      // objetivo. El valor d del JSON expresa el porcentaje en milésimas;
      // no se multiplica por power para evitar definitivos desbalanceados.
      const pct = clamp((c.move.d || 300) / 1000, 0.25, 0.40);
      const dmg = o.maxHp * pct * (f.buffT > 0 ? 1.08 : 1);
      o.invuln = 0;
      o.takeHit(dmg, { from: f, kb: 7, unblockable: true, heavy: true, color: c.move.col, status: c.move.st, dur: 3 });
      this.hitstop = 0.16;
      this.fx.burst(V(o.pos.x, 1.2, o.pos.z), c.move.col, 80, { speed: 9, up: 4, life: 1.1, grav: 4 });
      this.fx.ring(V(o.pos.x, 1.1, o.pos.z), c.move.col, 7, 0.7);
      this.ui.flash('#ffffff', 0.75);
      this.shake(0.9, 0.6);
      this.audio.ko();
      this.ui.speedlines(false);
      this.fx.slash(V(o.pos.x, 1.3, o.pos.z), '#ffffff', Math.random() * 3, 2.3);
      this.fx.flash(V(o.pos.x, 1.3, o.pos.z), '#ffffff', 3.4);
      for (let k = 0; k < 3; k++) this.fx.ring(V(o.pos.x, 1.1 + k * 0.15, o.pos.z), c.move.col, 3 + k * 1.6, 0.5 + k * 0.12);
      const shape = c.move.shape;
      if (shape === 'tree' || shape === 'truck' || shape === 'crowd' || shape === 'docs') {
        for (let k = 0; k < 3; k++) {
          const m = propMesh(shape, c.move.col);
          const a = Math.random() * Math.PI * 2, r = 3.0 + Math.random() * 1.6;
          m.position.set(o.pos.x + Math.cos(a) * r, 8 + k, o.pos.z + Math.sin(a) * r);
          m.scale.setScalar(0.95);
          this.scene.add(m);
          this.transient.push({ mesh: m, t: -k * 0.06, dur: 0.4, type: 'fall', y0: 8 + k });
        }
      }
    }
    if (c.t > 2.8 && !c.done) {
      c.done = true;
      this.ui.showCinematic(false);
      this.ui.slowmo(false);
      this.setCinematicLights(false);
      if (this._savedBg) { this.scene.background = this._savedBg.bg; this.scene.fog = this._savedBg.fog; this._savedBg = null; }
      if (this._cineGlow) { this.scene.remove(this._cineGlow); this._cineGlow.material.dispose(); this._cineGlow = null; }
      this.timeScale = 1;
      this.cinematic = null;
      if (this.state === 'cinematic') this.state = 'fight';
      for (const x of this.fighters) if (!x.ko) x.state = 'idle';
      f.addEnergy(8);
    }
  }

  setCinematicLights(on) {
    if (on) {
      this._savedLights = [];
      this.scene.traverse(o => {
        if (o.isLight && o.intensity > 0) { this._savedLights.push([o, o.intensity]); o.intensity *= 0.72; }
      });
      const key = new THREE.DirectionalLight(0xfff0d0, 2.2);
      key.position.set(2.5, 4.5, 3.5);
      this.scene.add(key); this._cineKey = key;
    } else if (this._savedLights) {
      for (const [l, i] of this._savedLights) l.intensity = i;
      this._savedLights = null;
      if (this._cineKey) { this.scene.remove(this._cineKey); this._cineKey = null; }
    }
  }

  areaDamage(x, z, radius, dmg, status, color, source) {
    for (const f of this.fighters) {
      if (source && f === source) continue;
      const d = Math.hypot(f.pos.x - x, f.pos.z - z);
      if (d < radius) {
        const falloff = 1 - (d / radius) * 0.35;
        const dealt = f.takeHit(dmg * falloff, { from: source || null, kb: 2.4, guard: 18, color, status, dur: 3 });
        if (dealt > 0) f.addEnergy(3);
      }
    }
    if (this.arena && this.arena.hitCrates) this.arena.hitCrates(V(x, 0, z), radius, 40, this);
  }

  // ---------------------------------------------------------------- KO / ROUNDS
  onKO(loser) {
    if (this.state !== 'fight' && this.state !== 'cinematic') return;
    if (this.state === 'cinematic') this.cancelCinematic();
    this.state = 'ko';
    this.koTimer = 0;
    this.timeScale = 0.28;
    this.shake(0.7, 0.6);
    this.ui.flash('#ffffff', 0.32);
    this.ui.banner('K.O.', '¡K.O.!', 2.2);
    this.audio.ko();
    this.audio.stopMusic();
    const winner = this.fighters[1 - loser.playerIndex];
    winner.attack = null;
    winner.state = 'victory';
    winner.victoryT = 0;
    this.ui.speedlines(true);
    setTimeout(() => this.ui.speedlines(false), 1200);
    this.koLoser = loser; this.koWinner = winner;
  }

  cancelCinematic() {
    if (!this.cinematic) return;
    this.cinematic = null;
    this.ui.showCinematic(false); this.ui.slowmo(false); this.ui.speedlines(false);
    this.setCinematicLights(false);
    if (this._savedBg) { this.scene.background = this._savedBg.bg; this.scene.fog = this._savedBg.fog; this._savedBg = null; }
    if (this._cineGlow) { this.scene.remove(this._cineGlow); this._cineGlow.material.dispose(); this._cineGlow = null; }
    this.timeScale = 1;
  }

  timeUp() {
    if (this.state !== 'fight') return;
    const [a, b] = this.fighters;
    const pa = a.hp / a.maxHp, pb = b.hp / b.maxHp;
    const loser = pa === pb ? (Math.random() < 0.5 ? a : b) : (pa < pb ? a : b);
    loser.hp = 0; loser.knockout();
    this.ui.banner('TIEMPO', '¡TIEMPO!', 2.0);
  }

  endRound() {
    if (this.roundEnded || this.state !== 'ko' || !this.koWinner) return;
    this.roundEnded = true;
    const wi = this.koWinner.playerIndex;
    this.wins[wi]++;
    this.ui.setWins(this.wins);
    if (this.wins[wi] >= 2) {
      this.state = 'matchEnd';
      this.ui.showResults(this.koWinner, this.koLoser, this.wins);
      this.onMatchEnd && this.onMatchEnd(this.koWinner, this.koLoser);
      this.audio.victory();
      return;
    }
    this.round++;
    this.timer = ROUND_TIME;
    this.roundEnded = false;
    this.state = 'intro';
    this.introT = 0;
    this.koWinner = null; this.koLoser = null;
    const sp = this.arena.spawns;
    this.fighters[0].resetRound(sp[0], Math.atan2(sp[1].x - sp[0].x, sp[1].z - sp[0].z));
    this.fighters[1].resetRound(sp[1], Math.atan2(sp[0].x - sp[1].x, sp[0].z - sp[1].z));
    this.arena.reset();
    this.fx.clear();
    for (const p of this.projectiles) this.scene.remove(p.mesh);
    this.projectiles = [];
    this.timeScale = 1;
    this.camYaw = 0;
    this.ui.banner('ROUND ' + this.round, '¡PELEA!', 2.0);
    this.ui.setRound(this.round);
    this.audio.round();
    this.audio.startMusic();
  }

  // ---------------------------------------------------------------- CAMERA
  updateCamera(dt, paused) {
    const [a, b] = this.fighters;
    if (!a || !b) return;
    if (this.game.camOverride) {
      const o = this.game.camOverride;
      this.camera.position.set(o.pos[0], o.pos[1], o.pos[2]);
      this.camera.lookAt(o.look[0], o.look[1], o.look[2]);
      this.camera.fov = o.fov || 55; this.camera.updateProjectionMatrix();
      return;
    }
    const dx = Math.abs(a.pos.x - b.pos.x), dz = Math.abs(a.pos.z - b.pos.z);
    const midY = (a.pos.y + b.pos.y) * 0.5;
    let target = V((a.pos.x + b.pos.x) * 0.5, clamp(1.2 + midY * 0.45, 1.2, 3.2), (a.pos.z + b.pos.z) * 0.5);
    // Cámara baja de tres cuartos: conserva el duelo legible y añade profundidad
    // sin convertir la pelea en una vista cenital ni cortar a los luchadores.
    // El billboard ocupa más ancho visual que el antiguo GLB: reservamos 15% de
    // margen por lado y compensamos pantallas angostas con una distancia extra.
    const aspectSafety = clamp(1.35 / Math.max(0.72, this.camera.aspect), 1, 1.7);
    let dist = clamp((6.8 + dx * 1.05 + dz * 0.8 + Math.max(a.pos.y, b.pos.y) * 0.62) * aspectSafety, 6.8, 19.0);
    let yaw = -0.38, pitch = 0.15;
    let look = target.clone();

    if (this.cinematic) {
      const c = this.cinematic, f = c.fighter, o = c.target;
      const t = c.t;
      const mid = V((f.pos.x + o.pos.x) / 2, 1.2, (f.pos.z + o.pos.z) / 2);
      let want, lookAt, fov = 52;
      if (t < 1.05) {
        const a = f.yaw + 0.55;
        want = V(f.pos.x + Math.sin(a) * 2.35, 1.5, f.pos.z + Math.cos(a) * 2.35);
        lookAt = V(f.pos.x, 1.3, f.pos.z); fov = 48;
      } else if (t < 1.9) {
        const a = f.yaw + Math.PI / 2;
        want = V(mid.x + Math.sin(a) * 4.4, 2.2, mid.z + Math.cos(a) * 4.4);
        lookAt = mid; fov = 55;
      } else if (t < 2.55) {
        const a = o.yaw + 0.7;
        want = V(o.pos.x + Math.sin(a) * 2.6, 1.6, o.pos.z + Math.cos(a) * 2.6);
        lookAt = V(o.pos.x, 1.25, o.pos.z); fov = 46;
      } else {
        const a = f.yaw + Math.PI / 2 + 0.35;
        want = V(mid.x + Math.sin(a) * 5.4, 2.6, mid.z + Math.cos(a) * 5.4);
        lookAt = mid; fov = 56;
      }
      this.camPos.lerp(want, 1 - Math.exp(-7 * dt));
      this.camLook.lerp(lookAt, 1 - Math.exp(-8 * dt));
      this.applyCameraShake(dt);
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.camLook);
      this.camera.fov += (fov + this.fovPunch - this.camera.fov) * (1 - Math.exp(-6 * dt));
      this.camera.updateProjectionMatrix();
      this.fovPunch *= Math.exp(-6 * dt);
      return;
    }

    if (this.state === 'ko' && this.koLoser) {
      target = V((this.koLoser.pos.x + this.koWinner.pos.x) / 2, clamp(1.0 + (this.koLoser.pos.y + this.koWinner.pos.y) * 0.25, 1.0, 2.5), (this.koLoser.pos.z + this.koWinner.pos.z) / 2);
      dist = clamp(8 + dx * 0.35 + dz * 0.25, 8, 10.5); pitch = 0.22;
    }
    const desired = V(
      target.x + Math.sin(yaw) * Math.cos(pitch) * dist,
      target.y + Math.sin(pitch) * dist + 0.35,
      target.z + Math.cos(yaw) * Math.cos(pitch) * dist
    );
    // Los colliders decorativos no deben recortar el plano de cámara: si la
    // pared obliga a acercarse, el luchador queda fuera del viewport. La arena
    // ya tiene límites físicos; priorizamos aquí el encuadre garantizado.
    const origin = target.clone();
    const dir = desired.clone().sub(origin);
    const len = dir.length();
    dir.normalize();
    this.ray.set(origin, dir);
    this.ray.far = len;
    const hits = [];
    let finalPos = desired;
    if (hits.length) {
      const h = hits[0];
      finalPos = origin.clone().addScaledVector(dir, Math.max(1.2, h.distance - 0.45));
    }
    if (this.arena) {
      if (this.arena.bounds.type === 'circle') {
        const r = Math.hypot(finalPos.x, finalPos.z);
        const maxR = this.arena.bounds.r + 0.6;
        if (r > maxR) { finalPos.x *= maxR / r; finalPos.z *= maxR / r; }
      } else {
        finalPos.x = clamp(finalPos.x, -this.arena.bounds.x - 1, this.arena.bounds.x + 1);
        finalPos.z = clamp(finalPos.z, -this.arena.bounds.z - 1, this.arena.bounds.z + 1);
      }
    }
    finalPos.y = Math.max(0.9, finalPos.y);
    const k = 1 - Math.exp(-7 * dt);
    this.camPos.lerp(finalPos, k);
    this.camLook.lerp(target, k);
    this.applyCameraShake(dt);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
    this.camera.fov += ((this.baseFov + this.fovPunch) - this.camera.fov) * (1 - Math.exp(-8 * dt));
    this.camera.updateProjectionMatrix();
    this.fovPunch *= Math.exp(-7 * dt);
  }

  applyCameraShake(dt) {
    if (this.shakeAmt > 0.001) {
      this.camPos.x += (Math.random() - 0.5) * this.shakeAmt;
      this.camPos.y += (Math.random() - 0.5) * this.shakeAmt * 0.6;
      this.camPos.z += (Math.random() - 0.5) * this.shakeAmt;
      this.shakeAmt *= Math.exp(-6 * dt);
    }
  }
  shake(amt, t = 0.3) { this.shakeAmt = Math.max(this.shakeAmt, amt); }

  // ---------------------------------------------------------------- PROPS / PROJECTILES
  spawnDodgeProp(f, from) {
    const shapes = ['flipflop', 'sopaipilla', 'banana', 'cone', 'ball', 'paper'];
    const shape = shapes[Math.floor(Math.random() * shapes.length)];
    const colors = ['#ff8fb1', '#e8b04a', '#ffe066', '#ff7a18', '#ffffff', '#dfe6f5'];
    let mesh;
    if (shape === 'banana') {
      mesh = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.08, 6, 10, Math.PI * 1.1), new THREE.MeshToonMaterial({ color: 0xffe066 }));
    } else if (shape === 'cone') {
      mesh = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.55, 8), new THREE.MeshToonMaterial({ color: 0xff7a18 }));
    } else if (shape === 'ball') {
      mesh = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), new THREE.MeshToonMaterial({ color: 0xffffff }));
    } else if (shape === 'paper') {
      mesh = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.02, 0.55), new THREE.MeshToonMaterial({ color: 0xffffff }));
    } else {
      mesh = propMesh(shape, colors[Math.floor(Math.random() * colors.length)]);
    }
    const src = from || f.pos;
    mesh.position.set(src.x - Math.sin(f.yaw) * 0.2, 0.35, src.z - Math.cos(f.yaw) * 0.2);
    this.scene.add(mesh);
    this.props.push({ mesh, t: 0, life: 7, spin: (Math.random() - 0.5) * 4 });
    if (this.props.length > 10) { const p = this.props.shift(); this.scene.remove(p.mesh); }
    this.fx.dust(mesh.position.clone(), 5);
  }

  updateProps(dt) {
    for (let i = this.props.length - 1; i >= 0; i--) {
      const p = this.props[i]; p.t += dt;
      p.mesh.rotation.y += p.spin * dt;
      if (p.t > p.life) { this.scene.remove(p.mesh); this.props.splice(i, 1); }
    }
  }

  updateProjectiles(dt) {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;
      const opp = this.fighters[1 - p.owner.playerIndex];
      if (opp && p.homing > 0) {
        const want = V(opp.pos.x - p.pos.x, 0, opp.pos.z - p.pos.z).normalize().multiplyScalar(14);
        p.vel.x += (want.x - p.vel.x) * Math.min(1, dt * p.homing);
        p.vel.z += (want.z - p.vel.z) * Math.min(1, dt * p.homing);
      }
      p.pos.addScaledVector(p.vel, dt);
      p.mesh.rotation.y += dt * 9;
      p.mesh.rotation.x += dt * 3;
      if (Math.random() < 0.7) this.fx.burst(p.pos.clone(), p.color, 1, { speed: 0.6, up: 0.2, life: 0.3, grav: 0 });
      const hit = opp && Math.hypot(opp.pos.x - p.pos.x, opp.pos.z - p.pos.z) < 0.85 && Math.abs(opp.pos.y + 1 - p.pos.y) < 1.4;
      if (hit) {
        opp.takeHit(p.dmg * p.owner.data.stats.power, { from: p.owner, kb: 2.2, guard: 20, color: p.color, status: p.status, dur: p.dur });
        this.hitstop = Math.max(this.hitstop, 0.05);
        this.shake(0.25, 0.2);
        this.fx.burst(p.pos.clone(), p.color, 24, { speed: 5, up: 1.5, life: 0.6 });
        this.fx.ring(p.pos.clone(), p.color, 2.2, 0.35);
        this.removeProjectile(i);
        continue;
      }
      if (this.arena && this.arena.hitCrates) this.arena.hitCrates(p.pos, 0.9, 20, this);
      if (p.life <= 0 || Math.abs(p.pos.x) > 26 || Math.abs(p.pos.z) > 26) this.removeProjectile(i);
    }
  }
  removeProjectile(i) { const p = this.projectiles[i]; this.scene.remove(p.mesh); this.projectiles.splice(i, 1); }

  updateTransient(dt) {
    for (let i = this.transient.length - 1; i >= 0; i--) {
      const t = this.transient[i]; t.t += dt;
      if (t.type === 'fall') {
        const f = t.t / t.dur;
        t.mesh.position.y = t.y0 * (1 - f) + 0.6;
        t.mesh.rotation.y += dt * 6;
      } else if (t.type === 'fade') {
        t.mesh.material.opacity = Math.max(0, 0.85 * (1 - t.t / t.dur));
        t.mesh.scale.x = t.mesh.scale.z = 1 + t.t * 1.5;
      }
      if (t.t > t.dur) { this.scene.remove(t.mesh); this.transient.splice(i, 1); }
    }
  }

  pushOutProps(f) {
    if (!this.arena || !this.arena.crates) return;
    for (const c of this.arena.crates) {
      if (!c.alive) continue;
      const dx = f.pos.x - c.x, dz = f.pos.z - c.z;
      const d = Math.hypot(dx, dz);
      const min = 0.45 + c.r;
      if (d < min && d > 0.001) { f.pos.x += (dx / d) * (min - d); f.pos.z += (dz / d) * (min - d); }
    }
  }

  clampToArena(pos) {
    if (!this.arena) return;
    const b = this.arena.bounds;
    if (b.type === 'circle') {
      const d = Math.hypot(pos.x, pos.z);
      if (d > b.r) { pos.x *= b.r / d; pos.z *= b.r / d; }
    } else {
      pos.x = clamp(pos.x, -b.x, b.x);
      pos.z = clamp(pos.z, -b.z, b.z);
    }
    // Pared invisible compartida: la separación nunca supera lo que la
    // cámara puede encuadrar. Se aplica después de cada movimiento, incluido
    // dash, lanzamiento y teletransporte.
    const owner = this.fighters.find(f => f.pos === pos);
    const other = owner && this.fighters.find(f => f !== owner);
    if (owner && other && !owner.ko && !other.ko) {
      const maxSep = 7.8;
      const dx = owner.pos.x - other.pos.x;
      const dz = owner.pos.z - other.pos.z;
      const d = Math.hypot(dx, dz);
      if (d > maxSep) {
        const s = maxSep / d;
        owner.pos.x = other.pos.x + dx * s;
        owner.pos.z = other.pos.z + dz * s;
      }
    }
  }

  toast(player, text) { this.ui.toast(player, text); }

  pushHud() {
    const now = performance.now();
    if (now - this.lastHud < 50) return;
    this.lastHud = now;
    const [a, b] = this.fighters;
    if (!a || !b) return;
    this.ui.hud({
      p1: { hp: a.hp, max: a.maxHp, en: a.energy, guard: a.guard, combo: a.combo, wins: this.wins[0], blind: a.status.blind, confuse: a.status.confuse },
      p2: { hp: b.hp, max: b.maxHp, en: b.energy, guard: b.guard, combo: b.combo, wins: this.wins[1], blind: b.status.blind, confuse: b.status.confuse },
      timer: this.timer, round: this.round, state: this.state
    });
  }
}
