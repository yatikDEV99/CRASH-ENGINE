/* Crash Engine — AI client.
 *
 * The AI key, the daily credit ledger and the block compiler all live on the
 * Crash Engine server (node server/server.js). This file only asks that server
 * for today's credits and for changes to the game open in the editor; it holds
 * no keys and no provider details. Without the server the AI widget shows a
 * short "server not connected" note and the rest of the site keeps working.
 *
 * Exposes: window.CrashAI = { EXAMPLES, health, getQuota, generate, emitCredits, canUse }
 */
(function (global) {
  'use strict';

  const EXAMPLES = {
    build: [
      'A space shooter where a rocket blasts UFOs and asteroids',
      'Catch falling fruit in a basket, but dodge bombs',
      'A cute frog jumping over cacti in the desert',
      'Whack-a-mole: click the cute animals that pop up before they hide',
      'A cat collecting stars and avoiding bees in a forest',
      'Neon pong: bounce the ball past the paddle, first to 5 points',
      'A 3-question space quiz with fun messages and a prize at the end',
      'A drawing pad that paints rainbow colours while I drag the mouse'
    ],
    tweak: [
      'Add a walk animation for the player and play it while moving',
      'Add a title screen with big text “Press Space to Start”',
      'Make it faster and harder, with 5 lives',
      'Show the score as big text at the top of the stage',
      'Change the theme to underwater with fish and bubbles',
      'Add a coin animation that plays when I collect one',
      'Slow it down for young kids, 5 lives, endless mode'
    ]
  };

  function aiErr(message, code) {
    const e = new Error(message);
    e.code = code || 'ai';
    return e;
  }
  function apiBase() {
    const c = global.CRASH_AI_CONFIG || {};
    return String(c.apiBase || '/api').replace(/\/+$/, '');
  }
  function auth() { return global.CrashAuth || null; }

  // ---- server health (cached briefly) ---------------------------------------
  let healthPromise = null;
  let healthAt = 0;

  function health(force) {
    if (!force && healthPromise && Date.now() - healthAt < 12000) return healthPromise;
    healthAt = Date.now();
    healthPromise = (async () => {
      try {
        const res = await fetch(apiBase() + '/health', { cache: 'no-store' });
        if (!res.ok) return { ok: false, ai: false };
        const d = await res.json();
        return {
          ok: !!(d && d.ok), ai: !!(d && d.ai),
          maxPromptChars: Number(d && d.maxPromptChars) || 0,
          dailyCredits: Number(d && d.dailyCredits) || 10
        };
      } catch (e) { return { ok: false, ai: false }; }
    })();
    return healthPromise;
  }

  function emitCredits(quota) {
    if (!quota) return;
    try { document.dispatchEvent(new CustomEvent('crash:credits', { detail: quota })); } catch (e) { /* old browser */ }
  }

  /** Today's credit state for the signed-in account (server enforced). */
  async function getQuota() {
    const a = auth();
    if (!a) throw aiErr('The Crash Engine server is not connected.', 'offline');
    const q = await a.api('/ai/quota');
    emitCredits(q);
    return q;
  }

  /**
   * Ask the server to change the game that is open in the editor. The whole
   * current project is always sent, so the AI sees every sprite, script,
   * variable, list, broadcast and animation and returns the complete updated
   * game. An empty starter template becomes whatever the user describes.
   * opts: { prompt, project (the open project, required) }
   * Resolves with the compiled project. A credit is only spent on success.
   */
  async function generate(opts) {
    opts = opts || {};
    const a = auth();
    if (!a) throw aiErr('The Crash Engine server is not connected.', 'offline');
    const session = a.getSession();
    if (!session) throw aiErr('Sign in to use the AI builder.', 'signin');
    const prompt = String(opts.prompt || '').replace(/\s+/g, ' ').trim();
    if (prompt.length < 3) throw aiErr('Describe the change in a few words first.', 'prompt');
    if (!opts.project) throw aiErr('Open a game in the editor first — then I can change it.', 'no-project');
    const Code = global.CrashAICode;
    if (!Code) throw aiErr('The AI tools did not load. Refresh the page.', 'internal');
    const body = { kind: 'tweak', prompt: prompt, project: Code.decompile(opts.project) };
    const data = await a.api('/ai/generate', { body: body });
    if (!data || !data.project) throw aiErr('The AI did not return a game. No credit was used.', 'ai');
    emitCredits(data.quota);
    // Extra info for the widget (block count, warnings) kept off the saved project.
    try {
      Object.defineProperty(data.project, '__ai', {
        value: { blocks: Number(data.blocks) || 0, warnings: Array.isArray(data.warnings) ? data.warnings : [] },
        enumerable: false, configurable: true
      });
    } catch (e) { /* ignore */ }
    return data.project;
  }

  async function canUse() {
    const h = await health();
    return !!(h && h.ok && h.ai);
  }

  global.CrashAI = {
    EXAMPLES: EXAMPLES,
    health: health,
    getQuota: getQuota,
    generate: generate,
    emitCredits: emitCredits,
    canUse: canUse,
    apiBase: apiBase
  };
})(window);
