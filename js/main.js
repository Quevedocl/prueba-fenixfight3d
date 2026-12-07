import * as THREE from './vendor/three.module.js';
import { GLTFLoader } from './vendor/GLTFLoader.js';
import { Input } from './input.js';
import { UI } from './ui.js';
import { GameAudio } from './audio.js';
import { Match } from './combat.js';
import { CharacterPreviewRenderer } from './character-preview.js';
import { withPaletteVariant } from './procedural-character.js';

const canvas = document.getElementById('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', alpha: false });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.25));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.02;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x070810);
scene.fog = new THREE.Fog(0x070810, 30, 90);
const camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.1, 300);
camera.position.set(0, 4.4, 10);

const hemi = new THREE.HemisphereLight(0xfff0d8, 0x2a3448, 1.25);
scene.add(hemi);
const key = new THREE.DirectionalLight(0xfff2dd, 1.9);
key.position.set(6, 11, 7); scene.add(key);
key.castShadow = true;
key.shadow.mapSize.set(1024, 1024);
key.shadow.camera.left = -9; key.shadow.camera.right = 9;
key.shadow.camera.top = 9; key.shadow.camera.bottom = -9;
key.shadow.camera.near = 1; key.shadow.camera.far = 42;
key.shadow.bias = -0.0004;
key.shadow.normalBias = 0.03;
const fill = new THREE.DirectionalLight(0x9fc8ff, 0.62);
fill.position.set(-8, 6, -6); scene.add(fill);
const rim = new THREE.DirectionalLight(0xff8a3d, 0.55);
rim.position.set(0, 5, -10); scene.add(rim);
const back = new THREE.DirectionalLight(0x8fb8ff, 1.15);
back.position.set(0, 7, -9); scene.add(back); scene.add(back.target);

const input = new Input();
const audio = new GameAudio();
const game = { scene, camera, renderer, input, audio, gltf: null, roster: [], match: null, ui: null };
const characterPreview = new CharacterPreviewRenderer(renderer);
game.renderPortrait = (data, variant = 0) => characterPreview.render(data, variant);
const ui = new UI(game);
game.ui = ui;
const match = new Match(game);
game.match = match;

// Calidad guardada: AUTO adapta resolución; Alta/Media/Baja fijan un techo de coste.
const QUALITY = ['auto', 'alta', 'media', 'baja'];
const QUALITY_LABEL = { auto: 'AUTO', alta: 'ALTA', media: 'MEDIA', baja: 'BAJA' };
let quality = 'auto';
try { quality = localStorage.getItem('fenix.quality') || 'auto'; } catch (_) {}
if (!QUALITY.includes(quality)) quality = 'auto';
let renderScale = quality === 'baja' ? 0.60 : quality === 'media' ? 0.74 : quality === 'alta' ? 1 : 0.72;
let slowMs = 0, fastMs = 0, lastScaleChange = 0;
function applyQuality(next, initial = false) {
  if (next && QUALITY.includes(next)) quality = next;
  if (!initial) { try { localStorage.setItem('fenix.quality', quality); } catch (_) {} }
  // Sombras proyectadas sólo en ALTA; AUTO/MEDIA conservan la sombra de contacto ligera del luchador.
  renderer.shadowMap.enabled = quality === 'alta';
  key.shadow.mapSize.setScalar(quality === 'alta' ? 1024 : 512);
  renderScale = quality === 'baja' ? 0.60 : quality === 'media' ? 0.74 : quality === 'alta' ? 1 : 0.72;
  resizeRenderer();
  game.quality = quality;
  game.qualityLabel = QUALITY_LABEL[quality];
  if (ui.refreshQuality) ui.refreshQuality();
}
function resizeRenderer() {
  const dpr = Math.min(window.devicePixelRatio || 1, 1.1) * renderScale;
  renderer.setPixelRatio(dpr);
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
}
game.setQuality = (q) => applyQuality(q);
game.cycleQuality = () => applyQuality(QUALITY[(QUALITY.indexOf(quality) + 1) % QUALITY.length]);

