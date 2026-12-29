/* Crash Engine — block runtime & stage renderer.
 * Runs a project (plain JSON, see blocks.js) on a 480x360 canvas.
 * Used by the editor stage and the player page.
 *
 * Besides classic Scratch-style blocks it understands:
 *   - Arcade physics: gravity, velocity, jumping, ground level, lives, screen shake / flash
 *   - Clones (create clone of, when I start as a clone, delete this clone)
 *   - Image assets stored inside the project (project.assets -> "asset:<id>" costumes / backdrops)
 */
(function (global) {
  'use strict';

  const W = 480, H = 360;
  const EMOJI_FONT = '"Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji","Twemoji Mozilla",sans-serif';
  const UI_FONT = '"Segoe UI",system-ui,-apple-system,Arial,sans-serif';
  const GRAVITY_ACCEL = 900;      // px/s² at gravity = 1
  const ASSET_DRAW_SIZE = 56;     // largest side of a sprite image at size 100 %
  const MAX_CLONES = 300;
  const MAX_CLONE_LIMIT = 1000;

  function normalizeCloneLimit(v) {
    if (v === undefined || v === null || v === '') return MAX_CLONES;
    const n = Math.round(Number(v));
    if (!isFinite(n)) return MAX_CLONES;
    return clamp(n, 1, MAX_CLONE_LIMIT);
  }

  // ---- tiny colour helpers for pen RGB / hue tools ----------------------------
  const NAMED_COLORS = {
    black: '#000000', white: '#ffffff', red: '#ff0000', green: '#008000', lime: '#00ff00', blue: '#0000ff',
    yellow: '#ffff00', cyan: '#00ffff', aqua: '#00ffff', magenta: '#ff00ff', fuchsia: '#ff00ff', orange: '#ffa500',
    purple: '#800080', pink: '#ffc0cb', gray: '#808080', grey: '#808080', silver: '#c0c0c0', maroon: '#800000',
    olive: '#808000', navy: '#000080', teal: '#008080', brown: '#a52a2a', gold: '#ffd700', indigo: '#4b0082'
  };
  function parseColorToRgb(raw) {
    let s = String(raw === undefined || raw === null ? '' : raw).trim().toLowerCase();
    if (NAMED_COLORS[s]) s = NAMED_COLORS[s];
    let m = /^#([0-9a-f]{3})$/.exec(s);
    if (m) return [parseInt(m[1][0] + m[1][0], 16), parseInt(m[1][1] + m[1][1], 16), parseInt(m[1][2] + m[1][2], 16)];
    m = /^#([0-9a-f]{6})$/.exec(s);
    if (m) return [parseInt(m[1].slice(0, 2), 16), parseInt(m[1].slice(2, 4), 16), parseInt(m[1].slice(4, 6), 16)];
    m = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/.exec(s);
    if (m) return [clamp(Math.round(+m[1]), 0, 255), clamp(Math.round(+m[2]), 0, 255), clamp(Math.round(+m[3]), 0, 255)];
    return null;
  }
  function rgbToHex(r, g, b) {
    const h = n => clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0');
    return '#' + h(r) + h(g) + h(b);
  }
  function rgbToHsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    let h = 0, s = 0, l = (max + min) / 2;
    if (max !== min) {
      const d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
      else if (max === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
      h /= 6;
    }
    return [h, s, l];
  }
  function hslToRgb(h, s, l) {
    h = ((h % 1) + 1) % 1;
    if (s === 0) { const v = Math.round(l * 255); return [v, v, v]; }
    const hue = (p, q, t) => {
      if (t < 0) t += 1; if (t > 1) t -= 1;
      if (t < 1 / 6) return p + (q - p) * 6 * t;
      if (t < 1 / 2) return q;
      if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
      return p;
    };
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    return [hue(p, q, h + 1 / 3) * 255, hue(p, q, h) * 255, hue(p, q, h - 1 / 3) * 255];
  }
  const MAX_PHYSICS_DT = 0.05;    // seconds — stops sprites teleporting after a lag spike

  function toNum(v) {
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    const n = parseFloat(v);
    return isFinite(n) ? n : 0;
  }

  function roundNum(n) {
    return Math.round(n * 1e9) / 1e9;
  }

  function toStr(v) {
    if (typeof v === 'string') return v;
    if (typeof v === 'number') return String(roundNum(v));
    if (v === undefined || v === null) return '';
    if (typeof v === 'boolean') return v ? 'true' : 'false';
    return String(v);
  }

  function isNumeric(v) {
    if (typeof v === 'number') return isFinite(v);
    if (typeof v !== 'string') return false;
    const s = v.trim();
    return s !== '' && isFinite(Number(s));
  }

  /** -1, 0, 1 — numeric when both sides are numeric, case-insensitive text otherwise. */
  function compareValues(a, b) {
    if (isNumeric(a) && isNumeric(b)) {
      const x = Number(a), y = Number(b);
      return x < y ? -1 : x > y ? 1 : 0;
    }
    const x = toStr(a).toLowerCase(), y = toStr(b).toLowerCase();
    return x < y ? -1 : x > y ? 1 : 0;
  }

  function truthy(v) {
    if (typeof v === 'boolean') return v;
    if (typeof v === 'number') return v !== 0;
    const s = String(v).toLowerCase();
    return s !== '' && s !== '0' && s !== 'false';
  }

  function clamp(n, lo, hi) { return Math.max(lo, Math.min(hi, n)); }

  /** Stage speed: 0 = Turbo (many logic steps per screen frame), else 10–240 fps (default 60). */
  function normalizeFps(v) {
    if (v === undefined || v === null || v === '') return 60;
    const n = Number(v);
    if (!isFinite(n)) return 60;
    const r = Math.round(n);
    if (r <= 0) return 0;
    return clamp(r, 10, 240);
  }

  function normalizeDirection(d) {
    let r = ((d + 180) % 360 + 360) % 360 - 180;
    if (r === -180) r = 180;
    return r;
  }

  function normKey(e) {
    const k = e.key;
    if (k === ' ' || k === 'Spacebar') return 'space';
    if (k === 'ArrowUp') return 'up arrow';
    if (k === 'ArrowDown') return 'down arrow';
    if (k === 'ArrowLeft') return 'left arrow';
    if (k === 'ArrowRight') return 'right arrow';
    if (k === 'Enter') return 'enter';
    if (k && k.length === 1) return k.toLowerCase();
    return null;
  }

  function isTypingTarget(t) {
    if (!t || !t.tagName) return false;
    const tag = t.tagName.toLowerCase();
    return tag === 'input' || tag === 'textarea' || tag === 'select' || t.isContentEditable;
  }

  function isAssetRef(v) {
    return typeof v === 'string' && v.indexOf('asset:') === 0 && v.length > 6;
  }

  function backdropDef(id) {
    const list = global.BACKDROPS || [];
    for (const b of list) if (b.id === id) return b;
    return list[0] || { draw(ctx, w, h) { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); } };
  }

  // ---- Sound presets ------------------------------------------------------
  const SOUND_PRESETS = {
    pop: [[0, 620, 0.08, 'sine']],
    coin: [[0, 988, 0.07, 'square'], [0.07, 1319, 0.16, 'square']],
    jump: [[0, 330, 0.06, 'sine'], [0.06, 494, 0.06, 'sine'], [0.12, 660, 0.1, 'sine']],
    laser: [[0, 1400, 0.06, 'sawtooth'], [0.06, 800, 0.07, 'sawtooth'], [0.13, 400, 0.1, 'sawtooth']],
    powerup: [[0, 523, 0.07, 'square'], [0.07, 659, 0.07, 'square'], [0.14, 784, 0.07, 'square'], [0.21, 1047, 0.14, 'square']],
    win: [[0, 523, 0.1, 'triangle'], [0.1, 659, 0.1, 'triangle'], [0.2, 784, 0.1, 'triangle'], [0.3, 1047, 0.3, 'triangle']],
    lose: [[0, 392, 0.14, 'sawtooth'], [0.15, 330, 0.14, 'sawtooth'], [0.3, 262, 0.16, 'sawtooth'], [0.46, 196, 0.28, 'sawtooth']],
    hurt: [[0, 220, 0.12, 'sawtooth'], [0.05, 150, 0.16, 'square']],
    whoosh: [[0, 700, 0.07, 'sine'], [0.07, 520, 0.07, 'sine'], [0.14, 360, 0.09, 'sine']],
    blip: [[0, 880, 0.05, 'sine'], [0.06, 1100, 0.05, 'sine']]
  };

  // ========================================================================
  class Runtime {
    constructor(project, canvas, opts) {
      opts = opts || {};
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.penCanvas = document.createElement('canvas');
      this.penCanvas.width = W; this.penCanvas.height = H;
      this.penCtx = this.penCanvas.getContext('2d');
      this.keys = new Set();
      this.mouse = { x: 0, y: 0, down: false };
      this.now = performance.now();
      this.timerStart = this.now;
      this.threads = [];
      this.threadSeq = 0;
      this.cloneSeq = 0;
      this.flagClicked = false;
      this.destroyed = false;
      this.audio = null;
      this.activeAudio = new Set();
      this.listeners = [];
      this.images = {};
      this.backdrop = null;
      this.settings = {};
      this.lists = {};
      this.volume = 1;
      this.answer = '';
      this.shakeUntil = 0;
      this.flash = null;
      this.lastStep = 0;
      this.sprites = {};
      this.defs = {};
      this.spriteOrder = [];
      this.stageFps = 60;
      this.cloneLimit = MAX_CLONES;
      this.freezeUntil = 0;
      this.tempo = 120;
      this.fadeAlpha = 0;
      this.monitors = { vars: {}, lists: {} };
      this._simOffset = 0;       // extra simulated ms added by Turbo mode
      this._lastFrameTs = 0;
      this._statsStart = 0;
      this._statsFrames = 0;
      this._statsSteps = 0;
      this._measuredFps = 0;
      this._measuredSteps = 0;
      this._loop = this._loop.bind(this);

      this._bindInput();
      this.load(project || { sprites: [], variables: [] });
      this._raf = requestAnimationFrame(this._loop);
    }

    destroy() {
      this.destroyed = true;
      cancelAnimationFrame(this._raf);
      this.listeners.forEach(([target, type, fn, opt]) => target.removeEventListener(type, fn, opt));
      this.listeners = [];
      this.stopAll();
    }

    // ---- lifecycle --------------------------------------------------------
    load(project) {
      this.stopAll();
      this.project = project || {};
      this.stageFps = normalizeFps(this.project.stage && this.project.stage.fps);
      this.cloneLimit = normalizeCloneLimit(this.project.stage && this.project.stage.cloneLimit);
      this.freezeUntil = 0;
      this.tempo = 120;
      this.fadeAlpha = 0;
      this._simOffset = 0;
      this._lastFrameTs = 0;
      this.answer = '';
      const mon = (this.project.stage && this.project.stage.monitors) || {};
      this.monitors = {
        vars: Object.assign({}, mon.vars && typeof mon.vars === 'object' ? mon.vars : {}),
        lists: Object.assign({}, mon.lists && typeof mon.lists === 'object' ? mon.lists : {})
      };
      this.vars = {};
      (this.project.variables || []).forEach(v => { this.vars[v.id] = v.value; });
      this.lists = {};
      (this.project.lists || []).forEach(l => { this.lists[l.id] = Array.isArray(l.items) ? l.items.slice() : []; });
      this.animations = (Array.isArray(this.project.animations) ? this.project.animations : [])
        .filter(a => a && typeof a === 'object' && Array.isArray(a.frames) && a.frames.length);
      this.animById = {};
      this.animByName = {};
      this.animations.forEach(a => {
        if (a.id) this.animById[a.id] = a;
        if (a.name) this.animByName[String(a.name).toLowerCase()] = a;
      });
      this.volume = 1;
      this.backdrop = null;
      this.shakeUntil = 0;
      this.flash = null;
      this.cloneSeq = 0;
      this.loadImages(this.project);
      this.resetSprites();
      this.clearPen();
      this.flagClicked = false;
      this.timerStart = performance.now();
      this.render();
    }

    /** Decode the project's embedded image assets (data URIs only) into Image objects. */
    loadImages(project) {
      this.images = {};
      const list = (project && Array.isArray(project.assets)) ? project.assets : [];
      list.forEach(a => {
        if (!a || typeof a.id !== 'string' || this.images[a.id]) return;
        if (typeof a.data !== 'string' || a.data.indexOf('data:image/') !== 0) return;
        const img = new Image();
        img._ready = false;
        img._broken = false;
        img.onload = () => { img._ready = true; if (!this.destroyed) this.render(); };
        img.onerror = () => { img._broken = true; };
        img.src = a.data;
        this.images[a.id] = img;
      });
    }

    /** Ready image for an "asset:<id>" reference, or null. */
    imageFor(ref) {
      if (!isAssetRef(ref)) return null;
      const img = this.images[ref.slice(6)];
      return (img && img._ready && img.naturalWidth > 0) ? img : null;
    }

    assetMeta(id) {
      const list = (this.project && Array.isArray(this.project.assets)) ? this.project.assets : [];
      for (const a of list) if (a && a.id === id) return a;
      return null;
    }

    resetSprites() {
      this.sprites = {};
      this.defs = {};
      this.spriteOrder = [];
      this.cloneSeq = 0;
      (this.project.sprites || []).forEach(s => {
        this.defs[s.id] = s;
        this.spawnSprite(s, s.id, false);
        this.spriteOrder.push(s.id);
      });
    }

    /** Create a runtime sprite instance from a project sprite definition. */
    spawnSprite(def, id, isClone) {
      const sp = {
        id: id,
        baseId: def.id,
        def: def,
        isClone: !!isClone,
        name: def.name || 'Sprite',
        x: toNum(def.x), y: toNum(def.y),
        direction: toNum(def.direction === undefined ? 90 : def.direction),
        size: toNum(def.size === undefined ? 100 : def.size),
        visible: def.visible !== false,
        costume: def.costume || '🐱',
        ghost: 0, brightness: 0,
        bubble: null,
        anim: null,
        stageText: null,
        penDown: false, penColor: '#3b82f6', penSize: 3, penAlpha: 1,
        // Arcade physics state
        vx: 0, vy: 0,
        gravity: 1, jumpPower: 420, groundY: -140, onGround: false,
        lives: 3,
        touchingPrev: {}
      };
      this.sprites[id] = sp;
      return sp;
    }

    /** Every live instance (original + clones) of a project sprite id. */
    instancesOf(baseId) {
      const out = [];
      if (!baseId) return out;
      this.spriteOrder.forEach(id => {
        const sp = this.sprites[id];
        if (sp && sp.baseId === baseId) out.push(sp);
      });
      return out;
    }

    liveSprites() {
      const out = [];
      this.spriteOrder.forEach(id => {
        const sp = this.sprites[id];
        if (sp) out.push(sp);
      });
      return out;
    }

    greenFlag() {
      this.stopAll();
      this.flagClicked = true;
      this.resetSprites();
      this.clearPen();
      this.backdrop = null;
      this.shakeUntil = 0;
      this.flash = null;
      this.freezeUntil = 0;
      this.tempo = 120;
      this.timerStart = this.now;
      this.lastStep = 0;
      this.liveSprites().forEach(sp => {
        const scripts = (sp.def && sp.def.scripts) || [];
        scripts.forEach(script => {
          if (script[0] && script[0].type === 'events_whenflagclicked') {
            this.startThread(script.slice(1), sp.id);
          }
        });
      });
    }

    stopAll() {
      this.threads.forEach(t => { t.dead = true; });
      this.threads = [];
      this.freezeUntil = 0;
      this.fadeAlpha = 0;
      this.flagClicked = false; // stopped: key / click / touch / broadcast hats wait for the next 🏁
      if (this.sprites) {
        // Speech bubbles stay on screen (so a final "Game over!" can be read); resetSprites clears them on 🏁.
        Object.keys(this.sprites).forEach(id => {
          const sp = this.sprites[id];
          if (sp) { sp.penDown = false; sp.anim = null; sp.stageText = null; }
        });
      }
      this.clearPen();
    }

    clearPen() {
      if (this.penCtx) this.penCtx.clearRect(0, 0, W, H);
    }

    // ---- input ------------------------------------------------------------
    _listen(target, type, fn, opt) {
      target.addEventListener(type, fn, opt);
      this.listeners.push([target, type, fn, opt]);
    }

    _bindInput() {
      this._onKeyDown = e => {
        if (isTypingTarget(e.target)) return;
        const k = normKey(e);
        if (!k) return;
        const isNew = !this.keys.has(k);
        this.keys.add(k);
        if (this.flagClicked && (k === 'space' || k === 'up arrow' || k === 'down arrow' || k === 'left arrow' || k === 'right arrow')) {
          e.preventDefault();
        }
        // Arrow keys / space scroll the page on the player page; the player page adds its own guard.
        if (isNew && this.flagClicked) this.startHats('key', k);
      };
      this._onKeyUp = e => {
        const k = normKey(e);
        if (k) this.keys.delete(k);
      };
      this._onBlur = () => { this.keys.clear(); this.mouse.down = false; };
      this._listen(window, 'keydown', this._onKeyDown);
      this._listen(window, 'keyup', this._onKeyUp);
      this._listen(window, 'blur', this._onBlur);

      const toStage = e => {
        const r = this.canvas.getBoundingClientRect();
        const px = (e.clientX - r.left) / Math.max(1, r.width) * W;
        const py = (e.clientY - r.top) / Math.max(1, r.height) * H;
        return { x: px - W / 2, y: H / 2 - py };
      };
      this._listen(this.canvas, 'pointerdown', e => {
        const p = toStage(e);
        this.mouse.x = p.x; this.mouse.y = p.y; this.mouse.down = true;
        if (this.flagClicked) {
          const hit = this._topSpriteAt(p.x, p.y);
          if (hit) this.startHats('click', hit);
        }
      });
      this._listen(this.canvas, 'pointermove', e => {
        const p = toStage(e);
        this.mouse.x = p.x; this.mouse.y = p.y;
      });
      this._listen(window, 'pointerup', () => { this.mouse.down = false; });
      this._listen(this.canvas, 'pointercancel', () => { this.mouse.down = false; });
      this._listen(this.canvas, 'pointerleave', () => { /* keep last mouse position, like Scratch */ });
      this._listen(this.canvas, 'contextmenu', e => e.preventDefault());
    }

    _topSpriteAt(x, y) {
      for (let i = this.spriteOrder.length - 1; i >= 0; i--) {
        const sp = this.sprites[this.spriteOrder[i]];
        if (!sp || !sp.visible) continue;
        const r = this.radius(sp);
        if (Math.hypot(sp.x - x, sp.y - y) <= Math.max(r, 14)) return sp.id;
      }
      return null;
    }

    // ---- threads ----------------------------------------------------------
    /**
     * Start scripts that match a hat.
     *   kind 'key'       arg = key name
     *   kind 'broadcast' arg = message name
     *   kind 'click'     arg = sprite instance id
     *   kind 'clone'     arg = clone instance id (starts "when I start as a clone")
     *   kind 'touch'     arg = { spriteId, target }
     */
    startHats(kind, arg) {
      const started = [];
      const live = this.liveSprites();
      live.forEach(sp => {
        const scripts = (sp.def && sp.def.scripts) || [];
        scripts.forEach(script => {
          const hat = script[0];
          if (!hat) return;
          let match = false;
          if (kind === 'key') match = hat.type === 'events_whenkeypressed' && (hat.fields.KEY === arg || hat.fields.KEY === 'any');
          else if (kind === 'broadcast') match = hat.type === 'events_whenbroadcast' && hat.fields.MSG === arg;
          else if (kind === 'click') match = hat.type === 'events_whenclicked' && sp.id === arg;
          else if (kind === 'clone') match = hat.type === 'control_when_clone' && sp.id === arg;
          else if (kind === 'touch') match = hat.type === 'events_when_touching' && sp.id === arg.spriteId && hat.fields.TARGET === arg.target;
          else if (kind === 'backdrop') match = hat.type === 'events_whenbackdropswitch' && hat.fields.BACKDROP === arg;
          else if (kind === 'animend') match = hat.type === 'anim_whenend' && sp.id === arg;
          if (match) started.push(this.startThread(script.slice(1), sp.id));
        });
      });
      return started;
    }

    startThread(stmts, spriteId) {
      const thread = { id: ++this.threadSeq, spriteId, dead: false, waitUntil: 0, untilFn: null };
      thread.gen = this.runSeq(stmts, thread);
      this.threads.push(thread);
      return thread;
    }

    /** Clones — copies of a sprite that share its scripts. */
    createClone(parent) {
      if (!parent) return null;
      if (this.spriteOrder.length >= (this.cloneLimit || MAX_CLONES)) return null;
      const def = parent.def || this.defs[parent.baseId];
      if (!def) return null;
      const id = parent.baseId + '#c' + (++this.cloneSeq);
      const sp = this.spawnSprite(def, id, true);
      // A clone starts with the parent's current look and position (like Scratch), but with fresh physics.
      sp.x = parent.x; sp.y = parent.y;
      sp.direction = parent.direction; sp.size = parent.size;
      sp.visible = parent.visible; sp.costume = parent.costume;
      sp.ghost = parent.ghost; sp.brightness = parent.brightness;
      sp.penColor = parent.penColor; sp.penSize = parent.penSize; sp.penAlpha = parent.penAlpha;
      sp.gravity = parent.gravity; sp.jumpPower = parent.jumpPower; sp.groundY = parent.groundY;
      sp.lives = parent.lives;
      this.spriteOrder.push(id);
      this.startHats('clone', id);
      return sp;
    }

    deleteClone(sp) {
      if (!sp || !sp.isClone) return;
      this.threads.forEach(t => { if (t.spriteId === sp.id) t.dead = true; });
      delete this.sprites[sp.id];
      const i = this.spriteOrder.indexOf(sp.id);
      if (i >= 0) this.spriteOrder.splice(i, 1);
    }

    /** Change the stage speed at runtime (0 = Turbo). Returns the normalized value. */
    setFps(fps) {
      this.stageFps = normalizeFps(fps);
      this._lastFrameTs = 0;
      this._statsStart = 0;
      this._statsFrames = 0;
      this._statsSteps = 0;
      this._measuredFps = 0;
      this._measuredSteps = 0;
      return this.stageFps;
    }

    /** Live performance snapshot for the debugger overlay. */
    getStats() {
      let clones = 0;
      if (this.sprites) Object.keys(this.sprites).forEach(id => { if (this.sprites[id] && this.sprites[id].isClone) clones++; });
      let blocks = 0, scripts = 0;
      const walk = b => {
        if (!b || typeof b !== 'object') return 0;
        let n = 1;
        if (b.inputs) Object.keys(b.inputs).forEach(k => { const i = b.inputs[k]; if (i && i.block) n += walk(i.block); });
        ['body', 'else'].forEach(k => { if (Array.isArray(b[k])) b[k].forEach(c => { n += walk(c); }); });
        return n;
      };
      ((this.project && this.project.sprites) || []).forEach(sp => {
        (sp && Array.isArray(sp.scripts) ? sp.scripts : []).forEach(sc => {
          if (!Array.isArray(sc) || !sc.length) return;
          scripts++;
          sc.forEach(b => { blocks += walk(b); });
        });
      });
      return {
        fps: Math.round(this._measuredFps * 10) / 10,
        stepsPerSecond: this._measuredSteps,
        targetFps: this.stageFps,
        turbo: this.stageFps === 0,
        threads: this.threads ? this.threads.length : 0,
        clones: clones,
        cloneLimit: this.cloneLimit || MAX_CLONES,
        sprites: this.spriteOrder ? this.spriteOrder.length : 0,
        blocks: blocks,
        scripts: scripts,
        frozen: !!(this.freezeUntil && this.now < this.freezeUntil),
        running: !!this.flagClicked
      };
    }

    _hasMovingSprites() {
      if (!this.flagClicked || !this.sprites) return false;
      for (const id of this.spriteOrder) {
        const sp = this.sprites[id];
        if (!sp) continue;
        if (Math.abs(toNum(sp.vx)) > 0.001 || Math.abs(toNum(sp.vy)) > 0.001) return true;
      }
      return false;
    }

    _recordStats(ts, steps) {
      if (!this._statsStart) this._statsStart = ts;
      this._statsFrames++;
      this._statsSteps += steps;
      const el = ts - this._statsStart;
      if (el >= 500) {
        this._measuredFps = Math.round(this._statsFrames * 1000 / el * 10) / 10;
        this._measuredSteps = Math.round(this._statsSteps * 1000 / el);
        this._statsStart = ts;
        this._statsFrames = 0;
        this._statsSteps = 0;
      }
    }

    _loop(ts) {
      if (this.destroyed) return;
      let steps = 0;
      if (this.stageFps > 0) {
        // Frame-rate cap: skip this animation frame until enough time has passed.
        const interval = 1000 / this.stageFps;
        if (this._lastFrameTs && ts - this._lastFrameTs < interval - 0.75) {
          this._raf = requestAnimationFrame(this._loop);
          return;
        }
        this._lastFrameTs = ts;
        this.now = ts + this._simOffset;
        this._step();
        steps = 1;
      } else {
        // Turbo mode: keep stepping logic inside a small time budget for each screen frame.
        this._lastFrameTs = 0;
        const stepMs = 1000 / 60, budgetMs = 8, maxSub = 12;
        const clock = () => (global.performance && typeof global.performance.now === 'function') ? global.performance.now() : Date.now();
        const hardStart = clock();
        this.now = ts + this._simOffset;
        this._step();
        steps = 1;
        while (steps < maxSub) {
          if (!this.threads.length && !this._hasMovingSprites()) break;
          if (clock() - hardStart >= budgetMs) break;
          this._simOffset += stepMs;
          this.now = ts + this._simOffset;
          this._step();
          steps++;
        }
        this.now = ts + this._simOffset;
      }
      this.render();
      this._recordStats(ts, steps);
      this._raf = requestAnimationFrame(this._loop);
    }

    _step() {
      const now = this.now;
      // First frame after 🏁 has dt = 0 so "when flag clicked" scripts (e.g. "set gravity to 0")
      // run before gravity gets a chance to pull sprites down for one frame.
      const dt = this.lastStep ? clamp((now - this.lastStep) / 1000, 0, MAX_PHYSICS_DT) : 0;
      this.lastStep = now;

      // Hit-stop: "freeze everything for ..." pauses physics, scripts and animations for a moment.
      if (this.freezeUntil) {
        if (now < this.freezeUntil) return;
        this.freezeUntil = 0;
      }

      // 1) Physics: velocity + gravity + landing on the ground line.
      // Only while the project is running — sprites stay put before 🏁 and after stop all.
      if (this.flagClicked && this.sprites) {
        this.liveSprites().forEach(sp => {
          sp.x += sp.vx * dt;
          sp.y += sp.vy * dt;
          if (sp.gravity > 0) {
            sp.vy -= GRAVITY_ACCEL * sp.gravity * dt;
            if (sp.y <= sp.groundY && sp.vy <= 0) {
              sp.y = sp.groundY;
              sp.vy = 0;
              sp.onGround = true;
            } else {
              sp.onGround = false;
            }
          } else {
            sp.onGround = false;
          }
        });
      }

      // 2) Run scripts.
      if (this.threads.length) {
        const list = this.threads.slice();
        for (const t of list) {
          if (t.dead) continue;
          if (t.waitUntil && now < t.waitUntil) continue;
          if (t.untilFn) {
            let ok = false;
            try { ok = !!t.untilFn(); } catch (e) { ok = false; }
            if (!ok) continue;
            t.untilFn = null;
          }
          t.waitUntil = 0;
          let res;
          try {
            res = t.gen.next(now);
          } catch (err) {
            console.error('[Crash Engine] script error:', err);
            t.dead = true;
            continue;
          }
          if (res.done) { t.dead = true; continue; }
          const v = res.value;
          if (v && typeof v === 'object') {
            if (v.wait != null) t.waitUntil = now + Math.max(0, toNum(v.wait)) * 1000;
            else if (v.until) t.untilFn = v.until;
          }
        }
        this.threads = this.threads.filter(t => !t.dead);
      }

      // 2b) Frame-by-frame animations (set costume each frame; fire "when animation finishes").
      if (this.flagClicked && this.sprites) this.stepAnimations(now);

      // 3) "when touching" hats (fired on the frame contact starts).
      if (this.flagClicked && this.sprites) {
        this.liveSprites().forEach(sp => {
          const scripts = (sp.def && sp.def.scripts) || [];
          scripts.forEach(script => {
            const hat = script[0];
            if (!hat || hat.type !== 'events_when_touching') return;
            const target = hat.fields.TARGET;
            const key = String(target);
            const nowTouch = this.isTouching(sp, target);
            const prev = !!sp.touchingPrev[key];
            sp.touchingPrev[key] = nowTouch;
            if (nowTouch && !prev) this.startHats('touch', { spriteId: sp.id, target: target });
          });
        });
      }

      // 4) Expire speech bubbles.
      if (this.sprites) {
        Object.keys(this.sprites).forEach(id => {
          const sp = this.sprites[id];
          if (sp && sp.bubble && sp.bubble.until && now > sp.bubble.until) sp.bubble = null;
          if (sp && sp.stageText && sp.stageText.until && now > sp.stageText.until) sp.stageText = null;
        });
      }
    }

    // ---- value evaluation ---------------------------------------------------
    evalInput(block, name, thread) {
      const inp = block.inputs && block.inputs[name];
      if (!inp) return '';
      if (inp.block) return this.evalReporter(inp.block, thread);
      return inp.value === undefined ? '' : inp.value;
    }

    evalReporter(block, thread) {
      const sp = this.sprites[thread.spriteId];
      const f = block.fields || {};
      const E = n => this.evalInput(block, n, thread);
      switch (block.type) {
        case 'operator_add': return toNum(E('A')) + toNum(E('B'));
        case 'operator_subtract': return toNum(E('A')) - toNum(E('B'));
        case 'operator_multiply': return toNum(E('A')) * toNum(E('B'));
        case 'operator_divide': { const b = toNum(E('B')); return b === 0 ? 0 : toNum(E('A')) / b; }
        case 'operator_mod': { const b = toNum(E('B')); return b === 0 ? 0 : ((toNum(E('A')) % b) + b) % b; }
        case 'operator_round': return Math.round(toNum(E('NUM')));
        case 'operator_random': {
          const a = toNum(E('FROM')), b = toNum(E('TO'));
          const lo = Math.ceil(Math.min(a, b)), hi = Math.floor(Math.max(a, b));
          return lo + Math.floor(Math.random() * (hi - lo + 1));
        }
        case 'operator_lt': return compareValues(E('A'), E('B')) < 0;
        case 'operator_gt': return compareValues(E('A'), E('B')) > 0;
        case 'operator_equals': return compareValues(E('A'), E('B')) === 0;
        case 'operator_and': return truthy(E('A')) && truthy(E('B'));
        case 'operator_or': return truthy(E('A')) || truthy(E('B'));
        case 'operator_not': return !truthy(E('COND'));
        case 'operator_join': return toStr(E('A')) + toStr(E('B'));
        case 'operator_letter_of': {
          const s = toStr(E('STRING'));
          const i = Math.floor(toNum(E('LETTER'))) - 1;
          return (i >= 0 && i < s.length) ? s[i] : '';
        }
        case 'operator_length': return toStr(E('STRING')).length;
        case 'operator_contains': return toStr(E('STRING')).toLowerCase().indexOf(toStr(E('SUBSTRING')).toLowerCase()) !== -1;
        case 'operator_pow': { const r = Math.pow(toNum(E('A')), toNum(E('B'))); return isFinite(r) ? r : 0; }

        // ---- Lists
        case 'lists_item': {
          const arr = this.listArr(f.LIST);
          const i = Math.floor(toNum(E('INDEX'))) - 1;
          return (i >= 0 && i < arr.length) ? arr[i] : '';
        }
        case 'lists_len': return this.listArr(f.LIST).length;
        case 'lists_has': {
          const needle = toStr(E('VALUE')).toLowerCase();
          return this.listArr(f.LIST).some(v => toStr(v).toLowerCase() === needle);
        }
        case 'lists_index': {
          const needle = toStr(E('VALUE')).toLowerCase();
          const i = this.listArr(f.LIST).findIndex(v => toStr(v).toLowerCase() === needle);
          return i + 1;
        }
        case 'lists_join': {
          const sep = toStr(E('SEP'));
          const out = this.listArr(f.LIST).map(toStr).join(sep);
          return out.length > 100000 ? out.slice(0, 100000) : out;
        }
        case 'lists_last': {
          const arr = this.listArr(f.LIST);
          return arr.length ? arr[arr.length - 1] : '';
        }
        case 'lists_sum': {
          let total = 0;
          this.listArr(f.LIST).forEach(v => { if (isNumeric(v)) total += Number(v); });
          return roundNum(total);
        }

        case 'motion_xposition': return sp ? roundNum(sp.x) : 0;
        case 'motion_yposition': return sp ? roundNum(sp.y) : 0;
        case 'motion_direction': return sp ? roundNum(normalizeDirection(sp.direction)) : 90;

        case 'sensing_mousex': return roundNum(this.mouse.x);
        case 'sensing_mousey': return roundNum(this.mouse.y);
        case 'sensing_mousedown': return this.mouse.down;
        case 'sensing_keypressed': return f.KEY === 'any' ? this.keys.size > 0 : this.keys.has(f.KEY);
        case 'sensing_timer': return Math.round((this.now - this.timerStart) / 10) / 100;
        case 'sensing_touching': return sp ? this.isTouching(sp, f.TARGET) : false;
        case 'sensing_distanceto': return sp ? Math.round(this.distanceTo(sp, f.TARGET) * 100) / 100 : 0;
        case 'sensing_answer': return this.answer;
        case 'sensing_current': {
          const d = new Date();
          switch (f.TYPE) {
            case 'year': return d.getFullYear();
            case 'month': return d.getMonth() + 1;
            case 'date': return d.getDate();
            case 'dayofweek': return d.getDay() + 1;
            case 'hour': return d.getHours();
            case 'minute': return d.getMinutes();
            case 'second': return d.getSeconds();
            case 'days2000': return Math.floor((Date.now() - Date.UTC(2000, 0, 1)) / 86400000);
            default: return 0;
          }
        }
        case 'sensing_fps': return this._measuredFps > 0 ? Math.round(this._measuredFps) : 0;
        case 'sensing_frametime': return this._measuredFps > 0 ? Math.round(10000 / this._measuredFps) / 10 : 0;
        case 'sensing_clonecount': {
          let n = 0;
          if (this.sprites) Object.keys(this.sprites).forEach(id => { if (this.sprites[id] && this.sprites[id].isClone) n++; });
          return n;
        }
        case 'control_frozen': return !!(this.freezeUntil && this.now < this.freezeUntil);
        case 'looks_size': return sp ? roundNum(sp.size) : 100;

        case 'looks_costumenumber': {
          if (!sp) return 0;
          const i = this.costumeCycle().indexOf(sp.costume);
          return i + 1;
        }
        case 'looks_costumename': {
          if (!sp) return '';
          if (isAssetRef(sp.costume)) { const m = this.assetMeta(sp.costume.slice(6)); return m ? String(m.name || 'costume') : 'costume'; }
          return String(sp.costume || '');
        }
        case 'looks_backdropnumber': {
          const i = this.backdropCycle().indexOf(this.currentBackdrop());
          return i + 1;
        }
        case 'looks_backdropname': {
          const cur = this.currentBackdrop();
          if (isAssetRef(cur)) { const m = this.assetMeta(cur.slice(6)); return m ? String(m.name || 'backdrop') : 'backdrop'; }
          const b = (global.BACKDROPS || []).find(x => x.id === cur);
          return b ? b.name : String(cur || '');
        }
        case 'sound_volume': return Math.round(clamp(this.volume, 0, 1) * 100);
        case 'sound_tempo': return Math.round(this.tempo || 120);
        case 'looks_fade': return Math.round(clamp(this.fadeAlpha || 0, 0, 1) * 100);
        case 'anim_isplaying': return !!(sp && sp.anim);
        case 'anim_frame': return (sp && sp.anim && sp.anim.frame >= 0) ? sp.anim.frame + 1 : 0;

        case 'variables_get': return this.vars[f.VAR] === undefined ? 0 : this.vars[f.VAR];

        // ---- Arcade
        case 'arcade_vx': return sp ? roundNum(sp.vx) : 0;
        case 'arcade_vy': return sp ? roundNum(sp.vy) : 0;
        case 'arcade_onground': return sp ? !!sp.onGround : false;
        case 'arcade_lives': return sp ? roundNum(sp.lives) : 0;
        case 'arcade_gameover': return sp ? sp.lives <= 0 : false;

        // ---- Text helpers
        case 'text_repeat': {
          const s = toStr(E('TEXT')), n = clamp(Math.round(toNum(E('TIMES'))), 0, 100000);
          let out = '';
          for (let i = 0; i < n && out.length < 100000; i++) out += s;
          return out.slice(0, 100000);
        }
        case 'text_reverse': return Array.from(toStr(E('TEXT'))).reverse().join('');
        case 'text_capitalize': return toStr(E('TEXT')).replace(/(^|[^A-Za-z'])([a-z])/g, (m, pre, ch) => pre + ch.toUpperCase());
        case 'text_count': {
          const part = toStr(E('PART')).toLowerCase(), hay = toStr(E('TEXT')).toLowerCase();
          if (!part) return 0;
          let n = 0, i = 0;
          while ((i = hay.indexOf(part, i)) !== -1) { n++; i += part.length; }
          return n;
        }
        case 'text_number': { const n = parseFloat(toStr(E('TEXT')).trim()); return isFinite(n) ? n : 0; }
        case 'text_word': {
          const words = toStr(E('TEXT')).trim().split(/\s+/).filter(Boolean);
          const i = Math.floor(toNum(E('N'))) - 1;
          return (i >= 0 && i < words.length) ? words[i] : '';
        }

        // ---- Maker
        case 'maker_randomchance': return Math.random() < toNum(E('PERCENT')) / 100;
        case 'maker_upper': return toStr(E('TEXT')).toUpperCase();
        case 'maker_lower': return toStr(E('TEXT')).toLowerCase();
        case 'maker_clamp': return clamp(toNum(E('NUM')), toNum(E('LOW')), toNum(E('HIGH')));
        case 'maker_between': {
          const n = toNum(E('NUM')), lo = toNum(E('LOW')), hi = toNum(E('HIGH'));
          return n >= Math.min(lo, hi) && n <= Math.max(lo, hi);
        }
        case 'maker_roundto': {
          const p = clamp(Math.round(toNum(E('PLACES'))), 0, 10);
          const f = Math.pow(10, p);
          return Math.round(toNum(E('NUM')) * f) / f;
        }
        case 'maker_replace': {
          const text = toStr(E('TEXT')), oldS = toStr(E('OLD')), newS = toStr(E('NEW'));
          return oldS === '' ? text : text.split(oldS).join(newS);
        }
        case 'maker_load': return this.getSlot(f.SLOT);
        case 'maker_mathop': {
          const n = toNum(E('NUM'));
          switch (f.FUNC) {
            case 'sqrt': return n < 0 ? 0 : Math.sqrt(n);
            case 'abs': return Math.abs(n);
            case 'floor': return Math.floor(n);
            case 'ceil': return Math.ceil(n);
            case 'log': return n > 0 ? Math.log10(n) : 0;
            case 'ln': return n > 0 ? Math.log(n) : 0;
            case 'sin': return roundNum(Math.sin(n * Math.PI / 180));
            case 'cos': return roundNum(Math.cos(n * Math.PI / 180));
            case 'tan': return roundNum(Math.tan(n * Math.PI / 180));
            case 'asin': return n < -1 || n > 1 ? 0 : roundNum(Math.asin(n) * 180 / Math.PI);
            case 'acos': return n < -1 || n > 1 ? 0 : roundNum(Math.acos(n) * 180 / Math.PI);
            case 'atan': return roundNum(Math.atan(n) * 180 / Math.PI);
            case 'exp': { const r = Math.exp(n); return isFinite(r) ? r : 0; }
            case 'pow10': { const r = Math.pow(10, n); return isFinite(r) ? r : 0; }
            default: return n;
          }
        }
        case 'maker_min': return Math.min(toNum(E('A')), toNum(E('B')));
        case 'maker_max': return Math.max(toNum(E('A')), toNum(E('B')));
        case 'maker_randomfloat': {
          const a = toNum(E('FROM')), b = toNum(E('TO'));
          return Math.random() * (b - a) + a;
        }
        case 'maker_trim': return toStr(E('TEXT')).trim();
        case 'maker_substring': {
          const s = toStr(E('TEXT'));
          const a = Math.max(1, Math.round(toNum(E('FROM')))), b = Math.round(toNum(E('TO')));
          return (b < a) ? '' : s.slice(a - 1, b);
        }
        case 'maker_startswith': return toStr(E('TEXT')).toLowerCase().indexOf(toStr(E('PREFIX')).toLowerCase()) === 0;
        case 'maker_endswith': {
          const s = toStr(E('TEXT')).toLowerCase(), suf = toStr(E('SUFFIX')).toLowerCase();
          return s.length >= suf.length && s.slice(s.length - suf.length) === suf;
        }
        case 'maker_indexof': {
          const i = toStr(E('TEXT')).toLowerCase().indexOf(toStr(E('NEEDLE')).toLowerCase());
          return i + 1;
        }
        case 'maker_regexmatch': {
          try { return new RegExp(toStr(E('PATTERN'))).test(toStr(E('TEXT'))); } catch (e) { return false; }
        }
        case 'maker_lerp': {
          const a = toNum(E('A')), b = toNum(E('B')), t = toNum(E('T'));
          return a + (b - a) * t;
        }
        case 'maker_bitop': {
          const a = Math.trunc(toNum(E('A'))), b = Math.trunc(toNum(E('B')));
          switch (f.OP) {
            case 'and': return a & b;
            case 'or': return a | b;
            case 'xor': return a ^ b;
            case 'shl': return a << b;
            case 'shr': return a >> b;
            default: return 0;
          }
        }
        case 'maker_randomid': {
          try {
            if (global.crypto && typeof global.crypto.randomUUID === 'function') return global.crypto.randomUUID();
          } catch (e) { /* fall through */ }
          return 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
        }
        default: return 0;
      }
    }

    // ---- persistent value slots (Maker "save / value in slot") ------------------
    getSlot(slot) {
      const key = 's' + slot;
      if (!Object.prototype.hasOwnProperty.call(this.settings, key)) {
        let v = 0;
        try {
          const raw = global.localStorage.getItem('crash.slot.' + slot);
          if (raw !== null) v = JSON.parse(raw);
        } catch (e) { v = 0; }
        this.settings[key] = v;
      }
      return this.settings[key];
    }

    setSlot(slot, value) {
      this.settings['s' + slot] = value;
      try { global.localStorage.setItem('crash.slot.' + slot, JSON.stringify(value)); } catch (e) { /* ignore */ }
    }

    // ---- geometry / sensing helpers ------------------------------------------
    radius(sp) {
      const k = clamp(toNum(sp.size), 1, 2000) / 100;
      return (isAssetRef(sp.costume) ? 28 : 24) * k;
    }

    /** Project sprite ids that can be sensed (originals + clones share the base id). */
    distanceTo(sp, target) {
      if (target === '_mouse_') return Math.hypot(sp.x - this.mouse.x, sp.y - this.mouse.y);
      if (target === '_edge') {
        return Math.max(0, Math.min(240 - Math.abs(sp.x), 180 - Math.abs(sp.y)));
      }
      let best = Infinity;
      this.instancesOf(target).forEach(other => {
        if (other.id === sp.id) return;
        const d = Math.hypot(sp.x - other.x, sp.y - other.y);
        if (d < best) best = d;
      });
      return best === Infinity ? 10000 : best;
    }

    isTouching(sp, target) {
      if (target === '_edge') {
        const r = this.radius(sp);
        return Math.abs(sp.x) + r > W / 2 || Math.abs(sp.y) + r > H / 2;
      }
      if (target === '_mouse_') {
        const r = Math.max(this.radius(sp), 12);
        return Math.hypot(sp.x - this.mouse.x, sp.y - this.mouse.y) <= r;
      }
      if (!sp.visible) return false;
      const rs = this.radius(sp);
      let hit = false;
      this.instancesOf(target).forEach(other => {
        if (hit || other.id === sp.id || !other.visible) return;
        if (Math.hypot(sp.x - other.x, sp.y - other.y) <= rs + this.radius(other)) hit = true;
      });
      return hit;
    }

    // ---- motion helpers -----------------------------------------------------
    setPos(sp, x, y, drawPen) {
      if (drawPen && sp.penDown) {
        const c = this.penCtx;
        const prevAlpha = c.globalAlpha;
        c.globalAlpha = clamp(sp.penAlpha === undefined ? 1 : sp.penAlpha, 0, 1);
        c.strokeStyle = sp.penColor || '#3b82f6';
        c.lineWidth = Math.max(1, sp.penSize);
        c.lineCap = 'round';
        c.beginPath();
        c.moveTo(W / 2 + sp.x, H / 2 - sp.y);
        c.lineTo(W / 2 + x, H / 2 - y);
        c.stroke();
        c.globalAlpha = prevAlpha;
      }
      sp.x = x; sp.y = y;
    }

    /** Move a sprite forward (positive) or backward (negative) in the layer order. */
    moveLayers(sp, layers) {
      const i = this.spriteOrder.indexOf(sp.id);
      if (i < 0 || !isFinite(layers)) return;
      const to = clamp(i + Math.round(layers), 0, this.spriteOrder.length - 1);
      if (to === i) return;
      this.spriteOrder.splice(i, 1);
      this.spriteOrder.splice(to, 0, sp.id);
    }

    bounce(sp) {
      const r = this.radius(sp);
      let bounced = false;
      if (sp.x > W / 2 - r) { sp.x = W / 2 - r; sp.direction = 180 - sp.direction; bounced = true; }
      else if (sp.x < -W / 2 + r) { sp.x = -W / 2 + r; sp.direction = 180 - sp.direction; bounced = true; }
      if (sp.y > H / 2 - r) { sp.y = H / 2 - r; sp.direction = -sp.direction; bounced = true; }
      else if (sp.y < -H / 2 + r) { sp.y = -H / 2 + r; sp.direction = -sp.direction; bounced = true; }
      if (bounced) sp.direction = normalizeDirection(sp.direction);
    }

    // ---- statement execution ------------------------------------------------
    *runSeq(stmts, thread) {
      for (const block of stmts) {
        if (thread.dead) return;
        yield* this.runStmt(block, thread);
      }
    }

    *runStmt(block, thread) {
      if (thread.dead) return;
      const sp = this.sprites[thread.spriteId];
      const f = block.fields || {};
      const E = n => this.evalInput(block, n, thread);
      if (!sp) return;

      switch (block.type) {
        // ---- Motion
        case 'motion_movesteps': {
          const steps = toNum(E('STEPS'));
          const rad = sp.direction * Math.PI / 180;
          this.setPos(sp, sp.x + steps * Math.cos(rad), sp.y + steps * Math.sin(rad), true);
          return;
        }
        case 'motion_turnright': sp.direction += toNum(E('DEGREES')); return;
        case 'motion_turnleft': sp.direction -= toNum(E('DEGREES')); return;
        case 'motion_pointindirection': sp.direction = toNum(E('DIRECTION')); return;
        case 'motion_gotoxy': this.setPos(sp, toNum(E('X')), toNum(E('Y')), true); return;
        case 'motion_glideto': {
          const sx = sp.x, sy = sp.y, tx = toNum(E('X')), ty = toNum(E('Y'));
          const dur = Math.max(0, toNum(E('SECS'))) * 1000;
          if (dur <= 0) { this.setPos(sp, tx, ty, true); return; }
          const start = this.now;
          while (!thread.dead) {
            const t = Math.min(1, (this.now - start) / dur);
            this.setPos(sp, sx + (tx - sx) * t, sy + (ty - sy) * t, true);
            if (t >= 1) break;
            yield;
          }
          return;
        }
        case 'motion_changex': this.setPos(sp, sp.x + toNum(E('DX')), sp.y, true); return;
        case 'motion_setx': this.setPos(sp, toNum(E('X')), sp.y, true); return;
        case 'motion_changey': this.setPos(sp, sp.x, sp.y + toNum(E('DY')), true); return;
        case 'motion_sety': this.setPos(sp, sp.x, toNum(E('Y')), true); return;
        case 'motion_ifonedgebounce': this.bounce(sp); return;
        case 'motion_pointtowardsxy': {
          const tx = toNum(E('X')), ty = toNum(E('Y'));
          if (Math.abs(tx - sp.x) < 0.0001 && Math.abs(ty - sp.y) < 0.0001) return;
          sp.direction = normalizeDirection(Math.atan2(ty - sp.y, tx - sp.x) * 180 / Math.PI);
          return;
        }

        // ---- Looks
        case 'looks_say': sp.bubble = { text: toStr(E('MESSAGE')), think: false, until: 0 }; return;
        case 'looks_sayfor': sp.bubble = { text: toStr(E('MESSAGE')), think: false, until: this.now + Math.max(0, toNum(E('SECS'))) * 1000 }; return;
        case 'looks_think': sp.bubble = { text: toStr(E('MESSAGE')), think: true, until: 0 }; return;
        case 'looks_thinkfor': sp.bubble = { text: toStr(E('MESSAGE')), think: true, until: this.now + Math.max(0, toNum(E('SECS'))) * 1000 }; return;
        case 'looks_switchcostume': {
          sp.anim = null;
          const v = f.COSTUME;
          if (v === '__next__') sp.costume = this.nextCostume(sp.costume);
          else if (typeof v === 'string' && v !== '') sp.costume = v;
          return;
        }
        case 'looks_nextcostume': sp.anim = null; sp.costume = this.nextCostume(sp.costume); return;
        case 'looks_switchbackdrop': this.switchBackdrop(f.BACKDROP); return;
        case 'looks_nextbackdrop': this.switchBackdrop('__next__'); return;
        case 'looks_front': {
          const i = this.spriteOrder.indexOf(sp.id);
          if (i >= 0 && i < this.spriteOrder.length - 1) { this.spriteOrder.splice(i, 1); this.spriteOrder.push(sp.id); }
          return;
        }
        case 'looks_back': {
          const i = this.spriteOrder.indexOf(sp.id);
          if (i > 0) { this.spriteOrder.splice(i, 1); this.spriteOrder.unshift(sp.id); }
          return;
        }
        case 'looks_goforward': this.moveLayers(sp, Math.abs(toNum(E('NUM')))); return;
        case 'looks_gobackward': this.moveLayers(sp, -Math.abs(toNum(E('NUM')))); return;
        case 'looks_fadeout': case 'looks_fadein': {
          const target = block.type === 'looks_fadein' ? 0 : 1;
          const from = clamp(this.fadeAlpha || 0, 0, 1);
          const dur = Math.max(0, toNum(E('SECS'))) * 1000;
          if (dur <= 0 || from === target) { this.fadeAlpha = target; return; }
          const start = this.now;
          while (!thread.dead) {
            const t = clamp((this.now - start) / dur, 0, 1);
            this.fadeAlpha = from + (target - from) * t;
            if (t >= 1) break;
            yield;
          }
          this.fadeAlpha = target;
          return;
        }
        case 'looks_setsize': sp.size = clamp(toNum(E('SIZE')), 1, 2000); return;
        case 'looks_changesize': sp.size = clamp(sp.size + toNum(E('CHANGE')), 1, 2000); return;
        case 'looks_show': sp.visible = true; return;
        case 'looks_hide': sp.visible = false; return;
        case 'looks_seteffect':
          if (f.EFFECT === 'ghost') sp.ghost = clamp(toNum(E('VALUE')), 0, 100);
          else if (f.EFFECT === 'brightness') sp.brightness = clamp(toNum(E('VALUE')), -100, 400);
          return;
        case 'looks_changeeffect':
          if (f.EFFECT === 'ghost') sp.ghost = clamp(sp.ghost + toNum(E('VALUE')), 0, 100);
          else if (f.EFFECT === 'brightness') sp.brightness = clamp(sp.brightness + toNum(E('VALUE')), -100, 400);
          return;
        case 'looks_cleareffects': sp.ghost = 0; sp.brightness = 0; return;

        // ---- Sound
        case 'sound_play': this.playSound(f.SOUND); return;
        case 'sound_stopallsounds': this.stopSounds(); return;
        case 'sound_playnote': this.playNote(toNum(E('NOTE')), toNum(E('BEATS'))); return;
        case 'sound_setvolume': this.volume = clamp(toNum(E('VOLUME')), 0, 100) / 100; return;
        case 'sound_changevolume': this.volume = clamp(this.volume * 100 + toNum(E('DELTA')), 0, 100) / 100; return;
        case 'sound_settempo': this.tempo = clamp(toNum(E('BPM')), 20, 400); return;
        case 'sound_playwait': {
          const name = f.SOUND || 'pop';
          this.playSound(name);
          yield { wait: Math.max(0.05, this.soundDuration(name)) };
          return;
        }
        case 'sound_playnotewait': {
          const beats = toNum(E('BEATS'));
          this.playNote(toNum(E('NOTE')), beats);
          yield { wait: Math.max(0.05, beats * 60 / (this.tempo || 120)) };
          return;
        }

        // ---- Events
        case 'events_broadcast': this.startHats('broadcast', f.MSG); return;
        case 'events_broadcastwait': {
          const started = this.startHats('broadcast', f.MSG);
          while (!thread.dead && started.some(t => !t.dead)) yield;
          return;
        }

        // ---- Control
        case 'control_wait': yield { wait: Math.max(0, toNum(E('SECS'))) }; return;
        case 'control_warp': {
          // Run the body inside ONE screen refresh. Plain loop yields are skipped;
          // real waits still pause the script and are forwarded to the normal scheduler.
          const inner = this.runSeq(block.body || [], thread);
          let spins = 0;
          while (!thread.dead) {
            const r = inner.next(this.now);
            if (r.done) break;
            const v = r.value;
            if (v && typeof v === 'object' && (v.wait != null || v.until)) {
              yield v;
              spins = 0;
              continue;
            }
            if (++spins >= 200000) { spins = 0; yield; } // safety: never freeze the tab on huge loops
          }
          return;
        }
        case 'control_wait_until': {
          const cond = () => truthy(this.evalInput(block, 'COND', thread));
          while (!thread.dead && !cond()) yield;
          return;
        }
        case 'control_repeat': {
          const n = clamp(Math.round(toNum(E('TIMES'))), 0, 1000000);
          for (let i = 0; i < n; i++) {
            if (thread.dead) return;
            yield* this.runSeq(block.body || [], thread);
            if (thread.dead) return;
            yield;
          }
          return;
        }
        case 'control_repeat_until': {
          while (!thread.dead) {
            if (truthy(this.evalInput(block, 'COND', thread))) return;
            yield* this.runSeq(block.body || [], thread);
            if (thread.dead) return;
            yield;
          }
          return;
        }
        case 'control_forever': {
          while (!thread.dead) {
            yield* this.runSeq(block.body || [], thread);
            if (thread.dead) return;
            yield;
          }
          return;
        }
        case 'control_if': {
          if (truthy(E('COND'))) yield* this.runSeq(block.body || [], thread);
          return;
        }
        case 'control_if_else': {
          if (truthy(E('COND'))) yield* this.runSeq(block.body || [], thread);
          else yield* this.runSeq(block.else || [], thread);
          return;
        }
        case 'control_stop': {
          if (f.TARGET === 'all') { this.stopAll(); return; }
          if (f.TARGET === 'this') { thread.dead = true; return; }
          if (f.TARGET === 'others') {
            this.threads.forEach(t => { if (t !== thread && t.spriteId === thread.spriteId) t.dead = true; });
            return;
          }
          return;
        }
        case 'control_create_clone': {
          const target = f.TARGET || '_myself_';
          if (target === '_myself_') {
            this.createClone(sp);
          } else {
            this.instancesOf(target).forEach(o => { if (!o.isClone) this.createClone(o); });
          }
          return;
        }
        case 'control_delete_clone': {
          this.deleteClone(sp);
          thread.dead = true;
          return;
        }
        case 'control_delete_clones': {
          Object.keys(this.sprites || {}).forEach(id => { const it = this.sprites[id]; if (it && it.isClone) this.deleteClone(it); });
          return;
        }
        case 'control_setfps': this.setFps(toNum(E('FPS'))); return;
        case 'control_freeze': {
          const secs = clamp(toNum(E('SECS')), 0, 60);
          this.freezeUntil = this.now + secs * 1000;
          return;
        }
        case 'control_clone_limit': this.cloneLimit = normalizeCloneLimit(toNum(E('N'))); return;

        // ---- Sensing
        case 'sensing_resettimer': this.timerStart = this.now; return;
        case 'sensing_ask': {
          const q = toStr(E('QUESTION'));
          let a = '';
          try { if (typeof global.prompt === 'function') { const r = global.prompt(q, ''); a = r === null || r === undefined ? '' : String(r); } } catch (e) { a = ''; }
          this.answer = a;
          return;
        }

        // ---- Variables
        case 'variables_set': this.vars[f.VAR] = E('VALUE'); return;
        case 'variables_change': this.vars[f.VAR] = toNum(this.vars[f.VAR]) + toNum(E('VALUE')); return;
        case 'variables_show': this.monitors.vars[f.VAR] = true; return;
        case 'variables_hide': this.monitors.vars[f.VAR] = false; return;

        // ---- Pen
        case 'pen_clear': this.clearPen(); return;
        case 'pen_down': sp.penDown = true; return;
        case 'pen_up': sp.penDown = false; return;
        case 'pen_setcolor': sp.penColor = f.COLOR || '#3b82f6'; return;
        case 'pen_setpenhex': { const c = toStr(E('COLOR')).trim(); if (c) sp.penColor = c; return; }
        case 'pen_setcolorrgb': sp.penColor = rgbToHex(toNum(E('R')), toNum(E('G')), toNum(E('B'))); return;
        case 'pen_changehue': {
          const rgb = parseColorToRgb(sp.penColor) || [59, 130, 246];
          const hsl = rgbToHsl(rgb[0], rgb[1], rgb[2]);
          const out = hslToRgb(hsl[0] + toNum(E('DEG')) / 360, hsl[1], hsl[2]);
          sp.penColor = rgbToHex(out[0], out[1], out[2]);
          return;
        }
        case 'pen_setsize': sp.penSize = clamp(toNum(E('SIZE')), 1, 100); return;
        case 'pen_changepensize': sp.penSize = clamp(sp.penSize + toNum(E('DELTA')), 1, 100); return;
        case 'pen_settransparency': sp.penAlpha = 1 - clamp(toNum(E('VALUE')), 0, 100) / 100; return;
        case 'pen_changetransparency': {
          const cur = Math.round((1 - (sp.penAlpha === undefined ? 1 : sp.penAlpha)) * 100);
          sp.penAlpha = 1 - clamp(cur + toNum(E('VALUE')), 0, 100) / 100;
          return;
        }
        case 'pen_stamp': if (sp.visible) this.drawSprite(this.penCtx, sp); return;

        // ---- Lists
        case 'lists_append': this.listArr(f.LIST).push(E('VALUE')); return;
        case 'lists_delete': {
          const arr = this.listArr(f.LIST);
          const i = Math.floor(toNum(E('INDEX'))) - 1;
          if (i >= 0 && i < arr.length) arr.splice(i, 1);
          return;
        }
        case 'lists_insert': {
          const arr = this.listArr(f.LIST);
          const raw = Math.floor(toNum(E('INDEX')));
          const i = clamp(isFinite(raw) ? raw - 1 : 0, 0, arr.length);
          arr.splice(i, 0, E('VALUE'));
          return;
        }
        case 'lists_setitem': {
          const arr = this.listArr(f.LIST);
          const i = Math.floor(toNum(E('INDEX'))) - 1;
          if (i >= 0 && i < arr.length) arr[i] = E('VALUE');
          return;
        }
        case 'lists_clearall': this.lists[f.LIST] = []; return;
        case 'lists_sort': {
          const arr = this.listArr(f.LIST);
          const allNum = arr.length > 0 && arr.every(isNumeric);
          arr.sort(allNum ? (a, b) => Number(a) - Number(b) : (a, b) => compareValues(a, b));
          return;
        }
        case 'lists_reverse': this.listArr(f.LIST).reverse(); return;
        case 'lists_split': {
          const text = toStr(E('TEXT')), sep = toStr(E('SEP'));
          let arr;
          if (text === '') arr = [];
          else if (sep === '') arr = Array.from(text);
          else arr = text.split(sep);
          this.lists[f.LIST] = arr.slice(0, 5000);
          return;
        }
        case 'lists_show': this.monitors.lists[f.LIST] = true; return;
        case 'lists_hide': this.monitors.lists[f.LIST] = false; return;

        // ---- Arcade physics
        case 'arcade_setgravity': {
          sp.gravity = clamp(toNum(E('VALUE')), 0, 20);
          if (sp.gravity === 0) sp.onGround = false;
          return;
        }
        case 'arcade_setjumppower': sp.jumpPower = Math.max(0, toNum(E('VALUE'))); return;
        case 'arcade_jump': {
          if (sp.onGround) { sp.vy = sp.jumpPower; sp.onGround = false; }
          return;
        }
        case 'arcade_setvx': sp.vx = toNum(E('VX')); return;
        case 'arcade_setvy': sp.vy = toNum(E('VY')); return;
        case 'arcade_changevx': sp.vx += toNum(E('DX')); return;
        case 'arcade_changevy': sp.vy += toNum(E('DY')); return;
        case 'arcade_setground': sp.groundY = toNum(E('Y')); return;
        case 'arcade_setlives': sp.lives = Math.round(toNum(E('LIVES'))); return;
        case 'arcade_changelives': sp.lives = Math.round(toNum(sp.lives) + toNum(E('VALUE'))); return;
        case 'arcade_shake': {
          const until = this.now + Math.max(0, toNum(E('SECS'))) * 1000;
          if (until > this.shakeUntil) this.shakeUntil = until;
          return;
        }
        case 'arcade_flash': {
          const col = /^#[0-9a-f]{6}$/i.test(String(f.COLOR || '')) ? f.COLOR : '#ffffff';
          this.flash = { color: col, until: this.now + 220 };
          return;
        }
        case 'arcade_bounceedges': {
          const r = this.radius(sp);
          if (sp.x < -W / 2 + r) { sp.x = -W / 2 + r; sp.vx = Math.abs(sp.vx); }
          else if (sp.x > W / 2 - r) { sp.x = W / 2 - r; sp.vx = -Math.abs(sp.vx); }
          if (sp.y < -H / 2 + r) { sp.y = -H / 2 + r; sp.vy = Math.abs(sp.vy); }
          else if (sp.y > H / 2 - r) { sp.y = H / 2 - r; sp.vy = -Math.abs(sp.vy); }
          return;
        }

        // ---- Text
        case 'text_show':
          sp.stageText = { text: toStr(E('TEXT')), x: toNum(E('X')), y: toNum(E('Y')), until: 0 };
          return;
        case 'text_showfor': {
          const until = this.now + Math.max(0, toNum(E('SECS'))) * 1000;
          sp.stageText = { text: toStr(E('TEXT')), x: toNum(E('X')), y: toNum(E('Y')), until: until || 1 };
          return;
        }
        case 'text_clear':
          this.liveSprites().forEach(o => { o.stageText = null; });
          return;

        // ---- Animation
        case 'anim_play': {
          const def = this.findAnimation(f.ANIM);
          if (def) this.startAnimation(sp, def, f.MODE);
          return;
        }
        case 'anim_stop': this.stopAnimation(sp); return;

        // ---- Maker
        case 'maker_glide': {
          const sx = sp.x, sy = sp.y, tx = toNum(E('X')), ty = toNum(E('Y'));
          const dur = Math.max(0, toNum(E('SECS'))) * 1000;
          if (dur <= 0) { this.setPos(sp, tx, ty, true); return; }
          const start = this.now;
          while (!thread.dead) {
            const u = Math.min(1, (this.now - start) / dur);
            const t = u * u * (3 - 2 * u); // smoothstep ease-in-out
            this.setPos(sp, sx + (tx - sx) * t, sy + (ty - sy) * t, true);
            if (u >= 1) break;
            yield;
          }
          return;
        }
        case 'maker_waitkey': {
          const key = f.KEY;
          const pressed = () => key === 'any' ? this.keys.size > 0 : this.keys.has(key);
          while (!thread.dead && !pressed()) yield;
          return;
        }
        case 'maker_pointtowards': {
          const target = f.TARGET;
          let tx, ty;
          if (target === '_mouse_') { tx = this.mouse.x; ty = this.mouse.y; }
          else {
            let best = null, bd = Infinity;
            this.instancesOf(target).forEach(o => {
              if (o.id === sp.id) return;
              const d = Math.hypot(o.x - sp.x, o.y - sp.y);
              if (d < bd) { bd = d; best = o; }
            });
            if (!best) return;
            tx = best.x; ty = best.y;
          }
          sp.direction = normalizeDirection(Math.atan2(ty - sp.y, tx - sp.x) * 180 / Math.PI);
          return;
        }
        case 'maker_save': this.setSlot(f.SLOT, E('VALUE')); return;

        default: return;
      }
    }

    // ---- animations -----------------------------------------------------------
    findAnimation(ref) {
      if (ref === undefined || ref === null) return null;
      const key = String(ref);
      if (this.animById && this.animById[key]) return this.animById[key];
      return (this.animByName && this.animByName[key.toLowerCase()]) || null;
    }

    /** Start a frame-by-frame animation on one sprite. mode: 'auto' | 'loop' | 'once'. */
    startAnimation(sp, def, mode) {
      if (!sp || !def || !Array.isArray(def.frames) || !def.frames.length) return;
      const loop = mode === 'loop' ? true : (mode === 'once' ? false : def.loop !== false);
      const cur = sp.anim;
      if (cur && cur.def === def && cur.loop === loop) return; // already playing this exact animation
      sp.anim = {
        def: def, loop: loop, start: this.now, frame: -1,
        restore: cur && cur.restore ? cur.restore : sp.costume
      };
    }

    stopAnimation(sp) {
      if (!sp || !sp.anim) return;
      const a = sp.anim;
      sp.anim = null;
      if (a.restore) sp.costume = a.restore;
    }

    stepAnimations(now) {
      this.liveSprites().forEach(sp => {
        const a = sp.anim;
        if (!a || !a.def) return;
        const frames = a.def.frames;
        const n = frames.length;
        const fps = clamp(toNum(a.def.fps) || 8, 1, 60);
        const elapsed = Math.max(0, (now - a.start) * fps / 1000);
        if (!a.loop && elapsed >= n) {
          // Played through once: restore the costume and fire "when animation finishes".
          const restore = a.restore;
          sp.anim = null;
          if (restore) sp.costume = restore;
          this.startHats('animend', sp.id);
          return;
        }
        const idx = a.loop ? (Math.floor(elapsed) % n) : Math.min(n - 1, Math.floor(elapsed));
        if (idx !== a.frame) {
          a.frame = idx;
          sp.costume = frames[idx];
        }
      });
    }

    // ---- costumes / backdrops -------------------------------------------------
    costumeCycle() {
      const list = (global.EMOJI_LIST && global.EMOJI_LIST.length) ? global.EMOJI_LIST.slice() : ['🐱'];
      ((this.project && this.project.assets) || []).forEach(a => {
        if (a && typeof a.id === 'string' && a.kind !== 'backdrop' && a.kind !== 'logo') list.push('asset:' + a.id);
      });
      return list;
    }

    nextCostume(current) {
      const list = this.costumeCycle();
      const i = list.indexOf(current);
      return list[(i + 1) % list.length];
    }

    backdropCycle() {
      const list = (global.BACKDROPS || []).map(b => b.id);
      ((this.project && this.project.assets) || []).forEach(a => {
        if (a && typeof a.id === 'string' && a.kind === 'backdrop') list.push('asset:' + a.id);
      });
      return list.length ? list : ['sky'];
    }

    currentBackdrop() {
      return this.backdrop || (this.project && this.project.stage && this.project.stage.backdrop) || 'sky';
    }

    nextBackdrop() {
      const list = this.backdropCycle();
      const cur = this.currentBackdrop();
      const i = list.indexOf(cur);
      return list[(i + 1) % list.length];
    }

    switchBackdrop(value) {
      const target = value === '__next__' ? this.nextBackdrop() : (typeof value === 'string' && value !== '' ? value : null);
      if (target === null) return;
      const prev = this.currentBackdrop();
      this.backdrop = target;
      if (target !== prev) this.startHats('backdrop', target);
    }

    /** Live array of a list id; recreated empty if the project has no such list. */
    listArr(id) {
      if (!this.lists) this.lists = {};
      if (!Array.isArray(this.lists[id])) this.lists[id] = [];
      return this.lists[id];
    }

    // ---- audio ----------------------------------------------------------------
    _audio() {
      try {
        if (!this.audio) {
          const AC = global.AudioContext || global.webkitAudioContext;
          if (!AC) return null;
          this.audio = new AC();
        }
        if (this.audio.state === 'suspended') this.audio.resume().catch(() => {});
        return this.audio;
      } catch (e) { return null; }
    }

    playSound(name) {
      try {
        const ctx = this._audio();
        if (!ctx) return;
        const notes = SOUND_PRESETS[name] || SOUND_PRESETS.pop;
        const t0 = ctx.currentTime + 0.01;
        notes.forEach(([delay, freq, dur, type]) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = type;
          osc.frequency.setValueAtTime(freq, t0 + delay);
          gain.gain.setValueAtTime(0.0001, t0 + delay);
          gain.gain.exponentialRampToValueAtTime(Math.max(0.0001, 0.14 * this.volume), t0 + delay + 0.012);
          gain.gain.exponentialRampToValueAtTime(0.0001, t0 + delay + dur);
          osc.connect(gain); gain.connect(ctx.destination);
          osc.start(t0 + delay); osc.stop(t0 + delay + dur + 0.03);
          this.activeAudio.add(osc);
          osc.onended = () => { this.activeAudio.delete(osc); try { gain.disconnect(); } catch (e) { /* */ } };
        });
      } catch (e) { /* audio is optional */ }
    }

    /** Play a MIDI note (60 = middle C) for a number of beats (1 beat = 0.5 s, 120 BPM). */
    playNote(note, beats) {
      try {
        const ctx = this._audio();
        if (!ctx) return;
        const n = clamp(toNum(note), 0, 127);
        const dur = Math.max(0.05, toNum(beats) * 60 / (this.tempo || 120));
        const freq = 440 * Math.pow(2, (n - 69) / 12);
        const t0 = ctx.currentTime + 0.01;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, t0);
        const peak = Math.max(0.0001, 0.16 * this.volume);
        gain.gain.setValueAtTime(0.0001, t0);
        gain.gain.exponentialRampToValueAtTime(peak, t0 + 0.02);
        gain.gain.setValueAtTime(peak, t0 + Math.max(0.03, dur - 0.06));
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
        osc.connect(gain); gain.connect(ctx.destination);
        osc.start(t0); osc.stop(t0 + dur + 0.03);
        this.activeAudio.add(osc);
        osc.onended = () => { this.activeAudio.delete(osc); try { gain.disconnect(); } catch (e) { /* */ } };
      } catch (e) { /* audio is optional */ }
    }

    stopSounds() {
      this.activeAudio.forEach(osc => { try { osc.stop(); } catch (e) { /* */ } });
      this.activeAudio.clear();
    }

    /** Length in seconds of a named sound preset (for "start sound until done"). */
    soundDuration(name) {
      const notes = SOUND_PRESETS[name] || SOUND_PRESETS.pop;
      let end = 0;
      notes.forEach(n => { end = Math.max(end, toNum(n[0]) + toNum(n[2])); });
      return end;
    }

    // ---- rendering ------------------------------------------------------------
    render() {
      const ctx = this.ctx;
      if (!ctx || !this.project) return;
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = 1;
      ctx.filter = 'none';
      ctx.clearRect(0, 0, W, H);

      let ox = 0, oy = 0;
      if (this.shakeUntil && this.now < this.shakeUntil) {
        ox = (Math.random() * 2 - 1) * 7;
        oy = (Math.random() * 2 - 1) * 7;
      }
      ctx.save();
      if (ox || oy) ctx.translate(ox, oy);

      this.drawBackdrop(ctx, this.currentBackdrop());
      if (this.penCanvas) ctx.drawImage(this.penCanvas, 0, 0);

      // Draw in sprite order; clones sit right after their originals in the order array.
      this.spriteOrder.forEach(id => {
        const sp = this.sprites[id];
        if (sp && sp.visible) this.drawSprite(ctx, sp);
      });
      this.spriteOrder.forEach(id => {
        const sp = this.sprites[id];
        if (sp && sp.stageText && sp.stageText.text) this.drawStageText(ctx, sp.stageText);
      });
      this.spriteOrder.forEach(id => {
        const sp = this.sprites[id];
        if (sp && sp.visible && sp.bubble) this.drawBubble(ctx, sp);
      });
      ctx.restore();

      this.drawMonitors(ctx);

      if (this.flash && this.now < this.flash.until) {
        const alpha = clamp((this.flash.until - this.now) / 220, 0, 1) * 0.65;
        ctx.globalAlpha = alpha;
        ctx.fillStyle = this.flash.color;
        ctx.fillRect(0, 0, W, H);
        ctx.globalAlpha = 1;
      }
      if (this.fadeAlpha > 0.001) {
        ctx.globalAlpha = clamp(this.fadeAlpha, 0, 1);
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, W, H);
        ctx.globalAlpha = 1;
      }
      ctx.restore();
    }

    drawBackdrop(ctx, id) {
      const img = this.imageFor(id);
      if (img) {
        ctx.imageSmoothingEnabled = true;
        ctx.drawImage(img, 0, 0, W, H);
        return;
      }
      backdropDef(id).draw(ctx, W, H);
    }

    drawSprite(ctx, sp) {
      const px = W / 2 + sp.x, py = H / 2 - sp.y;
      const alpha = 1 - clamp(sp.ghost, 0, 100) / 100;
      if (alpha <= 0.01) return;
      ctx.save();
      ctx.globalAlpha = alpha;
      const bright = 1 + clamp(sp.brightness, -100, 300) / 100;
      if (Math.abs(bright - 1) > 0.01) ctx.filter = 'brightness(' + bright + ')';
      ctx.translate(px, py);
      ctx.rotate((sp.direction - 90) * Math.PI / 180);
      const k = clamp(sp.size, 1, 2000) / 100;

      if (isAssetRef(sp.costume)) {
        const img = this.imageFor(sp.costume);
        if (img) {
          const base = ASSET_DRAW_SIZE * k;
          const s = base / Math.max(1, img.naturalWidth, img.naturalHeight);
          const dw = img.naturalWidth * s, dh = img.naturalHeight * s;
          ctx.imageSmoothingEnabled = false;
          ctx.drawImage(img, -dw / 2, -dh / 2, dw, dh);
        }
      } else {
        const fs = 48 * k;
        ctx.font = Math.round(fs) + 'px ' + EMOJI_FONT;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#111';
        ctx.fillText(sp.costume || '🐱', 0, 0);
      }
      ctx.restore();
    }

    /** Variable / list monitors shown on the stage (toggle with the show/hide blocks). */
    drawMonitors(ctx) {
      const m = this.monitors;
      if (!m || (!m.vars && !m.lists)) return;
      const vars = (this.project && this.project.variables) || [];
      const lists = (this.project && this.project.lists) || [];
      const x = 8;
      let y = 8;
      ctx.save();
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      const fit = (text, maxW) => {
        let t = String(text);
        if (ctx.measureText(t).width <= maxW) return t;
        while (t.length > 1 && ctx.measureText(t + '…').width > maxW) t = t.slice(0, -1);
        return t + '…';
      };

      vars.forEach(v => {
        if (!v || !m.vars || !m.vars[v.id]) return;
        ctx.font = '700 11px ' + UI_FONT;
        const label = fit(String(v.name || 'variable') + ': ' + toStr(this.vars[v.id]), 268);
        const w = clamp(Math.ceil(ctx.measureText(label).width) + 18, 58, 292), h = 22;
        if (y + h > H - 4) return;
        roundRect(ctx, x, y, w, h, 7);
        ctx.fillStyle = 'rgba(15, 23, 42, .28)'; ctx.fill();
        roundRect(ctx, x, y - 1.5, w, h, 7);
        ctx.fillStyle = '#ff8c1a'; ctx.fill();
        ctx.strokeStyle = 'rgba(255, 255, 255, .55)'; ctx.lineWidth = 1; ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.fillText(label, x + 9, y - 1.5 + h / 2 + 0.5);
        y += h + 4;
      });

      lists.forEach(l => {
        if (!l || !m.lists || !m.lists[l.id]) return;
        const arr = this.listArr(l.id);
        const maxRows = 8, rows = Math.min(arr.length, maxRows);
        const extra = arr.length > maxRows ? 1 : 0;
        const lines = Math.max(1, rows + extra);
        const headH = 20, rowH = 15, totalH = headH + lines * rowH + 5;
        if (y + totalH > H - 4) return;
        ctx.font = '700 11px ' + UI_FONT;
        let maxW = ctx.measureText(String(l.name || 'list')).width + 24;
        ctx.font = '600 11px ' + UI_FONT;
        for (let i = 0; i < rows; i++) maxW = Math.max(maxW, ctx.measureText((i + 1) + '. ' + toStr(arr[i])).width + 20);
        const w = clamp(Math.ceil(maxW), 96, 292);
        roundRect(ctx, x, y, w, totalH, 7);
        ctx.fillStyle = 'rgba(15, 23, 42, .28)'; ctx.fill();
        roundRect(ctx, x, y - 1.5, w, totalH, 7);
        ctx.fillStyle = 'rgba(255, 255, 255, .97)'; ctx.fill();
        ctx.strokeStyle = '#ff661a'; ctx.lineWidth = 1.5; ctx.stroke();
        ctx.save();
        roundRect(ctx, x, y - 1.5, w, headH, 7);
        ctx.fillStyle = '#ff661a'; ctx.fill();
        ctx.restore();
        ctx.fillStyle = '#ffffff';
        ctx.font = '700 11px ' + UI_FONT;
        ctx.fillText(fit(String(l.name || 'list'), w - 16), x + 8, y - 1.5 + headH / 2 + 0.5);
        ctx.fillStyle = '#1e293b';
        ctx.font = '600 11px ' + UI_FONT;
        const baseY = y - 1.5 + headH + 2.5;
        if (!arr.length) {
          ctx.fillStyle = '#94a3b8';
          ctx.fillText('(empty)', x + 8, baseY + rowH / 2);
        }
        for (let i = 0; i < rows; i++) {
          ctx.fillStyle = '#1e293b';
          ctx.fillText(fit((i + 1) + '. ' + toStr(arr[i]), w - 16), x + 8, baseY + i * rowH + rowH / 2);
        }
        if (extra) {
          ctx.fillStyle = '#64748b';
          ctx.fillText('… ' + (arr.length - maxRows) + ' more', x + 8, baseY + rows * rowH + rowH / 2);
        }
        y += totalH + 5;
      });
      ctx.restore();
    }

    /** Big readable stage text placed at stage coordinates (x right, y up). */
    drawStageText(ctx, t) {
      const text = String(t.text || '');
      if (!text) return;
      const fontSize = 22, lineH = 27;
      ctx.save();
      ctx.font = '800 ' + fontSize + 'px ' + UI_FONT;
      const lines = wrapText(ctx, text, W - 40);
      if (!lines.length) { ctx.restore(); return; }
      const px = W / 2 + toNum(t.x);
      const py = H / 2 - toNum(t.y) - ((lines.length - 1) * lineH) / 2;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 5;
      ctx.strokeStyle = 'rgba(15, 23, 42, .92)';
      lines.forEach((line, i) => ctx.strokeText(line, px, py + i * lineH));
      ctx.fillStyle = '#ffffff';
      lines.forEach((line, i) => ctx.fillText(line, px, py + i * lineH));
      ctx.restore();
    }

    drawBubble(ctx, sp) {
      const b = sp.bubble;
      const text = String(b.text || '');
      if (!text) return;
      const px = W / 2 + sp.x;
      const py = H / 2 - sp.y - Math.max(30, this.radius(sp) + 8);
      const fontSize = 12;
      ctx.save();
      ctx.font = '600 ' + fontSize + 'px ' + UI_FONT;
      const maxW = 130;
      const lines = wrapText(ctx, text, maxW);
      let tw = 0;
      lines.forEach(l => { tw = Math.max(tw, ctx.measureText(l).width); });
      const boxW = Math.min(maxW, tw) + 18;
      const lineH = fontSize + 4;
      const boxH = lines.length * lineH + 10;
      let bx = clamp(px - boxW / 2, 4, W - boxW - 4);
      let by = Math.max(4, py - boxH - 8);
      roundRect(ctx, bx, by, boxW, boxH, 10);
      ctx.fillStyle = b.think ? '#f1f5f9' : '#ffffff';
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = b.think ? '#94a3b8' : '#cbd5e1';
      ctx.stroke();
      // tail
      ctx.beginPath();
      const tx = clamp(px, bx + 12, bx + boxW - 12);
      ctx.moveTo(tx - 6, by + boxH - 1);
      ctx.lineTo(tx + (px >= tx ? -2 : 2), by + boxH + 8);
      ctx.lineTo(tx + 6, by + boxH - 1);
      ctx.closePath();
      ctx.fillStyle = b.think ? '#f1f5f9' : '#ffffff';
      ctx.fill();
      ctx.fillStyle = '#1e293b';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      lines.forEach((line, i) => ctx.fillText(line, bx + 9, by + 6 + i * lineH));
      ctx.restore();
    }
  }

  function wrapText(ctx, text, maxW) {
    const out = [];
    String(text).split('\n').forEach(paragraph => {
      let line = '';
      paragraph.split(' ').forEach(word => {
        const test = line ? line + ' ' + word : word;
        if (ctx.measureText(test).width > maxW && line) { out.push(line); line = word; }
        else line = test;
      });
      out.push(line);
    });
    return out.slice(0, 6);
  }

  function roundRect(ctx, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  Runtime.W = W;
  Runtime.H = H;
  global.CrashRuntime = Runtime;
})(window);
