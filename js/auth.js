/* Crash Engine — accounts and projects.
 *
 * Each account is a small JSON record  accounts/<username>  in the site's data
 * store: { username, displayName, salt, hash, iterations, createdAt, projects }
 * Passwords are never stored — only a PBKDF2-SHA256 hash and a random salt.
 *
 * When the Crash Engine server is running (node server/server.js) the page also
 * asks it for a signed session token. AI credits and owner tools are enforced
 * by that server, never by this file. Without the server the token step is
 * skipped and accounts, saving and publishing still work on static hosting.
 */
(function (global) {
  'use strict';

  const SESSION_KEY = 'crash.session';
  const USERNAME_RE = /^[a-z0-9_]{3,20}$/;
  const ITERATIONS = 150000;
  const MIN_PASSWORD = 6;
  const MAX_DISPLAY = 24;

  // The built-in site account. Created automatically in the data store the first
  // time the editor loads. Being signed in as this account only changes the
  // badge in the editor: owner tools and unlimited AI need the server owner key.
  const OWNER = {
    username: 'yatik_anand',
    displayName: 'Yatik Anand',
    role: 'owner',
    salt: 'n6xKZbJexcx13nB8jOZn9Q==',
    hash: 't4V8EnRlb31idy937EYNTKiOKpZH44+jsLKqMJ3g8VU=',
    iterations: 150000
  };
  const RESERVED_USERNAMES = ['admin', 'crash', 'crash_engine', OWNER.username];

  function b64(bytes) {
    let s = '';
    for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return btoa(s);
  }
  function unb64(str) {
    const bin = atob(str);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  function safeEqual(a, b) {
    if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
    let diff = 0;
    for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
    return diff === 0;
  }

  async function deriveHash(password, saltBytes, iterations) {
    const subtle = global.crypto && global.crypto.subtle;
    if (!subtle) {
      throw new Error('Secure hashing is not available here. Open Crash Engine through https:// (GitHub Pages) or http://localhost.');
    }
    const enc = new TextEncoder();
    try {
      const key = await subtle.importKey('raw', enc.encode(String(password)), 'PBKDF2', false, ['deriveBits']);
      const bits = await subtle.deriveBits({ name: 'PBKDF2', salt: saltBytes, iterations: iterations, hash: 'SHA-256' }, key, 256);
      return b64(new Uint8Array(bits));
    } catch (e) {
      throw new Error('Could not process the password in this browser.');
    }
  }

  function getSession() {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      const s = raw ? JSON.parse(raw) : null;
      return (s && s.username) ? s : null;
    } catch (e) { return null; }
  }
  function setSession(s) {
    try {
      if (s) localStorage.setItem(SESSION_KEY, JSON.stringify(s));
      else localStorage.removeItem(SESSION_KEY);
    } catch (e) { /* ignore */ }
  }

  // ---- server session (AI credits + owner panel) ------------------------------
  const TOKEN_KEY = 'crash.serverToken';
  const OWNER_TOKEN_KEY = 'crash.ownerToken';

  function apiBase() {
    const cfg = global.CRASH_AI_CONFIG || {};
    return String(cfg.apiBase || '/api').replace(/\/+$/, '');
  }
  function readToken(key) {
    try {
      const raw = localStorage.getItem(key);
      const t = raw ? JSON.parse(raw) : null;
      return (t && t.token) ? t : null;
    } catch (e) { return null; }
  }
  function writeToken(key, t) {
    try {
      if (t && t.token) localStorage.setItem(key, JSON.stringify(t));
      else localStorage.removeItem(key);
    } catch (e) { /* ignore */ }
  }
  function getServerToken() { return readToken(TOKEN_KEY); }
  function setServerToken(t) { writeToken(TOKEN_KEY, t); }
  function clearServerToken() { writeToken(TOKEN_KEY, null); }
  function getOwnerToken() { return readToken(OWNER_TOKEN_KEY); }
  function setOwnerToken(t) { writeToken(OWNER_TOKEN_KEY, t); }

  function tokenInfo(data, fallbackUser) {
    if (!data || !data.token) return null;
    return {
      token: data.token,
      username: String(data.username || fallbackUser || '').toLowerCase(),
      role: data.role === 'owner' ? 'owner' : 'user',
      unlimited: !!data.unlimited,
      expiresAt: Number(data.expiresAt) || 0
    };
  }

  /**
   * Trade a username + password for a server token. Best effort: returns false
   * when the server is not running, so static hosting keeps working.
   */
  async function serverLogin(username, password) {
    let info = null;
    try {
      const res = await fetch(apiBase() + '/auth/login', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username, password: password }), cache: 'no-store'
      });
      if (res.ok) info = tokenInfo(await res.json(), username);
    } catch (e) { info = null; }
    if (!info) { clearServerToken(); return false; }
    // The owner key session (owner panel) outranks a password sign-in for the
    // same account, so the owner keeps unlimited AI credits on this browser.
    const own = getOwnerToken();
    if (own && own.unlimited && own.username === info.username && (!own.expiresAt || own.expiresAt > Date.now())) {
      setServerToken(own);
      return true;
    }
    setServerToken(info);
    return true;
  }

  /** JSON request to the Crash Engine server with the current Bearer token. */
  async function api(path, opts) {
    opts = opts || {};
    const headers = Object.assign({}, opts.headers || {});
    const tok = opts.token !== undefined ? opts.token : getServerToken();
    if (tok && tok.token) headers['Authorization'] = 'Bearer ' + tok.token;
    const hasBody = opts.body !== undefined;
    if (hasBody) headers['Content-Type'] = 'application/json';
    let res;
    try {
      res = await fetch(apiBase() + path, {
        method: opts.method || (hasBody ? 'POST' : 'GET'),
        headers: headers,
        body: hasBody ? JSON.stringify(opts.body) : undefined,
        cache: 'no-store'
      });
    } catch (e) {
      const err = new Error('Cannot reach the Crash Engine server. Is it running?');
      err.code = 'offline'; err.network = true;
      throw err;
    }
    let data = null;
    const text = await res.text();
    if (text) { try { data = JSON.parse(text); } catch (e) { data = null; } }
    if (!res.ok) {
      const err = new Error((data && data.error) || ('Request failed (' + res.status + ')'));
      err.status = res.status;
      err.code = (data && data.code) || 'server';
      if (data && data.retryAfterMs !== undefined) err.retryAfterMs = data.retryAfterMs;
      if (res.status === 401 && opts.token === undefined) clearServerToken();
      throw err;
    }
    return data;
  }

  function accountPath(username) { return 'accounts/' + username; }

  async function signUp(input) {
    const username = String(input.username || '').trim().toLowerCase();
    const displayName = String(input.displayName || '').trim().replace(/\s+/g, ' ');
    const password = String(input.password || '');
    const confirm = String(input.confirm === undefined ? password : input.confirm);

    if (!USERNAME_RE.test(username)) throw new Error('Username must be 3–20 characters: lowercase letters, numbers or underscores.');
    if (RESERVED_USERNAMES.indexOf(username) !== -1) throw new Error('That username is reserved. Pick another one.');
    if (!displayName) throw new Error('Please enter a display name — it is shown as the author of your games.');
    if (displayName.length > MAX_DISPLAY) throw new Error('Display name is too long (max ' + MAX_DISPLAY + ' characters).');
    if (password.length < MIN_PASSWORD) throw new Error('Password must be at least ' + MIN_PASSWORD + ' characters.');
    if (password !== confirm) throw new Error('The two passwords do not match.');

    let existing = null;
    try {
      existing = await global.CrashStore.getRaw(accountPath(username));
    } catch (e) {
      throw new Error('Could not check that username: ' + (e.message || 'network error'));
    }
    if (existing) throw new Error('That username is already taken. Try another one.');

    const salt = global.crypto.getRandomValues(new Uint8Array(16));
    const hash = await deriveHash(password, salt, ITERATIONS);
    const account = {
      username: username,
      displayName: displayName,
      salt: b64(salt),
      hash: hash,
      iterations: ITERATIONS,
      createdAt: Date.now(),
      projects: []
    };
    try {
      await global.CrashStore.putRaw(accountPath(username), account);
    } catch (e) {
      throw new Error('Could not create the account: ' + (e.message || 'network error'));
    }
    const session = { username: username, displayName: displayName, createdAt: account.createdAt, role: 'user' };
    setSession(session);
    await serverLogin(username, password);
    return session;
  }

  let ownerSeedPromise = null;
  /**
   * Make sure the built-in owner account exists in the data store (idempotent, safe to call often).
   * Resolves true when the account is present, false when the data store could not be reached.
   */
  function ensureOwnerAccount() {
    if (ownerSeedPromise) return ownerSeedPromise;
    ownerSeedPromise = (async () => {
      try {
        const path = accountPath(OWNER.username);
        const existing = await global.CrashStore.getRaw(path);
        if (existing && existing.hash) {
          if (existing.role !== OWNER.role || existing.displayName !== OWNER.displayName) {
            await global.CrashStore.putRaw(path, Object.assign({}, existing, {
              displayName: OWNER.displayName, role: OWNER.role,
              projects: Array.isArray(existing.projects) ? existing.projects : []
            }));
          }
          return true;
        }
        await global.CrashStore.putRaw(path, {
          username: OWNER.username,
          displayName: OWNER.displayName,
          role: OWNER.role,
          salt: OWNER.salt,
          hash: OWNER.hash,
          iterations: OWNER.iterations,
          createdAt: Date.now(),
          projects: []
        });
        return true;
      } catch (e) {
        ownerSeedPromise = null; // allow a retry later
        return false;
      }
    })();
    return ownerSeedPromise;
  }

  function isOwner(session) {
    return !!(session && session.username === OWNER.username && session.role === OWNER.role);
  }

  async function signIn(input) {
    const username = String(input.username || '').trim().toLowerCase();
    const password = String(input.password || '');
    if (!USERNAME_RE.test(username)) throw new Error('Enter your username (3–20 letters, numbers or underscores).');
    if (!password) throw new Error('Enter your password.');

    if (username === OWNER.username) await ensureOwnerAccount();

    let account;
    try {
      account = await global.CrashStore.getRaw(accountPath(username));
    } catch (e) {
      throw new Error('Could not reach the account server: ' + (e.message || 'network error'));
    }
    if (!account || !account.hash || !account.salt) throw new Error('No account found with that username.');
    const hash = await deriveHash(password, unb64(account.salt), Number(account.iterations) || ITERATIONS);
    if (!safeEqual(hash, account.hash)) throw new Error('Wrong password. Try again.');
    const session = {
      username: account.username,
      displayName: account.displayName || account.username,
      createdAt: account.createdAt || 0,
      role: account.role === OWNER.role ? OWNER.role : 'user'
    };
    setSession(session);
    await serverLogin(username, password);
    return session;
  }

  function signOut() { setSession(null); clearServerToken(); }

  /** Ask the server for the full account record of the signed-in user (without the hash). */
  async function fetchProfile(username) {
    const acc = await global.CrashStore.getRaw(accountPath(username));
    if (!acc) return null;
    return {
      username: acc.username, displayName: acc.displayName || acc.username,
      createdAt: acc.createdAt || 0, role: acc.role === OWNER.role ? OWNER.role : 'user'
    };
  }

  // ---- projects saved in an account -------------------------------------------
  // Project data lives at  projects/<username>/<projectId>  (public_read, 1 entry per project)
  // and the account record keeps a small index:  projects: [{ id, title, updatedAt, slug }]
  const PROJECT_ID_RE = /^[a-zA-Z0-9_-]{1,60}$/;
  const MAX_ACCOUNT_PROJECTS = 60;

  function projectPath(username, id) { return 'projects/' + username + '/' + id; }

  async function readAccount(username) {
    const acc = await global.CrashStore.getRaw(accountPath(username));
    return (acc && acc.username) ? acc : null;
  }

  /** Write the account record back with the fields we care about (hash/salt/role preserved). */
  async function writeAccountRecord(acc, projects) {
    const record = {
      username: acc.username,
      displayName: acc.displayName || acc.username,
      salt: acc.salt,
      hash: acc.hash,
      iterations: acc.iterations,
      createdAt: acc.createdAt || 0,
      projects: projects
    };
    if (acc.role) record.role = acc.role;
    await global.CrashStore.putRaw(accountPath(acc.username), record);
  }

  /** Save a project into the signed-in user's account (also refreshes the account index). */
  async function saveAccountProject(session, project) {
    if (!session || !session.username) throw new Error('Sign in to save projects to your account.');
    const username = session.username;
    const id = String((project && project.id) || '');
    if (!PROJECT_ID_RE.test(id)) throw new Error('This project has an invalid id.');

    const copy = JSON.parse(JSON.stringify(project));
    copy.owner = username;
    copy.author = session.displayName || copy.author || username;
    delete copy._localOnly;

    await global.CrashStore.putRaw(projectPath(username, id), copy);

    const entry = {
      id: id,
      title: String(copy.title || 'Untitled game').slice(0, 60),
      updatedAt: Number(copy.updatedAt) || Date.now(),
      slug: copy.publishedSlug || null
    };

    // Refresh the index on the account record (best effort — the project itself is already saved).
    try {
      const acc = await readAccount(username);
      if (acc) {
        const index = Array.isArray(acc.projects) ? acc.projects.filter(x => x && x.id) : [];
        const at = index.findIndex(x => x.id === id);
        if (at >= 0) index[at] = entry; else index.unshift(entry);
        index.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
        await writeAccountRecord(acc, index.slice(0, MAX_ACCOUNT_PROJECTS));
      }
    } catch (e) { /* the project entry is saved; the index will catch up on the next save */ }

    return copy;
  }

  /** Lightweight list of the projects stored in an account, newest first. */
  async function listAccountProjects(session) {
    if (!session || !session.username) return [];
    const acc = await readAccount(session.username);
    const index = (acc && Array.isArray(acc.projects)) ? acc.projects.filter(x => x && x.id) : [];
    return index.slice().sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  }

  /** Load one full project from the account. Returns null if it no longer exists. */
  async function loadAccountProject(session, id) {
    if (!session || !session.username || !PROJECT_ID_RE.test(String(id))) return null;
    const data = await global.CrashStore.getRaw(projectPath(session.username, id));
    return (data && typeof data === 'object' && Array.isArray(data.sprites)) ? data : null;
  }

  /** Delete a project from the account (the local copy in the browser is not touched). */
  async function deleteAccountProject(session, id) {
    if (!session || !session.username || !PROJECT_ID_RE.test(String(id))) throw new Error('Invalid project.');
    await global.CrashStore.deleteRaw(projectPath(session.username, id));
    try {
      const acc = await readAccount(session.username);
      if (acc) {
        const index = Array.isArray(acc.projects) ? acc.projects.filter(x => x && x.id && x.id !== id) : [];
        await writeAccountRecord(acc, index);
      }
    } catch (e) { /* entry is deleted; a stale index row will simply fail to open */ }
  }

  // Owner tools (accounts, credits, deleting accounts) live on the server:
  // start it with "node server/server.js" and open owner.html. Nothing here can
  // grant credits or delete accounts.

  global.CrashAuth = {
    USERNAME_RE, MIN_PASSWORD, MAX_DISPLAY, OWNER_USERNAME: OWNER.username, OWNER_DISPLAY_NAME: OWNER.displayName,
    signUp, signIn, signOut, getSession, fetchProfile, ensureOwnerAccount, isOwner,
    saveAccountProject, listAccountProjects, loadAccountProject, deleteAccountProject,
    apiBase, api, serverLogin, getServerToken, setServerToken, clearServerToken,
    getOwnerToken, setOwnerToken
  };
})(window);
