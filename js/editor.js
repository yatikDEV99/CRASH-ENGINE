/* Crash Engine — editor: block workspace, drag & drop, sprites, stage, publishing. */
(function () {
  'use strict';

  const global = window;
  const W = 480, H = 360;
  const NEW_SENTINEL = '__new__';
  const STORE_PREFIX = 'crash.project.';
  const STORE_INDEX = 'crash.projects';
  const STORE_LAST = 'crash.lastProject';
  const REMIX_KEY = 'crash.remix';
  const MAX_UNDO = 80;
  const LEVEL_LABELS = { easy: '🟢 Easy', medium: '🟡 Medium', pro: '🔴 Pro' };

  const $ = id => document.getElementById(id);
  const uid = prefix => (prefix || 'b') + Math.random().toString(36).slice(2, 9);

  // ---- state ----------------------------------------------------------------
  let project = null;
  let currentSpriteId = null;
  let currentCat = 'motion';
  let paletteQuery = '';     // live text in the palette search box ('' = normal category view)
  const paletteSearchText = new Map(); // block type -> lowercased search index (built lazily)
  let codeMode = 'blocks';   // 'blocks' | 'js' (JavaScript view for the selected sprite) | 'anim' (Animation tab)
  let jsDirty = false;       // true when the JavaScript text has edits that were not applied to blocks yet
  let jsErrorLine = 0;       // 1-based line of the last JavaScript error (highlighted in the editor)
  let animSelId = null;      // selected animation id in the Animation tab
  let animSelFrame = 0;      // selected frame index in the Animation tab
  let animPlaying = false;   // true while the Animation tab preview is playing
  let animRaf = 0;           // requestAnimationFrame handle for the preview playback
  let animPlayStart = 0;     // performance.now() when preview playback (re)started
  let rt = null;
  let editSnapshot = null;
  let titleSnapshot = null;
  let saveTimer = null;
  let pendingDrag = null;
  let drag = null;
  let toastTimer = null;
  const undoStack = [];
  const redoStack = [];

  // ---- tiny DOM helpers -------------------------------------------------------
  function el(tag, props, ...children) {
    const node = document.createElement(tag);
    if (props) {
      for (const k of Object.keys(props)) {
        const v = props[k];
        if (v === null || v === undefined || v === false) continue;
        if (k === 'class') node.className = v;
        else if (k === 'text') node.textContent = v;
        else if (k === 'html') node.innerHTML = v;
        else if (k === 'style' && typeof v === 'object') Object.assign(node.style, v);
        else if (k.indexOf('on') === 0 && typeof v === 'function') node.addEventListener(k.slice(2), v);
        else node.setAttribute(k, v === true ? '' : v);
      }
    }
    flat(children).forEach(c => {
      if (c === null || c === undefined || c === false) return;
      node.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
    });
    return node;
  }
  function flat(arr, out) {
    out = out || [];
    arr.forEach(a => { if (Array.isArray(a)) flat(a, out); else out.push(a); });
    return out;
  }
  const div = (cls, text) => el('div', cls ? { class: cls } : null, text === undefined ? null : String(text));
  const span = (cls, text) => el('span', cls ? { class: cls } : null, text === undefined ? null : String(text));
  function toast(msg) {
    const root = $('toast-root');
    root.textContent = msg;
    root.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => root.classList.remove('show'), 2200);
  }

  // ============================================================================
  // Project model
  // ============================================================================
  function currentSprite() {
    if (!project) return null;
    return project.sprites.find(s => s.id === currentSpriteId) || project.sprites[0];
  }

  function normalizeProject(p) {
    p = p || {};
    const hasId = p.id && String(p.id).indexOf('p') === 0;
    const out = global.CrashStore.normalizeGame(p, hasId ? p.id : uid('p'));
    out.format = (global.CRASH_CONFIG && global.CRASH_CONFIG.projectFormat) || 'crash-engine/1';
    out.title = String(p.title || 'Untitled game');
    out.author = String(p.author || '');
    out.description = String(p.description || '');
    out.createdAt = Number(out.createdAt) || Date.now();
    out.updatedAt = Number(out.updatedAt) || out.createdAt;
    if (!p.publishedSlug) out.publishedSlug = p.publishedSlug || null;
    out.variables = out.variables.map((v, i) => ({
      id: v.id || ('v' + i),
      name: String(v.name || ('variable' + (i + 1))).slice(0, 40),
      value: v.value === undefined ? 0 : v.value
    }));
    out.lists = (out.lists || []).map((l, i) => ({
      id: l.id || ('l' + i),
      name: String(l.name || ('list' + (i + 1))).slice(0, 40),
      items: Array.isArray(l.items) ? l.items.slice(0, 500) : []
    }));
    out.broadcasts = out.broadcasts.map(m => String(m).slice(0, 40)).filter(Boolean);
    out.stage = out.stage || { backdrop: 'sky' };
    out.sprites.forEach(sp => {
      sp.scripts = (sp.scripts || []).map(sc => sc.filter(Boolean)).filter(sc => sc.length);
      // make sure every C-block mouth exists
      sp.scripts.forEach(sc => walkBlocks(sc, b => {
        const def = global.BLOCK_DEFS[b.type];
        if (def && def.body) def.body.forEach(m => { if (!Array.isArray(b[m])) b[m] = []; });
        if (!b.inputs) b.inputs = {};
        if (!b.fields) b.fields = {};
      }));
    });
    return out;
  }

  function walkBlocks(blocks, fn) {
    (blocks || []).forEach(b => {
      if (!b || typeof b !== 'object') return;
      fn(b);
      if (b.inputs) {
        Object.keys(b.inputs).forEach(k => {
          const inner = b.inputs[k] && b.inputs[k].block;
          if (inner) walkBlocks([inner], fn);
        });
      }
      if (b.body) walkBlocks(b.body, fn);
      if (b.else) walkBlocks(b.else, fn);
    });
  }

  function findBlock(id) {
    const sprite = currentSprite();
    let found = null;
    if (sprite) (sprite.scripts || []).forEach(sc => walkBlocks(sc, b => { if (b.id === id) found = b; }));
    return found;
  }

  /** Find a statement in the current sprite's scripts tree; returns its containing array + index. */
  function locateStatement(id, arr, parent, mouth) {
    for (let i = 0; i < arr.length; i++) {
      const b = arr[i];
      if (b.id === id) return { parent: parent, mouth: mouth, arr: arr, index: i, block: b };
      if (b.body) { const r = locateStatement(id, b.body, b, 'body'); if (r) return r; }
      if (b.else) { const r = locateStatement(id, b.else, b, 'else'); if (r) return r; }
    }
    return null;
  }

  /** Locate a statement anywhere in the current sprite's scripts. */
  function locateInScripts(id, sprite) {
    for (const script of (sprite.scripts || [])) {
      const loc = locateStatement(id, script, null, 'scripts');
      if (loc) return loc;
    }
    return null;
  }

  /** Find which input slot holds the reporter with the given id. */
  function findReporterSlot(id) {
    const sprite = currentSprite();
    if (!sprite) return null;
    for (const script of sprite.scripts) {
      for (const stmt of script) {
        const r = findSlotInTree(stmt, id);
        if (r) return r;
      }
    }
    return null;
  }
  function findSlotInTree(block, id) {
    if (block.inputs) {
      for (const k of Object.keys(block.inputs)) {
        const inp = block.inputs[k];
        if (inp && inp.block) {
          if (inp.block.id === id) return { host: block, name: k, block: inp.block };
          const r = findSlotInTree(inp.block, id);
          if (r) return r;
        }
      }
    }
    for (const m of ['body', 'else']) {
      if (block[m]) {
        for (const c of block[m]) {
          const r = findSlotInTree(c, id);
          if (r) return r;
        }
      }
    }
    return null;
  }

  function newBlock(type) {
    return global.CrashBlocks.createBlock(type, project, currentSprite(), uid);
  }

  function starterProject() {
    const p = normalizeProject({
      id: uid('p'), title: 'My first game', author: '', description: '',
      stage: { backdrop: 'sky' },
      variables: [{ id: 'v_score', name: 'score', value: 0 }],
      broadcasts: [],
      sprites: [{ id: uid('s'), name: 'Cat', x: 0, y: 0, direction: 90, size: 100, visible: true, costume: '🐱', scripts: [] }]
    });
    const sp = p.sprites[0];
    const mk = type => global.CrashBlocks.createBlock(type, p, sp, uid);
    const say = mk('looks_sayfor');
    say.inputs.MESSAGE.value = 'Hello! Press the green flag!';
    say.inputs.SECS.value = '3';
    const forever = mk('control_forever');
    forever.body = [mk('motion_movesteps'), mk('motion_ifonedgebounce')];
    sp.scripts = [[mk('events_whenflagclicked'), say, forever]];
    return p;
  }

  function blankProject() {
    return normalizeProject({
      id: uid('p'), title: 'Untitled game', author: '', description: '',
      stage: { backdrop: 'sky' }, variables: [], broadcasts: [],
      sprites: [{ id: uid('s'), name: 'Cat', x: 0, y: 0, direction: 90, size: 100, visible: true, costume: '🐱', scripts: [] }]
    });
  }

  function makeRemix(src) {
    const p = normalizeProject(JSON.parse(JSON.stringify(src)));
    p.id = uid('p');
    // A remix is a brand-new game: it belongs to whoever publishes it, not the original author.
    p.publishedSlug = null;
    p.owner = null;
    p.author = '';
    p.title = (p.title + ' (remix)').slice(0, 60);
    p.updatedAt = Date.now();
    return p;
  }

  // ============================================================================
  // Project assets (custom sprites / backdrops made with the Painter or picked
  // from the Asset Store). Stored inside the project so published games are
  // self-contained:  project.assets = [{ id, name, data, w, h, kind }]
  // Costumes / backdrops refer to them as  "asset:<id>".
  // ============================================================================
  const MAX_ASSETS = 40;

  function projectAssets() {
    if (!Array.isArray(project.assets)) project.assets = [];
    return project.assets;
  }
  function findAsset(id) {
    return projectAssets().find(a => a && a.id === id) || null;
  }
  function isAssetRef(v) {
    return typeof v === 'string' && v.indexOf('asset:') === 0 && v.length > 6;
  }
  /** Image to show for a costume / backdrop value (emoji chars return null). */
  function costumeImage(value) {
    if (!isAssetRef(value)) return null;
    const a = findAsset(value.slice(6));
    return (a && typeof a.data === 'string' && a.data.indexOf('data:image/') === 0) ? a.data : null;
  }
  function uniqueAssetName(base) {
    const b = String(base || 'My asset').slice(0, 28);
    const names = new Set(projectAssets().map(a => String(a.name || '').toLowerCase()));
    if (!names.has(b.toLowerCase())) return b;
    let n = 2;
    while (names.has((b + ' ' + n).toLowerCase())) n++;
    return (b + ' ' + n).slice(0, 32);
  }
  /** Copy an asset (store item or Painter result) into the project. Returns the stored asset or null. */
  function importAsset(src) {
    if (!src || typeof src.data !== 'string' || src.data.indexOf('data:image/') !== 0) return null;
    const kind = ['sprite', 'pixel', 'backdrop', 'logo'].indexOf(src.kind) !== -1 ? src.kind : 'sprite';
    const name = String(src.name || 'My asset').slice(0, 32);
    const assets = projectAssets();
    const existing = assets.find(a => a.data === src.data && a.kind === kind && a.name === name);
    if (existing) return existing;
    if (assets.length >= MAX_ASSETS) {
      toast('This project already has ' + MAX_ASSETS + ' custom assets — remove one before adding more.');
      return null;
    }
    const a = {
      id: uid('a'), name: name, data: src.data,
      w: Math.max(0, Math.round(Number(src.w) || 0)),
      h: Math.max(0, Math.round(Number(src.h) || 0)),
      kind: kind
    };
    assets.push(a);
    return a;
  }
  /** Record an undo step if an asset-related change modified the project. */
  function commitAssetChange(before) {
    if (before && before !== snapshot()) {
      undoStack.push(before);
      if (undoStack.length > MAX_UNDO) undoStack.shift();
      redoStack.length = 0;
      updateUndoButtons();
    }
  }
  /** Re-render everything that depends on project.assets (runtime images, thumbnails, dropdowns). */
  function refreshAfterAssets() {
    reloadRuntime();
    renderSprites();
    renderPalette();
    renderWorkspace();
  }

  // ============================================================================
  // Asset Store overlay (own layer, so it can sit on top of another dialog such
  // as the publish dialog without destroying it).
  // ============================================================================
  let storeKeyHandler = null;
  function closeAssetStore() {
    const node = $('asset-store');
    if (node && node.parentNode) node.parentNode.removeChild(node);
    if (storeKeyHandler) { window.removeEventListener('keydown', storeKeyHandler, true); storeKeyHandler = null; }
  }
  function isStoreOpen() { return !!$('asset-store'); }

  /**
   * openAssetStore({ title, lead, kinds, allowPaint, paintKind, onPick })
   *   kinds      which catalog families to offer: 'emoji' | 'pixel' | 'backdrop'
   *   onPick     called with the chosen item; return false to keep the store open
   */
  function openAssetStore(opts) {
    opts = opts || {};
    const store = global.CrashAssets || { ALL: [], counts: {} };
    const kinds = opts.kinds || ['emoji', 'pixel', 'backdrop'];
    const items = (store.ALL || []).filter(a => kinds.indexOf(a.kind) !== -1);
    const paintKind = opts.paintKind || 'sprite';
    closeAssetStore();

    const tabLists = {
      sprite: [{ id: 'all', label: 'All sprites' }, { id: 'emoji', label: '😀 Emoji' }, { id: 'pixel', label: '👾 Pixel art' }],
      backdrop: [{ id: 'all', label: '🏞 Backdrops' }],
      logo: [{ id: 'all', label: 'All' }, { id: 'emoji', label: '😀 Emoji' }, { id: 'pixel', label: '👾 Pixel art' }],
      any: [{ id: 'all', label: 'All' }, { id: 'emoji', label: '😀 Emoji' }, { id: 'pixel', label: '👾 Pixel art' }, { id: 'backdrop', label: '🏞 Backdrops' }]
    };
    const tabs = (tabLists[paintKind] || tabLists.any).slice();
    let activeTab = 'all';
    let query = '';

    const root = el('div', { class: 'store-back', id: 'asset-store' });
    const dialog = el('div', { class: 'store-dialog', role: 'dialog', 'aria-modal': 'true', 'aria-label': opts.title || 'Asset Store' });

    const countEl = el('span', { class: 'store-count' });
    const closeBtn = el('button', { class: 'painter-close', id: 'store-close', type: 'button', title: 'Close Asset Store (Esc)', 'aria-label': 'Close Asset Store' }, '✕');
    const head = el('div', { class: 'store-head' },
      el('div', null,
        el('h2', null, '🛍️ ', opts.title || 'Asset Store', ' ', countEl),
        el('p', { class: 'muted small' }, opts.lead || 'Pick an asset. It is copied into your project, so your game works anywhere.')
      ),
      closeBtn
    );

    const tabsEl = el('div', { class: 'store-tabs' });
    const searchIn = el('input', {
      id: 'asset-search', class: 'search-input store-search', type: 'search', autocomplete: 'off', spellcheck: 'false',
      placeholder: 'Search assets — cat, pixel, space, pizza, castle…', 'aria-label': 'Search assets'
    });
    const bar = el('div', { class: 'store-bar' }, tabsEl, searchIn);
    const grid = el('div', { class: 'store-grid', id: 'asset-grid' });
    const statusEl = el('span', { class: 'muted small store-status', id: 'asset-store-status' });
    const cancelBtn = el('button', { class: 'btn ghost-dark small', type: 'button' }, 'Close');
    const paintBtn = el('button', { class: 'btn primary small', type: 'button', id: 'asset-paint' },
      paintKind === 'backdrop' ? '🎨 Paint a backdrop' : paintKind === 'logo' ? '🎨 Paint a logo' : '🎨 Paint your own sprite');
    const foot = el('div', { class: 'store-foot' }, statusEl, el('div', { class: 'store-foot-btns' }, opts.allowPaint ? paintBtn : null, cancelBtn));

    const dialogChildren = [head, bar, grid, foot];
    dialogChildren.forEach(c => { if (c) dialog.appendChild(c); });
    root.appendChild(dialog);

    const tabButtons = [];
    tabs.forEach(t => {
      const b = el('button', { type: 'button', class: 'store-tab' + (t.id === activeTab ? ' active' : ''), 'data-tab': t.id }, t.label);
      b.addEventListener('click', () => {
        activeTab = t.id;
        tabButtons.forEach(x => x.classList.toggle('active', x.dataset.tab === activeTab));
        renderGrid();
      });
      tabButtons.push(b);
      tabsEl.appendChild(b);
    });

    function tabMatch(a) {
      if (activeTab === 'all') return true;
      if (activeTab === 'sprite') return a.kind === 'emoji' || a.kind === 'pixel';
      return a.kind === activeTab;
    }
    function renderGrid() {
      const q = query.trim().toLowerCase();
      const words = q ? q.split(/\s+/).filter(Boolean) : [];
      const shown = items.filter(a => tabMatch(a) && words.every(w => String(a.tags || '').indexOf(w) !== -1));
      grid.innerHTML = '';
      const frag = document.createDocumentFragment();
      shown.forEach(a => {
        const cell = el('button', { class: 'asset-cell' + (a.kind === 'backdrop' ? ' wide' : ''), type: 'button', 'data-asset-id': a.id, title: a.name });
        const prev = el('span', { class: 'asset-prev' + (a.kind === 'backdrop' ? ' backdrop' : '') });
        if (a.kind === 'emoji') prev.appendChild(el('span', { class: 'asset-emoji' }, a.emoji));
        else prev.appendChild(el('img', { src: a.data, alt: a.name, draggable: 'false', loading: 'lazy' }));
        cell.appendChild(prev);
        cell.appendChild(el('span', { class: 'asset-name' }, a.name));
        cell.addEventListener('click', () => {
          let res;
          try { res = opts.onPick ? opts.onPick(a) : undefined; }
          catch (err) { toast('Could not use that asset: ' + ((err && err.message) || 'error')); res = false; }
          if (res !== false) closeAssetStore();
        });
        frag.appendChild(cell);
      });
      grid.appendChild(frag);
      if (!shown.length) {
        grid.appendChild(el('div', { class: 'empty-state store-empty' },
          el('strong', null, 'No assets match “' + query.trim() + '”'),
          el('span', null, 'Try another word — like cat, robot, pizza, space, castle, ocean or pixel.')
        ));
      }
      statusEl.textContent = shown.length + ' of ' + items.length + ' assets shown' + (q ? ' for “' + query.trim() + '”' : '');
    }

    searchIn.addEventListener('input', () => { query = searchIn.value; renderGrid(); });
    closeBtn.addEventListener('click', closeAssetStore);
    cancelBtn.addEventListener('click', closeAssetStore);
    root.addEventListener('pointerdown', e => { if (e.target === root) closeAssetStore(); });

    paintBtn.addEventListener('click', () => {
      const w = paintKind === 'backdrop' ? 480 : paintKind === 'logo' ? 64 : 32;
      const h = paintKind === 'backdrop' ? 360 : paintKind === 'logo' ? 64 : 32;
      if (!global.CrashPainter) { toast('Painter is not available'); return; }
      global.CrashPainter.open({
        width: w, height: h, mode: paintKind,
        title: paintKind === 'backdrop' ? 'Paint a custom backdrop' : paintKind === 'logo' ? 'Paint a game logo' : 'Paint a custom sprite',
        onSave(res) {
          const item = {
            custom: true, paintKind: paintKind,
            name: paintKind === 'backdrop' ? 'My backdrop' : paintKind === 'logo' ? 'My logo' : 'My sprite',
            data: res.data, w: res.width, h: res.height,
            kind: paintKind === 'backdrop' ? 'backdrop' : 'sprite', emoji: null
          };
          let r;
          try { r = opts.onPick ? opts.onPick(item) : undefined; }
          catch (err) { toast('Could not use that picture: ' + ((err && err.message) || 'error')); r = false; }
          if (r !== false) closeAssetStore();
        }
      });
    });

    storeKeyHandler = e => {
      if (e.key !== 'Escape') return;
      if (document.querySelector('.painter-back')) return; // the Painter handles its own Esc
      if (e.target === searchIn && searchIn.value) return; // first Esc clears the search instead
      e.preventDefault();
      e.stopImmediatePropagation();
      closeAssetStore();
    };
    window.addEventListener('keydown', storeKeyHandler, true);

    countEl.textContent = (store.counts && store.counts.total ? store.counts.total + ' assets' : '');
    document.body.appendChild(root);
    renderGrid();
    setTimeout(() => { try { searchIn.focus(); } catch (e) { /* ignore */ } }, 40);
  }

  // ---- pickers built on the Asset Store ----------------------------------------
  function openSpritePicker() {
    openAssetStore({
      title: 'Add a sprite', paintKind: 'sprite', kinds: ['emoji', 'pixel'], allowPaint: true,
      lead: 'Pick an emoji or pixel-art sprite, or paint your own. Each one becomes a costume you can animate.',
      onPick(item) {
        const before = snapshot();
        let costume;
        if (item.emoji) costume = item.emoji;
        else {
          const a = importAsset(item);
          if (!a) return false;
          costume = 'asset:' + a.id;
        }
        const sp = {
          id: uid('s'), name: String(item.name || 'Sprite').slice(0, 24), x: 0, y: 0, direction: 90, size: 100,
          visible: true, costume: costume, scripts: []
        };
        project.sprites.push(sp);
        currentSpriteId = sp.id;
        commitAssetChange(before);
        refreshAfterAssets();
        saveSoon();
        return true;
      }
    });
  }

  function openBackdropStore() {
    openAssetStore({
      title: 'Backdrop store', paintKind: 'backdrop', kinds: ['backdrop'], allowPaint: true,
      lead: 'Pick a ready-made scene or paint your own backdrop. It is saved inside your project.',
      onPick(item) {
        const before = snapshot();
        const a = importAsset(item);
        if (!a) return false;
        project.stage = project.stage || {};
        project.stage.backdrop = 'asset:' + a.id;
        commitAssetChange(before);
        renderBackdropSelect();
        refreshAfterAssets();
        saveSoon();
        return true;
      }
    });
  }

  function paintBackdrop() {
    if (!global.CrashPainter) { toast('Painter is not available'); return; }
    const cur = (project.stage && isAssetRef(project.stage.backdrop)) ? findAsset(project.stage.backdrop.slice(6)) : null;
    global.CrashPainter.open({
      width: 480, height: 360, mode: 'backdrop', title: 'Paint a backdrop',
      initial: cur && cur.data ? cur.data : null,
      onSave(res) {
        const before = snapshot();
        const a = importAsset({ name: uniqueAssetName('My backdrop'), data: res.data, w: res.width, h: res.height, kind: 'backdrop' });
        if (!a) return;
        project.stage = project.stage || {};
        project.stage.backdrop = 'asset:' + a.id;
        commitAssetChange(before);
        renderBackdropSelect();
        refreshAfterAssets();
        saveSoon();
        toast('Backdrop painted — find it in the Backdrop menu');
      }
    });
  }

  function paintSpriteCostume(sp) {
    if (!sp) return;
    if (!global.CrashPainter) { toast('Painter is not available'); return; }
    const cur = isAssetRef(sp.costume) ? findAsset(sp.costume.slice(6)) : null;
    const useExisting = !!(cur && cur.data && (cur.kind === 'sprite' || cur.kind === 'pixel'));
    global.CrashPainter.open({
      width: 32, height: 32, mode: 'sprite', title: 'Paint ' + (sp.name || 'sprite') + '’s costume',
      initial: useExisting ? cur.data : null,
      onSave(res) {
        const before = snapshot();
        const a = importAsset({ name: uniqueAssetName((sp.name || 'My sprite') + ' art'), data: res.data, w: res.width, h: res.height, kind: 'sprite' });
        if (!a) return;
        sp.costume = 'asset:' + a.id;
        commitAssetChange(before);
        refreshAfterAssets();
        saveSoon();
        toast('Costume painted');
      }
    });
  }

  // ============================================================================
  // Undo / redo
  // ============================================================================
  function snapshot() { return JSON.stringify(project); }

  function pushUndoSnapshot(snap) {
    undoStack.push(snap);
    if (undoStack.length > MAX_UNDO) undoStack.shift();
    redoStack.length = 0;
    updateUndoButtons();
  }

  function pushUndo() {
    pushUndoSnapshot(snapshot());
  }

  /** Record an undo step for a successful drag: palette items have no pre-mutation snapshot, workspace blocks do. */
  function recordDragUndo(d) {
    if (d.fromPalette) pushUndo();
    else if (d.undoBefore !== null && d.undoBefore !== undefined) pushUndoSnapshot(d.undoBefore);
  }

  function commitEdit(prev) {
    if (prev && prev !== snapshot()) {
      undoStack.push(prev);
      if (undoStack.length > MAX_UNDO) undoStack.shift();
      redoStack.length = 0;
    }
    editSnapshot = snapshot();
    updateUndoButtons();
    saveSoon();
  }

  function updateUndoButtons() {
    const u = $('btn-undo'), r = $('btn-redo');
    if (u) u.disabled = !undoStack.length;
    if (r) r.disabled = !redoStack.length;
  }

  function undo() {
    if (codeMode === 'js' && jsDirty) {
      // First undo applies the pending JavaScript edits (so a second undo reverts them).
      flushJs();
      return;
    }
    if (!undoStack.length) return;
    redoStack.push(snapshot());
    project = JSON.parse(undoStack.pop());
    afterHistory();
  }
  function redo() {
    if (codeMode === 'js' && !flushJs()) return;
    if (!redoStack.length) return;
    undoStack.push(snapshot());
    project = JSON.parse(redoStack.pop());
    afterHistory();
  }
  function afterHistory() {
    if (!project.sprites.find(s => s.id === currentSpriteId)) currentSpriteId = project.sprites[0].id;
    editSnapshot = null;
    jsDirty = false;
    jsErrorLine = 0;
    stopAnimPlay();
    renderAll();
    if (rt) rt.load(project);
    saveSoon();
  }

  // ============================================================================
  // Local storage
  // ============================================================================
  function readIndex() {
    try { return JSON.parse(localStorage.getItem(STORE_INDEX) || '[]') || []; } catch (e) { return []; }
  }
  function writeIndex(idx) {
    try { localStorage.setItem(STORE_INDEX, JSON.stringify(idx)); } catch (e) { /* storage full */ }
  }
  function readLocal(id) {
    try {
      const raw = localStorage.getItem(STORE_PREFIX + id);
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }
  function saveNow() {
    if (!project) return;
    project.updatedAt = Date.now();
    try {
      localStorage.setItem(STORE_PREFIX + project.id, JSON.stringify(project));
      localStorage.setItem(STORE_LAST, project.id);
    } catch (e) {
      console.warn('Could not save locally', e);
    }
    const idx = readIndex().filter(x => x.id !== project.id);
    idx.unshift({ id: project.id, title: project.title || 'Untitled game', updatedAt: project.updatedAt });
    writeIndex(idx.slice(0, 80));
    queueRemoteSave();
  }
  function saveSoon() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveNow, 700);
  }

  // ---- account sync (projects are always saved locally AND, when signed in, in the account) ----
  let remoteTimer = null;
  let remoteInFlight = false;
  let remoteAgain = false;

  function queueRemoteSave() {
    if (!currentSession() || !project) return;
    clearTimeout(remoteTimer);
    remoteTimer = setTimeout(() => { pushProjectToAccount(true); }, 1500);
  }

  async function pushProjectToAccount(quiet) {
    const session = currentSession();
    if (!session || !project) return false;
    if (remoteInFlight) { remoteAgain = true; return true; }
    remoteInFlight = true;
    clearTimeout(remoteTimer);
    try {
      await global.CrashAuth.saveAccountProject(session, JSON.parse(JSON.stringify(project)));
      return true;
    } catch (e) {
      if (!quiet) console.warn('Account sync failed', e);
      return false;
    } finally {
      remoteInFlight = false;
      if (remoteAgain) { remoteAgain = false; queueRemoteSave(); }
    }
  }

  // ============================================================================
  // Block rendering
  // ============================================================================
  function optionLabel(fdef, sprite, val) {
    const opts = global.CrashBlocks.fieldOptions(fdef, project, sprite);
    for (const o of opts) if (o.v === val) return o.l;
    return val === '' || val === undefined ? '—' : String(val);
  }

  function renderField(block, name, fdef, opts, sprite) {
    const val = block.fields[name] === undefined ? '' : block.fields[name];
    if (fdef.kind === 'color') {
      if (opts.palette) return el('span', { class: 'field-swatch', style: { background: val || global.CrashBlocks.PALETTE_DEFAULT } });
      const inp = el('input', { type: 'color', class: 'field-color', 'data-field': name, 'aria-label': name });
      inp.value = /^#[0-9a-f]{6}$/i.test(String(val)) ? val : global.CrashBlocks.PALETTE_DEFAULT;
      return inp;
    }
    if (opts.palette) {
      return el('span', { class: 'field-static' }, optionLabel(fdef, sprite, val));
    }
    const sel = el('select', { class: 'field', 'data-field': name, 'aria-label': name });
    const options = global.CrashBlocks.fieldOptions(fdef, project, sprite).slice();
    if (!options.some(o => String(o.v) === String(val))) options.push({ v: val, l: val === '' ? '(none)' : optionLabel(fdef, sprite, val) });
    options.forEach(o => sel.appendChild(el('option', { value: String(o.v) }, o.l)));
    if (fdef.allowNew) sel.appendChild(el('option', { value: NEW_SENTINEL }, '+ New…'));
    sel.value = String(val);
    return sel;
  }

  function renderInput(block, name, idef, opts, sprite) {
    if (!block.inputs[name]) block.inputs[name] = { value: idef.default === undefined ? '' : String(idef.default), block: null };
    const inp = block.inputs[name];
    const isBool = idef.kind === 'boolean';
    const slot = el('span', { class: 'slot ' + (isBool ? 'slot-boolean' : 'slot-lit'), 'data-tag': 'slot' });
    if (!opts.palette) slot.dataset.input = name;
    if (inp.block) {
      slot.classList.add('has-block');
      slot.appendChild(renderBlock(inp.block, opts, sprite));
    } else if (isBool) {
      slot.classList.add('empty');
    } else if (opts.palette) {
      slot.appendChild(el('span', { class: 'lit-static' }, String(inp.value === '' ? ' ' : inp.value)));
    } else {
      const input = el('input', {
        class: 'lit', type: 'text', 'data-input': name, spellcheck: 'false', autocomplete: 'off',
        inputmode: idef.kind === 'number' ? 'decimal' : 'text', 'aria-label': name
      });
      input.value = inp.value;
      input.size = sizeFor(inp.value);
      slot.appendChild(input);
    }
    return slot;
  }
  function sizeFor(v) { return Math.max(2, Math.min(16, String(v).length + 1)); }

  function renderBlock(block, opts, sprite) {
    opts = opts || {};
    const def = global.BLOCK_DEFS[block.type];
    if (!def) return el('span', { class: 'block unknown' }, '?');
    const node = el('div', { class: 'block cat-' + def.cat + ' shape-' + def.shape + (def.body ? ' has-mouth' : '') });
    if (opts.palette) node.dataset.tag = 'pblock';
    else { node.dataset.tag = 'block'; node.dataset.blockId = block.id; }

    const row = el('div', { class: 'b-row' });
    global.CrashBlocks.parseTemplate(def).forEach(tok => {
      if (tok.t === 'text') row.appendChild(el('span', { class: 'b-label' }, tok.v));
      else if (tok.t === 'input') row.appendChild(renderInput(block, tok.v, def.inputs[tok.v], opts, sprite));
      else row.appendChild(renderField(block, tok.v, def.fields[tok.v], opts, sprite));
    });
    node.appendChild(row);

    if (def.body) {
      def.body.forEach(mouth => {
        if (mouth === 'else') {
          node.appendChild(el('div', { class: 'b-row b-else' }, el('span', { class: 'b-label' }, 'else')));
        }
        const m = el('div', { class: 'b-mouth', 'data-mouth': mouth });
        const stack = el('div', { class: 'stack' });
        (block[mouth] || []).forEach(child => stack.appendChild(renderBlock(child, opts, sprite)));
        m.appendChild(stack);
        node.appendChild(m);
      });
      node.appendChild(el('div', { class: 'b-foot' }));
    }
    return node;
  }

  // ============================================================================
  // Palette
  // ============================================================================
  function renderCats() {
    const nav = $('cats');
    nav.innerHTML = '';
    const searching = !!paletteQuery.trim();
    global.CATEGORIES.forEach(cat => {
      const btn = el('button', { class: 'cat-btn' + (!searching && cat.id === currentCat ? ' active' : ''), style: { '--c': cat.color }, title: cat.name },
        el('span', { class: 'cat-ic' }, cat.icon),
        el('span', { class: 'cat-nm' }, cat.name)
      );
      btn.addEventListener('click', () => {
        currentCat = cat.id;
        clearPaletteSearch();
        renderCats();
        renderPalette();
      });
      nav.appendChild(btn);
    });
  }

  /** One lowercased haystack per block: label, template text, type, category, JS name and AI alias. */
  function paletteSearchTextFor(def) {
    if (paletteSearchText.has(def.type)) return paletteSearchText.get(def.type);
    const cat = global.CATEGORIES.find(c => c.id === def.cat);
    const parts = [def.text || '', def.type || '', cat ? cat.name : ''];
    try {
      const ai = global.CrashAICode;
      if (ai && ai.ALIAS_OF && ai.ALIAS_OF[def.type]) parts.push(ai.ALIAS_OF[def.type]);
      if (ai && ai.ALIAS && ai.ALIAS[ai.ALIAS_OF[def.type]]) parts.push(ai.ALIAS[ai.ALIAS_OF[def.type]].text || '');
    } catch (e) { /* search still works without aliases */ }
    try {
      const js = global.CrashCode;
      if (js && js.NAMES && js.NAMES[def.type]) parts.push(js.NAMES[def.type]);
    } catch (e) { /* search still works without JS names */ }
    const hay = parts.join(' ').toLowerCase();
    paletteSearchText.set(def.type, hay);
    return hay;
  }

  /** Does a block match every word in the query? (e.g. "fade out", "list sort", "pen rgb") */
  function blockMatchesQuery(def, tokens) {
    if (!tokens.length) return true;
    const hay = paletteSearchTextFor(def);
    for (let i = 0; i < tokens.length; i++) {
      if (hay.indexOf(tokens[i]) === -1) return false;
    }
    return true;
  }

  function syncPaletteSearchBox() {
    const box = $('palette-search');
    if (box && box.value !== paletteQuery) box.value = paletteQuery;
  }

  function clearPaletteSearch() {
    if (!paletteQuery) return false;
    paletteQuery = '';
    syncPaletteSearchBox();
    return true;
  }

  function renderPaletteSearch(list, sprite) {
    const query = paletteQuery.trim();
    const tokens = query.toLowerCase().split(/\s+/).filter(Boolean);
    const info = $('palette-search-info');
    let total = 0;
    global.CATEGORIES.forEach(cat => {
      const defs = (global.BLOCKS_BY_CAT[cat.id] || []).filter(def => blockMatchesQuery(def, tokens));
      if (!defs.length) return;
      list.appendChild(el('div', { class: 'palette-search-cat', style: { '--c': cat.color } }, cat.icon + ' ' + cat.name));
      defs.forEach(def => {
        total++;
        const item = el('div', { class: 'palette-item', 'data-type': def.type });
        item.appendChild(renderBlock(newBlock(def.type), { palette: true }, sprite));
        list.appendChild(item);
      });
    });
    if (!total) {
      list.appendChild(el('div', { class: 'palette-empty' },
        el('b', null, 'No blocks match “' + query + '”.'),
        el('br'),
        'Try a word like move, fade, clone, list, pen, note or click.'
      ));
    }
    if (info) info.textContent = total ? total + (total === 1 ? ' block' : ' blocks') + ' match “' + query + '” — Esc clears' : 'No matching blocks';
    list.scrollTop = 0;
  }

  function renderPalette() {
    const list = $('palette-list');
    list.innerHTML = '';
    const sprite = currentSprite();
    const info = $('palette-search-info');
    if (paletteQuery.trim()) {
      renderPaletteSearch(list, sprite);
      return;
    }
    if (info) info.textContent = '';
    if (currentCat === 'variables') {
      const btn = el('button', { class: 'make-var', type: 'button', 'data-action': 'new-variable' }, '＋ Make a Variable');
      list.appendChild(btn);
    }
    if (currentCat === 'lists') {
      const btn = el('button', { class: 'make-var', type: 'button', 'data-action': 'new-list' }, '＋ Make a List');
      list.appendChild(btn);
    }
    let lastLevel = null;
    (global.BLOCKS_BY_CAT[currentCat] || []).forEach(def => {
      if (def.level && def.level !== lastLevel) {
        lastLevel = def.level;
        const label = LEVEL_LABELS[def.level] || def.level;
        list.appendChild(el('div', { class: 'palette-level level-' + def.level }, label));
        if (def.level === 'easy' && currentCat === 'maker') {
          list.appendChild(el('div', { class: 'palette-hint' }, 'Maker blocks are sorted easy → pro. Try the 🟢 ones first!'));
        }
      }
      const item = el('div', { class: 'palette-item', 'data-type': def.type });
      item.appendChild(renderBlock(newBlock(def.type), { palette: true }, sprite));
      list.appendChild(item);
    });
    list.scrollTop = 0;
  }

  // ============================================================================
  // Workspace
  // ============================================================================
  function renderWorkspace() {
    if (codeMode === 'js') {
      // Keep unsaved JavaScript text as-is; otherwise mirror the sprite's blocks.
      if (!jsDirty) syncJsFromBlocks();
      return;
    }
    if (codeMode === 'anim') return; // the Animation tab has its own panel
    const sprite = currentSprite();
    const scripts = $('scripts');
    scripts.innerHTML = '';
    const list = ((sprite && sprite.scripts) || []).filter(sc => sc && sc.length);
    if (!list.length) {
      scripts.appendChild(el('div', { class: 'ws-empty' },
        el('div', { class: 'ws-empty-ic' }, '🧩'),
        el('div', { class: 'ws-empty-title' }, 'Drag blocks here to build your game'),
        el('div', { class: 'ws-empty-sub' }, 'Click the 🏁 green flag to run your code. Drag a block back to the palette to delete it.')
      ));
    }
    list.forEach(script => {
      const holder = el('div', { class: 'script' });
      const stack = el('div', { class: 'stack' });
      script.forEach(b => stack.appendChild(renderBlock(b, {}, sprite)));
      holder.appendChild(stack);
      scripts.appendChild(holder);
    });
    const line = el('div', { class: 'drop-line', id: 'drop-line' });
    scripts.appendChild(line);
  }

  // ============================================================================
  // JavaScript view (MakeCode-Arcade style): the selected sprite's blocks as
  // editable JavaScript. "Apply to Blocks" compiles the text back into real
  // block scripts — blocks stay the source of truth and run on the same runtime.
  // ============================================================================
  function jsCodeEl() { return $('js-code'); }

  function setJsStatus(msg, kind) {
    const statusEl = $('js-status');
    if (!statusEl) return;
    if (!msg) { statusEl.hidden = true; statusEl.textContent = ''; statusEl.className = 'js-status'; return; }
    statusEl.hidden = false;
    statusEl.textContent = msg;
    statusEl.className = 'js-status' + (kind ? ' ' + kind : '');
  }

  function updateJsErrorLine() {
    const ta = jsCodeEl(), band = $('js-errorline');
    if (!band || !ta) return;
    if (!jsErrorLine) { band.hidden = true; return; }
    const top = 12 + (jsErrorLine - 1) * 20 - ta.scrollTop;
    band.hidden = false;
    band.style.top = top + 'px';
  }

  function updateGutter() {
    const ta = jsCodeEl(), gutter = $('js-gutter');
    if (!ta || !gutter) return;
    const lines = Math.max(1, ta.value.split('\n').length);
    let out = '';
    for (let i = 1; i <= lines; i++) out += i + '\n';
    if (gutter.textContent !== out) gutter.textContent = out;
    gutter.scrollTop = ta.scrollTop;
    updateJsErrorLine();
  }

  function syncJsFromBlocks() {
    const ta = jsCodeEl();
    if (!ta || !project) return;
    const sprite = currentSprite();
    let code = '';
    try {
      if (global.CrashCode) code = global.CrashCode.toJS(project, sprite && sprite.id);
    } catch (e) { code = ''; }
    ta.value = code;
    ta.scrollTop = 0;
    jsDirty = false;
    jsErrorLine = 0;
    updateGutter();
    if (!code) {
      setJsStatus('No scripts yet for this sprite. Write some JavaScript, then press Apply to Blocks (Ctrl+Enter) — it becomes real blocks you can run and keep editing.', '');
    } else {
      setJsStatus('This is the JavaScript version of the selected sprite\'s blocks. Edit it, then press Apply to Blocks (Ctrl+Enter).', '');
    }
  }

  function updateCodeModeUI() {
    const tb = $('tab-blocks'), tj = $('tab-js'), ta = $('tab-anim');
    const ws = $('workspace'), jp = $('js-panel'), ap = $('anim-panel');
    const copyBtn = $('btn-js-copy'), applyBtn = $('btn-js-apply'), hint = $('js-hint');
    const isBlocks = codeMode === 'blocks', isJs = codeMode === 'js', isAnim = codeMode === 'anim';
    if (tb) { tb.classList.toggle('active', isBlocks); tb.setAttribute('aria-selected', isBlocks ? 'true' : 'false'); }
    if (tj) { tj.classList.toggle('active', isJs); tj.setAttribute('aria-selected', isJs ? 'true' : 'false'); }
    if (ta) { ta.classList.toggle('active', isAnim); ta.setAttribute('aria-selected', isAnim ? 'true' : 'false'); }
    if (ws) ws.hidden = !isBlocks;
    if (jp) jp.hidden = !isJs;
    if (ap) ap.hidden = !isAnim;
    if (copyBtn) copyBtn.hidden = !isJs;
    if (applyBtn) applyBtn.hidden = !isJs;
    if (hint) hint.textContent = isJs ? 'JavaScript' : (isAnim ? 'Animation' : '');
    const ide = document.querySelector('.ide');
    if (ide) ide.classList.toggle('mode-anim', isAnim);
    if (isAnim) renderAnimPanel();
    else stopAnimPlay();
  }

  /** Compile the JavaScript textarea into the selected sprite's blocks. Returns true on success. */
  function applyJs(opts) {
    opts = opts || {};
    if (codeMode !== 'js' || !project) return true;
    const ta = jsCodeEl();
    if (!ta) return true;
    if (!jsDirty && !opts.force) return true;
    const sprite = currentSprite();
    if (!sprite) return false;
    if (!global.CrashCode) {
      setJsStatus('The JavaScript compiler did not load — refresh the page and try again.', 'error');
      return false;
    }
    const before = snapshot();
    let res;
    try {
      res = global.CrashCode.fromJS(ta.value, project, sprite.id);
    } catch (err) {
      jsDirty = true;
      jsErrorLine = (err && err.line) || 0;
      setJsStatus((err && err.message) || 'Could not read this JavaScript.', 'error');
      updateJsErrorLine();
      if (jsErrorLine) {
        // put the caret on the offending line so it is easy to fix
        const lines = ta.value.split('\n');
        let pos = 0;
        for (let i = 0; i < jsErrorLine - 1 && i < lines.length; i++) pos += lines[i].length + 1;
        try { ta.focus(); ta.setSelectionRange(pos, pos + (lines[jsErrorLine - 1] || '').length); } catch (e) { /* */ }
        updateJsErrorLine();
      }
      if (!opts.silent) toast('JavaScript error on line ' + (jsErrorLine || '?') + ' — fix it and press Apply again');
      return false;
    }
    sprite.scripts = res.scripts;
    sprite.scripts.forEach(sc => walkBlocks(sc, b => {
      const def = global.BLOCK_DEFS[b.type];
      if (def && def.body) def.body.forEach(m => { if (!Array.isArray(b[m])) b[m] = []; });
      if (!b.inputs) b.inputs = {};
      if (!b.fields) b.fields = {};
    }));
    jsDirty = false;
    jsErrorLine = 0;
    commitEdit(before);
    reloadRuntime();
    renderPalette();
    renderWorkspace(); // regenerates tidy JavaScript from the applied blocks
    let count = 0;
    sprite.scripts.forEach(sc => walkBlocks(sc, () => { count++; }));
    let msg = 'Applied to blocks ✓  ' + sprite.scripts.length + ' script' + (sprite.scripts.length === 1 ? '' : 's') + ', ' + count + ' block' + (count === 1 ? '' : 's') + '. Open the Blocks tab to see them, or press 🏁 to run.';
    if (res.warnings && res.warnings.length) msg += '  ' + res.warnings.join(' · ') + '.';
    setJsStatus(msg, res.warnings && res.warnings.length ? 'ok' : 'ok');
    if (!opts.silent && res.warnings && res.warnings.length) toast(res.warnings.join(' · '));
    return true;
  }

  /** Apply pending JavaScript edits before another action. Returns false if the JavaScript has errors. */
  function flushJs() {
    if (codeMode !== 'js' || !jsDirty) return true;
    return applyJs();
  }

  function setCodeMode(mode) {
    mode = mode === 'js' ? 'js' : (mode === 'anim' ? 'anim' : 'blocks');
    if (mode === codeMode) return;
    if (codeMode === 'js' && mode !== 'js' && !flushJs()) {
      // Stay in JavaScript until errors are fixed, unless the user chooses to discard the edits.
      const where = mode === 'anim' ? 'the Animation tab' : 'blocks';
      const discard = global.confirm('Discard your unsaved JavaScript edits and leave the JavaScript tab for ' + where + '?\n\nOK = discard the JavaScript changes and continue\nCancel = keep editing the JavaScript');
      if (!discard) return;
      jsDirty = false;
      jsErrorLine = 0;
    }
    if (codeMode === 'anim') stopAnimPlay();
    codeMode = mode;
    updateCodeModeUI();
    renderWorkspace();
    if (mode === 'anim') renderAnimPanel();
  }

  function copyJs() {
    const ta = jsCodeEl();
    if (!ta) return;
    const text = ta.value || '';
    const fallback = () => {
      try {
        ta.focus(); ta.select();
        const ok = document.execCommand('copy');
        ta.setSelectionRange(ta.selectionStart, ta.selectionStart);
        toast(ok ? 'JavaScript copied to the clipboard' : 'Could not copy — select the text and copy it');
      } catch (e) { toast('Could not copy — select the text and copy it'); }
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => toast('JavaScript copied to the clipboard'), fallback);
    } else fallback();
  }

  function onJsInput() {
    const ta = jsCodeEl();
    if (!ta) return;
    jsDirty = true;
    jsErrorLine = 0;
    setJsStatus('Edited — press Apply to Blocks (Ctrl+Enter) to turn this JavaScript into blocks.', 'edited');
    updateGutter();
  }

  // Tab = 2 spaces, Enter keeps indentation (and opens a block), Ctrl+Enter = Apply to Blocks.
  function onJsKeyDown(e) {
    const ta = jsCodeEl();
    if (!ta || e.target !== ta) return;
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key === 'Enter') { e.preventDefault(); applyJs(); return; }
    if (e.key === 'Tab') {
      e.preventDefault();
      const s = ta.selectionStart, en = ta.selectionEnd;
      if (e.shiftKey) {
        const lineStart = ta.value.lastIndexOf('\n', s - 1) + 1;
        const before = ta.value.slice(lineStart, s);
        const m = /^( {1,2})/.exec(before);
        if (m) ta.setRangeText('', lineStart, lineStart + m[1].length, 'preserve');
      } else {
        ta.setRangeText('  ', s, en, 'end');
      }
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey && !mod && !e.altKey) {
      const s = ta.selectionStart;
      if (s !== ta.selectionEnd) return; // let the browser replace the selection
      const val = ta.value;
      const lineStart = val.lastIndexOf('\n', s - 1) + 1;
      const line = val.slice(lineStart, s);
      const indent = (/^[ \t]*/.exec(line) || [''])[0];
      const trimmed = line.trimEnd();
      const last = trimmed.slice(-1);
      const opens = last === '{' || last === '(';
      const nextCh = val[s] || '';
      const closing = last === '{' ? '}' : ')';
      if (opens && nextCh === closing) {
        // if (x) {| }  ->  new line with extra indent, closing bracket on its own line
        e.preventDefault();
        ta.setRangeText('\n' + indent + '  \n' + indent, s, s, 'end');
        const caret = s + 1 + indent.length + 2;
        ta.selectionStart = ta.selectionEnd = caret;
        ta.dispatchEvent(new Event('input', { bubbles: true }));
        return;
      }
      if (opens || indent) {
        e.preventDefault();
        ta.setRangeText('\n' + indent + (opens ? '  ' : ''), s, s, 'end');
        ta.dispatchEvent(new Event('input', { bubbles: true }));
      }
    }
  }

  // ============================================================================
  // Animation tab (MakeCode-Arcade style): named frame-by-frame animations kept
  // in project.animations = [{ id, name, fps, loop, frames:[emoji|"asset:<id>"] }].
  // Sprites play them with the 🎞️ Animation blocks (play / stop / when finishes).
  // ============================================================================
  function animList() {
    if (!project) return [];
    if (!Array.isArray(project.animations)) project.animations = [];
    return project.animations;
  }

  /** The animation selected in the Animation tab (falls back to the first one). */
  function selectedAnim() {
    const list = animList();
    if (!list.length) { animSelId = null; return null; }
    let a = list.find(x => x && x.id === animSelId);
    if (!a) { a = list[0]; animSelId = a.id; }
    return a;
  }

  /** How many `play animation` blocks refer to an animation id (used before deleting). */
  function animUsedCount(id) {
    let n = 0;
    (project.sprites || []).forEach(sp => (sp.scripts || []).forEach(sc => walkBlocks(sc, b => {
      if (b && b.fields && b.fields.ANIM === id) n++;
    })));
    return n;
  }

  /** Frame index to draw right now (selected frame, or the clock frame while previewing). */
  function animFrameAt(a, now) {
    if (!a || !a.frames || !a.frames.length) return 0;
    const n = a.frames.length;
    if (!animPlaying) return Math.max(0, Math.min(n - 1, animSelFrame));
    const fps = Math.max(1, Math.min(60, Number(a.fps) || 8));
    const elapsed = Math.max(0, (now - animPlayStart) * fps / 1000);
    if (a.loop === false) return Math.min(n - 1, Math.floor(elapsed));
    return Math.floor(elapsed) % n;
  }

  const animImgCache = Object.create(null);

  function drawAnimPreviewImage(ctx, src, cx, cy, box) {
    if (!src) return;
    let img = animImgCache[src];
    if (!img) {
      img = new Image();
      img.onload = () => { if (codeMode === 'anim') drawAnimPreview(); };
      img.src = src;
      animImgCache[src] = img;
    }
    if (!img.complete || !img.naturalWidth) return; // loads in the background, then redraws
    const scale = Math.min(box / img.naturalWidth, box / img.naturalHeight);
    const w = img.naturalWidth * scale, h = img.naturalHeight * scale;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img, cx - w / 2, cy - h / 2, w, h);
  }

  function drawAnimFrame(ctx, frame, cx, cy) {
    if (isAssetRef(frame)) {
      const src = costumeImage(frame);
      if (src) drawAnimPreviewImage(ctx, src, cx, cy, 118);
      else {
        ctx.font = '700 64px sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillStyle = 'rgba(255,255,255,.6)';
        ctx.fillText('🖼', cx, cy);
      }
      return;
    }
    ctx.font = '900 96px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fff';
    ctx.fillText(String(frame || '❔'), cx, cy);
  }

  function drawAnimPreview() {
    const cv = $('anim-preview');
    if (!cv) return;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    const w = cv.width, h = cv.height;
    ctx.save();
    ctx.clearRect(0, 0, w, h);
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#232a63'); g.addColorStop(1, '#0c1024');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(255,255,255,.07)'; ctx.fillRect(0, h - 32, w, 32);
    ctx.fillStyle = 'rgba(255,255,255,.05)';
    for (let x = 20; x < w; x += 40) ctx.fillRect(x, h - 32, 1, 20);
    const a = selectedAnim();
    if (a && Array.isArray(a.frames) && a.frames.length) {
      const idx = animFrameAt(a, performance.now());
      drawAnimFrame(ctx, a.frames[idx], w / 2, h / 2 - 10);
      ctx.font = '700 11px system-ui, sans-serif';
      ctx.textAlign = 'left'; ctx.textBaseline = 'top';
      ctx.fillStyle = 'rgba(255,255,255,.75)';
      ctx.fillText((idx + 1) + ' / ' + a.frames.length + '  ·  ' + (a.fps || 8) + ' fps', 10, 9);
      if (a.loop === false) ctx.fillText('plays once', w - 62, 9);
    }
    ctx.restore();
  }

  function highlightAnimFrame(idx) {
    const strip = $('anim-frames');
    if (!strip) return;
    strip.querySelectorAll('.anim-frame').forEach((b, i) => b.classList.toggle('active', i === idx));
  }
  function setAnimFrameLabel(text) {
    const label = $('anim-frame-label');
    if (label && text) label.textContent = text;
  }
  function setAnimPlayLabel() {
    const btn = $('anim-play');
    if (btn) btn.textContent = animPlaying ? '⏸ Pause' : '▶ Play';
  }

  function stopAnimPlay() {
    if (animRaf) { cancelAnimationFrame(animRaf); animRaf = 0; }
    if (!animPlaying) { setAnimPlayLabel(); return; }
    animPlaying = false;
    setAnimPlayLabel();
    if (!project) return;
    const a = selectedAnim();
    highlightAnimFrame(animSelFrame);
    if (a && a.frames && a.frames.length) setAnimFrameLabel('Frame ' + (animSelFrame + 1) + ' of ' + a.frames.length);
    drawAnimPreview();
  }

  function animTick() {
    animRaf = 0;
    if (!animPlaying || codeMode !== 'anim') return;
    const a = selectedAnim();
    if (!a || !Array.isArray(a.frames) || !a.frames.length) { stopAnimPlay(); return; }
    const now = performance.now();
    const n = a.frames.length;
    const fps = Math.max(1, Math.min(60, Number(a.fps) || 8));
    const elapsed = Math.max(0, (now - animPlayStart) * fps / 1000);
    if (a.loop === false && elapsed >= n) {
      // One-shot preview finished: rest on the last frame.
      animPlaying = false;
      animSelFrame = n - 1;
      setAnimPlayLabel();
      highlightAnimFrame(n - 1);
      setAnimFrameLabel('Frame ' + n + ' of ' + n);
      drawAnimPreview();
      return;
    }
    const idx = a.loop === false ? Math.min(n - 1, Math.floor(elapsed)) : (Math.floor(elapsed) % n);
    highlightAnimFrame(idx);
    setAnimFrameLabel('Frame ' + (idx + 1) + ' of ' + n);
    drawAnimPreview();
    animRaf = requestAnimationFrame(animTick);
  }

  function toggleAnimPlay() {
    const a = selectedAnim();
    if (!a) return;
    if (animPlaying) { stopAnimPlay(); return; }
    animPlaying = true;
    animPlayStart = performance.now();
    setAnimPlayLabel();
    if (animRaf) cancelAnimationFrame(animRaf);
    animRaf = requestAnimationFrame(animTick);
  }

  function stepAnimFrame(dir) {
    const a = selectedAnim();
    if (!a || !a.frames || !a.frames.length) return;
    stopAnimPlay();
    const n = a.frames.length;
    animSelFrame = ((animSelFrame + dir) % n + n) % n;
    renderAnimPanel();
  }

  function animFramePreview(frame) {
    if (isAssetRef(frame)) {
      const src = costumeImage(frame);
      if (src) return el('img', { class: 'anim-frame-img', src: src, alt: '' });
      return el('span', { class: 'anim-frame-missing' }, '🖼');
    }
    return el('span', { class: 'anim-frame-emoji' }, String(frame || ''));
  }

  function renderAnimSelect(anim) {
    const sel = $('anim-select');
    if (!sel) return;
    sel.innerHTML = '';
    const list = animList();
    if (!list.length) {
      sel.disabled = true;
      sel.appendChild(el('option', { value: '' }, 'No animations yet'));
      return;
    }
    sel.disabled = false;
    list.forEach(a => sel.appendChild(el('option', { value: a.id }, a.name)));
    if (anim) sel.value = anim.id;
  }

  function renderAnimPanel() {
    const panel = $('anim-panel');
    if (!panel || !project) return;
    const a = selectedAnim();
    if (a) {
      const n = Math.max(1, (a.frames || []).length);
      animSelFrame = Math.max(0, Math.min(n - 1, animSelFrame));
    } else animSelFrame = 0;
    renderAnimSelect(a);
    const fps = $('anim-fps'), loop = $('anim-loop');
    if (fps) { fps.disabled = !a; fps.value = a ? String(a.fps || 8) : '8'; }
    if (loop) { loop.disabled = !a; loop.checked = a ? a.loop !== false : true; }
    const empty = $('anim-preview-empty');
    if (empty) empty.hidden = !!a;
    ['anim-rename', 'anim-delete', 'anim-addframe', 'anim-dupframe', 'anim-play', 'anim-prevframe', 'anim-nextframe'].forEach(id => {
      const b = $(id);
      if (b) b.disabled = !a;
    });
    const delFrame = $('anim-delframe');
    if (delFrame) delFrame.disabled = !a || (a.frames || []).length <= 1;
    const left = $('anim-left'), right = $('anim-right');
    if (left) left.disabled = !a || animSelFrame <= 0;
    if (right) right.disabled = !a || animSelFrame >= (a.frames.length - 1);
    const strip = $('anim-frames');
    if (strip) {
      strip.innerHTML = '';
      if (!a || !a.frames.length) {
        strip.appendChild(el('div', { class: 'anim-frames-empty muted small' }, 'No frames yet — press “＋ Frame” to add one'));
      } else {
        a.frames.forEach((f, i) => {
          strip.appendChild(el('button', {
            class: 'anim-frame' + (i === animSelFrame ? ' active' : ''),
            type: 'button', 'data-frame': String(i),
            title: 'Frame ' + (i + 1) + ' — click to select, double-click to replace',
            onclick: () => { stopAnimPlay(); animSelFrame = i; renderAnimPanel(); },
            ondblclick: () => openFramePicker(i)
          }, el('span', { class: 'anim-frame-num' }, String(i + 1)), animFramePreview(f)));
        });
      }
    }
    setAnimFrameLabel(a && a.frames.length ? ('Frame ' + (animSelFrame + 1) + ' of ' + a.frames.length) : 'No animation selected');
    setAnimPlayLabel();
    drawAnimPreview();
  }

  /** Shared wrapper for animation edits: undo snapshot, runtime reload, panel + palette refresh. */
  function mutateAnim(fn, opts) {
    if (!project) return;
    opts = opts || {};
    const before = snapshot();
    if (!opts.keepPlaying) stopAnimPlay();
    if (fn() === false) return;
    commitEdit(before);
    if (opts.runtime !== false) reloadRuntime();
    renderPalette();
    renderAnimPanel();
  }

  function newAnimation() {
    if (!project) return;
    const list = animList();
    const used = new Set(list.map(a => String(a.name).toLowerCase()));
    let n = list.length + 1;
    while (used.has(('animation ' + n).toLowerCase())) n++;
    const a = { id: uid('a'), name: 'Animation ' + n, fps: 8, loop: true, frames: ['😀', '😃', '😄'] };
    const before = snapshot();
    stopAnimPlay();
    list.push(a);
    animSelId = a.id;
    animSelFrame = 0;
    commitEdit(before);
    reloadRuntime();
    renderPalette();
    renderAnimPanel();
    toast('Animation “' + a.name + '” created — pick its frames below');
  }

  function renameAnimation() {
    const a = selectedAnim();
    if (!a) return;
    const raw = prompt('Animation name:', a.name);
    if (raw === null) return;
    const name = raw.trim().slice(0, 30);
    if (!name || name === a.name) return;
    const before = snapshot();
    stopAnimPlay();
    a.name = name;
    commitEdit(before);
    renderPalette();
    renderAnimPanel();
    toast('Animation renamed to “' + name + '”');
  }

  function deleteAnimation() {
    const a = selectedAnim();
    if (!a) return;
    const used = animUsedCount(a.id);
    const msg = used
      ? 'Delete animation “' + a.name + '”? ' + used + ' block' + (used === 1 ? '' : 's') + ' that use it will stop playing.'
      : 'Delete animation “' + a.name + '”?';
    if (!confirm(msg)) return;
    const list = animList();
    const before = snapshot();
    stopAnimPlay();
    list.splice(list.indexOf(a), 1);
    animSelId = null;
    animSelFrame = 0;
    commitEdit(before);
    reloadRuntime();
    renderPalette();
    renderAnimPanel();
    toast('Animation deleted');
  }

  function onAnimSelectChange(e) {
    animSelId = e.target.value;
    animSelFrame = 0;
    stopAnimPlay();
    renderAnimPanel();
  }

  function onAnimFpsChange(e) {
    const a = selectedAnim();
    if (!a) return;
    let v = Math.round(Number(e.target.value));
    if (!isFinite(v)) v = a.fps || 8;
    v = Math.max(1, Math.min(60, v));
    e.target.value = String(v);
    if (v === a.fps) return;
    const before = snapshot();
    a.fps = v;
    if (animPlaying) animPlayStart = performance.now();
    commitEdit(before);
    reloadRuntime();
    drawAnimPreview();
  }

  function onAnimLoopChange(e) {
    const a = selectedAnim();
    if (!a) return;
    const val = !!e.target.checked;
    if (val === (a.loop !== false)) return;
    const before = snapshot();
    a.loop = val;
    if (animPlaying) animPlayStart = performance.now();
    commitEdit(before);
    reloadRuntime();
    drawAnimPreview();
  }

  function addAnimFrame() {
    const a = selectedAnim();
    if (!a) return;
    mutateAnim(() => {
      const at = Math.min(a.frames.length, animSelFrame + 1);
      a.frames.splice(at, 0, '⭐');
      animSelFrame = at;
    });
  }

  function duplicateAnimFrame() {
    const a = selectedAnim();
    if (!a || !a.frames.length) return;
    mutateAnim(() => {
      const at = Math.min(a.frames.length, animSelFrame + 1);
      a.frames.splice(at, 0, a.frames[animSelFrame]);
      animSelFrame = at;
    });
  }

  function deleteAnimFrame() {
    const a = selectedAnim();
    if (!a) return;
    if (a.frames.length <= 1) { toast('An animation needs at least one frame'); return; }
    mutateAnim(() => {
      a.frames.splice(animSelFrame, 1);
      animSelFrame = Math.min(animSelFrame, a.frames.length - 1);
    });
  }

  function moveAnimFrame(dir) {
    const a = selectedAnim();
    if (!a) return;
    const j = animSelFrame + dir;
    if (j < 0 || j >= a.frames.length) return;
    mutateAnim(() => {
      const tmp = a.frames[animSelFrame];
      a.frames[animSelFrame] = a.frames[j];
      a.frames[j] = tmp;
      animSelFrame = j;
    });
  }

  function pickAnimFrame(idx, value) {
    const a = selectedAnim();
    if (!a || !value) return;
    mutateAnim(() => {
      if (idx >= a.frames.length) a.frames.push(value);
      else a.frames[idx] = value;
      animSelFrame = Math.min(idx, a.frames.length - 1);
    });
  }

  function openFramePicker(replaceIndex) {
    const a = selectedAnim();
    if (!a) return;
    const idx = Math.max(0, Math.min(a.frames.length - 1, replaceIndex));
    animSelFrame = idx;
    highlightAnimFrame(idx);
    setAnimFrameLabel('Frame ' + (idx + 1) + ' of ' + a.frames.length);
    const grid = el('div', { class: 'emoji-grid' });
    (global.EMOJI_COSTUMES || []).forEach(c => {
      const b = el('button', { class: 'emoji-pick', type: 'button', title: c.n }, c.e);
      b.addEventListener('click', () => { pickAnimFrame(idx, c.e); closeModal(); });
      grid.appendChild(b);
    });
    const assets = projectAssets().filter(asset => asset && typeof asset.data === 'string' && asset.data.indexOf('data:image/') === 0);
    const assetSection = el('div', null,
      el('h3', null, '🖼 Painted images'),
      assets.length
        ? el('div', { class: 'anim-asset-grid' }, assets.map(asset => {
            const b = el('button', { class: 'anim-asset-pick', type: 'button', title: asset.name || 'Painted image' },
              el('img', { src: asset.data, alt: '' }),
              el('span', null, String(asset.name || 'Image').slice(0, 16)));
            b.addEventListener('click', () => { pickAnimFrame(idx, 'asset:' + asset.id); closeModal(); });
            return b;
          }))
        : el('p', { class: 'muted small' }, 'Paint a costume or backdrop with 🎨 and it will show up here as a frame.')
    );
    const content = el('div', { class: 'anim-picker' },
      el('h2', null, 'Choose frame ' + (idx + 1)),
      el('p', { class: 'muted' }, 'Pick an emoji or a painted image for frame ' + (idx + 1) + ' of “' + a.name + '”.'),
      grid,
      assetSection,
      el('div', { class: 'modal-actions' }, el('button', { class: 'btn ghost-dark', type: 'button', onclick: closeModal }, 'Cancel'))
    );
    openModal(content);
  }

  // ---- workspace editing events ------------------------------------------------
  function onWorkspaceFocusIn(e) {
    const t = e.target;
    if (t.matches && t.matches('input, select')) editSnapshot = snapshot();
  }
  function onWorkspaceFocusOut(e) {
    const t = e.target;
    if (t.matches && t.matches('input, select')) {
      // Text inputs commit on "change"; nothing else to do here besides clearing.
      editSnapshot = null;
    }
  }

  function onWorkspaceInput(e) {
    const t = e.target;
    const hostEl = t.closest && t.closest('[data-block-id]');
    if (!hostEl) return;
    if (t.classList.contains('lit')) {
      const b = findBlock(hostEl.dataset.blockId);
      if (b && b.inputs[t.dataset.input]) {
        b.inputs[t.dataset.input].value = t.value;
        t.size = sizeFor(t.value);
      }
      saveSoon();
    } else if (t.classList.contains('field-color')) {
      const b = findBlock(hostEl.dataset.blockId);
      if (b) b.fields[t.dataset.field] = t.value;
      saveSoon();
    }
  }

  function onWorkspaceChange(e) {
    const t = e.target;
    const hostEl = t.closest && t.closest('[data-block-id]');
    if (!hostEl) return;
    if (t.classList.contains('lit') || t.classList.contains('field-color')) {
      commitEdit(editSnapshot);
      return;
    }
    if (t.tagName === 'SELECT') {
      const b = findBlock(hostEl.dataset.blockId);
      if (!b) return;
      const name = t.dataset.field;
      const def = global.BLOCK_DEFS[b.type];
      const fdef = def.fields[name];
      if (t.value === NEW_SENTINEL) {
        const created = createFieldEntry(fdef);
        if (created === null) { t.value = String(b.fields[name] === undefined ? '' : b.fields[name]); return; }
        b.fields[name] = created;
        commitEdit(editSnapshot);
        renderWorkspace();
        renderPalette();
        return;
      }
      b.fields[name] = t.value;
      commitEdit(editSnapshot);
    }
  }

  /** "+ New…" in a dropdown for variables / messages. Returns the new value or null if cancelled. */
  function createFieldEntry(fdef) {
    if (!fdef) return null;
    if (fdef.from === 'variables') {
      let name = prompt('New variable name:', 'my variable');
      if (name === null) return null;
      name = (name.trim() || 'my variable').slice(0, 30);
      const base = name;
      let n = 2;
      while (project.variables.some(v => v.name.toLowerCase() === name.toLowerCase())) name = base + ' ' + (n++);
      const v = { id: uid('v'), name: name, value: 0 };
      project.variables.push(v);
      return v.id;
    }
    if (fdef.from === 'lists') {
      let name = prompt('New list name:', 'my list');
      if (name === null) return null;
      name = (name.trim() || 'my list').slice(0, 30);
      const base = name;
      let n = 2;
      while (project.lists.some(l => l.name.toLowerCase() === name.toLowerCase())) name = base + ' ' + (n++);
      const l = { id: uid('l'), name: name, items: [] };
      project.lists.push(l);
      return l.id;
    }
    if (fdef.from === 'messages') {
      let name = prompt('New message name:', 'message1');
      if (name === null) return null;
      name = (name.trim() || 'message1').slice(0, 30);
      const base = name;
      let n = 2;
      while (project.broadcasts.some(m => m.toLowerCase() === name.toLowerCase())) name = base + ' ' + (n++);
      project.broadcasts.push(name);
      return name;
    }
    return null;
  }

  // ---- palette events ------------------------------------------------------------
  function onPaletteClick(e) {
    if (codeMode === 'anim') return; // the palette belongs to the Blocks tab
    if (e.target.closest('[data-action="new-list"]')) {
      const name0 = prompt('New list name:', 'my list');
      if (name0 === null) return;
      pushUndo();
      let name = (name0.trim() || 'my list').slice(0, 30);
      const base = name;
      let n = 2;
      while (project.lists.some(l => l.name.toLowerCase() === name.toLowerCase())) name = base + ' ' + (n++);
      project.lists.push({ id: uid('l'), name: name, items: [] });
      renderPalette();
      saveSoon();
      return;
    }
    const btn = e.target.closest('[data-action="new-variable"]');
    if (!btn) return;
    const name0 = prompt('New variable name:', 'my variable');
    if (name0 === null) return;
    pushUndo();
    let name = (name0.trim() || 'my variable').slice(0, 30);
    const base = name;
    let n = 2;
    while (project.variables.some(v => v.name.toLowerCase() === name.toLowerCase())) name = base + ' ' + (n++);
    project.variables.push({ id: uid('v'), name: name, value: 0 });
    renderPalette();
    saveSoon();
  }

  function onPalettePointerDown(e) {
    if (codeMode === 'anim') return; // the palette belongs to the Blocks tab
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (e.target.closest('button')) return;
    const item = e.target.closest('.palette-item');
    if (!item || !item.dataset.type) return;
    e.preventDefault();
    pendingDrag = {
      startX: e.clientX, startY: e.clientY, fromPalette: true, type: item.dataset.type,
      isReporter: isReporterType(item.dataset.type), el: item.querySelector('.block')
    };
  }

  function isReporterType(type) {
    const def = global.BLOCK_DEFS[type];
    return !!def && (def.shape === 'reporter' || def.shape === 'boolean');
  }

  // ---- workspace pointer down (start of a drag) -----------------------------------
  function onWorkspacePointerDown(e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (e.target.closest('input, select, textarea, option, button')) return;
    const blockEl = e.target.closest('[data-tag="block"]');
    if (!blockEl) return;
    const b = findBlock(blockEl.dataset.blockId);
    if (!b) return;
    // Let a focused editor field commit its value before we start dragging.
    if (document.activeElement && document.activeElement !== document.body && $('workspace').contains(document.activeElement) && document.activeElement.blur) {
      document.activeElement.blur();
    }
    e.preventDefault();
    pendingDrag = {
      startX: e.clientX, startY: e.clientY, fromPalette: false, blockId: b.id,
      isReporter: isReporterType(b.type), el: blockEl
    };
  }

  // ---- drag implementation -----------------------------------------------------------
  const DRAG_THRESHOLD = 4;
  let lineEl = null;

  function beginDrag(p, e) {
    const sprite = currentSprite();
    let kind, dragged, ghostBlock, origin = null, undoBefore = null;

    if (p.isReporter) {
      kind = 'reporter';
      if (p.fromPalette) {
        dragged = newBlock(p.type);
      } else {
        const slot = findReporterSlot(p.blockId);
        if (!slot) return;
        undoBefore = snapshot();
        slot.host.inputs[slot.name].block = null;
        dragged = slot.block;
        origin = { type: 'slot', hostId: slot.host.id, inputName: slot.name };
        renderWorkspace();
      }
      ghostBlock = renderBlock(dragged, { palette: true }, sprite);
    } else {
      kind = 'stack';
      if (p.fromPalette) {
        dragged = [newBlock(p.type)];
      } else {
        const loc = locateInScripts(p.blockId, sprite);
        if (!loc) return;
        undoBefore = snapshot();
        dragged = loc.arr.splice(loc.index);
        origin = { type: 'stack', arr: loc.arr, index: loc.index };
        renderWorkspace();
      }
      ghostBlock = renderBlock(dragged[0], { palette: true }, sprite);
    }

    const rect = p.el.getBoundingClientRect();
    const offX = clamp(p.startX - rect.left, 0, Math.max(0, rect.width));
    const offY = clamp(p.startY - rect.top, 0, Math.min(rect.height, 40));
    const ghost = el('div', { class: 'drag-ghost' }, ghostBlock);
    document.body.appendChild(ghost);

    drag = {
      kind: kind, fromPalette: p.fromPalette, dragged: dragged, ghost: ghost,
      offX: offX, offY: offY, origin: origin, undoBefore: undoBefore, hint: null
    };
    positionGhost(e.clientX, e.clientY);
    lineEl = $('drop-line');
  }

  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

  let ghostX = 0, ghostY = 0;
  function positionGhost(x, y) {
    ghostX = x - drag.offX;
    ghostY = y - drag.offY;
    drag.ghost.style.left = ghostX + 'px';
    drag.ghost.style.top = ghostY + 'px';
  }

  function computeHint(x, y) {
    const target = document.elementFromPoint(x, y);
    if (!target) return null;
    const palette = target.closest('#palette');
    if (palette && !drag.fromPalette) return { kind: 'delete' };
    if (palette) return null;
    const ws = $('workspace');
    if (!target.closest('#workspace')) return null;

    if (drag.kind === 'reporter') {
      const slot = target.closest('.slot[data-input]');
      if (!slot) return null;
      const hostEl = slot.closest('[data-tag="block"]');
      if (!hostEl || !hostEl.dataset.blockId) return null;
      return { kind: 'slot', blockId: hostEl.dataset.blockId, input: slot.dataset.input };
    }

    const bEl = target.closest('[data-tag="block"]');
    if (!bEl) return { kind: 'end' };
    const targetId = bEl.dataset.blockId;
    const tBlock = findBlock(targetId);
    if (!tBlock) return { kind: 'end' };
    const tdef = global.BLOCK_DEFS[tBlock.type];
    const mouthEl = target.closest('.b-mouth');
    if (mouthEl && bEl.contains(mouthEl)) {
      return { kind: 'inside', blockId: targetId, mouth: mouthEl.dataset.mouth };
    }
    const rowEl = bEl.querySelector(':scope > .b-row');
    const rr = rowEl.getBoundingClientRect();
    if (tdef.body) {
      if (y >= rr.top && y <= rr.bottom) {
        const rel = (y - rr.top) / rr.height;
        if (rel < 0.5) return { kind: 'before', blockId: targetId };
        return { kind: 'inside', blockId: targetId, mouth: tdef.body[0], atStart: true };
      }
      if (tdef.shape === 'cap') return { kind: 'inside', blockId: targetId, mouth: tdef.body[0] };
      return { kind: 'after', blockId: targetId };
    }
    return { kind: y < rr.top + rr.height / 2 ? 'before' : 'after', blockId: targetId };
  }

  function validateHint(hint) {
    const sprite = currentSprite();
    const isHat = global.BLOCK_DEFS[drag.dragged[0].type].shape === 'hat';
    if (hint.kind === 'end') return true;
    if (hint.kind === 'slot') return false;
    const loc = locateInScripts(hint.blockId, sprite);
    if (!loc) return false;
    const target = loc.block;
    const tdef = global.BLOCK_DEFS[target.type];

    if (hint.kind === 'inside') {
      if (isHat) return false;
      return !!(tdef.body && tdef.body.indexOf(hint.mouth) !== -1);
    }
    if (hint.kind !== 'before' && hint.kind !== 'after') return false;

    if (isHat) {
      if (loc.parent !== null) return false;
      if (hint.kind === 'before') return loc.index === 0 || global.BLOCK_DEFS[loc.arr[loc.index - 1].type].shape === 'hat';
      const next = loc.arr[loc.index + 1];
      return !next || global.BLOCK_DEFS[next.type].shape === 'hat';
    }
    if (hint.kind === 'after' && tdef.shape === 'cap') return false;
    if (hint.kind === 'before') {
      if (loc.parent === null && tdef.shape === 'hat') return false;
      const prev = loc.arr[loc.index - 1];
      if (prev && global.BLOCK_DEFS[prev.type].shape === 'cap') return false;
    }
    return true;
  }

  function insertStack(hint, dragged) {
    const sprite = currentSprite();
    if (hint.kind === 'end') { sprite.scripts.push(dragged); return; }
    if (hint.kind === 'inside') {
      const t = findBlock(hint.blockId);
      if (!t) return;
      const arr = t[hint.mouth] || (t[hint.mouth] = []);
      if (hint.atStart) arr.unshift(...dragged); else arr.push(...dragged);
      return;
    }
    const loc = locateInScripts(hint.blockId, sprite);
    if (!loc) { sprite.scripts.push(dragged); return; }
    loc.arr.splice(hint.kind === 'before' ? loc.index : loc.index + 1, 0, ...dragged);
  }

  function clearHintUI() {
    const scripts = $('scripts');
    if (scripts) scripts.querySelectorAll('.drop-into, .drop-hover').forEach(n => n.classList.remove('drop-into', 'drop-hover'));
    const pal = $('palette');
    if (pal) pal.classList.remove('drag-delete');
    if (lineEl) lineEl.style.display = 'none';
    const ws = $('workspace');
    if (ws) ws.classList.remove('drop-end');
  }

  function drawHint(hint) {
    clearHintUI();
    if (!hint) return;
    const scripts = $('scripts');
    if (hint.kind === 'delete') { $('palette').classList.add('drag-delete'); return; }
    if (hint.kind === 'end') { $('workspace').classList.add('drop-end'); return; }
    if (hint.kind === 'slot') {
      const hostEl = scripts.querySelector('[data-tag="block"][data-block-id="' + hint.blockId + '"]');
      if (!hostEl) return;
      const row = hostEl.querySelector(':scope > .b-row');
      const slot = row && row.querySelector('.slot[data-input="' + hint.input + '"]');
      if (slot) slot.classList.add('drop-hover');
      return;
    }
    if (hint.kind === 'inside') {
      const mouth = scripts.querySelector('[data-block-id="' + hint.blockId + '"] > .b-mouth[data-mouth="' + hint.mouth + '"]');
      if (mouth) mouth.classList.add('drop-into');
      return;
    }
    const targetEl = scripts.querySelector('[data-block-id="' + hint.blockId + '"]');
    if (!targetEl || !lineEl) return;
    const sr = scripts.getBoundingClientRect();
    const r = targetEl.getBoundingClientRect();
    lineEl.style.display = 'block';
    lineEl.style.left = (r.left - sr.left) + 'px';
    lineEl.style.width = r.width + 'px';
    lineEl.style.top = ((hint.kind === 'before' ? r.top : r.bottom) - sr.top - 3) + 'px';
  }

  function restoreOrigin(d) {
    if (!d.origin) return;
    if (d.origin.type === 'slot') {
      const host = findBlock(d.origin.hostId);
      if (host && host.inputs[d.origin.inputName]) host.inputs[d.origin.inputName].block = d.dragged;
    } else {
      d.origin.arr.splice(d.origin.index, 0, ...d.dragged);
    }
  }

  function cleanupDrag() {
    if (drag && drag.ghost && drag.ghost.parentNode) drag.ghost.parentNode.removeChild(drag.ghost);
    clearHintUI();
    drag = null;
    lineEl = null;
  }

  function onPointerMove(e) {
    if (pendingDrag && !drag) {
      if (Math.hypot(e.clientX - pendingDrag.startX, e.clientY - pendingDrag.startY) < DRAG_THRESHOLD) return;
      const p = pendingDrag;
      pendingDrag = null;
      beginDrag(p, e);
      if (!drag) return;
    }
    if (!drag) return;
    positionGhost(e.clientX, e.clientY);
    const hint = computeHint(e.clientX, e.clientY);
    if (!sameHint(hint, drag.hint)) {
      drag.hint = hint;
      drawHint(hint);
    }
  }

  function sameHint(a, b) {
    if (!a || !b) return a === b;
    return a.kind === b.kind && a.blockId === b.blockId && a.input === b.input && a.mouth === b.mouth && !!a.atStart === !!b.atStart;
  }

  function onPointerUp() {
    pendingDrag = null;
    if (!drag) return;
    const d = drag;
    const hint = d.hint;
    let ok = false;
    let changed = false;

    if (hint) {
      if (d.kind === 'reporter') {
        if (hint.kind === 'slot') {
          const host = findBlock(hint.blockId);
          if (host && host.inputs[hint.input]) {
            recordDragUndo(d);
            host.inputs[hint.input].block = d.dragged;
            ok = true; changed = true;
          }
        } else if (hint.kind === 'delete' && !d.fromPalette) {
          recordDragUndo(d);
          ok = true; changed = true;
        }
      } else {
        if ((hint.kind === 'before' || hint.kind === 'after' || hint.kind === 'inside' || hint.kind === 'end') && validateHint(hint)) {
          recordDragUndo(d);
          insertStack(hint, d.dragged);
          ok = true; changed = true;
        } else if (hint.kind === 'delete' && !d.fromPalette) {
          recordDragUndo(d);
          ok = true; changed = true;
        }
      }
    }

    if (!ok) restoreOrigin(d);
    cleanupDrag();
    const sp = currentSprite();
    if (sp) sp.scripts = sp.scripts.filter(sc => sc && sc.length);
    renderWorkspace();
    if (changed) saveSoon();
  }

  // ============================================================================
  // Stage, sprites, backdrop
  // ============================================================================
  function renderSprites() {
    const wrap = $('sprite-list');
    wrap.innerHTML = '';
    project.sprites.forEach(sp => {
      const img = costumeImage(sp.costume);
      const thumb = img
        ? el('div', { class: 'sprite-emoji sprite-img-wrap' }, el('img', { class: 'sprite-img', src: img, alt: '' }))
        : el('div', { class: 'sprite-emoji' }, isAssetRef(sp.costume) ? '🖼' : sp.costume);
      const card = el('div', { class: 'sprite-card' + (sp.id === currentSpriteId ? ' active' : ''), 'data-sprite-id': sp.id, title: 'Click to edit, double-click to rename' },
        thumb,
        el('div', { class: 'sprite-name' }, sp.name),
        el('div', { class: 'sprite-tools' },
          el('button', { class: 'icon-btn', type: 'button', 'data-act': 'paint', title: 'Paint costume' }, '🎨'),
          el('button', { class: 'icon-btn', type: 'button', 'data-act': 'duplicate', title: 'Duplicate sprite' }, '⧉'),
          el('button', { class: 'icon-btn', type: 'button', 'data-act': 'delete', title: 'Delete sprite' }, '✕')
        )
      );
      wrap.appendChild(card);
    });
    wrap.appendChild(el('button', { class: 'sprite-add', id: 'btn-add-sprite', type: 'button' }, '＋ Add sprite'));
  }

  function selectSprite(id) {
    if (id === currentSpriteId) return;
    if (!flushJs()) return; // apply pending JavaScript edits for the current sprite first
    currentSpriteId = id;
    editSnapshot = null;
    renderSprites();
    renderWorkspace();
    renderPalette();
  }

  function uniqueSpriteName() {
    let n = 1;
    const names = new Set(project.sprites.map(s => s.name.toLowerCase()));
    while (names.has(('sprite' + (n === 1 ? '' : n)).toLowerCase())) n++;
    return 'Sprite' + (n === 1 ? '' : n);
  }

  function cloneSpriteWithNewIds(sp) {
    const copy = JSON.parse(JSON.stringify(sp));
    copy.id = uid('s');
    copy.name = (sp.name + ' copy').slice(0, 24);
    copy.scripts.forEach(sc => walkBlocks(sc, b => { b.id = uid('b'); }));
    return copy;
  }

  function reloadRuntime() {
    if (rt) rt.load(project);
    updateStageSpeedUI();
  }

  function onSpriteListClick(e) {
    if (e.target.closest('#btn-add-sprite')) { if (!flushJs()) return; openSpritePicker(); return; }
    const card = e.target.closest('.sprite-card');
    if (!card) return;
    const id = card.dataset.spriteId;
    const sp = project.sprites.find(s => s.id === id);
    if (!sp) return;
    const act = e.target.closest('[data-act]');
    if (act) {
      e.stopPropagation();
      if (act.dataset.act !== 'paint' && !flushJs()) return;
      if (act.dataset.act === 'paint') {
        paintSpriteCostume(sp);
      } else if (act.dataset.act === 'duplicate') {
        pushUndo();
        const copy = cloneSpriteWithNewIds(sp);
        const idx = project.sprites.indexOf(sp);
        project.sprites.splice(idx + 1, 0, copy);
        currentSpriteId = copy.id;
        reloadRuntime();
        renderSprites(); renderWorkspace(); renderPalette();
        saveSoon();
      } else if (act.dataset.act === 'delete') {
        if (project.sprites.length <= 1) { toast('A project needs at least one sprite'); return; }
        if (!confirm('Delete sprite "' + sp.name + '" and all its code?')) return;
        pushUndo();
        project.sprites.splice(project.sprites.indexOf(sp), 1);
        if (currentSpriteId === id) currentSpriteId = project.sprites[0].id;
        reloadRuntime();
        renderSprites(); renderWorkspace(); renderPalette();
        saveSoon();
      }
      return;
    }
    selectSprite(id);
  }

  function onSpriteListDblClick(e) {
    const nameEl = e.target.closest('.sprite-name');
    if (!nameEl) return;
    const card = nameEl.closest('.sprite-card');
    const sp = project.sprites.find(s => s.id === card.dataset.spriteId);
    if (!sp) return;
    const name = prompt('Sprite name:', sp.name);
    if (name === null) return;
    const clean = name.trim().slice(0, 24);
    if (!clean || clean === sp.name) return;
    if (!flushJs()) return;
    pushUndo();
    sp.name = clean;
    renderSprites(); renderWorkspace(); renderPalette();
    saveSoon();
  }

  function openEmojiModal() {
    const grid = el('div', { class: 'emoji-grid' });
    global.EMOJI_COSTUMES.forEach(c => {
      const b = el('button', { class: 'emoji-pick', type: 'button', title: c.n }, c.e);
      b.addEventListener('click', () => {
        if (!flushJs()) return;
        pushUndo();
        const sp = {
          id: uid('s'), name: uniqueSpriteName(), x: 0, y: 0, direction: 90, size: 100,
          visible: true, costume: c.e, scripts: []
        };
        project.sprites.push(sp);
        currentSpriteId = sp.id;
        reloadRuntime();
        closeModal();
        renderSprites(); renderWorkspace(); renderPalette();
        saveSoon();
      });
      grid.appendChild(b);
    });
    const content = el('div', null,
      el('h2', null, 'Choose a sprite'),
      el('p', { class: 'muted' }, 'Every emoji is a ready-to-use costume. You can switch costumes with blocks, too.'),
      grid,
      el('div', { class: 'modal-actions' }, el('button', { class: 'btn ghost-dark', type: 'button', onclick: closeModal }, 'Cancel'))
    );
    openModal(content);
  }

  function renderBackdropSelect() {
    const sel = $('backdrop-select');
    const current = (project.stage && project.stage.backdrop) || 'sky';
    sel.innerHTML = '';
    global.BACKDROPS.forEach(b => sel.appendChild(el('option', { value: b.id }, b.name)));
    projectAssets().filter(a => a && a.kind === 'backdrop').forEach(a => {
      sel.appendChild(el('option', { value: 'asset:' + a.id }, '🖼 ' + String(a.name || 'My backdrop').slice(0, 24)));
    });
    if (!Array.from(sel.options).some(o => o.value === current)) {
      sel.appendChild(el('option', { value: current }, isAssetRef(current) ? '🖼 (missing image)' : String(current)));
    }
    sel.value = current;
  }

  function onBackdropChange(e) {
    const before = snapshot();
    project.stage = project.stage || {};
    project.stage.backdrop = e.target.value;
    commitEdit(before);
  }

  function bindStageControls() {
    $('btn-flag').addEventListener('click', () => {
      if (!rt) return;
      if (!flushJs()) return; // apply pending JavaScript edits before running
      rt._audio(); // unlock audio inside the user gesture
      rt.greenFlag();
    });
    $('btn-stop').addEventListener('click', () => { if (rt) rt.stopAll(); });
    $('btn-fullscreen').addEventListener('click', toggleFullscreen);
    $('backdrop-select').addEventListener('change', onBackdropChange);
    const bgStore = $('btn-bg-store');
    if (bgStore) bgStore.addEventListener('click', openBackdropStore);
    const bgPaint = $('btn-bg-paint');
    if (bgPaint) bgPaint.addEventListener('click', paintBackdrop);
    const dbg = $('btn-debug');
    if (dbg) dbg.addEventListener('click', () => toggleDebugPanel());
    const speed = $('btn-stage-settings');
    if (speed) speed.addEventListener('click', openStageSettings);
  }

  function toggleFullscreen() {
    const card = document.querySelector('.stage-card');
    if (!card) return;
    card.classList.toggle('fullscreen');
    $('btn-fullscreen').textContent = card.classList.contains('fullscreen') ? '✕' : '⛶';
  }

  // ---- stage speed (FPS / Turbo) + live debugger ------------------------------
  let debugTimer = null;

  function updateStageSpeedUI() {
    const badge = $('stage-speed'), btn = $('btn-stage-settings');
    const fps = rt ? rt.stageFps : 60;
    if (badge) badge.hidden = fps !== 0;
    if (btn) {
      btn.textContent = fps === 0 ? '⚡' : '⚙';
      btn.title = fps === 0 ? 'Stage speed: Turbo (no FPS limit) — click to change' : 'Stage speed: ' + fps + ' FPS — click to change';
      btn.classList.toggle('active', fps === 0);
    }
  }

  function applyStageFps(fps) {
    const before = snapshot();
    const v = rt ? rt.setFps(fps) : fps;
    project.stage = project.stage || {};
    project.stage.fps = v;
    commitEdit(before);
    updateStageSpeedUI();
    return v;
  }

  function openStageSettings() {
    const current = rt ? rt.stageFps : 60;
    const presets = [
      { v: 15, l: '15 FPS', d: 'Slow & steady — retro feel' },
      { v: 30, l: '30 FPS', d: 'Half speed, light on CPU' },
      { v: 60, l: '60 FPS', d: 'Standard — one step per frame' },
      { v: 120, l: '120 FPS', d: 'Fast — for high-refresh screens' },
      { v: 144, l: '144 FPS', d: 'Extra smooth on 144 Hz displays' },
      { v: 0, l: '⚡ Turbo', d: 'No FPS limit — many logic steps every frame' }
    ];
    const grid = el('div', { class: 'fps-grid' });
    presets.forEach(p => {
      grid.appendChild(el('button', {
        type: 'button', class: 'fps-opt' + (p.v === current ? ' active' : ''), 'data-fps': String(p.v)
      }, el('b', null, p.l), el('span', null, p.d)));
    });
    const customInput = el('input', {
      type: 'number', min: '10', max: '240', step: '1', value: String(current === 0 ? 60 : current),
      'aria-label': 'Custom frames per second'
    });
    const applyBtn = el('button', { type: 'button', class: 'btn ghost-dark small' }, 'Set FPS');
    const sync = () => {
      const cur = rt ? rt.stageFps : 60;
      grid.querySelectorAll('.fps-opt').forEach(b => b.classList.toggle('active', Number(b.dataset.fps) === cur));
      if (cur !== 0) customInput.value = String(cur);
    };
    grid.addEventListener('click', e => {
      const btn = e.target.closest('[data-fps]');
      if (!btn) return;
      applyStageFps(Number(btn.dataset.fps));
      sync();
    });
    const applyCustom = () => {
      let n = Math.round(Number(customInput.value));
      if (!isFinite(n)) n = 60;
      n = Math.max(10, Math.min(240, n));
      customInput.value = String(n);
      applyStageFps(n);
      sync();
    };
    applyBtn.addEventListener('click', applyCustom);
    customInput.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); applyCustom(); } });

    const content = el('div', { class: 'stage-settings' },
      el('h2', null, 'Stage speed'),
      el('p', { class: 'muted' }, 'Choose how fast the stage refreshes. Your choice is saved inside the project, so it also runs in My Projects and published games.'),
      grid,
      el('div', { class: 'fps-custom-row' },
        el('label', { class: 'form-row' }, 'Custom FPS (10–240)', customInput),
        applyBtn
      ),
      el('p', { class: 'note' }, '⚡ Turbo runs extra logic steps inside an ~8 ms budget on every screen frame instead of waiting for the next frame — ideal for heavy loops, physics, clones and procedural generation. Combine it with “run without screen refresh” in the Control category, and open the 📊 debugger to watch real FPS and logic steps/s.'),
      el('div', { class: 'modal-actions' },
        el('button', { class: 'btn primary', type: 'button', onclick: closeModal }, 'Done')
      )
    );
    openModal(content);
  }

  function renderDebugPanel() {
    const panel = $('stage-debug');
    if (!panel || panel.hidden || !rt) return;
    const s = rt.getStats();
    panel.innerHTML = '';
    panel.appendChild(el('div', { class: 'dbg-title' }, s.turbo ? '⚡ Turbo mode' : '🎯 ' + s.targetFps + ' FPS target'));
    panel.appendChild(el('div', { class: 'dbg-row' }, el('span', null, 'Real speed'), el('b', null, s.fps.toFixed(1) + ' fps')));
    if (s.stepsPerSecond > 0) {
      panel.appendChild(el('div', { class: 'dbg-row' }, el('span', null, 'Logic speed'), el('b', { class: s.stepsPerSecond > s.fps * 1.6 ? 'dbg-turbo' : '' }, s.stepsPerSecond + ' steps/s')));
    }
    panel.appendChild(el('div', { class: 'dbg-row' }, el('span', null, 'Threads'), el('b', null, String(s.threads))));
    panel.appendChild(el('div', { class: 'dbg-row' }, el('span', null, 'Clones'), el('b', null, s.clones + ' / ' + s.cloneLimit)));
    panel.appendChild(el('div', { class: 'dbg-row' }, el('span', null, 'Scripts'), el('b', null, String(s.scripts))));
    panel.appendChild(el('div', { class: 'dbg-row' }, el('span', null, 'Blocks'), el('b', null, String(s.blocks))));
    panel.appendChild(el('div', { class: 'dbg-row' }, el('span', null, 'Instances'), el('b', null, String(s.sprites))));
    panel.appendChild(el('div', { class: 'dbg-row' }, el('span', null, 'Status'), el('b', null, s.frozen ? '❄ frozen' : (s.running ? '▶ running' : '⏹ stopped'))));
  }

  function toggleDebugPanel(force) {
    const panel = $('stage-debug'), btn = $('btn-debug');
    if (!panel) return;
    const show = typeof force === 'boolean' ? force : panel.hidden;
    panel.hidden = !show;
    if (btn) btn.classList.toggle('active', show);
    if (debugTimer) { clearInterval(debugTimer); debugTimer = null; }
    if (show) {
      renderDebugPanel();
      debugTimer = setInterval(renderDebugPanel, 250);
    }
  }

  // ============================================================================
  // Modals
  // ============================================================================
  function openModal(content, opts) {
    const root = $('modal-root');
    root.innerHTML = '';
    const back = el('div', { class: 'modal-back' });
    const box = el('div', { class: 'modal' }, content);
    back.appendChild(box);
    root.appendChild(back);
    root.classList.add('open');
    back.addEventListener('pointerdown', e => {
      if (e.target === back && !(opts && opts.locked)) closeModal();
    });
    return box;
  }
  function closeModal() {
    const root = $('modal-root');
    root.classList.remove('open');
    root.innerHTML = '';
  }
  function isModalOpen() { return $('modal-root').classList.contains('open'); }

  // ---- publish modal -----------------------------------------------------------
  function siteUrl(path) {
    const cfg = global.CRASH_CONFIG || {};
    if (cfg.publicUrl) return String(cfg.publicUrl).replace(/\/+$/, '') + '/' + path;
    return new URL(path, location.href.split('?')[0].split('#')[0]).href;
  }

  async function copyText(text, inputEl) {
    try {
      if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); return true; }
    } catch (e) { /* fall through */ }
    try {
      const tmp = inputEl || el('textarea', { style: { position: 'fixed', opacity: '0' } });
      if (!inputEl) { tmp.value = text; document.body.appendChild(tmp); }
      tmp.select();
      const ok = document.execCommand('copy');
      if (!inputEl) document.body.removeChild(tmp);
      return ok;
    } catch (e) { return false; }
  }

  // ---- accounts ----------------------------------------------------------------
  function currentSession() {
    return (global.CrashAuth && global.CrashAuth.getSession()) || null;
  }

  function updateAccountUI() {
    const btn = $('btn-account');
    if (!btn) return;
    const s = currentSession();
    if (s) {
      btn.textContent = '👤 ' + (s.displayName || s.username);
      btn.classList.add('signed-in');
      btn.title = 'Signed in as @' + s.username;
    } else {
      btn.textContent = 'Sign in';
      btn.classList.remove('signed-in');
      btn.title = 'Sign in or create an account';
    }
    try { document.dispatchEvent(new CustomEvent('crash:session', { detail: s })); } catch (e) { /* old browser */ }
    if (global.CrashAIWidget && typeof global.CrashAIWidget.refreshCredits === 'function') global.CrashAIWidget.refreshCredits();
  }

  // ---- AI builder <-> editor ----------------------------------------------------
  /** Apply a project produced by the AI widget. Build = new project; tweak = same project, new blocks. */
  function applyAIProject(raw, info) {
    const kind = info && info.kind === 'tweak' ? 'tweak' : 'build';
    const live = currentSession();
    const prev = project;
    const src = Object.assign({}, raw || {});
    if (kind === 'tweak' && prev) {
      src.id = prev.id;
    } else {
      saveNow(); // keep the current project safe before switching to the new one
      src.id = uid('p');
    }
    const np = normalizeProject(src);
    if (kind === 'tweak' && prev) {
      // Keep the open project's identity so it stays the same project in My Projects and when published.
      np.createdAt = prev.createdAt || np.createdAt;
      np.updatedAt = Date.now();
      np.owner = prev.owner || (live ? live.username : '');
      np.author = prev.author || (live ? (live.displayName || live.username) : '');
      np.publishedSlug = prev.publishedSlug || null;
    } else {
      np.createdAt = Date.now();
      np.updatedAt = np.createdAt;
      np.owner = live ? live.username : '';
      np.author = live ? (live.displayName || live.username) : (np.author || '');
      np.publishedSlug = null;
    }
    loadProject(np);
    saveNow();
    clearTimeout(remoteTimer);
    pushProjectToAccount(true);
    history.replaceState(null, '', location.pathname);
    if (rt) {
      try { rt._audio(); } catch (e) { /* audio needs a gesture on some browsers */ }
      rt.greenFlag();
    }
    return project;
  }

  function initAIWidget() {
    const widget = global.CrashAIWidget;
    if (!widget || typeof widget.init !== 'function') return;
    widget.init({
      getProject: () => { flushJs(); return project; },
      applyProject: (raw, info) => applyAIProject(raw, info),
      requireSignIn: (reason) => {
        openAuthModal({
          mode: 'signin',
          reason: reason || 'Sign in to use the AI builder — your daily AI credits are tied to your account.',
          then: () => { if (typeof widget.open === 'function') widget.open(); }
        });
      },
      toast: (msg) => toast(msg)
    });
  }

  function onAccountClick() {
    if (currentSession()) openAccountModal();
    else openAuthModal({});
  }

  /** Sign-in / create-account dialog. opts.then runs after a successful sign in or sign up. */
  function openAuthModal(opts) {
    opts = opts || {};
    let mode = opts.mode === 'signin' ? 'signin' : 'signup';

    function render() {
      const isSignup = mode === 'signup';
      const nameIn = el('input', { id: 'auth-name', maxlength: '24', placeholder: 'e.g. Alex', autocomplete: 'name' });
      const userIn = el('input', { id: 'auth-username', maxlength: '20', placeholder: 'e.g. alex_makes_games', autocomplete: 'username', spellcheck: 'false' });
      const passIn = el('input', { id: 'auth-password', type: 'password', placeholder: 'At least 6 characters', autocomplete: isSignup ? 'new-password' : 'current-password' });
      const confirmIn = el('input', { id: 'auth-confirm', type: 'password', placeholder: 'Type it again', autocomplete: 'new-password' });
      const errorEl = el('div', { id: 'auth-error', class: 'pub-status error', role: 'alert' });
      const goBtn = el('button', { id: 'auth-go', class: 'btn primary', type: 'button' }, isSignup ? 'Create account' : 'Sign in');
      const cancelBtn = el('button', { id: 'auth-cancel', class: 'btn ghost-dark', type: 'button' }, 'Cancel');

      const tabSignup = el('button', { class: 'auth-tab' + (isSignup ? ' active' : ''), type: 'button', 'data-mode': 'signup' }, 'Create account');
      const tabSignin = el('button', { class: 'auth-tab' + (!isSignup ? ' active' : ''), type: 'button', 'data-mode': 'signin' }, 'Sign in');
      tabSignup.addEventListener('click', () => { if (mode !== 'signup') { mode = 'signup'; render(); } });
      tabSignin.addEventListener('click', () => { if (mode !== 'signin') { mode = 'signin'; render(); } });

      cancelBtn.addEventListener('click', closeModal);

      const form = el('form', { class: 'auth-form', novalidate: true },
        isSignup ? el('label', { class: 'form-row' }, el('span', null, 'Your name', el('em', { class: 'muted' }, ' — shown as the author of your games')), nameIn) : null,
        el('label', { class: 'form-row' }, el('span', null, 'Username'), userIn),
        el('label', { class: 'form-row' }, el('span', null, 'Password'), passIn),
        isSignup ? el('label', { class: 'form-row' }, el('span', null, 'Confirm password'), confirmIn) : null,
        errorEl,
        el('div', { class: 'modal-actions' }, goBtn, cancelBtn)
      );
      form.addEventListener('submit', e => { e.preventDefault(); submit(); });
      goBtn.addEventListener('click', e => { e.preventDefault(); submit(); });

      let busy = false;
      async function submit() {
        if (busy) return;
        errorEl.textContent = '';
        busy = true;
        goBtn.disabled = true;
        const label = goBtn.textContent;
        goBtn.textContent = isSignup ? 'Creating account…' : 'Signing in…';
        try {
          let session;
          if (isSignup) {
            session = await global.CrashAuth.signUp({
              displayName: nameIn.value, username: userIn.value, password: passIn.value, confirm: confirmIn.value
            });
          } else {
            try { await global.CrashAuth.ensureOwnerAccount(); } catch (e) { /* signIn retries / reports errors itself */ }
            session = await global.CrashAuth.signIn({ username: userIn.value, password: passIn.value });
          }
          updateAccountUI();
          closeModal();
          toast(isSignup ? 'Welcome, ' + (session.displayName || session.username) + '!' : 'Welcome back, ' + (session.displayName || session.username) + '!');
          if (typeof opts.then === 'function') opts.then(session);
          else queueRemoteSave(); // back up the current project to the account
        } catch (err) {
          busy = false;
          goBtn.disabled = false;
          goBtn.textContent = label;
          errorEl.textContent = (err && err.message) || 'Something went wrong. Please try again.';
          if (isSignup && /username/i.test(errorEl.textContent)) userIn.focus();
          else if (/password/i.test(errorEl.textContent)) (isSignup && /match/i.test(errorEl.textContent) ? confirmIn : passIn).focus();
        }
      }

      const content = el('div', { class: 'auth-modal' },
        el('div', { class: 'auth-head' },
          el('img', { src: 'assets/logo-256.png', alt: '', class: 'auth-logo' }),
          el('div', null,
            el('h2', null, isSignup ? 'Create your Crash Engine account' : 'Welcome back'),
            el('p', { class: 'muted' }, isSignup ? 'You need an account to publish games. It takes about ten seconds.' : 'Sign in to publish and manage your games.')
          )
        ),
        el('div', { class: 'auth-tabs', role: 'tablist' }, tabSignup, tabSignin),
        el('p', { class: 'auth-reason' }, opts.reason || (isSignup ? 'Your name and username appear on every game you publish.' : 'Use the username and password you signed up with.')),
        form,
        el('p', { class: 'muted small auth-note' }, 'Your password is hashed before it is saved — it is never stored as plain text.')
      );
      openModal(content, { locked: true });
      setTimeout(() => { (isSignup ? nameIn : userIn).focus(); }, 40);
    }

    render();
  }

  function openAccountModal() {
    const session = currentSession();
    if (!session) { openAuthModal({}); return; }
    const owner = !!(global.CrashAuth.isOwner && global.CrashAuth.isOwner(session));
    const profileEl = el('div', { class: 'account-profile' },
      el('div', { class: 'account-avatar' }, (session.displayName || session.username).trim().charAt(0).toUpperCase() || '?'),
      el('div', null,
        el('div', { class: 'account-name' }, session.displayName || session.username,
          el('span', { class: 'role-badge' + (owner ? ' owner' : '') }, owner ? '👑 Owner' : 'Maker')),
        el('div', { class: 'muted' }, '@' + session.username)
      )
    );
    const gamesEl = el('div', { class: 'account-games' }, el('div', { class: 'muted small' }, 'Loading your published games…'));
    const signOutBtn = el('button', { id: 'account-signout', class: 'btn ghost-dark', type: 'button' }, 'Sign out');
    const closeBtn = el('button', { id: 'account-close', class: 'btn primary', type: 'button', onclick: closeModal }, 'Done');

    signOutBtn.addEventListener('click', () => {
      global.CrashAuth.signOut();
      updateAccountUI();
      closeModal();
      toast('Signed out');
    });

    // The owner panel is a separate page on the Crash Engine server; it asks for
    // the owner key and is not unlocked by simply signing in as this account.
    const ownerBtn = owner ? el('a', { id: 'btn-owner-panel', class: 'btn ghost-dark', href: 'owner.html' }, '👑 Owner panel') : null;
    const content = el('div', { class: 'account-modal' },
      el('h2', null, owner ? '👑 Your owner account' : 'Your account'),
      profileEl,
      el('h3', null, 'Published games'),
      gamesEl,
      el('p', { class: 'muted small' }, 'Games you publish are public on the Community games page. Your projects saved locally in this browser stay on this device.'),
      owner ? el('p', { class: 'muted small' }, 'The Owner panel is a separate page run by the Crash Engine server. It asks for the owner key from server/keys.json and lets you manage every account, credits and published game.') : null,
      el('div', { class: 'modal-actions' }, ownerBtn, signOutBtn, closeBtn)
    );
    openModal(content);

    // Load the games owned by this account (public entries).
    (async () => {
      try {
        const games = await global.CrashStore.listGames();
        const mine = games.filter(g => g.project.owner === session.username);
        gamesEl.innerHTML = '';
        if (!mine.length) {
          gamesEl.appendChild(el('div', { class: 'muted small' }, 'No published games yet. Publish your first one!'));
          return;
        }
        mine.forEach(g => {
          const link = siteUrl('play.html?id=' + encodeURIComponent(g.slug));
          gamesEl.appendChild(el('div', { class: 'account-game-row' },
            el('div', { class: 'account-game-meta' },
              el('div', { class: 'project-title' }, g.project.title || 'Untitled game'),
              el('div', { class: 'muted small' }, 'Edited ' + formatDate(g.project.updatedAt))
            ),
            el('button', { class: 'btn ghost-dark small', type: 'button', onclick: () => window.open(link, '_blank') }, 'Open')
          ));
        });
      } catch (e) {
        gamesEl.innerHTML = '';
        gamesEl.appendChild(el('div', { class: 'muted small' }, 'Could not load your games right now (' + ((e && e.message) || 'network error') + ').'));
      }
    })();
  }

  // ---- publish modal -----------------------------------------------------------
  function openPublishModal() {
    if (!flushJs()) return;
    const session = currentSession();
    if (!session) {
      openAuthModal({ then: openPublishModal, reason: 'Create an account or sign in to publish your game.' });
      return;
    }

    // These change after the first publish (new game -> our own game), so keep them mutable
    // and refresh the dialog copy at click time and after each successful publish.
    let canUpdate = !!(project.publishedSlug && project.owner === session.username);
    let belongsToOther = !!(project.publishedSlug && project.owner && project.owner !== session.username);
    const labelFor = () => (canUpdate ? 'Update game' : (belongsToOther ? 'Publish as a new game' : 'Publish game'));

    const titleIn = el('input', { id: 'pub-title', maxlength: '60', placeholder: 'My awesome game' });
    titleIn.value = project.title || '';
    const descIn = el('textarea', { id: 'pub-desc', maxlength: '400', rows: '3', placeholder: 'What is your game about? How do you play it?' });
    descIn.value = project.description || '';
    const statusEl = el('div', { id: 'pub-status', class: 'pub-status', role: 'status' });
    const goBtn = el('button', { id: 'pub-go', class: 'btn primary', type: 'button' }, labelFor());
    const cancelBtn = el('button', { id: 'pub-cancel', class: 'btn ghost-dark', type: 'button' }, 'Close');
    cancelBtn.addEventListener('click', closeModal);

    // ---- game logo (emoji, pixel icon or a tiny picture painted in the Painter) ----
    let logo = (global.CrashStore && typeof global.CrashStore.cleanLogo === 'function') ? global.CrashStore.cleanLogo(project.logo || '') : (project.logo || '');
    const logoPreview = el('div', { class: 'pub-logo-preview', id: 'pub-logo-preview', 'aria-label': 'Game logo preview' });
    const logoHint = el('div', { class: 'muted small', id: 'pub-logo-hint' });
    function renderLogo() {
      logoPreview.innerHTML = '';
      if (!logo) {
        logoPreview.classList.add('empty');
        logoPreview.appendChild(el('span', { class: 'pub-logo-empty' }, '🎮'));
        logoHint.textContent = 'No logo yet — game cards will use a default icon. Pick an emoji, a pixel icon, or paint your own!';
      } else {
        logoPreview.classList.remove('empty');
        if (logo.indexOf('data:image/') === 0) logoPreview.appendChild(el('img', { src: logo, alt: 'Game logo' }));
        else logoPreview.appendChild(el('span', { class: 'pub-logo-emoji' }, logo));
        logoHint.textContent = logo.indexOf('data:image/') === 0 ? 'Custom logo image — shown on the Community games page and the play page.' : 'Emoji logo — shown on the Community games page and the play page.';
      }
    }
    function setLogo(v) {
      const clean = (global.CrashStore && typeof global.CrashStore.cleanLogo === 'function') ? global.CrashStore.cleanLogo(v || '') : (v || '');
      if (clean === logo) return;
      logo = clean;
      project.logo = logo;
      renderLogo();
      saveSoon();
    }
    renderLogo();
    const logoPickBtn = el('button', { id: 'pub-logo-pick', class: 'btn ghost-dark small', type: 'button' }, '🛍️ Pick icon');
    logoPickBtn.addEventListener('click', () => {
      if (!global.CrashAssets) { toast('Asset Store is not available'); return; }
      openAssetStore({
        title: 'Pick a game logo', paintKind: 'logo', kinds: ['emoji', 'pixel'], allowPaint: true,
        lead: 'Choose an icon for your game card, or paint a 64×64 logo. The logo is saved with your project.',
        onPick(item) {
          if (item && item.emoji) { setLogo(item.emoji); return true; }
          if (item && typeof item.data === 'string' && item.data.indexOf('data:image/') === 0) { setLogo(item.data); return true; }
          toast('That asset cannot be used as a logo');
          return false;
        }
      });
    });
    const logoPaintBtn = el('button', { id: 'pub-logo-paint', class: 'btn ghost-dark small', type: 'button' }, '🎨 Paint logo');
    logoPaintBtn.addEventListener('click', () => {
      if (!global.CrashPainter) { toast('Painter is not available'); return; }
      global.CrashPainter.open({
        width: 64, height: 64, mode: 'logo', title: 'Paint a game logo',
        initial: logo.indexOf('data:image/') === 0 ? logo : null,
        onSave(res) { setLogo(res.data); }
      });
    });
    const logoRemoveBtn = el('button', { id: 'pub-logo-remove', class: 'btn ghost-dark small', type: 'button' }, 'Remove');
    logoRemoveBtn.addEventListener('click', () => setLogo(''));
    const logoRow = el('div', { class: 'pub-logo-row' },
      logoPreview,
      el('div', { class: 'pub-logo-info' },
        el('div', { class: 'pub-logo-title' }, 'Game logo', el('span', { class: 'muted' }, ' (optional)')),
        logoHint,
        el('div', { class: 'pub-logo-btns' }, logoPickBtn, logoPaintBtn, logoRemoveBtn)
      )
    );

    const headingEl = el('h2', null, '');
    const leadEl = el('p', { class: 'muted' });
    const noteEl = el('div', { class: 'pub-note' });
    function syncCopy() {
      headingEl.textContent = canUpdate ? 'Update your game' : 'Publish your game';
      leadEl.textContent = canUpdate
        ? 'Your changes will replace the live version. The link stays the same.'
        : 'Your game is saved to your Crash Engine account and gets a public link anyone can play or remix.';
      if (belongsToOther && !canUpdate) {
        noteEl.hidden = false;
        noteEl.textContent = 'This project was originally published by @' + project.owner + '. Publishing it now creates your own separate copy — the original stays untouched.';
      } else {
        noteEl.hidden = true;
        noteEl.textContent = '';
      }
      goBtn.textContent = labelFor();
    }
    syncCopy();

    const whoEl = el('div', { class: 'pub-signed' },
      el('span', null, 'Publishing as ', el('strong', null, session.displayName || session.username), el('span', { class: 'muted' }, ' (@' + session.username + ')')),
      el('button', { class: 'link-btn', type: 'button', onclick: () => { closeModal(); openAuthModal({ mode: 'signin', reason: 'Sign in with the account you want to publish with.' }); } }, 'Change')
    );

    const content = el('div', { class: 'publish-modal' },
      headingEl,
      leadEl,
      whoEl,
      noteEl,
      el('label', { class: 'form-row' }, el('span', null, 'Title'), titleIn),
      el('label', { class: 'form-row' }, el('span', null, 'Description', el('em', { class: 'muted' }, ' (optional)')), descIn),
      logoRow,
      statusEl,
      el('div', { class: 'modal-actions' }, goBtn, cancelBtn)
    );
    openModal(content, { locked: true });
    setTimeout(() => titleIn.focus(), 30);

    goBtn.addEventListener('click', async () => {
      if (goBtn.disabled) return;
      // Re-read ownership right now: after a first publish this project is ours and has a slug,
      // so any further click in the same dialog updates that slug instead of creating a new game.
      const sessionNow = currentSession();
      if (!sessionNow) { closeModal(); openAuthModal({ then: openPublishModal, reason: 'Sign in again to publish.' }); return; }
      canUpdate = !!(project.publishedSlug && project.owner === sessionNow.username);
      belongsToOther = !!(project.publishedSlug && project.owner && project.owner !== sessionNow.username && !canUpdate);
      syncCopy();
      const wasCopy = belongsToOther && !canUpdate;

      const title = titleIn.value.trim() || 'Untitled game';
      const description = descIn.value.trim();
      project.title = title;
      project.description = description;
      project.author = sessionNow.displayName || sessionNow.username;
      project.owner = sessionNow.username;
      $('proj-title').value = project.title;

      // Build the payload. Updating our own game keeps its slug; anything else becomes a brand-new entry.
      const payload = JSON.parse(JSON.stringify(project));
      payload.author = project.author;
      payload.owner = project.owner;
      if (!canUpdate) payload.publishedSlug = null;

      goBtn.disabled = true;
      goBtn.textContent = 'Publishing…';
      statusEl.className = 'pub-status';
      statusEl.textContent = 'Publishing…';
      try {
        const res = await global.CrashStore.publishGame(payload, { updateOnly: canUpdate });
        project.publishedSlug = res.slug;
        project.owner = sessionNow.username;
        project.author = payload.author;
        project.createdAt = res.project.createdAt;
        project.updatedAt = res.project.updatedAt;
        canUpdate = true;
        belongsToOther = false;
        saveNow();
        // Keep the published game listed in the author's account as well (best effort).
        await pushProjectToAccount(true);
        goBtn.disabled = false;
        showPublishSuccess(statusEl, res.slug, res.updated, goBtn, wasCopy);
        syncCopy();
      } catch (err) {
        goBtn.disabled = false;
        goBtn.textContent = labelFor();
        statusEl.className = 'pub-status error';
        if (err && err.needsKey) {
          statusEl.textContent = 'This site\'s storage namespace is claimed, so publishing from the browser is turned off. Ask the site owner.';
        } else if (err && err.status === 429) {
          statusEl.textContent = 'The game store is busy right now (too many requests). Try again in a minute.';
        } else if (err && err.tooBig) {
          statusEl.textContent = err.message;
        } else {
          statusEl.textContent = 'Publish failed: ' + ((err && err.message) || 'unknown error');
        }
      }
    });
  }

  function showPublishSuccess(statusEl, slug, updated, goBtn, wasCopy) {
    const link = siteUrl('play.html?id=' + encodeURIComponent(slug));
    const embed = '<iframe src="' + siteUrl('play.html?id=' + encodeURIComponent(slug) + '&embed=1') + '" width="520" height="440" style="border:0;border-radius:16px" allowfullscreen></iframe>';
    statusEl.className = 'pub-status success';
    statusEl.textContent = '';
    const linkIn = el('input', { class: 'share-input', readonly: true, value: link });
    linkIn.addEventListener('focus', () => linkIn.select());
    const copyBtn = el('button', { class: 'btn primary small', type: 'button' }, 'Copy link');
    copyBtn.addEventListener('click', async () => {
      const ok = await copyText(link, linkIn);
      copyBtn.textContent = ok ? 'Copied!' : 'Press Ctrl+C';
      setTimeout(() => { copyBtn.textContent = 'Copy link'; }, 1500);
    });
    const openBtn = el('button', { class: 'btn ghost-dark small', type: 'button', onclick: () => window.open(link, '_blank') }, 'Open game');
    const embedBtn = el('button', { class: 'btn ghost-dark small', type: 'button' }, 'Copy embed code');
    embedBtn.addEventListener('click', async () => {
      const ok = await copyText(embed);
      embedBtn.textContent = ok ? 'Embed copied!' : 'Copy failed';
      setTimeout(() => { embedBtn.textContent = 'Copy embed code'; }, 1500);
    });

    statusEl.appendChild(el('div', { class: 'success-title' }, updated ? '🎉 Game updated!' : (wasCopy ? '🎉 Published as your own copy!' : '🎉 Your game is live!')));
    statusEl.appendChild(el('div', { class: 'share-row' }, linkIn, copyBtn));
    statusEl.appendChild(el('div', { class: 'share-row' }, openBtn, embedBtn));
    goBtn.disabled = false;
    goBtn.textContent = 'Update game';
  }

  // ---- my projects modal ----------------------------------------------------------
  function formatDate(ts) {
    try { return new Date(ts).toLocaleString(); } catch (e) { return ''; }
  }

  function openProjectsModal() {
    if (!flushJs()) return;
    saveNow();
    const idx = readIndex().filter(x => x.id !== project.id);
    const listEl = el('div', { class: 'projects-list' });
    if (!idx.length) listEl.appendChild(el('div', { class: 'muted pad' }, 'No other saved projects yet. Projects you edit are saved in this browser automatically.'));
    idx.forEach(item => {
      const openBtn = el('button', { class: 'btn ghost-dark small', type: 'button' }, 'Open');
      openBtn.addEventListener('click', () => {
        const p = readLocal(item.id);
        if (!p) { toast('Could not load that project'); return; }
        closeModal();
        saveNow();
        loadProject(p);
        saveNow();
        history.replaceState(null, '', location.pathname);
      });
      const delBtn = el('button', { class: 'icon-btn danger', type: 'button', title: 'Delete from this browser' }, '🗑');
      delBtn.addEventListener('click', () => {
        if (!confirm('Delete "' + item.title + '" from this browser? This cannot be undone.')) return;
        try { localStorage.removeItem(STORE_PREFIX + item.id); } catch (e) { /* */ }
        writeIndex(readIndex().filter(x => x.id !== item.id));
        closeModal();
        openProjectsModal();
      });
      listEl.appendChild(el('div', { class: 'project-row' },
        el('div', { class: 'project-meta' },
          el('div', { class: 'project-title' }, item.title || 'Untitled game'),
          el('div', { class: 'muted small' }, 'Edited ' + formatDate(item.updatedAt))
        ),
        el('div', { class: 'project-actions' }, openBtn, delBtn)
      ));
    });

    const fileIn = el('input', { type: 'file', accept: '.json,application/json', style: { display: 'none' } });
    fileIn.addEventListener('change', () => {
      const f = fileIn.files && fileIn.files[0];
      if (!f) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const raw = JSON.parse(String(reader.result));
          if (!raw || typeof raw !== 'object' || !Array.isArray(raw.sprites)) throw new Error('Not a Crash Engine project file');
          closeModal();
          saveNow();
          loadProject(raw);
          saveNow();
          toast('Project imported');
          history.replaceState(null, '', location.pathname);
        } catch (err) {
          toast('Import failed: ' + err.message);
        }
      };
      reader.readAsText(f);
    });

    const exportBtn = el('button', { class: 'btn ghost-dark small', type: 'button' }, 'Export this project');
    exportBtn.addEventListener('click', () => {
      const blob = new Blob([JSON.stringify(project, null, 2)], { type: 'application/json' });
      const a = el('a', { href: URL.createObjectURL(blob), download: global.CrashStore.slugify(project.title) + '.crash.json' });
      document.body.appendChild(a);
      a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
    });
    const importBtn = el('button', { class: 'btn ghost-dark small', type: 'button' }, 'Import .json');
    importBtn.addEventListener('click', () => fileIn.click());

    const session = currentSession();
    const accountWrap = el('div', { class: 'projects-list account-projects' });
    const content = el('div', { class: 'projects-modal' },
      el('h2', null, 'My projects'),
      el('p', { class: 'muted' }, session
        ? 'Projects are saved in this browser and in your account (@' + session.username + '), so you can open them again on any device.'
        : 'Projects are saved in this browser only. Sign in and they are also saved in your account.'),
      el('h3', null, '💾 On this device'),
      listEl,
      session ? el('h3', null, '👤 In your account (@' + session.username + ')') : null,
      session ? accountWrap : null,
      el('div', { class: 'modal-actions spread' },
        el('div', { class: 'row' }, exportBtn, importBtn, fileIn),
        el('button', { class: 'btn primary', type: 'button', onclick: closeModal }, 'Done')
      )
    );
    openModal(content);
    if (session) loadAccountProjectsInto(session, accountWrap);
  }

  async function loadAccountProjectsInto(session, wrap) {
    wrap.innerHTML = '';
    wrap.appendChild(el('div', { class: 'muted small pad' }, 'Loading projects from your account…'));
    let items;
    try {
      items = await global.CrashAuth.listAccountProjects(session);
    } catch (e) {
      wrap.innerHTML = '';
      wrap.appendChild(el('div', { class: 'muted small pad' }, 'Could not load projects from your account: ' + ((e && e.message) || 'network error')));
      return;
    }
    wrap.innerHTML = '';
    const others = items.filter(x => x.id !== project.id);
    if (!others.length) {
      wrap.appendChild(el('div', { class: 'muted small pad' }, 'No other projects in your account yet. Anything you save while signed in appears here — and it was just synced with this project.'));
      return;
    }
    others.forEach(item => {
      const openBtn = el('button', { class: 'btn ghost-dark small', type: 'button' }, 'Open');
      openBtn.addEventListener('click', async () => {
        openBtn.disabled = true;
        openBtn.textContent = 'Opening…';
        try {
          const p = await global.CrashAuth.loadAccountProject(session, item.id);
          if (!p) { toast('That project is no longer in your account'); openBtn.disabled = false; openBtn.textContent = 'Open'; return; }
          closeModal();
          saveNow();
          loadProject(p);
          saveNow();
          history.replaceState(null, '', location.pathname);
          toast('Opened from your account');
        } catch (e) {
          toast('Could not open: ' + ((e && e.message) || 'network error'));
          openBtn.disabled = false;
          openBtn.textContent = 'Open';
        }
      });
      const delBtn = el('button', { class: 'icon-btn danger', type: 'button', title: 'Delete from your account' }, '🗑');
      delBtn.addEventListener('click', async () => {
        if (!confirm('Delete "' + (item.title || 'Untitled game') + '" from your account? The copy in this browser is kept.')) return;
        delBtn.disabled = true;
        try {
          await global.CrashAuth.deleteAccountProject(session, item.id);
          toast('Deleted from your account');
          loadAccountProjectsInto(session, wrap);
        } catch (e) {
          toast('Could not delete: ' + ((e && e.message) || 'network error'));
          delBtn.disabled = false;
        }
      });
      wrap.appendChild(el('div', { class: 'project-row' },
        el('div', { class: 'project-meta' },
          el('div', { class: 'project-title' }, item.title || 'Untitled game', item.slug ? el('span', { class: 'badge-pub' }, 'published') : null),
          el('div', { class: 'muted small' }, 'Edited ' + formatDate(item.updatedAt) + (item.slug ? ' · ' + item.slug : ''))
        ),
        el('div', { class: 'project-actions' }, openBtn, delBtn)
      ));
    });
  }

  function openHelpModal() {
    const shortcut = (k, d) => el('div', { class: 'help-row' }, el('kbd', null, k), el('span', null, d));
    const content = el('div', { class: 'help-modal' },
      el('h2', null, 'Quick help'),
      el('p', { class: 'muted' }, 'Snap blocks together, press the green flag to run, and publish when you are happy.'),
      el('div', { class: 'help-grid' },
        el('div', null,
          el('h3', null, 'Blocks'),
          el('p', null, 'Drag blocks from the left into the workspace. Drop a reporter (oval) into a rounded input, or a boolean (hexagon) into a hexagonal slot. Drag a block back to the palette to delete it.'),
          el('h3', null, '🔎 Palette search'),
          el('p', null, 'Type in the search box at the top of the palette to search every category at once — it matches block labels (try “fade out”, “list sort”, “pen color”, “clone”), category names, the JavaScript function name and the AI builder alias. Press / anywhere in the Blocks tab to jump to the search box, Esc to clear it, or click a category to go back to browsing.'),
          el('h3', null, 'Sprites & 🎨 Painter'),
          el('p', null, 'Each sprite has its own code. Click a sprite card to switch, double-click its name to rename, use ⧉ to duplicate and ✕ to delete. “＋ Add sprite” and the 🛍️ Asset Store give you 300+ emoji, pixel-art sprites and backdrops; 🎨 on a sprite card (or the stage backdrop buttons) opens the Painter where you draw your own pixel art and save it inside your project.'),
          el('h3', null, '🕹️ Arcade physics'),
          el('p', null, 'Every sprite falls under gravity by default — set gravity to 0 for top-down or Scratch-style games. Use jump (works when on ground), set/change velocity, set ground level, lives, out of lives?, shake screen, flash screen, “when touching [sprite/edge/mouse]”, and clones (create clone of myself / when I start as a clone / delete this clone).'),
          el('h3', null, '🛠️ Maker blocks (easy → pro)'),
          el('p', null, 'Extra blocks sorted into 🟢 Easy (ease glide, wait until key pressed, chance %, uppercase, lowercase, clamp, point towards, is between, min, max), 🟡 Medium (random decimal, round to, trim, substring, starts with, ends with, index of text, replace text, save/value in slot, math functions) and 🔴 Pro (regex match, lerp, bitwise operations, random id).'),
          el('h3', null, '📋 Lists, text, sound, pen & effects'),
          el('p', null, 'The 📋 Lists category holds real lists: add, delete, insert, replace item, clear, item, length, contains and index of. Make your own with “＋ Make a List”. The 🔤 Text category shows big readable text on the stage (“show text … at x y”, “show text … for … seconds”, “clear all stage text”) and adds easy text helpers: repeat text, reverse text, capitalize text, count, number from text and word of text. Sound got 🎵 play note and set volume, Looks got “go to front/back layer”, Pen got stamp, Arcade got bounce off edges, and Events got “when backdrop switches to”.'),
          el('h3', null, '🎬 Animation tab (MakeCode-Arcade style)'),
          el('p', null, 'Open the 🎬 Animation tab at the top of the code area to make frame-by-frame animations: press ＋ New, then click or double-click a frame to pick an emoji (or a painted image from your project), add, duplicate, delete and reorder frames, set the speed in fps and whether it loops, and press ▶ Play to preview it. Switch back to 🧩 Blocks and use the 🎞️ Animation blocks: “play animation [name] [as set / loop / once]” on a sprite, “stop animation”, and the “when animation finishes” hat (perfect for coins, hits or explosions).'),
          el('h3', null, '⌨️ JavaScript view (MakeCode-Arcade style)'),
          el('p', null, 'Switch the workspace between Blocks and JavaScript at the top of the code area. The JavaScript tab shows the selected sprite\'s blocks as real code — edit it, then press “Apply to Blocks” (or Ctrl+Enter) and it becomes blocks again. Events look like whenFlagClicked(() => { … }), whenKeyPressed("space", () => { … }), whenIReceive("go", …), whenBackdropSwitches("night", …); statements like moveSteps(10), say("Hi"), score = 0, score += 1, if/else, while, repeat(3, () => { … }), forever(() => { … }), waitUntil(() => …) and listAdd("items", value) work as you expect. Comments // and /* */ are allowed. Variables, lists and messages you use are created automatically, and mistakes are reported with the exact line.'),
          el('h3', null, '✨ AI builder'),
          el('p', null, 'Click ✨ AI (or the ⚡ credits chip) to open the floating AI builder. It always sees the game open in the editor — its blocks, sprites, variables, lists, text and animations — so just describe what should change (“add 5 lives”, “make a walk animation”, “show the score as big text”) and it updates your game into real, editable blocks. New projects start from an empty template, so describing a whole game there builds it too. The widget shows a live preview and the updated code, and you can drag it anywhere, drag its bottom-right corner to resize it, or press ⤡ in its header for a tiny dialog. Each update uses 1 of your daily credits (failed attempts cost nothing), and your credits refill to the daily amount every day.'),
          el('h3', null, 'Publishing'),
          el('p', null, 'Publishing needs a free Crash Engine account: create one with your name, a username and a password. Your games show your name as the author, and only you can update them from your account. Pick an emoji, pixel icon or paint a 🎨 64×64 game logo in the publish dialog — it appears on the Community games page and the play page. Publish saves the game with your Crash Engine account and gives you a link + embed code.'),
          el('h3', null, 'Saving'),
          el('p', null, 'Every change is saved in this browser automatically. When you are signed in, each save is also copied to your Crash Engine account, so your projects follow you to other devices — open them any time from “My projects”.')
        ),
        el('div', null,
          el('h3', null, 'Shortcuts'),
          shortcut('Ctrl/⌘ + Z', 'Undo'),
          shortcut('Ctrl/⌘ + Y', 'Redo'),
          shortcut('Ctrl/⌘ + S', 'Save now (browser + account)'),
          shortcut('Ctrl/⌘ + Enter', 'JavaScript tab: Apply to Blocks'),
          shortcut('Tab', 'JavaScript tab: insert 2 spaces'),
          shortcut('/', 'Blocks tab: search the palette'),
          shortcut('Esc', 'Close dialog / exit fullscreen / clear palette search'),
          el('h3', null, 'Extras beyond Scratch'),
          el('p', null, 'Undo & redo for blocks, a two-way JavaScript view and a frame-by-frame Animation tab like MakeCode Arcade, stage text + text helpers, lists, notes and volume, remix any published game in one click, 300+ built-in costumes/backdrops plus the Painter and Asset Store, Arcade physics and clones, Maker blocks, a game logo at publish, the Pen category, instant publishing with embed links, and save-as-copy when you publish a remix.')
        )
      ),
      el('div', { class: 'modal-actions' }, el('button', { class: 'btn primary', type: 'button', onclick: closeModal }, 'Got it'))
    );
    openModal(content);
  }

  // ============================================================================
  // Load / render all
  // ============================================================================
  function renderAll() {
    $('proj-title').value = project.title || '';
    renderBackdropSelect();
    renderCats();
    updateCodeModeUI();
    renderPalette();
    renderWorkspace();
    renderAnimPanel();
    renderSprites();
    if (rt) rt.render();
    updateUndoButtons();
  }

  function loadProject(p) {
    project = normalizeProject(p);
    currentSpriteId = project.sprites[0].id;
    undoStack.length = 0;
    redoStack.length = 0;
    editSnapshot = null;
    titleSnapshot = null;
    jsDirty = false;
    jsErrorLine = 0;
    animSelId = null;
    animSelFrame = 0;
    stopAnimPlay();
    if (rt) rt.load(project);
    updateStageSpeedUI();
    renderAll();
  }

  function loadInitialProject() {
    const params = new URLSearchParams(location.search);
    let p = null;
    if (params.get('remix') === '1') {
      try {
        const raw = localStorage.getItem(REMIX_KEY);
        if (raw) {
          p = makeRemix(JSON.parse(raw));
          localStorage.removeItem(REMIX_KEY);
        }
      } catch (e) { p = null; }
      if (!p) toast('Nothing to remix yet — try a starter game from the home page');
    } else if (params.get('new') === '1') {
      p = starterProject();
    } else {
      const last = null;
      let lastId = '';
      try { lastId = localStorage.getItem(STORE_LAST) || ''; } catch (e) { /* */ }
      if (lastId) {
        const saved = readLocal(lastId);
        if (saved) p = saved;
      }
    }
    if (!p) p = starterProject();
    loadProject(p);
    saveNow();
    if (location.search) history.replaceState(null, '', location.pathname);
  }

  // ============================================================================
  // Events & init
  // ============================================================================
  function bindEvents() {
    // Top bar
    $('btn-undo').addEventListener('click', undo);
    $('btn-redo').addEventListener('click', redo);
    $('btn-save').addEventListener('click', async () => {
      if (!flushJs()) { toast('Fix the JavaScript error first — then save'); return; }
      saveNow();
      const s = currentSession();
      if (!s) { toast('Saved in this browser'); return; }
      toast('Saving to your account…');
      const ok = await pushProjectToAccount(true);
      toast(ok ? 'Saved in this browser and to your account' : 'Saved in this browser — account sync failed, try again');
    });
    $('btn-help').addEventListener('click', openHelpModal);
    $('btn-account').addEventListener('click', onAccountClick);
    $('btn-publish').addEventListener('click', openPublishModal);
    $('btn-open').addEventListener('click', openProjectsModal);
    $('btn-new').addEventListener('click', () => {
      if (!flushJs()) return;
      if (!confirm('Start a new project? Your current project is saved in My Projects.')) return;
      saveNow();
      loadProject(starterProject());
      saveNow();
      toast('New project created');
      history.replaceState(null, '', location.pathname);
    });
    const openBuilder = () => {
      if (global.CrashAIWidget && typeof global.CrashAIWidget.open === 'function') global.CrashAIWidget.open();
      else toast('The AI builder did not load — refresh the page');
    };
    const btnAI = $('btn-ai');
    if (btnAI) btnAI.addEventListener('click', openBuilder);
    const btnCredits = $('ai-credits');
    if (btnCredits) btnCredits.addEventListener('click', openBuilder);

    const titleInput = $('proj-title');
    titleInput.addEventListener('focus', () => { titleSnapshot = snapshot(); });
    titleInput.addEventListener('input', () => { project.title = titleInput.value; saveSoon(); });
    titleInput.addEventListener('change', () => {
      if (!project.title.trim()) project.title = 'Untitled game';
      titleInput.value = project.title;
      if (titleSnapshot && titleSnapshot !== snapshot()) {
        undoStack.push(titleSnapshot);
        if (undoStack.length > MAX_UNDO) undoStack.shift();
        redoStack.length = 0;
      }
      titleSnapshot = null;
      updateUndoButtons();
      saveSoon();
    });

    // Palette
    $('palette-list').addEventListener('pointerdown', onPalettePointerDown);
    $('palette-list').addEventListener('click', onPaletteClick);
    const searchBox = $('palette-search');
    if (searchBox) {
      const applySearch = () => {
        const had = !!paletteQuery.trim();
        paletteQuery = searchBox.value || '';
        if (had !== !!paletteQuery.trim()) renderCats();
        renderPalette();
      };
      searchBox.addEventListener('input', applySearch);
      searchBox.addEventListener('search', applySearch);
      searchBox.addEventListener('keydown', e => {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          if (paletteQuery) {
            paletteQuery = '';
            searchBox.value = '';
            renderCats();
            renderPalette();
          } else {
            searchBox.blur();
          }
        }
      });
    }

    // Workspace
    const ws = $('workspace');
    ws.addEventListener('pointerdown', onWorkspacePointerDown);
    ws.addEventListener('focusin', onWorkspaceFocusIn);
    ws.addEventListener('focusout', onWorkspaceFocusOut);
    ws.addEventListener('input', onWorkspaceInput);
    ws.addEventListener('change', onWorkspaceChange);

    // Blocks | JavaScript tabs and the JavaScript editor
    const tabBlocks = $('tab-blocks'), tabJs = $('tab-js'), tabAnim = $('tab-anim');
    if (tabBlocks) tabBlocks.addEventListener('click', () => setCodeMode('blocks'));
    if (tabJs) tabJs.addEventListener('click', () => setCodeMode('js'));
    if (tabAnim) tabAnim.addEventListener('click', () => setCodeMode('anim'));

    // Animation tab controls
    const on = (id, ev, fn) => { const node = $(id); if (node) node.addEventListener(ev, fn); };
    on('anim-select', 'change', onAnimSelectChange);
    on('anim-new', 'click', newAnimation);
    on('anim-rename', 'click', renameAnimation);
    on('anim-delete', 'click', deleteAnimation);
    on('anim-fps', 'change', onAnimFpsChange);
    on('anim-loop', 'change', onAnimLoopChange);
    on('anim-play', 'click', toggleAnimPlay);
    on('anim-prevframe', 'click', () => stepAnimFrame(-1));
    on('anim-nextframe', 'click', () => stepAnimFrame(1));
    on('anim-addframe', 'click', addAnimFrame);
    on('anim-dupframe', 'click', duplicateAnimFrame);
    on('anim-delframe', 'click', deleteAnimFrame);
    on('anim-left', 'click', () => moveAnimFrame(-1));
    on('anim-right', 'click', () => moveAnimFrame(1));
    const jsCopyBtn = $('btn-js-copy'), jsApplyBtn = $('btn-js-apply'), jsTa = $('js-code');
    if (jsCopyBtn) jsCopyBtn.addEventListener('click', copyJs);
    if (jsApplyBtn) jsApplyBtn.addEventListener('click', () => applyJs());
    if (jsTa) {
      jsTa.addEventListener('input', onJsInput);
      jsTa.addEventListener('keydown', onJsKeyDown);
      jsTa.addEventListener('scroll', () => {
        const gutter = $('js-gutter');
        if (gutter) gutter.scrollTop = jsTa.scrollTop;
        updateJsErrorLine();
      });
    }

    // Keep native touch scrolling available on empty workspace, block it only on blocks (handled in JS).
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);

    // Sprites
    const list = $('sprite-list');
    list.addEventListener('click', onSpriteListClick);
    list.addEventListener('dblclick', onSpriteListDblClick);

    // Stage
    bindStageControls();

    // Keyboard shortcuts
    window.addEventListener('keydown', e => {
      const typing = e.target && e.target.matches && e.target.matches('input, textarea, select, [contenteditable="true"]');
      const mod = e.ctrlKey || e.metaKey;
      if (e.key === 'Escape') {
        if (isModalOpen()) { closeModal(); return; }
        const card = document.querySelector('.stage-card.fullscreen');
        if (card) { toggleFullscreen(); return; }
        if (paletteQuery) { paletteQuery = ''; syncPaletteSearchBox(); renderCats(); renderPalette(); }
        return;
      }
      if (mod && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (!flushJs()) { toast('Fix the JavaScript error first — then save'); return; }
        saveNow();
        toast(currentSession() ? 'Saved in this browser — syncing to your account…' : 'Saved in this browser');
        return;
      }
      if (typing) return;
      if (e.key === '/' && !mod && !e.altKey && !isModalOpen() && codeMode === 'blocks') {
        const box = $('palette-search');
        if (box) {
          e.preventDefault();
          box.focus();
          box.select();
          return;
        }
      }
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo(); else undo();
      } else if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        redo();
      }
    });

    window.addEventListener('beforeunload', () => {
      if (codeMode === 'js' && jsDirty) { try { applyJs({ silent: true }); } catch (e) { /* never block unload */ } }
      if (project) saveNow();
    });
  }

  function init() {
    rt = new global.CrashRuntime({ sprites: [], variables: [], stage: { backdrop: 'sky' } }, $('stage'));
    bindEvents();
    updateAccountUI();
    initAIWidget();
    // Make sure the built-in owner account exists (idempotent; safe if offline).
    try {
      if (global.CrashAuth && typeof global.CrashAuth.ensureOwnerAccount === 'function') global.CrashAuth.ensureOwnerAccount();
    } catch (e) { /* never block the editor on this */ }
    const autoDebug = new URLSearchParams(location.search).get('debug') === '1';
    loadInitialProject();
    if (autoDebug) toggleDebugPanel(true);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
