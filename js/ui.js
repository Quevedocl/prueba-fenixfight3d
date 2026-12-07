import { ACTIONS, ACTION_LABELS } from './input.js';

const $ = id => document.getElementById(id);
const fmt = n => Math.max(0, Math.round(n));

export class UI {
  constructor(game) {
    this.game = game;
    this.input = game.input;
    this.audio = game.audio;
    this.mode = 'boot';
    this.roster = [];
    this.cursor = [0, 1];
    this.picks = [-1, -1];
    this.ready = [false, false];
    this.bootReady = [false, false];
    this.bootTimer = 0;
    this.selReadyT = 0;
    this.arenaSel = 0;
    this.arenaLock = false;
    this.pauseIndex = 0;
    this.resIndex = 0;
    this.remapIndex = 0;
    this.remapCol = 0;
    this.remapRows = [];
    this.bannerT = 0;
    this.toastEls = [null, null];
    this.lastMode = '';
    this.cineOn = false;
    this.blind = [0, 0];

    this.screens = ['screen-boot', 'screen-select', 'screen-arena', 'screen-fight', 'screen-results'];
    this.pauseItems = [
      { id: 'resume', label: 'CONTINUAR', sub: 'volver al combate' },
      { id: 'controls', label: 'CONTROLES', sub: 'ver y reasignar botones' },
      { id: 'quality', label: 'CALIDAD: AUTO', sub: 'cambiar calidad gráfica' },
      { id: 'restart', label: 'REINICIAR COMBATE', sub: 'mismos luchadores' },
      { id: 'quit', label: 'SALIR AL MENÚ', sub: 'perder el progreso' }
    ];
    this.resItems = [
      { id: 'rematch', label: 'REVANCHA', sub: 'mismos luchadores y arena' },
      { id: 'chars', label: 'CAMBIAR PERSONAJES', sub: 'volver a la selección' },
      { id: 'menu', label: 'MENÚ PRINCIPAL', sub: 'volver al inicio' }
    ];
    this.buildPauseMenu();
    this.buildResultsMenu();
    this.input.onCaptured = () => { this.refreshRemap(); this.refreshHints(); };
    this.input.onCaptureCancel = () => { $('remap-status').textContent = 'Asignación cancelada.'; this.refreshRemap(); };
    this.input.onDisconnect = (p) => this.handleDisconnect(p);
  }

  el(id) { return $(id); }
  show(id) {
    this.input.resetNavigation?.();
    for (const s of this.screens) $(s).classList.toggle('hidden', s !== id);
  }

  setRoster(roster) {
    this.roster = roster;
    const boot = $('boot-roster');
    if (boot) {
      boot.innerHTML = '';
      roster.forEach((c, i) => {
        const d = document.createElement('div');
        d.className = 'boot-roster-fighter';
        d.style.setProperty('--i', i);
        d.innerHTML = `<img src="${c.portrait}?v=10" alt="${c.name}"><span>${c.name}</span>`;
        boot.appendChild(d);
      });
    }
    const grid = $('roster-grid');
    grid.innerHTML = '';
    roster.forEach((c, i) => {
      const d = document.createElement('div');
      d.className = 'card'; d.dataset.i = i;
      d.innerHTML = `<img src="${c.portrait}?v=10" alt="${c.name}" loading="lazy"><div class="num">${String(i + 1).padStart(2, '0')}</div><div class="cn">${c.name}</div>`;
      d.addEventListener('click', () => {
        if (this.mode !== 'select') return;
        if (this.ready[0]) { this.ready[0] = false; }
        this.cursor[0] = i; this.picks[0] = i; this.ready[0] = true;
        this.audio.select(); this.refreshSelect();
      });
      grid.appendChild(d);
    });
    const random = document.createElement('div');
    random.className = 'card random-card';
    random.innerHTML = '<div class="random-mark">?</div><div class="cn">ALEATORIO</div>';
    random.addEventListener('click', () => {
      if (this.mode !== 'select') return;
      const choices = this.roster.map((_, i) => i).filter(i => i !== this.picks[0] || this.roster.length < 2);
      let next = choices[Math.floor(Math.random() * choices.length)];
      if (next === this.picks[0] && choices.length > 1) next = choices[(choices.indexOf(next) + 1) % choices.length];
      this.cursor[0] = next; this.picks[0] = next; this.ready[0] = true;
      this.audio.select(); this.refreshSelect();
    });
    grid.appendChild(random);
    this.buildArenaCards();
  }

