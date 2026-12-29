/* Crash Engine — the compact block language used by the AI game builder.
 *
 * The AI never sends raw block trees. It writes one small JSON object:
 *   { title, description, logo, backdrop, variables:[{name,value}], broadcasts:[..],
 *     sprites:[{ name, costume, x, y, direction, size, visible, scripts:[ [block, ...], ... ] }] }
 * where a block is  ["alias", ...argsInTemplateOrder, ...mouthArrays]  — e.g.
 *   ["whenflagclicked"]
 *   ["set", "score", 0]
 *   ["forever", [ ["if", ["keypressed", "space"], [ ["jump"] ] ], ["move", 3] ]]
 *
 * This file is shared by the browser (tweak prompts, pretty Code view) and the
 * Node server (compile + validate before a credit is spent). It also builds the
 * complete block manual from BLOCK_DEFS so every Crash Engine block is known.
 */
(function (global) {
  'use strict';

  let Blocks = global.CrashBlocks;
  if (!Blocks && typeof require === 'function') {
    if (typeof global.window === 'undefined') global.window = global;
    require('./blocks.js');
    Blocks = global.CrashBlocks;
  }
  if (!Blocks) throw new Error('CrashBlocks must be loaded before ai-code.js');

  const DEFS = Blocks.BLOCK_DEFS;
  const MAX_SPRITES = 20;
  const MAX_SCRIPTS = 48;
  const MAX_BLOCKS = 900;
  const MAX_DEPTH = 14;
  const MAX_VARS = 40;
  const MAX_MESSAGES = 40;
  const MAX_LISTS = 12;
  const MAX_ANIMATIONS = 20;
  const MAX_FRAMES = 48;
  const NUM_RE = /^-?(0|[1-9]\d*)(\.\d+)?$/;
  // Blocks whose auto-derived alias would collide with another block get an explicit alias.
  const ALIAS_OVERRIDE = {
    pen_setsize: 'pensize', text_show: 'textshow', text_showfor: 'textshowfor',
    text_clear: 'textclear', text_repeat: 'textrepeat', anim_play: 'animplay', anim_stop: 'animstop',
    variables_show: 'showvar', variables_hide: 'hidevar', lists_show: 'showlist', lists_hide: 'hidelist',
    lists_join: 'joinlist', lists_reverse: 'reverselist',
    control_clone_limit: 'clonelimit', pen_setcolorrgb: 'setpenrgb'
  };

  // ---- alias + argument tables derived from BLOCK_DEFS ----------------------
  const ALIAS = {};      // alias -> def
  const ALIAS_OF = {};   // type -> alias
  const ARGSPEC = {};    // type -> [{ k:'i'|'f', n:'NAME' }] in template order

  Object.keys(DEFS).forEach(type => {
    const def = DEFS[type];
    const cut = type.indexOf('_');
    let alias = ALIAS_OVERRIDE[type] || (cut >= 0 ? type.slice(cut + 1) : type);
    if (ALIAS[alias]) throw new Error('CrashAICode: duplicate block alias "' + alias + '"');
    ALIAS[alias] = def;
    ALIAS_OF[type] = alias;
    ARGSPEC[type] = Blocks.parseTemplate(def)
      .filter(t => t.t !== 'text')
      .map(t => ({ k: t.t === 'input' ? 'i' : 'f', n: t.v }));
  });

  // ---- small helpers ---------------------------------------------------------
  function codeError(message, extra) {
    const e = new Error(message);
    e.code = 'compile';
    if (extra) Object.assign(e, extra);
    return e;
  }
  function clamp(n, lo, hi) { return Math.max(lo, Math.min(hi, n)); }
  function num(v, d) {
    if (typeof v === 'number') return isFinite(v) ? v : d;
    if (typeof v !== 'string' || v.trim() === '') return d;
    const n = Number(v);
    return isFinite(n) ? n : d;
  }
  function cleanText(v, max) {
    if (typeof v !== 'string' && typeof v !== 'number') return '';
    return String(v).replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
  }
  function idSlug(text) {
    const s = String(text || '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 24);
    return s || 'x';
  }
  function normDir(d) {
    let r = ((d + 180) % 360 + 360) % 360 - 180;
    if (r === -180) r = 180;
    return r;
  }
  function resolveDef(alias) {
    const key = String(alias === undefined || alias === null ? '' : alias).trim().toLowerCase();
    if (!key) return null;
    return ALIAS[key] || DEFS[key] || ALIAS[key.replace(/[\s-]+/g, '_')] || null;
  }
  function defaultInputValue(idef) {
    return idef && idef.default !== undefined ? String(idef.default) : '';
  }

  // ---- field coercion ---------------------------------------------------------
  const KEY_ALIASES = {
    'arrowup': 'up arrow', 'arrow up': 'up arrow', 'up': 'up arrow', 'uparrow': 'up arrow',
    'arrowdown': 'down arrow', 'arrow down': 'down arrow', 'down': 'down arrow', 'downarrow': 'down arrow',
    'arrowleft': 'left arrow', 'arrow left': 'left arrow', 'left': 'left arrow', 'leftarrow': 'left arrow',
    'arrowright': 'right arrow', 'arrow right': 'right arrow', 'right': 'right arrow', 'rightarrow': 'right arrow',
    'spacebar': 'space', 'return': 'enter', ' ': 'space'
  };
  function cleanKey(raw) {
    let k = cleanText(raw, 24).toLowerCase();
    if (KEY_ALIASES[k]) k = KEY_ALIASES[k];
    return Blocks.KEYS.indexOf(k) !== -1 ? k : 'space';
  }
  const MATH_OPS = {
    'sqrt': 'sqrt', 'square root': 'sqrt', 'root': 'sqrt',
    'abs': 'abs', 'absolute': 'abs', 'absolute value': 'abs',
    'floor': 'floor', 'ceil': 'ceil', 'ceiling': 'ceil',
    'log': 'log', 'log10': 'log', 'log₁₀': 'log', 'ln': 'ln', 'natural log': 'ln',
    'sin': 'sin', 'cos': 'cos', 'tan': 'tan',
    'asin': 'asin', 'acos': 'acos', 'atan': 'atan',
    'exp': 'exp', 'e^': 'exp', 'e ^': 'exp', 'pow10': 'pow10', '10^': 'pow10', '10 ^': 'pow10'
  };
  const BIT_OPS = {
    'and': 'and', 'or': 'or', 'xor': 'xor', 'shl': 'shl', 'shift left': 'shl', 'shr': 'shr', 'shift right': 'shr'
  };
  const FLASH_COLORS = {
    '#ffffff': '#ffffff', 'white': '#ffffff', '⚪ white': '#ffffff',
    '#ef4444': '#ef4444', 'red': '#ef4444', '🔴 red': '#ef4444',
    '#facc15': '#facc15', 'yellow': '#facc15', '🟡 yellow': '#facc15',
    '#22c55e': '#22c55e', 'green': '#22c55e', '🟢 green': '#22c55e',
    '#38bdf8': '#38bdf8', 'blue': '#38bdf8', '🔵 blue': '#38bdf8',
    '#a855f7': '#a855f7', 'purple': '#a855f7', '🟣 purple': '#a855f7'
  };

  const CURRENT_TIME_FIELDS = {
    'year': 'year', 'month': 'month', 'date': 'date', 'day': 'dayofweek', 'weekday': 'dayofweek', 'day of week': 'dayofweek', 'dayofweek': 'dayofweek',
    'hour': 'hour', 'minute': 'minute', 'second': 'second',
    'days since 2000': 'days2000', 'days2000': 'days2000', 'daysince2000': 'days2000', 'dayssince2000': 'days2000'
  };
  function cleanFps(raw) {
    if (raw === undefined || raw === null || raw === '') return 60;
    const n = Math.round(Number(raw));
    if (!isFinite(n)) return 60;
    if (n <= 0) return 0;
    return clamp(n, 10, 240);
  }
  function cleanBackdrop(raw) {
    const c = cleanText(raw, 30).toLowerCase();
    for (const b of Blocks.BACKDROPS) {
      if (b.id === c || b.name.toLowerCase() === c) return b.id;
    }
    return 'sky';
  }
  function cleanCostume(raw) {
    const c = cleanText(raw, 16);
    if (c && !/[<>"'&]/.test(c) && c.length <= 12) return c;
    return '🐱';
  }
  function cleanLogo(raw) {
    const c = cleanText(raw, 16);
    if (!c || /[<>"'&]/.test(c)) return '';
    return Array.from(c).slice(0, 3).join('').length <= 8 ? Array.from(c).slice(0, 3).join('') : '';
  }

  /**
   * Build a real project from the AI's compact JSON.
   * Returns { project, warnings, blocks }. Throws (code 'compile') when nothing usable.
   */
  function compileProject(payload, opts) {
    opts = opts || {};
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      throw codeError('The AI answer was not a game object.');
    }
    if (!Array.isArray(payload.sprites) || !payload.sprites.length) {
      throw codeError('The AI answer did not include any sprites.');
    }
    const maxBlocks = Math.max(10, Math.floor(Number(opts.maxBlocks) || MAX_BLOCKS));
    const p = {
      format: 'crash-engine/1',
      id: '',
      title: cleanText(payload.title, 60) || 'AI Game',
      description: cleanText(payload.description, 240),
      logo: cleanLogo(payload.logo),
      stage: { backdrop: cleanBackdrop(payload.backdrop), fps: cleanFps(payload.fps) },
      variables: [],
      lists: [],
      broadcasts: [],
      animations: [],
      sprites: [],
      assets: []
    };

    const usedIds = new Set();
    const warnings = [];
    const ctx = {
      p: p,
      sprite: null,
      seq: 0,
      blocks: 0,
      real: 0,
      stop: false,
      maxBlocks: maxBlocks,
      warnings: warnings,
      usedIds: usedIds,
      warn: function (msg) {
        if (warnings.length < 12 && warnings.indexOf(msg) === -1) warnings.push(msg);
      },
      newId: function (base) {
        let id = base, n = 2;
        while (usedIds.has(id)) id = base + '_' + (n++);
        usedIds.add(id);
        return id;
      },
      nextBlockId: function () {
        let id;
        do { id = 'ab' + (++ctx.seq); } while (usedIds.has(id));
        usedIds.add(id);
        return id;
      }
    };

    function findVar(name) {
      const key = String(name || '').toLowerCase();
      return p.variables.find(v => v.name.toLowerCase() === key) || null;
    }
    ctx.ensureVar = function (raw) {
      const name = cleanText(raw, 40) || 'var';
      const ex = findVar(name);
      if (ex) return ex;
      if (p.variables.length >= MAX_VARS) return p.variables[0] || { id: 'v_score', name: 'score' };
      const v = { id: ctx.newId('v_' + idSlug(name)), name: name, value: 0 };
      p.variables.push(v);
      return v;
    };
    ctx.ensureMsg = function (raw) {
      const name = cleanText(raw, 40) || 'message';
      const ex = p.broadcasts.find(m => m.toLowerCase() === name.toLowerCase());
      if (ex) return ex;
      if (p.broadcasts.length >= MAX_MESSAGES) return p.broadcasts[0] || name;
      p.broadcasts.push(name);
      return name;
    };
    ctx.ensureList = function (raw) {
      const name = cleanText(raw, 40) || 'list';
      const ex = p.lists.find(l => l.name.toLowerCase() === name.toLowerCase());
      if (ex) return ex;
      if (p.lists.length >= MAX_LISTS) return p.lists[0] || { id: 'l_items', name: 'list', items: [] };
      const l = { id: ctx.newId('l_' + idSlug(name)), name: name, items: [] };
      p.lists.push(l);
      return l;
    };
    ctx.ensureAnim = function (raw) {
      const name = cleanText(raw, 30) || 'animation';
      const key = name.toLowerCase();
      const ex = p.animations.find(a => a.name.toLowerCase() === key || a.id.toLowerCase() === key);
      if (ex) return ex;
      if (p.animations.length >= MAX_ANIMATIONS) {
        ctx.warn('Only the first ' + MAX_ANIMATIONS + ' animations were kept.');
        return p.animations[0] || null;
      }
      const a = { id: ctx.newId('a_' + idSlug(name)), name: name, fps: 8, loop: true, frames: ['😀', '😃', '😄'] };
      p.animations.push(a);
      ctx.warn('Animation "' + name + '" was not defined — created a simple placeholder in the 🎬 Animation tab.');
      return a;
    };
    ctx.findSprite = function (raw) {
      const key = cleanText(raw, 40).toLowerCase();
      if (!key) return null;
      return p.sprites.find(s => s.name.toLowerCase() === key || s.id.toLowerCase() === key) || null;
    };

    // Variables + broadcasts declared at the top.
    (Array.isArray(payload.variables) ? payload.variables : []).slice(0, MAX_VARS).forEach(item => {
      if (item === null || item === undefined) return;
      const rawName = typeof item === 'object' ? item.name : item;
      const name = cleanText(rawName, 40);
      if (!name) return;
      const rawVal = (item && typeof item === 'object') ? item.value : 0;
      let value = 0;
      if (typeof rawVal === 'number' && isFinite(rawVal)) value = rawVal;
      else if (typeof rawVal === 'string' && rawVal.trim() !== '') {
        value = NUM_RE.test(rawVal.trim()) ? Number(rawVal.trim()) : rawVal.slice(0, 100);
      } else if (typeof rawVal === 'boolean') value = rawVal ? 1 : 0;
      const ex = findVar(name);
      if (ex) ex.value = value;
      else p.variables.push({ id: ctx.newId('v_' + idSlug(name)), name: name, value: value });
    });
    (Array.isArray(payload.broadcasts) ? payload.broadcasts : []).slice(0, MAX_MESSAGES).forEach(m => {
      const name = cleanText(m, 40);
      if (name) ctx.ensureMsg(name);
    });
    // Lists (optional): [{ name, items: [...] }]
    (Array.isArray(payload.lists) ? payload.lists : []).slice(0, MAX_LISTS).forEach(item => {
      if (!item || typeof item !== 'object') return;
      const name = cleanText(item.name, 40);
      if (!name) return;
      if (p.lists.length >= MAX_LISTS) { ctx.warn('Only the first ' + MAX_LISTS + ' lists were kept.'); return; }
      const l = ctx.ensureList(name);
      l.items = (Array.isArray(item.items) ? item.items : []).slice(0, 500).map(v => {
        if (typeof v === 'number' && isFinite(v)) return v;
        if (typeof v === 'string') return v.slice(0, 200);
        if (typeof v === 'boolean') return v ? 'true' : 'false';
        return '';
      });
    });
    // Animations (optional): [{ name, fps, loop, frames: ["😀", "😃"] }]
    (Array.isArray(payload.animations) ? payload.animations : []).slice(0, MAX_ANIMATIONS).forEach(item => {
      if (!item || typeof item !== 'object') return;
      const name = cleanText(item.name, 30);
      if (!name) return;
      // Declared animations are created silently (only references to undefined ones warn).
      const key = name.toLowerCase();
      let a = p.animations.find(x => x.name.toLowerCase() === key || x.id.toLowerCase() === key);
      if (!a) {
        a = { id: ctx.newId('a_' + idSlug(name)), name: name, fps: 8, loop: true, frames: ['😀', '😃', '😄'] };
        p.animations.push(a);
      }
      const rawFrames = Array.isArray(item.frames) ? item.frames : [];
      const frames = [];
      rawFrames.forEach(v => {
        if (frames.length >= MAX_FRAMES) return;
        if (typeof v !== 'string') return;
        const f = v.trim();
        if (!f || f.length > 24 || /[<>"'&\u0000-\u001f]/.test(f) || f.indexOf('asset:') === 0) return;
        frames.push(f);
      });
      if (frames.length) a.frames = frames;
      a.fps = clamp(Math.round(num(item.fps, 8)), 1, 60);
      a.loop = !(item.loop === false || item.loop === 'false');
    });

    // Pass 1: sprite shells (so scripts can refer to any sprite by name).
    const rawSprites = payload.sprites.slice(0, MAX_SPRITES);
    if (payload.sprites.length > MAX_SPRITES) ctx.warn('Only the first ' + MAX_SPRITES + ' sprites were kept.');
    rawSprites.forEach((raw, i) => {
      const sp = (raw && typeof raw === 'object' && !Array.isArray(raw)) ? raw : {};
      const name = cleanText(sp.name, 30) || ('Sprite ' + (i + 1));
      p.sprites.push({
        id: ctx.newId('s_' + idSlug(name)),
        name: name,
        x: clamp(num(sp.x, 0), -240, 240),
        y: clamp(num(sp.y, 0), -180, 180),
        direction: normDir(num(sp.direction, 90)),
        size: clamp(num(sp.size, 100), 5, 400),
        visible: !(sp.visible === false || sp.visible === 'false' || sp.visible === 0),
        costume: cleanCostume(sp.costume),
        scripts: [],
        _raw: sp.scripts
      });
    });

    // Pass 2: scripts.
    p.sprites.forEach(sp => {
      ctx.sprite = sp;
      sp.scripts = compileScripts(sp._raw, ctx);
      delete sp._raw;
    });
    ctx.sprite = null;

    if (ctx.real === 0) throw codeError('The AI answer did not contain any usable blocks.');
    return { project: p, warnings: warnings, blocks: ctx.blocks };

    // ---- compilation internals ------------------------------------------------
    function compileScripts(raw, c) {
      const out = [];
      let cur = null;
      function newScript(hat) {
        cur = [hat];
        out.push(cur);
        if (out.length > MAX_SCRIPTS) {
          c.stop = true;
          c.warn('Too many scripts — the extra ones were dropped.');
        }
      }
      function feed(blocksArr, depth) {
        if (!Array.isArray(blocksArr)) return;
        for (const item of blocksArr) {
          if (c.stop) return;
          if (!Array.isArray(item) || !item.length) { c.warn('Skipped a malformed block.'); continue; }
          const def = resolveDef(item[0]);
          if (def && def.shape === 'hat') {
            const hat = compileBlock(item, c, depth);
            if (hat) newScript(hat);
            continue;
          }
          if (!cur) newScript(implicitHat(c));
          const b = compileBlock(item, c, depth);
          if (b && (def.shape === 'stack' || def.shape === 'cap')) cur.push(b);
          if (c.stop) return;
        }
      }
      if (!Array.isArray(raw) || !raw.length) return [];
      // A list of scripts has arrays-of-blocks as items; a single script has block arrays as items.
      const isListOfScripts = raw.every(x => Array.isArray(x)) &&
        raw.every(x => x.length === 0 || Array.isArray(x[0]));
      const list = isListOfScripts ? raw : [raw];
      for (const sc of list) {
        if (c.stop) break;
        if (Array.isArray(sc) && sc.length) feed(sc, 0);
      }
      // Drop scripts that only got an empty implicit hat.
      return out.filter(sc => sc.length > 1);
    }

    function implicitHat(c) {
      c.blocks++;
      return { id: c.nextBlockId(), type: 'events_whenflagclicked', inputs: {}, fields: {} };
    }

    function compileBlock(entry, c, depth) {
      if (c.stop) return null;
      if (depth > MAX_DEPTH) { c.warn('Blocks nested too deeply were dropped.'); return null; }
      if (c.blocks >= c.maxBlocks) {
        if (!c.stop) c.warn('The game was very large — blocks beyond ' + c.maxBlocks + ' were dropped.');
        c.stop = true;
        return null;
      }
      const def = resolveDef(entry[0]);
      if (!def) { c.warn('Dropped unknown block "' + cleanText(String(entry[0]), 24) + '".'); return null; }
      const b = { id: c.nextBlockId(), type: def.type, inputs: {}, fields: {} };
      const spec = ARGSPEC[def.type] || [];
      spec.forEach((s, i) => {
        const raw = entry[1 + i];
        if (s.k === 'i') {
          const idef = (def.inputs && def.inputs[s.n]) || { kind: 'text' };
          b.inputs[s.n] = compileInput(raw, idef, c, depth);
        } else {
          b.fields[s.n] = compileField(def, s.n, raw, c);
        }
      });
      (def.body || []).forEach((mouth, mi) => {
        const rawMouth = entry[1 + spec.length + mi];
        b[mouth] = Array.isArray(rawMouth) ? compileStack(rawMouth, c, depth + 1) : [];
      });
      c.blocks++;
      c.real++;
      return b;
    }

    function compileStack(list, c, depth) {
      const outArr = [];
      for (const item of list) {
        if (c.stop) break;
        if (!Array.isArray(item) || !item.length) { c.warn('Skipped a malformed block.'); continue; }
        const def = resolveDef(item[0]);
        if (!def) { c.warn('Dropped unknown block "' + cleanText(String(item[0]), 24) + '".'); continue; }
        if (def.shape !== 'stack' && def.shape !== 'cap') continue; // hats/reporters cannot sit inside a stack
        const b = compileBlock(item, c, depth);
        if (b) outArr.push(b);
      }
      return outArr;
    }

    function compileInput(raw, idef, c, depth) {
      if (Array.isArray(raw) && raw.length) {
        const ndef = resolveDef(raw[0]);
        if (ndef && (ndef.shape === 'reporter' || ndef.shape === 'boolean')) {
          const nested = compileBlock(raw, c, depth + 1);
          if (nested) return { value: defaultInputValue(idef), block: nested };
        }
        return { value: defaultInputValue(idef), block: null };
      }
      if (raw === null || raw === undefined) return { value: defaultInputValue(idef), block: null };
      if (typeof raw === 'number') {
        return { value: isFinite(raw) ? String(raw) : defaultInputValue(idef), block: null };
      }
      if (typeof raw === 'boolean') return { value: raw ? 'true' : 'false', block: null };
      if (typeof raw === 'string') {
        const kind = idef.kind || 'text';
        if (kind === 'number' && raw.trim() === '') return { value: defaultInputValue(idef), block: null };
        if (kind === 'number' && raw.length > 60) return { value: defaultInputValue(idef), block: null };
        return { value: raw.length > 4000 ? raw.slice(0, 4000) : raw, block: null };
      }
      return { value: defaultInputValue(idef), block: null };
    }

    function compileField(def, name, raw, c) {
      const fdef = (def.fields && def.fields[name]) || {};
      const text = (typeof raw === 'string' || typeof raw === 'number') ? String(raw) : '';
      if (fdef.kind === 'color') {
        const col = text.trim();
        return /^#[0-9a-fA-F]{6}$/.test(col) ? col.toLowerCase() : Blocks.PALETTE_DEFAULT;
      }
      switch (fdef.from) {
        case 'variables': return c.ensureVar(text).id;
        case 'lists': return c.ensureList(text).id;
        case 'animations': { const a = c.ensureAnim(text); return a ? a.id : ''; }
        case 'animmodes': {
          const m = cleanText(text, 12).toLowerCase();
          return (m === 'loop' || m === 'once') ? m : 'auto';
        }
        case 'messages': return c.ensureMsg(text);
        case 'keys': return cleanKey(text);
        case 'touching': {
          const t = cleanText(text, 40).toLowerCase();
          if (t === '_edge' || t === 'edge') return '_edge';
          if (t === '_mouse_' || t === 'mouse' || t === 'mouse-pointer' || t === 'mouse pointer') return '_mouse_';
          const sp = c.findSprite(text);
          return (sp && sp.id !== c.sprite.id) ? sp.id : '_edge';
        }
        case 'otherSprites': {
          const t = cleanText(text, 40).toLowerCase();
          if (t === '_mouse_' || t === 'mouse' || t === 'mouse-pointer' || t === 'mouse pointer') return '_mouse_';
          const sp = c.findSprite(text);
          return (sp && sp.id !== c.sprite.id) ? sp.id : '_mouse_';
        }
        case 'clones': {
          const t = cleanText(text, 40).toLowerCase();
          if (t === '_myself_' || t === 'myself') return '_myself_';
          const sp = c.findSprite(text);
          return (sp && sp.id !== c.sprite.id) ? sp.id : '_myself_';
        }
        case 'costumes': {
          const v = cleanText(text, 20);
          if (v === '__next__') return '__next__';
          if (v && v.length <= 12 && !/[<>"'&]/.test(v)) return v;
          return c.sprite.costume;
        }
        case 'backdrops': return cleanBackdrop(text);
        case 'sounds': {
          const v = cleanText(text, 30).toLowerCase();
          for (const s of Blocks.SOUNDS) if (s.id === v || s.name.toLowerCase() === v) return s.id;
          return 'pop';
        }
        case 'effects': return cleanText(text, 20).toLowerCase() === 'brightness' ? 'brightness' : 'ghost';
        case 'stop': {
          const v = cleanText(text, 20).toLowerCase();
          if (v === 'this' || v === 'this script') return 'this';
          if (v === 'others' || v === 'other scripts') return 'others';
          return 'all';
        }
        case 'slots': {
          const n = Math.round(num(text, 1));
          return (n >= 1 && n <= 6) ? String(n) : '1';
        }
        case 'mathops': return MATH_OPS[cleanText(text, 20).toLowerCase()] || 'sqrt';
        case 'bitops': return BIT_OPS[cleanText(text, 20).toLowerCase()] || 'and';
        case 'flashcolors': return FLASH_COLORS[cleanText(text, 20).toLowerCase()] || '#ffffff';
        case 'currenttime': return CURRENT_TIME_FIELDS[cleanText(text, 24).toLowerCase().replace(/\s+/g, ' ')] || 'year';
        default: return text;
      }
    }
  }

  // ---- decompile (project -> compact AI language) -----------------------------
  function encodeLiteral(value) {
    const s = value === undefined || value === null ? '' : String(value);
    if (NUM_RE.test(s) && s.length <= 14 && Math.abs(Number(s)) < 1e12) return Number(s);
    return s;
  }

  function encodeField(fdef, value, spriteNames, varNames, listNames, animNames) {
    const from = fdef && fdef.from;
    if (from === 'variables') return varNames[value] || (typeof value === 'string' ? value : '');
    if (from === 'lists') return (listNames && listNames[value]) || (typeof value === 'string' ? value : '');
    if (from === 'animations') return (animNames && animNames[value]) || (typeof value === 'string' ? value : '');
    if (from === 'touching') {
      if (value === '_edge' || value === '_mouse_') return value;
      return spriteNames[value] || '_edge';
    }
    if (from === 'otherSprites') return value === '_mouse_' ? '_mouse_' : (spriteNames[value] || '_mouse_');
    if (from === 'clones') return value === '_myself_' ? '_myself_' : (spriteNames[value] || '_myself_');
    if (from === 'slots') { const n = Number(value); return isFinite(n) ? n : 1; }
    if (from === 'messages') return value === undefined || value === null ? '' : String(value);
    return value === undefined || value === null ? '' : value;
  }

  /** Convert a full project back into the compact language (used for tweak prompts). */
  function decompile(project) {
    if (!project || typeof project !== 'object') return null;
    const varNames = {};
    (project.variables || []).forEach(v => { varNames[v.id] = v.name; });
    const listNames = {};
    (project.lists || []).forEach(l => { listNames[l.id] = l.name; });
    const spriteNames = {};
    (project.sprites || []).forEach(s => { spriteNames[s.id] = s.name; });
    const animNames = {};
    (project.animations || []).forEach(a => { animNames[a.id] = a.name; });

    function encodeBlock(b) {
      if (!b || typeof b !== 'object') return null;
      const def = DEFS[b.type];
      if (!def) return null;
      const arr = [ALIAS_OF[b.type]];
      const spec = ARGSPEC[b.type] || [];
      spec.forEach(s => {
        if (s.k === 'i') {
          const inp = (b.inputs || {})[s.n];
          if (inp && inp.block) {
            const inner = encodeBlock(inp.block);
            arr.push(inner || (inp.value === undefined ? '' : encodeLiteral(inp.value)));
          } else {
            arr.push(encodeLiteral(inp ? inp.value : ''));
          }
        } else {
          arr.push(encodeField((def.fields || {})[s.n], (b.fields || {})[s.n], spriteNames, varNames, listNames, animNames));
        }
      });
      const mouths = (def.body || []).map(m => (Array.isArray(b[m]) ? b[m].map(encodeBlock).filter(Boolean) : []));
      while (mouths.length && mouths[mouths.length - 1].length === 0) mouths.pop();
      return arr.concat(mouths);
    }

    const out = { title: project.title || '' };
    if (project.description) out.description = project.description;
    if (project.logo) out.logo = project.logo;
    out.backdrop = (project.stage && project.stage.backdrop) || 'sky';
    if (project.stage && project.stage.fps !== undefined && cleanFps(project.stage.fps) !== 60) out.fps = cleanFps(project.stage.fps);
    if ((project.variables || []).length) {
      out.variables = project.variables.map(v => {
        const item = { name: v.name };
        const val = typeof v.value === 'number' ? v.value : (NUM_RE.test(String(v.value)) ? Number(v.value) : String(v.value === undefined ? 0 : v.value));
        if (val !== 0) item.value = val;
        return item;
      });
    }
    if ((project.broadcasts || []).length) out.broadcasts = project.broadcasts.slice();
    if ((project.lists || []).length) {
      out.lists = project.lists.map(l => ({ name: l.name, items: (Array.isArray(l.items) ? l.items : []).slice(0, 100) }));
    }
    if ((project.animations || []).length) {
      out.animations = project.animations.map(a => ({
        name: a.name, fps: num(a.fps, 8), loop: a.loop !== false,
        frames: (Array.isArray(a.frames) ? a.frames : []).slice(0, MAX_FRAMES)
      }));
    }
    out.sprites = (project.sprites || []).map(sp => {
      const s = { name: sp.name || 'Sprite', costume: sp.costume || '🐱' };
      if (num(sp.x, 0) !== 0) s.x = num(sp.x, 0);
      if (num(sp.y, 0) !== 0) s.y = num(sp.y, 0);
      if (num(sp.direction, 90) !== 90) s.direction = num(sp.direction, 90);
      if (num(sp.size, 100) !== 100) s.size = num(sp.size, 100);
      if (sp.visible === false) s.visible = false;
      s.scripts = (sp.scripts || []).map(sc => sc.map(encodeBlock).filter(Boolean)).filter(sc => sc.length);
      return s;
    });
    return out;
  }

  // ---- pretty printer for the widget's Code tab --------------------------------
  function pretty(project) {
    if (!project || !Array.isArray(project.sprites)) return '';
    const varNames = {};
    (project.variables || []).forEach(v => { varNames[v.id] = v.name; });
    const spriteNames = {};
    project.sprites.forEach(s => { spriteNames[s.id] = s.name; });
    const animNames = {};
    (project.animations || []).forEach(a => { animNames[a.id] = a.name; });
    const lines = [];

    function fmtVal(v) {
      if (v === undefined || v === null || v === '') return '""';
      if (typeof v === 'number' || typeof v === 'boolean') return String(v);
      const s = String(v);
      return /\s/.test(s) && s.length > 18 ? '"' + s + '"' : s;
    }
    function fmtField(fdef, val) {
      const from = fdef && fdef.from;
      if (from === 'variables') return varNames[val] || val || '?';
      if (from === 'animations') return animNames[val] || val || '?';
      if (from === 'touching' || from === 'otherSprites' || from === 'clones') {
        if (val === '_edge') return 'edge';
        if (val === '_mouse_') return 'mouse-pointer';
        if (val === '_myself_') return 'myself';
        return spriteNames[val] || val || '?';
      }
      return val === undefined || val === null ? '' : String(val);
    }
    function expr(b) {
      const def = b && DEFS[b.type];
      if (!def) return '?';
      let s = '';
      for (const t of Blocks.parseTemplate(def)) {
        if (t.t === 'text') s += t.v;
        else if (t.t === 'input') {
          const inp = (b.inputs || {})[t.v];
          if (inp && inp.block) s += '(' + expr(inp.block) + ')';
          else s += fmtVal(inp ? inp.value : '');
        } else {
          s += '[' + fmtField((def.fields || {})[t.v], (b.fields || {})[t.v]) + ']';
        }
      }
      return s;
    }
    function renderSeq(blocks, indent) {
      (blocks || []).forEach(b => {
        const def = b && DEFS[b.type];
        if (!def) return;
        lines.push('  '.repeat(indent) + expr(b));
        (def.body || []).forEach((mouth, mi) => {
          if (mi > 0) lines.push('  '.repeat(indent) + (mouth === 'else' ? 'else' : ''));
          renderSeq(b[mouth], indent + 1);
        });
      });
    }

    lines.push((project.logo ? project.logo + ' ' : '🎮 ') + (project.title || 'Untitled game'));
    if (project.description) lines.push(project.description);
    const meta = [];
    if (project.stage && project.stage.backdrop) meta.push('backdrop: ' + project.stage.backdrop);
    if ((project.variables || []).length) meta.push('variables: ' + project.variables.map(v => v.name + ' = ' + fmtVal(v.value)).join(', '));
    if ((project.broadcasts || []).length) meta.push('messages: ' + project.broadcasts.join(', '));
    if ((project.animations || []).length) meta.push('animations: ' + project.animations.map(a => a.name + ' (' + (a.frames || []).length + ' frames, ' + (a.fps || 8) + ' fps)').join(', '));
    if (meta.length) lines.push(meta.join('  ·  '));

    project.sprites.forEach(sp => {
      lines.push('');
      const pos = 'x:' + sp.x + '  y:' + sp.y + '  size:' + sp.size + '%' + (sp.visible === false ? '  (hidden)' : '');
      lines.push((sp.costume || '🐱') + ' ' + sp.name + '   ' + pos);
      if (!(sp.scripts || []).length) { lines.push('  (no scripts)'); return; }
      sp.scripts.forEach(sc => renderSeq(sc, 1));
    });
    return lines.join('\n');
  }

  // ---- the complete manual (system prompt for the AI) --------------------------
  let manualCache = '';
  function manual() {
    if (manualCache) return manualCache;
    const out = [];
    out.push('CRASH ENGINE — COMPLETE BLOCK LANGUAGE REFERENCE');
    out.push('You are the game builder inside the Crash Engine block editor. You write ONE COMPLETE game as a single compact JSON object. The engine compiles it into real blocks the player can open, edit, run and publish. You can build ANY 2D game: platformer, shooter, runner, catcher, pong, puzzle, quiz, clicker, racing, adventure, drawing, music, simulation, and more. Reply with the JSON object only — no markdown fences, no explanations.');
    out.push('');
    out.push('1) GAME JSON');
    out.push('{"title":"...","description":"one short sentence","logo":"🚀","backdrop":"space","variables":[{"name":"score","value":0}],"broadcasts":["start"],"lists":[{"name":"items","items":["a","b"]}],"animations":[{"name":"walk","fps":8,"loop":true,"frames":["🚶","🏃"]}],"sprites":[{"name":"Player","costume":"🚀","x":0,"y":-120,"direction":90,"size":100,"visible":true,"scripts":[ [ ["whenflagclicked"], ...blocks ] ]}]}');
    out.push('- sprites: 1–20, drawn in list order (first = back, last = front). x: -240 (left) to 240 (right). y: -180 (bottom) to 180 (top). Ground is y=-140. size 100 = normal. costume = one emoji (any emoji works, e.g. 🐱 🚀 🍎 ⭐ 👾 🧱 🏀 🎈 🔥 💎 👻 🚗). direction 90=right, 0=up, 180=left, -90=down.');
    out.push('- scripts: a list of scripts; each script is a list of blocks starting with a hat. A script that does not start with a hat gets "when 🏁 clicked" automatically. Several hats in one list are split into separate scripts.');
    out.push('- backdrop: sky | sunset | night | space | forest | candy | white');
    out.push('- speed (optional): "fps": 60 normal (10–240 allowed), or 0 for Turbo mode (many logic steps each screen frame).');
    out.push('- sounds: pop, coin, jump, laser, powerup, win, lose, hurt, whoosh, blip');
    out.push('- keys: space, up arrow, down arrow, left arrow, right arrow, enter, any, a–z (single letters)');
    out.push('- effects: ghost, brightness   ·   pen color: "#rrggbb"   ·   flash colors: #ffffff #ef4444 #facc15 #22c55e #38bdf8 #a855f7   ·   stop target: all | this | others');
    out.push('');
    out.push('2) BLOCK FORMAT');
    out.push('A block is ["alias", arg1, arg2, ...]. alias = the word before ":" in section 3. The arguments are the %INPUT and [FIELD] placeholders in the exact order they appear in the template.');
    out.push('- %INPUT: a literal text/number, or a nested reporter block, e.g. ["add", ["get","score"], 1]. Boolean slots take a boolean block or true/false.');
    out.push('- [FIELD]: text — a variable name, message name, key, sprite name, emoji costume, backdrop id, sound id, etc.');
    out.push('- Variables: ["get","score"] reads a variable; ["set","score",0] and ["change","score",1] write it. A bare "score" is only text. Declare variables (with starting values) in "variables"; names used in blocks are created automatically.');
    out.push('- Lists: declare "lists":[{"name":"items","items":["a","b"]}]. Blocks: ["append",value,"items"], ["insert",value,index,"items"], ["setitem",index,"items",value], ["delete",index,"items"], ["clearall","items"], ["item",index,"items"] (1-based), ["len","items"], ["has","items",value], ["index","items",value] (position or 0). List power tools: ["joinlist","items",", "] joins all items with a separator into text; ["last","items"] last item; ["sum","items"] numeric total; ["sort","items"] sorts numbers or text ascending; ["reverselist","items"] flips the order; ["split","a,b,c",",","items"] fills a list from text. Lists are created automatically when used.');
    out.push('- Animations (frame-by-frame, like MakeCode Arcade): declare "animations":[{"name":"walk","fps":8,"loop":true,"frames":["🚶","🏃","🚶","🧍"]}]. Each frame is one emoji; fps 1–60; 1–48 frames; up to 20 animations. Play: ["animplay","walk","loop"] (mode auto | loop | once); ["animstop"] stops and restores the old costume. A "once" animation fires ["whenend"] on that sprite when it finishes. Great for walking heroes, spinning coins, explosions and flashing enemies.');
    out.push('- Stage text: ["textshow","Hello!",0,80] shows big text on the stage (x right, y up); ["textshowfor","Ready?",0,0,2] shows it for some seconds; ["textclear"] clears all stage text. Text helpers: ["textrepeat","ha",3] → "hahaha"; ["reverse","abc"] → "cba"; ["capitalize","hello world"] → "Hello World"; ["count","a","banana"] → 3; ["number","42"] → 42; ["word",2,"hello world"] → "world".');
    out.push('- Input & time: ["ask","What is your name?"] waits for typed input; ["answer"] reads it. ["current","year"] reads the clock — year, month, date, day of week, hour, minute, second or days since 2000.');
    out.push('- Monitors & speed: ["showvar","score"] / ["hidevar","score"] and ["showlist","items"] / ["hidelist","items"] paint live variable/list monitors in the stage corner. ["fps"] and ["frametime"] report measured speed. ["setfps",0] switches to Turbo mid-game (["setfps",60] back to normal).');
    out.push('- Layers, looks & sound: ["goforward",1] / ["gobackward",1] move a sprite layers; reporters ["costumenumber"], ["costumename"], ["backdropnumber"], ["backdropname"], ["volume"], ["isplaying"], ["frame"]. ["changevolume",-10] adjusts volume; ["fadeout",0.4] / ["fadein",0.4] fade the screen to black and back for scene changes (["fade"] reads darkness %). Sound timing: ["settempo",140] sets BPM (default 120), ["playwait","coin"] waits for a sound to finish, ["playnotewait",60,0.5] plays a note and waits, ["tempo"] reads BPM.');
    out.push('- Pen extras: ["setpenhex","#ff8800"] sets any hex/named color from a reporter, ["setpenrgb",255,136,0] sets from red/green/blue 0–255, ["changehue",30] rotates the current pen hue, ["changepensize",1], ["settransparency",0] (0 solid–100 invisible), ["changetransparency",10].');
    out.push('- Positioning & clones: ["pointtowardsxy",["mousex"],["mousey"]] aims at a point; ["size"] reports the sprite size; ["clonecount"] reports live clones; ["clonelimit",100] changes the clone cap; ["freeze",0.15] is hit-stop (freezes physics, scripts and animations briefly); ["frozen"] tests it.');
    out.push('- C-blocks take their inner stacks as extra array arguments AFTER the normal arguments, in the order shown as [+body] / [+else]:');
    out.push('  if          → ["if", condition, [ ...then blocks... ]]');
    out.push('  if_else     → ["if_else", condition, [ ...then... ], [ ...else... ]]');
    out.push('  repeat      → ["repeat", times, [ ...body... ]]');
    out.push('  forever     → ["forever", [ ...body... ]]');
    out.push('  repeat_until → ["repeat_until", condition, [ ...body... ]]');
    out.push('  warp        → ["warp", [ ...body... ]]   (runs the whole body in ONE screen refresh — loops finish instantly; ["wait"] / ["wait_until"] still wait)');
    out.push('- Sprite targets (touching, when_touching, pointtowards, create_clone): another sprite\'s NAME, or "_edge" / "_mouse_" (touching), "_mouse_" (pointtowards), "_myself_" (create_clone).');
    out.push('- Every block returns/starts a script: hats (shape hat) can only start a script.');
    out.push('');
    out.push('3) ALL BLOCKS (alias: template)');
    Blocks.CATEGORIES.forEach(cat => {
      const list = Blocks.BLOCKS_BY_CAT[cat.id] || [];
      if (!list.length) return;
      out.push(cat.name.toLowerCase() + ':');
      list.forEach(def => {
        let line = '  ' + ALIAS_OF[def.type] + ': ' + def.text;
        if (def.body && def.body.length) line += '   ' + def.body.map(m => '[+' + m + ']').join(' ');
        out.push(line);
      });
    });
    out.push('');
    out.push('4) HOW TO BUILD GREAT GAMES');
    out.push('- Input: in a forever loop use ["if", ["keypressed","right arrow"], [ ... ]] or a "whenkeypressed" hat. Mouse: ["mousedown"], ["mousex"], ["mousey"]; "whenclicked" fires when the sprite is clicked.');
    out.push('- Moving: in a forever loop use if_else, e.g. ["forever", [["if_else", ["keypressed","right arrow"], [["changex",6]], [["if_else", ["keypressed","left arrow"], [["changex",-6]], []]]], ["if_else", ["keypressed","up arrow"], [["changey",6]], [["if_else", ["keypressed","down arrow"], [["changey",-6]], []]]]]].');
    out.push('- Arcade physics (platformers, bouncing balls): ["setgravity",1], ["setground",-140], ["setjumppower",420]; every frame set velocity x with ["setvx", ...]; call ["jump"] when on ground. Gravity, falling and landing on the ground level are automatic. ["onground"] tests standing, ["vy"] and ["vx"] read speeds, ["setlives",3] / ["changelives",-1] / ["lives"] / ["outoflives"] give health.');
    out.push('- Clones (bullets, enemies, coins, particles): the clone script starts with ["when_clone"]; spawn with ["create_clone","_myself_"] or ["create_clone","Enemy"]; always end a clone with ["delete_clone"] (or when it leaves the stage, e.g. if y > 190 then delete); ["delete_clones"] removes every clone at once. Put a ["wait",0.3] in spawn loops.');
    out.push('- Score / HUD: set variables at flag click; show them with a text sprite: forever → ["say", ["join","Score: ",["get","score"]]] (or ["sayfor", ...] for timed messages).');
    out.push('- Messages: ["broadcast","start"] with the hat ["whenbroadcast","start"] links sprites.');
    out.push('- Win / lose: show a message, e.g. ["sayfor","You win!","2"], play ["win"] or ["lose"], then ["stop","this"] or gate the loop with a variable. Avoid ["stop","all"] unless you want the whole game frozen.');
    out.push('- Collisions: ["touching","SpriteName"] / ["touching","_edge"] / ["touching","_mouse_"]. With touching hat: ["when_touching","SpriteName"].');
    out.push('- Platformer recipe: Player with gravity + jump + ["setvx",180] (right) / ["setvx",-180] (left) / ["setvx",0]; ground and platforms as sprites (costume 🧱, size 150–400, placed around y=-140…-170); coins as ⭐ clones or sprites that hide when touched and increase score.');
    out.push('- Shooter recipe: player at the bottom; ["create_clone"] of a bullet sprite on space; bullet clone moves up every frame and deletes itself at y > 190; when bullet touches an enemy the enemy loses a life or is re-positioned, the bullet is deleted, score +1; a spawner loop creates enemies at random x near the top.');
    out.push('- Drawing / painting recipe: a sprite with a pen (["setgravity",0], ["pensize",6]) → ["whenflagclicked"] then ["forever", [["if", ["mousedown"], [["gotoxy", ["mousex"], ["mousey"]], ["down"]]], ["if", ["not", ["mousedown"]], [["up"]]]]]; add ["setcolor", ["join","#", ...]] or a color variable to change ink, and a second script ["whenkeypressed","c"] → ["clear"] to wipe the canvas. Do not add gravity to the painter sprite.');
    out.push('- Pong recipe: ball with ["setvx","setvy"] and bounce back when touching paddles ("when_touching" or if touching), score when the ball passes the left/right edge; player paddle follows keys or mouse x.');
    out.push('- Animation recipe: declare a hero animation (e.g. walk frames ["🚶","🏃","🚶","🧍"]) and play it when moving: ["if", ["keypressed","right arrow"], [["setvx",150], ["animplay","walk","loop"]]] else ["setvx",0] and ["animstop"] so the hero rests when standing still. Use a separate one-shot animation (loop:false) for coins, hits or explosions and end its script with ["whenend", [["hide"]]] or ["whenend", [["delete_clone"]]]. Check ["isplaying"] and ["frame"] for animation-driven logic.');
    out.push('- Warp recipe: wrap heavy number-crunching or hundreds of pen stamps in ["warp", [ ... ]] so they finish in a single frame instead of one loop step per frame. Use ["showvar","score"] at flag click so players see the score on stage. Add ["freeze",0.08] on hits for punchy hit-stop, and ["sort","scores"] / ["joinlist","items",", "] for high-score tables.');
    out.push('- HUD text recipe: use ["textshow", ["join","Score: ",["get","score"]], 0, 160] after changing score to keep a big readable title, or ["textshowfor","You win!",0,0,2] for a timed announcement, then ["textclear"].');
    out.push('- Initialize every variable and position under ["whenflagclicked"]. Use ["wait", seconds] to pace loops. Avoid many clones running empty forever loops.');
    out.push('- Make it polished and fun: a title, matching backdrop, emoji art, sounds, clear score + win/lose feedback; usually 2–8 sprites and 30–250 blocks. Never exceed 900 blocks.');
    out.push('');
    out.push('Return only the JSON object for the complete game, compact (no extra whitespace).');
    manualCache = out.join('\n');
    return manualCache;
  }

  /** Tweak instructions wrapper (system prompt tail). */
  function systemPrompt() {
    return manual() + '\n\n5) CHANGES TO THE OPEN GAME\nEvery request includes a CURRENT GAME JSON — the game currently open in the editor. Change that game and return the COMPLETE updated game JSON in the same format: keep everything the user did not ask to change (sprites, scripts, variables, lists, broadcasts and animations), and apply the requested change. If the current game is an empty starter template, build the requested game inside it. Never reply with a plan or an explanation — only the complete JSON.';
  }

  const api = {
    ALIAS: ALIAS,
    ALIAS_OF: ALIAS_OF,
    ARGSPEC: ARGSPEC,
    LIMITS: { MAX_SPRITES: MAX_SPRITES, MAX_SCRIPTS: MAX_SCRIPTS, MAX_BLOCKS: MAX_BLOCKS, MAX_DEPTH: MAX_DEPTH },
    compile: compileProject,
    compileProject: compileProject,
    decompile: decompile,
    pretty: pretty,
    manual: manual,
    systemPrompt: systemPrompt
  };
  global.CrashAICode = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
