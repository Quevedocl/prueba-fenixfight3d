import * as THREE from './vendor/three.module.js';

// Perillas de look: moverlas cambia todo el roster sin tocar las mecánicas.
export const PROCEDURAL_LOOK = Object.freeze({
  outlineScale: 1.035, outlineColor: 0x080b13,
  rimPower: 2.3, rimIntensity: 0.34, toonContrast: 0.20,
  textureSize: 128
});

const MATERIALS = new Map();
const SHARED_OUTLINE = new THREE.MeshBasicMaterial({ color: PROCEDURAL_LOOK.outlineColor, side: THREE.BackSide, depthWrite: false });
const C = (v, fallback = '#ffffff') => new THREE.Color(v || fallback);

// Microtrama tileada creada en código; se reutiliza en todas las prendas.
function makeSurfaceMaps() {
  const size = PROCEDURAL_LOOK.textureSize;
  const colorCanvas = document.createElement('canvas'); colorCanvas.width = colorCanvas.height = size;
  const cx = colorCanvas.getContext('2d'); cx.fillStyle = '#f5f2eb'; cx.fillRect(0, 0, size, size);
  let seed = 0x51f15e;
  const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  for (let i = 0; i < 700; i++) {
    const v = 206 + Math.floor(rand() * 48);
    cx.fillStyle = `rgba(${v},${v},${v},${0.08 + rand() * 0.14})`;
    cx.fillRect(rand() * size, rand() * size, 1 + rand() * 2, 1 + rand() * 2);
  }
  cx.strokeStyle = 'rgba(70,80,95,.08)'; cx.lineWidth = 1;
  for (let y = 0; y < size; y += 8) { cx.beginPath(); cx.moveTo(0, y); cx.lineTo(size, y); cx.stroke(); }

  const roughCanvas = document.createElement('canvas'); roughCanvas.width = roughCanvas.height = size;
  const rx = roughCanvas.getContext('2d'); rx.fillStyle = '#c7c7c7'; rx.fillRect(0, 0, size, size);
  seed = 0x6f3a91;
  for (let i = 0; i < 500; i++) {
    const v = 105 + Math.floor(rand() * 135); rx.fillStyle = `rgb(${v},${v},${v})`;
    rx.fillRect(rand() * size, rand() * size, 1 + rand() * 3, 1 + rand() * 2);
  }
  const color = new THREE.CanvasTexture(colorCanvas); color.colorSpace = THREE.SRGBColorSpace;
  color.wrapS = color.wrapT = THREE.RepeatWrapping; color.repeat.set(2, 2); color.anisotropy = 2;
  const rough = new THREE.CanvasTexture(roughCanvas); rough.colorSpace = THREE.NoColorSpace;
  rough.wrapS = rough.wrapT = THREE.RepeatWrapping; rough.repeat.set(2, 2); rough.anisotropy = 2;
  color.needsUpdate = rough.needsUpdate = true;
  return { color, rough };
}
const SURFACE = makeSurfaceMaps();