  buildArenaCards() {
    const wrap = $('arena-cards');
    wrap.innerHTML = '';
    const arenas = [
      { id: 'volcano', name: 'VOLCÁN', desc: 'Erupciones periódicas queman la arena. Cuidado con las grietas.', tag: 'PELIGRO ALTO' },
      { id: 'port', name: 'PUERTO', desc: 'Cajas rompibles que sueltan energía. Contenedores y grúas de fondo.', tag: 'CAOS PORTUARIO' },
      { id: 'campus', name: 'CAMPUS', desc: 'Patio abierto, edificios al fondo y luz cálida.', tag: 'CONTRALUZ' },
      { id: 'street', name: 'CALLE MOJADA', desc: 'Neón, asfalto húmedo y reflejos suaves.', tag: 'NOCHE' },
      { id: 'warehouse', name: 'BODEGA', desc: 'Acero, concreto y polvo suspendido.', tag: 'INDUSTRIAL' },
      { id: 'snow_temple', name: 'TEMPLO DE NIEVE', desc: 'Piedra helada, nieve y viento azul.', tag: 'GLACIAL' },
      { id: 'neon_rooftop', name: 'AZOTEA NEÓN', desc: 'Ciudad nocturna y luces de altura.', tag: 'NEÓN' },
      { id: 'jungle_ruins', name: 'RUINAS SELVÁTICAS', desc: 'Vegetación, piedra antigua y humedad.', tag: 'SELVA' },
      { id: 'sandstorm', name: 'TORMENTA DE ARENA', desc: 'Arena dorada y visibilidad baja.', tag: 'DESIERTO' },
      { id: 'space_station', name: 'ESTACIÓN ESPACIAL', desc: 'Metal, estrellas y luz fría.', tag: 'ÓRBITA' },
      { id: 'night_pitch', name: 'CANCHA NOCTURNA', desc: 'Pasto, focos y ambiente de estadio.', tag: 'ESTADIO' },
      { id: 'gothic_church', name: 'IGLESIA GÓTICA', desc: 'Piedra, vitrales y sombras profundas.', tag: 'GÓTICA' },
      { id: 'kpop_stage', name: 'ESCENARIO K-POP', desc: 'Luces, color y energía de concierto.', tag: 'CONCIERTO' },
      { id: 'random', name: 'ALEATORIO', desc: 'La arena se sortea sin repetir consecutivamente.', tag: 'RULETA' }
    ];
    arenas.forEach((a, i) => {
      const d = document.createElement('div');
      d.className = 'arena-card ' + a.id;
      d.dataset.i = i;
      d.innerHTML = `<div class="art"></div><div class="ac-tag">${a.tag}</div><div class="ac-info"><div class="ac-name">${a.name}</div><div class="ac-desc">${a.desc}</div></div>`;
      d.addEventListener('click', () => { this.arenaSel = i; this.confirmArena(); });
      wrap.appendChild(d);
    });
  }

  // ------------------------------------------------------------ BOOT
  boot() {
    this.mode = 'boot';
    this.bootReady = [false, false];
    this.bootTimer = 0;
    this.show('screen-boot');
    $('loading').classList.add('hidden');
    $('screen-fight').classList.add('hidden');
    $('press-any').textContent = 'PRESIONA CUALQUIER BOTÓN';
    this.updateReadyCards();
    $('boot-status').textContent = 'LISTO · 2 JUGADORES LOCALES';
  }

  updateReadyCards() {
    for (let p = 0; p < 2; p++) {
      const card = $('ready-' + (p + 1));
      const txt = $('ready-' + (p + 1) + '-txt');
      const pad = $('ready-' + (p + 1) + '-pad');
      card.classList.toggle('on', this.bootReady[p]);
      txt.textContent = this.bootReady[p] ? 'JUGADOR ' + (p + 1) + ' LISTO' : 'ESPERANDO…';
      pad.textContent = this.input.padName(p);
    }
    $('press-any').textContent = (this.bootReady[0] || this.bootReady[1]) ? 'FALTA EL OTRO JUGADOR…' : 'PRESIONA CUALQUIER BOTÓN';
  }

  anyPressToReady() {
    const raw = this.input.anyRawPress();
    if (!raw) return;
    let p = -1;
    if (raw.source === 'pad') {
      p = this.input.padByPlayer.indexOf(raw.pad);
      if (p < 0) p = this.bootReady[0] ? 1 : 0;
    } else {
      for (let k = 0; k < 2; k++) {
        if (Object.values(this.input.mapping.keyboard[k]).includes(raw.code)) { p = k; break; }
      }
      if (p < 0) p = this.bootReady[0] ? 1 : 0;
    }
    if (p < 0 || p > 1) return;
    if (!this.bootReady[p]) {
      this.bootReady[p] = true;
      this.audio.select();
      this.updateReadyCards();
      if (this.bootReady[0] && this.bootReady[1]) {
        this.bootTimer = 0.7;
        $('press-any').textContent = '¡QUE COMIENCE LA PELEA!';
      }
    }
  }

