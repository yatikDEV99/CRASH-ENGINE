/* Crash Engine — floating AI builder widget.
 *
 * A small draggable, resizable dialog that sits over the editor (docked
 * bottom-right by default). It always sees the game open in the editor:
 * describe a change → the Crash Engine server updates that game → the widget
 * shows a live preview and the updated block code, then is ready for the next
 * prompt. All credits / keys / AI calls live on the server.
 *
 * Exposes: window.CrashAIWidget = { init, open, close, toggle, refreshCredits }
 */
(function (global) {
  'use strict';

  const $ = id => document.getElementById(id);
  const POS_KEY = 'crash.aiWidget.pos';
  const SIZE_KEY = 'crash.aiWidget.size';
  const COMPACT_SIZE = { w: 276, h: 240 };
  const MIN_W = 264, MIN_H = 210, MAX_W = 760;
  const PHONE_W = 760;

  let hooks = {};
  let root = null, head = null, bodyEl = null, feed = null, promptIn = null, sendBtn = null;
  let creditEl = null, subEl = null, minBtn = null, sizeBtn = null, resizer = null, countEl = null, hintEl = null;
  let busy = false;
  let lastSize = null;        // size to restore when leaving the small preset
  let resize = null;          // active pointer-resize gesture
  let bootedInit = false;
  let health = null;          // { ok, ai, maxPromptChars, dailyCredits } | null
  let healthAt = 0;
  let quota = null;           // last quota object from the server
  let offline = false;
  let authDead = false;       // signed in locally, but the server token was rejected
  let quotaInflight = null;
  let signedIn = false;

  const cards = [];           // result cards, newest last
  let latestCard = null;
  let active = null;          // { card, rt } — the one live preview runtime
  let noticeEl = null;

  // ---- tiny DOM helper ---------------------------------------------------------
  function el(tag, props, ...kids) {
    const node = document.createElement(tag);
    if (props) {
      Object.keys(props).forEach(k => {
        const v = props[k];
        if (v === null || v === undefined || v === false) return;
        if (k === 'class') node.className = v;
        else if (k === 'text') node.textContent = v;
        else if (k === 'html') node.innerHTML = v;
        else if (k.indexOf('on') === 0 && typeof v === 'function') node.addEventListener(k.slice(2), v);
        else node.setAttribute(k, v === true ? '' : v);
      });
    }
    kids.flat().forEach(c => {
      if (c === null || c === undefined || c === false) return;
      node.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
    });
    return node;
  }

  function auth() { return global.CrashAuth || null; }
  function ai() { return global.CrashAI || null; }
  function session() { try { return (auth() && auth().getSession()) || null; } catch (e) { return null; } }

  function toast(msg) {
    if (typeof hooks.toast === 'function') { try { hooks.toast(msg); return; } catch (e) { /* ignore */ } }
  }

  // ---- credits / header chip ----------------------------------------------------
  function fmtRemaining(q) {
    if (!q) return '—';
    if (q.unlimited) return '∞';
    const n = Number(q.remaining);
    return isFinite(n) ? String(Math.max(0, n)) : '0';
  }
  function quotaTitle(q) {
    if (!q) return offline ? 'AI server not connected — run "node server/server.js"' : 'Sign in to use the AI builder';
    if (q.unlimited) return 'Unlimited AI credits (owner)';
    const rem = Math.max(0, Number(q.remaining) || 0);
    const total = Math.max(0, (Number(q.daily) || 0) + (Number(q.bonus) || 0));
    let t = rem + ' of ' + total + ' AI credits left today';
    if (rem <= 0) t += ' — refills tomorrow';
    return t;
  }

  function renderCredits() {
    const s = session();
    const signed = !!s;
    let chip, title;
    if (!signed) {
      chip = offline ? '⚡ offline' : '⚡ —';
      title = offline ? 'AI server not connected — run "node server/server.js"' : 'Sign in to use the AI builder (daily AI credits)';
    } else if (quota) {
      chip = quota.unlimited ? '⚡ ∞' : '⚡ ' + fmtRemaining(quota) + '/' + Math.max(0, (Number(quota.daily) || 0) + (Number(quota.bonus) || 0));
      title = quotaTitle(quota);
    } else if (authDead) {
      chip = '⚡ —';
      title = 'Your AI session has ended — sign in again to use the AI builder';
    } else if (offline) {
      chip = '⚡ offline';
      title = 'AI server not connected — run "node server/server.js"';
    } else {
      chip = '⚡ …';
      title = 'Checking your AI credits…';
    }
    const top = $('ai-credits');
    if (top) {
      top.textContent = chip;
      top.title = title + ' · click to open the AI builder';
      top.setAttribute('aria-label', 'AI credits: ' + title);
      top.classList.toggle('unlimited', !!(signed && quota && quota.unlimited));
      top.classList.toggle('empty', !!(signed && quota && !quota.unlimited && Number(quota.remaining) <= 0));
      top.classList.toggle('offline', !!offline);
    }
    if (creditEl) {
      creditEl.textContent = chip;
      creditEl.title = title;
      creditEl.classList.toggle('unlimited', !!(signed && quota && quota.unlimited));
      creditEl.classList.toggle('empty', !!(signed && quota && !quota.unlimited && Number(quota.remaining) <= 0));
      creditEl.classList.toggle('offline', !!offline);
    }
    if (subEl) {
      let sub;
      if (!signed) sub = 'Sign in to build games with AI';
      else if (offline) sub = 'Server not connected';
      else if (authDead) sub = 'Sign in again to keep building';
      else if (quota && quota.unlimited) sub = 'Unlimited credits · owner';
      else if (quota) {
        const rem = Math.max(0, Number(quota.remaining) || 0);
        sub = rem > 0 ? (rem + ' credit' + (rem === 1 ? '' : 's') + ' left today') : 'No credits left today — refills tomorrow';
      } else sub = 'Ready when you are';
      subEl.textContent = sub;
    }
    renderNotice();
  }

  function renderNotice() {
    if (!noticeEl) return;
    let msg = '';
    if (offline) msg = 'AI server not connected. The AI builder needs the Crash Engine server — start it with "node server/server.js" and open the editor from that address. Accounts and projects still work without it.';
    else if (health && !health.ai) msg = 'The AI is not configured on the server yet. Add the AI settings to server/keys.json and restart it.';
    else if (!session()) msg = 'Sign in to change games with AI — each update uses 1 of your daily credits. Failed tries cost nothing.';
    if (msg) { noticeEl.textContent = msg; noticeEl.hidden = false; }
    else { noticeEl.hidden = true; noticeEl.textContent = ''; }
  }

  async function refreshHealth(force) {
    if (!ai()) { offline = true; health = null; renderCredits(); return; }
    if (!force && health && Date.now() - healthAt < 12000) return health;
    try { health = await ai().health(force); } catch (e) { health = { ok: false, ai: false }; }
    healthAt = Date.now();
    offline = !(health && health.ok);
    if (health && health.maxPromptChars && promptIn) {
      const max = Math.max(20, Math.floor(health.maxPromptChars));
      promptIn.setAttribute('maxlength', String(max));
      if (countEl) countEl.textContent = promptIn.value.length + '/' + max;
    }
    renderCredits();
    return health;
  }

  function refreshCredits() {
    const s = session();
    signedIn = !!s;
    if (!s) {
      quota = null;
      renderCredits();
      return Promise.resolve(null);
    }
    if (quotaInflight) return quotaInflight;
    quotaInflight = (async () => {
      try {
        const q = await ai().getQuota();
        quota = q || quota;
        offline = false;
        authDead = false;
        renderCredits();
        return q;
      } catch (e) {
        if (e && e.code === 'offline') { offline = true; }
        // 401 (expired, ended session, deleted account): the server token is already cleared.
        if (e && (e.status === 401 || e.code === 'signin')) { quota = null; authDead = true; }
        else authDead = false;
        renderCredits();
        return null;
      } finally {
        quotaInflight = null;
      }
    })();
    return quotaInflight;
  }

  // ---- preview runtime -------------------------------------------------------------
  function teardownPreview() {
    if (!active) return;
    const cur = active;
    active = null;
    if (cur.rt) {
      try { cur.rt.stopAll(); } catch (e) { /* ignore */ }
      try { cur.rt.destroy(); } catch (e) { /* ignore */ }
    }
    if (cur.card) {
      cur.card.rt = null;
      try {
        const c = cur.card.canvas, ctx = c.getContext('2d');
        ctx.clearRect(0, 0, c.width, c.height);
      } catch (e) { /* ignore */ }
    }
  }

  function ensurePreview(card) {
    if (!card || !card.el || !card.el.isConnected) return;
    if (root.hidden || root.classList.contains('aiw-min')) return;
    if (card.tab !== 'game') return;
    if (active && active.card === card && active.rt) return;
    teardownPreview();
    const rtApi = global.CrashRuntime;
    if (!rtApi) { card.note.textContent = 'Preview is not available'; return; }
    let rt;
    try { rt = new rtApi(card.project, card.canvas); }
    catch (e) { card.note.textContent = 'Preview could not start: ' + ((e && e.message) || 'error'); return; }
    active = { card: card, rt: rt };
    card.rt = rt;
    try { rt._audio(); } catch (e) { /* needs a gesture in some browsers */ }
    rt.greenFlag();
    card.note.textContent = 'Auto-running — keys / click work inside the preview';
  }

  function restartPreview(card) {
    if (!card || card.tab !== 'game') return;
    if (active && active.card === card && active.rt) {
      try { active.rt.stopAll(); active.rt.greenFlag(); } catch (e) { /* ignore */ }
      card.note.textContent = 'Auto-running — keys / click work inside the preview';
      return;
    }
    ensurePreview(card);
  }

  // ---- feed helpers --------------------------------------------------------------------
  function scrollFeed() {
    if (!feed) return;
    try { feed.scrollTop = feed.scrollHeight; } catch (e) { /* ignore */ }
  }

  function addUserBubble(text, kind) {
    const item = el('div', { class: 'aiw-msg aiw-user' },
      el('div', { class: 'aiw-bubble' },
        el('span', { class: 'aiw-tag' }, '✏️ Change'),
        el('span', { class: 'aiw-user-text' }, text)
      )
    );
    feed.appendChild(item);
    scrollFeed();
    return item;
  }

  function addThinking() {
    const started = Date.now();
    const dots = el('span', { class: 'aiw-dots', 'aria-hidden': 'true' }, el('i'), el('i'), el('i'));
    const label = el('span', { class: 'aiw-think-label' }, 'Thinking');
    const timer = el('span', { class: 'aiw-think-time' }, '0.0s');
    const item = el('div', { class: 'aiw-msg aiw-bot aiw-thinking', role: 'status', 'aria-live': 'polite' },
      el('div', { class: 'aiw-think-row' }, dots, label, timer)
    );
    feed.appendChild(item);
    scrollFeed();
    const tick = setInterval(() => {
      const s = (Date.now() - started) / 1000;
      timer.textContent = s.toFixed(s < 10 ? 1 : 0) + 's';
    }, 100);
    return {
      el: item,
      done() { clearInterval(tick); if (item.parentNode) item.parentNode.removeChild(item); }
    };
  }

  function addBotError(message, extra) {
    const item = el('div', { class: 'aiw-msg aiw-bot aiw-err', role: 'alert' },
      el('div', { class: 'aiw-bubble' },
        el('strong', null, '⚠ '), message || 'Something went wrong.',
        extra ? el('span', { class: 'aiw-err-extra' }, extra) : null
      )
    );
    feed.appendChild(item);
    scrollFeed();
    return item;
  }

  function setCardTab(card, tab) {
    card.tab = tab === 'code' ? 'code' : 'game';
    card.tabGame.classList.toggle('on', card.tab === 'game');
    card.tabCode.classList.toggle('on', card.tab === 'code');
    card.tabGame.setAttribute('aria-selected', card.tab === 'game' ? 'true' : 'false');
    card.tabCode.setAttribute('aria-selected', card.tab === 'code' ? 'true' : 'false');
    card.paneGame.hidden = card.tab !== 'game';
    card.paneCode.hidden = card.tab !== 'code';
    if (card.tab === 'game') ensurePreview(card);
    else if (active && active.card === card) teardownPreview();
  }

  function addResultCard(data) {
    const project = data.project;
    const Code = global.CrashAICode;
    const codeText = Code && Code.pretty ? Code.pretty(project) : JSON.stringify(project, null, 2);
    const spriteCount = (project.sprites || []).length;
    const blockCount = data.blocks || 0;
    const logo = project.logo || '🎮';
    const isEmoji = logo.indexOf('data:image/') !== 0;

    const logoEl = el('span', { class: 'aiw-result-logo', 'aria-hidden': 'true' });
    if (isEmoji) logoEl.textContent = logo; else logoEl.appendChild(el('img', { src: logo, alt: '' }));

    const meta = (blockCount ? blockCount + ' blocks · ' : '') + spriteCount + ' sprite' + (spriteCount === 1 ? '' : 's') +
      ' · updated · 1 credit used';

    const tabGame = el('button', { class: 'aiw-tab on', type: 'button', role: 'tab', 'data-tab': 'game' }, '🎮 Preview');
    const tabCode = el('button', { class: 'aiw-tab', type: 'button', role: 'tab', 'data-tab': 'code' }, '🧩 Code');

    const canvas = el('canvas', { class: 'aiw-canvas', width: '480', height: '360', 'aria-label': 'Preview of ' + (project.title || 'the game') });
    const note = el('span', { class: 'aiw-stage-note' }, 'Loading preview…');
    const flagBtn = el('button', { class: 'aiw-run flag', type: 'button', title: 'Play preview' }, '🏁');
    const stopBtn = el('button', { class: 'aiw-run stop', type: 'button', title: 'Stop preview' }, '⏹');

    const pre = el('pre', { class: 'aiw-code', tabindex: '0' }, codeText);
    const copyBtn = el('button', { class: 'aiw-copy', type: 'button', title: 'Copy the generated code' }, '📋 Copy code');
    copyBtn.addEventListener('click', () => {
      const done = () => { copyBtn.textContent = '✓ Copied'; setTimeout(() => { copyBtn.textContent = '📋 Copy code'; }, 1400); };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(codeText).then(done, () => {});
      } else {
        try {
          const ta = document.createElement('textarea');
          ta.value = codeText; ta.style.position = 'fixed'; ta.style.opacity = '0';
          document.body.appendChild(ta); ta.select(); document.execCommand('copy'); document.body.removeChild(ta); done();
        } catch (e) { /* ignore */ }
      }
    });

    const paneGame = el('div', { class: 'aiw-pane aiw-pane-game' },
      el('div', { class: 'aiw-stage-wrap' }, canvas, note),
      el('div', { class: 'aiw-stage-bar' }, flagBtn, stopBtn, el('span', { class: 'aiw-stage-hint' }, 'Click the preview, then use keys / mouse'))
    );
    const paneCode = el('div', { class: 'aiw-pane aiw-pane-code', hidden: true }, pre, el('div', { class: 'aiw-code-bar' }, el('span', { class: 'muted small' }, 'Generated blocks (compact text)'), copyBtn));

    const warnings = Array.isArray(data.warnings) ? data.warnings.filter(Boolean) : [];
    const warnEl = warnings.length ? el('div', { class: 'aiw-warn' }, 'Note: ' + warnings.slice(0, 2).join(' ')) : null;

    const cardEl = el('div', { class: 'aiw-msg aiw-bot aiw-result', 'data-role': 'result' },
      el('div', { class: 'aiw-result-head' },
        logoEl,
        el('div', { class: 'aiw-result-info' },
          el('div', { class: 'aiw-result-title' }, project.title || 'Untitled game'),
          el('div', { class: 'aiw-result-meta' }, meta)
        )
      ),
      (project.description || '').trim() ? el('p', { class: 'aiw-result-desc' }, project.description.trim()) : null,
      el('div', { class: 'aiw-tabs', role: 'tablist', 'aria-label': 'Result view' }, tabGame, tabCode),
      paneGame,
      paneCode,
      warnEl
    );

    const card = {
      el: cardEl, project: project, kind: data.kind || 'tweak', tab: 'game',
      tabGame: tabGame, tabCode: tabCode, paneGame: paneGame, paneCode: paneCode,
      canvas: canvas, note: note, rt: null, code: codeText
    };
    tabGame.addEventListener('click', () => setCardTab(card, 'game'));
    tabCode.addEventListener('click', () => setCardTab(card, 'code'));
    flagBtn.addEventListener('click', () => restartPreview(card));
    stopBtn.addEventListener('click', () => {
      if (active && active.card === card && active.rt) {
        try { active.rt.stopAll(); } catch (e) { /* ignore */ }
        note.textContent = 'Stopped — press 🏁 to play again';
      }
    });

    // Supersede older cards: only one live preview at a time.
    teardownPreview();
    cards.forEach(c => {
      c.stale = true;
      if (c.tab === 'game') setCardTab(c, 'code');
    });
    cards.push(card);
    latestCard = card;
    feed.appendChild(cardEl);
    scrollFeed();
    return card;
  }

  // ---- composer -------------------------------------------------------------------------
  function setBusy(on) {
    busy = !!on;
    if (sendBtn) {
      sendBtn.disabled = busy;
      sendBtn.classList.toggle('busy', busy);
      sendBtn.textContent = busy ? 'Thinking…' : 'Change it';
    }
    root.classList.toggle('is-busy', busy);
    if (promptIn) promptIn.disabled = false;
  }

  function updateCount() {
    if (!countEl || !promptIn) return;
    const max = Number(promptIn.getAttribute('maxlength')) || 500;
    countEl.textContent = promptIn.value.length + '/' + max;
  }

  function errorText(e, kind) {
    const code = (e && e.code) || '';
    const msg = (e && e.message) || '';
    if (code === 'offline') return 'The Crash Engine server is not connected. Start it with "node server/server.js" and try again.';
    if (code === 'signin') return 'Your AI session has ended. Sign in again to keep building — that try cost nothing.';
    if (code === 'quota') return msg || "You're out of AI credits for today. They refill tomorrow.";
    if (code === 'global-cap') return msg || 'The AI has had a very busy day and reached its limit. Try again tomorrow.';
    if (code === 'cooldown') {
      const s = Math.max(1, Math.ceil((Number(e.retryAfterMs) || 3000) / 1000));
      return 'One moment — you can send another prompt in ' + s + 's.';
    }
    if (code === 'prompt') return msg || 'Describe the change in a few words first.';
    if (code === 'no-project') return 'Open a game in the editor first — then I can change it.';
    if (code === 'too-big') return msg || 'This game is a bit too big for the AI to read in one go. No credit was used.';
    if (code === 'busy') return msg || 'The AI is busy right now. Nothing was charged — try again in a moment.';
    if (code === 'not-configured') return msg || 'The AI is not configured on the server yet.';
    if (code === 'rate-limited') return msg || 'Too many requests. Wait a minute and try again.';
    if (code === 'ai') return msg || 'The AI could not finish that game. No credit was used — try rephrasing your prompt.';
    return msg || 'Something went wrong. No credit was used — please try again.';
  }

  async function send() {
    if (busy || !promptIn) return;
    const text = promptIn.value.replace(/\s+/g, ' ').trim();
    if (text.length < 3) {
      promptIn.focus();
      root.classList.remove('aiw-shake');
      void root.offsetWidth;
      root.classList.add('aiw-shake');
      return;
    }
    if (!session()) {
      if (typeof hooks.requireSignIn === 'function') hooks.requireSignIn('Sign in to use the AI builder — your daily AI credits are tied to your account.');
      else addBotError('Sign in to use the AI builder — your daily AI credits are tied to your account.');
      return;
    }
    if (offline) await refreshHealth(true);
    if (offline) {
      addUserBubble(text, 'tweak');
      addBotError('The Crash Engine server is not connected. Start it with "node server/server.js" and try again.');
      renderCredits();
      return;
    }

    // The AI always edits the game that is open in the editor, so every request
    // carries the full current project (sprites, scripts, variables, animations).
    let project = null;
    try { project = hooks.getProject ? hooks.getProject() : null; } catch (e) { project = null; }
    if (!project) {
      addBotError('Open a game in the editor first — then I can change it.');
      if (promptIn) { try { promptIn.focus(); } catch (e) { /* ignore */ } }
      return;
    }

    // Submitted: the prompt moves into the feed so the box is free for the next idea.
    promptIn.value = '';
    updateCount();
    addUserBubble(text, 'tweak');
    const think = addThinking();
    setBusy(true);

    try {
      const raw = await ai().generate({ prompt: text, project: project });
      let applied = raw;
      if (typeof hooks.applyProject === 'function') {
        try { applied = hooks.applyProject(raw, { kind: 'tweak', prompt: text }) || raw; }
        catch (err) {
          think.done(); setBusy(false);
          addBotError('The game was updated, but it could not be loaded into the editor: ' + ((err && err.message) || 'unknown error'));
          promptIn.focus();
          return;
        }
      } else {
        try { applied = global.CrashStore.normalizeGame(raw, raw.id || ('p' + Date.now())); } catch (e) { applied = raw; }
      }
      const meta = raw.__ai || {};
      think.done();
      setBusy(false);
      const card = addResultCard({ project: applied, kind: 'tweak', blocks: meta.blocks, warnings: meta.warnings });
      root.classList.add('aiw-done');
      setTimeout(() => { root.classList.remove('aiw-done'); }, 900);
      toast('✨ Updated “' + (applied.title || 'your game') + '”');
      // Ready for the next prompt right away.
      renderCredits();
      if (!root.hidden && promptIn) { try { promptIn.focus(); } catch (e) { /* ignore */ } }
      if (card) ensurePreview(card);
    } catch (e) {
      think.done();
      setBusy(false);
      const code = (e && e.code) || '';
      if (code === 'signin' || (e && e.status === 401)) {
        quota = null; authDead = true;
        addBotError('Your session expired. Sign in again to keep building — that try cost nothing.');
        if (typeof hooks.requireSignIn === 'function') hooks.requireSignIn('Sign in to use the AI builder — your daily AI credits are tied to your account.');
      } else {
        let extra = '';
        if (code === 'cooldown' && e.retryAfterMs) extra = ' (' + Math.max(1, Math.ceil(Number(e.retryAfterMs) / 1000)) + 's)';
        addBotError(errorText(e, 'tweak'), extra);
      }
      if (code === 'offline') offline = true;
      // Give the prompt back so nothing is lost (unless the user already typed a new one).
      if (promptIn && !promptIn.value.trim()) { promptIn.value = text; updateCount(); }
      renderCredits();
      if (code === 'quota' || code === 'global-cap' || code === 'cooldown') refreshCredits();
      if (!root.hidden && promptIn && code !== 'signin') { try { promptIn.focus(); } catch (err) { /* ignore */ } }
    }
  }

  // ---- dragging / docking ------------------------------------------------------------
  let drag = null;

  function loadPos() {
    try {
      const raw = localStorage.getItem(POS_KEY);
      if (!raw) return null;
      const p = JSON.parse(raw);
      return (p && isFinite(p.left) && isFinite(p.top)) ? p : null;
    } catch (e) { return null; }
  }
  function savePos(p) {
    try { if (p) localStorage.setItem(POS_KEY, JSON.stringify(p)); else localStorage.removeItem(POS_KEY); } catch (e) { /* ignore */ }
  }
  function clampPos(left, top) {
    const w = root.offsetWidth || 380, h = root.offsetHeight || 300;
    const vw = window.innerWidth, vh = window.innerHeight;
    const margin = 8;
    const minLeft = margin - w + 72;       // keep at least 72px on screen
    const maxLeft = vw - 72;
    const maxTop = vh - Math.min(h, 56);
    return {
      left: Math.round(Math.max(minLeft, Math.min(maxLeft, left))),
      top: Math.round(Math.max(margin, Math.min(maxTop, top)))
    };
  }
  function applyPos(p) {
    if (!p) return;
    const c = clampPos(p.left, p.top);
    root.style.left = c.left + 'px';
    root.style.top = c.top + 'px';
    root.style.right = 'auto';
    root.style.bottom = 'auto';
    root.classList.add('aiw-floating');
  }
  function resetDock() {
    root.style.left = ''; root.style.top = ''; root.style.right = ''; root.style.bottom = '';
    root.classList.remove('aiw-floating');
    root.classList.remove('aiw-dock-left');
    savePos(null);
  }

  function onDragStart(e) {
    if (e.button !== undefined && e.button !== 0) return;
    if (e.target && e.target.closest && e.target.closest('button, .aiw-credit')) return;
    const r = root.getBoundingClientRect();
    drag = { dx: e.clientX - r.left, dy: e.clientY - r.top, moved: false, id: e.pointerId, sx: e.clientX, sy: e.clientY };
    // switch from docked (right/bottom anchored) to an explicit position without jumping
    root.style.left = r.left + 'px';
    root.style.top = r.top + 'px';
    root.style.right = 'auto';
    root.style.bottom = 'auto';
    root.classList.add('aiw-floating', 'aiw-dragging');
    try { head.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    e.preventDefault();
  }
  function onDragMove(e) {
    if (!drag || (drag.id !== undefined && e.pointerId !== drag.id)) return;
    if (!drag.moved && Math.abs(e.clientX - drag.sx) + Math.abs(e.clientY - drag.sy) < 4) return;
    drag.moved = true;
    applyPos({ left: e.clientX - drag.dx, top: e.clientY - drag.dy });
  }
  function onDragEnd(e) {
    if (!drag) return;
    const d = drag; drag = null;
    root.classList.remove('aiw-dragging');
    try { head.releasePointerCapture(d.id); } catch (err) { /* ignore */ }
    if (d.moved) {
      const r = root.getBoundingClientRect();
      savePos({ left: r.left, top: r.top });
    } else {
      // a click on the header (no drag): minimize / restore
      toggleMin();
    }
  }
  // ---- sizing / corner resize ---------------------------------------------------------
  function loadSize() {
    try {
      const raw = localStorage.getItem(SIZE_KEY);
      if (!raw) return null;
      const p = JSON.parse(raw);
      if (!p || !isFinite(p.w) || !isFinite(p.h)) return null;
      return { w: Math.max(MIN_W, Math.min(MAX_W, Number(p.w))), h: Math.max(MIN_H, Number(p.h)) };
    } catch (e) { return null; }
  }
  function saveSize(p) {
    try {
      if (p) localStorage.setItem(SIZE_KEY, JSON.stringify({ w: Math.round(p.w), h: Math.round(p.h) }));
      else localStorage.removeItem(SIZE_KEY);
    } catch (e) { /* ignore */ }
  }
  function clampSize(w, h) {
    const vw = window.innerWidth, vh = window.innerHeight;
    const hiW = Math.max(MIN_W, Math.min(MAX_W, vw - 16));
    const hiH = Math.max(MIN_H, vh - 16);
    return { w: Math.round(Math.max(MIN_W, Math.min(hiW, w))), h: Math.round(Math.max(MIN_H, Math.min(hiH, h))) };
  }
  function updateSizeBtn() {
    if (!sizeBtn) return;
    const compact = root.classList.contains('aiw-compact');
    sizeBtn.textContent = compact ? '⤢' : '⤡';
    sizeBtn.title = compact ? 'Larger dialog' : 'Small dialog';
    sizeBtn.setAttribute('aria-label', compact ? 'Make the AI dialog larger' : 'Make the AI dialog small');
  }
  function applySize(w, h) {
    const s = clampSize(w, h);
    root.style.width = s.w + 'px';
    root.style.height = s.h + 'px';
    root.style.maxHeight = 'none';
    root.classList.add('aiw-sized');
    root.classList.remove('aiw-compact');
    updateSizeBtn();
    return s;
  }
  function clearSize() {
    root.style.width = '';
    root.style.height = '';
    root.style.maxHeight = '';
    root.classList.remove('aiw-sized', 'aiw-compact');
    updateSizeBtn();
  }
  function toggleSize() {
    if (!root || root.classList.contains('aiw-min')) return;
    if (root.classList.contains('aiw-compact')) {
      // Back to the size the user had before (their saved drag size or the CSS default).
      if (lastSize) applySize(lastSize.w, lastSize.h); else clearSize();
    } else {
      const r = root.getBoundingClientRect();
      lastSize = root.classList.contains('aiw-sized') ? { w: r.width, h: r.height } : null;
      root.classList.add('aiw-compact');
      root.style.width = COMPACT_SIZE.w + 'px';
      root.style.height = COMPACT_SIZE.h + 'px';
      root.style.maxHeight = 'none';
      updateSizeBtn();
    }
    if (root.classList.contains('aiw-floating')) {
      const r = root.getBoundingClientRect();
      applyPos({ left: r.left, top: r.top });
    }
  }
  function onResizeStart(e) {
    if (e.button !== undefined && e.button !== 0) return;
    e.stopPropagation();
    const r = root.getBoundingClientRect();
    root.classList.remove('aiw-compact');
    resize = { sx: e.clientX, sy: e.clientY, w: r.width, h: r.height, id: e.pointerId };
    root.classList.add('aiw-resizing');
    try { resizer.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    e.preventDefault();
  }
  function onResizeMove(e) {
    if (!resize || (resize.id !== undefined && e.pointerId !== resize.id)) return;
    applySize(resize.w + (e.clientX - resize.sx), resize.h + (e.clientY - resize.sy));
    if (root.classList.contains('aiw-floating')) {
      const r = root.getBoundingClientRect();
      applyPos({ left: r.left, top: r.top });
    }
  }
  function onResizeEnd(e) {
    if (!resize) return;
    const r = resize; resize = null;
    root.classList.remove('aiw-resizing');
    try { resizer.releasePointerCapture(r.id); } catch (err) { /* ignore */ }
    const b = root.getBoundingClientRect();
    lastSize = { w: b.width, h: b.height };
    saveSize(lastSize);
  }

  function onResize() {
    if (root.classList.contains('aiw-sized')) {
      const r = root.getBoundingClientRect();
      applySize(r.width, r.height);
    } else if (root.classList.contains('aiw-compact')) {
      const s = clampSize(COMPACT_SIZE.w, COMPACT_SIZE.h);
      root.style.width = s.w + 'px';
      root.style.height = s.h + 'px';
    }
    if (root.classList.contains('aiw-floating')) {
      const r = root.getBoundingClientRect();
      applyPos({ left: r.left, top: r.top });
    }
  }

  function toggleMin(force) {
    const min = force === undefined ? !root.classList.contains('aiw-min') : !!force;
    root.classList.toggle('aiw-min', min);
    if (minBtn) {
      minBtn.textContent = min ? '▴' : '▾';
      minBtn.title = min ? 'Expand' : 'Minimize';
      minBtn.setAttribute('aria-label', min ? 'Expand AI builder' : 'Minimize AI builder');
    }
    if (min) teardownPreview();
    else {
      scrollFeed();
      if (latestCard && latestCard.tab === 'game') ensurePreview(latestCard);
      setTimeout(() => { if (promptIn && !busy) { try { promptIn.focus(); } catch (e) { /* ignore */ } } }, 30);
    }
  }

  // ---- build the DOM once ---------------------------------------------------------------
  function build() {
    if (root) return;
    root = el('div', {
      id: 'crash-ai-widget', class: 'aiw', role: 'dialog', 'aria-label': 'AI game builder', hidden: true
    });

    creditEl = el('span', { class: 'aiw-credit', id: 'aiw-credit', title: 'AI credits' }, '⚡ —');
    sizeBtn = el('button', { class: 'aiw-icon aiw-size', id: 'aiw-size', type: 'button', title: 'Small dialog', 'aria-label': 'Make the AI dialog small' }, '⤡');
    minBtn = el('button', { class: 'aiw-icon', id: 'aiw-min', type: 'button', title: 'Minimize', 'aria-label': 'Minimize AI builder' }, '▾');
    const closeBtn = el('button', { class: 'aiw-icon', id: 'aiw-close', type: 'button', title: 'Close', 'aria-label': 'Close AI builder' }, '✕');
    subEl = el('small', { class: 'aiw-sub', id: 'aiw-sub' }, 'AI game builder');
    head = el('div', { class: 'aiw-head', id: 'aiw-drag', title: 'Drag to move · double-click to dock back' },
      el('span', { class: 'aiw-mark', 'aria-hidden': 'true' }, '✨'),
      el('div', { class: 'aiw-title' }, el('strong', null, 'AI builder'), subEl),
      creditEl,
      sizeBtn,
      minBtn,
      closeBtn
    );

    noticeEl = el('div', { class: 'aiw-notice', id: 'aiw-notice', hidden: true });

    feed = el('div', { class: 'aiw-feed', id: 'aiw-feed', 'aria-live': 'polite' });
    feed.appendChild(el('div', { class: 'aiw-msg aiw-bot aiw-hello' },
      el('div', { class: 'aiw-bubble' },
        el('strong', null, 'What should we change? '),
        "Tell me what to add, fix or remix and I'll update the game open in the editor. I can see its current blocks, sprites and animations — try “add 5 lives”, “make a walk animation” or “show the score as big text”."
      )
    ));

    const exWrap = el('div', { class: 'aiw-examples', id: 'aiw-examples' });
    const exList = (ai() && ai().EXAMPLES) || { tweak: [] };
    const renderExamples = () => {
      exWrap.textContent = '';
      const list = exList.tweak || exList.build || [];
      exWrap.hidden = !list.length;
      list.forEach(text => {
        exWrap.appendChild(el('button', {
          class: 'aiw-ex', type: 'button', onclick: () => {
            if (!promptIn) return;
            promptIn.value = text; updateCount(); promptIn.focus();
          }
        }, text));
      });
    };

    promptIn = el('textarea', {
      id: 'aiw-prompt', class: 'aiw-prompt', rows: '2', maxlength: '500',
      placeholder: 'What should change? e.g. “add 5 lives and make it faster”',
      'aria-label': 'Describe what to change in the game', spellcheck: 'true'
    });
    countEl = el('span', { class: 'aiw-count', id: 'aiw-count' }, '0/500');
    hintEl = el('span', { class: 'aiw-hint' }, 'Sees the current game + blocks');
    sendBtn = el('button', { id: 'aiw-send', class: 'aiw-send', type: 'button' }, 'Change it');
    sendBtn.addEventListener('click', send);
    promptIn.addEventListener('input', updateCount);
    promptIn.addEventListener('keydown', e => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        send();
      }
    });
    promptIn.addEventListener('focus', () => root.classList.add('aiw-typing'));
    promptIn.addEventListener('blur', () => root.classList.remove('aiw-typing'));

    const composer = el('div', { class: 'aiw-compose' },
      promptIn,
      el('div', { class: 'aiw-row' }, el('div', { class: 'aiw-meta' }, hintEl, countEl), sendBtn)
    );

    bodyEl = el('div', { class: 'aiw-body' }, feed, exWrap, composer);
    resizer = el('div', { class: 'aiw-resize', id: 'aiw-resize', title: 'Drag to resize', 'aria-hidden': 'true' });
    root.appendChild(head);
    root.appendChild(noticeEl);
    root.appendChild(bodyEl);
    root.appendChild(resizer);
    document.body.appendChild(root);

    // Header interactions: drag / click-to-minimize / double-click to dock.
    head.addEventListener('pointerdown', onDragStart);
    head.addEventListener('pointermove', onDragMove);
    head.addEventListener('pointerup', onDragEnd);
    head.addEventListener('pointercancel', onDragEnd);
    head.addEventListener('dblclick', e => {
      if (e.target && e.target.closest && e.target.closest('button')) return;
      resetDock();
    });
    minBtn.addEventListener('click', e => { e.stopPropagation(); toggleMin(); });
    sizeBtn.addEventListener('click', e => { e.stopPropagation(); toggleSize(); });
    closeBtn.addEventListener('click', e => { e.stopPropagation(); close(); });
    resizer.addEventListener('pointerdown', onResizeStart);
    resizer.addEventListener('pointermove', onResizeMove);
    resizer.addEventListener('pointerup', onResizeEnd);
    resizer.addEventListener('pointercancel', onResizeEnd);
    window.addEventListener('resize', onResize);

    renderExamples();
    updateCount();
    renderCredits();
    const savedSize = loadSize();
    if (savedSize) { lastSize = applySize(savedSize.w, savedSize.h); }
    updateSizeBtn();
    applyPos(loadPos());

    // Keep in sync with sign-in/out and credit changes.
    document.addEventListener('crash:credits', e => {
      if (e && e.detail) { quota = e.detail; offline = false; authDead = false; renderCredits(); }
    });
    document.addEventListener('crash:session', () => {
      authDead = false;
      if (!session()) quota = null;
      renderCredits();
      refreshCredits();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) teardownPreview();
      else if (!root.hidden && !root.classList.contains('aiw-min') && latestCard && latestCard.tab === 'game') ensurePreview(latestCard);
    });
  }

  // ---- public API ---------------------------------------------------------------------------
  function open() {
    build();
    if (!bootedInit) { bootedInit = true; boot(); } // in case open() is called without init()
    root.hidden = false;
    root.classList.remove('aiw-min');
    if (minBtn) { minBtn.textContent = '▾'; minBtn.title = 'Minimize'; minBtn.setAttribute('aria-label', 'Minimize AI builder'); }
    refreshHealth(false);
    refreshCredits();
    renderCredits();
    scrollFeed();
    if (latestCard && latestCard.tab === 'game') ensurePreview(latestCard);
    setTimeout(() => { if (promptIn) { try { promptIn.focus(); } catch (e) { /* ignore */ } } }, 40);
  }

  function close() {
    build();
    teardownPreview();
    root.hidden = true;
  }

  function toggle() {
    build();
    if (root.hidden) open(); else close();
  }

  function boot() {
    if (bootedInit) return;
    bootedInit = true;
    refreshHealth(false);
    refreshCredits();
  }

  function init(h) {
    hooks = h || {};
    build();
    if (!bootedInit) { bootedInit = true; boot(); }
  }

  global.CrashAIWidget = {
    init: init,
    open: open,
    close: close,
    toggle: toggle,
    refreshCredits: refreshCredits,
    isOpen: () => !!(root && !root.hidden)
  };
})(window);
