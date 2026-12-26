/* Crash Engine — simple accounts stored on MantleDB.
 *
 * Each account lives at  accounts/<username>  inside the configured namespace:
 *   { username, displayName, salt, hash, iterations, createdAt }
 * Passwords are never stored: we keep a PBKDF2-SHA256 hash + random salt.
 *
 * NOTE: this is a front-end-only account system for a static site. It keeps
 * casual users honest and gives every game an owner, but it is NOT a
 * replacement for a real backend (see README → "Security notes").
 */
(function (global) {
  'use strict';

  const SESSION_KEY = 'crash.session';
  const USERNAME_RE = /^[a-z0-9_]{3,20}$/;
  const ITERATIONS = 150000;
  const MIN_PASSWORD = 6;
  const MAX_DISPLAY = 24;

  // Built-in site owner. The account is created automatically on MantleDB the first
  // time the editor loads (or when someone tries to sign in as the owner).
  // NOTE: everything here is public in the page source — see README → "Security notes".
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
      existing = await global.Mantle.getRaw(accountPath(username));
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
      await global.Mantle.putRaw(accountPath(username), account);
    } catch (e) {
      throw new Error('Could not create the account: ' + (e.message || 'network error'));
    }
    const session = { username: username, displayName: displayName, createdAt: account.createdAt, role: 'user' };
    setSession(session);
    return session;
  }

  let ownerSeedPromise = null;
  /**
   * Make sure the built-in owner account exists on MantleDB (idempotent, safe to call often).
   * Resolves true when the account is present, false when MantleDB could not be reached.
   */
  function ensureOwnerAccount() {
    if (ownerSeedPromise) return ownerSeedPromise;
    ownerSeedPromise = (async () => {
      try {
        const path = accountPath(OWNER.username);
        const existing = await global.Mantle.getRaw(path);
        if (existing && existing.hash) {
          if (existing.role !== OWNER.role || existing.displayName !== OWNER.displayName) {
            await global.Mantle.putRaw(path, Object.assign({}, existing, {
              displayName: OWNER.displayName, role: OWNER.role,
              projects: Array.isArray(existing.projects) ? existing.projects : []
            }));
          }
          return true;
        }
        await global.Mantle.putRaw(path, {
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
      account = await global.Mantle.getRaw(accountPath(username));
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
    return session;
  }

  function signOut() { setSession(null); }

  /** Ask the server for the full account record of the signed-in user (without the hash). */
  async function fetchProfile(username) {
    const acc = await global.Mantle.getRaw(accountPath(username));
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
    const acc = await global.Mantle.getRaw(accountPath(username));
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
    await global.Mantle.putRaw(accountPath(acc.username), record);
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

    await global.Mantle.putRaw(projectPath(username, id), copy);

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
    const data = await global.Mantle.getRaw(projectPath(session.username, id));
    return (data && typeof data === 'object' && Array.isArray(data.sprites)) ? data : null;
  }

  /** Delete a project from the account (the local copy in the browser is not touched). */
  async function deleteAccountProject(session, id) {
    if (!session || !session.username || !PROJECT_ID_RE.test(String(id))) throw new Error('Invalid project.');
    await global.Mantle.deleteRaw(projectPath(session.username, id));
    try {
      const acc = await readAccount(session.username);
      if (acc) {
        const index = Array.isArray(acc.projects) ? acc.projects.filter(x => x && x.id && x.id !== id) : [];
        await writeAccountRecord(acc, index);
      }
    } catch (e) { /* entry is deleted; a stale index row will simply fail to open */ }
  }

  // ---- owner tools -------------------------------------------------------------
  // These run only in the owner's browser. They check the signed-in session, but
  // because the whole app is static, anyone who edits localStorage can pretend to be
  // the owner — see README → "Security notes" before relying on this.
  function requireOwner(session, what) {
    if (!isOwner(session)) throw new Error('Only the site owner can ' + what + '.');
  }

  /** Every account in the namespace, owner first. Requires an owner session. */
  async function listAccounts(session) {
    requireOwner(session, 'manage accounts');
    const entries = await global.Mantle.list();
    const names = entries
      .map(e => String(e.path || ''))
      .filter(p => p.indexOf('accounts/') === 0 && p.length > 9 && p.indexOf('/', 9) === -1)
      .map(p => p.slice(9))
      .filter(n => USERNAME_RE.test(n));
    const results = await Promise.allSettled(names.map(n => readAccount(n)));
    const out = [];
    results.forEach(r => {
      if (r.status !== 'fulfilled' || !r.value || !r.value.username) return;
      const a = r.value;
      out.push({
        username: a.username,
        displayName: a.displayName || a.username,
        role: a.role === OWNER.role ? OWNER.role : 'user',
        createdAt: a.createdAt || 0,
        projectCount: Array.isArray(a.projects) ? a.projects.length : 0
      });
    });
    out.sort((a, b) => (a.role === b.role ? a.username.localeCompare(b.username) : (a.role === OWNER.role ? -1 : 1)));
    return out;
  }

  /** Delete an account together with all projects stored in it and every game it published. */
  async function ownerDeleteAccount(session, username) {
    requireOwner(session, 'delete accounts');
    const name = String(username || '').trim().toLowerCase();
    if (!USERNAME_RE.test(name)) throw new Error('Invalid username.');
    if (name === OWNER.username) throw new Error('The owner account cannot be deleted.');

    const entries = await global.Mantle.list();
    const prefix = 'projects/' + name + '/';
    const projectPaths = entries.map(e => String(e.path || '')).filter(p => p.indexOf(prefix) === 0);
    const games = (await global.Mantle.listGames()).filter(g => g.project.owner === name);

    let projectsDeleted = 0;
    for (const p of projectPaths) {
      try { await global.Mantle.deleteRaw(p); projectsDeleted++; } catch (e) { /* keep going */ }
    }
    let gamesDeleted = 0;
    for (const g of games) {
      try { await global.Mantle.deleteRaw('games/' + g.slug); gamesDeleted++; } catch (e) { /* keep going */ }
    }
    let accountDeleted = false;
    if (await readAccount(name)) {
      await global.Mantle.deleteRaw(accountPath(name));
      accountDeleted = true;
    }
    return { projects: projectsDeleted, games: gamesDeleted, account: accountDeleted };
  }

  /** Delete any published game by slug. */
  async function ownerDeleteGame(session, slug) {
    requireOwner(session, 'delete games');
    if (!global.Mantle.SLUG_RE.test(String(slug || ''))) throw new Error('Invalid game link.');
    await global.Mantle.deleteRaw('games/' + slug);
  }

  global.CrashAuth = {
    USERNAME_RE, MIN_PASSWORD, MAX_DISPLAY, OWNER_USERNAME: OWNER.username, OWNER_DISPLAY_NAME: OWNER.displayName,
    signUp, signIn, signOut, getSession, fetchProfile, ensureOwnerAccount, isOwner,
    saveAccountProject, listAccountProjects, loadAccountProject, deleteAccountProject,
    listAccounts, ownerDeleteAccount, ownerDeleteGame
  };
})(window);