  // ------------------------------------------------------------ SELECT
  toSelect() {
    this.mode = 'select';
    this.show('screen-select');
    this.ready = [false, false];
    this.selReadyT = 0;
    if (this.picks[0] < 0) this.picks[0] = this.cursor[0];
    if (this.picks[1] < 0) this.picks[1] = this.cursor[1];
    this.refreshSelect();
    this.audio.startMusic();
  }

  refreshSelect() {
    const cards = document.querySelectorAll('#roster-grid .card');
    cards.forEach((c, i) => {
      c.classList.toggle('cur1', this.cursor[0] === i);
      c.classList.toggle('cur2', this.cursor[1] === i);
      c.classList.toggle('hov', this.cursor[0] === i);
      let badge = c.querySelector('.rdy');
      if (badge) badge.remove();
      if (this.ready[0] && this.picks[0] === i) { badge = document.createElement('div'); badge.className = 'rdy'; badge.textContent = 'P1'; c.appendChild(badge); }
      if (this.ready[1] && this.picks[1] === i) { badge = document.createElement('div'); badge.className = 'rdy p2'; badge.textContent = 'P2'; c.appendChild(badge); }
    });
    for (let p = 0; p < 2; p++) {
      const c = this.roster[this.cursor[p]];
      if (!c) continue;
      const other = this.roster[this.cursor[1 - p]];
      const variant = p === 1 && other?.id === c.id ? 1 : 0;
      const src = this.game.renderPortrait?.(c, variant) || (c.portrait + '?v=10');
      $('p' + (p + 1) + '-img').src = src;
      $('p' + (p + 1) + '-name').textContent = c.name;
      $('p' + (p + 1) + '-quote').textContent = '“' + c.quote + '”';
      $('p' + (p + 1) + '-stats').innerHTML = this.statBars(c);
      $('p' + (p + 1) + '-lock').classList.toggle('hidden', !this.ready[p]);
      $('panel-' + (p + 1)).style.opacity = this.ready[p] ? '1' : '0.96';
    }
    // La tarjeta actualmente enfocada comparte el mismo aspecto procedural; el catálogo conserva el resto de sus retratos.
    for (const i of new Set(this.cursor)) {
      const card = document.querySelector(`#roster-grid .card[data-i="${i}"] img`);
      if (card && this.roster[i]) card.src = this.game.renderPortrait?.(this.roster[i], 0) || (this.roster[i].portrait + '?v=10');
    }
    const h = this.roster[this.cursor[0]];
    if (h) {
      $('hover-name').textContent = h.name + ' — ' + h.title;
      $('hover-specials').innerHTML = `<b>${h.specials[0].n}</b> · <b>${h.specials[1].n}</b> · DEFINITIVO: <b>${h.ultimate.n}</b>`;
    }
  }

  statBars(c) {
    const s = c.stats;
    const rows = [
      ['VIDA', (s.hp - 880) / 220],
      ['FUERZA', (s.power - 0.92) / 0.24],
      ['VELOCIDAD', (s.speed - 4.2) / 1.4],
      ['DEFENSA', (s.defense - 0.88) / 0.26]
    ];
    return rows.map(([n, v]) => `<div class="stat"><span>${n}</span><i><b style="width:${Math.max(6, Math.min(100, v * 100))}%"></b></i></div>`).join('');
  }

  selectMove(p, dx, dy) {
    if (!dx && !dy) return;
    let i = this.cursor[p];
    let col = i % 7, row = Math.floor(i / 7);
    col = (col + dx + 7) % 7;
    row = (row + dy + 3) % 3;
    i = row * 7 + col;
    if (i >= this.roster.length) i = this.roster.length - 1;
    this.cursor[p] = i;
    if (!this.ready[p]) this.picks[p] = i;
    this.audio.move();
    this.refreshSelect();
  }

  confirmSelect(p) {
    if (this.ready[p]) return;
    this.picks[p] = this.cursor[p];
    this.ready[p] = true;
    this.audio.select();
    this.refreshSelect();
    if (this.ready[0] && this.ready[1]) this.selReadyT = 0.55;
  }