const perf = {
  shown: false, samples: new Float32Array(180), cursor: 0, count: 0,
  last: performance.now(), frameMs: 0, cpuMs: 0, fps: 0, frames: 0,
  slow20: 0, slow33: 0, calls: 0, triangles: 0, textures: 0,
  reportStart: performance.now(), reportFrames: 0, reportSlow33: 0,
  lastDraw: performance.now(), updateSum: 0, autoSum: 0, monitorAt: 0, textureMB: 0, textureScanAt: 0
};
const perfHud = document.getElementById('perf-hud');
const profiler = {
  push(dt, cpu) {
    perf.frameMs = dt; perf.cpuMs = cpu; perf.fps = dt > 0 ? 1000 / dt : 0;
    perf.samples[perf.cursor] = dt;
    perf.cursor = (perf.cursor + 1) % perf.samples.length;
    perf.count = Math.min(perf.count + 1, perf.samples.length);
    perf.frames++; perf.reportFrames++;
    if (dt > 20) perf.slow20++;
    if (dt > 33) { perf.slow33++; perf.reportSlow33++; }
    if (quality === 'auto' && nowMs - lastScaleChange > 1800) {
      if (dt > 20) { slowMs += dt; fastMs = 0; }
      else if (dt < 15) { fastMs += dt; slowMs = Math.max(0, slowMs - dt * 0.5); }
      else { slowMs = Math.max(0, slowMs - dt * 0.5); fastMs = 0; }
      if (slowMs >= 1000 && renderScale > 0.58) { setScale(Math.max(0.58, renderScale - 0.14)); slowMs = 0; }
      else if (fastMs >= 5000 && renderScale < 1) { setScale(Math.min(1, renderScale + 0.1)); fastMs = 0; }
    }
  },
  draw() {
    perf.calls = renderer.info.render.calls;
    perf.triangles = renderer.info.render.triangles;
    perf.textures = renderer.info.memory.textures;
    const now = performance.now();
    if (now - perf.textureScanAt > 1500) {
      perf.textureScanAt = now;
      const seen = new Set(); let bytes = 0;
      scene.traverse(o => {
        const mats = Array.isArray(o.material) ? o.material : (o.material ? [o.material] : []);
        for (const m of mats) for (const k in m) {
          const t = m[k]; if (!t || !t.isTexture || seen.has(t)) continue; seen.add(t);
          const im = t.image || (t.source && t.source.data);
          const w = im && (im.width || im.videoWidth) || 0, h = im && (im.height || im.videoHeight) || 0;
          if (w && h) bytes += w * h * 4 * (t.generateMipmaps ? 4 / 3 : 1);
        }
      });
      perf.textureMB = bytes / (1024 * 1024);
    }
  },
  renderHud(now) {
    if (!perf.shown || now - perf.monitorAt < 200) return;
    perf.monitorAt = now;
    const vals = [];
    for (let i = 0; i < perf.count; i++) vals.push(perf.samples[i]);
    vals.sort((a, b) => a - b);
    const p99 = vals[Math.min(vals.length - 1, Math.floor(Math.max(0, vals.length - 1) * 0.99))] || 0;
    perfHud.textContent = `FENIX PERF  ·  ${perf.fps.toFixed(0)} FPS  ·  ${perf.frameMs.toFixed(1)} ms/frame  ·  p99 ${p99.toFixed(1)} ms\nDRAW ${perf.calls}  ·  ${perf.triangles.toLocaleString('es-CL')} tris  ·  ${perf.textures} texturas · ~${perf.textureMB.toFixed(1)} MiB  ·  ${(renderScale * 100).toFixed(0)}% escala  ·  calidad ${QUALITY_LABEL[quality]}\nLentos >20 ms: ${perf.slow20}  ·  >33 ms: ${perf.slow33}  ·  F3 ocultar`;
  }
};
let nowMs = performance.now();
function setScale(next) {
  next = Math.round(next * 100) / 100;
  if (next === renderScale) return;
  renderScale = next; lastScaleChange = nowMs; resizeRenderer();
}
window.addEventListener('keydown', e => {
  if (e.code === 'F3') { e.preventDefault(); perf.shown = !perf.shown; perfHud.classList.toggle('hidden', !perf.shown); }
});
applyQuality(quality, true);

game.startMatch = (i1, i2, arenaId) => {
  audio.init();
  const c1 = game.roster[i1] || game.roster[0];
  const selected2 = game.roster[i2] || game.roster[1];
  // Si ambos eligen el mismo luchador, sólo se altera la paleta del P2; stats y movimientos quedan intactos.
  const c2 = c1 && selected2 && c1.id === selected2.id ? withPaletteVariant(selected2, 1) : selected2;
  match.start(c1, c2, arenaId);
  camera.position.set(0, 4.4, 10);
};
game.toTitle = () => {
  match.dispose();
  scene.background = new THREE.Color(0x070810);
  scene.fog = new THREE.Fog(0x070810, 30, 90);
  camera.position.set(0, 4.4, 10);
  camera.fov = 55; camera.updateProjectionMatrix();
  ui.boot();
  audio.stopMusic();
};

