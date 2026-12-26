/* Crash Engine — Painter: a tiny pixel-art editor for custom sprites, backdrops and logos.
 *
 *   CrashPainter.open({
 *     width: 32, height: 32,            // canvas size in pixels
 *     title: 'Paint a sprite',
 *     mode: 'sprite' | 'backdrop' | 'logo',
 *     initial: 'data:image/png;base64,...',   // optional picture to start from
 *     onSave({ data, width, height }) {}      // data is a PNG data URL
 *   });
 *
 * Tools: pencil, eraser, bucket fill, line, rectangle, ellipse, color picker.
 * Extras: brush sizes, custom color, mirror drawing, undo, clear.
 */
(function (global) {
  'use strict';

  const COLORS = [
    '#111827', '#ffffff', '#ef4444', '#f97316', '#facc15', '#84cc16', '#22c55e', '#14b8a6',
    '#0ea5e9', '#3b82f6', '#6366f1', '#a855f7', '#ec4899', '#f472b6', '#92400e', '#78350f',
    '#fca5a5', '#fdba74', '#fde68a', '#bef264', '#86efac', '#5eead4', '#7dd3fc', '#93c5fd',
    '#c4b5fd', '#d8b4fe', '#f9a8d4', '#d6d3d1', '#94a3b8', '#475569', '#1e293b', '#000000'
  ];
  const TOOLS = [
    { id: 'pencil', icon: '✏️', label: 'Pencil (fill a pixel)' },
    { id: 'eraser', icon: '🧽', label: 'Eraser' },
    { id: 'bucket', icon: '🪣', label: 'Fill bucket' },
    { id: 'line', icon: '📏', label: 'Line' },
    { id: 'rect', icon: '▭', label: 'Rectangle' },
    { id: 'ellipse', icon: '⬭', label: 'Ellipse' },
    { id: 'picker', icon: '💧', label: 'Pick color from the picture' }
  ];
  const SIZES = [1, 2, 4, 8];
  const MAX_UNDO = 30;

  let active = null; // { close }

  function hexToRgb(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''));
    if (!m) return { r: 0, g: 0, b: 0 };
    const n = parseInt(m[1], 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  }

  function isOpen() { return !!active; }
  function close() { if (active) active.close(); }

  function open(opts) {
    opts = opts || {};
    const W = Math.max(8, Math.min(480, Math.round(opts.width || 32)));
    const H = Math.max(8, Math.min(360, Math.round(opts.height || 32)));
    const mode = opts.mode || 'sprite';
    close();

    // ---- DOM ----
    const root = document.createElement('div');
    root.className = 'painter-back';
    root.id = 'painter-root';

    const dialog = document.createElement('div');
    dialog.className = 'painter-dialog';
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('aria-label', opts.title || 'Painter');

    const head = document.createElement('div');
    head.className = 'painter-head';
    const titleEl = document.createElement('div');
    titleEl.className = 'painter-title';
    const titleIcon = document.createElement('span');
    titleIcon.textContent = '🎨';
    const titleText = document.createElement('h2');
    titleText.textContent = opts.title || 'Painter';
    const sizeTag = document.createElement('span');
    sizeTag.className = 'painter-size muted small';
    sizeTag.textContent = W + ' × ' + H + ' px';
    titleEl.appendChild(titleIcon); titleEl.appendChild(titleText); titleEl.appendChild(sizeTag);
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'painter-close';
    closeBtn.title = 'Close painter (Esc)';
    closeBtn.setAttribute('aria-label', 'Close painter');
    closeBtn.textContent = '✕';
    head.appendChild(titleEl); head.appendChild(closeBtn);

    const body = document.createElement('div');
    body.className = 'painter-body';

    const canvasWrap = document.createElement('div');
    canvasWrap.className = 'painter-canvas-wrap';
    const canvas = document.createElement('canvas');
    canvas.id = 'painter-canvas';
    canvas.width = W; canvas.height = H;
    // Display size: large enough to draw comfortably, pixel-crisp.
    const scale = (W >= 400 || H >= 300) ? 1 : Math.max(4, Math.min(12, Math.floor(384 / Math.max(W, H))));
    canvas.style.width = (W * scale) + 'px';
    canvas.style.height = (H * scale) + 'px';
    canvasWrap.appendChild(canvas);

    const side = document.createElement('div');
    side.className = 'painter-side';

    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingEnabled = false;

    const state = { tool: 'pencil', color: '#111827', size: 1, mirror: false, undo: [] };
    const undoStack = state.undo;

    // ---- side panel ----
    function section(label) {
      const d = document.createElement('div');
      d.className = 'painter-label';
      d.textContent = label;
      return d;
    }

    const toolsEl = document.createElement('div');
    toolsEl.className = 'painter-tools';
    const toolButtons = {};
    TOOLS.forEach(t => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'painter-tool';
      b.dataset.tool = t.id;
      b.title = t.label;
      b.setAttribute('aria-label', t.label);
      b.textContent = t.icon;
      b.addEventListener('click', () => { state.tool = t.id; syncTools(); });
      toolButtons[t.id] = b;
      toolsEl.appendChild(b);
    });
    function syncTools() {
      Object.keys(toolButtons).forEach(id => toolButtons[id].classList.toggle('active', id === state.tool));
    }

    const colorsEl = document.createElement('div');
    colorsEl.className = 'painter-colors';
    const colorButtons = [];
    let customIn = null;
    function setColor(hex) {
      if (!/^#[0-9a-f]{6}$/i.test(hex)) return;
      state.color = hex.toLowerCase();
      colorButtons.forEach(b => b.classList.toggle('active', b.dataset.color === state.color));
      if (customIn) customIn.value = state.color;
    }
    COLORS.forEach(hex => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'painter-color';
      b.dataset.color = hex;
      b.style.background = hex;
      b.title = hex;
      b.setAttribute('aria-label', 'Color ' + hex);
      b.addEventListener('click', () => setColor(hex));
      colorButtons.push(b);
      colorsEl.appendChild(b);
    });

    const customLabel = document.createElement('label');
    customLabel.className = 'painter-custom';
    customLabel.textContent = 'Custom color ';
    customIn = document.createElement('input');
    customIn.type = 'color';
    customIn.value = state.color;
    customIn.setAttribute('aria-label', 'Custom color');
    customIn.addEventListener('input', () => setColor(customIn.value));
    customLabel.appendChild(customIn);

    const sizesEl = document.createElement('div');
    sizesEl.className = 'painter-sizes';
    const sizeButtons = [];
    SIZES.forEach(sz => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'painter-size-btn';
      b.dataset.size = String(sz);
      b.textContent = String(sz);
      b.title = 'Brush size ' + sz;
      b.addEventListener('click', () => { state.size = Math.min(sz, Math.max(W, H)); syncSizes(); });
      sizeButtons.push(b);
      sizesEl.appendChild(b);
    });
    function syncSizes() {
      sizeButtons.forEach(b => b.classList.toggle('active', Number(b.dataset.size) === state.size));
    }

    const extrasEl = document.createElement('div');
    extrasEl.className = 'painter-extras';
    const undoBtn = document.createElement('button');
    undoBtn.type = 'button'; undoBtn.className = 'btn ghost-dark small'; undoBtn.textContent = '↶ Undo'; undoBtn.title = 'Undo (Ctrl+Z)';
    const clearBtn = document.createElement('button');
    clearBtn.type = 'button'; clearBtn.className = 'btn ghost-dark small'; clearBtn.textContent = '🧹 Clear';
    const mirrorBtn = document.createElement('button');
    mirrorBtn.type = 'button'; mirrorBtn.className = 'btn ghost-dark small'; mirrorBtn.textContent = '⇋ Mirror';
    mirrorBtn.title = 'Mirror drawing left ↔ right';
    function syncUndo() { undoBtn.disabled = undoStack.length === 0; }
    function syncMirror() { mirrorBtn.classList.toggle('on', state.mirror); mirrorBtn.setAttribute('aria-pressed', state.mirror ? 'true' : 'false'); }
    extrasEl.appendChild(undoBtn); extrasEl.appendChild(clearBtn); extrasEl.appendChild(mirrorBtn);

    side.appendChild(section('Tools')); side.appendChild(toolsEl);
    side.appendChild(section('Colors')); side.appendChild(colorsEl); side.appendChild(customLabel);
    side.appendChild(section('Brush size')); side.appendChild(sizesEl);
    side.appendChild(section('Extras')); side.appendChild(extrasEl);

    body.appendChild(canvasWrap); body.appendChild(side);

    const foot = document.createElement('div');
    foot.className = 'painter-foot';
    const hint = document.createElement('span');
    hint.className = 'muted small';
    hint.textContent = mode === 'backdrop' ? 'Tip: double-click is not needed — drag to draw. Transparent pixels show the checkerboard.'
      : 'Tip: draw pixel by pixel with brush 1. Transparent areas stay see-through.';
    const footBtns = document.createElement('div');
    footBtns.className = 'painter-foot-btns';
    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button'; cancelBtn.className = 'btn ghost-dark'; cancelBtn.id = 'painter-cancel'; cancelBtn.textContent = 'Cancel';
    const saveBtn = document.createElement('button');
    saveBtn.type = 'button'; saveBtn.className = 'btn primary'; saveBtn.id = 'painter-save'; saveBtn.textContent = '✓ Use this picture';
    footBtns.appendChild(cancelBtn); footBtns.appendChild(saveBtn);
    foot.appendChild(hint); foot.appendChild(footBtns);

    dialog.appendChild(head); dialog.appendChild(body); dialog.appendChild(foot);
    root.appendChild(dialog);
    document.body.appendChild(root);

    // ---- painting helpers ----
    function maxCellX() { return Math.max(0, Math.ceil(W / state.size) - 1); }
    function maxCellY() { return Math.max(0, Math.ceil(H / state.size) - 1); }

    function fillBlock(cx, cy, erase) {
      const s = state.size;
      if (cx < 0 || cy < 0 || cx * s >= W || cy * s >= H) return;
      const x = cx * s, y = cy * s;
      ctx.globalCompositeOperation = erase ? 'destination-out' : 'source-over';
      ctx.fillStyle = state.color;
      ctx.fillRect(x, y, s, s);
      if (state.mirror) {
        const mx = W - x - s;
        if (mx !== x) ctx.fillRect(mx, y, s, s);
      }
      ctx.globalCompositeOperation = 'source-over';
    }

    function lineCells(x0, y0, x1, y1, erase) {
      let dx = Math.abs(x1 - x0), sx = x0 < x1 ? 1 : -1;
      let dy = -Math.abs(y1 - y0), sy = y0 < y1 ? 1 : -1;
      let err = dx + dy;
      for (let guard = 0; guard < 5000; guard++) {
        fillBlock(x0, y0, erase);
        if (x0 === x1 && y0 === y1) break;
        const e2 = 2 * err;
        if (e2 >= dy) { err += dy; x0 += sx; }
        if (e2 <= dx) { err += dx; y0 += sy; }
      }
    }

    function mirrorCellX(cx) {
      const s = state.size;
      const mcx = Math.floor((W - cx * s - 1) / s);
      return Math.max(0, Math.min(maxCellX(), mcx));
    }

    function rectCells(a, b, erase) {
      const x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x);
      const y0 = Math.min(a.y, b.y), y1 = Math.max(a.y, b.y);
      lineCells(x0, y0, x1, y0, erase);
      lineCells(x0, y1, x1, y1, erase);
      lineCells(x0, y0, x0, y1, erase);
      lineCells(x1, y0, x1, y1, erase);
    }

    function ellipseCells(a, b, erase) {
      const x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x);
      const y0 = Math.min(a.y, b.y), y1 = Math.max(a.y, b.y);
      const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
      const rx = (x1 - x0) / 2, ry = (y1 - y0) / 2;
      if (rx < 0.5 && ry < 0.5) { fillBlock(a.x, a.y, erase); return; }
      const steps = Math.max(16, Math.ceil(Math.PI * 2 * Math.max(rx, ry) * 2));
      let lastX = null, lastY = null;
      for (let i = 0; i <= steps; i++) {
        const ang = i / steps * Math.PI * 2;
        const px = Math.round(cx + Math.cos(ang) * rx);
        const py = Math.round(cy + Math.sin(ang) * ry);
        if (px !== lastX || py !== lastY) { fillBlock(px, py, erase); lastX = px; lastY = py; }
      }
    }

    function bucketFill(px, py) {
      px = Math.max(0, Math.min(W - 1, Math.floor(px)));
      py = Math.max(0, Math.min(H - 1, Math.floor(py)));
      const img = ctx.getImageData(0, 0, W, H);
      const d = new Uint32Array(img.data.buffer);
      const idx0 = py * W + px;
      const target = d[idx0];
      const c = hexToRgb(state.color);
      const fill = ((255 << 24) | (c.b << 16) | (c.g << 8) | c.r) >>> 0;
      if (target === fill) return false;
      const stack = [idx0];
      while (stack.length) {
        const i = stack.pop();
        if (d[i] !== target) continue;
        d[i] = fill;
        const x = i % W, y = (i - x) / W;
        if (x > 0) stack.push(i - 1);
        if (x < W - 1) stack.push(i + 1);
        if (y > 0) stack.push(i - W);
        if (y < H - 1) stack.push(i + W);
      }
      ctx.putImageData(img, 0, 0);
      return true;
    }

    function pickColor(px, py) {
      px = Math.max(0, Math.min(W - 1, Math.floor(px)));
      py = Math.max(0, Math.min(H - 1, Math.floor(py)));
      const d = ctx.getImageData(px, py, 1, 1).data;
      if (!d || d[3] === 0) return;
      const hex = '#' + [d[0], d[1], d[2]].map(v => v.toString(16).padStart(2, '0')).join('');
      setColor(hex);
    }

    function pushUndo() {
      undoStack.push(ctx.getImageData(0, 0, W, H));
      if (undoStack.length > MAX_UNDO) undoStack.shift();
      syncUndo();
    }
    function undo() {
      const snap = undoStack.pop();
      if (!snap) return;
      ctx.putImageData(snap, 0, 0);
      syncUndo();
    }
    undoBtn.addEventListener('click', undo);
    clearBtn.addEventListener('click', () => {
      pushUndo();
      ctx.clearRect(0, 0, W, H);
    });
    mirrorBtn.addEventListener('click', () => { state.mirror = !state.mirror; syncMirror(); });

    // ---- pointer input ----
    let stroke = null; // { erase, start:{x,y}, last:{x,y}, snap: ImageData, changed:bool }

    function toCell(e) {
      const r = canvas.getBoundingClientRect();
      const px = (e.clientX - r.left) / Math.max(1, r.width) * W;
      const py = (e.clientY - r.top) / Math.max(1, r.height) * H;
      return { x: Math.floor(px / state.size), y: Math.floor(py / state.size), px: px, py: py };
    }
    function clampCell(c) {
      return { x: Math.max(0, Math.min(maxCellX(), c.x)), y: Math.max(0, Math.min(maxCellY(), c.y)) };
    }

    canvas.addEventListener('pointerdown', e => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.preventDefault();
      try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      const raw = toCell(e);
      if (state.tool === 'picker') { pickColor(raw.px, raw.py); return; }
      if (state.tool === 'bucket') {
        pushUndo();
        if (!bucketFill(raw.px, raw.py)) undoStack.pop();
        syncUndo();
        return;
      }
      const c = clampCell(raw);
      const snap = ctx.getImageData(0, 0, W, H);
      stroke = { erase: state.tool === 'eraser', start: c, last: c, snap: snap, changed: false, shape: state.tool === 'line' || state.tool === 'rect' || state.tool === 'ellipse' };
      if (stroke.shape) {
        fillBlock(c.x, c.y, false);
      } else {
        fillBlock(c.x, c.y, stroke.erase);
      }
      stroke.changed = true;
    });

    canvas.addEventListener('pointermove', e => {
      if (!stroke) return;
      const c = clampCell(toCell(e));
      if (stroke.shape) {
        ctx.putImageData(stroke.snap, 0, 0);
        if (state.tool === 'line') lineCells(stroke.start.x, stroke.start.y, c.x, c.y, false);
        else if (state.tool === 'rect') rectCells(stroke.start, c, false);
        else ellipseCells(stroke.start, c, false);
        return;
      }
      if (c.x === stroke.last.x && c.y === stroke.last.y) return;
      lineCells(stroke.last.x, stroke.last.y, c.x, c.y, stroke.erase);
      stroke.last = c;
    });

    function endStroke(e) {
      if (!stroke) return;
      if (e && e.pointerId !== undefined) { try { canvas.releasePointerCapture(e.pointerId); } catch (err) { /* ignore */ } }
      if (stroke.changed) {
        undoStack.push(stroke.snap);
        if (undoStack.length > MAX_UNDO) undoStack.shift();
        syncUndo();
      }
      stroke = null;
    }
    canvas.addEventListener('pointerup', endStroke);
    canvas.addEventListener('pointercancel', endStroke);
    canvas.addEventListener('contextmenu', e => e.preventDefault());

    // ---- keyboard (capture phase so the editor underneath does not react) ----
    function onKey(e) {
      if (!document.getElementById('painter-root')) return;
      if (e.key === 'Escape') {
        e.preventDefault(); e.stopImmediatePropagation();
        close();
        return;
      }
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault(); e.stopImmediatePropagation();
        if (e.shiftKey) return;
        undo();
      }
    }
    global.addEventListener('keydown', onKey, true);

    // ---- open / close / save ----
    function doClose() {
      global.removeEventListener('keydown', onKey, true);
      if (root.parentNode) root.parentNode.removeChild(root);
      if (active && active.root === root) active = null;
    }
    active = { root: root, close: doClose };

    closeBtn.addEventListener('click', doClose);
    cancelBtn.addEventListener('click', doClose);
    root.addEventListener('pointerdown', e => { e.stopPropagation(); });
    saveBtn.addEventListener('click', () => {
      let data;
      try { data = canvas.toDataURL('image/png'); } catch (err) { data = ''; }
      if (!data) return;
      doClose();
      if (typeof opts.onSave === 'function') opts.onSave({ data: data, width: W, height: H });
    });

    // ---- initial picture ----
    if (typeof opts.initial === 'string' && opts.initial.indexOf('data:image/') === 0) {
      const img = new Image();
      img.onload = () => { try { ctx.drawImage(img, 0, 0, W, H); } catch (e) { /* ignore */ } };
      img.src = opts.initial;
    }

    syncTools(); syncSizes(); syncMirror(); syncUndo(); setColor(state.color);
    setTimeout(() => { try { saveBtn.focus(); } catch (e) { /* ignore */ } }, 40);
  }

  global.CrashPainter = { open: open, close: close, isOpen: isOpen };
})(window);