  // ------------------------------------------------------------ ARENA
  toArena() {
    this.mode = 'arena';
    this.show('screen-arena');
    this.arenaSel = 0;
    this.arenaLock = false;
    this.refreshArena();
    $('arena-sub').textContent = 'JUGADOR 1 ELIGE EL ESCENARIO';
  }
  refreshArena() {
    document.querySelectorAll('#arena-cards > .arena-card').forEach((c, i) => c.classList.toggle('sel', i === this.arenaSel));
    const selected = document.querySelector(`#arena-cards > .arena-card:nth-child(${this.arenaSel + 1})`);
    const preview = $('arena-preview');
    if (selected && preview) {
      preview.className = 'arena-preview arena-card ' + [...selected.classList].filter(x => x !== 'arena-card').join(' ');
      preview.innerHTML = `<div class="art"></div><div class="ac-tag">${selected.querySelector('.ac-tag')?.textContent || ''}</div><div class="ac-info"><div class="ac-name">${selected.querySelector('.ac-name')?.textContent || ''}</div><div class="ac-desc">${selected.querySelector('.ac-desc')?.textContent || ''}</div></div>`;
    }
  }
  confirmArena() {
    if (this.arenaLock) return;
    this.arenaLock = true;
    this.audio.select();
    const ids = ['volcano', 'port', 'campus', 'street', 'warehouse', 'snow_temple', 'neon_rooftop', 'jungle_ruins', 'sandstorm', 'space_station', 'night_pitch', 'gothic_church', 'kpop_stage'];
    let id = ids[this.arenaSel] || 'volcano';
    if (id === 'random' || this.arenaSel === ids.length) {
      const previous = this.game.lastArenaId;
      const options = ids.filter(x => x !== previous);
      id = options[Math.floor(Math.random() * options.length)];
    }
    this.game.lastArenaId = id;
    const first = this.roster[this.picks[0]];
    const second = this.roster[this.picks[1]];
    const hasPair = first && second && new Set([first.id, second.id]).has('manin') && new Set([first.id, second.id]).has('mono');
    if (hasPair) {
      this.showManinMonoStory(id, () => this.game.startMatch(this.picks[0], this.picks[1], id));
      return;
    }
    this.game.startMatch(this.picks[0], this.picks[1], id);
  }

  showManinMonoStory(arenaId, onContinue) {
    const dialog = $('story-dialog');
    if (!dialog) { onContinue(); return; }
    const backdrop = $('story-cine-backdrop');
    if (backdrop) {
      backdrop.style.backgroundImage = `url("assets/arenas/${arenaId}/preview.jpg")`;
    }
    for (const id of ['manin', 'mono']) {
      const character = this.roster.find(c => c.id === id);
      const image = $(`story-${id}`)?.querySelector('img');
      if (character && image) image.src = this.game.renderPortrait?.(character) || (character.portrait + '?v=10');
    }
    const lines = [
      { row: $('story-row-1'), text: $('story-line-1'), actor: $('story-manin'), value: 'Te ofrezco dos ciudades por una paja.' },
      { row: $('story-row-2'), text: $('story-line-2'), actor: $('story-mono'), value: 'Ya, ¿y qué más?' }
    ];
    const button = $('story-continue');
    const clearTimers = () => {
      (this.storyTimers || []).forEach(timer => { clearTimeout(timer); clearInterval(timer); });
      this.storyTimers = [];
    };
    clearTimers();
    lines.forEach(line => { line.text.textContent = ''; line.row.classList.remove('active', 'complete'); line.actor.classList.remove('speaking'); });
    dialog.classList.remove('cine-enter', 'cine-revealed');
    dialog.classList.remove('hidden');
    void dialog.offsetWidth;
    dialog.classList.add('cine-enter');
    button.textContent = 'SALTAR INTRODUCCIÓN';
    let readyToFight = false;
    const finish = () => {
      if (!readyToFight) {
        clearTimers();
        lines.forEach(line => { line.text.textContent = line.value; line.row.classList.add('complete'); line.row.classList.remove('active'); line.actor.classList.remove('speaking'); });
        lines[1].row.classList.add('active');
        lines[1].actor.classList.add('speaking');
        dialog.classList.add('cine-revealed');
        readyToFight = true;
        button.textContent = 'INICIAR COMBATE';
        return;
      }
      clearTimers();
      dialog.classList.add('hidden');
      button.removeEventListener('click', finish);
      onContinue();
    };
    button.addEventListener('click', finish);
    button.focus();

    const revealLine = index => {
      const line = lines[index];
      line.row.classList.add('active');
      line.actor.classList.add('speaking');
      let char = 0;
      const typeTimer = setInterval(() => {
        char = Math.min(line.value.length, char + 1);
        line.text.textContent = line.value.slice(0, char);
        if (char >= line.value.length) {
          clearInterval(typeTimer);
          line.row.classList.remove('active');
          line.row.classList.add('complete');
          line.actor.classList.remove('speaking');
          if (index === 0) {
            this.storyTimers.push(setTimeout(() => revealLine(1), 550));
          } else {
            line.row.classList.add('active');
            line.actor.classList.add('speaking');
            dialog.classList.add('cine-revealed');
            readyToFight = true;
            button.textContent = 'INICIAR COMBATE';
          }
        }
      }, 34);
      this.storyTimers.push(typeTimer);
    };
    this.storyTimers = [setTimeout(() => revealLine(0), 700)];
  }

