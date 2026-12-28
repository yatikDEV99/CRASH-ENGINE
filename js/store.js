/* Crash Engine — data store client.
 *
 * A tiny JSON key-value store reached over plain HTTP (the endpoint lives in
 * js/config.js → storeBase). Every entry is a small JSON document:
 *
 *   GET    /v2/list/:ns              -> list entries
 *   GET    /v2/:ns/*path             -> read entry
 *   POST   /v2/:ns/*path             -> write entry
 *   PUT    /v2/visibility/:ns/*path  -> { public_read: true } makes an entry world-readable
 *   DELETE /v2/:ns/*path             -> delete entry
 *
 * Paths used by the site:
 *   games/<slug>                    published, playable games (public)
 *   accounts/<username>             account record + project index (public)
 *   projects/<username>/<projectId> full saved projects (public)
 *
 * When the Crash Engine server is running, AI credits and owner tools are
 * handled there instead of here.
 */
(function (global) {
  'use strict';

  const KEY_STORAGE = 'crash.storeKey';
  const NS_STORAGE = 'crash.namespaceOverride';
  const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

  function cfg() {
    return global.CRASH_CONFIG || {};
  }

  function base() {
    return String(cfg().storeBase || '').replace(/\/+$/, '');
  }

  function ns() {
    let override = '';
    try { override = localStorage.getItem(NS_STORAGE) || ''; } catch (e) { /* ignore */ }
    return String(override || cfg().namespace || 'crash-engine-games').toLowerCase();
  }

  function getKey() {
    try { return localStorage.getItem(KEY_STORAGE) || ''; } catch (e) { return ''; }
  }

  function setKey(key) {
    try {
      if (key) localStorage.setItem(KEY_STORAGE, key);
      else localStorage.removeItem(KEY_STORAGE);
      try { localStorage.removeItem(LEGACY_KEY_STORAGE); } catch (e) { /* ignore */ }
    } catch (e) { /* ignore */ }
  }

  function slugify(text) {
    let s = String(text || '')
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40)
      .replace(/-+$/g, '');
    return s || 'game';
  }

  function pathUrl(path, query) {
    const parts = String(path).split('/').filter(Boolean).map(encodeURIComponent);
    return base() + '/v2/' + encodeURIComponent(ns()) + '/' + parts.join('/') + (query ? '?' + query : '');
  }

  async function parse(res) {
    let data = null;
    const text = await res.text();
    if (text) {
      try { data = JSON.parse(text); } catch (e) { data = null; }
    }
    return data;
  }

  function httpError(res, data) {
    const err = new Error((data && (data.error || data.message)) || ('Request failed (' + res.status + ')'));
    err.status = res.status;
    if (res.status === 401 || res.status === 403) {
      // 403 is also used for "storage full" — keep the server message so the UI can tell them apart.
      const msg = String((data && (data.error || data.message)) || '').toLowerCase();
      err.needsKey = res.status === 401 || /key|claim|unauthor|forbidden|protected/.test(msg) || !msg;
    }
    return err;
  }

  async function request(method, url, body, opts) {
    opts = opts || {};
    const headers = {};
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const key = opts.key !== undefined ? opts.key : getKey();
    if (key && opts.auth !== false) headers[cfg().storeKeyHeader || 'X-Store-Key'] = key;
    let res;
    try {
      res = await fetch(url, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
        cache: 'no-store'
      });
    } catch (e) {
      const err = new Error('Could not reach the game storage service. Check your internet connection.');
      err.network = true;
      throw err;
    }
    const data = await parse(res);
    if (!res.ok) throw httpError(res, data);
    return data;
  }

  const Store = {
    SLUG_RE,
    namespace: ns,
    getKey,
    setKey,
    slugify,

    /** List every entry in the namespace (public ones; all of them when a valid key is set). */
    async list() {
      let data;
      try {
        data = await request('GET', base() + '/v2/list/' + encodeURIComponent(ns()));
      } catch (e) {
        if (e.status === 404) return []; // namespace does not exist yet — nothing published so far
        throw e;
      }
      return (data && Array.isArray(data.entries)) ? data.entries : [];
    },

    /** Read any raw JSON entry (e.g. accounts/<username>). Returns null when missing. */
    async getRaw(path) {
      try {
        const data = await request('GET', pathUrl(path), undefined, { auth: false });
        return data === undefined ? null : data;
      } catch (e) {
        if (e.status === 404 || e.status === 401 || e.status === 403) return null;
        throw e;
      }
    },

    /** Write any raw JSON entry and make it publicly readable (accounts live under accounts/). */
    async putRaw(path, data) {
      await request('POST', pathUrl(path), data, { auth: false });
      try {
        await request('PUT', base() + '/v2/visibility/' + encodeURIComponent(ns()) + '/' + String(path).split('/').map(encodeURIComponent).join('/'), { public_read: true }, { auth: false });
      } catch (e) { /* visibility may already be public; ignore */ }
      return data;
    },

    /** Delete any raw JSON entry. Missing entries are ignored. */
    async deleteRaw(path) {
      try {
        await request('DELETE', pathUrl(path), undefined, { auth: false });
      } catch (e) {
        if (e.status !== 404) throw e;
      }
    },

    /** Read a game by slug. Returns null when it does not exist / is not public. */
    async getGame(slug) {
      if (!SLUG_RE.test(slug)) return null;
      let data;
      try {
        data = await request('GET', pathUrl('games/' + slug), undefined, { auth: false });
      } catch (e) {
        if (e.status === 404 || e.status === 401 || e.status === 403) return null;
        throw e;
      }
      if (!data || typeof data !== 'object') return null;
      return normalizeGame(data, slug);
    },

    /** Fetch every publicly readable game, newest first. Individual failures are skipped. */
    async listGames() {
      const entries = await this.list();
      const slugs = entries
        .map(e => String(e.path || ''))
        .filter(p => p.indexOf('games/') === 0 && SLUG_RE.test(p.slice(6)))
        .map(p => p.slice(6));
      const results = await Promise.allSettled(slugs.map(s => this.getGame(s)));
      const games = [];
      results.forEach((r, i) => {
        if (r.status === 'fulfilled' && r.value) games.push({ slug: slugs[i], project: r.value });
      });
      games.sort((a, b) => (b.project.updatedAt || 0) - (a.project.updatedAt || 0));
      return games;
    },

    /**
     * Publish (or update) a project.
     * Takes a plain project object; returns { slug, project, updated }.
     * Throws an error with .needsKey === true when the namespace is claimed and no key was given.
     */
    async publishGame(project, opts) {
      opts = opts || {};
      const out = Object.assign({}, project);
      out.format = cfg().projectFormat || 'crash-engine/1';
      out.author = String(out.author || 'Anonymous').slice(0, 40);
      out.title = String(out.title || 'Untitled game').slice(0, 60);
      out.description = String(out.description || '').slice(0, 400);
      delete out.logo; // the logo is stored as a separate, size-limited style value below
      const clean = cleanLogo(project.logo);
      if (clean) out.logo = clean;

      // Pick a unique slug. Updating a game you already published keeps its slug.
      const baseSlug = slugify(out.title);
      let existing = new Set();
      try {
        existing = new Set((await this.list()).map(e => String(e.path || '')).filter(p => p.indexOf('games/') === 0).map(p => p.slice(6)));
      } catch (e) { /* list is optional; the write below is the real test */ }

      let slug = baseSlug;
      const ownSlug = out.publishedSlug && SLUG_RE.test(out.publishedSlug) ? out.publishedSlug : '';
      if (ownSlug && opts.updateOnly) {
        slug = ownSlug;
      } else if (ownSlug && ownSlug !== baseSlug && !existing.has(baseSlug)) {
        slug = baseSlug; // clean rename, old entry is left untouched
      } else if (existing.has(slug) && slug !== ownSlug) {
        let n = 2;
        while (existing.has(baseSlug + '-' + n)) n++;
        slug = baseSlug + '-' + n;
      }

      const now = Date.now();
      out.id = slug;
      out.publishedSlug = slug;
      out.updatedAt = now;
      out.createdAt = out.createdAt || now;
      // Never ship editor-only state.
      delete out._localOnly;

      try {
        await request('POST', pathUrl('games/' + slug), out, { key: opts.key });
        // Make the entry readable by everyone (writes still need the key on a claimed namespace).
        try {
          await request('PUT', base() + '/v2/visibility/' + encodeURIComponent(ns()) + '/games/' + slug, { public_read: true }, { key: opts.key });
        } catch (e) { /* visibility may already be public; ignore */ }
      } catch (e) {
        if (e.status === 413) {
          const err = new Error('This game is too big for the free storage limit (64 KB per entry). Remove some sprites or shorten text.');
          err.tooBig = true;
          throw err;
        }
        throw e;
      }
      return { slug, project: out, updated: !!(ownSlug && slug === ownSlug) };
    },

    /**
     * Normalize a stored/demo project before the editor, player or gallery uses it.
     * Keeps only well-formed embedded image assets (data: URIs) and a safe logo.
     */
    normalizeGame(data, slug) {
      return normalizeGame(data, slug);
    },

    deleteGame(slug) {
      if (!SLUG_RE.test(String(slug || ''))) return Promise.reject(new Error('Invalid game link.'));
      return this.deleteRaw('games/' + slug);
    },

    /** A game logo is either an embedded data:image/... URI or a short emoji — never a URL or HTML. */
    cleanLogo: cleanLogo
  };

  /** Make sure a stored game has every field the editor/runtime expects. */
  function normalizeGame(data, slug) {
    const p = Object.assign({}, data);
    p.id = p.id || slug;
    p.publishedSlug = p.publishedSlug || slug;
    p.title = typeof p.title === 'string' ? p.title : 'Untitled game';
    p.author = typeof p.author === 'string' ? p.author : 'Anonymous';
    p.description = typeof p.description === 'string' ? p.description : '';
    p.stage = Object.assign({ backdrop: 'sky' }, p.stage || {});
    p.variables = Array.isArray(p.variables) ? p.variables : [];
    p.lists = (Array.isArray(p.lists) ? p.lists : [])
      .filter(l => l && typeof l === 'object')
      .slice(0, 40)
      .map((l, i) => ({
        id: (typeof l.id === 'string' && /^[a-zA-Z0-9_-]{1,40}$/.test(l.id)) ? l.id : ('l' + i),
        name: String(l.name || ('list' + (i + 1))).slice(0, 40),
        items: (Array.isArray(l.items) ? l.items : []).slice(0, 500).map(v => {
          if (typeof v === 'number' && isFinite(v)) return v;
          if (typeof v === 'string') return v.slice(0, 200);
          if (typeof v === 'boolean') return v ? 'true' : 'false';
          return '';
        })
      }));
    p.broadcasts = Array.isArray(p.broadcasts) ? p.broadcasts : [];
    p.assets = (Array.isArray(p.assets) ? p.assets : [])
      .filter(a => a && typeof a === 'object' && typeof a.id === 'string' && /^[a-zA-Z0-9_-]{1,60}$/.test(a.id) &&
        typeof a.data === 'string' && a.data.indexOf('data:image/') === 0)
      .slice(0, 80)
      .map(a => ({
        id: a.id,
        name: String(a.name || 'Asset').slice(0, 40),
        data: a.data,
        w: num(a.w, 0), h: num(a.h, 0),
        kind: (a.kind === 'backdrop' || a.kind === 'logo' || a.kind === 'pixel' || a.kind === 'sprite') ? a.kind : 'sprite'
      }));
    p.animations = normalizeAnimations(p.animations, p.assets);
    p.logo = cleanLogo(p.logo);
    p.sprites = (Array.isArray(p.sprites) ? p.sprites : []).map((s, i) => normalizeSprite(s, i));
    if (!p.sprites.length) p.sprites.push(normalizeSprite({}, 0));
    return p;
  }

  /** Frame-by-frame animations: [{ id, name, fps, loop, frames:[emoji | "asset:<id>"] }]. */
  function normalizeAnimations(list, assets) {
    const assetIds = new Set((assets || []).map(a => a && a.id).filter(Boolean));
    const usedIds = new Set();
    const out = [];
    (Array.isArray(list) ? list : []).forEach((raw, i) => {
      if (!raw || typeof raw !== 'object' || out.length >= 40) return;
      let id = (typeof raw.id === 'string' && /^[a-zA-Z0-9_-]{1,40}$/.test(raw.id)) ? raw.id : ('a' + i);
      if (usedIds.has(id)) { let n = 2; const b = id; while (usedIds.has(id)) id = (b + '_' + (n++)).slice(0, 40); }
      usedIds.add(id);
      const name = (typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : ('Animation ' + (out.length + 1))).slice(0, 30);
      const fpsNum = Number(raw.fps);
      const fps = Math.max(1, Math.min(60, Math.round(isFinite(fpsNum) ? fpsNum : 8)));
      const frames = [];
      (Array.isArray(raw.frames) ? raw.frames : []).forEach(v => {
        if (typeof v !== 'string' || frames.length >= 48) return;
        const s = v.trim();
        if (!s) return;
        if (s.indexOf('asset:') === 0) {
          const aid = s.slice(6);
          if (assetIds.has(aid)) frames.push(s);
          return;
        }
        if (s.length <= 24 && !/[<>"'&\u0000-\u001f]/.test(s)) frames.push(s);
      });
      if (!frames.length) frames.push('😀');
      out.push({ id: id, name: name, fps: fps, loop: raw.loop !== false, frames: frames });
    });
    return out;
  }

  function cleanLogo(v) {
    if (typeof v !== 'string') return '';
    if (v.indexOf('data:image/') === 0) return v.length <= 400000 ? v : '';
    const t = v.trim();
    if (t && t.length <= 8 && !/[<>"'&]/.test(t)) return t;
    return '';
  }

  function normalizeSprite(s, i) {
    const sp = Object.assign({}, s || {});
    sp.id = sp.id || ('s' + (i + 1));
    sp.name = sp.name || ('Sprite' + (i + 1));
    sp.x = num(sp.x, 0);
    sp.y = num(sp.y, 0);
    sp.direction = num(sp.direction, 90);
    sp.size = num(sp.size, 100);
    sp.visible = sp.visible !== false;
    sp.costume = sp.costume || '🐱';
    sp.scripts = Array.isArray(sp.scripts) ? sp.scripts.filter(sc => Array.isArray(sc) && sc.length) : [];
    return sp;
  }

  function num(v, d) {
    const n = Number(v);
    return isFinite(n) ? n : d;
  }

  Store.normalizeGame = normalizeGame;
  global.CrashStore = Store;
})(window);