const status = document.getElementById('boot-status');
function fail(msg) {
  const l = document.getElementById('loading');
  l.classList.remove('hidden');
  l.innerHTML = `<div style="font-family:Impact,sans-serif;font-size:28px;color:#ff7a18;letter-spacing:2px">ERROR AL CARGAR</div><div style="font-size:12px;color:#9aa6bb;max-width:520px;text-align:center;line-height:1.6">${msg}</div>`;
}
const fighterModelPromise = new GLTFLoader().loadAsync('assets/models/manu_3d_pilot_replacement_rigged.glb?v=1')
  .catch(err => { console.warn('MANU GLB no disponible; se usará su modelo procedural:', err); return null; });
Promise.all([
  fetch('assets/characters.json?v=12').then(r => { if (!r.ok) throw new Error('characters.json ' + r.status); return r.json(); }),
  fighterModelPromise
]).then(([data, manuGLTF]) => {
  game.gltf = manuGLTF;
  characterPreview.modelGLTF = manuGLTF;
  game.roster = data.roster;
  ui.setRoster(data.roster);
  ui.boot();
  status.textContent = manuGLTF ? 'LISTO · 21 LUCHADORES · MANU 3D' : 'LISTO · 21 LUCHADORES';
  document.getElementById('loading').classList.add('hidden');
  window.__fenix = { game, input, ui, match, roster: data.roster, characterPreview, THREE, ready: true, manual: false };
  window.__fenix.step = (n = 1, dt = 1 / 60) => {
    window.__fenix.manual = true;
    for (let i = 0; i < n; i++) match.update(dt);
  };
  window.__fenix.tick = (n = 1, dt = 1 / 60) => {
    window.__fenix.manual = true;
    for (let i = 0; i < n; i++) { input.pollFrame(dt); input.update(dt); ui.update(dt); if (ui.mode === 'fight' && match.fighters.length) match.update(dt); input.endFrame(); }
    renderer.render(scene, camera); profiler.draw();
  };
  console.log('FENIX ready', data.roster.length, 'fighters');
}).catch(err => { console.error(err); fail(String(err && err.message || err)); });

function unlock() { audio.init(); audio.startMusic(); window.removeEventListener('pointerdown', unlock); window.removeEventListener('keydown', unlock); }
window.addEventListener('pointerdown', unlock);
window.addEventListener('keydown', unlock);

const FIXED_DT = 1 / 60;
let last = performance.now(), accumulator = 0;
function frame(now) {
  nowMs = now;
  const raw = Math.max(0, (now - last) / 1000);
  last = now;
  const elapsed = Math.min(0.1, raw);
  accumulator = Math.min(accumulator + elapsed, FIXED_DT * 5);
  back.position.set(camera.position.x * -0.85, 7.5, camera.position.z * -0.85);
  back.target.position.set(0, 1.1, 0);
  if (!window.__fenix?.manual) {
    input.pollFrame(elapsed);
    input.update(elapsed);
    let steps = 0;
    const upd0 = performance.now();
    while (accumulator >= FIXED_DT && steps < 5) {
      ui.update(FIXED_DT);
      if (ui.mode === 'fight' && match.fighters.length) match.update(FIXED_DT);
      else if (match.fighters.length) { match.updateCamera && match.updateCamera(FIXED_DT, true); match.fx.update(FIXED_DT, camera); }
      accumulator -= FIXED_DT; steps++;
      // Los botones de borde y la navegación sólo se consumen en el primer paso simulado.
      input.endFrame();
    }
    perf.updateSum = performance.now() - upd0;
  }
  const liveChars = ui.mode === 'select' ? [game.roster[ui.cursor[0]], game.roster[ui.cursor[1]]] : null;
  const otherPick = liveChars && liveChars[0]?.id === liveChars[1]?.id;
  characterPreview.updateSelection(liveChars, elapsed, [0, otherPick ? 1 : 0]);
  const t0 = performance.now();
  renderer.render(scene, camera);
  const renderCpu = performance.now() - t0;
  profiler.draw();
  profiler.push(elapsed * 1000, renderCpu);
  profiler.renderHud(now);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
addEventListener('resize', resizeRenderer);
window.__fenixFps = () => perf.fps;
