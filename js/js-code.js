/* Crash Engine — JavaScript view (MakeCode-Arcade style) for blocks.
 *
 * Two directions, both on the selected sprite's scripts:
 *   toJS(project, spriteId)            -> JavaScript source text for the sprite's blocks
 *   fromJS(code, project, spriteId)    -> { scripts, warnings }  (compiles JS back into real blocks)
 * fromJS may add variables / lists / messages to `project` when the code uses new names.
 * Throws Error with .line / .col when the code has a mistake.
 *
 * The language is a small, friendly subset of JavaScript:
 *   events      whenFlagClicked(() => { ... }), whenKeyPressed("space", () => { ... }),
 *               whenClicked, whenIReceive("go", ...), whenBackdropSwitches("night", ...),
 *               whenStartAsClone, whenTouching("Enemy", ...)
 *   variables   score = 0;  score += 1;  // or setVar("my score", 0) for names with spaces
 *   control     if (cond) { } else if (cond) { } else { }, while (cond) { },
 *               repeat(n, () => { }), forever(() => { }), waitUntil(() => cond),
 *               repeatUntil(() => cond, () => { })
 *   blocks      every Crash Engine block is a camelCase function, e.g. moveSteps(10), say("Hi"),
 *               jump(), listAdd("items", "apple"), xPosition(), touching("edge"), score > 10
 * Plain JavaScript-only features (functions, for loops, classes, template strings, methods) are
 * rejected with a helpful message instead of being silently ignored.
 */
