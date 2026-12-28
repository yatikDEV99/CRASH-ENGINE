/* Crash Engine — built-in demo games (also used as starter examples).
 * They are ordinary project JSON, so "Open in editor" remixes them like any published game.
 */
(function (global) {
  'use strict';
  const DEFS = global.BLOCK_DEFS;

  let counter = 0;
  function nextId() { return 'd' + (++counter); }

  /**
   * B(type, inputs, fields, extra)
   *   inputs: { NAME: literal | reporterBlock }
   *   fields: { NAME: value }
   *   extra:  { body: [...], else: [...] }
   */
  function B(type, inputs, fields, extra) {
    const def = DEFS[type];
    if (!def) throw new Error('Unknown block: ' + type);
    const b = { id: nextId(), type, inputs: {}, fields: {} };
    if (def.inputs) {
      Object.keys(def.inputs).forEach(name => {
        const idef = def.inputs[name];
        const v = inputs && Object.prototype.hasOwnProperty.call(inputs, name) ? inputs[name] : idef.default;
        if (v && typeof v === 'object' && v.type) b.inputs[name] = { value: String(idef.default === undefined ? '' : idef.default), block: v };
        else b.inputs[name] = { value: String(v === undefined ? '' : v), block: null };
      });
    }
    if (def.fields) {
      Object.keys(def.fields).forEach(name => {
        if (fields && Object.prototype.hasOwnProperty.call(fields, name)) b.fields[name] = fields[name];
        else {
          const fdef = def.fields[name];
          if (fdef.kind === 'color') b.fields[name] = fdef.default;
          else {
            const opts = global.CrashBlocks.fieldOptions(fdef, { sprites: [], variables: [], broadcasts: [] }, null);
            b.fields[name] = opts.length ? opts[0].v : '';
          }
        }
      });
    }
    if (extra) Object.keys(extra).forEach(k => { b[k] = extra[k]; });
    return b;
  }

  function sprite(o) {
    return {
      id: o.id, name: o.name, x: o.x || 0, y: o.y || 0,
      direction: o.direction === undefined ? 90 : o.direction,
      size: o.size === undefined ? 100 : o.size,
      visible: o.visible !== false,
      costume: o.costume || '🐱',
      scripts: o.scripts || []
    };
  }

  function project(o) {
    return {
      format: 'crash-engine/1',
      id: o.id,
      publishedSlug: null,
      title: o.title,
      author: o.author || 'Crash Engine',
      description: o.description || '',
      createdAt: o.createdAt, updatedAt: o.updatedAt,
      stage: { backdrop: o.backdrop || 'sky' },
      variables: o.variables || [],
      broadcasts: o.broadcasts || [],
      assets: o.assets || [],
      logo: o.logo || '',
      sprites: o.sprites
    };
  }

  /** Copy a built-in Asset Store picture into a project's own assets list. */
  function storeAsset(id, kind) {
    const store = global.CrashAssets;
    const a = store && typeof store.get === 'function' ? store.get(id) : null;
    if (!a) throw new Error('Missing Asset Store item: ' + id);
    return {
      id: 'a_' + id, name: a.name || id, data: a.data, w: a.w || 0, h: a.h || 0,
      kind: kind || (a.kind === 'backdrop' ? 'backdrop' : a.kind === 'pixel' ? 'pixel' : 'sprite')
    };
  }

  // ---------------------------------------------------------------------------
  // 1) Star Catcher — catch falling stars with the cat.
  // ---------------------------------------------------------------------------
  const starCatcher = project({
    id: 'demo-star-catcher',
    title: 'Star Catcher',
    description: 'Move the cat with ← → and catch falling stars. Can you score 10 points?',
    createdAt: 1735000000000, updatedAt: 1735000000000,
    backdrop: 'night',
    variables: [{ id: 'v_score', name: 'score', value: 0 }],
    sprites: [
      sprite({
        id: 's_star', name: 'Star', x: 0, y: 160, size: 80, costume: '⭐',
        scripts: [[
          B('events_whenflagclicked'),
          B('arcade_setgravity', { VALUE: 0 }),
          B('control_forever', {}, {}, {
            body: [
              B('motion_changey', { DY: -5 }),
              B('control_if', { COND: B('sensing_touching', {}, { TARGET: 's_cat' }) }, {}, {
                body: [
                  B('variables_change', { VALUE: 1 }, { VAR: 'v_score' }),
                  B('sound_play', {}, { SOUND: 'coin' }),
                  B('motion_gotoxy', { X: B('operator_random', { FROM: -210, TO: 210 }), Y: 170 }, {})
                ]
              }),
              B('control_if', { COND: B('operator_lt', { A: B('motion_yposition'), B: -175 }) }, {}, {
                body: [
                  B('motion_gotoxy', { X: B('operator_random', { FROM: -210, TO: 210 }), Y: 170 }, {})
                ]
              })
            ]
          })
        ]]
      }),
      sprite({
        id: 's_cat', name: 'Cat', x: 0, y: -120, size: 100, costume: '🐱',
        scripts: [
          [
            B('events_whenflagclicked'),
            B('arcade_setgravity', { VALUE: 0 }),
            B('variables_set', { VALUE: '0' }, { VAR: 'v_score' }),
            B('control_forever', {}, {}, {
              body: [
                B('control_if', { COND: B('sensing_keypressed', {}, { KEY: 'left arrow' }) }, {}, {
                  body: [B('motion_changex', { DX: -10 })]
                }),
                B('control_if', { COND: B('sensing_keypressed', {}, { KEY: 'right arrow' }) }, {}, {
                  body: [B('motion_changex', { DX: 10 })]
                }),
                B('motion_ifonedgebounce')
              ]
            })
          ],
          [
            B('events_whenclicked'),
            B('looks_sayfor', { MESSAGE: 'Meow!', SECS: 1 })
          ]
        ]
      })
    ]
  });

  // ---------------------------------------------------------------------------
  // 2) Dance Party — press space to broadcast "dance" and make everyone move.
  // ---------------------------------------------------------------------------
  const danceParty = project({
    id: 'demo-dance-party',
    title: 'Dance Party',
    description: 'Click the green flag, then press SPACE to start the dance. Click a dancer for a surprise.',
    createdAt: 1735000000000, updatedAt: 1735000000000,
    backdrop: 'candy',
    broadcasts: ['dance'],
    sprites: [
      sprite({
        id: 's_dancer', name: 'Dancer', x: -100, y: 0, size: 100, costume: '💃',
        scripts: [
          [
            B('events_whenflagclicked'),
            B('arcade_setgravity', { VALUE: 0 }),
            B('control_forever', {}, {}, {
              body: [
                B('control_repeat', { TIMES: 10 }, {}, { body: [B('looks_changeeffect', { VALUE: 6 }, { EFFECT: 'ghost' })] }),
                B('control_repeat', { TIMES: 10 }, {}, { body: [B('looks_changeeffect', { VALUE: -6 }, { EFFECT: 'ghost' })] })
              ]
            })
          ],
          [
            B('events_whenkeypressed', {}, { KEY: 'space' }),
            B('events_broadcast', {}, { MSG: 'dance' })
          ],
          [
            B('events_whenbroadcast', {}, { MSG: 'dance' }),
            B('control_repeat', { TIMES: 8 }, {}, {
              body: [
                B('motion_turnright', { DEGREES: 45 }),
                B('sound_play', {}, { SOUND: 'pop' })
              ]
            }),
            B('looks_sayfor', { MESSAGE: 'Woo!', SECS: 1 })
          ]
        ]
      }),
      sprite({
        id: 's_robot', name: 'Robot', x: 100, y: 0, size: 100, costume: '🤖',
        scripts: [
          [
            B('events_whenflagclicked'),
            B('arcade_setgravity', { VALUE: 0 }),
            B('control_forever', {}, {}, {
              body: [
                B('control_repeat', { TIMES: 5 }, {}, { body: [B('looks_changesize', { CHANGE: 5 })] }),
                B('control_repeat', { TIMES: 5 }, {}, { body: [B('looks_changesize', { CHANGE: -5 })] })
              ]
            })
          ],
          [
            B('events_whenbroadcast', {}, { MSG: 'dance' }),
            B('control_repeat', { TIMES: 4 }, {}, {
              body: [
                B('motion_changey', { DY: 30 }),
                B('motion_changey', { DY: -30 }),
                B('sound_play', {}, { SOUND: 'laser' })
              ]
            })
          ]
        ]
      })
    ]
  });

  // ---------------------------------------------------------------------------
  // 3) Pen Painter — a tiny turtle that draws with pen blocks.
  // ---------------------------------------------------------------------------
  const penPainter = project({
    id: 'demo-pen-painter',
    title: 'Pen Painter',
    description: 'A bee draws a glowing pattern with pen blocks. Click the bee to change its turn.',
    createdAt: 1735000000000, updatedAt: 1735000000000,
    backdrop: 'space',
    sprites: [
      sprite({
        id: 's_bee', name: 'Bee', x: 0, y: 0, size: 70, costume: '🐝',
        scripts: [
          [
            B('events_whenflagclicked'),
            B('arcade_setgravity', { VALUE: 0 }),
            B('pen_clear'),
            B('pen_setsize', { SIZE: 4 }),
            B('pen_setcolor', {}, { COLOR: '#fbbf24' }),
            B('motion_gotoxy', { X: 0, Y: 0 }),
            B('motion_pointindirection', { DIRECTION: 90 }),
            B('pen_down'),
            B('control_forever', {}, {}, {
              body: [
                B('motion_movesteps', { STEPS: 10 }),
                B('motion_turnright', { DEGREES: 7 })
              ]
            })
          ],
          [
            B('events_whenclicked'),
            B('motion_turnleft', { DEGREES: 90 }),
            B('pen_setcolor', {}, { COLOR: '#38bdf8' })
          ]
        ]
      })
    ]
  });

  // ---------------------------------------------------------------------------
  // 4) Sky Hopper — Arcade physics + Asset Store pixel art + cloning-free classic platformer.
  //    Shows gravity, jumping, ground level, lives, "when touching", shake and flash.
  // ---------------------------------------------------------------------------
  function buildSkyHopper() {
    const slime = storeAsset('px_slime');
    const coin = storeAsset('px_coin');
    const bomb = storeAsset('px_bomb');
    const sky = storeAsset('bg_pixel_sky', 'backdrop');
    const GROUND = -128;
    const HERO = 's_hero';
    return project({
      id: 'demo-sky-hopper',
      title: 'Sky Hopper',
      description: 'A slime hops across floating skies! Move with ← →, jump with SPACE or ↑. Grab coins, dodge the bomb — you have 3 lives.',
      createdAt: 1735000000000, updatedAt: 1735000000000,
      backdrop: 'asset:' + sky.id,
      logo: slime.data,
      assets: [slime, coin, bomb, sky],
      variables: [{ id: 'v_score', name: 'score', value: 0 }],
      broadcasts: ['respawn'],
      sprites: [
        sprite({
          id: HERO, name: 'Slime', x: -150, y: GROUND, size: 100, costume: 'asset:' + slime.id,
          scripts: [
            [
              B('events_whenflagclicked'),
              B('arcade_setgravity', { VALUE: 1 }),
              B('arcade_setground', { Y: GROUND }),
              B('arcade_setjumppower', { VALUE: 430 }),
              B('arcade_setlives', { LIVES: 3 }),
              B('arcade_setvx', { VX: 0 }),
              B('arcade_setvy', { VY: 0 }),
              B('motion_gotoxy', { X: -150, Y: GROUND }),
              B('variables_set', { VALUE: '0' }, { VAR: 'v_score' }),
              B('control_forever', {}, {}, {
                body: [
                  B('control_if', { COND: B('sensing_keypressed', {}, { KEY: 'left arrow' }) }, {}, {
                    body: [B('arcade_setvx', { VX: -130 })]
                  }),
                  B('control_if', { COND: B('sensing_keypressed', {}, { KEY: 'right arrow' }) }, {}, {
                    body: [B('arcade_setvx', { VX: 130 })]
                  }),
                  B('control_if', {
                    COND: B('operator_and', {
                      A: B('operator_not', { COND: B('sensing_keypressed', {}, { KEY: 'left arrow' }) }),
                      B: B('operator_not', { COND: B('sensing_keypressed', {}, { KEY: 'right arrow' }) })
                    })
                  }, {}, { body: [B('arcade_setvx', { VX: 0 })] }),
                  B('control_if', {
                    COND: B('operator_or', {
                      A: B('sensing_keypressed', {}, { KEY: 'space' }),
                      B: B('sensing_keypressed', {}, { KEY: 'up arrow' })
                    })
                  }, {}, { body: [B('arcade_jump')] }),
                  B('control_if', { COND: B('operator_lt', { A: B('motion_xposition'), B: -195 }) }, {}, {
                    body: [B('motion_setx', { X: 190 })]
                  }),
                  B('control_if', { COND: B('operator_gt', { A: B('motion_xposition'), B: 195 }) }, {}, {
                    body: [B('motion_setx', { X: -190 })]
                  }),
                  B('control_if', { COND: B('arcade_gameover') }, {}, {
                    body: [
                      B('looks_say', { MESSAGE: 'Game over! Press 🏁 to play again.' }),
                      B('control_stop', {}, { TARGET: 'all' })
                    ]
                  })
                ]
              })
            ],
            [
              B('events_whenbroadcast', {}, { MSG: 'respawn' }),
              B('arcade_changelives', { VALUE: -1 }),
              B('motion_gotoxy', { X: -150, Y: GROUND - 20 }),
              B('arcade_setvx', { VX: 0 }),
              B('arcade_setvy', { VY: 0 })
            ]
          ]
        }),
        sprite({
          id: 's_coin', name: 'Coin', x: 60, y: 110, size: 70, costume: 'asset:' + coin.id,
          scripts: [
            [
              B('events_whenflagclicked'),
              B('arcade_setgravity', { VALUE: 0 }),
              B('motion_gotoxy', { X: 60, Y: 110 })
            ],
            [
              B('events_when_touching', {}, { TARGET: HERO }),
              B('variables_change', { VALUE: 1 }, { VAR: 'v_score' }),
              B('sound_play', {}, { SOUND: 'coin' }),
              B('motion_gotoxy', {
                X: B('operator_random', { FROM: -170, TO: 170 }),
                Y: B('operator_random', { FROM: 60, TO: 150 })
              }, {})
            ]
          ]
        }),
        sprite({
          id: 's_bomb', name: 'Bomb', x: 150, y: GROUND - 2, size: 90, costume: 'asset:' + bomb.id,
          scripts: [
            [
              B('events_whenflagclicked'),
              B('arcade_setgravity', { VALUE: 0 }),
              B('motion_gotoxy', { X: 150, Y: GROUND - 2 }),
              B('arcade_setvx', { VX: -85 }),
              B('control_forever', {}, {}, {
                body: [
                  B('control_if', { COND: B('operator_lt', { A: B('motion_xposition'), B: -70 }) }, {}, {
                    body: [B('arcade_setvx', { VX: 85 })]
                  }),
                  B('control_if', { COND: B('operator_gt', { A: B('motion_xposition'), B: 150 }) }, {}, {
                    body: [B('arcade_setvx', { VX: -85 })]
                  })
                ]
              })
            ],
            [
              B('events_when_touching', {}, { TARGET: HERO }),
              B('sound_play', {}, { SOUND: 'hurt' }),
              B('arcade_flash', {}, { COLOR: '#ef4444' }),
              B('arcade_shake', { SECS: 0.3 }),
              B('events_broadcast', {}, { MSG: 'respawn' })
            ]
          ]
        })
      ]
    });
  }

  // ---------------------------------------------------------------------------
  // Shared helpers for the built-in starter games.
  // ---------------------------------------------------------------------------
  const SCORE_VAR = 'v_score';
  function scoreValue() { return B('variables_get', {}, { VAR: SCORE_VAR }); }
  function rnd(from, to) { return B('operator_random', { FROM: from, TO: to }); }
  function joinText(a, b) { return B('operator_join', { A: a, B: b }); }
  function absOf(expr) { return B('maker_mathop', { NUM: expr }, { FUNC: 'abs' }); }
  function negate(expr) { return B('operator_subtract', { A: 0, B: expr }); }
  function keyHeld(key) { return B('sensing_keypressed', {}, { KEY: key }); }
  function goXY(x, y) { return B('motion_gotoxy', { X: x, Y: y }); }
  function addScore(n) { return B('variables_change', { VALUE: n }, { VAR: SCORE_VAR }); }
  function playSound(id) { return B('sound_play', {}, { SOUND: id }); }
  function sayScore(prefix, secs) {
    const msg = joinText(prefix, scoreValue());
    return secs === undefined
      ? B('looks_say', { MESSAGE: msg })
      : B('looks_sayfor', { MESSAGE: msg, SECS: secs });
  }
  function sayLives(prefix, secs) {
    const msg = joinText(prefix, B('arcade_lives', {}, {}));
    return secs === undefined
      ? B('looks_say', { MESSAGE: msg })
      : B('looks_sayfor', { MESSAGE: msg, SECS: secs });
  }
  /** A trophy sprite pinned at the corner that keeps saying "Score: n". */
  function scoreboard() {
    return sprite({
      id: 's_board', name: 'Scoreboard', x: -200, y: 105, size: 60, costume: '🏆',
      scripts: [[
        B('events_whenflagclicked'),
        B('arcade_setgravity', { VALUE: 0 }),
        B('arcade_setvx', { VX: 0 }),
        B('arcade_setvy', { VY: 0 }),
        B('variables_set', { VALUE: '0' }, { VAR: SCORE_VAR }),
        B('control_forever', {}, {}, { body: [sayScore('Score: ')] })
      ]]
    });
  }

  // ---------------------------------------------------------------------------
  // 5) Neon Pong — key-controlled paddle, bouncing ball, lives and score.
  // ---------------------------------------------------------------------------
  function buildNeonPong() {
    const city = storeAsset('bg_city_night', 'backdrop');
    const PADDLE = 's_paddle', BALL = 's_ball';
    return project({
      id: 'demo-neon-pong',
      title: 'Neon Pong',
      description: 'Defend the left side! Move the paddle with ↑ ↓, bounce the ball back and score each time you send it past the right wall. After every point the ball serves again from the centre — faster each time. You have 3 lives.',
      createdAt: 1735000000000, updatedAt: 1735000000000,
      backdrop: 'asset:' + city.id,
      logo: '🏓',
      assets: [city],
      variables: [{ id: SCORE_VAR, name: 'score', value: 0 }],
      sprites: [
        sprite({
          id: PADDLE, name: 'Paddle', x: -195, y: 0, size: 130, costume: '🏓',
          scripts: [[
            B('events_whenflagclicked'),
            B('arcade_setgravity', { VALUE: 0 }),
            B('arcade_setvx', { VX: 0 }),
            B('arcade_setvy', { VY: 0 }),
            goXY(-195, 0),
            B('control_forever', {}, {}, { body: [
              B('control_if_else', { COND: keyHeld('up arrow') }, {}, {
                body: [B('arcade_setvy', { VY: 330 })],
                else: [B('control_if_else', { COND: keyHeld('down arrow') }, {}, {
                  body: [B('arcade_setvy', { VY: -330 })],
                  else: [B('arcade_setvy', { VY: 0 })]
                })]
              }),
              B('motion_sety', { Y: B('maker_clamp', { NUM: B('motion_yposition'), LOW: -140, HIGH: 140 }) })
            ] })
          ]]
        }),
        sprite({
          id: BALL, name: 'Ball', x: 0, y: 0, size: 70, costume: '🎾',
          scripts: [
            [
              B('events_whenflagclicked'),
              B('arcade_setgravity', { VALUE: 0 }),
              B('arcade_setlives', { LIVES: 3 }),
              B('variables_set', { VALUE: '0' }, { VAR: SCORE_VAR }),
              goXY(0, 0),
              B('arcade_setvx', { VX: -160 }),
              B('arcade_setvy', { VY: rnd(-110, 110) }),
              sayScore('Score: ', 1.2),
              B('control_forever', {}, {}, { body: [
                B('control_if', { COND: B('operator_gt', { A: B('motion_yposition'), B: 152 }) }, {}, {
                  body: [B('arcade_setvy', { VY: negate(B('arcade_vy')) })]
                }),
                B('control_if', { COND: B('operator_lt', { A: B('motion_yposition'), B: -152 }) }, {}, {
                  body: [B('arcade_setvy', { VY: negate(B('arcade_vy')) })]
                }),
                B('control_if', { COND: B('operator_gt', { A: B('motion_xposition'), B: 222 }) }, {}, {
                  body: [
                    addScore(1),
                    playSound('coin'),
                    // Point scored: serve again from the centre, faster, back toward the paddle.
                    goXY(0, 0),
                    B('arcade_setvx', { VX: negate(B('operator_add', { A: absOf(B('arcade_vx')), B: 18 })) }),
                    B('arcade_setvy', { VY: rnd(-110, 110) }),
                    sayScore('Score: ')
                  ]
                }),
                B('control_if', { COND: B('operator_lt', { A: B('motion_xposition'), B: -230 }) }, {}, {
                  body: [
                    B('arcade_changelives', { VALUE: -1 }),
                    playSound('hurt'),
                    B('arcade_flash', {}, { COLOR: '#ef4444' }),
                    B('arcade_shake', { SECS: 0.25 }),
                    B('control_if_else', { COND: B('arcade_gameover') }, {}, {
                      body: [
                        sayScore('Game over! Score: '),
                        B('control_stop', {}, { TARGET: 'all' })
                      ],
                      else: [
                        goXY(0, 0),
                        B('arcade_setvx', { VX: -160 }),
                        B('arcade_setvy', { VY: rnd(-110, 110) }),
                        sayLives('Lives: ', 1)
                      ]
                    })
                  ]
                })
              ] })
            ],
            [
              B('events_when_touching', {}, { TARGET: PADDLE }),
              B('arcade_setvx', { VX: B('operator_add', { A: absOf(B('arcade_vx')), B: 18 }) }),
              B('arcade_changevy', { DY: rnd(-70, 70) }),
              playSound('blip')
            ]
          ]
        })
      ]
    });
  }

  // ---------------------------------------------------------------------------
  // 6) Dino Hop — jump over an endless cactus parade.
  // ---------------------------------------------------------------------------
  function buildDinoHop() {
    const cactus = storeAsset('px_cactus');
    const desert = storeAsset('bg_desert', 'backdrop');
    const DINO = 's_dino';
    return project({
      id: 'demo-dino-hop',
      title: 'Dino Hop',
      description: 'Help the little dino hop over the cacti! Press SPACE or ↑ to jump. Every cactus you clear is 1 point — one bump ends the run.',
      createdAt: 1735000000000, updatedAt: 1735000000000,
      backdrop: 'asset:' + desert.id,
      logo: '🦖',
      assets: [cactus, desert],
      variables: [{ id: SCORE_VAR, name: 'score', value: 0 }],
      sprites: [
        sprite({
          id: DINO, name: 'Dino', x: -150, y: -140, size: 100, costume: '🦖',
          scripts: [[
            B('events_whenflagclicked'),
            B('arcade_setgravity', { VALUE: 1 }),
            B('arcade_setjumppower', { VALUE: 520 }),
            B('arcade_setground', { Y: -140 }),
            B('arcade_setvx', { VX: 0 }),
            B('arcade_setvy', { VY: 0 }),
            goXY(-150, -140),
            B('looks_sayfor', { MESSAGE: 'Hop the cacti!', SECS: 1.3 }),
            B('control_forever', {}, {}, { body: [
              B('control_if', {
                COND: B('operator_and', {
                  A: B('operator_or', { A: keyHeld('space'), B: keyHeld('up arrow') }),
                  B: B('arcade_onground')
                })
              }, {}, { body: [
                B('arcade_jump'),
                playSound('jump')
              ] })
            ] })
          ]]
        }),
        sprite({
          id: 's_cactus', name: 'Cactus', x: 250, y: -138, size: 85, costume: 'asset:' + cactus.id,
          scripts: [
            [
              B('events_whenflagclicked'),
              B('arcade_setgravity', { VALUE: 0 }),
              B('arcade_setvy', { VY: 0 }),
              goXY(250, -138),
              B('arcade_setvx', { VX: -200 }),
              B('control_forever', {}, {}, { body: [
                B('control_if', { COND: B('operator_lt', { A: B('motion_xposition'), B: -235 }) }, {}, { body: [
                  goXY(250, -138),
                  addScore(1),
                  playSound('blip')
                ] })
              ] })
            ],
            [
              B('events_when_touching', {}, { TARGET: DINO }),
              playSound('hurt'),
              B('arcade_flash', {}, { COLOR: '#ef4444' }),
              B('arcade_shake', { SECS: 0.4 }),
              sayScore('Game over! Score: '),
              B('control_stop', {}, { TARGET: 'all' })
            ]
          ]
        }),
        scoreboard()
      ]
    });
  }

  // ---------------------------------------------------------------------------
  // 7) Fruit Basket — mouse-controlled basket, falling fruit clones.
  // ---------------------------------------------------------------------------
  function buildFruitBasket() {
    const meadow = storeAsset('bg_meadow', 'backdrop');
    const CART = 's_cart';
    const fruit = (id, name, costume, every) => sprite({
      id, name, x: 0, y: 0, size: 85, visible: false, costume,
      scripts: [
        [
          B('events_whenflagclicked'),
          B('arcade_setgravity', { VALUE: 0 }),
          B('arcade_setvx', { VX: 0 }),
          B('arcade_setvy', { VY: 0 }),
          B('looks_hide'),
          B('control_forever', {}, {}, { body: [
            B('control_create_clone', {}, { TARGET: '_myself_' }),
            B('control_wait', { SECS: every })
          ] })
        ],
        [
          B('control_when_clone'),
          B('arcade_setground', { Y: -400 }),
          B('arcade_setgravity', { VALUE: 0.4 }),
          B('arcade_setvx', { VX: 0 }),
          B('arcade_setvy', { VY: 0 }),
          B('looks_setsize', { SIZE: rnd(75, 95) }),
          goXY(rnd(-195, 195), 182),
          B('looks_show'),
          B('control_wait_until', { COND: B('operator_lt', { A: B('motion_yposition'), B: -196 }) }),
          B('control_delete_clone')
        ],
        [
          B('events_when_touching', {}, { TARGET: CART }),
          addScore(1),
          playSound('coin'),
          B('control_delete_clone')
        ]
      ]
    });
    return project({
      id: 'demo-fruit-basket',
      title: 'Fruit Basket',
      description: 'Move the basket with your mouse and catch the falling apples and grapes. Each fruit you catch is 1 point!',
      createdAt: 1735000000000, updatedAt: 1735000000000,
      backdrop: 'asset:' + meadow.id,
      logo: '🍎',
      assets: [meadow],
      variables: [{ id: SCORE_VAR, name: 'score', value: 0 }],
      sprites: [
        sprite({
          id: CART, name: 'Basket', x: 0, y: -145, size: 130, costume: '🛒',
          scripts: [[
            B('events_whenflagclicked'),
            B('arcade_setgravity', { VALUE: 0 }),
            B('arcade_setvx', { VX: 0 }),
            B('arcade_setvy', { VY: 0 }),
            goXY(0, -145),
            B('control_forever', {}, {}, { body: [
              B('motion_setx', { X: B('maker_clamp', { NUM: B('sensing_mousex'), LOW: -200, HIGH: 200 }) })
            ] })
          ]]
        }),
        fruit('s_apple', 'Apple', '🍎', 0.9),
        fruit('s_grapes', 'Grapes', '🍇', 1.25),
        scoreboard()
      ]
    });
  }

  // ---------------------------------------------------------------------------
  // 8) Balloon Pop — click the floating balloon clones before they escape.
  // ---------------------------------------------------------------------------
  function buildBalloonPop() {
    const BALLOON = 's_balloon';
    return project({
      id: 'demo-balloon-pop',
      title: 'Balloon Pop',
      description: 'Balloons float up from the bottom — click each one to pop it for 1 point before it floats off the top!',
      createdAt: 1735000000000, updatedAt: 1735000000000,
      backdrop: 'sky',
      logo: '🎈',
      variables: [{ id: SCORE_VAR, name: 'score', value: 0 }],
      sprites: [
        sprite({
          id: BALLOON, name: 'Balloon', x: 0, y: -100, size: 100, visible: false, costume: '🎈',
          scripts: [
            [
              B('events_whenflagclicked'),
              B('arcade_setgravity', { VALUE: 0 }),
              B('arcade_setvx', { VX: 0 }),
              B('arcade_setvy', { VY: 0 }),
              B('looks_hide'),
              B('control_forever', {}, {}, { body: [
                B('control_create_clone', {}, { TARGET: '_myself_' }),
                B('control_wait', { SECS: B('operator_divide', { A: rnd(35, 65), B: 100 }) })
              ] })
            ],
            [
              B('control_when_clone'),
              B('arcade_setgravity', { VALUE: 0 }),
              B('arcade_setvx', { VX: 0 }),
              B('looks_setsize', { SIZE: rnd(80, 120) }),
              goXY(rnd(-205, 205), -195),
              B('arcade_setvy', { VY: rnd(80, 150) }),
              B('looks_show'),
              B('control_wait_until', { COND: B('operator_gt', { A: B('motion_yposition'), B: 192 }) }),
              B('control_delete_clone')
            ],
            [
              B('events_whenclicked'),
              playSound('pop'),
              addScore(1),
              B('control_delete_clone')
            ]
          ]
        }),
        scoreboard()
      ]
    });
  }

  // ---------------------------------------------------------------------------
  // 9) Whack-a-Bot — click the pixel robot clones before they duck away.
  // ---------------------------------------------------------------------------
  function buildWhackABot() {
    const robot = storeAsset('px_robot');
    const grid = storeAsset('bg_grid', 'backdrop');
    return project({
      id: 'demo-whack-a-bot',
      title: 'Whack-a-Bot',
      description: 'Robots pop up all over the screen — click each one for 1 point before it vanishes!',
      createdAt: 1735000000000, updatedAt: 1735000000000,
      backdrop: 'asset:' + grid.id,
      logo: robot.data,
      assets: [robot, grid],
      variables: [{ id: SCORE_VAR, name: 'score', value: 0 }],
      sprites: [
        sprite({
          id: 's_bot', name: 'Robot', x: 0, y: 0, size: 85, visible: false, costume: 'asset:' + robot.id,
          scripts: [
            [
              B('events_whenflagclicked'),
              B('arcade_setgravity', { VALUE: 0 }),
              B('arcade_setvx', { VX: 0 }),
              B('arcade_setvy', { VY: 0 }),
              B('looks_hide'),
              B('control_forever', {}, {}, { body: [
                B('control_create_clone', {}, { TARGET: '_myself_' }),
                B('control_wait', { SECS: B('operator_divide', { A: rnd(45, 70), B: 100 }) })
              ] })
            ],
            [
              B('control_when_clone'),
              B('arcade_setgravity', { VALUE: 0 }),
              B('looks_setsize', { SIZE: 85 }),
              goXY(rnd(-165, 165), rnd(-80, 75)),
              B('looks_show'),
              B('control_wait', { SECS: 1.1 }),
              B('control_delete_clone')
            ],
            [
              B('events_whenclicked'),
              playSound('pop'),
              addScore(1),
              B('control_delete_clone')
            ]
          ]
        }),
        scoreboard()
      ]
    });
  }

  // ---------------------------------------------------------------------------
  // 10) Meteor Dodge — dodge falling comets with the rocket; lives + broadcast "hit".
  // ---------------------------------------------------------------------------
  function buildMeteorDodge() {
    const galaxy = storeAsset('bg_galaxy', 'backdrop');
    const SHIP = 's_ship';
    return project({
      id: 'demo-meteor-dodge',
      title: 'Meteor Dodge',
      description: 'Steer the rocket with ← → and dodge the falling comets. Every comet that misses you is 1 point — you have 3 lives!',
      createdAt: 1735000000000, updatedAt: 1735000000000,
      backdrop: 'asset:' + galaxy.id,
      logo: '☄️',
      assets: [galaxy],
      variables: [{ id: SCORE_VAR, name: 'score', value: 0 }],
      broadcasts: ['hit'],
      sprites: [
        sprite({
          id: SHIP, name: 'Rocket', x: 0, y: -132, size: 90, costume: '🚀',
          scripts: [
            [
              B('events_whenflagclicked'),
              B('arcade_setgravity', { VALUE: 0 }),
              B('arcade_setlives', { LIVES: 3 }),
              B('variables_set', { VALUE: '0' }, { VAR: SCORE_VAR }),
              goXY(0, -132),
              B('looks_sayfor', { MESSAGE: 'Dodge the comets!', SECS: 1.3 }),
              B('control_forever', {}, {}, { body: [
                B('control_if', { COND: keyHeld('left arrow') }, {}, { body: [B('arcade_setvx', { VX: -230 })] }),
                B('control_if', { COND: keyHeld('right arrow') }, {}, { body: [B('arcade_setvx', { VX: 230 })] }),
                B('control_if', {
                  COND: B('operator_and', {
                    A: B('operator_not', { COND: keyHeld('left arrow') }),
                    B: B('operator_not', { COND: keyHeld('right arrow') })
                  })
                }, {}, { body: [B('arcade_setvx', { VX: 0 })] }),
                B('motion_setx', { X: B('maker_clamp', { NUM: B('motion_xposition'), LOW: -205, HIGH: 205 }) })
              ] })
            ],
            [
              B('events_whenbroadcast', {}, { MSG: 'hit' }),
              B('arcade_changelives', { VALUE: -1 }),
              playSound('hurt'),
              B('arcade_flash', {}, { COLOR: '#ef4444' }),
              B('arcade_shake', { SECS: 0.3 }),
              B('control_if_else', { COND: B('arcade_gameover') }, {}, {
                body: [
                  sayScore('Game over! Score: '),
                  B('control_stop', {}, { TARGET: 'all' })
                ],
                else: [sayLives('Lives: ', 1)]
              })
            ]
          ]
        }),
        sprite({
          id: 's_comet', name: 'Comet', x: 0, y: 0, size: 80, visible: false, costume: '☄️',
          scripts: [
            [
              B('events_whenflagclicked'),
              B('arcade_setgravity', { VALUE: 0 }),
              B('arcade_setvx', { VX: 0 }),
              B('arcade_setvy', { VY: 0 }),
              B('looks_hide'),
              B('control_forever', {}, {}, { body: [
                B('control_create_clone', {}, { TARGET: '_myself_' }),
                B('control_wait', { SECS: B('operator_divide', { A: rnd(45, 90), B: 100 }) })
              ] })
            ],
            [
              B('control_when_clone'),
              B('arcade_setgravity', { VALUE: 0 }),
              B('arcade_setvx', { VX: 0 }),
              B('looks_setsize', { SIZE: rnd(70, 95) }),
              goXY(rnd(-205, 205), 200),
              B('arcade_setvy', { VY: negate(rnd(170, 300)) }),
              B('looks_show'),
              B('control_wait_until', { COND: B('operator_lt', { A: B('motion_yposition'), B: -192 }) }),
              addScore(1),
              playSound('blip'),
              B('control_delete_clone')
            ],
            [
              B('events_when_touching', {}, { TARGET: SHIP }),
              B('events_broadcast', {}, { MSG: 'hit' }),
              B('control_delete_clone')
            ]
          ]
        }),
        scoreboard()
      ]
    });
  }

  const gameList = [starCatcher, danceParty, penPainter];
  const extraBuilders = [buildSkyHopper, buildNeonPong, buildDinoHop, buildFruitBasket, buildBalloonPop, buildWhackABot, buildMeteorDodge];
  if (global.CrashAssets && typeof global.CrashAssets.get === 'function') {
    extraBuilders.forEach(build => {
      try { gameList.push(build()); } catch (e) { if (global.console) console.warn('[Crash Engine] demo game skipped:', e && e.message); }
    });
  }
  global.DEMO_GAMES = gameList;
})(window);