  // ------------------------------------------------------------ FIGHT
  showFight(fighters) {
    this.mode = 'fight';
    this.show('screen-fight');
    $('loading').classList.add('hidden');
    $('screen-fight').classList.remove('hidden');
    const [a, b] = fighters;
    $('hud-p1-img').src = this.game.renderPortrait?.(a.data) || a.data.portrait;
    $('hud-p2-img').src = this.game.renderPortrait?.(b.data) || b.data.portrait;
    $('hud-p1-name').textContent = a.data.name;
    $('hud-p2-name').textContent = b.data.name;
    $('hud-p1-hp').textContent = fmt(a.maxHp);
    $('hud-p2-hp').textContent = fmt(b.maxHp);
    $('hud-round').textContent = 'ROUND 1';
    this.setWins([0, 0]);
    this.setHudBars({ p1: { hp: a.hp, max: a.maxHp, en: a.energy }, p2: { hp: b.hp, max: b.maxHp, en: b.energy } });
    $('hud-timer').textContent = '90';
    $('combo-1').classList.add('hidden');
    $('combo-2').classList.add('hidden');
    $('energy-flash').classList.add('hidden');
    $('pause').classList.add('hidden');
    this.lastMode = 'fight';
    this.refreshHints();
  }

  // avisos con las teclas reales de cada jugador
  refreshHints() {
    const el = $('fight-hints'); if (!el) return;
    const L = (p, a) => this.input.labelFor(p, a);
    const k = (p, a) => `<kbd>${L(p, a).key}</kbd>`;
    const rows = [
      ['DEFENDER', 'block'], ['DASH', 'dash'], ['ESQUIVAR', 'dodge'],
      ['DEFINITIVO', 'ultimate'], ['PAUSA', 'pause']
    ];
    el.innerHTML = rows.map(([name, act]) => {
      const p1 = k(0, act), p2 = k(1, act);
      const pad = L(0, act).pad;
      return `<span><b>1P</b> ${p1} <b>2P</b> ${p2} <i>${name}</i>${this.input.hasPad(0) ? '' : ''}</span>`;
    }).join('') + `<span class="pad-note">MANDO: ✕ saltar · □ combo · △ fuerte · ◯ especial · L1 defender · R1 dash · R2 esquivar · L2 definitivo</span>`;
  }

  setHudBars(d) {
    for (const p of ['p1', 'p2']) {
      const s = d[p]; if (!s) continue;
      const hp = Math.max(0, s.hp / s.max);
      const side = $('hud-' + p + '-hpbar') ? $('hud-' + p + '-hpbar').closest('.hud-side') : null;
      if (side) side.classList.toggle('awakened', hp > 0 && hp < 0.3);
      const bar = $('hud-' + p + '-hpbar');
      const ghost = $('hud-' + p + '-hpghost');
      if (bar) bar.style.transform = `scaleX(${hp})`;
      if (ghost) ghost.style.transform = `scaleX(${hp})`;
      const en = $('hud-' + p + '-enbar');
      if (en) { en.style.transform = `scaleX(${Math.max(0, s.en / 100)})`; en.parentElement.classList.toggle('full', s.en >= 100); }
      const hpTxt = $('hud-' + p + '-hp');
      if (hpTxt) hpTxt.textContent = fmt(s.hp);
    }
  }

  hud(d) {
    this.setHudBars(d);
    $('hud-timer').textContent = String(Math.ceil(d.timer)).padStart(2, '0');
    $('hud-timer').classList.toggle('low', d.timer <= 10);
    $('hud-timerbar').style.transform = `scaleX(${Math.max(0, d.timer / 90)})`;
    $('hud-round').textContent = 'ROUND ' + d.round;
    for (let i = 0; i < 2; i++) {
      const c = d['p' + (i + 1)];
      const el = $('combo-' + (i + 1));
      if (c.combo >= 2) {
        el.classList.remove('hidden');
        const b = el.querySelector('b');
        const prev = Number(b.textContent);
        if (prev !== c.combo) {
          b.textContent = c.combo;
          el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');
        }
        el.style.opacity = Math.min(1, 0.5 + c.combo * 0.1);
      } else el.classList.add('hidden');
      const flash = $('energy-flash');
      if (i === 0 && c.en >= 100) flash.classList.remove('hidden');
      if (i === 1 && c.en >= 100) flash.classList.remove('hidden');
    }
    if (d.p1.en < 100 && d.p2.en < 100) $('energy-flash').classList.add('hidden');
    // ceguera / confusión
    const blind = (d.p1.blind > 0 || d.p2.blind > 0);
    $('slowfx').classList.toggle('on', blind);
  }

