import * as THREE from './vendor/three.module.js';

function noiseTexture(base, spots, crack, size = 512) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d');
  g.fillStyle = base; g.fillRect(0, 0, size, size);
  for (let i = 0; i < 5000; i++) {
    const a = Math.random() * 0.10;
    g.fillStyle = `rgba(${spots[0]},${spots[1]},${spots[2]},${a})`;
    const r = Math.random() * 10 + 1;
    g.fillRect(Math.random() * size, Math.random() * size, r, r);
  }
  if (crack) {
    g.strokeStyle = crack; g.lineWidth = 2;
    for (let i = 0; i < 16; i++) {
      g.beginPath();
      let x = Math.random() * size, y = Math.random() * size;
      g.moveTo(x, y);
      for (let j = 0; j < 8; j++) { x += (Math.random() - 0.5) * 60; y += (Math.random() - 0.5) * 60; g.lineTo(x, y); }
      g.globalAlpha = 0.35 + Math.random() * 0.4; g.stroke(); g.globalAlpha = 1;
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const mat = (color, opt = {}) => new THREE.MeshStandardMaterial({ color, roughness: opt.rough ?? 0.85, metalness: opt.metal ?? 0.05, flatShading: opt.flat ?? true, emissive: opt.emissive ?? 0x000000, emissiveIntensity: opt.ei ?? 1 });
const box = (w, h, d, m) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);


// ---------------------------------------------------------------- CIELO
function skyDome(top, mid, bottom, stars = 0) {
  const geo = new THREE.SphereGeometry(140, 32, 20);
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      cTop: { value: new THREE.Color(top) },
      cMid: { value: new THREE.Color(mid) },
      cBot: { value: new THREE.Color(bottom) }
    },
    vertexShader: `varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `uniform vec3 cTop; uniform vec3 cMid; uniform vec3 cBot; varying vec3 vP;
      void main(){
        float h = clamp(vP.y / 140.0, -1.0, 1.0);
        vec3 c = h > 0.12 ? mix(cMid, cTop, smoothstep(0.12, 0.85, h)) : mix(cBot, cMid, smoothstep(-0.25, 0.12, h));
        gl_FragColor = vec4(c, 1.0);
      }`
  });
  const mesh = new THREE.Mesh(geo, m);
  mesh.renderOrder = -10;
  if (stars) {
    const sp = new Float32Array(stars * 3);
    for (let i = 0; i < stars; i++) {
      const a = Math.random() * Math.PI * 2, e = Math.random() * 0.8 + 0.12, r = 120;
      sp[i*3] = Math.cos(a) * Math.cos(e) * r;
      sp[i*3+1] = Math.sin(e) * r;
      sp[i*3+2] = Math.sin(a) * Math.cos(e) * r;
    }
    const g2 = new THREE.BufferGeometry(); g2.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    const pts = new THREE.Points(g2, new THREE.PointsMaterial({ color: 0xcfe0ff, size: 0.9, transparent: true, opacity: 0.8, depthWrite: false, fog: false }));
    mesh.add(pts);
  }
  return mesh;
}

let _moteTex = null;
function moteTexture() {
  if (_moteTex) return _moteTex;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.4, 'rgba(255,255,255,.55)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  _moteTex = new THREE.CanvasTexture(c);
  return _moteTex;
}

// polvo ambiental flotante
function motes(color, count, spread, height, size = 0.09) {
  const pos = new Float32Array(count * 3);
  const seed = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2, r = Math.random() * spread;
    pos[i*3] = Math.cos(a) * r; pos[i*3+1] = Math.random() * height; pos[i*3+2] = Math.sin(a) * r;
    seed[i] = Math.random() * 10;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat2 = new THREE.PointsMaterial({ color, size: size * 1.6, map: moteTexture(), transparent: true, opacity: 0.4, depthWrite: false, blending: THREE.AdditiveBlending });
  const pts = new THREE.Points(geo, mat2);
  pts.userData.update = (dt, t) => {
    const p = geo.attributes.position.array;
    for (let i = 0; i < count; i++) {
      p[i*3] += Math.sin(t * 0.4 + seed[i]) * dt * 0.18;
      p[i*3+1] += Math.cos(t * 0.3 + seed[i]) * dt * 0.10 + dt * 0.05;
      p[i*3+2] += Math.cos(t * 0.35 + seed[i] * 1.3) * dt * 0.18;
      if (p[i*3+1] > height) p[i*3+1] = 0;
    }
    geo.attributes.position.needsUpdate = true;
  };
  return pts;
}

// ---------------------------------------------------------------- VOLCÁN
function buildVolcano(scene) {
  const g = new THREE.Group();
  g.add(skyDome(0x0d0610, 0x2e1009, 0x7a2a10, 220));
  const mot = motes(0xffb066, 120, 13, 6, 0.10); g.add(mot);
  const floorTex = noiseTexture('#3c332c', [110, 86, 70], 'rgba(255,120,30,.30)');
  floorTex.repeat.set(3, 3);
  const floorMat = new THREE.MeshStandardMaterial({ map: floorTex, color: 0xffffff, roughness: 1, metalness: 0, flatShading: false });
  const floor = new THREE.Mesh(new THREE.CylinderGeometry(13, 13.6, 1.0, 64, 1), floorMat);
  floor.receiveShadow = true;
  floor.position.y = -0.5; floor.receiveShadow = true; g.add(floor);

  const rim = new THREE.Mesh(new THREE.TorusGeometry(13.1, 0.34, 8, 64), mat(0x3a2a22, { rough: 1 }));
  rim.rotation.x = Math.PI / 2; rim.position.y = 0.02; g.add(rim);

  // lava moat
  const lava = new THREE.Mesh(new THREE.RingGeometry(13.3, 34, 64, 1), new THREE.MeshBasicMaterial({ color: 0xff5a12, side: THREE.DoubleSide }));
  lava.rotation.x = -Math.PI / 2; lava.position.y = -0.75; g.add(lava);
  const lavaGlow = new THREE.Mesh(new THREE.RingGeometry(13.2, 21, 64, 1), new THREE.MeshBasicMaterial({ color: 0xffb347, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false }));
  lavaGlow.rotation.x = -Math.PI / 2; lavaGlow.position.y = -0.6; g.add(lavaGlow);

  // distant volcano
  const cone = new THREE.Mesh(new THREE.ConeGeometry(16, 26, 9, 3), mat(0x241512, { rough: 1 }));
  cone.position.set(-4, 6, -46); g.add(cone);
  const crater = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 4.4, 1.2, 12), new THREE.MeshBasicMaterial({ color: 0xff7a18 }));
  crater.position.set(-4, 19.1, -46); g.add(crater);
  const glow = new THREE.PointLight(0xff5a12, 2.2, 80); glow.position.set(-4, 20, -46); g.add(glow);
  const warm = new THREE.PointLight(0xffb066, 1.35, 34); warm.position.set(0, 7, 2); g.add(warm);

  // grietas de lava en el suelo
  const crackMat = new THREE.MeshBasicMaterial({ color: 0xff7a20, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  for (let i = 0; i < 26; i++) {
    const a = Math.random() * Math.PI * 2, r = 3 + Math.random() * 8.4;
    const len = 0.5 + Math.random() * 1.4;
    const cr = new THREE.Mesh(new THREE.PlaneGeometry(0.035 + Math.random() * 0.05, len * 0.6), crackMat);
    cr.rotation.x = -Math.PI / 2; cr.rotation.z = Math.random() * Math.PI;
    cr.position.set(Math.cos(a) * r, 0.035, Math.sin(a) * r);
    g.add(cr);
  }
  // formaciones rocosas altas para dar profundidad
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2 + 0.3;
    const r = 19 + Math.random() * 8;
    const sc = 1.6 + Math.random() * 2.4;
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(sc, 0), mat(0x2a1c18, { rough: 1 }));
    rock.position.set(Math.cos(a) * r, sc * 0.35 - 0.6, Math.sin(a) * r);
    rock.rotation.set(Math.random(), Math.random(), Math.random());
    rock.scale.y = 0.7 + Math.random() * 0.9;
    g.add(rock);
  }
  // montañas lejanas
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    const m2 = new THREE.Mesh(new THREE.ConeGeometry(9 + Math.random() * 8, 12 + Math.random() * 12, 5, 1), new THREE.MeshBasicMaterial({ color: 0x1c0d0a }));
    m2.position.set(Math.cos(a) * 62, 3, Math.sin(a) * 62);
    g.add(m2);
  }

  // rocks
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2 + Math.random() * 0.2;
    const r = 11.4 + Math.random() * 1.0;
    const s = 0.5 + Math.random() * 1.1;
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(s, 0), mat(0x342a26, { rough: 1 }));
    rock.position.set(Math.cos(a) * r, s * 0.45, Math.sin(a) * r);
    rock.rotation.set(Math.random(), Math.random(), Math.random());
    g.add(rock);
  }

  // embers
  const N = 380;
  const pos = new Float32Array(N * 3), vel = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const a = Math.random() * Math.PI * 2, r = 3 + Math.random() * 22;
    pos[i * 3] = Math.cos(a) * r; pos[i * 3 + 1] = Math.random() * 12; pos[i * 3 + 2] = Math.sin(a) * r;
    vel[i] = 0.5 + Math.random() * 1.4;
  }
  const eg = new THREE.BufferGeometry(); eg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const embers = new THREE.Points(eg, new THREE.PointsMaterial({ color: 0xff9a3d, size: 0.13, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
  g.add(embers);

  // hazard warning + pillar
  const warn = new THREE.Mesh(new THREE.RingGeometry(1.6, 2.4, 40), new THREE.MeshBasicMaterial({ color: 0xff3b1f, transparent: true, opacity: 0.75, side: THREE.DoubleSide, depthWrite: false }));
  warn.rotation.x = -Math.PI / 2; warn.position.y = 0.06; warn.visible = false; g.add(warn);
  const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.78, 2.2, 14, 1, true), new THREE.MeshBasicMaterial({ color: 0xffb347, transparent: true, opacity: 0.26, blending: THREE.AdditiveBlending, side: THREE.FrontSide, depthWrite: false }));
  pillar.position.y = 1.1; pillar.visible = false; g.add(pillar);
  const pillarCore = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.42, 2.5, 12, 1, true), new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.42, blending: THREE.AdditiveBlending, side: THREE.FrontSide, depthWrite: false }));
  pillarCore.position.y = 1.25; pillarCore.visible = false; g.add(pillarCore);

  // invisible camera walls
  const colliders = [];
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2;
    const w = box(4.4, 9, 0.6, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
    w.position.set(Math.cos(a) * 13.4, 4, Math.sin(a) * 13.4); w.rotation.y = -a + Math.PI / 2;
    w.userData.cameraBlocker = true; g.add(w); colliders.push(w);
  }

  const hazard = { timer: 6.5, warnT: 0, active: 0, x: 0, z: 0, state: 'idle' };
  let t = 0;

  return {
    id: 'volcano', group: g, bounds: { type: 'circle', r: 12.0 },
    spawns: [{ x: -2.7, z: 0.2 }, { x: 2.7, z: 0.2 }],
    colliders, crates: [],
    fog: { color: 0x3a1409, near: 9, far: 46 }, bg: 0x1a0a08,
    update(dt, match) {
      t += dt;
      mot.userData.update(dt, t);
      const p = eg.attributes.position.array;
      for (let i = 0; i < N; i++) {
        p[i * 3 + 1] += vel[i] * dt;
        p[i * 3] += Math.sin(t * 0.7 + i) * dt * 0.3;
        if (p[i * 3 + 1] > 13) { p[i * 3 + 1] = -0.2; const a = Math.random() * Math.PI * 2, r = 3 + Math.random() * 20; p[i * 3] = Math.cos(a) * r; p[i * 3 + 2] = Math.sin(a) * r; }
      }
      eg.attributes.position.needsUpdate = true;
      lavaGlow.material.opacity = 0.45 + Math.sin(t * 1.6) * 0.12;
      crater.material.color.setHSL(0.06 + Math.sin(t * 2) * 0.01, 1, 0.55);

      if (match && match.state === 'fight' && !match.paused) {
        if (hazard.state === 'idle') {
          hazard.timer -= dt;
          if (hazard.timer <= 0) {
            const f = match.fighters[Math.floor(Math.random() * 2)];
            hazard.x = f.pos.x + (Math.random() - 0.5) * 3.2;
            hazard.z = f.pos.z + (Math.random() - 0.5) * 3.2;
            const d = Math.hypot(hazard.x, hazard.z); if (d > 10.5) { hazard.x *= 10.5 / d; hazard.z *= 10.5 / d; }
            warn.position.set(hazard.x, 0.06, hazard.z); warn.visible = true;
            hazard.state = 'warn'; hazard.warnT = 0;
          }
        } else if (hazard.state === 'warn') {
          hazard.warnT += dt;
          const f = hazard.warnT / 1.35;
          warn.scale.setScalar(0.6 + f * 0.55);
          warn.material.opacity = 0.35 + Math.abs(Math.sin(hazard.warnT * 14)) * 0.5;
          if (hazard.warnT > 1.35) {
            warn.visible = false; hazard.state = 'burst'; hazard.active = 0.45;
            pillar.position.set(hazard.x, 1.1, hazard.z); pillarCore.position.set(hazard.x, 1.25, hazard.z);
            pillar.visible = pillarCore.visible = true;
            match.areaDamage(hazard.x, hazard.z, 2.9, 62, 'burn', '#ff7a18', null);
            match.fx.burst(new THREE.Vector3(hazard.x, 0.6, hazard.z), '#ff9a3d', 60, { speed: 7, up: 3, life: 0.9, grav: 6 });
            match.fx.ring(new THREE.Vector3(hazard.x, 0.2, hazard.z), '#ffb347', 6, 0.55);
            match.shake(0.55, 0.5);
            match.audio.hit(1.6);
            hazard.timer = 7.5 + Math.random() * 3;
          }
        } else if (hazard.state === 'burst') {
          hazard.active -= dt;
          const k = 1 - hazard.active / 0.45;
          pillar.scale.set(1 + k * 0.4, 1 + k * 0.5, 1 + k * 0.4);
          pillar.material.opacity = 0.45 * (1 - k);
          pillarCore.material.opacity = 0.6 * (1 - k);
          if (hazard.active <= 0) { pillar.visible = pillarCore.visible = false; hazard.state = 'idle'; }
        }
      } else if (warn.visible) { warn.visible = false; pillar.visible = pillarCore.visible = false; hazard.state = 'idle'; hazard.timer = 7; }
    },
    reset() { hazard.state = 'idle'; hazard.timer = 6; warn.visible = false; pillar.visible = pillarCore.visible = false; }
  };
}

// ---------------------------------------------------------------- PUERTO
function buildPort(scene) {
  const g = new THREE.Group();
  g.add(skyDome(0x081426, 0x16324c, 0x2a4a5e, 260));
  const mot = motes(0xbfe0ff, 90, 14, 7, 0.085); g.add(mot);
  const floorTex = noiseTexture('#4a5058', [110, 116, 124], 'rgba(0,0,0,.22)');
  floorTex.repeat.set(6, 4);
  const floor = box(32, 1.0, 19, new THREE.MeshStandardMaterial({ map: floorTex, color: 0xb8c2cc, roughness: 0.95, metalness: 0.08 }));
  floor.receiveShadow = true;
  floor.position.y = -0.5; g.add(floor);
  const edge = box(32, 0.6, 0.9, mat(0x3a424c, { metal: 0.3 })); edge.position.set(0, 0.12, -9.1); g.add(edge);

  // water
  const wgeo = new THREE.PlaneGeometry(260, 260, 40, 40);
  const water = new THREE.Mesh(wgeo, new THREE.MeshStandardMaterial({ color: 0x0d3a55, roughness: 0.22, metalness: 0.55, emissive: 0x061a2a, emissiveIntensity: 0.7 }));
  water.rotation.x = -Math.PI / 2; water.position.y = -1.9; g.add(water);
  const base = wgeo.attributes.position.array.slice();

  // bollards along the dock edge
  for (let i = -4; i <= 4; i++) {
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.26, 0.65, 10), mat(0x6a4a2b, { metal: 0.55 }));
    b.position.set(i * 3.4, 0.33, -8.5); g.add(b);
  }

  // containers framing the arena
  const colors = [0xa8452f, 0x2f6a8a, 0x3f6a45, 0xb8862f, 0x6a3f7a];
  const colliders = [];
  const cont = (x, z, w, h, d, c, ry = 0, y = null) => {
    const m = box(w, h, d, mat(c, { metal: 0.35, rough: 0.72 }));
    m.position.set(x, y == null ? h / 2 : y, z); m.rotation.y = ry; g.add(m);
    const frame = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(w, h, d)), new THREE.LineBasicMaterial({ color: 0x0a0f14, transparent: true, opacity: 0.5 }));
    frame.position.copy(m.position); frame.rotation.copy(m.rotation); g.add(frame);
    colliders.push(m); return m;
  };
  cont(-10.4, -6.4, 6.4, 2.7, 2.6, colors[0]);
  cont(-10.4, -3.5, 6.4, 2.7, 2.6, colors[1]);
  cont(-10.4, -6.4, 6.4, 2.7, 2.6, colors[2], 0, 4.05);
  cont(10.4, -6.4, 6.4, 2.7, 2.6, colors[3]);
  cont(10.4, -3.5, 6.4, 2.7, 2.6, colors[4]);
  cont(-13.0, 3.2, 6.2, 2.7, 2.6, colors[3], Math.PI / 2);
  cont(13.0, 4.4, 6.2, 2.7, 2.6, colors[1], Math.PI / 2);

  // crane silhouette
  const craneMat = new THREE.MeshBasicMaterial({ color: 0x2f4152 });
  const mast = box(1.3, 21, 1.3, craneMat); mast.position.set(13.5, 10.5, -13); g.add(mast);
  const arm = box(20, 1.1, 1.1, craneMat); arm.position.set(4.5, 20.4, -13); g.add(arm);
  const cable = box(0.08, 7.5, 0.08, mat(0x0e141b)); cable.position.set(-3.0, 16.4, -13); g.add(cable);
  const hook = box(1.0, 0.8, 1.0, mat(0xc9a227, { metal: 0.7 })); hook.position.set(-3.0, 12.3, -13); g.add(hook);
  for (const x of [13.5, 5, -3]) { const l = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff3b1f })); l.position.set(x, 21.1, -13); g.add(l); }
  for (let i = 0; i < 6; i++) { const l = new THREE.Mesh(new THREE.SphereGeometry(0.1, 6, 5), new THREE.MeshBasicMaterial({ color: 0xffd08a })); l.position.set(-4 + i * 3.4, 19.8, -12.4); g.add(l); }

  // ship silhouette + city lights
  const ship = box(26, 4.2, 7, mat(0x5d7c99, { metal: 0.3 })); ship.position.set(-13, 0.9, -30); g.add(ship);
  const bow = box(6, 4.2, 7, mat(0x5d7c99, { metal: 0.3 })); bow.position.set(-27, 0.9, -30); bow.rotation.z = 0.32; g.add(bow);
  const cabin = box(6, 5, 5, mat(0x506c85, { metal: 0.2 })); cabin.position.set(-21, 5.4, -30); g.add(cabin);
  const shipLight = new THREE.PointLight(0xffd9a0, 1.6, 26); shipLight.position.set(-19, 7.5, -26); g.add(shipLight);
  const deck = box(24, 0.16, 6.4, new THREE.MeshBasicMaterial({ color: 0x8fa8bd })); deck.position.set(-13, 3.0, -30); g.add(deck);
  const funnel = box(2, 4, 2, mat(0x2a2a2a, { metal: 0.3 })); funnel.position.set(-15, 6.4, -30); g.add(funnel);
  for (let i = 0; i < 8; i++) { const w = box(0.55, 0.4, 0.1, new THREE.MeshBasicMaterial({ color: 0xffd08a })); w.position.set(-22.5 + i * 0.85, 6.0, -27.4); g.add(w); }
  for (let i = 0; i < 16; i++) { const w = box(0.4, 0.28, 0.1, new THREE.MeshBasicMaterial({ color: i % 3 ? 0xffcf8a : 0xbfe4ff })); w.position.set(-25 + i * 1.5, 2.1, -26.45); g.add(w); }
  for (let i = 0; i < 22; i++) { const l = box(0.6 + Math.random(), 0.5 + Math.random() * 1.6, 0.3, new THREE.MeshBasicMaterial({ color: Math.random() < 0.7 ? 0xffb066 : 0x9fd8ff })); l.position.set(-55 + Math.random() * 110, 1 + Math.random() * 3, -48 - Math.random() * 16); g.add(l); }

  // moon
  const moon = new THREE.Mesh(new THREE.SphereGeometry(5.5, 24, 18), new THREE.MeshBasicMaterial({ color: 0xf2f6ff }));
  moon.position.set(-14, 19, -54); g.add(moon);
  const halo = new THREE.Mesh(new THREE.SphereGeometry(7.4, 20, 16), new THREE.MeshBasicMaterial({ color: 0x9fc8ff, transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false }));
  halo.position.copy(moon.position); halo.scale.setScalar(1.5); g.add(halo);
  const starGeo = new THREE.BufferGeometry(); const sp = new Float32Array(300 * 3);
  for (let i = 0; i < 300; i++) { sp[i * 3] = (Math.random() - 0.5) * 240; sp[i * 3 + 1] = 14 + Math.random() * 70; sp[i * 3 + 2] = -40 - Math.random() * 100; }
  starGeo.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  g.add(new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xcfe0ff, size: 0.35, transparent: true, opacity: 0.85 })));

  // dock lamps
  for (const [x, z] of [[-9.5, 8.2], [9.5, 8.2], [-9.5, -7.6], [9.5, -7.6]]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 7.0, 8), mat(0x2a3038, { metal: 0.5 }));
    pole.position.set(x, 3.5, z); g.add(pole);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.3, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffe6a8 }));
    lamp.position.set(x, 7.1, z); g.add(lamp);
    const pl = new THREE.PointLight(0xffd08a, 1.7, 18); pl.position.set(x, 6.8, z); g.add(pl);
  }

  // breakable crates
  const crates = [];
  const crateSpots = [[-5.2, 1.0], [5.2, 1.0], [-6.0, -2.8], [6.0, -2.8], [-2.6, -5.6], [2.8, -5.6]];
  for (const [x, z] of crateSpots) {
    const m = box(1.15, 1.15, 1.15, new THREE.MeshStandardMaterial({ color: 0x9a6634, roughness: 0.95, flatShading: true }));
    m.position.set(x, 0.58, z); m.rotation.y = Math.random() * 0.5; m.castShadow = true; m.receiveShadow = true; g.add(m);
    const strap = box(1.2, 0.14, 1.2, mat(0x4a3a24)); strap.position.copy(m.position); strap.rotation.copy(m.rotation); g.add(strap);
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1.15, 1.15, 1.15)), new THREE.LineBasicMaterial({ color: 0x2a1a0a, transparent: true, opacity: 0.7 }));
    edges.position.copy(m.position); edges.rotation.copy(m.rotation); g.add(edges);
    crates.push({ mesh: m, strap, edges, x, z, r: 0.85, hp: 26, alive: true, respawn: 0 });
  }

  // invisible perimeter
  const walls = [];
  const wall = (x, z, w, ry) => { const m = box(w, 9, 0.6, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })); m.position.set(x, 4.5, z); m.rotation.y = ry; m.userData.cameraBlocker = true; g.add(m); walls.push(m); };
  wall(0, -10.2, 32, 0); wall(0, 10.2, 32, 0); wall(-15.2, 0, 21, Math.PI / 2); wall(15.2, 0, 21, Math.PI / 2);
  for (const c of colliders) c.userData.cameraBlocker = true;

  let t = 0;
  return {
    id: 'port', group: g, bounds: { type: 'box', x: 12.6, z: 8.2 },
    spawns: [{ x: -2.9, z: 0.4 }, { x: 2.9, z: 0.4 }],
    colliders: walls.concat(colliders), crates, camPitch: 0.12,
    fog: { color: 0x102a3e, near: 14, far: 62 }, bg: 0x0a1520,
    update(dt, match) {
      t += dt;
      mot.userData.update(dt, t);
      const arr = wgeo.attributes.position.array;
      for (let i = 0; i < arr.length; i += 3) {
        arr[i + 2] = Math.sin(base[i] * 0.18 + t * 1.3) * 0.35 + Math.cos(base[i + 1] * 0.22 + t * 0.9) * 0.3;
      }
      wgeo.attributes.position.needsUpdate = true;
      water.position.y = -1.9 + Math.sin(t * 0.8) * 0.05;
      for (const c of crates) {
        if (!c.alive) {
          c.respawn -= dt;
          if (c.respawn <= 0) { c.alive = true; c.mesh.visible = c.strap.visible = c.edges.visible = true; c.hp = 26; c.mesh.scale.setScalar(1); }
        }
      }
    },
    hitCrates(pos, radius, damage, match) {
      for (const c of crates) {
        if (!c.alive) continue;
        if (Math.hypot(c.x - pos.x, c.z - pos.z) < radius + c.r) {
          c.hp -= damage;
          if (c.hp <= 0) {
            c.alive = false; c.mesh.visible = c.strap.visible = c.edges.visible = false; c.respawn = 12;
            match.fx.burst(new THREE.Vector3(c.x, 0.6, c.z), '#c99a5b', 26, { speed: 4.5, up: 1.8, life: 0.9, grav: 10 });
            match.fx.dust(new THREE.Vector3(c.x, 0.1, c.z), 10);
            match.audio.hit(0.8);
            const f = match.fighters.find(f => f.pos.distanceTo(new THREE.Vector3(c.x, 0, c.z)) < 2.6);
            if (f) { f.energy = Math.min(100, f.energy + 14); match.fx.text(new THREE.Vector3(c.x, 1.6, c.z), '+ENERGÍA', '#ffd166', 0.8); }
          } else {
            c.mesh.scale.setScalar(0.9 + Math.random() * 0.15);
            match.fx.dust(new THREE.Vector3(c.x, 0.7, c.z), 4);
          }
        }
      }
    },
    reset() { for (const c of crates) { c.alive = true; c.hp = 26; c.mesh.visible = c.strap.visible = c.edges.visible = true; c.mesh.scale.setScalar(1); } }
  };
}

// Arenas adicionales de bajo coste: una sola plataforma despejada, capas de
// fondo y partículas agrupadas. Se mantienen por debajo del presupuesto de
// geometría y no colocan props entre la cámara y los luchadores.
function buildVenue(scene, id, cfg) {
  const g = new THREE.Group();
  g.add(skyDome(cfg.sky[0], cfg.sky[1], cfg.sky[2], cfg.stars ? 120 : 0));
  const dust = motes(cfg.particle, 70, 13, 6, 0.07); g.add(dust);
  const floorTex = noiseTexture(cfg.floor, [90, 100, 110], null, 256);
  floorTex.repeat.set(5, 3);
  const floor = box(30, 0.8, 18, new THREE.MeshStandardMaterial({ map: floorTex, roughness: cfg.rough, metalness: cfg.metal }));
  floor.position.y = -0.4; floor.receiveShadow = true; g.add(floor);
  const backMat = new THREE.MeshStandardMaterial({ color: cfg.back, roughness: 0.9, metalness: 0.05 });
  for (let i = 0; i < 7; i++) {
    const h = 3 + (i % 3) * 1.4;
    const block = box(3.4 + (i % 2), h, 0.9, backMat);
    block.position.set(-12 + i * 4.0, h / 2 - 0.1, -7.2);
    g.add(block);
  }
  const key = new THREE.DirectionalLight(cfg.light, 1.8);
  key.position.set(-4, 8, 6); key.castShadow = true; g.add(key);
  const fill = new THREE.PointLight(cfg.fill, 1.5, 22); fill.position.set(0, 4, 3); g.add(fill);
  const colliders = [];
  const wallMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });
  for (const [x, z, w, d] of [[0, -9.5, 30, .5], [0, 9.5, 30, .5], [-15.5, 0, .5, 19], [15.5, 0, .5, 19]]) {
    const wall = box(w, 8, d, wallMat); wall.position.set(x, 4, z); wall.userData.cameraBlocker = true; g.add(wall); colliders.push(wall);
  }
  return {
    id, group: g, bounds: { type: 'box', x: 12.4, z: 7.7 },
    spawns: [{ x: -2.8, z: 0 }, { x: 2.8, z: 0 }], colliders, crates: [], camPitch: 0.15,
    fog: { color: cfg.fog, near: 12, far: 52 }, bg: cfg.bg,
    update(dt) { dust.userData.update(dt, performance.now() * 0.001); },
    reset() {}
  };
}

export function createArena(id, scene) {
  const extras = {
    campus: { sky: [0x101b2a, 0x3b4d62, 0x926b55], floor: '#555a60', back: 0x263443, light: 0xffd2a1, fill: 0xaad4ff, particle: 0xd9b38c, fog: 0x354657, bg: 0x182331, rough: 0.9, metal: 0.05, stars: false },
    street: { sky: [0x050812, 0x14263d, 0x452b45], floor: '#282d38', back: 0x182235, light: 0x91b9ff, fill: 0xff4fa3, particle: 0x9fc8ff, fog: 0x172238, bg: 0x080d18, rough: 0.55, metal: 0.25, stars: true },
    warehouse: { sky: [0x11151b, 0x30343a, 0x48433d], floor: '#45474a', back: 0x25282c, light: 0xffc27d, fill: 0x9fb8c8, particle: 0xd4c0a0, fog: 0x30353b, bg: 0x15181d, rough: 0.8, metal: 0.35, stars: false },
    snow_temple: { sky: [0x071326, 0x264b72, 0xb4d7ef], floor: '#9caebe', back: 0x49627b, light: 0xd9eeff, fill: 0x8fc9ff, particle: 0xeaf7ff, fog: 0x7f9db7, bg: 0x1b3148, rough: 0.95, metal: 0.05, stars: true },
    neon_rooftop: { sky: [0x03030b, 0x161339, 0x5d194f], floor: '#242137', back: 0x301f4d, light: 0xff4fd8, fill: 0x4fd7ff, particle: 0xff7ad9, fog: 0x21173b, bg: 0x090615, rough: 0.48, metal: 0.35, stars: true },
    jungle_ruins: { sky: [0x071d18, 0x1f5a46, 0x7d8b4b], floor: '#3f4c31', back: 0x253b2e, light: 0xb4db83, fill: 0x4fc3a1, particle: 0xb6e38b, fog: 0x315345, bg: 0x10231e, rough: 0.95, metal: 0.02, stars: false },
    sandstorm: { sky: [0x3b2112, 0x95623b, 0xd8a66b], floor: '#8f6742', back: 0x69452c, light: 0xffd19a, fill: 0xff9b55, particle: 0xf0c18d, fog: 0x9f7653, bg: 0x513522, rough: 1, metal: 0, stars: false },
    space_station: { sky: [0x01030b, 0x07152d, 0x142c52], floor: '#343d4d', back: 0x18263b, light: 0x8fc9ff, fill: 0xff6fcf, particle: 0x9fe8ff, fog: 0x15243a, bg: 0x040914, rough: 0.38, metal: 0.72, stars: true },
    night_pitch: { sky: [0x020712, 0x0d2341, 0x244f58], floor: '#244b3a', back: 0x142d31, light: 0xe7f4ff, fill: 0x7bdcff, particle: 0x8fe8ff, fog: 0x183342, bg: 0x07131e, rough: 0.82, metal: 0.12, stars: true },
    gothic_church: { sky: [0x08070e, 0x24223b, 0x5b3044], floor: '#3e3a42', back: 0x282536, light: 0xffcfaa, fill: 0x8da7ff, particle: 0xd7b7ff, fog: 0x2c2939, bg: 0x110f1c, rough: 0.9, metal: 0.18, stars: false },
    kpop_stage: { sky: [0x080413, 0x321055, 0x9a2d79], floor: '#29243c', back: 0x40265b, light: 0xff7bdc, fill: 0x6edbff, particle: 0xffc1f2, fog: 0x301746, bg: 0x10081d, rough: 0.45, metal: 0.42, stars: true }
  };
  const a = id === 'port' ? buildPort(scene) : id === 'volcano' ? buildVolcano(scene) : buildVenue(scene, id, extras[id] || extras.campus);
  scene.add(a.group);
  return a;
}