function material(color, opts = {}) {
  const col = C(color), emissive = C(opts.emissive || '#000000'), rim = C(opts.rim || color);
  const kind = opts.kind || 'cloth';
  const roughness = opts.roughness ?? (kind === 'metal' ? 0.30 : kind === 'skin' ? 0.68 : kind === 'hair' ? 0.52 : 0.78);
  const metalness = opts.metalness ?? (kind === 'metal' ? 0.72 : 0.025);
  const intensity = opts.emissiveIntensity ?? 0;
  const key = [col.getHexString(), emissive.getHexString(), rim.getHexString(), kind, roughness, metalness, intensity].join(':');
  if (MATERIALS.has(key)) return MATERIALS.get(key);
  const mat = new THREE.MeshStandardMaterial({
    color: col, map: SURFACE.color, roughnessMap: SURFACE.rough,
    roughness, metalness, emissive, emissiveIntensity: intensity
  });
  mat.onBeforeCompile = shader => {
    shader.uniforms.fenixRimColor = { value: rim };
    shader.uniforms.fenixRimPower = { value: PROCEDURAL_LOOK.rimPower };
    shader.uniforms.fenixRimIntensity = { value: PROCEDURAL_LOOK.rimIntensity };
    shader.uniforms.fenixToonContrast = { value: PROCEDURAL_LOOK.toonContrast };
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 fenixRimColor;\nuniform float fenixRimPower;\nuniform float fenixRimIntensity;\nuniform float fenixToonContrast;')
      .replace('#include <opaque_fragment>', `
        float fenixNl = max(dot(normalize(normal), normalize(vec3(-0.42, 0.76, 0.32))), 0.0);
        float fenixBand = mix(1.0 - fenixToonContrast, 1.0 + fenixToonContrast, smoothstep(0.12, 0.64, fenixNl));
        float fenixRim = pow(1.0 - max(dot(normalize(normal), normalize(vViewPosition)), 0.0), fenixRimPower);
        outgoingLight.rgb = outgoingLight.rgb * fenixBand + fenixRimColor * fenixRim * fenixRimIntensity;
        #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => 'fenix-pbr-rim-toon-v1';
  MATERIALS.set(key, mat);
  return mat;
}

function outline(mesh, amount = PROCEDURAL_LOOK.outlineScale) {
  mesh.geometry.computeBoundingSphere?.();
  // Evita shells en costuras y ornamentos pequeños: menos seams negros y draw calls.
  if ((mesh.geometry.boundingSphere?.radius || 1) < 0.23) return mesh;
  const shell = new THREE.Mesh(mesh.geometry, SHARED_OUTLINE);
  shell.scale.setScalar(amount); shell.castShadow = false; shell.receiveShadow = false;
  shell.userData.fenixOutline = true; mesh.add(shell);
  return mesh;
}
function gear(parent, geo, mat, pos, scale = 1, rot = [0, 0, 0], edged = true) {
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(...pos); mesh.rotation.set(...rot); mesh.scale.setScalar(scale);
  mesh.castShadow = true; mesh.receiveShadow = true; parent.add(edged ? outline(mesh) : mesh);
  return mesh;
}
function limb(parent, name, length, radius, mat, bones, x = 0, y = 0, z = 0, rot = 0) {
  const bone = new THREE.Bone(); bone.name = name; bone.position.set(x, y, z); bone.rotation.z = rot;
  parent.add(bone); bones[name] = bone;
  const mesh = outline(new THREE.Mesh(new THREE.CapsuleGeometry(radius, Math.max(0.08, length - radius * 2), 6, 10), mat));
  mesh.position.y = -length * 0.5; mesh.castShadow = true; mesh.receiveShadow = false; mesh.userData.fenixCoreShadow = true; bone.add(mesh);
  return bone;
}
function panel(width, height, depth = 0.04, taper = 0.12) {
  const s = new THREE.Shape();
  s.moveTo(-width * 0.5 + taper, height * 0.5); s.lineTo(width * 0.5 - taper, height * 0.5);
  s.lineTo(width * 0.5, height * 0.5 - taper); s.lineTo(width * 0.43, -height * 0.36);
  s.lineTo(0, -height * 0.5); s.lineTo(-width * 0.43, -height * 0.36); s.lineTo(-width * 0.5, height * 0.5 - taper); s.closePath();
  return new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelSegments: 1, steps: 1, bevelSize: 0.012, bevelThickness: 0.01 });
}
function faceTexture(data) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 256;
  const g = c.getContext('2d'), p = data.palette || {}, skin = p.skin || '#c99068', hair = p.hair || '#211a16', accent = p.accent || '#ff8a3c';
  g.save(); g.beginPath(); g.ellipse(128, 128, 108, 124, 0, 0, Math.PI * 2); g.clip();
  const base = g.createLinearGradient(0, 15, 0, 245); base.addColorStop(0, '#fff'); base.addColorStop(.46, skin); base.addColorStop(1, '#7c5346');
  g.fillStyle = base; g.fillRect(0, 0, 256, 256);
  g.fillStyle = hair; g.beginPath(); g.arc(128, 83, 91, Math.PI, Math.PI * 2); g.fill();
  g.beginPath(); g.moveTo(42, 87); g.lineTo(78, 116); g.lineTo(104, 77); g.lineTo(128, 111); g.lineTo(155, 75); g.lineTo(184, 115); g.lineTo(214, 85); g.lineTo(205, 34); g.lineTo(52, 34); g.closePath(); g.fill();
  // Cejas, ojos, iris y puntos de brillo hechos por código.
  g.strokeStyle = hair; g.lineWidth = 8; g.lineCap = 'round';
  g.beginPath(); g.moveTo(68, 116); g.lineTo(105, 112); g.moveTo(151, 112); g.lineTo(188, 116); g.stroke();
  for (const x of [87, 169]) {
    g.fillStyle = '#11141a'; g.beginPath(); g.ellipse(x, 137, 18, 12, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = accent; g.beginPath(); g.arc(x, 137, 6, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#fff'; g.beginPath(); g.arc(x + 2, 134, 2.2, 0, Math.PI * 2); g.fill();
  }
  g.strokeStyle = 'rgba(90,43,36,.72)'; g.lineWidth = 3; g.beginPath(); g.moveTo(128, 141); g.lineTo(122, 167); g.lineTo(132, 170); g.stroke();
  g.strokeStyle = '#6f3934'; g.lineWidth = 5; g.beginPath(); g.moveTo(108, 194); g.quadraticCurveTo(128, 202, 148, 194); g.stroke();
  if (data.accessory === 'beard' || data.hair === 'bald') {
    g.fillStyle = hair; g.beginPath(); g.moveTo(76, 174); g.quadraticCurveTo(128, 244, 180, 174); g.lineTo(170, 216); g.quadraticCurveTo(128, 248, 86, 216); g.closePath(); g.fill();
  }
  for (let i = 0; i < 30; i++) { g.fillStyle = `rgba(74,35,29,${(i % 3 + 1) * .06})`; g.fillRect((i * 47) % 240 + 8, 172 + (i * 23) % 60, 2, 2); }
  g.restore();
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.needsUpdate = true; return tex;
}

function makeHair(head, data, bones, mats) {
  const g = new THREE.Group(); g.name = 'hairFX'; head.add(g); bones.hairRoot = g;
  const style = data.hair || 'short', hair = mats.hair, shade = mats.hairShade, accent = mats.accent;
  // Pelo normal es sólo el casquete superior; la esfera completa tapaba ojos/rostro en la versión anterior.
  const cap = style === 'afro'
    ? new THREE.SphereGeometry(.31, 14, 10)
    : new THREE.SphereGeometry(style === 'buzz' ? .218 : .242, 18, 12, 0, Math.PI * 2, 0, style === 'buzz' ? Math.PI * .47 : Math.PI * .57);
  gear(g, cap, style === 'buzz' ? shade : hair, [0, .045, -.015], style === 'afro' ? 1.18 : 1.02);
  if (style === 'short' || style === 'slick' || style === 'buzz') {
    gear(g, new THREE.BoxGeometry(.275, style === 'buzz' ? .035 : .075, .075), hair, [0, -.035, .145], 1, [0, 0, 0], false);
    if (style !== 'buzz') for (const s of [-1, 1]) gear(g, new THREE.BoxGeometry(.045, .12, .045), hair, [s * .19, -.09, .01], 1, [0, 0, s * -.12], false);
  }
  if (style === 'slick') {
    gear(g, new THREE.BoxGeometry(.30, .11, .20), shade, [0, .12, -.09], 1, [-.18, 0, 0]);
    gear(g, new THREE.BoxGeometry(.23, .035, .13), hair, [0, .185, -.035], 1, [-.18, 0, 0], false);
  }
  if (style === 'spiky') for (let i = 0; i < 9; i++) {
    const a = i / 9 * Math.PI * 2, r = .17 + (i % 3) * .018;
    gear(g, new THREE.ConeGeometry(.055, .26 + (i % 3) * .05, 6), i % 3 ? hair : shade,
      [Math.cos(a) * r, .13 + (i % 2) * .035, Math.sin(a) * .13], 1, [Math.cos(a) * .55, 0, -Math.sin(a) * .55]);
  }
  if (style === 'long') {
    gear(g, new THREE.BoxGeometry(.36, .62, .20), hair, [0, -.30, -.13]);
    gear(g, new THREE.SphereGeometry(.14, 12, 8), shade, [0, -.59, -.13]);
  }
  if (style === 'ponytail') {
    const tail = new THREE.Group(); tail.name = 'hairTail'; tail.position.set(0, -.06, -.26); g.add(tail); bones.hairTail = tail;
    gear(tail, new THREE.ConeGeometry(.11, .48, 8), hair, [0, -.22, -.08], 1, [2.5, 0, 0]);
  }
  if (style === 'bun') gear(g, new THREE.SphereGeometry(.13, 12, 10), shade, [0, .10, -.27]);
  if (style === 'cap' || style === 'beanie') {
    gear(g, new THREE.SphereGeometry(.285, 18, 10, 0, Math.PI * 2, 0, Math.PI * .52), accent, [0, .09, -.01]);
    gear(g, new THREE.BoxGeometry(.38, .04, .20), accent, [0, .05, .24]);
  }
  if (style === 'bald') g.visible = false;
  return g;
}
function makeAccessory(head, data, mats) {
  const g = new THREE.Group(); g.name = 'accessoryFX'; head.add(g);
  const dark = mats.dark, accent = mats.accent, metal = mats.metal;
  if (data.accessory === 'glasses' || data.accessory === 'glasses2') {
    for (const s of [-1, 1]) {
      const lens = gear(g, new THREE.BoxGeometry(.12, .075, .024), dark, [.11 * s, -.005, .245], 1, [0, 0, s * -.04], false);
      lens.material = material(data.palette?.accent || '#48b0ff', { kind: 'metal', metalness: .48, roughness: .22, emissive: data.palette?.accent, emissiveIntensity: .12 });
      gear(g, new THREE.BoxGeometry(.13, .018, .024), dark, [.11 * s, .042, .245], 1, [0, 0, s * -.04], false);
    }
    gear(g, new THREE.BoxGeometry(.09, .018, .024), dark, [0, 0, .245], 1, [0, 0, 0], false);
  }
  if (data.accessory === 'beard') gear(g, new THREE.ConeGeometry(.12, .22, 7), mats.hair, [0, -.20, .15], 1, [.1, 0, 0]);
  if (data.accessory === 'headband') {
    gear(g, new THREE.TorusGeometry(.245, .025, 6, 20), accent, [0, .02, 0], 1, [Math.PI / 2, 0, 0]);
    gear(g, new THREE.BoxGeometry(.12, .10, .025), metal, [0, .02, .245]);
  }
  if (data.accessory === 'scarf' || data.accessory === 'sash') {
    const band = gear(g, new THREE.TorusGeometry(.18, .045, 8, 18), accent, [0, -.19, 0], 1, [Math.PI / 2, 0, 0]);
    if (data.accessory === 'scarf') { const tail = new THREE.Group(); tail.name = 'scarfTail'; tail.position.set(.12, -.20, -.08); g.add(tail); bonesPlaceholder(tail); gear(tail, new THREE.BoxGeometry(.10, .34, .045), accent, [0, -.12, .03], 1, [0, 0, -.12]); }
    band.userData.accentAccessory = true;
  }
  return g;
}
function bonesPlaceholder() { /* etiqueta semántica: el padre puede oscilar con el torso sin un hueso nuevo */ }

function makeOutfit(b, data, mats) {
  const p = data.palette || {}, top = mats.top, trim = mats.accent, inner = mats.inner, metal = mats.metal;
  const group = new THREE.Group(); group.name = 'outfitFX'; b.chest.add(group);
  const kind = data.outfit || 'shirt';
  if (kind === 'coat') {
    for (const s of [-1, 1]) {
      const tail = new THREE.Group(); tail.name = `coatTail${s}`; tail.position.set(s * .13, -.22, -.015); b.hips.add(tail); b.coatTails ||= []; b.coatTails.push(tail);
      gear(tail, panel(.24, .76, .055, .08), top, [0, -.18, 0], 1, [0, 0, s * -.06]);
      gear(tail, new THREE.BoxGeometry(.035, .72, .065), trim, [s * -.08, -.17, .045], 1, [0, 0, s * -.06], false);
    }
    gear(group, new THREE.BoxGeometry(.44, .10, .31), top, [0, .19, -.03]);
    gear(group, new THREE.BoxGeometry(.09, .40, .035), inner, [.035, -.02, .315], 1, [0, 0, -.07], false);
    gear(group, new THREE.BoxGeometry(.035, .42, .026), trim, [-.12, -.02, .33], 1, [0, 0, -.12], false);
  } else if (kind === 'hoodie') {
    gear(group, new THREE.SphereGeometry(.23, 14, 10, 0, Math.PI * 2, 0, Math.PI * .62), top, [0, .23, -.15], 1, [.55, 0, 0]);
    gear(group, new THREE.BoxGeometry(.27, .12, .035), inner, [0, -.05, .32], 1, [0, 0, 0], false);
    gear(group, new THREE.TorusGeometry(.13, .018, 5, 14), trim, [0, -.05, .34]);
  } else if (kind === 'vest' || kind === 'armor') {
    for (const s of [-1, 1]) {
      gear(group, new THREE.SphereGeometry(kind === 'armor' ? .18 : .14, 12, 9), top, [s * .28, .23, 0], 1, [0, 0, s * -.12]);
      gear(group, panel(.30, .53, .065, .045), top, [s * .12, -.02, .31], 1, [0, 0, s * -.10]);
      gear(group, new THREE.BoxGeometry(.035, .38, .028), trim, [s * .24, -.02, .35], 1, [0, 0, s * .10], false);
      gear(group, new THREE.BoxGeometry(.09, .095, .035), metal, [s * .20, -.10, .36], 1, [0, 0, 0], false);
    }
    gear(group, new THREE.BoxGeometry(.14, .22, .05), inner, [0, .04, .34], 1, [0, 0, 0], false);
    gear(group, new THREE.BoxGeometry(.60, .055, .44), metal, [0, -.36, 0], 1, [0, 0, 0], false);
  } else if (kind === 'jersey' || kind === 'shirt' || kind === 'jacket') {
    gear(group, panel(kind === 'jacket' ? .22 : .40, .46, .035, .05), trim, [0, -.03, .31], 1, [0, 0, 0], false);
    gear(group, new THREE.BoxGeometry(.055, .34, .03), inner, [0, -.03, .34], 1, [0, 0, 0], false);
    for (let i = 0; i < 3; i++) gear(group, new THREE.SphereGeometry(.018, 7, 6), metal, [0, .10 - i * .11, .36], 1, [0, 0, 0], false);
    if (kind !== 'shirt') for (const s of [-1, 1]) {
      gear(group, new THREE.BoxGeometry(.09, .25, .04), top, [s * .24, .01, .02], 1, [0, 0, s * -.12]);
      gear(group, new THREE.TorusGeometry(.10, .018, 5, 14, Math.PI), trim, [s * .28, .24, .03], 1, [0, 0, s * -.4], false);
    }
  } else if (kind === 'suit') {
    for (const s of [-1, 1]) gear(group, new THREE.BoxGeometry(.10, .43, .025), trim, [s * .15, -.04, .33], 1, [0, 0, s * .08], false);
    gear(group, new THREE.BoxGeometry(.15, .18, .025), inner, [0, .04, .34], 1, [0, 0, 0], false);
    gear(group, new THREE.ConeGeometry(.055, .22, 4), trim, [0, -.08, .36], 1, [0, 0, Math.PI], false);
  } else if (kind === 'apron') {
    gear(group, panel(.46, .64, .045, .02), inner, [0, -.24, .31]);
    gear(group, new THREE.BoxGeometry(.07, .38, .035), trim, [.14, -.21, .35], 1, [0, 0, .12], false);
    gear(group, new THREE.TorusGeometry(.10, .014, 5, 14), metal, [-.10, -.18, .35], 1, [0, 0, 0], false);
  } else if (kind === 'skirt') {
    gear(group, new THREE.CylinderGeometry(.27, .48, .34, 14, 1, true), top, [0, -.35, 0]);
    gear(group, new THREE.CylinderGeometry(.275, .49, .045, 14, 1, true), trim, [0, -.53, 0], 1, [0, 0, 0], false);
  } else {
    gear(group, panel(.60, .46, .05, .06), top, [0, -.03, .31]);
    gear(group, new THREE.BoxGeometry(.04, .35, .025), trim, [0, -.05, .35], 1, [0, 0, 0], false);
  }
  // Firma visual común, con color acento derivado de la paleta individual.
  const badge = gear(group, new THREE.TorusGeometry(.078, .012, 5, 16), trim, [0, .22, .36], 1, [0, 0, 0], false);
  badge.name = `fenixBadge_${data.id}`;
  gear(group, new THREE.ConeGeometry(.04, .09, 4), inner, [0, .22, .365], 1, [0, 0, Math.PI], false);
  return group;
}

/** Devuelve una copia visual para duelos espejo, manteniendo intactos los stats. */
export function withPaletteVariant(data, variant = 0) {
  if (!variant) return data;
  const palette = { ...(data.palette || {}) };
  const rotate = (value, shift) => {
    const color = C(value), hsl = { h: 0, s: 0, l: 0 }; color.getHSL(hsl);
    color.setHSL((hsl.h + shift) % 1, Math.max(.38, hsl.s), hsl.l);
    return `#${color.getHexString()}`;
  };
  palette.top = rotate(palette.top || '#536070', .48);
  palette.bottom = rotate(palette.bottom || palette.top, .46);
  palette.accent = rotate(palette.accent || '#ff8a3c', .50);
  palette.inner = rotate(palette.inner || '#e9e9ec', .48);
  return { ...data, palette, fenixVariant: variant };
}

export function buildProceduralCharacter(data) {
  const root = new THREE.Group(); root.name = `FenixProcedural_${data.id}`;
  const bones = {}, p = data.palette || {};
  const height = 3.10 * (data.height || 1) * (data.scale || 1), build = data.build || 1;
  const mats = {
    skin: material(p.skin || '#c99068', { kind: 'skin', rim: p.accent }),
    top: material(p.top || '#536070', { kind: 'cloth', rim: p.accent }),
    bottom: material(p.bottom || '#303844', { kind: 'cloth', rim: p.accent }),
    shoe: material(p.shoe || '#1b1d22', { kind: 'leather', roughness: .48, rim: p.accent }),
    hair: material(p.hair || '#211a16', { kind: 'hair', rim: p.accent }),
    hairShade: material(C(p.hair || '#211a16').multiplyScalar(.68), { kind: 'hair', rim: p.accent }),
    accent: material(p.accent || '#ff8a3c', { kind: 'metal', metalness: .38, roughness: .34, emissive: p.accent, emissiveIntensity: .055, rim: p.accent }),
    inner: material(p.inner || '#e9e9ec', { kind: 'cloth', rim: p.accent }),
    metal: material(p.metal || '#b9c7d4', { kind: 'metal', rim: p.accent }),
    dark: material('#131820', { kind: 'metal', metalness: .3, roughness: .36, rim: p.accent })
  };
  const rootBone = new THREE.Bone(); rootBone.name = 'root'; root.add(rootBone); bones.root = rootBone;
  const hips = new THREE.Bone(); hips.name = 'hips'; hips.position.y = .98 * height / 3.1; rootBone.add(hips); bones.hips = hips;
  const spine = new THREE.Bone(); spine.name = 'spine'; spine.position.y = .28; hips.add(spine); bones.spine = spine;
  const chest = new THREE.Bone(); chest.name = 'chest'; chest.position.y = .38; spine.add(chest); bones.chest = chest;
  const neck = new THREE.Bone(); neck.name = 'neck'; neck.position.y = .28; chest.add(neck); bones.neck = neck;
  const head = new THREE.Bone(); head.name = 'head'; head.position.y = .20; neck.add(head); bones.head = head;
  const hairBone = new THREE.Bone(); hairBone.name = 'hair'; hairBone.position.y = .05; head.add(hairBone); bones.hair = hairBone;

  const torsoGeo = new THREE.CapsuleGeometry(.29 * build, .56 * (data.height || 1), 8, 14);
  const torso = outline(new THREE.Mesh(torsoGeo, mats.top)); torso.name = 'fenixTorso';
  torso.position.y = .08; torso.castShadow = true; torso.receiveShadow = false; torso.userData.fenixCoreShadow = true; chest.add(torso);
  // Puente visual entre torso y caderas para ocultar la separación en las articulaciones.
  gear(chest, new THREE.CylinderGeometry(.235 * build, .25 * build, .34, 12, 1), mats.bottom, [0, -.40, 0]);
  const neckMesh = new THREE.Mesh(new THREE.CylinderGeometry(.095, .115, .19, 10), mats.skin); neckMesh.position.y = -.02; neck.add(outline(neckMesh));
  const headMesh = new THREE.Mesh(new THREE.SphereGeometry(.225, 18, 14), mats.skin);
  headMesh.name = 'fenixFace'; headMesh.scale.set(1.02 * build, 1.15, .94); headMesh.position.z = .01; headMesh.castShadow = true; headMesh.receiveShadow = false; headMesh.userData.fenixCoreShadow = true; head.add(outline(headMesh));
  const faceTex = faceTexture(data);
  const face = new THREE.Mesh(new THREE.PlaneGeometry(.32, .32), new THREE.MeshStandardMaterial({ map: faceTex, transparent: true, depthWrite: false, roughness: .76, metalness: 0 }));
  face.position.set(0, -.01, .218); face.name = 'faceTexture'; head.add(face);
  const hairGroup = makeHair(hairBone, data, bones, mats);
  makeAccessory(head, data, mats);
  const rig = { chest, hips, coatTails: [] };
  makeOutfit(rig, data, mats);

  for (const s of [1, -1]) {
    const side = s > 0 ? 'R' : 'L';
    const shoulderX = .225 * build * s;
    gear(chest, new THREE.SphereGeometry(.125 * build, 12, 9), mats.top, [shoulderX, .17, 0], 1, [0, 0, -s * .15]);
    const arm = limb(chest, 'upperArm' + side, .39, .083 * build, mats.top, bones, shoulderX, .16, 0, s * .08);
    gear(arm, new THREE.TorusGeometry(.079 * build, .018, 5, 12), mats.accent, [0, -.30, 0], 1, [Math.PI / 2, 0, 0], false);
    const fore = limb(arm, 'foreArm' + side, .35, .070 * build, mats.skin, bones, 0, -.35, 0);
    const hand = limb(fore, 'hand' + side, .18, .075 * build, mats.accent, bones, 0, -.30, 0);
    hand.name = 'glove' + side;
    gear(hand, new THREE.BoxGeometry(.13, .09, .12), mats.accent, [0, -.015, .018], 1, [0, 0, 0], false);

    const thigh = limb(hips, 'thigh' + side, .48, .125 * build, mats.bottom, bones, s * .14 * build, -.08, 0);
    gear(thigh, new THREE.SphereGeometry(.13 * build, 10, 8), mats.top, [0, -.16, .005], 1, [0, 0, 0], false);
    const shin = limb(thigh, 'shin' + side, .47, .098 * build, mats.bottom, bones, 0, -.47, 0);
    gear(shin, new THREE.SphereGeometry(.105 * build, 10, 8), mats.accent, [0, -.12, .04], 1, [0, 0, 0], false);
    const foot = limb(shin, 'foot' + side, .25, .09 * build, mats.shoe, bones, 0, -.46, .055);
    foot.rotation.x = -.10;
    gear(foot, new THREE.BoxGeometry(.18, .055, .18), mats.accent, [0, -.07, .045], 1, [0, 0, 0], false);
  }
  gear(hips, new THREE.TorusGeometry(.245 * build, .038, 7, 22), mats.accent, [0, .02, 0], 1, [Math.PI / 2, 0, 0]);
  gear(hips, new THREE.BoxGeometry(.13, .12, .06), mats.metal, [0, .02, .255], 1, [0, 0, 0], false);
  gear(chest, new THREE.TorusGeometry(.075, .012, 5, 14), mats.accent, [0, .13, .305], 1, [0, 0, 0], false);

  // Aura reusable por luchador, apagada hasta que golpea/despierta.
  const auraMat = new THREE.MeshBasicMaterial({ color: C(p.accent || '#ff8a3c'), transparent: true, opacity: .12, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const aura = new THREE.Mesh(new THREE.TorusGeometry(.60, .018, 5, 28), auraMat);
  aura.name = 'fighterAura'; aura.rotation.x = Math.PI / 2; aura.position.y = .07; aura.visible = true; root.add(aura);

  root.scale.setScalar(1);
  root.traverse(o => {
    if (!o.isMesh) return;
    if (!o.userData.fenixOutline) { o.castShadow = !!o.userData.fenixCoreShadow; o.receiveShadow = false; }
  });
  const dispose = () => {
    const seen = new Set(); root.traverse(o => { if (o.isMesh && o.geometry && !seen.has(o.geometry)) { seen.add(o.geometry); o.geometry.dispose(); } });
    faceTex.dispose(); face.material.dispose(); auraMat.dispose();
    // PBR materials, noise maps and the outline are shared caches; intentionally not disposed here.
  };
  return { root, bones, body: torso, mat: mats.top, height, aura, hairGroup, coatTails: rig.coatTails, dispose };
}