  setWins(wins) {
    for (let p = 0; p < 2; p++) {
      const pips = $('hud-p' + (p + 1) + '-pips').children;
      for (let i = 0; i < pips.length; i++) pips[i].classList.toggle('on', wins[p] > i);
    }
  }
  setRound(r) { $('hud-round').textContent = 'ROUND ' + r; }

  banner(small, big, dur = 2) {
    const b = $('round-banner');
    $('rb-small').textContent = small;
    $('rb-big').textContent = big;
    b.classList.remove('hidden');
    this.bannerT = dur;
    // restart animation
    const bigEl = $('rb-big');
    bigEl.style.animation = 'none'; void bigEl.offsetWidth; bigEl.style.animation = '';
  }
  bannerHide() { $('round-banner').classList.add('hidden'); }

  showCinematic(on, name) {
    $('screen-fight').classList.toggle('cine', on);
    const c = $('cinematic');
    c.classList.toggle('hidden', !on);
    c.classList.toggle('on', on);
    if (on) { $('cine-name').textContent = 'DEFINITIVO'; $('cine-move').textContent = name; }
    this.cineOn = on;
  }
  flash(color, a = 0.3) {
    const f = $('flash');
    f.style.transition = 'none'; f.style.background = color; f.style.opacity = String(a);
    const off = () => { f.style.transition = 'opacity .35s ease-out'; f.style.opacity = '0'; };
    requestAnimationFrame(off);
    setTimeout(off, 40);
  }
  speedlines(on) { $('speedlines').classList.toggle('on', on); }
  slowmo(on) { $('slowfx').classList.toggle('on', on); }

  toast(player, text) {
    const old = this.toastEls[player];
    if (old) old.remove();
    const el = document.createElement('div');
    el.textContent = text;
    el.style.cssText = `position:absolute;bottom:${player === 0 ? 110 : 140}px;${player === 0 ? 'left:6%' : 'right:6%'};font-family:var(--font-display);letter-spacing:2px;font-size:18px;color:${player === 0 ? '#ffd166' : '#8fe8ff'};text-shadow:0 2px 10px #000;z-index:25;pointer-events:none;transition:opacity .3s, transform .3s;opacity:0;transform:translateY(6px)`;
    $('ui').appendChild(el);
    requestAnimationFrame(() => { el.style.opacity = '1'; el.style.transform = 'none'; });
    setTimeout(() => { el.style.opacity = '0'; setTimeout(() => el.remove(), 350); }, 1400);
    this.toastEls[player] = el;
  }

  // ------------------------------------------------------------ PAUSE
  buildPauseMenu() {
    const m = $('pause-menu');
    m.innerHTML = '';
    this.pauseItems.forEach((it, i) => {
      const d = document.createElement('div');
      d.className = 'mi'; d.dataset.i = i;
      d.innerHTML = `<span>${it.label}</span><small>${it.sub}</small>`;
      d.addEventListener('click', () => { this.pauseIndex = i; this.pauseConfirm(); });
      m.appendChild(d);
    });
  }
  showPause(on) {
    $('pause').classList.toggle('hidden', !on);
    if (on) { const q = this.pauseItems.find(x => x.id === 'quality'); if (q) q.label = 'CALIDAD: ' + (this.game.qualityLabel || 'AUTO'); this.buildPauseMenu(); this.pauseIndex = 0; this.refreshPause(); this.audio.ui(); }
  }
  refreshPause() {
    document.querySelectorAll('#pause-menu .mi').forEach((el, i) => el.classList.toggle('sel', i === this.pauseIndex));
  }
  pauseConfirm() {
    const id = this.pauseItems[this.pauseIndex].id;
    this.audio.select();
    if (id === 'resume') this.game.match.resume();
    else if (id === 'quality') { this.game.cycleQuality(); this.pauseItems[this.pauseIndex].label = 'CALIDAD: ' + this.game.qualityLabel; this.buildPauseMenu(); this.pauseIndex = 2; this.refreshPause(); }
    else if (id === 'controls') { $('pause').classList.add('hidden'); this.showRemap(); }
    else if (id === 'restart') { $('pause').classList.add('hidden'); this.game.match.paused = false; this.game.match.restart(); }
    else if (id === 'quit') { $('pause').classList.add('hidden'); this.game.toTitle(); }
  }

