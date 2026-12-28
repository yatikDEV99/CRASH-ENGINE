/* Crash Engine — owner panel (server enforced). */
(function (global) {
  'use strict';

  const $ = id => document.getElementById(id);
  let overview = null;
  let busy = false;
  let toastTimer = null;

  function auth() { return global.CrashAuth; }

  function el(tag, props, ...kids) {
    const node = document.createElement(tag);
    if (props) {
      Object.keys(props).forEach(k => {
        const v = props[k];
        if (v === null || v === undefined || v === false) return;
        if (k === 'class') node.className = v;
        else if (k === 'text') node.textContent = v;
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

  function fmtDate(ts) {
    const n = Number(ts);
    if (!n) return '—';
    try { return new Date(n).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }); }
    catch (e) { return new Date(n).toDateString(); }
  }
  function fmtNum(n) { const v = Number(n); return isFinite(v) ? v.toLocaleString() : '0'; }
  function fmtAgo(ts) {
    if (!ts) return 'never';
    const s = Math.max(0, Math.round((Date.now() - ts) / 1000));
    if (s < 60) return s + 's ago';
    if (s < 3600) return Math.round(s / 60) + 'm ago';
    if (s < 86400) return Math.round(s / 3600) + 'h ago';
    return Math.round(s / 86400) + 'd ago';
  }

  function toast(msg) {
    const t = $('owner-toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
  }
  function setStatus(msg, isError) {
    const s = $('owner-status');
    s.textContent = msg || '';
    s.classList.toggle('error', !!isError);
  }
  function banner(msg, kind) {
    const b = $('owner-banner');
    if (!msg) { b.hidden = true; b.textContent = ''; return; }
    b.hidden = false;
    b.textContent = msg;
    b.className = 'owner-banner' + (kind ? ' ' + kind : '');
  }
  function setLoginError(msg) { $('owner-login-error').textContent = msg || ''; }

  function ownerToken() {
    const t = auth().getOwnerToken();
    if (!t) return null;
    if (t.expiresAt && t.expiresAt <= Date.now()) { auth().setOwnerToken(null); return null; }
    return t;
  }
  function api(path, body) {
    const t = ownerToken();
    return auth().api(path, { method: body === undefined ? 'GET' : 'POST', body: body, token: t, clearOn401: false });
  }

  function showLogin(message) {
    $('owner-login').hidden = false;
    $('owner-dash').hidden = true;
    setLoginError(message || '');
    setTimeout(() => { try { $('owner-key').focus(); } catch (e) { /* ignore */ } }, 30);
  }
  function showDash() {
    $('owner-login').hidden = true;
    $('owner-dash').hidden = false;
  }

  // ---- sign in / out -----------------------------------------------------------
  async function login(ev) {
    if (ev) ev.preventDefault();
    const key = $('owner-key').value.trim();
    if (!key) { setLoginError('Enter the owner key from server/keys.json.'); return; }
    setLoginError('');
    const btn = $('owner-login-btn');
    btn.disabled = true; btn.textContent = 'Checking…';
    try {
      const data = await auth().api('/owner/login', { method: 'POST', body: { ownerKey: key }, token: null, clearOn401: false });
      if (!data || !data.token) throw new Error('Unexpected answer from the server.');
      const info = { token: data.token, username: data.username, role: 'owner', unlimited: true, expiresAt: Number(data.expiresAt) || 0 };
      auth().setOwnerToken(info);
      // If the owner account is signed in on this browser's editor, give it the
      // owner token too so the topbar shows ∞ and generations are unlimited.
      const s = auth().getSession();
      if (s && String(s.username).toLowerCase() === info.username) auth().setServerToken(info);
      $('owner-key').value = '';
      showDash();
      await refresh();
    } catch (e) {
      setLoginError(e && e.code === 'offline'
        ? 'Cannot reach the Crash Engine server. Start it with "node server/server.js".'
        : ((e && e.message) || 'Sign in failed.'));
    } finally {
      btn.disabled = false; btn.textContent = 'Unlock owner panel';
    }
  }

  function signOut() {
    const t = ownerToken();
    const st = auth().getServerToken();
    if (t && st && st.token === t.token) auth().clearServerToken();
    auth().setOwnerToken(null);
    overview = null;
    $('owner-key').value = '';
    showLogin('');
    setStatus('');
  }

  // ---- load ---------------------------------------------------------------------
  async function refresh() {
    if (!ownerToken()) { showLogin(''); return; }
    setStatus('Loading…');
    try {
      overview = await api('/owner/overview');
      showDash();
      render();
      setStatus('Updated ' + new Date().toLocaleTimeString());
    } catch (e) {
      if (e && (e.status === 401 || e.code === 'owner-required')) {
        auth().setOwnerToken(null);
        showLogin('Your owner session is missing or expired. Enter the owner key again.');
        return;
      }
      setStatus('Could not load: ' + ((e && e.message) || 'network error'), true);
    }
  }

  // ---- actions --------------------------------------------------------------------
  async function act(payload, okMessage) {
    if (busy) return;
    busy = true;
    setStatus('Saving…');
    try {
      const res = await api('/owner/action', payload);
      busy = false;
      await refresh();
      const msg = typeof okMessage === 'function' ? okMessage(res) : (okMessage || 'Done.');
      setStatus(msg);
      toast(msg);
    } catch (e) {
      busy = false;
      if (e && (e.status === 401 || e.code === 'owner-required')) {
        auth().setOwnerToken(null);
        showLogin('Your owner session is missing or expired. Enter the owner key again.');
        return;
      }
      setStatus((e && e.message) || 'Action failed.', true);
      toast((e && e.message) || 'Action failed.');
      refresh();
    }
  }

  function give(username, amount) {
    if (!(amount >= 1)) { setStatus('Enter a whole number of credits (1 or more).', true); return; }
    act({ action: 'grant', username: username, amount: amount }, 'Gave ' + amount + ' credit' + (amount === 1 ? '' : 's') + ' to @' + username + '.');
  }
  function take(username, amount) {
    if (!(amount >= 1)) { setStatus('Enter a whole number of credits (1 or more).', true); return; }
    act({ action: 'take', username: username, amount: amount }, 'Took ' + amount + ' credit' + (amount === 1 ? '' : 's') + ' from @' + username + "'s available credits.");
  }
  function setDaily(acc) {
    const raw = global.prompt('Daily credits for @' + acc.username + ' (0 – 10000):', String(acc.daily));
    if (raw === null) return;
    const n = Number(String(raw).trim());
    if (!Number.isInteger(n) || n < 0 || n > 10000) { setStatus('Daily credits must be a whole number between 0 and 10000.', true); return; }
    act({ action: 'setDaily', username: acc.username, value: n }, '@' + acc.username + ' now gets ' + n + ' credit' + (n === 1 ? '' : 's') + ' per day (refills at midnight).');
  }
  function resetToday(acc) {
    act({ action: 'resetToday', username: acc.username }, '@' + acc.username + "'s used credits for today were reset to 0.");
  }
  function deleteAccount(acc) {
    const label = (acc.displayName || acc.username) + ' (@' + acc.username + ')';
    const msg = 'Delete account ' + label + '?\n\nThis permanently removes the account, its ' + acc.projectCount + ' saved project(s), every game it published, its AI credits and its sessions. This cannot be undone.';
    if (!global.confirm(msg)) return;
    act({ action: 'deleteAccount', username: acc.username }, res => 'Deleted ' + label + ' — ' + ((res.deleted && res.deleted.games) || 0) + ' game(s) and ' + ((res.deleted && res.deleted.projects) || 0) + ' saved project(s) removed.');
  }
  function deleteGame(game) {
    const msg = 'Delete the published game "' + game.title + '"?\n\nIts public link /play.html?id=' + game.slug + ' will stop working. This cannot be undone.';
    if (!global.confirm(msg)) return;
    act({ action: 'deleteGame', slug: game.slug }, 'Deleted game "' + game.title + '".');
  }

  // ---- rendering ---------------------------------------------------------------------
  function renderMeta(meta, counts) {
    const box = $('owner-meta');
    box.textContent = '';
    const pill = (cls, ...kids) => el('div', { class: 'owner-pill ' + cls }, ...kids);
    box.appendChild(pill(meta.ai ? 'ok' : 'warn', el('span', { class: 'dot' }), meta.ai ? 'AI server ready' : 'AI not configured'));
    box.appendChild(pill('', el('strong', null, 'Signed in as owner'), ' @' + (ownerToken() && ownerToken().username || meta.ownerUsername)));
    if (overview && overview.global) {
      box.appendChild(pill('', el('strong', null, fmtNum(overview.global.used) + ' / ' + fmtNum(overview.global.cap)), ' AI games today (cap)'));
      box.appendChild(pill('', el('strong', null, fmtNum(overview.global.total)), ' AI games all-time'));
    }
    box.appendChild(pill('', el('strong', null, String(counts.accounts)), ' account' + (counts.accounts === 1 ? '' : 's')));
    box.appendChild(pill('', 'Default daily: ', el('strong', null, String(meta.dailyCredits))));
    if (meta.today) box.appendChild(pill('', 'Day ', el('strong', null, meta.today)));
  }

  function renderAccounts(accounts) {
    const box = $('owner-accounts');
    box.textContent = '';
    if (!accounts.length) {
      box.appendChild(el('div', { class: 'owner-empty muted' }, 'No accounts yet.'));
      return;
    }
    accounts.forEach(acc => {
      const isOwner = acc.role === 'owner' || acc.unlimited;
      const card = el('div', { class: 'acc-card' + (isOwner ? ' is-owner' : ''), 'data-username': acc.username });
      const initial = (acc.displayName || acc.username || '?').trim().charAt(0).toUpperCase() || '?';
      const creditsLeft = isOwner ? Infinity : Number(acc.remaining) || 0;

      // head row
      const head = el('div', { class: 'acc-head' },
        el('div', { class: 'acc-avatar' + (isOwner ? ' owner' : ''), 'aria-hidden': 'true' }, initial),
        el('div', { class: 'acc-info' },
          el('div', { class: 'acc-name' },
            el('span', { class: 'acc-display' }, acc.displayName || acc.username),
            el('span', { class: 'role-badge' + (isOwner ? ' owner' : '') }, isOwner ? '👑 Owner' : 'Maker'),
            el('span', { class: 'acc-user' }, '@' + acc.username)
          ),
          el('div', { class: 'acc-sub muted small' },
            (acc.createdAt ? 'Joined ' + fmtDate(acc.createdAt) + ' · ' : '') +
            acc.projectCount + ' saved project' + (acc.projectCount === 1 ? '' : 's') + ' · ' +
            (isOwner ? fmtNum(acc.usedTotal) + ' AI games generated' : fmtNum(acc.usedTotal) + ' AI games used all-time · last one ' + fmtAgo(acc.lastAt))
          )
        ),
        el('div', { class: 'acc-credits ' + (isOwner ? 'unlimited' : (creditsLeft > 3 ? 'good' : (creditsLeft > 0 ? 'low' : 'zero'))) },
          el('span', { class: 'acc-credits-num' }, isOwner ? '∞' : fmtNum(creditsLeft)),
          el('small', null, isOwner ? 'unlimited' : 'credit' + (creditsLeft === 1 ? '' : 's') + ' left today')
        )
      );
      card.appendChild(head);

      if (isOwner) {
        card.appendChild(el('div', { class: 'acc-owner-note muted small' }, 'The owner account has unlimited AI credits and cannot be limited or deleted. Credit actions are disabled for it.'));
        box.appendChild(card);
        return;
      }

      // stats row
      const bonus = Number(acc.bonus) || 0;
      const stats = el('div', { class: 'acc-stats' },
        el('span', { class: 'stat' }, el('b', null, fmtNum(acc.daily)), ' daily allowance'),
        el('span', { class: 'stat' }, el('b', null, fmtNum(acc.usedToday !== undefined ? acc.usedToday : acc.used)), ' used today'),
        el('span', { class: 'stat' + (bonus > 0 ? ' plus' : (bonus < 0 ? ' minus' : '')) }, el('b', null, (bonus > 0 ? '+' : '') + fmtNum(bonus)), ' bonus'),
        el('span', { class: 'stat' }, el('b', null, fmtNum(acc.remaining)), ' left today')
      );
      card.appendChild(stats);

      // action row 1: quick credits
      const customIn = el('input', {
        class: 'acc-amount', type: 'number', min: '1', max: '5000', step: '1', value: '1',
        'aria-label': 'Credit amount for @' + acc.username
      });
      const quick = (label, cls, fn, title) => el('button', {
        class: 'mini ' + cls, type: 'button', title: title, 'data-act': cls, onclick: fn
      }, label);
      const actions = el('div', { class: 'acc-actions' },
        el('div', { class: 'acc-act-group' },
          el('span', { class: 'acc-act-label' }, 'Credits'),
          quick('−5', 'take', () => take(acc.username, 5), 'Take 5 credits'),
          quick('−1', 'take', () => take(acc.username, 1), 'Take 1 credit'),
          quick('+1', 'give', () => give(acc.username, 1), 'Give 1 credit'),
          quick('+5', 'give', () => give(acc.username, 5), 'Give 5 credits')
        ),
        el('div', { class: 'acc-act-group' },
          customIn,
          el('button', { class: 'mini give', type: 'button', 'data-act': 'custom-give', onclick: () => give(acc.username, Math.floor(Number(customIn.value))) }, 'Give'),
          el('button', { class: 'mini take', type: 'button', 'data-act': 'custom-take', onclick: () => take(acc.username, Math.floor(Number(customIn.value))) }, 'Take')
        ),
        el('div', { class: 'acc-act-group acc-act-manage' },
          el('button', { class: 'mini ghost', type: 'button', 'data-act': 'set-daily', onclick: () => setDaily(acc) }, 'Set daily…'),
          el('button', { class: 'mini ghost', type: 'button', 'data-act': 'reset-today', onclick: () => resetToday(acc) }, 'Reset today'),
          el('button', { class: 'mini danger', type: 'button', 'data-act': 'delete-account', onclick: () => deleteAccount(acc) }, '🗑 Delete account')
        )
      );
      card.appendChild(actions);
      box.appendChild(card);
    });
  }

  function renderGames(games) {
    const box = $('owner-games');
    box.textContent = '';
    if (!games.length) {
      box.appendChild(el('div', { class: 'owner-empty muted' }, 'No published games yet.'));
      return;
    }
    games.forEach(game => {
      const row = el('div', { class: 'game-row', 'data-slug': game.slug },
        el('div', { class: 'game-info' },
          el('div', { class: 'game-title' }, '🎮 ' + game.title),
          el('div', { class: 'muted small' },
            'by ' + (game.author || 'Anonymous') + (game.owner ? ' (@' + game.owner + ')' : '') +
            ' · /play.html?id=' + game.slug +
            (game.updatedAt ? ' · edited ' + fmtDate(game.updatedAt) : '')
          )
        ),
        el('div', { class: 'game-actions' },
          el('a', { class: 'mini ghost', href: 'play.html?id=' + encodeURIComponent(game.slug), target: '_blank', rel: 'noopener' }, 'Open'),
          el('button', { class: 'mini danger', type: 'button', 'data-act': 'delete-game', onclick: () => deleteGame(game) }, '🗑 Delete game')
        )
      );
      box.appendChild(row);
    });
  }

  function render() {
    if (!overview) return;
    const meta = Object.assign({ ai: false, dailyCredits: 0 }, overview.meta || {});
    const accounts = Array.isArray(overview.accounts) ? overview.accounts : [];
    const games = Array.isArray(overview.games) ? overview.games : [];
    const notices = [];
    if (!meta.ai) notices.push('The AI is not configured on the server yet — add aiKey, aiBase and models to server/keys.json and restart it. The rest of the panel works.');
    if (meta.listError) notices.push('The shared data store could not be reached (' + meta.listError + '). Credit actions still work for accounts the server already knows.');
    banner(notices.join(' '), meta.ai ? 'warn' : 'error');
    renderMeta(meta, { accounts: accounts.length, games: games.length });
    renderAccounts(accounts);
    renderGames(games);
  }

  // ---- init --------------------------------------------------------------------------
  function init() {
    $('owner-login-form').addEventListener('submit', login);
    $('owner-refresh').addEventListener('click', refresh);
    $('owner-signout').addEventListener('click', signOut);
    if (ownerToken()) { showDash(); refresh(); }
    else showLogin('');
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})(window);