(function (global) {
  'use strict';

  let Blocks = global.CrashBlocks;
  if (!Blocks && typeof require === 'function') {
    if (typeof global.window === 'undefined') global.window = global;
    require('./blocks.js');
    Blocks = global.CrashBlocks;
  }
  if (!Blocks) throw new Error('CrashBlocks must be loaded before js-code.js');

  const DEFS = Blocks.BLOCK_DEFS;
  const MAX_BLOCKS = 2400;
  const MAX_DEPTH = 160;

  // ---- function name for every block type --------------------------------------
  const NAMES = {
    // Motion
    motion_movesteps: 'moveSteps', motion_turnright: 'turnRight', motion_turnleft: 'turnLeft',
    motion_gotoxy: 'goToXY', motion_glideto: 'glideTo', motion_changex: 'changeXBy', motion_setx: 'setXTo',
    motion_changey: 'changeYBy', motion_sety: 'setYTo', motion_pointindirection: 'pointInDirection',
    motion_ifonedgebounce: 'ifOnEdgeBounce', motion_xposition: 'xPosition', motion_yposition: 'yPosition', motion_direction: 'direction',
    motion_pointtowardsxy: 'pointTowardsXY',
    // Looks
    looks_say: 'say', looks_sayfor: 'sayFor', looks_think: 'think', looks_thinkfor: 'thinkFor',
    looks_switchcostume: 'switchCostume', looks_nextcostume: 'nextCostume', looks_switchbackdrop: 'switchBackdrop',
    looks_nextbackdrop: 'nextBackdrop', looks_setsize: 'setSize', looks_changesize: 'changeSizeBy',
    looks_show: 'show', looks_hide: 'hide', looks_seteffect: 'setEffect', looks_changeeffect: 'changeEffect',
    looks_cleareffects: 'clearEffects', looks_front: 'goToFrontLayer', looks_back: 'goToBackLayer',
    looks_goforward: 'goForwardLayers', looks_gobackward: 'goBackwardLayers',
    looks_costumenumber: 'costumeNumber', looks_costumename: 'costumeName', looks_backdropnumber: 'backdropNumber', looks_backdropname: 'backdropName',
    looks_size: 'size', looks_fadeout: 'fadeOut', looks_fadein: 'fadeIn', looks_fade: 'fadeDarkness',
    // Sound
    sound_play: 'startSound', sound_stopallsounds: 'stopAllSounds', sound_playnote: 'playNote', sound_setvolume: 'setVolume',
    sound_changevolume: 'changeVolumeBy', sound_volume: 'volume',
    sound_playwait: 'startSoundUntilDone', sound_settempo: 'setTempo', sound_tempo: 'tempo', sound_playnotewait: 'playNoteUntilDone',
    // Events
    events_whenflagclicked: 'whenFlagClicked', events_whenkeypressed: 'whenKeyPressed', events_whenclicked: 'whenClicked',
    events_whenbroadcast: 'whenIReceive', events_broadcast: 'broadcast', events_broadcastwait: 'broadcastAndWait',
    events_whenbackdropswitch: 'whenBackdropSwitches',
    // Control
    control_wait: 'wait', control_repeat: 'repeat', control_forever: 'forever', control_warp: 'runWithoutScreenRefresh', control_if: 'if', control_if_else: 'if',
    control_setfps: 'setStageSpeed', control_freeze: 'freezeEverything', control_frozen: 'frozen', control_clone_limit: 'setCloneLimit',
    control_delete_clones: 'deleteAllClones',
    control_wait_until: 'waitUntil', control_repeat_until: 'repeatUntil', control_stop: 'stop',
    control_when_clone: 'whenStartAsClone', control_create_clone: 'createClone', control_delete_clone: 'deleteThisClone',
    // Sensing
    sensing_touching: 'touching', sensing_distanceto: 'distanceTo', sensing_keypressed: 'keyPressed',
    sensing_mousedown: 'mouseDown', sensing_mousex: 'mouseX', sensing_mousey: 'mouseY', sensing_timer: 'timer', sensing_resettimer: 'resetTimer',
    sensing_ask: 'ask', sensing_answer: 'answer', sensing_current: 'currentTime', sensing_fps: 'framesPerSecond', sensing_frametime: 'frameTimeMs',
    sensing_clonecount: 'cloneCount',
    // Operators
    operator_add: '+', operator_subtract: '-', operator_multiply: '*', operator_divide: '/', operator_mod: '%',
    operator_round: 'round', operator_random: 'pickRandom', operator_lt: '<', operator_gt: '>', operator_equals: '==',
    operator_and: '&&', operator_or: '||', operator_not: '!', operator_join: 'join', operator_letter_of: 'letterOf',
    operator_length: 'lengthOf', operator_contains: 'contains', operator_pow: '**',
    // Variables
    variables_set: 'setVar', variables_change: 'changeVar', variables_get: 'getVar',
    variables_show: 'showVariable', variables_hide: 'hideVariable',
    // Lists
    lists_append: 'listAdd', lists_delete: 'listDelete', lists_insert: 'listInsert', lists_setitem: 'listSetItem',
    lists_clearall: 'listClear', lists_item: 'listItem', lists_len: 'listLength', lists_has: 'listContains', lists_index: 'listIndexOf',
    lists_join: 'joinList', lists_last: 'listLast', lists_sum: 'listSum', lists_sort: 'sortList', lists_reverse: 'reverseList', lists_split: 'splitToList',
    lists_show: 'showList', lists_hide: 'hideList',
    // Pen
    pen_clear: 'eraseAll', pen_down: 'penDown', pen_up: 'penUp', pen_setcolor: 'setPenColor', pen_setpenhex: 'setPenColorValue',
    pen_setcolorrgb: 'setPenColorRGB', pen_changehue: 'changePenHueBy',
    pen_setsize: 'setPenSize', pen_changepensize: 'changePenSizeBy', pen_settransparency: 'setPenTransparency',
    pen_changetransparency: 'changePenTransparencyBy', pen_stamp: 'stamp',
    // Arcade
    arcade_setgravity: 'setGravity', arcade_setjumppower: 'setJumpPower', arcade_jump: 'jump', arcade_setvx: 'setVelocityX',
    arcade_setvy: 'setVelocityY', arcade_changevx: 'changeVelocityXBy', arcade_changevy: 'changeVelocityYBy',
    arcade_vx: 'velocityX', arcade_vy: 'velocityY', arcade_onground: 'onGround', arcade_setground: 'setGroundLevel',
    arcade_setlives: 'setLives', arcade_changelives: 'changeLivesBy', arcade_lives: 'lives', arcade_gameover: 'outOfLives',
    arcade_shake: 'shakeScreen', arcade_flash: 'flashScreen', arcade_bounceedges: 'bounceOffEdges', events_when_touching: 'whenTouching',
    // Maker
    maker_glide: 'easeGlideTo', maker_waitkey: 'waitUntilKeyPressed', maker_randomchance: 'randomChance', maker_upper: 'upperCase',
    maker_lower: 'lowerCase', maker_clamp: 'clamp', maker_pointtowards: 'pointTowards', maker_between: 'isBetween',
    maker_min: 'minOf', maker_max: 'maxOf', maker_randomfloat: 'randomDecimal', maker_roundto: 'roundTo',
    maker_replace: 'replaceText', maker_save: 'saveInSlot', maker_load: 'valueInSlot', maker_mathop: 'mathOp',
    maker_trim: 'trim', maker_substring: 'substring', maker_startswith: 'startsWith', maker_endswith: 'endsWith',
    maker_indexof: 'indexOfText', maker_regexmatch: 'matchesPattern', maker_lerp: 'lerp', maker_bitop: 'bitOp', maker_randomid: 'randomId',
    // Text
    text_show: 'showText', text_showfor: 'showTextFor', text_clear: 'clearText', text_repeat: 'repeatText',
    text_reverse: 'reverseText', text_capitalize: 'capitalizeText', text_count: 'countText',
    text_number: 'numberFrom', text_word: 'wordOf',
    // Animation
    anim_play: 'playAnimation', anim_stop: 'stopAnimation', anim_whenend: 'whenAnimationFinishes',
    anim_isplaying: 'isAnimationPlaying', anim_frame: 'animationFrame'
  };

  // name -> block type (only names that are usable as function calls)
  const FN = {};
  Object.keys(NAMES).forEach(type => {
    const name = NAMES[type];
    if (!/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(name)) return;
    if (!FN[name] || name === 'if') FN[name] = type;
  });
  FN['while'] = 'control_repeat_until';

  // argument specifications in template order (same idea as ai-code.js)
  const ARGSPEC = {};
  Object.keys(DEFS).forEach(type => {
    ARGSPEC[type] = Blocks.parseTemplate(DEFS[type])
      .filter(t => t.t !== 'text')
      .map(t => ({ k: t.t === 'input' ? 'i' : 'f', n: t.v }));
  });

  const HATS = {};
  Object.keys(DEFS).forEach(type => { if (DEFS[type].shape === 'hat') HATS[type] = true; });

  // list blocks take the list name as their FIRST JavaScript argument
  const LIST_SPEC = {
    lists_append: [{ k: 'list' }, { k: 'i', n: 'VALUE' }],
    lists_delete: [{ k: 'list' }, { k: 'i', n: 'INDEX' }],
    lists_insert: [{ k: 'list' }, { k: 'i', n: 'VALUE' }, { k: 'i', n: 'INDEX' }],
    lists_setitem: [{ k: 'list' }, { k: 'i', n: 'INDEX' }, { k: 'i', n: 'VALUE' }],
    lists_clearall: [{ k: 'list' }],
    lists_item: [{ k: 'list' }, { k: 'i', n: 'INDEX' }],
    lists_len: [{ k: 'list' }],
    lists_has: [{ k: 'list' }, { k: 'i', n: 'VALUE' }],
    lists_index: [{ k: 'list' }, { k: 'i', n: 'VALUE' }]
  };

  const INFIX = {
    operator_or: { prec: 1, op: '||', input: 'boolean' },
    operator_and: { prec: 2, op: '&&', input: 'boolean' },
    operator_equals: { prec: 3, op: '==', input: 'number' },
    operator_lt: { prec: 4, op: '<', input: 'number' },
    operator_gt: { prec: 4, op: '>', input: 'number' },
    operator_add: { prec: 5, op: '+', input: 'number' },
    operator_subtract: { prec: 5, op: '-', input: 'number' },
    operator_multiply: { prec: 6, op: '*', input: 'number' },
    operator_divide: { prec: 6, op: '/', input: 'number' },
    operator_mod: { prec: 6, op: '%', input: 'number' },
    operator_pow: { prec: 7, op: '**', input: 'number', right: true }
  };

  const BINOP = {
    '||': { prec: 1 }, '&&': { prec: 2 },
    '==': { prec: 3 }, '===': { prec: 3 }, '!=': { prec: 3 }, '!==': { prec: 3 },
    '<': { prec: 4 }, '<=': { prec: 4 }, '>': { prec: 4 }, '>=': { prec: 4 },
    '+': { prec: 5 }, '-': { prec: 5 },
    '*': { prec: 6 }, '/': { prec: 6 }, '%': { prec: 6 },
    '**': { prec: 7, right: true }
  };

  const KEY_ALIASES = {
    'arrowup': 'up arrow', 'arrow up': 'up arrow', 'up': 'up arrow', 'uparrow': 'up arrow',
    'arrowdown': 'down arrow', 'arrow down': 'down arrow', 'down': 'down arrow', 'downarrow': 'down arrow',
    'arrowleft': 'left arrow', 'arrow left': 'left arrow', 'left': 'left arrow', 'leftarrow': 'left arrow',
    'arrowright': 'right arrow', 'arrow right': 'right arrow', 'right': 'right arrow', 'rightarrow': 'right arrow',
    'spacebar': 'space', 'return': 'enter', ' ': 'space'
  };
  const CURRENT_TIME_LABELS = {
    year: 'year', month: 'month', date: 'date', dayofweek: 'day of week',
    hour: 'hour', minute: 'minute', second: 'second', days2000: 'days since 2000'
  };
  const CURRENT_TIME_KEYS = {
    year: 'year', month: 'month', date: 'date', day: 'dayofweek', dayofweek: 'dayofweek', weekday: 'dayofweek',
    hour: 'hour', minute: 'minute', second: 'second', days2000: 'days2000', daysince2000: 'days2000', dayssince2000: 'days2000'
  };
  const MATH_OPS = {
    'sqrt': 'sqrt', 'square root': 'sqrt', 'root': 'sqrt',
    'abs': 'abs', 'absolute': 'abs', 'absolute value': 'abs',
    'floor': 'floor', 'ceil': 'ceil', 'ceiling': 'ceil',
    'log': 'log', 'log10': 'log', 'log₁₀': 'log', 'ln': 'ln', 'natural log': 'ln',
    'sin': 'sin', 'cos': 'cos', 'tan': 'tan',
    'asin': 'asin', 'acos': 'acos', 'atan': 'atan',
    'exp': 'exp', 'e^': 'exp', 'e ^': 'exp', 'pow10': 'pow10', '10^': 'pow10', '10 ^': 'pow10'
  };
  const FLASH_COLORS = {
    '#ffffff': '#ffffff', 'white': '#ffffff', '⚪ white': '#ffffff',
    '#ef4444': '#ef4444', 'red': '#ef4444', '🔴 red': '#ef4444',
    '#facc15': '#facc15', 'yellow': '#facc15', '🟡 yellow': '#facc15',
    '#22c55e': '#22c55e', 'green': '#22c55e', '🟢 green': '#22c55e',
    '#38bdf8': '#38bdf8', 'blue': '#38bdf8', '🔵 blue': '#38bdf8',
    '#a855f7': '#a855f7', 'purple': '#a855f7', '🟣 purple': '#a855f7'
  };

  const RESERVED = new Set(['if', 'else', 'while', 'for', 'do', 'let', 'const', 'var', 'function', 'return', 'break',
    'continue', 'class', 'new', 'this', 'super', 'import', 'export', 'default', 'switch', 'case', 'try', 'catch',
    'finally', 'throw', 'typeof', 'void', 'delete', 'in', 'of', 'instanceof', 'with', 'yield', 'async', 'await',
    'static', 'true', 'false', 'null', 'undefined', 'NaN', 'Infinity', 'getVar', 'setVar', 'changeVar',
    'Math', 'Number', 'String', 'Boolean', 'Array', 'Object', 'JSON', 'console', 'window', 'document', 'globalThis']);

  function isValidVarIdent(name) {
    return /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(name) && !RESERVED.has(name);
  }
  function quote(s) { return JSON.stringify(String(s === undefined || s === null ? '' : s)); }
  function isNumText(s) { return /^-?(?:\d+\.?\d*|\.\d+)$/.test(s) && isFinite(Number(s)); }
  function defaultVal(kind) { return kind === 'boolean' ? 'false' : (kind === 'number' ? '0' : ''); }

  // ============================================================================
  // Blocks -> JavaScript
  // ============================================================================
  function makeGenCtx(project) {
    const ctx = { varNames: {}, listNames: {}, spriteNames: {}, animNames: {} };
    (project.variables || []).forEach(v => { ctx.varNames[v.id] = v.name; });
    (project.lists || []).forEach(l => { ctx.listNames[l.id] = l.name; });
    (project.sprites || []).forEach(s => { ctx.spriteNames[s.id] = s.name; });
    (project.animations || []).forEach(a => { if (a && a.id) ctx.animNames[a.id] = a.name; });
    return ctx;
  }

  function inp(b, name) { return (b && b.inputs && b.inputs[name]) || {}; }
  function inpBlock(b, name) { const i = inp(b, name); return i.block || null; }

  function litCode(idef, value) {
    const kind = (idef && idef.kind) || 'text';
    let v = value === undefined || value === null ? '' : String(value);
    if (v === '' && idef && idef.default !== undefined && kind === 'number') v = '';
    if (kind === 'number') return isNumText(v.trim()) ? v.trim() : quote(v);
    if (kind === 'boolean') { const s = v.trim().toLowerCase(); return (s === 'true' || s === '1') ? 'true' : 'false'; }
    // a plain number typed into a text input reads better unquoted (and still roundtrips to the same text)
    const t = v.trim();
    if (t && isNumText(t) && String(Number(t)) === t) return t;
    return quote(v);
  }

  function inputExpr(b, def, name, ctx) {
    const i = inp(b, name);
    if (i.block) return emitExpr(i.block, ctx);
    const idef = (def.inputs || {})[name];
    const val = i.value === undefined ? (idef && idef.default !== undefined ? idef.default : '') : i.value;
    return litCode(idef, val);
  }

  function targetName(value, ctx) {
    if (value === '_edge') return 'edge';
    if (value === '_mouse_') return 'mouse-pointer';
    if (value === '_myself_') return 'myself';
    return ctx.spriteNames[value] !== undefined ? ctx.spriteNames[value] : String(value === undefined || value === null ? '' : value);
  }

  function fieldArg(def, name, value, ctx) {
    const fdef = (def.fields || {})[name] || {};
    if (fdef.kind === 'color') return quote(String(value || Blocks.PALETTE_DEFAULT));
    switch (fdef.from) {
      case 'messages': case 'keys': case 'sounds': case 'effects': case 'stop': case 'animmodes':
        return quote(value === undefined || value === null ? '' : value);
      case 'currenttime': {
        const label = CURRENT_TIME_LABELS[value];
        return quote(label !== undefined ? label : (value === undefined || value === null ? '' : value));
      }
      case 'animations': return quote(ctx.animNames[value] !== undefined ? ctx.animNames[value] : String(value === undefined || value === null ? '' : value));
      case 'touching': case 'otherSprites': case 'clones':
        return quote(targetName(value, ctx));
      case 'costumes': return quote(value === '__next__' ? 'next costume' : String(value === undefined || value === null ? '' : value));
      case 'backdrops': return quote(String(value === undefined || value === null ? '' : value));
      case 'slots': { const n = parseInt(value, 10); return String(isFinite(n) ? n : 1); }
      case 'variables': return quote(ctx.varNames[value] !== undefined ? ctx.varNames[value] : String(value || ''));
      case 'lists': return quote(ctx.listNames[value] !== undefined ? ctx.listNames[value] : String(value || ''));
      default: return quote(value === undefined || value === null ? '' : value);
    }
  }

  function templateArgs(def, b, ctx) {
    const out = [];
    Blocks.parseTemplate(def).forEach(t => {
      if (t.t === 'text') return;
      if (t.t === 'input') out.push(inputExpr(b, def, t.v, ctx));
      else out.push(fieldArg(def, t.v, (b.fields || {})[t.v], ctx));
    });
    return out;
  }

  function listNameArg(b, ctx) {
    const id = (b.fields || {}).LIST;
    return quote(ctx.listNames[id] !== undefined ? ctx.listNames[id] : String(id || ''));
  }

  function varIdentName(b, ctx) {
    const id = (b.fields || {}).VAR;
    const name = ctx.varNames[id] !== undefined ? ctx.varNames[id] : String(id || '');
    return isValidVarIdent(name) ? name : null;
  }

  function blockPrec(b) {
    if (!b) return 99;
    if (INFIX[b.type]) return INFIX[b.type].prec;
    if (b.type === 'operator_not') {
      const inner = inpBlock(b, 'COND');
      if (inner && inner.type === 'operator_equals') return 3;
      if (inner && (inner.type === 'operator_lt' || inner.type === 'operator_gt')) return 4;
      return 8;
    }
    return 99;
  }

  function childExpr(b, ctx, parentPrec, side, rightAssoc) {
    const s = emitExpr(b, ctx);
    const p = blockPrec(b);
    const need = rightAssoc ? (side === 'left' ? p <= parentPrec : p < parentPrec) : (side === 'left' ? p < parentPrec : p <= parentPrec);
    return need ? '(' + s + ')' : s;
  }

  /** One operand of an infix operator: nested blocks are parenthesised by precedence, literals are printed directly. */
  function infixSide(block, name, ctx, prec, side, rightAssoc) {
    const inner = inpBlock(block, name);
    if (!inner) return inputExpr(block, DEFS[block.type] || {}, name, ctx);
    const s = emitExpr(inner, ctx);
    const p = blockPrec(inner);
    const need = rightAssoc ? (side === 'left' ? p <= prec : p < prec) : (side === 'left' ? p < prec : p <= prec);
    return need ? '(' + s + ')' : s;
  }

  function emitExpr(b, ctx) {
    if (!b || typeof b !== 'object') return '0';
    const def = DEFS[b.type];
    if (!def) return '0';
    if (INFIX[b.type]) {
      const info = INFIX[b.type];
      return infixSide(b, 'A', ctx, info.prec, 'left', !!info.right) + ' ' + info.op + ' ' + infixSide(b, 'B', ctx, info.prec, 'right', !!info.right);
    }
    if (b.type === 'operator_not') {
      const inner = inpBlock(b, 'COND');
      if (inner && (inner.type === 'operator_gt' || inner.type === 'operator_lt' || inner.type === 'operator_equals')) {
        const prec = inner.type === 'operator_equals' ? 3 : 4;
        const opText = inner.type === 'operator_gt' ? ' <= ' : (inner.type === 'operator_lt' ? ' >= ' : ' != ');
        return infixSide(inner, 'A', ctx, prec, 'left') + opText + infixSide(inner, 'B', ctx, prec, 'right');
      }
      if (inner) {
        let s = emitExpr(inner, ctx);
        if (blockPrec(inner) < 8) s = '(' + s + ')';
        return '!' + s;
      }
      const v = String(inp(b, 'COND').value === undefined ? 'false' : inp(b, 'COND').value).trim().toLowerCase();
      return '!' + ((v === 'true' || v === '1') ? 'true' : 'false');
    }
    if (b.type === 'variables_get') {
      const id = (b.fields || {}).VAR;
      const name = ctx.varNames[id] !== undefined ? ctx.varNames[id] : String(id || '');
      return isValidVarIdent(name) ? name : 'getVar(' + quote(name) + ')';
    }
    if (LIST_SPEC[b.type]) {
      const args = [listNameArg(b, ctx)];
      LIST_SPEC[b.type].forEach(s => { if (s.k === 'i') args.push(inputExpr(b, def, s.n, ctx)); });
      return NAMES[b.type] + '(' + args.join(', ') + ')';
    }
    return NAMES[b.type] + '(' + templateArgs(def, b, ctx).join(', ') + ')';
  }

  function condFromInput(b, name, ctx) {
    const inner = inpBlock(b, name);
    if (inner) return emitExpr(inner, ctx);
    const v = String(inp(b, name).value === undefined ? 'false' : inp(b, name).value).trim().toLowerCase();
    return (v === 'true' || v === '1') ? 'true' : 'false';
  }

  function emitIf(b, ind, ctx, lines) {
    const sp = '  '.repeat(ind);
    lines.push(sp + 'if (' + condFromInput(b, 'COND', ctx) + ') {');
    emitBlock(b.body || [], ind + 1, ctx, lines);
    let elseArr = b.type === 'control_if_else' ? (Array.isArray(b.else) ? b.else : []) : null;
    if (elseArr === null) { lines.push(sp + '}'); return; }
    while (elseArr.length === 1 && elseArr[0] && (elseArr[0].type === 'control_if' || elseArr[0].type === 'control_if_else')) {
      const nxt = elseArr[0];
      lines.push(sp + '} else if (' + condFromInput(nxt, 'COND', ctx) + ') {');
      emitBlock(nxt.body || [], ind + 1, ctx, lines);
      elseArr = nxt.type === 'control_if_else' ? (Array.isArray(nxt.else) ? nxt.else : []) : null;
      if (elseArr === null) { lines.push(sp + '}'); return; }
    }
    if (elseArr.length) {
      lines.push(sp + '} else {');
      emitBlock(elseArr, ind + 1, ctx, lines);
      lines.push(sp + '}');
    } else {
      lines.push(sp + '}');
    }
  }

  function emitStatement(b, ind, ctx, lines) {
    const sp = '  '.repeat(ind);
    if (!b || typeof b !== 'object') return;
    const def = DEFS[b.type];
    if (!def) { lines.push(sp + '// (unknown block: ' + String(b.type) + ')'); return; }
    switch (b.type) {
      case 'control_if': case 'control_if_else':
        emitIf(b, ind, ctx, lines); return;
      case 'control_repeat':
        lines.push(sp + 'repeat(' + inputExpr(b, def, 'TIMES', ctx) + ', () => {');
        emitBlock(b.body || [], ind + 1, ctx, lines);
        lines.push(sp + '});');
        return;
      case 'control_forever':
        lines.push(sp + 'forever(() => {');
        emitBlock(b.body || [], ind + 1, ctx, lines);
        lines.push(sp + '});');
        return;
      case 'control_warp':
        lines.push(sp + 'runWithoutScreenRefresh(() => {');
        emitBlock(b.body || [], ind + 1, ctx, lines);
        lines.push(sp + '});');
        return;
      case 'control_wait_until':
        lines.push(sp + 'waitUntil(() => ' + condFromInput(b, 'COND', ctx) + ');');
        return;
      case 'control_repeat_until': {
        const cond = inpBlock(b, 'COND');
        // "repeat until (not cond)" is the same as "while (cond)" — only use while when it roundtrips exactly.
        if (cond && cond.type === 'operator_not' && inpBlock(cond, 'COND')) {
          lines.push(sp + 'while (' + emitExpr(inpBlock(cond, 'COND'), ctx) + ') {');
          emitBlock(b.body || [], ind + 1, ctx, lines);
          lines.push(sp + '}');
          return;
        }
        lines.push(sp + 'repeatUntil(() => ' + condFromInput(b, 'COND', ctx) + ', () => {');
        emitBlock(b.body || [], ind + 1, ctx, lines);
        lines.push(sp + '});');
        return;
      }
      case 'variables_set': {
        const ident = varIdentName(b, ctx);
        const val = inputExpr(b, def, 'VALUE', ctx);
        if (ident) lines.push(sp + ident + ' = ' + val + ';');
        else lines.push(sp + 'setVar(' + quote((b.fields || {}).VAR !== undefined ? (ctx.varNames[b.fields.VAR] !== undefined ? ctx.varNames[b.fields.VAR] : b.fields.VAR) : '') + ', ' + val + ');');
        return;
      }
      case 'variables_change': {
        const ident = varIdentName(b, ctx);
        const val = inputExpr(b, def, 'VALUE', ctx);
        if (ident) lines.push(sp + ident + ' += ' + val + ';');
        else {
          const id = (b.fields || {}).VAR;
          const name = ctx.varNames[id] !== undefined ? ctx.varNames[id] : String(id || '');
          lines.push(sp + 'changeVar(' + quote(name) + ', ' + val + ');');
        }
        return;
      }
      case 'variables_get':
        lines.push(sp + '// (a variable block alone does nothing)');
        return;
    }
    if (LIST_SPEC[b.type]) {
      const args = [listNameArg(b, ctx)];
      LIST_SPEC[b.type].forEach(s => { if (s.k === 'i') args.push(inputExpr(b, def, s.n, ctx)); });
      lines.push(sp + NAMES[b.type] + '(' + args.join(', ') + ');');
      return;
    }
    if (def.shape === 'reporter' || def.shape === 'boolean') {
      lines.push(sp + '// (' + NAMES[b.type] + ' returns a value — drag it into a block input)');
      return;
    }
    lines.push(sp + NAMES[b.type] + '(' + templateArgs(def, b, ctx).join(', ') + ');');
  }

  function emitBlock(blocks, ind, ctx, lines) {
    (blocks || []).forEach(b => emitStatement(b, ind, ctx, lines));
  }

  function splitScripts(scripts) {
    const out = [];
    (scripts || []).forEach(sc => {
      if (!Array.isArray(sc)) return;
      let cur = null;
      sc.forEach(b => {
        if (!b || typeof b !== 'object') return;
        if (HATS[b.type]) { cur = [b]; out.push(cur); return; }
        if (!cur) { cur = []; out.push(cur); }
        cur.push(b);
      });
    });
    return out;
  }

  function emitScript(sc, ctx, lines) {
    const first = sc[0];
    let hat = first, rest = sc.slice(1);
    if (!first || !HATS[first.type]) {
      lines.push('// (this script had no event block — treated as "when flag clicked")');
      hat = { type: 'events_whenflagclicked', inputs: {}, fields: {} };
      rest = sc;
    }
    const def = DEFS[hat.type];
    const args = templateArgs(def, hat, ctx);
    const prefix = NAMES[hat.type] + '(' + (args.length ? args.join(', ') + ', ' : '');
    if (!rest.length) { lines.push(prefix + '() => {});'); return; }
    lines.push(prefix + '() => {');
    emitBlock(rest, 1, ctx, lines);
    lines.push('});');
  }

  function toJS(project, spriteId) {
    if (!project || typeof project !== 'object') return '';
    const sprites = Array.isArray(project.sprites) ? project.sprites : [];
    const sprite = sprites.find(s => s.id === spriteId) || sprites[0];
    if (!sprite) return '';
    const ctx = makeGenCtx(project);
    const lines = [];
    const scripts = splitScripts(sprite.scripts);
    scripts.forEach((sc, i) => {
      if (i > 0) lines.push('');
      emitScript(sc, ctx, lines);
    });
    return lines.length ? lines.join('\n') + '\n' : '';
  }

  // ============================================================================
  // Tokenizer
  // ============================================================================
  function jsErr(message, line, col) {
    const e = new Error('Line ' + line + ', col ' + col + ': ' + message);
    e.line = line; e.col = col; e.code = 'js';
    return e;
  }

  function tokenize(src) {
    const toks = [];
    let i = 0, line = 1, col = 1;
    const n = src.length;
    function adv(k) { for (let j = 0; j < k; j++) { if (src[i] === '\n') { line++; col = 1; } else col++; i++; } }
    while (i < n) {
      const ch = src[i];
      if (ch === '\n' || ch === ' ' || ch === '\t' || ch === '\r' || ch === '\u00a0' || ch === '\ufeff') { adv(1); continue; }
      if (ch === '/' && src[i + 1] === '/') { while (i < n && src[i] !== '\n') adv(1); continue; }
      if (ch === '/' && src[i + 1] === '*') {
        const l = line, c = col; adv(2); let closed = false;
        while (i < n) { if (src[i] === '*' && src[i + 1] === '/') { adv(2); closed = true; break; } adv(1); }
        if (!closed) throw jsErr('This /* comment is never closed (add */)', l, c);
        continue;
      }
      if (ch === '`') throw jsErr('Template strings (`...`) are not supported — use "text" and join(a, b)', line, col);
      const l = line, c = col;
      if (ch === '"' || ch === "'") {
        const q = ch; adv(1); let out = ''; let closed = false;
        while (i < n) {
          const d = src[i];
          if (d === '\n') throw jsErr('This text is missing its closing ' + q, l, c);
          if (d === q) { adv(1); closed = true; break; }
          if (d === '\\') {
            const e = src[i + 1];
            if (e === undefined) break;
            const map = { n: '\n', t: '\t', r: '\r', b: '\b', f: '\f', v: '\v', '0': '\0', '\\': '\\', '"': '"', "'": "'", '/': '/' };
            if (map[e] !== undefined) { out += map[e]; adv(2); continue; }
            if (e === 'u' && /^[0-9a-fA-F]{4}$/.test(src.substr(i + 2, 4))) { out += String.fromCharCode(parseInt(src.substr(i + 2, 4), 16)); adv(6); continue; }
            if (e === 'x' && /^[0-9a-fA-F]{2}$/.test(src.substr(i + 2, 2))) { out += String.fromCharCode(parseInt(src.substr(i + 2, 2), 16)); adv(4); continue; }
            out += e; adv(2); continue;
          }
          out += d; adv(1);
        }
        if (!closed) throw jsErr('This text is missing its closing ' + q, l, c);
        toks.push({ type: 'str', value: out, line: l, col: c });
        continue;
      }
      if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(src[i + 1] || ''))) {
        const m = /^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/.exec(src.slice(i));
        toks.push({ type: 'num', value: m[0], line: l, col: c });
        adv(m[0].length);
        if (/[A-Za-z_$]/.test(src[i] || '')) throw jsErr('Unexpected text right after the number ' + m[0], line, col);
        continue;
      }
      if (/[A-Za-z_$]/.test(ch)) {
        const m = /^[A-Za-z_$][A-Za-z0-9_$]*/.exec(src.slice(i));
        toks.push({ type: 'ident', value: m[0], line: l, col: c });
        adv(m[0].length);
        continue;
      }
      const three = src.substr(i, 3), two = src.substr(i, 2);
      if (three === '===' || three === '!==' || three === '**=' || three === '...' || three === '&&=' || three === '||=' || three === '<<=' || three === '>>=') {
        toks.push({ type: 'op', value: three, line: l, col: c }); adv(3); continue;
      }
      if (['=>', '==', '!=', '<=', '>=', '&&', '||', '**', '+=', '-=', '++', '--', '<<', '>>', '??', '?.', '&=', '|=', '^='].indexOf(two) !== -1) {
        toks.push({ type: 'op', value: two, line: l, col: c }); adv(2); continue;
      }
      if ('+-*/%<>=!&|(){}[],;.:?~^'.indexOf(ch) !== -1) {
        toks.push({ type: 'op', value: ch, line: l, col: c }); adv(1); continue;
      }
      throw jsErr('Unexpected character "' + ch + '"', l, c);
    }
    toks.push({ type: 'eof', value: '', line: line, col: col });
    return toks;
  }

  // ============================================================================
  // Parser: JavaScript -> blocks
  // ============================================================================
  function Parser(toks, project, sprite) {
    this.toks = toks;
    this.i = 0;
    this.project = project;
    this.sprite = sprite;
    this.seq = 0;
    this.blockCount = 0;
    this.depth = 0;
    this.stmtDepth = 0;
    this.addedVars = [];
    this.addedLists = [];
    this.addedMsgs = [];
    this.addedAnims = [];
    this.warnings = [];
    this.idPrefix = 'jb' + Math.random().toString(36).slice(2, 6);
  }

  Parser.prototype.cur = function () { return this.toks[this.i]; };
  Parser.prototype.peek = function (k) { return this.toks[Math.min(this.i + (k || 0), this.toks.length - 1)]; };
  Parser.prototype.next = function () { const t = this.toks[this.i]; if (this.i < this.toks.length - 1) this.i++; return t; };
  Parser.prototype.at = function (v) { const t = this.cur(); return t.type !== 'str' && t.value === v; };
  Parser.prototype.eat = function (v) { if (this.at(v)) { this.next(); return true; } return false; };
  Parser.prototype.describe = function (t) {
    t = t || this.cur();
    if (t.type === 'eof') return 'end of code';
    if (t.type === 'str') return 'text "' + t.value + '"';
    return '"' + t.value + '"';
  };
  Parser.prototype.err = function (msg, tok) {
    tok = tok || this.cur();
    throw jsErr(msg, tok.line, tok.col);
  };
  Parser.prototype.expect = function (v, what) {
    if (!this.at(v)) this.err('Expected ' + (what || '"' + v + '"') + ' but found ' + this.describe());
    return this.next();
  };
  Parser.prototype.nextId = function () { this.seq++; return this.idPrefix + '_' + this.seq; };

  Parser.prototype.newEntityId = function (prefix) {
    const taken = new Set();
    (this.project.variables || []).forEach(v => taken.add(v.id));
    (this.project.lists || []).forEach(l => taken.add(l.id));
    (this.project.animations || []).forEach(a => taken.add(a.id));
    this.addedVars.forEach(v => taken.add(v.id));
    this.addedLists.forEach(l => taken.add(l.id));
    this.addedAnims.forEach(a => taken.add(a.id));
    let id;
    do { id = prefix + Math.random().toString(36).slice(2, 10); } while (taken.has(id));
    return id;
  };

  Parser.prototype.ensureVar = function (raw) {
    const name = String(raw === undefined || raw === null ? '' : raw).trim().slice(0, 40) || 'var';
    const key = name.toLowerCase();
    const all = (this.project.variables || []).concat(this.addedVars);
    const ex = all.find(v => String(v.name).toLowerCase() === key);
    if (ex) return ex;
    const v = { id: this.newEntityId('v'), name: name, value: 0 };
    this.addedVars.push(v);
    this.warnings.push('Created variable "' + name + '"');
    return v;
  };
  Parser.prototype.ensureMsg = function (raw) {
    const name = String(raw === undefined || raw === null ? '' : raw).trim().slice(0, 40) || 'message1';
    const key = name.toLowerCase();
    const all = (Array.isArray(this.project.broadcasts) ? this.project.broadcasts : []).concat(this.addedMsgs);
    const ex = all.find(m => String(m).toLowerCase() === key);
    if (ex) return ex;
    this.addedMsgs.push(name);
    this.warnings.push('Created message "' + name + '"');
    return name;
  };
  Parser.prototype.ensureList = function (raw) {
    const name = String(raw === undefined || raw === null ? '' : raw).trim().slice(0, 40) || 'list';
    const key = name.toLowerCase();
    const all = (this.project.lists || []).concat(this.addedLists);
    const ex = all.find(l => String(l.name).toLowerCase() === key);
    if (ex) return ex;
    const l = { id: this.newEntityId('l'), name: name, items: [] };
    this.addedLists.push(l);
    this.warnings.push('Created list "' + name + '"');
    return l;
  };
  Parser.prototype.ensureAnim = function (raw) {
    const name = String(raw === undefined || raw === null ? '' : raw).trim().slice(0, 30) || 'walk';
    const key = name.toLowerCase();
    const all = (this.project.animations || []).concat(this.addedAnims);
    const ex = all.find(a => String(a.name).toLowerCase() === key || String(a.id).toLowerCase() === key);
    if (ex) return ex;
    const a = { id: this.newEntityId('a'), name: name, fps: 8, loop: true, frames: ['😀', '😃', '😄'] };
    this.addedAnims.push(a);
    this.warnings.push('Created animation "' + name + '" — edit its frames in the 🎬 Animation tab');
    return a;
  };

  Parser.prototype.newBlock = function (type) {
    const def = DEFS[type];
    if (!def) this.err('Unknown block "' + type + '"');
    this.blockCount++;
    if (this.blockCount > MAX_BLOCKS) this.err('Too much code — the limit is ' + MAX_BLOCKS + ' blocks');
    const b = { id: this.nextId(), type: type, inputs: {}, fields: {} };
    if (def.inputs) {
      Object.keys(def.inputs).forEach(k => {
        const idef = def.inputs[k];
        b.inputs[k] = { value: idef.default === undefined ? '' : String(idef.default), block: null };
      });
    }
    if (def.fields) {
      Object.keys(def.fields).forEach(k => {
        const fdef = def.fields[k];
        let val = '';
        if (fdef.kind === 'color') val = fdef.default || Blocks.PALETTE_DEFAULT;
        else {
          const opts = Blocks.fieldOptions(fdef, this.project, this.sprite);
          val = opts.length ? opts[0].v : '';
          if (fdef.default !== undefined && opts.some(o => String(o.v) === String(fdef.default))) val = fdef.default;
        }
        b.fields[k] = val;
      });
    }
    if (def.body) def.body.forEach(m => { b[m] = []; });
    return b;
  };

  Parser.prototype.lit = function (type, value) { return { lit: { type: type, value: String(value) } }; };

  Parser.prototype.toInput = function (val, kind) {
    if (val && val.block) return { value: defaultVal(kind), block: val.block };
    if (val && val.lit) return { value: val.lit.value, block: null };
    return { value: defaultVal(kind), block: null };
  };

  Parser.prototype.literalText = function (val, tok, what) {
    if (!val || !val.lit) this.err(what || 'Expected a quoted text value like "space"', tok);
    return String(val.lit.value).trim();
  };

  Parser.prototype.resolveKey = function (raw, tok) {
    let k = raw.trim().toLowerCase();
    if (KEY_ALIASES[k]) k = KEY_ALIASES[k];
    if (Blocks.KEYS.indexOf(k) === -1) {
      this.err('Unknown key "' + raw + '". Use "space", "up arrow", "down arrow", "left arrow", "right arrow", "enter", "any", or a letter a–z', tok);
    }
    return k;
  };

  Parser.prototype.findSprite = function (raw) {
    const key = raw.trim().toLowerCase();
    return (this.project.sprites || []).find(s => String(s.name).toLowerCase() === key || String(s.id).toLowerCase() === key) || null;
  };

  Parser.prototype.resolveTouchTarget = function (raw, tok, fn) {
    const k = raw.trim().toLowerCase();
    if (k === 'edge' || k === '_edge') return '_edge';
    if (k === 'mouse-pointer' || k === 'mouse pointer' || k === 'mouse' || k === '_mouse_') return '_mouse_';
    const sp = this.findSprite(raw);
    if (sp && sp.id !== this.sprite.id) return sp.id;
    if (sp && sp.id === this.sprite.id) this.err('A sprite cannot touch itself — use another sprite, "edge" or "mouse-pointer"', tok);
    this.err('Unknown sprite "' + raw + '" in ' + fn + '. Use another sprite\'s name, "edge" or "mouse-pointer"', tok);
  };

  Parser.prototype.resolveSpriteTarget = function (raw, dflt, dfltNames, tok, fn) {
    const k = raw.trim().toLowerCase();
    if (dfltNames.indexOf(k) !== -1 || k === dflt.toLowerCase()) return dflt;
    const sp = this.findSprite(raw);
    if (sp && sp.id !== this.sprite.id) return sp.id;
    if (sp && sp.id === this.sprite.id) this.err('A sprite cannot target itself here — choose another sprite', tok);
    this.err('Unknown sprite "' + raw + '" in ' + fn + '. Use another sprite\'s name or "' + dfltNames[0] + '"', tok);
  };

  Parser.prototype.resolveBackdrop = function (raw, tok) {
    const v = raw.trim();
    const low = v.toLowerCase();
    for (const b of Blocks.BACKDROPS) if (b.id.toLowerCase() === low || b.name.toLowerCase() === low) return b.id;
    const assets = Array.isArray(this.project.assets) ? this.project.assets : [];
    if (v.indexOf('asset:') === 0) {
      const a = assets.find(x => 'asset:' + x.id === v);
      if (a) return v;
      this.err('Unknown backdrop "' + v + '"', tok);
    }
    const a = assets.find(x => x && x.kind === 'backdrop' && String(x.name || '').toLowerCase() === low);
    if (a) return 'asset:' + a.id;
    this.err('Unknown backdrop "' + raw + '". Use one of: ' + Blocks.BACKDROPS.map(b => b.id).join(', ') + ' (or a custom backdrop name)', tok);
  };

  Parser.prototype.fieldFromArg = function (def, name, val, tok) {
    const fdef = (def.fields || {})[name] || {};
    const fn = NAMES[def.type] || def.type;
    if (fdef.kind === 'color') {
      const raw = this.literalText(val, tok, fn + ' expects a color like "#ff4d6d"').trim();
      if (!/^#[0-9a-fA-F]{6}$/.test(raw)) this.err('Colors look like "#ff4d6d" (a # and six hex digits)', tok);
      return raw.toLowerCase();
    }
    const raw = this.literalText(val, tok, fn + ' expects ' + name + ' to be quoted text, e.g. ' + name.toLowerCase() + ': "..."').trim();
    switch (fdef.from) {
      case 'variables': return this.ensureVar(raw).id;
      case 'lists': return this.ensureList(raw).id;
      case 'animations': {
        if (!raw) this.err('Animation name cannot be empty', tok);
        let found = null;
        for (const a of (this.project.animations || [])) {
          if (String(a.name).toLowerCase() === raw.toLowerCase() || String(a.id).toLowerCase() === raw.toLowerCase()) { found = a; break; }
        }
        if (found) return found.id;
        this.err('Unknown animation "' + raw + '". Create it in the 🎬 Animation tab or pass a new name to create one', tok);
      }
      case 'animmodes': {
        const m = raw.toLowerCase();
        if (m !== 'auto' && m !== 'loop' && m !== 'once') this.err('Animation mode must be "auto", "loop" or "once"', tok);
        return m;
      }
      case 'messages':
        if (!raw) this.err('Message name cannot be empty', tok);
        return this.ensureMsg(raw);
      case 'keys': return this.resolveKey(raw, tok);
      case 'touching': return this.resolveTouchTarget(raw, tok, fn + '(...)');
      case 'otherSprites': return this.resolveSpriteTarget(raw, '_mouse_', ['mouse-pointer', 'mouse'], tok, fn);
      case 'clones': return this.resolveSpriteTarget(raw, '_myself_', ['myself'], tok, fn);
      case 'costumes':
        if (raw === 'next costume' || raw === '__next__') return '__next__';
        if (!raw) this.err('Costume cannot be empty', tok);
        return raw;
      case 'backdrops': return this.resolveBackdrop(raw, tok);
      case 'sounds': {
        const s = Blocks.SOUNDS.find(x => x.id.toLowerCase() === raw.toLowerCase() || x.name.toLowerCase() === raw.toLowerCase());
        if (!s) this.err('Unknown sound "' + raw + '". Use one of: ' + Blocks.SOUNDS.map(x => x.id).join(', '), tok);
        return s.id;
      }
      case 'effects': {
        const e = raw.toLowerCase();
        if (e !== 'ghost' && e !== 'brightness') this.err('Unknown effect "' + raw + '" — use "ghost" or "brightness"', tok);
        return e;
      }
      case 'stop': {
        const v = raw.toLowerCase();
        if (v === 'all' || v === 'this' || v === 'others') return v;
        this.err('stop(...) expects "all", "this" or "others"', tok);
      }
      case 'slots': {
        const n = Number(raw);
        if (!isFinite(n) || Math.floor(n) !== n || n < 1 || n > 6) this.err('Slot must be a number from 1 to 6', tok);
        return String(n);
      }
      case 'mathops': {
        const m = MATH_OPS[raw.toLowerCase()];
        if (!m) this.err('Unknown math function "' + raw + '". Use one of: sqrt, abs, floor, ceil, log, ln, sin, cos, tan, asin, acos, atan, exp, pow10', tok);
        return m;
      }
      case 'bitops': {
        const b = raw.toLowerCase();
        if (['and', 'or', 'xor', 'shl', 'shr'].indexOf(b) === -1) this.err('Unknown bitwise operation "' + raw + '" — use "and", "or", "xor", "shl" or "shr"', tok);
        return b;
      }
      case 'flashcolors': {
        const c = FLASH_COLORS[raw.toLowerCase()];
        if (c) return c;
        if (/^#[0-9a-fA-F]{6}$/.test(raw)) return raw.toLowerCase();
        this.err('Unknown flash color "' + raw + '" — use a hex color like "#ffffff" or white, red, yellow, green, blue, purple', tok);
      }
      case 'currenttime': {
        const m = CURRENT_TIME_KEYS[raw.toLowerCase().replace(/[\s_-]+/g, '')];
        if (!m) this.err('currentTime(...) expects "year", "month", "date", "day of week", "hour", "minute", "second" or "days since 2000"', tok);
        return m;
      }
      default: return raw;
    }
  };

  Parser.prototype.applyArg = function (block, def, spec, val, tok) {
    if (spec.k === 'i') {
      const idef = (def.inputs || {})[spec.n] || { kind: 'text' };
      block.inputs[spec.n] = this.toInput(val, idef.kind || 'text');
    } else {
      block.fields[spec.n] = this.fieldFromArg(def, spec.n, val, tok);
    }
  };

  Parser.prototype.buildStandard = function (type, args, tok, name) {
    const def = DEFS[type];
    const spec = ARGSPEC[type] || [];
    if (args.length !== spec.length) {
      this.err((name || NAMES[type]) + '(...) expects ' + spec.length + ' argument' + (spec.length === 1 ? '' : 's') + ' but got ' + args.length, tok);
    }
    const b = this.newBlock(type);
    for (let k = 0; k < spec.length; k++) {
      const a = args[k];
      if (a.kind !== 'val') this.err('Unexpected function argument in ' + (name || NAMES[type]) + '(...)', tok);
      this.applyArg(b, def, spec[k], a.val, tok);
    }
    return b;
  };

  Parser.prototype.buildListCall = function (type, args, tok) {
    const def = DEFS[type];
    const spec = LIST_SPEC[type];
    if (args.length !== spec.length) {
      this.err(NAMES[type] + '(...) expects ' + spec.length + ' argument' + (spec.length === 1 ? '' : 's') + ': the list name first, then ' + spec.slice(1).map(s => s.n.toLowerCase()).join(', '), tok);
    }
    const b = this.newBlock(type);
    for (let k = 0; k < spec.length; k++) {
      const a = args[k];
      if (a.kind !== 'val') this.err('Unexpected function argument in ' + NAMES[type] + '(...)', tok);
      if (spec[k].k === 'list') {
        const listName = this.literalText(a.val, tok, NAMES[type] + ' expects the list name as quoted text first, e.g. ' + NAMES[type] + '("items", ...)');
        if (!listName) this.err('List name cannot be empty', tok);
        b.fields.LIST = this.ensureList(listName).id;
      } else {
        this.applyArg(b, def, { k: 'i', n: spec[k].n }, a.val, tok);
      }
    }
    return b;
  };

  Parser.prototype.op2 = function (type, l, r) {
    const def = DEFS[type];
    const kind = INFIX[type].input;
    const b = this.newBlock(type);
    b.inputs.A = this.toInput(l, kind);
    b.inputs.B = this.toInput(r, kind);
    return { block: b };
  };

  Parser.prototype.makeNot = function (val) {
    const b = this.newBlock('operator_not');
    b.inputs.COND = this.toInput(val, 'boolean');
    return { block: b };
  };

  Parser.prototype.makeBinary = function (op, l, r) {
    switch (op) {
      case '+': return this.op2('operator_add', l, r);
      case '-': return this.op2('operator_subtract', l, r);
      case '*': return this.op2('operator_multiply', l, r);
      case '/': return this.op2('operator_divide', l, r);
      case '%': return this.op2('operator_mod', l, r);
      case '**': return this.op2('operator_pow', l, r);
      case '<': return this.op2('operator_lt', l, r);
      case '>': return this.op2('operator_gt', l, r);
      case '<=': return this.makeNot(this.op2('operator_gt', l, r));
      case '>=': return this.makeNot(this.op2('operator_lt', l, r));
      case '==': case '===': return this.op2('operator_equals', l, r);
      case '!=': case '!==': return this.makeNot(this.op2('operator_equals', l, r));
      case '&&': return this.op2('operator_and', l, r);
      case '||': return this.op2('operator_or', l, r);
    }
    this.err('Unknown operator "' + op + '"');
  };

  // ---- expressions -------------------------------------------------------------
  Parser.prototype.parseExpression = function () {
    this.depth++;
    if (this.depth > MAX_DEPTH) { this.depth--; this.err('Code is nested too deeply'); }
    try { return this.parseBinary(1); } finally { this.depth--; }
  };

  Parser.prototype.parseBinary = function (minPrec) {
    let left = this.parseUnary();
    for (;;) {
      const tok = this.cur();
      if (tok.type === 'eof') break;
      const info = BINOP[tok.value];
      if (!info || tok.type !== 'op' || info.prec < minPrec) break;
      this.next();
      const right = this.parseBinary(info.right ? info.prec : info.prec + 1);
      left = this.makeBinary(tok.value, left, right);
    }
    return left;
  };

  Parser.prototype.parseUnary = function () {
    const t = this.cur();
    if (t.type === 'op' && (t.value === '!' || t.value === '-' || t.value === '+')) {
      this.next();
      const operand = this.parseUnary();
      if (t.value === '+') return operand;
      if (t.value === '!') return this.makeNot(operand);
      if (operand.lit && operand.lit.type === 'num') {
        const v = operand.lit.value;
        return this.lit('num', v.charAt(0) === '-' ? v.slice(1) : '-' + v);
      }
      return this.op2('operator_subtract', this.lit('num', '0'), operand);
    }
    return this.parsePostfix();
  };

  Parser.prototype.parsePostfix = function () {
    let v = this.parsePrimary();
    for (;;) {
      const t = this.cur();
      if (t.type !== 'op') break;
      if (t.value === '.') this.err('Method calls like .push() or .length are not supported — use the listAdd / listLength / block functions', t);
      if (t.value === '[') this.err('Indexing with [ ] is not supported — use listItem("list", index) or letterOf(index, text)', t);
      if (t.value === '(') this.err('This value cannot be called like a function', t);
      break;
    }
    return v;
  };

  Parser.prototype.parsePrimary = function () {
    const t = this.cur();
    if (t.type === 'num') { this.next(); return this.lit('num', t.value); }
    if (t.type === 'str') { this.next(); return this.lit('str', t.value); }
    if (t.type === 'op') {
      if (t.value === '(') {
        this.next();
        const e = this.parseExpression();
        this.expect(')', '")" to close the ( bracket');
        return e;
      }
      if (t.value === '[') this.err('Arrays are not supported — use a list: listAdd("items", value), listItem("items", 1)', t);
      if (t.value === '{') this.err('Unexpected { — did you forget an => before the code block?', t);
      this.err('Expected a value but found ' + this.describe(t), t);
    }
    if (t.type === 'ident') {
      const name = t.value;
      if (name === 'true' || name === 'false') { this.next(); return this.lit('bool', name); }
      if (name === 'null' || name === 'undefined' || name === 'NaN' || name === 'Infinity') {
        this.err('"' + name + '" is not supported — use a number or a text value', t);
      }
      if (['function', 'class', 'new', 'async', 'await', 'typeof', 'void', 'delete', 'this', 'yield', 'for', 'while', 'if', 'else', 'let', 'const', 'var', 'return'].indexOf(name) !== -1) {
        this.err('"' + name + '" cannot be used here', t);
      }
      this.next();
      if (this.at('(')) {
        const args = this.parseArgs();
        if (name === 'getVar') {
          if (args.length !== 1 || args[0].kind !== 'val') this.err('getVar(...) expects one quoted variable name, e.g. getVar("my score")', t);
          const vname = this.literalText(args[0].val, t, 'getVar(...) expects the variable name as quoted text, e.g. getVar("my score")');
          if (!vname) this.err('Variable name cannot be empty', t);
          const b = this.newBlock('variables_get');
          b.fields.VAR = this.ensureVar(vname).id;
          return { block: b };
        }
        if (name === 'setVar' || name === 'changeVar') this.err(name + '(...) is a statement and does not return a value — write it on its own line', t);
        if (LIST_SPEC[FN[name]]) return { block: this.buildListCall(FN[name], args, t) };
        const type = FN[name];
        if (!type || !DEFS[type]) this.err('Unknown function "' + name + '". Check the spelling (function names are case-sensitive, e.g. moveSteps)', t);
        const def = DEFS[type];
        if (def.shape !== 'reporter' && def.shape !== 'boolean') this.err('"' + name + '" is not a value — use it as its own statement', t);
        return { block: this.buildStandard(type, args, t, name) };
      }
      if (RESERVED.has(name)) this.err('"' + name + '" is a reserved word — choose another variable name', t);
      const b = this.newBlock('variables_get');
      b.fields.VAR = this.ensureVar(name).id;
      return { block: b };
    }
    this.err('Expected a value but found ' + this.describe(t), t);
  };

  // Parse "( arg, arg, ... )" after a function name, allowing arrow functions as arguments.
  Parser.prototype.parseArgs = function () {
    this.expect('(', '"("');
    const args = [];
    if (this.eat(')')) return args;
    for (;;) {
      const t = this.cur();
      if (t.type === 'op' && t.value === '(' && this.peek(1).value === ')' && this.peek(2).value === '=>') {
        this.next(); this.next(); this.expect('=>');
        args.push(this.parseArrowBody());
      } else if (t.type === 'op' && t.value === '(' && this.peek(1).type === 'ident' && this.peek(2).value === ')' && this.peek(3).value === '=>') {
        this.err('Arrow functions cannot take parameters — write () => { ... }', t);
      } else if (t.type === 'ident' && this.peek(1).value === '=>') {
        this.err('Arrow functions cannot take parameters — write () => { ... }', t);
      } else {
        args.push({ kind: 'val', val: this.parseExpression() });
      }
      if (this.eat(',')) {
        if (this.at(')')) break;
        continue;
      }
      break;
    }
    this.expect(')', '")" or ","');
    return args;
  };

  Parser.prototype.parseArrowBody = function () {
    if (this.at('{')) {
      const body = this.parseBraceBlock();
      return { kind: 'arrow', body: body, hasExpr: false };
    }
    const expr = this.parseExpression();
    return { kind: 'arrow', expr: expr, hasExpr: true };
  };

  // { statement; statement; ... }   (may contain return markers for condition arrows)
  Parser.prototype.parseBraceBlock = function () {
    this.expect('{');
    this.stmtDepth++;
    if (this.stmtDepth > 60) { this.stmtDepth--; this.err('Code is nested too deeply'); }
    const out = [];
    try {
      while (!this.at('}')) {
        if (this.cur().type === 'eof') this.err('Missing } — this { code block is never closed');
        if (this.eat(';')) continue;
        if (this.at('return')) {
          const rt = this.next();
          const e = this.parseExpression();
          out.push({ __return: e, __tok: rt });
          continue;
        }
        out.push(this.parseStatement());
        while (this.eat(';')) { /* extra semicolons are fine */ }
      }
      this.expect('}');
    } finally { this.stmtDepth--; }
    return out;
  };

  Parser.prototype.stripReturns = function (list, tok) {
    const out = [];
    (list || []).forEach(b => {
      if (b && b.__return) this.err("'return' is only allowed inside waitUntil(...) or repeatUntil(...) conditions", b.__tok || tok);
      if (b) out.push(b);
    });
    return out;
  };

  Parser.prototype.arrowCode = function (arg, tok, fn) {
    if (!arg || arg.kind !== 'arrow' || arg.hasExpr) this.err(fn + '(...) expects a code body like () => { ... }', tok);
    return this.stripReturns(arg.body, tok);
  };

  Parser.prototype.arrowCond = function (arg, tok, fn) {
    if (!arg || arg.kind !== 'arrow') this.err(fn + '(...) expects a condition like () => score > 10', tok);
    if (arg.hasExpr) return arg.expr;
    if (arg.body.length === 1 && arg.body[0] && arg.body[0].__return) return arg.body[0].__return;
    this.err(fn + '(...) needs a single condition, e.g. ' + fn + '(() => score > 10)', tok);
  };

  Parser.prototype.parseBlockOrStatement = function () {
    if (this.at('{')) return this.parseBraceBlock();
    return [this.parseStatement()];
  };

  Parser.prototype.parseIf = function () {
    const t = this.next(); // if
    this.expect('(', '"(" after if');
    const cond = this.parseExpression();
    this.expect(')', '")" after the if condition');
    const thenBody = this.stripReturns(this.parseBlockOrStatement(), t);
    let elseIf = false, elseBody = null;
    while (this.at(';')) this.next(); // allow: if (x) say("a"); else say("b");
    if (this.at('else')) {
      this.next();
      if (this.at('if')) { elseIf = true; elseBody = [this.parseIf()]; }
      else elseBody = this.stripReturns(this.parseBlockOrStatement(), t);
    }
    const b = this.newBlock(elseBody ? 'control_if_else' : 'control_if');
    b.inputs.COND = this.toInput(cond, 'boolean');
    b.body = thenBody;
    if (elseBody) b.else = elseBody;
    if (elseIf) { /* already wrapped */ }
    return b;
  };

  Parser.prototype.parseWhile = function () {
    const t = this.next(); // while
    this.expect('(', '"(" after while');
    const cond = this.parseExpression();
    this.expect(')', '")" after the while condition');
    const body = this.stripReturns(this.parseBlockOrStatement(), t);
    const b = this.newBlock('control_repeat_until');
    const neg = this.makeNot(cond);
    b.inputs.COND = { value: 'false', block: neg.block };
    b.body = body;
    return b;
  };

  Parser.prototype.parseStatement = function () {
    const t = this.cur();
    if (t.type !== 'ident') this.err('Expected a statement but found ' + this.describe(t), t);
    const name = t.value;
    if (name === 'if') return this.parseIf();
    if (name === 'while') return this.parseWhile();
    if (name === 'for') this.err('for loops are not supported — use repeat(10, () => { ... }) or while (condition) { ... }', t);
    if (name === 'do') this.err('do...while loops are not supported — use while (condition) { ... }', t);
    if (name === 'function') this.err('Defining your own functions is not supported — use events like whenFlagClicked(() => { ... }) and repeat/timers instead', t);
    if (name === 'return') this.err("'return' is only allowed inside waitUntil(...) or repeatUntil(...) conditions", t);
    if (name === 'class' || name === 'new' || name === 'import' || name === 'export' || name === 'async' || name === 'await' || name === 'try' || name === 'throw') {
      this.err('"' + name + '" is not supported in Crash Engine JavaScript', t);
    }
    if (name === 'break' || name === 'continue') this.err('"' + name + '" is not supported — use if (...) { stop("this") } or a variable in the loop condition', t);
    if (name === 'let' || name === 'const' || name === 'var') return this.parseVarDecl();
    const next = this.peek(1);
    if (next.type === 'op' && next.value === '.') this.err('Method calls like .' + (this.peek(2).value || '') + '() are not supported — use the block functions, e.g. listAdd("items", value)', t);
    if (next.type === 'op' && next.value === '[') this.err('Indexing with [ ] is not supported — use listItem("list", index) or letterOf(index, text)', t);
    if (next.type === 'op' && (next.value === '=' || next.value === '+=' || next.value === '-=' || next.value === '++' || next.value === '--')) {
      return this.parseAssignment();
    }
    if (next.type === 'op' && next.value === '(') return this.parseStatementCall();
    this.err('Unexpected "' + name + '" — expected a function call like moveSteps(10) or an assignment like score = 0', t);
  };

  Parser.prototype.parseVarDecl = function () {
    const kw = this.next();
    const nt = this.cur();
    if (nt.type !== 'ident') this.err('Expected a variable name after ' + kw.value, nt);
    if (RESERVED.has(nt.value)) this.err('"' + nt.value + '" is a reserved word — choose another variable name', nt);
    this.next();
    let val;
    if (this.eat('=')) val = this.parseExpression();
    else val = this.lit('num', '0');
    const b = this.newBlock('variables_set');
    b.fields.VAR = this.ensureVar(nt.value).id;
    b.inputs.VALUE = this.toInput(val, 'text');
    return b;
  };

  Parser.prototype.parseAssignment = function () {
    const t = this.next();
    if (RESERVED.has(t.value)) this.err('"' + t.value + '" is a reserved word — choose another variable name', t);
    const op = this.next();
    if (op.value === '++' || op.value === '--') {
      const b = this.newBlock('variables_change');
      b.fields.VAR = this.ensureVar(t.value).id;
      b.inputs.VALUE = { value: op.value === '++' ? '1' : '-1', block: null };
      return b;
    }
    const rhs = this.parseExpression();
    if (op.value === '=') {
      const b = this.newBlock('variables_set');
      b.fields.VAR = this.ensureVar(t.value).id;
      b.inputs.VALUE = this.toInput(rhs, 'text');
      return b;
    }
    const b = this.newBlock('variables_change');
    b.fields.VAR = this.ensureVar(t.value).id;
    if (op.value === '+=') b.inputs.VALUE = this.toInput(rhs, 'number');
    else {
      // x -= y  ->  change x by (0 - y)
      const zero = this.lit('num', '0');
      let neg;
      if (rhs.lit && rhs.lit.type === 'num') neg = this.lit('num', rhs.lit.value.charAt(0) === '-' ? rhs.lit.value.slice(1) : '-' + rhs.lit.value);
      else neg = this.op2('operator_subtract', zero, rhs);
      b.inputs.VALUE = this.toInput(neg, 'number');
    }
    return b;
  };

  Parser.prototype.parseStatementCall = function () {
    const t = this.next();
    const name = t.value;
    const args = this.parseArgs();
    const type = FN[name];
    if (!type || !DEFS[type]) {
      const hint = name === 'print' || name === 'console' ? 'Use say("...") to show text on the sprite.'
        : (name === 'push' || name === 'add') ? 'Use listAdd("items", value).' : 'Check the spelling — function names are case-sensitive (e.g. moveSteps).';
      this.err('Unknown function "' + name + '". ' + hint, t);
    }
    const def = DEFS[type];
    if (def.shape === 'hat') this.err('"' + name + '" starts an event and must be at the top level, not inside another block', t);

    switch (type) {
      case 'control_repeat': {
        if (args.length !== 2) this.err('repeat(...) expects a number of times and a code body: repeat(10, () => { ... })', t);
        const a0 = args[0], a1 = args[1];
        if (a0.kind !== 'val') this.err('repeat(...) expects a number of times first, e.g. repeat(10, () => { ... })', t);
        const b = this.newBlock(type);
        b.inputs.TIMES = this.toInput(a0.val, 'number');
        b.body = this.arrowCode(a1, t, 'repeat');
        return b;
      }
      case 'control_forever': {
        if (args.length !== 1) this.err('forever(...) expects one code body: forever(() => { ... })', t);
        const b = this.newBlock(type);
        b.body = this.arrowCode(args[0], t, 'forever');
        return b;
      }
      case 'control_warp': {
        if (args.length !== 1) this.err('runWithoutScreenRefresh(...) expects one code body: runWithoutScreenRefresh(() => { ... })', t);
        const b = this.newBlock(type);
        b.body = this.arrowCode(args[0], t, 'runWithoutScreenRefresh');
        return b;
      }
      case 'control_wait_until': {
        if (args.length !== 1) this.err('waitUntil(...) expects one condition: waitUntil(() => score > 10)', t);
        const b = this.newBlock(type);
        b.inputs.COND = this.toInput(this.arrowCond(args[0], t, 'waitUntil'), 'boolean');
        return b;
      }
      case 'control_repeat_until': {
        if (args.length !== 2) this.err('repeatUntil(...) expects a condition and a code body: repeatUntil(() => touching("edge"), () => { ... })', t);
        const b = this.newBlock(type);
        b.inputs.COND = this.toInput(this.arrowCond(args[0], t, 'repeatUntil'), 'boolean');
        b.body = this.arrowCode(args[1], t, 'repeatUntil');
        return b;
      }
      case 'control_if': case 'control_if_else':
        this.err('Use if (condition) { ... } instead of if(...) as a function', t);
        break;
      case 'variables_set': case 'variables_change': {
        if (args.length !== 2 || args[0].kind !== 'val' || args[1].kind !== 'val') this.err(name + '(...) expects a quoted variable name and a value', t);
        const vname = this.literalText(args[0].val, t, name + '(...) expects the variable name as quoted text, e.g. ' + name + '("high score", 0)');
        if (!vname) this.err('Variable name cannot be empty', t);
        const b = this.newBlock(type === 'variables_set' ? 'variables_set' : 'variables_change');
        b.fields.VAR = this.ensureVar(vname).id;
        b.inputs.VALUE = this.toInput(args[1].val, type === 'variables_set' ? 'text' : 'number');
        return b;
      }
      case 'variables_get':
        this.err('getVar(...) returns a value — use it inside an expression, e.g. say(getVar("my score"))', t);
        break;
    }

    if (LIST_SPEC[type]) {
      if (type === 'lists_item' || type === 'lists_len' || type === 'lists_has' || type === 'lists_index') {
        this.err('"' + name + '" returns a value — use it inside an expression such as say(' + name + '(...))', t);
      }
      return this.buildListCall(type, args, t);
    }
    if (def.shape === 'reporter' || def.shape === 'boolean') {
      this.err('"' + name + '" returns a value — use it inside an expression, e.g. say(' + name + '(...))', t);
    }
    return this.buildStandard(type, args, t, name);
  };

  Parser.prototype.parseProgram = function () {
    const scripts = [];
    while (this.cur().type !== 'eof') {
      if (this.eat(';')) continue;
      const t = this.cur();
      if (t.type !== 'ident') this.err('Unexpected ' + this.describe(t) + ' — every script must start with an event like whenFlagClicked(() => { ... })', t);
      const type = FN[t.value];
      if (type && HATS[type]) {
        const nameTok = this.next();
        const args = this.parseArgs();
        const spec = ARGSPEC[type] || [];
        if (args.length !== spec.length + 1) {
          const needs = spec.map(s => s.n.toLowerCase() + ': "..."');
          this.err(nameTok.value + '(...) expects ' + (needs.length ? needs.join(', ') + ' and ' : '') + 'a code body like ' + nameTok.value + '(' + (needs.length ? needs.join(', ') + ', ' : '') + '() => { ... })', nameTok);
        }
        const last = args[args.length - 1];
        if (!last || last.kind !== 'arrow' || last.hasExpr) this.err(nameTok.value + '(...) needs a code body like ' + nameTok.value + '(' + (spec.length ? '..., ' : '') + '() => { ... })', nameTok);
        const hat = this.newBlock(type);
        for (let k = 0; k < spec.length; k++) {
          const a = args[k];
          if (a.kind !== 'val') this.err('Unexpected function argument in ' + nameTok.value + '(...)', nameTok);
          this.applyArg(hat, DEFS[type], spec[k], a.val, nameTok);
        }
        const body = this.stripReturns(last.body, nameTok);
        scripts.push([hat].concat(body));
        while (this.eat(';')) { /* optional */ }
        continue;
      }
      // Not an event: parse it (so the user gets a precise error) and then complain about the missing event.
      this.parseStatement();
      this.err('This statement is outside an event. Wrap code in an event such as whenFlagClicked(() => { ... })', t);
    }
    if (!Array.isArray(this.project.variables)) this.project.variables = [];
    if (!Array.isArray(this.project.lists)) this.project.lists = [];
    if (!Array.isArray(this.project.broadcasts)) this.project.broadcasts = [];
    if (!Array.isArray(this.project.animations)) this.project.animations = [];
    if (this.addedVars.length) this.project.variables = this.project.variables.concat(this.addedVars);
    if (this.addedLists.length) this.project.lists = this.project.lists.concat(this.addedLists);
    if (this.addedMsgs.length) this.project.broadcasts = this.project.broadcasts.concat(this.addedMsgs);
    if (this.addedAnims.length) this.project.animations = this.project.animations.concat(this.addedAnims);
    return { scripts: scripts, warnings: this.warnings.slice() };
  };

  /**
   * Compile JavaScript into blocks for one sprite.
   * Mutates `project` only by adding new variables / lists / messages / animations (never touches scripts).
   */
  function fromJS(code, project, spriteId) {
    if (!project || typeof project !== 'object') throw new Error('No project is open');
    const sprites = Array.isArray(project.sprites) ? project.sprites : [];
    const sprite = sprites.find(s => s.id === spriteId) || sprites[0];
    if (!sprite) throw new Error('No sprite is selected');
    const src = String(code === undefined || code === null ? '' : code).replace(/\r\n?/g, '\n');
    const toks = tokenize(src);
    const parser = new Parser(toks, project, sprite);
    return parser.parseProgram();
  }

  const api = { toJS: toJS, fromJS: fromJS, NAMES: NAMES, FN: FN, LIST_SPEC: LIST_SPEC };
  global.CrashCode = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