  // ------------------------------------------------------------ REMAP
  showRemap() {
    this.mode = 'remap';
    $('remap').classList.remove('hidden');
    this.remapIndex = 0; this.remapCol = 0;
    this.buildRemap();
    $('remap-status').textContent = 'Selecciona una acción y presiona el botón que quieras asignar.';
  }
  hideRemap() {
    $('remap').classList.add('hidden');
    this.input.cancelCapture();
    this.mode = 'fight';
    this.showPause(true);
  }
  buildRemap() {
    const wrap = $('remap-cols');
    wrap.innerHTML = '';
    this.remapRows = [];
    for (let p = 0; p < 2; p++) {
      const col = document.createElement('div');
      col.className = 'remap-col' + (p === 1 ? ' p2' : '');
      col.innerHTML = `<h3>JUGADOR ${p + 1}</h3>`;
      for (const a of ACTIONS) {
        const row = document.createElement('div');
        row.className = 'rrow'; row.dataset.p = p; row.dataset.a = a;
        const lab = this.input.labelFor(p, a);
        row.innerHTML = `<span>${ACTION_LABELS[a]}</span><span class="rb pad">${lab.pad}</span><span class="rb key">${lab.key}</span>`;
        row.querySelector('.pad').addEventListener('click', e => { e.stopPropagation(); this.startRemap(p, a, 'pad', this.remapRows.length); });
        row.querySelector('.key').addEventListener('click', e => { e.stopPropagation(); this.startRemap(p, a, 'key', this.remapRows.length); });
        row.addEventListener('click', () => { this.startRemap(p, a, 'pad', this.remapRows.length); });
        col.appendChild(row);
        this.remapRows.push({ p, a, row, el: row });
      }
      wrap.appendChild(col);
    }
    this.refreshRemap();
  }
  refreshRemap() {
    for (const r of this.remapRows) {
      const lab = this.input.labelFor(r.p, r.a);
      r.row.querySelector('.pad').textContent = lab.pad;
      r.row.querySelector('.key').textContent = lab.key;
      r.row.classList.toggle('sel', r === this.remapRows[this.remapIndex] && this.remapCol === 0);
      r.row.classList.toggle('waiting', this.input.capture && this.input.capture.player === r.p && this.input.capture.action === r.a);
    }
  }
  startRemap(p, a, source, idx) {
    this.remapIndex = idx; this.remapCol = 0;
    if (source === 'pad' && !this.input.hasPad(p)) {
      $('remap-status').textContent = `Jugador ${p + 1} no tiene mando conectado: asigna una tecla.`;
      source = 'key';
    }
    this.input.beginCapture(p, a, source);
    $('remap-status').textContent = `Jugador ${p + 1} · ${ACTION_LABELS[a]}: presiona ${source === 'pad' ? 'un botón del mando' : 'una tecla'}… (Círculo/Esc para cancelar)`;
    this.refreshRemap();
  }

  // ------------------------------------------------------------ RESULTS
  buildResultsMenu() {
    const m = $('res-menu');
    m.innerHTML = '';
    this.resItems.forEach((it, i) => {
      const d = document.createElement('div');
      d.className = 'mi'; d.dataset.i = i;
      d.innerHTML = `<span>${it.label}</span><small>${it.sub}</small>`;
      d.addEventListener('click', () => { this.resIndex = i; this.resConfirm(); });
      m.appendChild(d);
    });
  }
  showResults(winner, loser, wins) {
    this.mode = 'results';
    this.show('screen-results');
    $('res-name').textContent = winner.data.name;
    $('res-quote').textContent = '“' + winner.data.quote + '”';
    $('res-img').src = this.game.renderPortrait?.(winner.data) || winner.data.portrait;
    $('res-img').alt = winner.data.name;
    this.resIndex = 0;
    this.refreshResults();
    $('round-banner').classList.add('hidden');
    $('cinematic').classList.add('hidden');
    $('speedlines').classList.remove('on');
    $('slowfx').classList.remove('on');
  }
  refreshResults() {
    document.querySelectorAll('#res-menu .mi').forEach((el, i) => el.classList.toggle('sel', i === this.resIndex));
  }
  resConfirm() {
    const id = this.resItems[this.resIndex].id;
    this.audio.select();
    if (id === 'rematch') { this.mode = 'fight'; this.game.match.restart(); }
    else if (id === 'chars') { this.game.match.dispose(); this.toSelect(); }
    else if (id === 'menu') { this.game.toTitle(); }
  }

  // ------------------------------------------------------------ DISCONNECT
  handleDisconnect(p) {
    if (this.mode !== 'fight') return;
    if (this.game.match) {
      this.game.match.paused = true;
      this.showPause(true);
      this.pauseItems[0].sub = `Jugador ${p + 1} sin mando: usa el teclado o reconecta`;
      this.buildPauseMenu();
      this.refreshPause();
      this.toast(p, 'MANDO DESCONECTADO');
    }
  }

