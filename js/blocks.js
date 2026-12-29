/* Crash Engine — block language definitions.
 * Shared by the editor, the player and the built-in demo games.
 *
 * A project is plain JSON:
 *   { format, title, author, description, stage:{backdrop}, variables:[{id,name,value}],
 *     broadcasts:[name], sprites:[{ id,name,x,y,direction,size,visible,costume,scripts }] }
 * A script is an array of statement blocks: [hat, stmt, stmt, ...].
 * A block is { id, type, inputs:{ NAME:{value, block} }, fields:{ NAME:value }, body?:[], else?:[] }.
 */
(function (global) {
  'use strict';

  const CATEGORIES = [
    { id: 'motion', name: 'Motion', color: '#4C97FF', icon: '🏃' },
    { id: 'looks', name: 'Looks', color: '#9966FF', icon: '🎨' },
    { id: 'sound', name: 'Sound', color: '#CF63CF', icon: '🔊' },
    { id: 'events', name: 'Events', color: '#FFBF00', icon: '⚡' },
    { id: 'control', name: 'Control', color: '#FFAB19', icon: '🔁' },
    { id: 'sensing', name: 'Sensing', color: '#5CB1D6', icon: '👆' },
    { id: 'operators', name: 'Operators', color: '#59C059', icon: '➗' },
    { id: 'variables', name: 'Variables', color: '#FF8C1A', icon: '📦' },
    { id: 'lists', name: 'Lists', color: '#FF661A', icon: '📋' },
    { id: 'text', name: 'Text', color: '#0284C7', icon: '🔤' },
    { id: 'anim', name: 'Animation', color: '#D946EF', icon: '🎞️' },
    { id: 'pen', name: 'Pen', color: '#0FBD8C', icon: '✏️' },
    { id: 'arcade', name: 'Arcade', color: '#FF6680', icon: '🕹️' },
    { id: 'maker', name: 'Maker', color: '#10B981', icon: '🛠️' }
  ];

  // The 48 classic sprites stay first so old projects keep their defaults; the rest come from the Asset Store catalog.
  const CLASSIC_EMOJI = [
    { e: '🐱', n: 'Cat' }, { e: '🐶', n: 'Dog' }, { e: '🐸', n: 'Frog' }, { e: '🐵', n: 'Monkey' },
    { e: '🦊', n: 'Fox' }, { e: '🐼', n: 'Panda' }, { e: '🦄', n: 'Unicorn' }, { e: '🐧', n: 'Penguin' },
    { e: '🐝', n: 'Bee' }, { e: '🦋', n: 'Butterfly' }, { e: '🐙', n: 'Octopus' }, { e: '🦖', n: 'Dino' },
    { e: '🤖', n: 'Robot' }, { e: '👾', n: 'Alien' }, { e: '👻', n: 'Ghost' }, { e: '💀', n: 'Skull' },
    { e: '🧙', n: 'Wizard' }, { e: '🦸', n: 'Hero' }, { e: '🕺', n: 'Dancer' }, { e: '💃', n: 'Dancer 2' },
    { e: '🚀', n: 'Rocket' }, { e: '✈️', n: 'Plane' }, { e: '🚗', n: 'Car' }, { e: '🛸', n: 'UFO' },
    { e: '⭐', n: 'Star' }, { e: '🌟', n: 'Glow star' }, { e: '⚽', n: 'Soccer ball' }, { e: '🏀', n: 'Basketball' },
    { e: '🎈', n: 'Balloon' }, { e: '💎', n: 'Gem' }, { e: '👑', n: 'Crown' }, { e: '🔥', n: 'Fire' },
    { e: '⚡', n: 'Bolt' }, { e: '❤️', n: 'Heart' }, { e: '💣', n: 'Bomb' }, { e: '🍎', n: 'Apple' },
    { e: '🍕', n: 'Pizza' }, { e: '🍩', n: 'Donut' }, { e: '🍒', n: 'Cherries' }, { e: '🌮', n: 'Taco' },
    { e: '🌵', n: 'Cactus' }, { e: '🌸', n: 'Flower' }, { e: '🎁', n: 'Gift' }, { e: '🎯', n: 'Target' },
    { e: '🧊', n: 'Ice' }, { e: '☁️', n: 'Cloud' }, { e: '🌙', n: 'Moon' }, { e: '☀️', n: 'Sun' }
  ];
  const EMOJI_COSTUMES = (function () {
    const store = global.CrashAssets;
    if (!store || !Array.isArray(store.EMOJI) || !store.EMOJI.length) return CLASSIC_EMOJI.slice();
    const list = CLASSIC_EMOJI.slice();
    const seen = new Set(list.map(c => c.e));
    store.EMOJI.forEach(a => {
      if (a && a.emoji && !seen.has(a.emoji)) { seen.add(a.emoji); list.push({ e: a.emoji, n: a.name || 'Sprite' }); }
    });
    return list;
  })();

  const EMOJI_LIST = EMOJI_COSTUMES.map(c => c.e);

  const BACKDROPS = [
    {
      id: 'sky', name: 'Sky', css: 'linear-gradient(180deg,#7ec8ff,#e6f6ff)',
      draw(ctx, w, h) {
        const g = ctx.createLinearGradient(0, 0, 0, h);
        g.addColorStop(0, '#6fc3ff'); g.addColorStop(1, '#e9f7ff');
        ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
        for (const [x, y, s] of [[90, 85, 1], [330, 60, 0.8], [240, 150, 0.6]]) cloud(ctx, x, y, s);
      }
    },
    {
      id: 'sunset', name: 'Sunset', css: 'linear-gradient(180deg,#2b1055,#ff7b6b 62%,#ffd36e)',
      draw(ctx, w, h) {
        const g = ctx.createLinearGradient(0, 0, 0, h);
        g.addColorStop(0, '#2b1055'); g.addColorStop(0.55, '#ff7b6b'); g.addColorStop(1, '#ffd36e');
        ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#fff3c4'; ctx.beginPath(); ctx.arc(350, 250, 46, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(30,10,60,.55)'; ctx.beginPath();
        ctx.moveTo(0, h); ctx.lineTo(0, 300); ctx.lineTo(110, 250); ctx.lineTo(230, 320); ctx.lineTo(360, 270); ctx.lineTo(w, 330); ctx.lineTo(w, h); ctx.fill();
      }
    },
    {
      id: 'night', name: 'Night', css: 'linear-gradient(180deg,#0f172a,#1e293b)',
      draw(ctx, w, h) {
        const g = ctx.createLinearGradient(0, 0, 0, h);
        g.addColorStop(0, '#0b1224'); g.addColorStop(1, '#243049');
        ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
        stars(ctx, w, h, '#e2e8f0', 46);
        ctx.fillStyle = '#fef9c3'; ctx.beginPath(); ctx.arc(390, 70, 26, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#1e293b'; ctx.beginPath(); ctx.arc(380, 62, 24, 0, Math.PI * 2); ctx.fill();
      }
    },
    {
      id: 'space', name: 'Deep space', css: 'linear-gradient(180deg,#090a1f,#2a1a5e)',
      draw(ctx, w, h) {
        const g = ctx.createLinearGradient(0, 0, w, h);
        g.addColorStop(0, '#070818'); g.addColorStop(0.6, '#1a1145'); g.addColorStop(1, '#3b1c6e');
        ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
        stars(ctx, w, h, '#ffffff', 70);
        ctx.fillStyle = 'rgba(168,85,247,.28)'; ctx.beginPath(); ctx.arc(110, 260, 70, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(56,189,248,.22)'; ctx.beginPath(); ctx.arc(390, 120, 50, 0, Math.PI * 2); ctx.fill();
      }
    },
    {
      id: 'forest', name: 'Forest', css: 'linear-gradient(180deg,#134e4a,#86efac)',
      draw(ctx, w, h) {
        const g = ctx.createLinearGradient(0, 0, 0, h);
        g.addColorStop(0, '#0f766e'); g.addColorStop(1, '#a7f3d0');
        ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#065f46';
        for (const [x, r] of [[40, 70], [140, 95], [260, 80], [380, 105], [460, 75]]) {
          ctx.beginPath(); ctx.arc(x, h - 10, r, Math.PI, 0); ctx.fill();
        }
        ctx.fillStyle = '#047857'; ctx.fillRect(0, h - 34, w, 34);
      }
    },
    {
      id: 'candy', name: 'Candy', css: 'linear-gradient(135deg,#ffd1e8,#c7d2fe)',
      draw(ctx, w, h) {
        const g = ctx.createLinearGradient(0, 0, w, h);
        g.addColorStop(0, '#ffd1e8'); g.addColorStop(1, '#c7d2fe');
        ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 26; i++) {
          const x = (i * 97) % w, y = (i * 53) % h;
          ctx.fillStyle = i % 2 ? 'rgba(255,255,255,.55)' : 'rgba(244,114,182,.35)';
          ctx.beginPath(); ctx.arc(x, y, 12 + (i % 3) * 6, 0, Math.PI * 2); ctx.fill();
        }
      }
    },
    {
      id: 'white', name: 'Plain', css: '#ffffff',
      draw(ctx, w, h) { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, h); }
    }
  ];

  function cloud(ctx, x, y, s) {
    ctx.fillStyle = 'rgba(255,255,255,.9)';
    ctx.beginPath();
    ctx.arc(x, y, 22 * s, 0, Math.PI * 2);
    ctx.arc(x + 24 * s, y - 8 * s, 26 * s, 0, Math.PI * 2);
    ctx.arc(x + 52 * s, y, 20 * s, 0, Math.PI * 2);
    ctx.rect(x - 10 * s, y, 72 * s, 22 * s);
    ctx.fill();
  }

  function stars(ctx, w, h, color, count) {
    ctx.fillStyle = color;
    for (let i = 0; i < count; i++) {
      const x = (Math.sin(i * 12.9898) * 43758.5453) % 1;
      const y = (Math.sin(i * 78.233) * 12543.123) % 1;
      const px = Math.abs(x) * w, py = Math.abs(y) * h;
      const r = (i % 4 === 0) ? 1.7 : 1;
      ctx.globalAlpha = 0.35 + ((i * 37) % 60) / 100;
      ctx.beginPath(); ctx.arc(px, py, r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  const SOUNDS = [
    { id: 'pop', name: 'pop' }, { id: 'coin', name: 'coin' }, { id: 'jump', name: 'jump' },
    { id: 'laser', name: 'laser' }, { id: 'powerup', name: 'power up' }, { id: 'win', name: 'win' },
    { id: 'lose', name: 'lose' }, { id: 'hurt', name: 'hurt' }, { id: 'whoosh', name: 'whoosh' },
    { id: 'blip', name: 'blip' }
  ];

  const KEYS = ['space', 'up arrow', 'down arrow', 'left arrow', 'right arrow', 'enter', 'any',
    'a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l', 'm',
    'n', 'o', 'p', 'q', 'r', 's', 't', 'u', 'v', 'w', 'x', 'y', 'z'];

  const PALETTE_DEFAULT = '#ff4d6d';

  // ---- Block definitions -------------------------------------------------
  // shape: hat | stack | cap | reporter | boolean
  // inputs: NAME -> { kind: 'number' | 'text' | 'boolean', default }
  // fields: NAME -> { from: 'variables' | 'messages' | 'keys' | 'touching' | 'costumes' | 'sounds' | 'effects' | 'stop', allowNew?, kind?: 'color', default? }
  const DEFS = [
    // ---------------- Motion
    { type: 'motion_movesteps', cat: 'motion', shape: 'stack', text: 'move %STEPS steps', inputs: { STEPS: { kind: 'number', default: 10 } } },
    { type: 'motion_turnright', cat: 'motion', shape: 'stack', text: 'turn ↻ %DEGREES degrees', inputs: { DEGREES: { kind: 'number', default: 15 } } },
    { type: 'motion_turnleft', cat: 'motion', shape: 'stack', text: 'turn ↺ %DEGREES degrees', inputs: { DEGREES: { kind: 'number', default: 15 } } },
    { type: 'motion_gotoxy', cat: 'motion', shape: 'stack', text: 'go to x: %X y: %Y', inputs: { X: { kind: 'number', default: 0 }, Y: { kind: 'number', default: 0 } } },
    { type: 'motion_glideto', cat: 'motion', shape: 'stack', text: 'glide %SECS secs to x: %X y: %Y', inputs: { SECS: { kind: 'number', default: 1 }, X: { kind: 'number', default: 0 }, Y: { kind: 'number', default: 0 } } },
    { type: 'motion_changex', cat: 'motion', shape: 'stack', text: 'change x by %DX', inputs: { DX: { kind: 'number', default: 10 } } },
    { type: 'motion_setx', cat: 'motion', shape: 'stack', text: 'set x to %X', inputs: { X: { kind: 'number', default: 0 } } },
    { type: 'motion_changey', cat: 'motion', shape: 'stack', text: 'change y by %DY', inputs: { DY: { kind: 'number', default: 10 } } },
    { type: 'motion_sety', cat: 'motion', shape: 'stack', text: 'set y to %Y', inputs: { Y: { kind: 'number', default: 0 } } },
    { type: 'motion_pointindirection', cat: 'motion', shape: 'stack', text: 'point in direction %DIRECTION', inputs: { DIRECTION: { kind: 'number', default: 90 } } },
    { type: 'motion_ifonedgebounce', cat: 'motion', shape: 'stack', text: 'if on edge, bounce' },
    { type: 'motion_pointtowardsxy', cat: 'motion', shape: 'stack', text: 'point towards x: %X y: %Y', inputs: { X: { kind: 'number', default: 0 }, Y: { kind: 'number', default: 0 } } },
    { type: 'motion_xposition', cat: 'motion', shape: 'reporter', text: 'x position' },
    { type: 'motion_yposition', cat: 'motion', shape: 'reporter', text: 'y position' },
    { type: 'motion_direction', cat: 'motion', shape: 'reporter', text: 'direction' },

    // ---------------- Looks
    { type: 'looks_say', cat: 'looks', shape: 'stack', text: 'say %MESSAGE', inputs: { MESSAGE: { kind: 'text', default: 'Hello!' } } },
    { type: 'looks_sayfor', cat: 'looks', shape: 'stack', text: 'say %MESSAGE for %SECS seconds', inputs: { MESSAGE: { kind: 'text', default: 'Hello!' }, SECS: { kind: 'number', default: 2 } } },
    { type: 'looks_think', cat: 'looks', shape: 'stack', text: 'think %MESSAGE', inputs: { MESSAGE: { kind: 'text', default: 'Hmm...' } } },
    { type: 'looks_thinkfor', cat: 'looks', shape: 'stack', text: 'think %MESSAGE for %SECS seconds', inputs: { MESSAGE: { kind: 'text', default: 'Hmm...' }, SECS: { kind: 'number', default: 2 } } },
    { type: 'looks_switchcostume', cat: 'looks', shape: 'stack', text: 'switch costume to [COSTUME]', fields: { COSTUME: { from: 'costumes' } } },
    { type: 'looks_nextcostume', cat: 'looks', shape: 'stack', text: 'next costume' },
    { type: 'looks_switchbackdrop', cat: 'looks', shape: 'stack', text: 'switch backdrop to [BACKDROP]', fields: { BACKDROP: { from: 'backdrops' } } },
    { type: 'looks_nextbackdrop', cat: 'looks', shape: 'stack', text: 'next backdrop' },
    { type: 'looks_setsize', cat: 'looks', shape: 'stack', text: 'set size to %SIZE %', inputs: { SIZE: { kind: 'number', default: 100 } } },
    { type: 'looks_changesize', cat: 'looks', shape: 'stack', text: 'change size by %CHANGE', inputs: { CHANGE: { kind: 'number', default: 10 } } },
    { type: 'looks_show', cat: 'looks', shape: 'stack', text: 'show' },
    { type: 'looks_hide', cat: 'looks', shape: 'stack', text: 'hide' },
    { type: 'looks_seteffect', cat: 'looks', shape: 'stack', text: 'set [EFFECT] effect to %VALUE', inputs: { VALUE: { kind: 'number', default: 0 } }, fields: { EFFECT: { from: 'effects' } } },
    { type: 'looks_changeeffect', cat: 'looks', shape: 'stack', text: 'change [EFFECT] effect by %VALUE', inputs: { VALUE: { kind: 'number', default: 25 } }, fields: { EFFECT: { from: 'effects' } } },
    { type: 'looks_cleareffects', cat: 'looks', shape: 'stack', text: 'clear graphic effects' },
    { type: 'looks_front', cat: 'looks', shape: 'stack', text: 'go to front layer' },
    { type: 'looks_back', cat: 'looks', shape: 'stack', text: 'go to back layer' },
    { type: 'looks_goforward', cat: 'looks', shape: 'stack', text: 'go forward %NUM layers', inputs: { NUM: { kind: 'number', default: 1 } } },
    { type: 'looks_gobackward', cat: 'looks', shape: 'stack', text: 'go backward %NUM layers', inputs: { NUM: { kind: 'number', default: 1 } } },
    { type: 'looks_costumenumber', cat: 'looks', shape: 'reporter', text: 'costume number' },
    { type: 'looks_costumename', cat: 'looks', shape: 'reporter', text: 'costume name' },
    { type: 'looks_backdropnumber', cat: 'looks', shape: 'reporter', text: 'backdrop number' },
    { type: 'looks_backdropname', cat: 'looks', shape: 'reporter', text: 'backdrop name' },
    { type: 'looks_size', cat: 'looks', shape: 'reporter', text: 'size %' },
    { type: 'looks_fadeout', cat: 'looks', shape: 'stack', text: 'fade out over %SECS seconds', inputs: { SECS: { kind: 'number', default: 0.5 } } },
    { type: 'looks_fadein', cat: 'looks', shape: 'stack', text: 'fade in over %SECS seconds', inputs: { SECS: { kind: 'number', default: 0.5 } } },
    { type: 'looks_fade', cat: 'looks', shape: 'reporter', text: 'fade darkness %' },

    // ---------------- Sound
    { type: 'sound_play', cat: 'sound', shape: 'stack', text: 'start sound [SOUND]', fields: { SOUND: { from: 'sounds' } } },
    { type: 'sound_stopallsounds', cat: 'sound', shape: 'stack', text: 'stop all sounds' },
    { type: 'sound_playnote', cat: 'sound', shape: 'stack', text: 'play note %NOTE for %BEATS beats', inputs: { NOTE: { kind: 'number', default: 60 }, BEATS: { kind: 'number', default: 0.5 } } },
    { type: 'sound_setvolume', cat: 'sound', shape: 'stack', text: 'set volume to %VOLUME %', inputs: { VOLUME: { kind: 'number', default: 100 } } },
    { type: 'sound_changevolume', cat: 'sound', shape: 'stack', text: 'change volume by %DELTA', inputs: { DELTA: { kind: 'number', default: -10 } } },
    { type: 'sound_volume', cat: 'sound', shape: 'reporter', text: 'volume %' },
    { type: 'sound_playwait', cat: 'sound', shape: 'stack', text: 'start sound [SOUND] until done', fields: { SOUND: { from: 'sounds', default: 'pop' } } },
    { type: 'sound_settempo', cat: 'sound', shape: 'stack', text: 'set tempo to %BPM BPM', inputs: { BPM: { kind: 'number', default: 120 } } },
    { type: 'sound_tempo', cat: 'sound', shape: 'reporter', text: 'tempo (BPM)' },
    { type: 'sound_playnotewait', cat: 'sound', shape: 'stack', text: 'play note %NOTE for %BEATS beats and wait', inputs: { NOTE: { kind: 'number', default: 60 }, BEATS: { kind: 'number', default: 0.5 } } },

    // ---------------- Events
    { type: 'events_whenflagclicked', cat: 'events', shape: 'hat', text: 'when 🏁 clicked' },
    { type: 'events_whenkeypressed', cat: 'events', shape: 'hat', text: 'when [KEY] key pressed', fields: { KEY: { from: 'keys' } } },
    { type: 'events_whenclicked', cat: 'events', shape: 'hat', text: 'when this sprite clicked' },
    { type: 'events_whenbroadcast', cat: 'events', shape: 'hat', text: 'when I receive [MSG]', fields: { MSG: { from: 'messages', allowNew: true } } },
    { type: 'events_broadcast', cat: 'events', shape: 'stack', text: 'broadcast [MSG]', fields: { MSG: { from: 'messages', allowNew: true } } },
    { type: 'events_broadcastwait', cat: 'events', shape: 'stack', text: 'broadcast [MSG] and wait', fields: { MSG: { from: 'messages', allowNew: true } } },
    { type: 'events_whenbackdropswitch', cat: 'events', shape: 'hat', text: 'when backdrop switches to [BACKDROP]', fields: { BACKDROP: { from: 'backdrops' } } },

    // ---------------- Control
    { type: 'control_wait', cat: 'control', shape: 'stack', text: 'wait %SECS seconds', inputs: { SECS: { kind: 'number', default: 1 } } },
    { type: 'control_repeat', cat: 'control', shape: 'stack', text: 'repeat %TIMES', inputs: { TIMES: { kind: 'number', default: 10 } }, body: ['body'] },
    { type: 'control_forever', cat: 'control', shape: 'cap', text: 'forever', body: ['body'] },
    { type: 'control_warp', cat: 'control', shape: 'stack', text: 'run without screen refresh', body: ['body'] },
    { type: 'control_setfps', cat: 'control', shape: 'stack', text: 'set stage speed to %FPS FPS (0 = Turbo)', inputs: { FPS: { kind: 'number', default: 60 } } },
    { type: 'control_freeze', cat: 'control', shape: 'stack', text: 'freeze everything for %SECS seconds', inputs: { SECS: { kind: 'number', default: 0.25 } } },
    { type: 'control_frozen', cat: 'control', shape: 'boolean', text: 'frozen?' },
    { type: 'control_clone_limit', cat: 'control', shape: 'stack', text: 'set clone limit to %N', inputs: { N: { kind: 'number', default: 300 } } },
    { type: 'control_if', cat: 'control', shape: 'stack', text: 'if %COND then', inputs: { COND: { kind: 'boolean' } }, body: ['body'] },
    { type: 'control_if_else', cat: 'control', shape: 'stack', text: 'if %COND then', inputs: { COND: { kind: 'boolean' } }, body: ['body', 'else'] },
    { type: 'control_wait_until', cat: 'control', shape: 'stack', text: 'wait until %COND', inputs: { COND: { kind: 'boolean' } } },
    { type: 'control_repeat_until', cat: 'control', shape: 'stack', text: 'repeat until %COND', inputs: { COND: { kind: 'boolean' } }, body: ['body'] },
    { type: 'control_stop', cat: 'control', shape: 'cap', text: 'stop [TARGET]', fields: { TARGET: { from: 'stop' } } },
    { type: 'control_when_clone', cat: 'control', shape: 'hat', text: 'when I start as a clone' },
    { type: 'control_create_clone', cat: 'control', shape: 'stack', text: 'create clone of [TARGET]', fields: { TARGET: { from: 'clones', default: '_myself_' } } },
    { type: 'control_delete_clones', cat: 'control', shape: 'stack', text: 'delete all clones' },
    { type: 'control_delete_clone', cat: 'control', shape: 'cap', text: 'delete this clone' },

    // ---------------- Sensing
    { type: 'sensing_touching', cat: 'sensing', shape: 'boolean', text: 'touching [TARGET]?', fields: { TARGET: { from: 'touching' } } },
    { type: 'sensing_distanceto', cat: 'sensing', shape: 'reporter', text: 'distance to [TARGET]', fields: { TARGET: { from: 'touching' } } },
    { type: 'sensing_keypressed', cat: 'sensing', shape: 'boolean', text: 'key [KEY] pressed?', fields: { KEY: { from: 'keys' } } },
    { type: 'sensing_mousedown', cat: 'sensing', shape: 'boolean', text: 'mouse down?' },
    { type: 'sensing_mousex', cat: 'sensing', shape: 'reporter', text: 'mouse x' },
    { type: 'sensing_mousey', cat: 'sensing', shape: 'reporter', text: 'mouse y' },
    { type: 'sensing_timer', cat: 'sensing', shape: 'reporter', text: 'timer' },
    { type: 'sensing_resettimer', cat: 'sensing', shape: 'stack', text: 'reset timer' },
    { type: 'sensing_ask', cat: 'sensing', shape: 'stack', text: 'ask %QUESTION and wait', inputs: { QUESTION: { kind: 'text', default: 'What is your name?' } } },
    { type: 'sensing_answer', cat: 'sensing', shape: 'reporter', text: 'answer' },
    { type: 'sensing_current', cat: 'sensing', shape: 'reporter', text: 'current [TYPE]', fields: { TYPE: { from: 'currenttime', default: 'year' } } },
    { type: 'sensing_fps', cat: 'sensing', shape: 'reporter', text: 'frames per second' },
    { type: 'sensing_frametime', cat: 'sensing', shape: 'reporter', text: 'frame time (ms)' },
    { type: 'sensing_clonecount', cat: 'sensing', shape: 'reporter', text: 'number of clones' },

    // ---------------- Operators
    { type: 'operator_add', cat: 'operators', shape: 'reporter', text: '%A + %B', inputs: { A: { kind: 'number', default: 0 }, B: { kind: 'number', default: 0 } } },
    { type: 'operator_subtract', cat: 'operators', shape: 'reporter', text: '%A − %B', inputs: { A: { kind: 'number', default: 0 }, B: { kind: 'number', default: 0 } } },
    { type: 'operator_multiply', cat: 'operators', shape: 'reporter', text: '%A × %B', inputs: { A: { kind: 'number', default: 0 }, B: { kind: 'number', default: 0 } } },
    { type: 'operator_divide', cat: 'operators', shape: 'reporter', text: '%A ÷ %B', inputs: { A: { kind: 'number', default: 0 }, B: { kind: 'number', default: 1 } } },
    { type: 'operator_mod', cat: 'operators', shape: 'reporter', text: '%A mod %B', inputs: { A: { kind: 'number', default: 0 }, B: { kind: 'number', default: 1 } } },
    { type: 'operator_round', cat: 'operators', shape: 'reporter', text: 'round %NUM', inputs: { NUM: { kind: 'number', default: 0 } } },
    { type: 'operator_random', cat: 'operators', shape: 'reporter', text: 'pick random %FROM to %TO', inputs: { FROM: { kind: 'number', default: 1 }, TO: { kind: 'number', default: 10 } } },
    { type: 'operator_lt', cat: 'operators', shape: 'boolean', text: '%A < %B', inputs: { A: { kind: 'number', default: 0 }, B: { kind: 'number', default: 0 } } },
    { type: 'operator_gt', cat: 'operators', shape: 'boolean', text: '%A > %B', inputs: { A: { kind: 'number', default: 0 }, B: { kind: 'number', default: 0 } } },
    { type: 'operator_equals', cat: 'operators', shape: 'boolean', text: '%A = %B', inputs: { A: { kind: 'number', default: 0 }, B: { kind: 'number', default: 0 } } },
    { type: 'operator_and', cat: 'operators', shape: 'boolean', text: '%A and %B', inputs: { A: { kind: 'boolean' }, B: { kind: 'boolean' } } },
    { type: 'operator_or', cat: 'operators', shape: 'boolean', text: '%A or %B', inputs: { A: { kind: 'boolean' }, B: { kind: 'boolean' } } },
    { type: 'operator_not', cat: 'operators', shape: 'boolean', text: 'not %COND', inputs: { COND: { kind: 'boolean' } } },
    { type: 'operator_join', cat: 'operators', shape: 'reporter', text: 'join %A %B', inputs: { A: { kind: 'text', default: 'apple ' }, B: { kind: 'text', default: 'banana' } } },
    { type: 'operator_letter_of', cat: 'operators', shape: 'reporter', text: 'letter %LETTER of %STRING', inputs: { LETTER: { kind: 'number', default: 1 }, STRING: { kind: 'text', default: 'apple' } } },
    { type: 'operator_length', cat: 'operators', shape: 'reporter', text: 'length of %STRING', inputs: { STRING: { kind: 'text', default: 'apple' } } },
    { type: 'operator_contains', cat: 'operators', shape: 'boolean', text: '%STRING contains %SUBSTRING ?', inputs: { STRING: { kind: 'text', default: 'apple' }, SUBSTRING: { kind: 'text', default: 'a' } } },
    { type: 'operator_pow', cat: 'operators', shape: 'reporter', text: '%A to the power of %B', inputs: { A: { kind: 'number', default: 2 }, B: { kind: 'number', default: 3 } } },

    // ---------------- Variables
    { type: 'variables_set', cat: 'variables', shape: 'stack', text: 'set [VAR] to %VALUE', inputs: { VALUE: { kind: 'text', default: '0' } }, fields: { VAR: { from: 'variables', allowNew: true } } },
    { type: 'variables_change', cat: 'variables', shape: 'stack', text: 'change [VAR] by %VALUE', inputs: { VALUE: { kind: 'number', default: 1 } }, fields: { VAR: { from: 'variables', allowNew: true } } },
    { type: 'variables_get', cat: 'variables', shape: 'reporter', text: '[VAR]', fields: { VAR: { from: 'variables', allowNew: true } } },
    { type: 'variables_show', cat: 'variables', shape: 'stack', text: 'show variable [VAR]', fields: { VAR: { from: 'variables', allowNew: true } } },
    { type: 'variables_hide', cat: 'variables', shape: 'stack', text: 'hide variable [VAR]', fields: { VAR: { from: 'variables', allowNew: true } } },

    // ---------------- Lists
    { type: 'lists_append', cat: 'lists', shape: 'stack', text: 'add %VALUE to [LIST]', inputs: { VALUE: { kind: 'text', default: 'thing' } }, fields: { LIST: { from: 'lists', allowNew: true } } },
    { type: 'lists_delete', cat: 'lists', shape: 'stack', text: 'delete %INDEX of [LIST]', inputs: { INDEX: { kind: 'number', default: 1 } }, fields: { LIST: { from: 'lists', allowNew: true } } },
    { type: 'lists_insert', cat: 'lists', shape: 'stack', text: 'insert %VALUE at %INDEX of [LIST]', inputs: { VALUE: { kind: 'text', default: 'thing' }, INDEX: { kind: 'number', default: 1 } }, fields: { LIST: { from: 'lists', allowNew: true } } },
    { type: 'lists_setitem', cat: 'lists', shape: 'stack', text: 'replace item %INDEX of [LIST] with %VALUE', inputs: { INDEX: { kind: 'number', default: 1 }, VALUE: { kind: 'text', default: 'thing' } }, fields: { LIST: { from: 'lists', allowNew: true } } },
    { type: 'lists_clearall', cat: 'lists', shape: 'stack', text: 'delete all of [LIST]', fields: { LIST: { from: 'lists', allowNew: true } } },
    { type: 'lists_item', cat: 'lists', shape: 'reporter', text: 'item %INDEX of [LIST]', inputs: { INDEX: { kind: 'number', default: 1 } }, fields: { LIST: { from: 'lists', allowNew: true } } },
    { type: 'lists_len', cat: 'lists', shape: 'reporter', text: 'length of [LIST]', fields: { LIST: { from: 'lists', allowNew: true } } },
    { type: 'lists_has', cat: 'lists', shape: 'boolean', text: '[LIST] contains %VALUE ?', inputs: { VALUE: { kind: 'text', default: 'thing' } }, fields: { LIST: { from: 'lists', allowNew: true } } },
    { type: 'lists_index', cat: 'lists', shape: 'reporter', text: 'item # of %VALUE in [LIST]', inputs: { VALUE: { kind: 'text', default: 'thing' } }, fields: { LIST: { from: 'lists', allowNew: true } } },
    { type: 'lists_join', cat: 'lists', shape: 'reporter', text: 'join [LIST] with %SEP', inputs: { SEP: { kind: 'text', default: ', ' } }, fields: { LIST: { from: 'lists', allowNew: true } } },
    { type: 'lists_last', cat: 'lists', shape: 'reporter', text: 'last item of [LIST]', fields: { LIST: { from: 'lists', allowNew: true } } },
    { type: 'lists_sum', cat: 'lists', shape: 'reporter', text: 'sum of [LIST]', fields: { LIST: { from: 'lists', allowNew: true } } },
    { type: 'lists_sort', cat: 'lists', shape: 'stack', text: 'sort [LIST]', fields: { LIST: { from: 'lists', allowNew: true } } },
    { type: 'lists_reverse', cat: 'lists', shape: 'stack', text: 'reverse [LIST]', fields: { LIST: { from: 'lists', allowNew: true } } },
    { type: 'lists_split', cat: 'lists', shape: 'stack', text: 'split %TEXT by %SEP into [LIST]', inputs: { TEXT: { kind: 'text', default: 'a,b,c' }, SEP: { kind: 'text', default: ',' } }, fields: { LIST: { from: 'lists', allowNew: true } } },
    { type: 'lists_show', cat: 'lists', shape: 'stack', text: 'show list [LIST]', fields: { LIST: { from: 'lists', allowNew: true } } },
    { type: 'lists_hide', cat: 'lists', shape: 'stack', text: 'hide list [LIST]', fields: { LIST: { from: 'lists', allowNew: true } } },

    // ---------------- Text (easy text on stage + text helpers) ----------------
    { type: 'text_show', cat: 'text', shape: 'stack', level: 'easy', text: 'show text %TEXT at x %X y %Y', inputs: { TEXT: { kind: 'text', default: 'Hello!' }, X: { kind: 'number', default: 0 }, Y: { kind: 'number', default: 80 } } },
    { type: 'text_showfor', cat: 'text', shape: 'stack', level: 'easy', text: 'show text %TEXT at x %X y %Y for %SECS seconds', inputs: { TEXT: { kind: 'text', default: 'Hello!' }, X: { kind: 'number', default: 0 }, Y: { kind: 'number', default: 80 }, SECS: { kind: 'number', default: 2 } } },
    { type: 'text_clear', cat: 'text', shape: 'stack', level: 'easy', text: 'clear all stage text' },
    { type: 'text_repeat', cat: 'text', shape: 'reporter', level: 'easy', text: 'repeat text %TEXT %TIMES times', inputs: { TEXT: { kind: 'text', default: 'ha' }, TIMES: { kind: 'number', default: 3 } } },
    { type: 'text_reverse', cat: 'text', shape: 'reporter', level: 'easy', text: 'reverse text %TEXT', inputs: { TEXT: { kind: 'text', default: 'hello' } } },
    { type: 'text_capitalize', cat: 'text', shape: 'reporter', level: 'easy', text: 'capitalize text %TEXT', inputs: { TEXT: { kind: 'text', default: 'hello world' } } },
    { type: 'text_count', cat: 'text', shape: 'reporter', level: 'easy', text: 'count %PART in %TEXT', inputs: { PART: { kind: 'text', default: 'a' }, TEXT: { kind: 'text', default: 'banana' } } },
    { type: 'text_number', cat: 'text', shape: 'reporter', level: 'easy', text: 'number from %TEXT', inputs: { TEXT: { kind: 'text', default: '42' } } },
    { type: 'text_word', cat: 'text', shape: 'reporter', level: 'easy', text: 'word %N of %TEXT', inputs: { N: { kind: 'number', default: 1 }, TEXT: { kind: 'text', default: 'hello world' } } },

    // ---------------- Animation (frame-by-frame, like MakeCode Arcade) ----------------
    { type: 'anim_play', cat: 'anim', shape: 'stack', text: 'play animation [ANIM] [MODE]', fields: { ANIM: { from: 'animations' }, MODE: { from: 'animmodes', default: 'auto' } } },
    { type: 'anim_stop', cat: 'anim', shape: 'stack', text: 'stop animation' },
    { type: 'anim_whenend', cat: 'anim', shape: 'hat', text: 'when animation finishes' },
    { type: 'anim_isplaying', cat: 'anim', shape: 'boolean', text: 'animation playing?' },
    { type: 'anim_frame', cat: 'anim', shape: 'reporter', text: 'current animation frame' },

    // ---------------- Pen
    { type: 'pen_clear', cat: 'pen', shape: 'stack', text: 'erase all' },
    { type: 'pen_down', cat: 'pen', shape: 'stack', text: 'pen down' },
    { type: 'pen_up', cat: 'pen', shape: 'stack', text: 'pen up' },
    { type: 'pen_setcolor', cat: 'pen', shape: 'stack', text: 'set pen color to [COLOR]', fields: { COLOR: { kind: 'color', default: PALETTE_DEFAULT } } },
    { type: 'pen_setpenhex', cat: 'pen', shape: 'stack', text: 'set pen color to %COLOR', inputs: { COLOR: { kind: 'text', default: '#3b82f6' } } },
    { type: 'pen_setcolorrgb', cat: 'pen', shape: 'stack', text: 'set pen color to R %R G %G B %B', inputs: { R: { kind: 'number', default: 59 }, G: { kind: 'number', default: 130 }, B: { kind: 'number', default: 246 } } },
    { type: 'pen_changehue', cat: 'pen', shape: 'stack', text: 'change pen hue by %DEG degrees', inputs: { DEG: { kind: 'number', default: 30 } } },
    { type: 'pen_setsize', cat: 'pen', shape: 'stack', text: 'set pen size to %SIZE', inputs: { SIZE: { kind: 'number', default: 3 } } },
    { type: 'pen_changepensize', cat: 'pen', shape: 'stack', text: 'change pen size by %DELTA', inputs: { DELTA: { kind: 'number', default: 1 } } },
    { type: 'pen_settransparency', cat: 'pen', shape: 'stack', text: 'set pen transparency to %VALUE %', inputs: { VALUE: { kind: 'number', default: 0 } } },
    { type: 'pen_changetransparency', cat: 'pen', shape: 'stack', text: 'change pen transparency by %VALUE %', inputs: { VALUE: { kind: 'number', default: 10 } } },
    { type: 'pen_stamp', cat: 'pen', shape: 'stack', text: 'stamp' },

    // ---------------- Arcade (MakeCode-Arcade-style physics) ----------------
    { type: 'arcade_setgravity', cat: 'arcade', shape: 'stack', text: 'set gravity to %VALUE', inputs: { VALUE: { kind: 'number', default: 1 } } },
    { type: 'arcade_setjumppower', cat: 'arcade', shape: 'stack', text: 'set jump power to %VALUE', inputs: { VALUE: { kind: 'number', default: 420 } } },
    { type: 'arcade_jump', cat: 'arcade', shape: 'stack', text: 'jump' },
    { type: 'arcade_setvx', cat: 'arcade', shape: 'stack', text: 'set velocity x to %VX', inputs: { VX: { kind: 'number', default: 0 } } },
    { type: 'arcade_setvy', cat: 'arcade', shape: 'stack', text: 'set velocity y to %VY', inputs: { VY: { kind: 'number', default: 0 } } },
    { type: 'arcade_changevx', cat: 'arcade', shape: 'stack', text: 'change velocity x by %DX', inputs: { DX: { kind: 'number', default: 60 } } },
    { type: 'arcade_changevy', cat: 'arcade', shape: 'stack', text: 'change velocity y by %DY', inputs: { DY: { kind: 'number', default: 60 } } },
    { type: 'arcade_vx', cat: 'arcade', shape: 'reporter', text: 'velocity x' },
    { type: 'arcade_vy', cat: 'arcade', shape: 'reporter', text: 'velocity y' },
    { type: 'arcade_onground', cat: 'arcade', shape: 'boolean', text: 'on ground?' },
    { type: 'arcade_setground', cat: 'arcade', shape: 'stack', text: 'set ground level to y %Y', inputs: { Y: { kind: 'number', default: -140 } } },
    { type: 'arcade_setlives', cat: 'arcade', shape: 'stack', text: 'set lives to %LIVES', inputs: { LIVES: { kind: 'number', default: 3 } } },
    { type: 'arcade_changelives', cat: 'arcade', shape: 'stack', text: 'change lives by %VALUE', inputs: { VALUE: { kind: 'number', default: -1 } } },
    { type: 'arcade_lives', cat: 'arcade', shape: 'reporter', text: 'lives' },
    { type: 'arcade_gameover', cat: 'arcade', shape: 'boolean', text: 'out of lives?' },
    { type: 'arcade_shake', cat: 'arcade', shape: 'stack', text: 'shake screen for %SECS seconds', inputs: { SECS: { kind: 'number', default: 0.4 } } },
    { type: 'arcade_flash', cat: 'arcade', shape: 'stack', text: 'flash screen [COLOR]', fields: { COLOR: { from: 'flashcolors' } } },
    { type: 'arcade_bounceedges', cat: 'arcade', shape: 'stack', text: 'bounce off edges (keep speed)' },
    { type: 'events_when_touching', cat: 'arcade', shape: 'hat', text: 'when touching [TARGET]', fields: { TARGET: { from: 'touching' } } },

    // ---------------- Maker (extra blocks beyond Scratch, sorted easy → pro) ----------------
    // level: 'easy' | 'medium' | 'pro' — shown as section headings in the palette.
    { type: 'maker_glide', cat: 'maker', shape: 'stack', level: 'easy', text: 'ease glide to x: %X y: %Y over %SECS secs', inputs: { X: { kind: 'number', default: 0 }, Y: { kind: 'number', default: 0 }, SECS: { kind: 'number', default: 1 } } },
    { type: 'maker_waitkey', cat: 'maker', shape: 'stack', level: 'easy', text: 'wait until [KEY] key pressed', fields: { KEY: { from: 'keys' } } },
    { type: 'maker_randomchance', cat: 'maker', shape: 'boolean', level: 'easy', text: 'chance of %PERCENT percent?', inputs: { PERCENT: { kind: 'number', default: 50 } } },
    { type: 'maker_upper', cat: 'maker', shape: 'reporter', level: 'easy', text: 'uppercase %TEXT', inputs: { TEXT: { kind: 'text', default: 'hello' } } },
    { type: 'maker_lower', cat: 'maker', shape: 'reporter', level: 'easy', text: 'lowercase %TEXT', inputs: { TEXT: { kind: 'text', default: 'HELLO' } } },
    { type: 'maker_clamp', cat: 'maker', shape: 'reporter', level: 'easy', text: 'clamp %NUM between %LOW and %HIGH', inputs: { NUM: { kind: 'number', default: 0 }, LOW: { kind: 'number', default: -100 }, HIGH: { kind: 'number', default: 100 } } },
    { type: 'maker_pointtowards', cat: 'maker', shape: 'stack', level: 'easy', text: 'point towards [TARGET]', fields: { TARGET: { from: 'otherSprites' } } },
    { type: 'maker_between', cat: 'maker', shape: 'boolean', level: 'easy', text: '%NUM is between %LOW and %HIGH ?', inputs: { NUM: { kind: 'number', default: 0 }, LOW: { kind: 'number', default: -10 }, HIGH: { kind: 'number', default: 10 } } },
    { type: 'maker_min', cat: 'maker', shape: 'reporter', level: 'easy', text: 'min of %A and %B', inputs: { A: { kind: 'number', default: 0 }, B: { kind: 'number', default: 0 } } },
    { type: 'maker_max', cat: 'maker', shape: 'reporter', level: 'easy', text: 'max of %A and %B', inputs: { A: { kind: 'number', default: 0 }, B: { kind: 'number', default: 0 } } },
    { type: 'maker_randomfloat', cat: 'maker', shape: 'reporter', level: 'easy', text: 'pick random decimal from %FROM to %TO', inputs: { FROM: { kind: 'number', default: 0 }, TO: { kind: 'number', default: 1 } } },

    { type: 'maker_roundto', cat: 'maker', shape: 'reporter', level: 'medium', text: 'round %NUM to %PLACES decimal places', inputs: { NUM: { kind: 'number', default: 3.14159 }, PLACES: { kind: 'number', default: 2 } } },
    { type: 'maker_replace', cat: 'maker', shape: 'reporter', level: 'medium', text: 'replace %OLD with %NEW in %TEXT', inputs: { OLD: { kind: 'text', default: 'a' }, NEW: { kind: 'text', default: 'o' }, TEXT: { kind: 'text', default: 'banana' } } },
    { type: 'maker_save', cat: 'maker', shape: 'stack', level: 'medium', text: 'save %VALUE in slot [SLOT]', inputs: { VALUE: { kind: 'text', default: '0' } }, fields: { SLOT: { from: 'slots' } } },
    { type: 'maker_load', cat: 'maker', shape: 'reporter', level: 'medium', text: 'value in slot [SLOT]', fields: { SLOT: { from: 'slots' } } },
    { type: 'maker_mathop', cat: 'maker', shape: 'reporter', level: 'medium', text: '[FUNC] of %NUM', inputs: { NUM: { kind: 'number', default: 9 } }, fields: { FUNC: { from: 'mathops' } } },
    { type: 'maker_trim', cat: 'maker', shape: 'reporter', level: 'medium', text: 'trim spaces from %TEXT', inputs: { TEXT: { kind: 'text', default: '  hello  ' } } },
    { type: 'maker_substring', cat: 'maker', shape: 'reporter', level: 'medium', text: 'letters %FROM to %TO of %TEXT', inputs: { FROM: { kind: 'number', default: 1 }, TO: { kind: 'number', default: 3 }, TEXT: { kind: 'text', default: 'hello' } } },
    { type: 'maker_startswith', cat: 'maker', shape: 'boolean', level: 'medium', text: '%TEXT starts with %PREFIX ?', inputs: { TEXT: { kind: 'text', default: 'hello' }, PREFIX: { kind: 'text', default: 'he' } } },
    { type: 'maker_endswith', cat: 'maker', shape: 'boolean', level: 'medium', text: '%TEXT ends with %SUFFIX ?', inputs: { TEXT: { kind: 'text', default: 'hello' }, SUFFIX: { kind: 'text', default: 'lo' } } },
    { type: 'maker_indexof', cat: 'maker', shape: 'reporter', level: 'medium', text: 'position of %NEEDLE in %TEXT', inputs: { NEEDLE: { kind: 'text', default: 'l' }, TEXT: { kind: 'text', default: 'hello' } } },

    { type: 'maker_regexmatch', cat: 'maker', shape: 'boolean', level: 'pro', text: '%TEXT matches pattern %PATTERN ?', inputs: { TEXT: { kind: 'text', default: 'hello123' }, PATTERN: { kind: 'text', default: '[0-9]+' } } },
    { type: 'maker_lerp', cat: 'maker', shape: 'reporter', level: 'pro', text: 'lerp from %A to %B by %T', inputs: { A: { kind: 'number', default: 0 }, B: { kind: 'number', default: 100 }, T: { kind: 'number', default: 0.5 } } },
    { type: 'maker_bitop', cat: 'maker', shape: 'reporter', level: 'pro', text: '[OP] of %A and %B', inputs: { A: { kind: 'number', default: 6 }, B: { kind: 'number', default: 3 } }, fields: { OP: { from: 'bitops' } } },
    { type: 'maker_randomid', cat: 'maker', shape: 'reporter', level: 'pro', text: 'random id' }
  ];

  const BLOCK_DEFS = {};
  const BLOCKS_BY_CAT = {};
  DEFS.forEach(def => {
    BLOCK_DEFS[def.type] = def;
    (BLOCKS_BY_CAT[def.cat] = BLOCKS_BY_CAT[def.cat] || []).push(def);
    if (def.inputs) {
      Object.keys(def.inputs).forEach(k => {
        if (def.inputs[k].kind === undefined) def.inputs[k].kind = 'text';
      });
    }
  });

  function keyLabel(k) {
    return k;
  }

  const SLOT_OPTIONS = [1, 2, 3, 4, 5, 6].map(n => ({ v: String(n), l: 'slot ' + n }));
  const MATH_OPS = [
    { v: 'sqrt', l: 'square root' }, { v: 'abs', l: 'absolute value' }, { v: 'floor', l: 'floor' },
    { v: 'ceil', l: 'ceiling' }, { v: 'log', l: 'log₁₀' }, { v: 'ln', l: 'natural log' },
    { v: 'sin', l: 'sin' }, { v: 'cos', l: 'cos' }, { v: 'tan', l: 'tan' },
    { v: 'asin', l: 'asin' }, { v: 'acos', l: 'acos' }, { v: 'atan', l: 'atan' },
    { v: 'exp', l: 'e ^' }, { v: 'pow10', l: '10 ^' }
  ];
  const BIT_OPS = [
    { v: 'and', l: 'bitwise AND' }, { v: 'or', l: 'bitwise OR' }, { v: 'xor', l: 'bitwise XOR' },
    { v: 'shl', l: 'shift left' }, { v: 'shr', l: 'shift right' }
  ];
  const FLASH_COLORS = [
    { v: '#ffffff', l: '⚪ white' }, { v: '#ef4444', l: '🔴 red' }, { v: '#facc15', l: '🟡 yellow' },
    { v: '#22c55e', l: '🟢 green' }, { v: '#38bdf8', l: '🔵 blue' }, { v: '#a855f7', l: '🟣 purple' }
  ];
  const CURRENT_TIME = [
    { v: 'year', l: 'year' }, { v: 'month', l: 'month' }, { v: 'date', l: 'date' },
    { v: 'dayofweek', l: 'day of week' }, { v: 'hour', l: 'hour' }, { v: 'minute', l: 'minute' },
    { v: 'second', l: 'second' }, { v: 'days2000', l: 'days since 2000' }
  ];

  function projectAssets(project, kind) {
    const list = (project && Array.isArray(project.assets)) ? project.assets : [];
    return list.filter(a => a && typeof a.id === 'string' &&
      (kind === undefined || (kind === 'sprite' ? (a.kind !== 'backdrop' && a.kind !== 'logo') : a.kind === kind)));
  }

  /** Resolve the options of a dropdown field for the current project / sprite. */
  function fieldOptions(fieldDef, project, sprite) {
    const from = fieldDef.from;
    project = project || { sprites: [], variables: [], broadcasts: [], assets: [] };
    if (from === 'variables') return (project.variables || []).map(v => ({ v: v.id, l: v.name }));
    if (from === 'lists') return (project.lists || []).map(l => ({ v: l.id, l: l.name }));
    if (from === 'messages') return (project.broadcasts || []).map(m => ({ v: m, l: m }));
    if (from === 'keys') return KEYS.map(k => ({ v: k, l: keyLabel(k) }));
    if (from === 'touching') {
      const list = [{ v: '_edge', l: 'edge' }, { v: '_mouse_', l: 'mouse-pointer' }];
      (project.sprites || []).forEach(s => { if (!sprite || s.id !== sprite.id) list.push({ v: s.id, l: s.name }); });
      return list;
    }
    if (from === 'otherSprites') {
      const list = [];
      (project.sprites || []).forEach(s => { if (!sprite || s.id !== sprite.id) list.push({ v: s.id, l: s.name }); });
      list.push({ v: '_mouse_', l: 'mouse-pointer' });
      return list;
    }
    if (from === 'clones') {
      const list = [{ v: '_myself_', l: 'myself' }];
      (project.sprites || []).forEach(s => { if (!sprite || s.id !== sprite.id) list.push({ v: s.id, l: s.name }); });
      return list;
    }
    if (from === 'costumes') {
      const list = [{ v: '__next__', l: 'next costume' }].concat(EMOJI_COSTUMES.map(c => ({ v: c.e, l: c.e + ' ' + c.n })));
      projectAssets(project, 'sprite').forEach(a => list.push({ v: 'asset:' + a.id, l: '🖼 ' + String(a.name || 'My sprite').slice(0, 16) }));
      return list;
    }
    if (from === 'backdrops') {
      const list = BACKDROPS.map(b => ({ v: b.id, l: b.name }));
      projectAssets(project, 'backdrop').forEach(a => list.push({ v: 'asset:' + a.id, l: '🖼 ' + String(a.name || 'My backdrop').slice(0, 16) }));
      return list;
    }
    if (from === 'animations') {
      const list = (project.animations || []).map(a => ({ v: a.id, l: a.name || 'Animation' }));
      return list.length ? list : [{ v: '', l: '— make one in 🎬 Animation —' }];
    }
    if (from === 'animmodes') return [{ v: 'auto', l: 'as set' }, { v: 'loop', l: 'loop' }, { v: 'once', l: 'once' }];
    if (from === 'slots') return SLOT_OPTIONS;
    if (from === 'mathops') return MATH_OPS;
    if (from === 'bitops') return BIT_OPS;
    if (from === 'flashcolors') return FLASH_COLORS;
    if (from === 'currenttime') return CURRENT_TIME;
    if (from === 'sounds') return SOUNDS.map(s => ({ v: s.id, l: s.name }));
    if (from === 'effects') return [{ v: 'ghost', l: 'ghost' }, { v: 'brightness', l: 'brightness' }];
    if (from === 'stop') return [{ v: 'all', l: 'all' }, { v: 'this', l: 'this script' }, { v: 'others', l: 'other scripts' }];
    return [];
  }

  /** Parse "move %STEPS steps" -> [{t:'text',v:'move '},{t:'input',v:'STEPS'},...] */
  function parseTemplate(def) {
    if (def._tokens) return def._tokens;
    const tokens = [];
    const re = /%([A-Z0-9_]+)|\[([A-Z0-9_]+)\]/g;
    let last = 0, m;
    while ((m = re.exec(def.text))) {
      if (m.index > last) tokens.push({ t: 'text', v: def.text.slice(last, m.index) });
      tokens.push(m[1] ? { t: 'input', v: m[1] } : { t: 'field', v: m[2] });
      last = re.lastIndex;
    }
    if (last < def.text.length) tokens.push({ t: 'text', v: def.text.slice(last) });
    def._tokens = tokens;
    return tokens;
  }

  /** Fresh block instance with defaults filled in. */
  function createBlock(type, project, sprite, uidFn) {
    const def = BLOCK_DEFS[type];
    if (!def) throw new Error('Unknown block type: ' + type);
    const uid = uidFn || (p => (p || 'b') + Math.random().toString(36).slice(2, 9));
    const b = { id: uid('b'), type, inputs: {}, fields: {} };
    if (def.inputs) {
      Object.keys(def.inputs).forEach(name => {
        const idef = def.inputs[name];
        let value = idef.default;
        if (value === undefined) value = '';
        b.inputs[name] = { value: String(value), block: null };
      });
    }
    if (def.fields) {
      Object.keys(def.fields).forEach(name => {
        const fdef = def.fields[name];
        if (fdef.kind === 'color') { b.fields[name] = fdef.default || PALETTE_DEFAULT; return; }
        const opts = fieldOptions(fdef, project || { sprites: [], variables: [], broadcasts: [], assets: [] }, sprite || null);
        let val = opts.length ? opts[0].v : '';
        if (fdef.default !== undefined && opts.some(o => String(o.v) === String(fdef.default))) val = fdef.default;
        b.fields[name] = val;
      });
    }
    if (def.body) def.body.forEach(mouth => { b[mouth] = []; });
    return b;
  }

  global.CrashBlocks = {
    CATEGORIES, BLOCK_DEFS, BLOCKS_BY_CAT, EMOJI_COSTUMES, EMOJI_LIST, BACKDROPS, SOUNDS, KEYS,
    fieldOptions, parseTemplate, createBlock, PALETTE_DEFAULT
  };
  // Convenience globals used by pages.
  global.CATEGORIES = CATEGORIES;
  global.BLOCK_DEFS = BLOCK_DEFS;
  global.BLOCKS_BY_CAT = BLOCKS_BY_CAT;
  global.EMOJI_COSTUMES = EMOJI_COSTUMES;
  global.EMOJI_LIST = EMOJI_LIST;
  global.BACKDROPS = BACKDROPS;
  global.SOUNDS = SOUNDS;
})(window);
