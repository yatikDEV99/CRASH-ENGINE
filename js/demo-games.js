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

  const gameList = [starCatcher, danceParty, penPainter];
  if (global.CrashAssets && typeof global.CrashAssets.get === 'function') {
    try { gameList.push(buildSkyHopper()); } catch (e) { /* keep the three classic demos working */ }
  }
  global.DEMO_GAMES = gameList;
})(window);
