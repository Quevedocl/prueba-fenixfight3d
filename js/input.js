// FENIX FIGHT 3D — input: 2 mandos + teclado, reasignable, tolerante a desconexiones
export const ACTIONS = ['light', 'heavy', 'special', 'jump', 'block', 'dash', 'dodge', 'ultimate', 'lock', 'pause'];
export const ACTION_LABELS = {
  light: 'Golpe (combo)', heavy: 'Golpe fuerte', special: 'Especial', jump: 'Saltar',
  block: 'Defensa', dash: 'Dash / Teleport', dodge: 'Esquivar', ultimate: 'Definitivo',
  lock: 'Fijar rival', pause: 'Pausa'
};
const KEY_LABELS = {
  KeyW: 'W', KeyA: 'A', KeyS: 'S', KeyD: 'D', KeyJ: 'J', KeyK: 'K', KeyL: 'L', KeyI: 'I',
  KeyU: 'U', KeyO: 'O', KeyP: 'P', KeyH: 'H', KeyY: 'Y', Enter: 'ENTER', KeyQ: 'Q', KeyE: 'E',
  ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→',
  Numpad1: 'NUM1', Numpad2: 'NUM2', Numpad3: 'NUM3', Numpad0: 'NUM0', Numpad4: 'NUM4',
  Numpad5: 'NUM5', Numpad6: 'NUM6', Numpad7: 'NUM7', Numpad8: 'NUM8', Numpad9: 'NUM9',
  Comma: ',', Period: '.', Space: 'ESPACIO', ShiftLeft: 'SHIFT', Backspace: 'BORRAR',
  KeyN: 'N', KeyM: 'M', KeyB: 'B', KeyG: 'G', KeyT: 'T', KeyV: 'V',
  NumpadEnter: 'NUM ENTER'
};
const PAD_LABELS = ['✕', '◯', '□', '△', 'L1', 'R1', 'L2', 'R2', 'SHARE', 'OPTIONS', 'L3', 'R3', '↑', '↓', '←', '→', 'PS'];