  // ------------------------------------------------------------ UPDATE
  update(dt) {
    const inp = this.input;
    if (this.bannerT > 0) { this.bannerT -= dt; if (this.bannerT <= 0) this.bannerHide(); }

    if (this.mode === 'boot') {
      this.anyPressToReady();
      if (this.bootTimer > 0) { this.bootTimer -= dt; if (this.bootTimer <= 0) this.toSelect(); }
      return;
    }

    if (this.mode === 'select') {
      if (this.selReadyT > 0) {
        this.selReadyT -= dt;
        if (this.selReadyT <= 0) { this.toArena(); return; }
      }
      for (let p = 0; p < 2; p++) {
        const n = inp.navEdge(p);
        if (n.x || n.y) this.selectMove(p, n.x, n.y);
        if (inp.pressed(p, 'light') || inp.pressed(p, 'jump')) this.confirmSelect(p);
        if (inp.pressed(p, 'special') || inp.pressed(p, 'block')) {
          if (this.ready[p]) { this.ready[p] = false; this.audio.back(); this.refreshSelect(); }
          else { this.audio.back(); this.boot(); return; }
        }
        if (inp.pressed(p, 'lock')) { this.cursor[p] = Math.floor(Math.random() * this.roster.length); this.picks[p] = this.cursor[p]; this.audio.select(); this.refreshSelect(); }
      }
      return;
    }

    if (this.mode === 'arena') {
      const n = inp.navEdge(0);
      const arenaCount = document.querySelectorAll('.arena-card').length;
      if (n.x && !this.arenaLock) { this.arenaSel = (this.arenaSel + (n.x > 0 ? 1 : -1) + arenaCount) % arenaCount; this.refreshArena(); this.audio.move(); }
      if (n.y && !this.arenaLock) { this.arenaSel = (this.arenaSel + (n.y > 0 ? 1 : -1) + arenaCount) % arenaCount; this.refreshArena(); this.audio.move(); }
      if (inp.pressed(0, 'light') || inp.pressed(1, 'light') || inp.pressed(0, 'jump') || inp.pressed(1, 'jump')) this.confirmArena();
      if (inp.pressed(0, 'special') || inp.pressed(1, 'special')) { this.audio.back(); this.toSelect(); }
      return;
    }

    if (this.mode === 'fight') {
      if (this.game.match && this.game.match.paused) {
        const n = inp.navEdge(0);
        const n2 = inp.navEdge(1);
        const dy = n.y || n2.y;
        if (dy) { this.pauseIndex = (this.pauseIndex + dy + this.pauseItems.length) % this.pauseItems.length; this.refreshPause(); this.audio.move(); }
        if (inp.pressed(0, 'light') || inp.pressed(1, 'light') || inp.pressed(0, 'jump') || inp.pressed(1, 'jump') || inp.pressed(0, 'pause') || inp.pressed(1, 'pause')) this.pauseConfirm();
      } else if (this.game.match && (inp.pressed(0, 'pause') || inp.pressed(1, 'pause'))) {
        this.game.match.pause();
      }
      return;
    }

    if (this.mode === 'remap') {
      if (inp.capture) {
        if (inp.pressed(0, 'special') || inp.pressed(1, 'special') || inp.pressed(0, 'block') || inp.pressed(1, 'block')) {
          inp.cancelCapture();
          $('remap-status').textContent = 'Asignación cancelada.';
          this.refreshRemap();
        }
        return;
      }
      const n = inp.navEdge(0);
      const n2 = inp.navEdge(1);
      const dy = n.y || n2.y, dx = n.x || n2.x;
      if (dy) { this.remapIndex = (this.remapIndex + dy + this.remapRows.length) % this.remapRows.length; this.refreshRemap(); this.audio.move(); }
      if (dx) { this.remapCol = (this.remapCol + dx + 2) % 2; this.refreshRemap(); this.audio.move(); }
      if (inp.pressed(0, 'light') || inp.pressed(1, 'light') || inp.pressed(0, 'jump') || inp.pressed(1, 'jump')) {
        const r = this.remapRows[this.remapIndex];
        if (r) this.startRemap(r.p, r.a, this.remapCol === 0 ? 'pad' : 'key', this.remapIndex);
      }
      if (inp.pressed(0, 'special') || inp.pressed(1, 'special') || inp.pressed(0, 'pause') || inp.pressed(1, 'pause')) {
        this.audio.back(); this.hideRemap();
      }
      return;
    }

    if (this.mode === 'results') {
      const n = inp.navEdge(0), n2 = inp.navEdge(1);
      const dy = n.y || n2.y;
      if (dy) { this.resIndex = (this.resIndex + dy + this.resItems.length) % this.resItems.length; this.refreshResults(); this.audio.move(); }
      if (inp.pressed(0, 'light') || inp.pressed(1, 'light') || inp.pressed(0, 'jump') || inp.pressed(1, 'jump')) this.resConfirm();
      return;
    }
  }
}
