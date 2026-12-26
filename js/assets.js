/* Crash Engine — built-in Asset Store.
 *
 * A catalog of ready-to-use assets, grouped into three families:
 *   - EMOJI      ~230 emoji sprites (costume = the emoji character itself)
 *   - PIXEL      ~24  pixel-art images (SVG data URIs, crisp edges)
 *   - BACKDROPS  ~30  illustrated 480x360 scenes (SVG data URIs)
 *
 * Image assets are stored in a project as  project.assets = [{ id, name, data, w, h }]
 * and referenced by costumes / backdrops with the string  "asset:<id>".
 */
(function (global) {
  'use strict';

  function b64(svg) { return 'data:image/svg+xml;base64,' + btoa(svg); }

  // ---------------------------------------------------------------------------
  // Emoji sprites
  // ---------------------------------------------------------------------------
  const EMOJI_GROUPS = {
    Animals: [
      '🐱 Cat', '🐶 Dog', '🐭 Mouse', '🐹 Hamster', '🐰 Rabbit', '🦊 Fox', '🐻 Bear', '🐼 Panda', '🐨 Koala', '🐯 Tiger',
      '🦁 Lion', '🐮 Cow', '🐷 Pig', '🐸 Frog', '🐵 Monkey', '🐔 Chicken', '🐧 Penguin', '🐦 Bird', '🦆 Duck', '🦉 Owl',
      '🦇 Bat', '🐺 Wolf', '🐗 Boar', '🐴 Horse', '🦄 Unicorn', '🐝 Bee', '🦋 Butterfly', '🐌 Snail', '🐞 Ladybug', '🐜 Ant',
      '🕷 Spider', '🐢 Turtle', '🐍 Snake', '🦎 Lizard', '🐙 Octopus', '🦑 Squid', '🦀 Crab', '🐠 Fish', '🐬 Dolphin', '🐳 Whale',
      '🦈 Shark', '🦖 Dino', '🦕 Long dino', '🐘 Elephant', '🦒 Giraffe', '🦓 Zebra', '🦔 Hedgehog', '🦉 Wise owl'
    ],
    Characters: [
      '🤖 Robot', '👾 Alien', '👻 Ghost', '💀 Skull', '🧙 Wizard', '🧚 Fairy', '🧜 Mermaid', '🧛 Vampire', '🦸 Hero', '🦹 Villain',
      '🥷 Ninja', '🤠 Cowboy', '🕵 Detective', '🧑‍🚀 Astronaut', '🧑‍🍳 Chef', '🧑‍🎨 Artist', '🧑‍🔬 Scientist', '🧑‍🏫 Teacher', '🧑‍⚕️ Doctor', '🧑‍✈️ Pilot',
      '🧑‍🌾 Farmer', '🧑‍🚒 Firefighter', '🧑‍🚓 Police', '💃 Dancer', '🕺 Dancer 2', '🏃 Runner', '🧟 Zombie', '🧞 Genie', '🧝 Elf', '🧌 Troll',
      '🥳 Partier', '😺 Cat face', '😎 Cool', '🤡 Clown', '🤴 Prince', '👸 Princess', '🥸 Disguised', '😈 Imp'
    ],
    Food: [
      '🍎 Apple', '🍐 Pear', '🍊 Orange', '🍋 Lemon', '🍌 Banana', '🍉 Watermelon', '🍇 Grapes', '🍓 Strawberry', '🍒 Cherries', '🍑 Peach',
      '🍍 Pineapple', '🥥 Coconut', '🥝 Kiwi', '🍅 Tomato', '🥕 Carrot', '🌽 Corn', '🥦 Broccoli', '🍄 Mushroom', '🍞 Bread', '🧀 Cheese',
      '🍔 Burger', '🍟 Fries', '🍕 Pizza', '🌭 Hotdog', '🌮 Taco', '🌯 Burrito', '🍩 Donut', '🍪 Cookie', '🎂 Cake', '🧁 Cupcake',
      '🍫 Chocolate', '🍬 Candy', '🍭 Lollipop', '☕ Coffee', '🍵 Tea', '🥤 Soda', '🍦 Ice cream', '🥐 Croissant'
    ],
    Nature: [
      '🌵 Cactus', '🌲 Pine tree', '🌳 Tree', '🌴 Palm tree', '🌱 Sprout', '🌿 Herb', '🍀 Clover', '🍁 Maple leaf', '🍂 Leaves', '🌸 Flower',
      '🌺 Hibiscus', '🌻 Sunflower', '🌹 Rose', '🌷 Tulip', '🌼 Blossom', '☀️ Sun', '🌙 Moon', '⭐ Star', '🌟 Glow star', '☁️ Cloud',
      '⛈ Storm', '🌈 Rainbow', '❄️ Snowflake', '🔥 Fire', '⚡ Bolt', '🌊 Wave', '🌋 Volcano', '🏔 Mountain', '🏝 Island', '💧 Drop',
      '☄️ Comet', '🌍 Earth'
    ],
    'Space & Tech': [
      '🚀 Rocket', '🛸 UFO', '🛰 Satellite', '🪐 Planet', '🌕 Full moon', '🌌 Galaxy', '🔭 Telescope', '💻 Laptop', '🖥 Desktop', '🎮 Gamepad',
      '🕹 Joystick', '📱 Phone', '⌚ Watch', '📷 Camera', '🎧 Headphones', '💾 Floppy', '🧲 Magnet', '🔋 Battery', '💡 Bulb', '🔦 Flashlight',
      '🧪 Test tube', '⚙️ Gear', '🔧 Wrench', '🔌 Plug'
    ],
    Objects: [
      '👑 Crown', '💎 Gem', '🎁 Gift', '🎈 Balloon', '🎉 Confetti', '🎯 Target', '🎲 Dice', '🧩 Puzzle', '🏆 Trophy', '🥇 Medal',
      '🔑 Key', '🗝 Old key', '🔒 Lock', '🔨 Hammer', '🪓 Axe', '⚔️ Swords', '🛡 Shield', '🏹 Bow', '🪄 Wand', '💣 Bomb',
      '🧨 Firecracker', '🪙 Coin', '💰 Money bag', '🛒 Cart', '🧸 Teddy', '🪁 Kite', '🎩 Top hat', '👓 Glasses', '🧹 Broom', '⏰ Alarm clock',
      '📦 Box', '🗺 Map', '🧭 Compass', '🕯 Candle', '🪞 Mirror', '🪑 Chair', '🚪 Door', '📚 Books', '✏️ Pencil', '📜 Scroll'
    ],
    Action: [
      '🚗 Car', '🚕 Taxi', '🚌 Bus', '🚐 Van', '🚓 Police car', '🚑 Ambulance', '🚒 Fire engine', '🚜 Tractor', '🏎 Race car', '🏍 Motorcycle',
      '🚲 Bicycle', '🛴 Scooter', '🚂 Train', '✈️ Plane', '🚁 Helicopter', '⛵ Sailboat', '🚤 Speedboat', '🚢 Ship', '🏠 House', '🏰 Castle',
      '🎪 Circus', '🎡 Ferris wheel', '🎢 Coaster', '⚽ Soccer', '🏀 Basketball', '🏈 Football', '⚾ Baseball', '🎾 Tennis', '🏐 Volleyball', '🏓 Ping pong',
      '🎳 Bowling', '🥊 Boxing', '⛳ Golf', '🏁 Finish flag', '🎿 Skis', '🏂 Snowboard', '🛹 Skateboard', '🏄 Surfer', '🏊 Swimmer', '🚴 Cyclist'
    ]
  };

  const EMOJI = [];
  const seenEmoji = new Set();
  Object.keys(EMOJI_GROUPS).forEach(cat => {
    EMOJI_GROUPS[cat].forEach(item => {
      const sp = item.indexOf(' ');
      const emoji = item.slice(0, sp), name = item.slice(sp + 1);
      if (!emoji || seenEmoji.has(emoji)) return;
      seenEmoji.add(emoji);
      EMOJI.push({ id: 'e' + (EMOJI.length + 1), name: name, emoji: emoji, cat: cat, kind: 'emoji', tags: (name + ' ' + cat + ' ' + emoji).toLowerCase() });
    });
  });

  // ---------------------------------------------------------------------------
  // Pixel art (12x12, rendered to an SVG data URI)
  // ---------------------------------------------------------------------------
  function pixelSvg(rows, pal) {
    const h = rows.length, w = rows[0].length;
    const byColor = {};
    for (let y = 0; y < h; y++) {
      let x = 0;
      const row = rows[y];
      while (x < w) {
        const ch = row[x];
        if (ch === '.' || ch === ' ' || !pal[ch]) { x++; continue; }
        let run = 1;
        while (x + run < w && row[x + run] === ch) run++;
        (byColor[ch] = byColor[ch] || []).push('M' + x + ' ' + y + 'h' + run + 'v1h-' + run + 'z');
        x += run;
      }
    }
    let paths = '';
    Object.keys(byColor).forEach(ch => { paths += '<path fill="' + pal[ch] + '" d="' + byColor[ch].join('') + '"/>'; });
    return { w: w, h: h, svg: "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 " + w + ' ' + h + "' shape-rendering='crispEdges'>" + paths + '</svg>' };
  }

  const PIXEL_SRC = [
    ['px_heart', 'Heart', ['............', '..rrrr..rrrr', '.rppprrrrrrr', '.rprrrrrrrrr', '.rrrrrrrrrrd', '..rrrrrrrrd.', '...rrrrrrd..', '....rrrrd...', '.....rrd....', '......d.....', '............', '............'], { r: '#ef4444', p: '#fda4af', d: '#b91c1c' }],
    ['px_star', 'Star', ['.....yy.....', '....yyyy....', '....yyyy....', 'yyyyyyyyyyyy', '.yyyyyyyyyy.', '..yyyyyyyy..', '...yyyyyy...', '...yyyyyy...', '..yyy..yyy..', '..yy......yy', '.yy........y', '............'], { y: '#facc15' }],
    ['px_coin', 'Coin', ['...oooooo...', '..oyyyyyyo..', '.oyywwyyyyo.', '.oyywyyyyyo.', 'oyyywyyyyyyo', 'oyyyyyyyyyyo', 'oyyyyyyyyyyo', 'oyyyyyyyyyyo', '.oyyyyyyyyo.', '.oyyyyyyyyo.', '..oyyyyyyo..', '...oooooo...'], { y: '#facc15', o: '#b45309', w: '#fef9c3' }],
    ['px_gem', 'Gem', ['............', '...bbbbbb...', '..bwwbbbbb..', '.bwwbbbbbbb.', 'bbbbbbbbbbbb', '.bccccccccb.', '..bccccccb..', '...bccccb...', '....bccb....', '.....bb.....', '............', '............'], { b: '#38bdf8', c: '#0ea5e9', w: '#e0f2fe' }],
    ['px_sword', 'Sword', ['.....ss.....', '.....sw.....', '.....sw.....', '.....sw.....', '.....sw.....', '.....sw.....', '.....sw.....', '...gggggg...', '.....hh.....', '.....hh.....', '....hhhh....', '............'], { s: '#cbd5e1', w: '#f8fafc', g: '#f59e0b', h: '#92400e' }],
    ['px_shield', 'Shield', ['.bbbbbbbbbb.', '.byyyyyyyyb.', '.bylbbbblyb.', '.bylbbbblyb.', '.bylbbbblyb.', '.bylbbbblyb.', '.bblbbbblyb.', '..blbbbbly..', '..bblbbbly..', '...bblbly...', '....bbbb....', '.....bb.....'], { b: '#3b82f6', y: '#fbbf24', l: '#93c5fd' }],
    ['px_key', 'Key', ['...yyyy.....', '..yy..yy....', '..yy..yy....', '...yyyy.....', '....yy......', '....yy......', '....yy......', '....yyy.....', '....yy......', '....yyyy....', '....yy......', '............'], { y: '#facc15' }],
    ['px_slime', 'Slime', ['............', '............', '....gggg....', '...gggggg...', '..gggggggg..', '.ggwwggwwgg.', '.ggwkggwkgg.', 'gggggggggggg', 'gggggggggggg', 'gdggggggggdg', '.dddddddddd.', '............'], { g: '#4ade80', d: '#16a34a', w: '#ffffff', k: '#14532d' }],
    ['px_potion', 'Potion', ['....bbbb....', '....cccc....', '....cccc....', '...cwwwwc...', '..cwppppwc..', '.cwpppppppc.', '.cwpppppppc.', '.cwpppppppc.', '.cwpppppppc.', '..cwpppppc..', '...ccwwcc...', '............'], { b: '#92400e', c: '#e2e8f0', w: '#f8fafc', p: '#c084fc' }],
    ['px_skull', 'Skull', ['...wwwwww...', '..wwwwwwww..', '.wwwwwwwwww.', '.wwkkwwkkww.', '.wwkkwwkkww.', '.wwwwwwwwww.', '..wwwwwwww..', '...wwkkww...', '...wwwwww...', '....wwww....', '............', '............'], { w: '#f8fafc', k: '#1e293b' }],
    ['px_ghost', 'Ghost', ['....wwww....', '..wwwwwwww..', '.wwwwwwwwww.', '.wwkkwwkkww.', '.wwkkwwkkww.', '.wwwwwwwwww.', '.wwwwwwwwww.', '.wwwwwwwwww.', '.wbwwbwwbww.', '.wbwwbwwbww.', '..b..b..b...', '............'], { w: '#f1f5f9', b: '#94a3b8', k: '#1e293b' }],
    ['px_alien', 'Alien', ['..g......g..', '...gggggg...', '..gggggggg..', '.ggkkggkkgg.', '.ggkkggkkgg.', '.gggggggggg.', '..gggggggg..', '..gddddddg..', '...gdgdgd...', '....g..g....', '............', '............'], { g: '#4ade80', d: '#16a34a', k: '#14532d' }],
    ['px_robot', 'Robot', ['.....rr.....', '......dd....', '..ssssssss..', '.saaaaaaaa s.'.replace(' ', ''), '.sayaaaayas.', '.saaaaaaaas.', '.sarrrrrras.', '.saaaaaaaas.', '..ssssssss..', '....d..d....', '...dd..dd...', '............'], { r: '#ef4444', d: '#475569', s: '#94a3b8', a: '#e2e8f0', y: '#fde047' }],
    ['px_mushroom', 'Mushroom', ['...rrrrrr...', '..rwwrrwwr..', '.rrwwrrwwrr.', '.rrrrrrrrrr.', '.wwrrrrrrww.', '...cccccc...', '...cbbbbc...', '...cccccc...', '...cccccc...', '...bbbbbb...', '............', '............'], { r: '#ef4444', w: '#ffffff', c: '#fef3c7', b: '#b45309' }],
    ['px_tree', 'Tree', ['....gggg....', '...gggggg...', '..ggllgggg..', '.gggllggggg.', '.gggggggggg.', 'gggggggggggg', '.gddggggddg.', '..gggggggg..', '...gggggg...', '....bbbb....', '....bbbb....', '...bbbbbb...'], { g: '#22c55e', l: '#86efac', d: '#15803d', b: '#92400e' }],
    ['px_cactus', 'Cactus', ['.....gg.....', '.....gg.....', '.g...gg...g.', '.g...gg...g.', '.g...gg...g.', '.gg..gg..gg.', '..gg.gg.gg..', '...gggggg...', '.....gg.....', '.....gg.....', '.....gg.....', '....dddd....'], { g: '#22c55e', d: '#15803d' }],
    ['px_bomb', 'Bomb', ['..........y.', '.........y..', '........w...', '.....kkk....', '....kkkkk...', '...kkkkkkk..', '..kkhkkkkkk.', '..khkkkkkkk.', '..kkkkkkkkk.', '...kkkkkkk..', '....kkkkk...', '.....kkk....'], { k: '#1e293b', h: '#64748b', y: '#f59e0b', w: '#fde68a' }],
    ['px_chest', 'Chest', ['............', '.bbbbbbbbbb.', '.bddddddddb.', '.bbbbbbbbbb.', '.byyyyyyyyb.', '.bdddkkdddb.', '.bdddkkdddb.', '.bbbbbbbbbb.', '.bddddddddb.', '.bddddddddb.', '.bbbbbbbbbb.', '............'], { b: '#b45309', d: '#78350f', y: '#fbbf24', k: '#451a03' }],
    ['px_flag', 'Flag', ['.pp.........', '.prrrrrrr...', '.prrrrrrrr..', '.prgggggggr.', '.ppgggggggr.', '.prgggggggr.', '.prrrrrrrr..', '.prrrrrrr...', '.pp.........', '.pp.........', '.pp.........', '.pp.........'], { p: '#94a3b8', r: '#ef4444', g: '#f97316' }],
    ['px_arrow', 'Arrow', ['............', '.......gg...', '........gg..', '.gggggggggg.', 'gggggggggggg', 'gggggggggggg', '.gggggggggg.', '........gg..', '.......gg...', '............', '............', '............'], { g: '#22c55e' }],
    ['px_crown', 'Crown', ['............', '.y...yy...y.', '.yy.yyyy.yy.', '.yy.yyyy.yy.', '.yyyyyyyyyy.', '.yryybyyryy.', '.yyyyyyyyyy.', '.oooooooooo.', '.oooooooooo.', '............', '............', '............'], { y: '#facc15', r: '#ef4444', b: '#3b82f6', o: '#d97706' }],
    ['px_cloud', 'Cloud', ['....wwww....', '...wwwwww...', '..wwwwwwww..', '.wwwwwwwwww.', 'wwwwwwwwwwww', 'wwwwwwwwwwww', '.wwwwwwwwww.', '..bbbbbbbb..', '............', '............', '............', '............'], { w: '#f8fafc', b: '#cbd5e1' }],
    ['px_moon', 'Moon', ['....yyyy....', '..yyyyyy....', '.yyyyyy.....', '.yyyyy......', '.yyyyy......', '.yyyyy......', '.yyyyy......', '.yyyyyy.....', '..yyyyyy....', '....yyyy....', '............', '............'], { y: '#fde047' }],
    ['px_sun', 'Sun', ['.....yy.....', '.y...yy...y.', '..y.yyyy.y..', '...yyyyyy...', '.y.yyyyyy.y.', '.yyyyyyyyyy.', '.yyyyyyyyyy.', '.y.yyyyyy.y.', '...yyyyyy...', '..y.yyyy.y..', '.y...yy...y.', '.....yy.....'], { y: '#fbbf24' }]
  ];

  const PIXEL = PIXEL_SRC.map(item => {
    const out = pixelSvg(item[2], item[3]);
    return { id: item[0], name: item[1], cat: 'Pixel', kind: 'pixel', w: out.w, h: out.h, data: b64(out.svg), tags: (item[1] + ' pixel art').toLowerCase() };
  });

  // ---------------------------------------------------------------------------
  // Illustrated backdrops (480x360 SVG scenes)
  // ---------------------------------------------------------------------------
  function scene(id, name, defs, body, sky) {
    const svg = "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 480 360' preserveAspectRatio='xMidYMid slice'><defs>" + defs + "</defs>" + body + '</svg>';
    return { id: id, name: name, cat: 'Scenes', kind: 'backdrop', w: 480, h: 360, data: b64(svg), css: sky, tags: (name + ' backdrop scene').toLowerCase() };
  }
  function lg(id, a, b, vertical) {
    vertical = vertical !== false;
    return "<linearGradient id='" + id + "' x1='0' y1='0' x2='" + (vertical ? '0' : '1') + "' y2='" + (vertical ? '1' : '0') + "'><stop offset='0' stop-color='" + a + "'/><stop offset='1' stop-color='" + b + "'/></linearGradient>";
  }
  function cloudG(x, y, s, col) {
    col = col || '#ffffff';
    return "<g fill='" + col + "' opacity='.92'><circle cx='" + x + "' cy='" + y + "' r='" + (18 * s) + "'/><circle cx='" + (x + 22 * s) + "' cy='" + (y - 8 * s) + "' r='" + (22 * s) + "'/><circle cx='" + (x + 46 * s) + "' cy='" + y + "' r='" + (16 * s) + "'/><rect x='" + (x - 8 * s) + "' y='" + y + "' width='" + (66 * s) + "' height='" + (18 * s) + "' rx='" + (9 * s) + "'/></g>";
  }
  function starField(n, seed, col) {
    let s = '';
    for (let i = 0; i < n; i++) {
      const x = Math.abs(Math.sin((i + seed) * 12.9898) * 43758.5453) % 1 * 480;
      const y = Math.abs(Math.sin((i + seed) * 78.233) * 12543.123) % 1 * 240;
      const r = (i % 5 === 0) ? 1.8 : 1.1;
      s += "<circle cx='" + x.toFixed(1) + "' cy='" + y.toFixed(1) + "' r='" + r + "' fill='" + (col || '#ffffff') + "' opacity='" + (0.4 + (i % 6) / 10) + "'/>";
    }
    return s;
  }
  function pine(x, y, s, col) {
    return "<g fill='" + col + "'><polygon points='" + x + ',' + (y - 70 * s) + ' ' + (x - 28 * s) + ',' + y + ' ' + (x + 28 * s) + ',' + y + "'/><polygon points='" + x + ',' + (y - 50 * s) + ' ' + (x - 36 * s) + ',' + (y + 22 * s) + ' ' + (x + 36 * s) + ',' + (y + 22 * s) + "'/></g><rect x='" + (x - 5 * s) + "' y='" + (y + 20 * s) + "' width='" + (10 * s) + "' height='" + (20 * s) + "' fill='#5b3a1e'/>";
  }

  const BACKDROPS = [
    scene('bg_meadow', 'Sunny Meadow', lg('g', '#38bdf8', '#dbeafe'),
      "<rect width='480' height='360' fill='url(#g)'/><circle cx='396' cy='70' r='40' fill='#fde047'/><circle cx='396' cy='70' r='56' fill='#fde047' opacity='.25'/>" + cloudG(80, 80, 1) + cloudG(260, 55, .7) +
      "<path d='M0 270 Q120 210 260 262 T480 250 V360 H0Z' fill='#4ade80'/><path d='M0 305 Q160 262 320 300 T480 292 V360 H0Z' fill='#22c55e'/></svg>".replace('</svg></svg>', '</svg>'), 'linear-gradient(180deg,#38bdf8,#4ade80)'),
    scene('bg_sunset', 'Golden Sunset', lg('g', '#2e1065', '#f97316') + lg('s', '#fde68a', '#fb923c'),
      "<rect width='480' height='360' fill='url(#g)'/><circle cx='350' cy='240' r='58' fill='url(#s)'/><rect y='250' width='480' height='110' fill='#7c2d12' opacity='.35'/><path d='M0 360 L0 292 L95 238 L180 300 L290 246 L390 300 L480 262 V360Z' fill='#3b0764'/><path d='M0 360 L0 318 L130 280 L250 330 L360 292 L480 322 V360Z' fill='#1e1b4b'/>", 'linear-gradient(180deg,#2e1065,#f97316)'),
    scene('bg_ocean', 'Ocean Waves', lg('s', '#0ea5e9', '#e0f2fe') + lg('w', '#0ea5e9', '#0369a1'),
      "<rect width='480' height='360' fill='url(#s)'/><circle cx='110' cy='72' r='34' fill='#fef08a'/>" + cloudG(300, 70, .9) + "<rect y='200' width='480' height='120' fill='url(#w)'/>" +
      "<ellipse cx='90' cy='232' rx='70' ry='9' fill='#7dd3fc' opacity='.7'/><ellipse cx='330' cy='262' rx='90' ry='10' fill='#7dd3fc' opacity='.6'/><ellipse cx='200' cy='296' rx='80' ry='10' fill='#bae6fd' opacity='.5'/><rect y='314' width='480' height='46' fill='#fde68a'/><ellipse cx='240' cy='320' rx='220' ry='10' fill='#fcd34d'/>", 'linear-gradient(180deg,#0ea5e9,#0369a1)'),
    scene('bg_beach', 'Tropical Beach', lg('s', '#38bdf8', '#e0f2fe') + lg('w', '#22d3ee', '#0284c7'),
      "<rect width='480' height='360' fill='url(#s)'/><circle cx='390' cy='64' r='34' fill='#fde047'/>" + cloudG(90, 66, .8) + "<rect y='196' width='480' height='82' fill='url(#w)'/><path d='M0 300 Q240 270 480 300 V360 H0Z' fill='#fde68a'/>" +
      "<ellipse cx='240' cy='296' rx='250' ry='14' fill='#fef3c7'/><rect x='108' y='186' width='14' height='112' fill='#92400e' rx='6'/><g fill='#16a34a'><ellipse cx='80' cy='176' rx='46' ry='14' transform='rotate(-20 80 176)'/><ellipse cx='152' cy='176' rx='46' ry='14' transform='rotate(20 152 176)'/><ellipse cx='115' cy='156' rx='44' ry='13'/><ellipse cx='115' cy='190' rx='40' ry='12' transform='rotate(-12 115 190)'/></g><rect x='100' y='224' width='30' height='26' fill='#fbbf24' rx='4'/>", 'linear-gradient(180deg,#38bdf8,#fde68a)'),
    scene('bg_desert', 'Sahara Dunes', lg('g', '#f59e0b', '#fef3c7'),
      "<rect width='480' height='360' fill='url(#g)'/><circle cx='360' cy='96' r='44' fill='#fff7ed'/>" + "<path d='M0 262 Q110 200 230 252 T480 238 V360 H0Z' fill='#fbbf24'/><path d='M0 302 Q150 250 300 300 T480 286 V360 H0Z' fill='#f59e0b'/><path d='M0 336 Q180 302 360 336 T480 326 V360 H0Z' fill='#d97706'/>" +
      "<g fill='#15803d'><rect x='88' y='212' width='16' height='96' rx='7'/><rect x='68' y='236' width='14' height='38' rx='6'/><rect x='110' y='226' width='14' height='44' rx='6'/><rect x='56' y='264' width='24' height='12' rx='6'/><rect x='112' y='252' width='26' height='12' rx='6'/></g>", 'linear-gradient(180deg,#f59e0b,#fde68a)'),
    scene('bg_mountains', 'Mountain Peaks', lg('g', '#60a5fa', '#e0f2fe'),
      "<rect width='480' height='360' fill='url(#g)'/>" + cloudG(90, 70, .8) + cloudG(330, 54, .6) + "<polygon points='60,300 170,110 280,300' fill='#475569'/><polygon points='170,110 142,160 162,172 178,150 196,172 212,158' fill='#f8fafc'/><polygon points='230,300 350,90 470,300' fill='#334155'/><polygon points='350,90 316,152 340,166 356,140 376,168 392,150' fill='#f1f5f9'/><polygon points='0,300 80,180 170,300' fill='#64748b'/><rect y='292' width='480' height='68' fill='#16a34a'/><ellipse cx='120' cy='300' rx='160' ry='22' fill='#22c55e'/><ellipse cx='380' cy='302' rx='150' ry='24' fill='#15803d'/>", 'linear-gradient(180deg,#60a5fa,#86efac)'),
    scene('bg_snow', 'Snowy Slopes', lg('g', '#7dd3fc', '#f0f9ff'),
      "<rect width='480' height='360' fill='url(#g)'/><circle cx='390' cy='62' r='26' fill='#fef9c3'/>" + pine(70, 228, .9, '#0f766e') + pine(160, 250, 1.1, '#115e59') + pine(390, 226, 1, '#0f766e') + pine(320, 252, .8, '#115e59') +
      "<path d='M0 286 Q120 250 240 280 T480 270 V360 H0Z' fill='#f8fafc'/><path d='M0 322 Q150 296 320 326 T480 314 V360 H0Z' fill='#e2e8f0'/>" +
      "<g fill='#ffffff'><circle cx='30' cy='40' r='3'/><circle cx='110' cy='90' r='2.5'/><circle cx='210' cy='44' r='3'/><circle cx='280' cy='110' r='2.5'/><circle cx='340' cy='150' r='3'/><circle cx='440' cy='120' r='2.5'/><circle cx='250' cy='180' r='2.5'/></g>", 'linear-gradient(180deg,#7dd3fc,#f0f9ff)'),
    scene('bg_forest', 'Misty Forest', lg('g', '#065f46', '#bbf7d0') + lg('t', '#78350f', '#451a03'),
      "<rect width='480' height='360' fill='url(#g)'/>" +
      "<g opacity='.55' fill='#064e3b'><circle cx='60' cy='150' r='74'/><circle cx='170' cy='120' r='86'/><circle cx='300' cy='140' r='80'/><circle cx='430' cy='120' r='86'/></g>" +
      "<g opacity='.9' fill='#047857'><circle cx='20' cy='190' r='66'/><circle cx='130' cy='170' r='76'/><circle cx='260' cy='186' r='70'/><circle cx='380' cy='168' r='78'/><circle cx='470' cy='200' r='60'/></g>" +
      "<g fill='url(#t)'><rect x='100' y='224' width='22' height='96'/><rect x='242' y='236' width='18' height='84'/><rect x='362' y='226' width='22' height='94'/></g>" +
      "<rect y='312' width='480' height='48' fill='#064e3b'/><ellipse cx='160' cy='316' rx='170' ry='16' fill='#065f46'/><ellipse cx='380' cy='320' rx='160' ry='16' fill='#022c22'/>", 'linear-gradient(180deg,#065f46,#86efac)'),
    scene('bg_jungle', 'Wild Jungle', lg('g', '#14532d', '#86efac'),
      "<rect width='480' height='360' fill='url(#g)'/>" +
      "<g fill='#166534'><ellipse cx='40' cy='120' rx='80' ry='30' transform='rotate(24 40 120)'/><ellipse cx='440' cy='110' rx='86' ry='32' transform='rotate(-22 440 110)'/><ellipse cx='110' cy='210' rx='70' ry='26' transform='rotate(-18 110 210)'/><ellipse cx='380' cy='222' rx='80' ry='28' transform='rotate(16 380 222)'/></g>" +
      "<g fill='#22c55e'><ellipse cx='240' cy='80' rx='76' ry='28' transform='rotate(8 240 80)'/><ellipse cx='40' cy='60' rx='70' ry='26' transform='rotate(-28 40 60)'/><ellipse cx='450' cy='56' rx='72' ry='26' transform='rotate(26 450 56)'/></g>" +
      "<g stroke='#15803d' stroke-width='5' fill='none'><path d='M150 0 Q160 60 140 120'/><path d='M330 0 Q320 70 344 130'/></g>" +
      "<path d='M0 300 Q130 280 240 300 T480 292 V360 H0Z' fill='#166534'/><g fill='#facc15'><circle cx='200' cy='322' r='5'/><circle cx='220' cy='330' r='4'/><circle cx='260' cy='318' r='5'/></g>", 'linear-gradient(180deg,#14532d,#4ade80)'),
    scene('bg_night', 'Starry Night', lg('g', '#020617', '#1e3a8a'),
      "<rect width='480' height='360' fill='url(#g)'/>" + starField(70, 1) + "<circle cx='386' cy='76' r='36' fill='#fef9c3'/><circle cx='374' cy='66' r='32' fill='#0f172a'/>" +
      "<path d='M0 360 L0 296 L90 264 L170 300 L260 256 L350 300 L430 270 L480 290 V360Z' fill='#0f172a'/><path d='M0 360 L0 328 Q120 300 250 330 T480 320 V360Z' fill='#020617'/>", 'linear-gradient(180deg,#020617,#1e3a8a)'),
    scene('bg_city', 'Sunny City', lg('g', '#38bdf8', '#e0f2fe'),
      "<rect width='480' height='360' fill='url(#g)'/>" + cloudG(70, 60, .8) + cloudG(360, 48, .6) +
      "<g><rect x='10' y='170' width='70' height='190' fill='#64748b'/><rect x='90' y='120' width='80' height='240' fill='#475569'/><rect x='180' y='190' width='64' height='170' fill='#64748b'/><rect x='254' y='96' width='86' height='264' fill='#334155'/><rect x='350' y='150' width='70' height='210' fill='#475569'/><rect x='428' y='200' width='52' height='160' fill='#64748b'/></g>" +
      "<g fill='#bae6fd' opacity='.85'>" + [30, 52, 106, 130, 154, 196, 216, 268, 292, 316, 364, 390, 442, 462].map(x => "<rect x='" + x + "' y='140' width='16' height='20'/>" + "<rect x='" + x + "' y='176' width='16' height='20'/>" + "<rect x='" + x + "' y='212' width='16' height='20'/>" + "<rect x='" + x + "' y='248' width='16' height='20'/>" + "<rect x='" + x + "' y='284' width='16' height='20'/>").join('') + "</g>" +
      "<rect y='344' width='480' height='16' fill='#334155'/><g fill='#fde047'><rect x='150' y='350' width='26' height='5'/><rect x='310' y='350' width='26' height='5'/></g>", 'linear-gradient(180deg,#38bdf8,#94a3b8)'),
    scene('bg_city_night', 'Neon City Night', lg('g', '#0f172a', '#4c1d95'),
      "<rect width='480' height='360' fill='url(#g)'/>" + starField(30, 4) + "<circle cx='400' cy='62' r='26' fill='#fef9c3'/>" +
      "<g><rect x='10' y='170' width='70' height='190' fill='#1e1b4b'/><rect x='90' y='120' width='80' height='240' fill='#111827'/><rect x='180' y='190' width='64' height='170' fill='#1e1b4b'/><rect x='254' y='96' width='86' height='264' fill='#0b1020'/><rect x='350' y='150' width='70' height='210' fill='#111827'/><rect x='428' y='200' width='52' height='160' fill='#1e1b4b'/></g>" +
      "<g fill='#fde047'>" + [26, 50, 104, 128, 152, 196, 218, 270, 294, 318, 364, 390, 444, 464].map(x => "<rect x='" + x + "' y='152' width='14' height='16' opacity='.9'/>" + "<rect x='" + x + "' y='190' width='14' height='16' opacity='.5'/>" + "<rect x='" + x + "' y='228' width='14' height='16' opacity='.8'/>" + "<rect x='" + x + "' y='266' width='14' height='16' opacity='.4'/>" + "<rect x='" + x + "' y='304' width='14' height='16' opacity='.7'/>").join('') + "</g>" +
      "<g fill='#f472b6' opacity='.85'><rect x='254' y='112' width='86' height='8'/><rect x='262' y='132' width='70' height='30'/></g><text x='297' y='154' font-family='Arial' font-size='15' font-weight='bold' fill='#fff' text-anchor='middle'>ARCADE</text>" +
      "<rect y='344' width='480' height='16' fill='#0b1020'/>", 'linear-gradient(180deg,#0f172a,#4c1d95)'),
    scene('bg_castle', 'Royal Castle', lg('g', '#6366f1', '#fbcfe8'),
      "<rect width='480' height='360' fill='url(#g)'/>" + cloudG(90, 70, .8) + cloudG(380, 60, .6) +
      "<rect y='286' width='480' height='74' fill='#16a34a'/><g fill='#cbd5e1'><rect x='110' y='200' width='260' height='96'/><rect x='86' y='150' width='54' height='146'/><rect x='340' y='150' width='54' height='146'/><rect x='200' y='144' width='80' height='152'/></g>" +
      "<g fill='#b91c1c'><polygon points='80,150 113,104 146,150'/><polygon points='334,150 367,104 400,150'/><polygon points='194,144 240,92 286,144'/></g>" +
      "<g fill='#7f1d1d'><rect x='226' y='236' width='28' height='60' rx='14'/><rect x='104' y='186' width='14' height='24'/><rect x='360' y='186' width='14' height='24'/></g>" +
      "<g fill='#fbbf24'><rect x='113' y='100' width='4' height='40'/><polygon points='117,100 146,108 117,116'/><rect x='240' y='88' width='4' height='44'/><polygon points='244,88 276,96 244,104'/></g>", 'linear-gradient(180deg,#6366f1,#fbcfe8)'),
    scene('bg_cave', 'Crystal Cave', lg('g', '#1c1917', '#44403c'),
      "<rect width='480' height='360' fill='url(#g)'/>" +
      "<g fill='#292524'><polygon points='0,0 80,0 30,120'/><polygon points='90,0 190,0 130,150'/><polygon points='220,0 310,0 270,110'/><polygon points='340,0 430,0 380,140'/><polygon points='450,0 480,0 480,100'/></g>" +
      "<g fill='#57534e'><polygon points='40,360 90,270 140,360'/><polygon points='160,360 220,240 280,360'/><polygon points='300,360 350,280 400,360'/><polygon points='420,360 460,290 480,360'/></g>" +
      "<g fill='#22d3ee' opacity='.85'><polygon points='180,260 196,300 184,330 172,300'/><polygon points='310,212 328,250 314,286 298,250'/><polygon points='80,300 94,330 84,352 72,328'/><polygon points='400,250 414,284 402,310 390,284'/></g>" +
      "<ellipse cx='240' cy='352' rx='230' ry='14' fill='#0c0a09' opacity='.5'/>", 'linear-gradient(180deg,#1c1917,#44403c)'),
    scene('bg_lava', 'Lava Volcano', lg('g', '#1c1917', '#7f1d1d') + lg('l', '#fbbf24', '#dc2626'),
      "<rect width='480' height='360' fill='url(#g)'/><polygon points='70,300 220,90 370,300' fill='#450a0a'/><polygon points='170,160 220,90 270,160 250,150 230,172 210,150 190,168' fill='#f97316'/>" +
      "<path d='M190 120 Q214 170 206 220 Q198 268 236 300' stroke='#fb923c' stroke-width='14' fill='none' stroke-linecap='round'/>" +
      "<rect y='300' width='480' height='60' fill='url(#l)'/><g fill='#fde68a' opacity='.8'><ellipse cx='90' cy='318' rx='40' ry='6'/><ellipse cx='300' cy='332' rx='60' ry='7'/><ellipse cx='420' cy='314' rx='34' ry='5'/></g>" +
      "<g fill='#1c1917' opacity='.8'><circle cx='70' cy='70' r='16'/><circle cx='96' cy='46' r='20'/><circle cx='128' cy='28' r='14'/></g>", 'linear-gradient(180deg,#1c1917,#dc2626)'),
    scene('bg_space', 'Outer Space', lg('g', '#020617', '#312e81'),
      "<rect width='480' height='360' fill='url(#g)'/>" + starField(90, 7) + "<circle cx='350' cy='130' r='58' fill='#f97316'/><ellipse cx='350' cy='130' rx='88' ry='20' fill='none' stroke='#fde68a' stroke-width='7' transform='rotate(-18 350 130)'/><ellipse cx='350' cy='130' rx='88' ry='20' fill='none' stroke='#f97316' stroke-width='3' transform='rotate(-18 350 130)'/>" +
      "<circle cx='350' cy='114' r='13' fill='#fdba74' opacity='.7'/><circle cx='366' cy='150' r='9' fill='#fdba74' opacity='.6'/><circle cx='328' cy='146' r='7' fill='#fdba74' opacity='.6'/><circle cx='96' cy='250' r='26' fill='#38bdf8'/><circle cx='88' cy='242' r='8' fill='#7dd3fc'/><circle cx='106' cy='258' r='6' fill='#0ea5e9'/>", 'linear-gradient(180deg,#020617,#312e81)'),
    scene('bg_galaxy', 'Galaxy Nebula', lg('g', '#0f172a', '#581c87'),
      "<rect width='480' height='360' fill='url(#g)'/>" +
      "<ellipse cx='150' cy='210' rx='210' ry='90' fill='#a855f7' opacity='.3' transform='rotate(-24 150 210)'/><ellipse cx='340' cy='120' rx='190' ry='80' fill='#ec4899' opacity='.25' transform='rotate(18 340 120)'/><ellipse cx='260' cy='260' rx='170' ry='60' fill='#38bdf8' opacity='.25' transform='rotate(-8 260 260)'/>" + starField(100, 11) +
      "<circle cx='250' cy='190' r='6' fill='#fff'/><circle cx='250' cy='190' r='16' fill='#fff' opacity='.25'/>", 'linear-gradient(180deg,#0f172a,#581c87)'),
    scene('bg_underwater', 'Deep Underwater', lg('g', '#0e7490', '#082f49'),
      "<rect width='480' height='360' fill='url(#g)'/><ellipse cx='240' cy='-20' rx='320' ry='120' fill='#22d3ee' opacity='.25'/>" +
      "<g fill='#67e8f9' opacity='.35'><circle cx='70' cy='120' r='12'/><circle cx='90' cy='84' r='7'/><circle cx='380' cy='160' r='16'/><circle cx='408' cy='112' r='9'/><circle cx='250' cy='70' r='8'/><circle cx='160' cy='230' r='6'/></g>" +
      "<g fill='#22c55e'><path d='M50 360 Q70 300 44 250 Q76 290 78 360Z'/><path d='M96 360 Q70 310 104 268 Q120 320 112 360Z'/><path d='M400 360 Q424 296 396 246 Q432 296 430 360Z'/><path d='M446 360 Q420 310 456 272 Q468 320 462 360Z'/></g>" +
      "<path d='M0 330 Q120 300 240 328 T480 318 V360 H0Z' fill='#ca8a04' opacity='.7'/><g fill='#fb923c'><polygon points='210,180 260,160 260,200'/><polygon points='260,160 300,140 300,220 260,200'/><circle cx='225' cy='178' r='3' fill='#0f172a'/></g>", 'linear-gradient(180deg,#0e7490,#082f49)'),
    scene('bg_candy', 'Candy Land', lg('g', '#fbcfe8', '#c4b5fd'),
      "<rect width='480' height='360' fill='url(#g)'/>" +
      "<g opacity='.7'>" + [[60, 80, 44, '#f9a8d4'], [180, 50, 30, '#fde68a'], [300, 90, 50, '#a5b4fc'], [420, 60, 36, '#f9a8d4'], [120, 180, 26, '#fde68a'], [380, 190, 30, '#fbcfe8']].map(c => "<circle cx='" + c[0] + "' cy='" + c[1] + "' r='" + c[2] + "' fill='" + c[3] + "'/>").join('') + "</g>" +
      "<path d='M0 280 Q120 240 240 280 T480 270 V360 H0Z' fill='#f472b6'/><path d='M0 316 Q140 286 280 318 T480 306 V360 H0Z' fill='#ec4899'/>" +
      "<g><rect x='70' y='236' width='10' height='70' fill='#fff'/><circle cx='75' cy='222' r='32' fill='#fff'/><circle cx='75' cy='222' r='22' fill='none' stroke='#f472b6' stroke-width='6'/><circle cx='75' cy='222' r='10' fill='none' stroke='#f472b6' stroke-width='5'/><rect x='390' y='246' width='10' height='60' fill='#fff'/><circle cx='395' cy='232' r='28' fill='#fff'/><circle cx='395' cy='232' r='18' fill='none' stroke='#a855f7' stroke-width='6'/><circle cx='395' cy='232' r='7' fill='none' stroke='#a855f7' stroke-width='4'/></g>", 'linear-gradient(135deg,#fbcfe8,#c4b5fd)'),
    scene('bg_grid', 'Blueprint Grid', lg('g', '#e0f2fe', '#f8fafc') + "<pattern id='gr' width='24' height='24' patternUnits='userSpaceOnUse'><path d='M24 0H0V24' fill='none' stroke='#7dd3fc' stroke-width='1'/></pattern>",
      "<rect width='480' height='360' fill='url(#g)'/><rect width='480' height='360' fill='url(#gr)' opacity='.8'/><g fill='none' stroke='#0284c7' stroke-width='3'><rect x='60' y='60' width='120' height='80' rx='8'/><circle cx='340' cy='110' r='50'/><polygon points='240,300 290,210 340,300'/></g><g fill='#0369a1'><rect x='230' y='50' width='70' height='16' rx='8'/><rect x='400' y='200' width='40' height='40' rx='8'/></g>", 'linear-gradient(180deg,#e0f2fe,#f8fafc)'),
    scene('bg_dojo', 'Training Dojo', lg('g', '#fef3c7', '#fde68a'),
      "<rect width='480' height='360' fill='url(#g)'/><circle cx='240' cy='140' r='74' fill='#dc2626' opacity='.9'/>" +
      "<g fill='#fff7ed' opacity='.92'><rect x='20' y='40' width='90' height='130'/><rect x='370' y='40' width='90' height='130'/></g><g stroke='#d6d3d1' stroke-width='4'><path d='M65 40V170M20 105H110M415 40V170M370 105H460'/></g>" +
      "<g fill='#92400e'><rect y='214' width='480' height='8'/><rect y='262' width='480' height='8'/><rect y='310' width='480' height='8'/></g><rect y='214' width='480' height='146' fill='#b45309' opacity='.35'/><rect y='346' width='480' height='14' fill='#78350f'/>", 'linear-gradient(180deg,#fef3c7,#b45309)'),
    scene('bg_rain', 'Rainy Day', lg('g', '#64748b', '#cbd5e1'),
      "<rect width='480' height='360' fill='url(#g)'/><g fill='#94a3b8'><ellipse cx='120' cy='78' rx='90' ry='34'/><ellipse cx='210' cy='60' rx='80' ry='40'/><ellipse cx='330' cy='82' rx='96' ry='36'/><ellipse cx='430' cy='66' rx='60' ry='30'/></g>" +
      "<g stroke='#e0f2fe' stroke-width='3' stroke-linecap='round' opacity='.75'>" + Array.from({ length: 36 }, (_, i) => { const x = (i * 53 + 17) % 480, y = 100 + ((i * 37) % 220); return "<line x1='" + x + "' y1='" + y + "' x2='" + (x - 8) + "' y2='" + (y + 22) + "'/>"; }).join('') + "</g>" +
      "<rect y='300' width='480' height='60' fill='#475569'/><g fill='#94a3b8' opacity='.7'><ellipse cx='100' cy='322' rx='60' ry='6'/><ellipse cx='300' cy='336' rx='80' ry='7'/><ellipse cx='420' cy='318' rx='44' ry='5'/></g>", 'linear-gradient(180deg,#64748b,#94a3b8)'),
    scene('bg_thunder', 'Thunderstorm', lg('g', '#1e1b4b', '#475569'),
      "<rect width='480' height='360' fill='url(#g)'/><g fill='#0f172a'><ellipse cx='110' cy='72' rx='100' ry='40'/><ellipse cx='230' cy='52' rx='110' ry='46'/><ellipse cx='360' cy='76' rx='110' ry='42'/></g>" +
      "<polygon points='250,70 210,170 246,170 200,280 290,150 252,150 300,70' fill='#fde047'/><polygon points='250,70 210,170 246,170 200,280 290,150 252,150 300,70' fill='none' stroke='#fff' stroke-width='3' opacity='.6'/>" +
      "<g stroke='#93c5fd' stroke-width='3' opacity='.6'>" + Array.from({ length: 26 }, (_, i) => { const x = (i * 71 + 23) % 480, y = 140 + ((i * 41) % 170); return "<line x1='" + x + "' y1='" + y + "' x2='" + (x - 10) + "' y2='" + (y + 26) + "'/>"; }).join('') + "</g><rect y='322' width='480' height='38' fill='#1e293b'/>", 'linear-gradient(180deg,#1e1b4b,#475569)'),
    scene('bg_rainbow', 'Rainbow Sky', lg('g', '#7dd3fc', '#e0f2fe'),
      "<rect width='480' height='360' fill='url(#g)'/>" +
      "<g fill='none' stroke-width='12'><path d='M40 340 A200 180 0 0 1 440 340' stroke='#ef4444'/><path d='M60 340 A180 162 0 0 1 420 340' stroke='#f97316'/><path d='M80 340 A160 144 0 0 1 400 340' stroke='#facc15'/><path d='M100 340 A140 126 0 0 1 380 340' stroke='#22c55e'/><path d='M120 340 A120 108 0 0 1 360 340' stroke='#3b82f6'/><path d='M140 340 A100 90 0 0 1 340 340' stroke='#a855f7'/></g>" +
      cloudG(70, 300, 1.1) + cloudG(330, 300, 1.1) + "<rect y='338' width='480' height='22' fill='#86efac'/>", 'linear-gradient(180deg,#7dd3fc,#e0f2fe)'),
    scene('bg_autumn', 'Autumn Park', lg('g', '#f59e0b', '#fef3c7'),
      "<rect width='480' height='360' fill='url(#g)'/>" +
      "<g fill='#b45309'><rect x='110' y='190' width='22' height='120' rx='6'/><rect x='340' y='210' width='20' height='100' rx='6'/></g>" +
      "<g fill='#ea580c'><circle cx='121' cy='160' r='66'/><circle cx='70' cy='190' r='44'/><circle cx='176' cy='188' r='46'/></g><g fill='#f97316'><circle cx='140' cy='128' r='40'/><circle cx='350' cy='186' r='54'/><circle cx='394' cy='206' r='36'/></g><g fill='#fbbf24'><circle cx='110' cy='160' r='28'/><circle cx='352' cy='176' r='26'/></g>" +
      "<path d='M0 306 Q140 280 280 308 T480 298 V360 H0Z' fill='#b45309'/><g fill='#ef4444'><ellipse cx='230' cy='210' rx='7' ry='4' transform='rotate(24 230 210)'/><ellipse cx='270' cy='250' rx='7' ry='4' transform='rotate(-30 270 250)'/><ellipse cx='60' cy='250' rx='7' ry='4' transform='rotate(12 60 250)'/></g>", 'linear-gradient(180deg,#f59e0b,#fef3c7)'),
    scene('bg_cherry', 'Cherry Blossom', lg('g', '#fce7f3', '#e0e7ff'),
      "<rect width='480' height='360' fill='url(#g)'/>" +
      "<path d='M70 360 Q110 290 150 240 Q170 200 200 170' stroke='#78350f' stroke-width='22' fill='none' stroke-linecap='round'/><path d='M150 240 Q190 220 250 230' stroke='#78350f' stroke-width='12' fill='none' stroke-linecap='round'/>" +
      "<g fill='#f9a8d4'><circle cx='200' cy='140' r='52'/><circle cx='150' cy='170' r='40'/><circle cx='250' cy='190' r='40'/><circle cx='270' cy='130' r='34'/><circle cx='120' cy='140' r='30'/><circle cx='220' cy='200' r='34'/></g><g fill='#fbcfe8'><circle cx='190' cy='130' r='22'/><circle cx='252' cy='150' r='18'/><circle cx='160' cy='200' r='16'/></g>" +
      "<path d='M0 316 Q160 292 320 318 T480 306 V360 H0Z' fill='#86efac'/><g fill='#f9a8d4'><ellipse cx='320' cy='240' rx='6' ry='4' transform='rotate(30 320 240)'/><ellipse cx='360' cy='280' rx='6' ry='4' transform='rotate(-20 360 280)'/><ellipse cx='410' cy='220' rx='6' ry='4' transform='rotate(10 410 220)'/><ellipse cx='300' cy='180' rx='6' ry='4' transform='rotate(-30 300 180)'/></g>", 'linear-gradient(180deg,#fce7f3,#e0e7ff)'),
    scene('bg_farm', 'Barnyard Farm', lg('g', '#38bdf8', '#e0f2fe'),
      "<rect width='480' height='360' fill='url(#g)'/>" + cloudG(80, 60, .8) + "<circle cx='410' cy='58' r='32' fill='#fde047'/>" +
      "<path d='M0 262 Q240 232 480 262 V360 H0Z' fill='#4ade80'/>" +
      "<g><rect x='290' y='160' width='130' height='110' fill='#dc2626'/><polygon points='278,160 355,104 432,160' fill='#7f1d1d'/><rect x='335' y='212' width='40' height='58' fill='#7f1d1d'/><path d='M335 212 H375 M335 270 L375 212 M375 270 L335 212' stroke='#fca5a5' stroke-width='4'/><rect x='308' y='186' width='22' height='22' fill='#fef3c7'/><rect x='380' y='186' width='22' height='22' fill='#fef3c7'/></g>" +
      "<g stroke='#a16207' stroke-width='6'><path d='M30 280 V226 M70 286 V230 M110 280 V226 M150 286 V232 M190 280 V228'/></g><g fill='#fde68a'><rect x='8' y='262' width='200' height='10' rx='5'/></g>" +
      "<circle cx='120' cy='150' r='24' fill='#fff'/><circle cx='146' cy='140' r='14' fill='#fff'/><circle cx='136' cy='150' r='4' fill='#1e293b'/>", 'linear-gradient(180deg,#38bdf8,#4ade80)'),
    scene('bg_track', 'Race Track', lg('g', '#38bdf8', '#e0f2fe'),
      "<rect width='480' height='360' fill='url(#g)'/>" + cloudG(80, 56, .7) + cloudG(380, 48, .6) +
      "<rect y='170' width='480' height='190' fill='#16a34a'/><ellipse cx='240' cy='272' rx='252' ry='112' fill='none' stroke='#ea580c' stroke-width='46'/><ellipse cx='240' cy='272' rx='252' ry='112' fill='none' stroke='#fff' stroke-width='4' stroke-dasharray='16 18'/><ellipse cx='240' cy='272' rx='150' ry='62' fill='#22c55e'/><polygon points='40,190 40,150 70,150 70,160 56,160 56,190' fill='#fff'/><rect x='40' y='190' width='30' height='8' fill='#fff'/><polygon points='440,352 440,392 410,392 410,382 424,382 424,352' fill='#fff'/>", 'linear-gradient(180deg,#38bdf8,#16a34a)'),
    scene('bg_library', 'Cozy Library', lg('g', '#78350f', '#fde68a'),
      "<rect width='480' height='360' fill='#fef3c7'/><rect y='250' width='480' height='110' fill='#92400e'/><g fill='#78350f'><rect x='20' y='30' width='190' height='210' rx='6'/><rect x='270' y='30' width='190' height='210' rx='6'/></g>" +
      "<g>" + Array.from({ length: 5 }, (_, r) => { let s = ''; const cols = ['#ef4444', '#f97316', '#22c55e', '#3b82f6', '#a855f7', '#facc15', '#ec4899', '#14b8a6']; for (let i = 0; i < 8; i++) { s += "<rect x='" + (34 + i * 20) + "' y='" + (48 + r * 38) + "' width='16' height='28' rx='2' fill='" + cols[(i + r * 3) % cols.length] + "'/>"; s += "<rect x='" + (284 + i * 20) + "' y='" + (48 + r * 38) + "' width='16' height='28' rx='2' fill='" + cols[(i * 2 + r + 3) % cols.length] + "'/>"; } return s; }).join('') + "</g>" +
      "<g fill='#b45309'><rect x='20' y='84' width='190' height='6'/><rect x='20' y='122' width='190' height='6'/><rect x='20' y='160' width='190' height='6'/><rect x='20' y='198' width='190' height='6'/><rect x='270' y='84' width='190' height='6'/><rect x='270' y='122' width='190' height='6'/><rect x='270' y='160' width='190' height='6'/><rect x='270' y='198' width='190' height='6'/></g>" +
      "<ellipse cx='240' cy='276' rx='70' ry='16' fill='#f59e0b'/><rect x='234' y='286' width='12' height='40' fill='#78350f'/>", 'linear-gradient(180deg,#fde68a,#92400e)'),
    scene('bg_pixel_sky', 'Pixel Sky', lg('g', '#0ea5e9', '#bae6fd'),
      "<rect width='480' height='360' fill='url(#g)'/><g fill='#fde047'><rect x='372' y='44' width='24' height='24'/><rect x='360' y='56' width='48' height='24'/><rect x='372' y='80' width='24' height='24'/><rect x='384' y='68' width='24' height='24'/><rect x='360' y='68' width='24' height='24'/></g>" +
      "<g fill='#fff'><rect x='60' y='80' width='84' height='20'/><rect x='76' y='64' width='52' height='16'/><rect x='100' y='96' width='64' height='16'/><rect x='300' y='140' width='70' height='16'/><rect x='316' y='128' width='40' height='12'/><rect x='180' y='160' width='50' height='12'/></g>" +
      "<g fill='#16a34a'><rect y='300' width='480' height='60'/><rect x='0' y='284' width='90' height='16'/><rect x='110' y='292' width='120' height='16'/><rect x='260' y='282' width='80' height='18'/><rect x='360' y='292' width='120' height='16'/></g><g fill='#15803d'><rect x='30' y='316' width='8' height='24'/><rect x='54' y='320' width='8' height='20'/><rect x='290' y='314' width='8' height='26'/><rect x='420' y='320' width='8' height='20'/></g>", 'linear-gradient(180deg,#0ea5e9,#bae6fd)')
  ];

  const ALL = [].concat(EMOJI, PIXEL, BACKDROPS);
  const BY_ID = {};
  ALL.forEach(a => { BY_ID[a.id] = a; });

  function get(id) { return BY_ID[id] || null; }

  function search(query, kind) {
    const q = String(query || '').trim().toLowerCase();
    return ALL.filter(a => {
      if (kind && a.kind !== kind) return false;
      if (!q) return true;
      return a.tags.indexOf(q) !== -1;
    });
  }

  global.CrashAssets = {
    EMOJI: EMOJI, PIXEL: PIXEL, BACKDROPS: BACKDROPS, ALL: ALL,
    counts: { emoji: EMOJI.length, pixel: PIXEL.length, backdrops: BACKDROPS.length, total: ALL.length },
    get: get, search: search
  };
})(window);