const DEFAULT_GAMEPAD = [
  { light: 2, heavy: 3, special: 1, jump: 0, block: 4, dash: 5, dodge: 7, ultimate: 6, lock: 11, pause: 9 },
  { light: 2, heavy: 3, special: 1, jump: 0, block: 4, dash: 5, dodge: 7, ultimate: 6, lock: 11, pause: 9 }
];
const DEFAULT_KEYBOARD = [
  { light: 'KeyJ', heavy: 'KeyK', special: 'KeyL', jump: 'KeyI', block: 'KeyU', dash: 'KeyO', dodge: 'KeyP', ultimate: 'KeyH', lock: 'KeyY', pause: 'Enter' },
  { light: 'KeyN', heavy: 'KeyM', special: 'KeyB', jump: 'KeyK', block: 'KeyL', dash: 'KeyJ', dodge: 'KeyV', ultimate: 'KeyG', lock: 'KeyH', pause: 'KeyT' }
];
const MOVE_KEYS = [
  { up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD' },
  { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' }
];
const STORE = 'fenix.controls.v2';

const clone = o => JSON.parse(JSON.stringify(o));

export class Input {
  constructor() {
    this.mapping = { gamepad: clone(DEFAULT_GAMEPAD), keyboard: clone(DEFAULT_KEYBOARD) };
    this.load();
    this.keys = new Set();
    this.justKeys = new Set();
    this.padByPlayer = [null, null];
    this.pads = new Map();
    this._padsSnapshot = [];
    this.prevButtons = new Map();
    this.padJust = new Map();
    this.ready = [false, false];
    this.capture = null;
    this.onCaptured = null;
    this.onDisconnect = null;
    this.onConnect = null;
    this.nav = [{ x: 0, y: 0, tx: 0, ty: 0 }, { x: 0, y: 0, tx: 0, ty: 0 }];
    this._padOrder = [];
    this.connectedIds = [null, null];

    addEventListener('keydown', e => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab'].includes(e.code)) e.preventDefault();
      if (!this.keys.has(e.code)) this.justKeys.add(e.code);
      this.keys.add(e.code);
      if (this.capture) this.tryCaptureKey(e.code);
    });
    addEventListener('keyup', e => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
    addEventListener('gamepadconnected', e => {
      if (this.onConnect) this.onConnect(e.gamepad.index);
    });
    addEventListener('gamepaddisconnected', e => {
      const p = this.padByPlayer.indexOf(e.gamepad.index);
      if (p >= 0) {
        this.padByPlayer[p] = null;
        this.connectedIds[p] = null;
        if (this.onDisconnect) this.onDisconnect(p);
      }
    });
    this._padsSnapshot = navigator.getGamepads ? Array.from(navigator.getGamepads()) : [];
    this._refreshPads(this._padsSnapshot);
  }

  load() {
    try {
      const raw = localStorage.getItem(STORE);
      if (!raw) return;
      const d = JSON.parse(raw);
      for (let p = 0; p < 2; p++) {
        if (d.gamepad && d.gamepad[p]) for (const a of ACTIONS) if (typeof d.gamepad[p][a] === 'number') this.mapping.gamepad[p][a] = d.gamepad[p][a];
        if (d.keyboard && d.keyboard[p]) for (const a of ACTIONS) if (typeof d.keyboard[p][a] === 'string') this.mapping.keyboard[p][a] = d.keyboard[p][a];
      }
    } catch (e) { /* ignore */ }
  }
  save() { try { localStorage.setItem(STORE, JSON.stringify(this.mapping)); } catch (e) {} }
  reset() {
    this.mapping = { gamepad: clone(DEFAULT_GAMEPAD), keyboard: clone(DEFAULT_KEYBOARD) };
    this.save();
  }

  _refreshPads(list = this._padsSnapshot) {
    const seen = new Set();
    for (const gp of list) {
      if (!gp || gp.connected === false) continue;
      seen.add(gp.index);
      if (!this.pads.has(gp.index)) this.pads.set(gp.index, { id: gp.id, index: gp.index });
    }
    for (const idx of [...this.pads.keys()]) if (!seen.has(idx)) this.pads.delete(idx);
    // asignación estable: no robar el mando del otro jugador
    for (let p = 0; p < 2; p++) {
      if (this.padByPlayer[p] != null && !seen.has(this.padByPlayer[p])) {
        this.padByPlayer[p] = null; this.connectedIds[p] = null;
      }
    }
    const free = [...seen].filter(i => !this.padByPlayer.includes(i)).sort((a, b) => a - b);
    for (let p = 0; p < 2; p++) {
      if (this.padByPlayer[p] == null && free.length) {
        this.padByPlayer[p] = free.shift();
        const gp = list[this.padByPlayer[p]];
        this.connectedIds[p] = gp ? gp.id : null;
      }
    }
  }

  padOf(p) {
    const idx = this.padByPlayer[p];
    if (idx == null) return null;
    return this._padsSnapshot[idx] || null;
  }

  // Una sola lectura nativa de Gamepad API por frame de render.
  pollFrame() {
    this._padsSnapshot = navigator.getGamepads ? Array.from(navigator.getGamepads()) : [];
    this._refreshPads(this._padsSnapshot);
    for (let p = 0; p < 2; p++) {
      const gp = this.padOf(p);
      if (!gp) continue;
      const prev = this.prevButtons.get(gp.index) || [];
      const cur = gp.buttons.map(b => b.pressed || b.value > 0.5);
      this.padJust.set(gp.index, cur.map((v, i) => v && !prev[i]));
      this.prevButtons.set(gp.index, cur);
    }
  }

  update(dt) {
    for (let p = 0; p < 2; p++) {
      // navegación con repetición para menús
      const nx = this.navRaw(p, 'x'), ny = this.navRaw(p, 'y');
      const st = this.nav[p];
      const step = (v, key) => {
        if (v === 0) { st[key] = 0; st['t' + key] = 0; return 0; }
        if (st[key] !== v) { st[key] = v; st['t' + key] = 0; return v; }
        st['t' + key] += dt;
        if (st['t' + key] > 0.42) { st['t' + key] = 0.42 - 0.13; return v; }
        return 0;
      };
      st.x = step(nx, 'x'); st.y = step(ny, 'y');
    }
    // captura de reasignación con mando
    if (this.capture && this.capture.source === 'pad') {
      const gp = this.padOf(this.capture.player);
      if (gp) {
        const cur = gp.buttons.map(b => b.pressed || b.value > 0.5);
        const prev = this.capture.prev || [];
        for (let i = 0; i < cur.length; i++) {
          if (cur[i] && !prev[i]) {
            const c = this.capture; this.capture = null;
            this.mapping.gamepad[c.player][c.action] = i;
            this.save();
            if (this.onCaptured) this.onCaptured(c.player, c.action, 'pad', i);
            break;
          }
        }
        if (this.capture) this.capture.prev = cur;
      }
    }
  }

  endFrame() { this.justKeys.clear(); this.padJust.clear(); for (const n of this.nav) { n.x = 0; n.y = 0; } }
  resetNavigation() { for (const n of this.nav) { n.x = 0; n.y = 0; n.tx = 0; n.ty = 0; } this.justKeys.clear(); this.padJust.clear(); }

  navRaw(p, axis) {
    const gp = this.padOf(p);
    let v = 0;
    if (gp) {
      const ax = gp.axes[axis === 'x' ? 0 : 1] || 0;
      if (Math.abs(ax) > 0.5) v = Math.sign(ax);
      const b = gp.buttons;
      if (axis === 'x') { if (b[15]?.pressed) v = 1; if (b[14]?.pressed) v = -1; }
      else { if (b[13]?.pressed) v = 1; if (b[12]?.pressed) v = -1; }
    }
    if (!v) {
      const mk = MOVE_KEYS[p];
      if (axis === 'x') { if (this.keys.has(mk.right)) v = 1; if (this.keys.has(mk.left)) v = -1; }
      else { if (this.keys.has(mk.down)) v = 1; if (this.keys.has(mk.up)) v = -1; }
    }
    return v;
  }

  navEdge(p) { return { x: this.nav[p].x, y: this.nav[p].y }; }

  held(p, action) {
    const gp = this.padOf(p);
    const bi = this.mapping.gamepad[p][action];
    if (gp && gp.buttons[bi] && (gp.buttons[bi].pressed || gp.buttons[bi].value > 0.5)) return true;
    return this.keys.has(this.mapping.keyboard[p][action]);
  }
  pressed(p, action) {
    const gp = this.padOf(p);
    const bi = this.mapping.gamepad[p][action];
    if (gp && (this.padJust.get(gp.index) || [])[bi]) return true;
    return this.justKeys.has(this.mapping.keyboard[p][action]);
  }

  axis(p, which) {
    const gp = this.padOf(p);
    let x = 0, y = 0;
    if (gp) {
      x = gp.axes[0] || 0; y = gp.axes[1] || 0;
      if (Math.abs(x) < 0.22) x = 0;
      if (Math.abs(y) < 0.22) y = 0;
      if (gp.buttons[15]?.pressed) x = 1;
      if (gp.buttons[14]?.pressed) x = -1;
      if (gp.buttons[13]?.pressed) y = 1;
      if (gp.buttons[12]?.pressed) y = -1;
    }
    if (!x && !y) {
      const mk = MOVE_KEYS[p];
      if (this.keys.has(mk.right)) x = 1;
      if (this.keys.has(mk.left)) x = -1;
      if (this.keys.has(mk.down)) y = 1;
      if (this.keys.has(mk.up)) y = -1;
    }
    if (which === 'x') return x;
    if (which === 'y') return y;
    if (which === 'camX' || which === 'camY') return 0;
    return 0;
  }

  anyPressed() {
    const out = [];
    for (let p = 0; p < 2; p++) {
      const gp = this.padOf(p);
      if (gp) {
        const just = this.padJust.get(gp.index) || [];
        for (let i = 0; i < just.length; i++) if (just[i]) out.push({ player: p, source: 'pad', button: i, action: this.actionForPad(p, i) });
      }
      for (const code of this.justKeys) {
        if (Object.values(this.mapping.keyboard[p]).includes(code)) out.push({ player: p, source: 'key', code, action: this.actionForKey(p, code) });
      }
    }
    return out;
  }

  anyRawPress() {
    for (const gp of this._padsSnapshot) {
      if (!gp) continue;
      const just = this.padJust.get(gp.index) || [];
      for (let i = 0; i < just.length; i++) if (just[i]) return { source: 'pad', pad: gp.index, button: i };
    }
    if (this.justKeys.size) return { source: 'key', code: [...this.justKeys][0] };
    return null;
  }

  actionForPad(p, i) { return ACTIONS.find(a => this.mapping.gamepad[p][a] === i) || null; }
  actionForKey(p, code) { return ACTIONS.find(a => this.mapping.keyboard[p][a] === code) || null; }

  beginCapture(player, action, source) {
    const gp = this.padOf(player);
    this.capture = { player, action, source, prev: gp ? gp.buttons.map(b => b.pressed || b.value > 0.5) : [] };
  }
  tryCaptureKey(code) {
    if (!this.capture || this.capture.source !== 'key') return;
    if (code === 'Escape') { this.capture = null; if (this.onCaptureCancel) this.onCaptureCancel(); return; }
    if (code === 'Tab') return;
    const c = this.capture; this.capture = null;
    this.mapping.keyboard[c.player][c.action] = code;
    this.save();
    if (this.onCaptured) this.onCaptured(c.player, c.action, 'key', code);
  }
  cancelCapture() { this.capture = null; }

  labelFor(p, action) {
    const k = this.mapping.keyboard[p][action];
    const b = this.mapping.gamepad[p][action];
    return { key: KEY_LABELS[k] || k, pad: PAD_LABELS[b] || ('B' + b) };
  }
  padName(p) {
    const gp = this.padOf(p);
    if (!gp) return p === 0 ? 'Teclado · WASD' : 'Teclado · Flechas';
    const id = gp.id || '';
    return (id.toLowerCase().includes('dualshock') || id.toLowerCase().includes('wireless controller')) ? 'PS4 · ' + (id.slice(0, 18)) : 'Mando · ' + id.slice(0, 18);
  }
  hasPad(p) { return this.padOf(p) != null; }

  // Retroalimentación háptica sin afectar a teclado ni navegadores que no la
  // implementan. El mando se resuelve por jugador para que vibre quien recibe
  // el golpe, no quien lo provoca.
  rumble(p, strength = 0.45, duration = 90) {
    const gp = this.padOf(p);
    if (!gp) return;
    const weak = Math.max(0, Math.min(1, strength * 0.72));
    const strong = Math.max(0, Math.min(1, strength));
    try {
      if (gp.vibrationActuator?.playEffect) {
        gp.vibrationActuator.playEffect('dual-rumble', {
          startDelay: 0, duration: Math.max(20, duration),
          weakMagnitude: weak, strongMagnitude: strong
        });
      } else if (gp.hapticActuators?.[0]?.pulse) {
        gp.hapticActuators[0].pulse(strong, Math.max(20, duration));
      }
    } catch (e) { /* algunos navegadores bloquean hápticos hasta una entrada */ }
  }
}

export { KEY_LABELS, PAD_LABELS, DEFAULT_GAMEPAD, DEFAULT_KEYBOARD };
