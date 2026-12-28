/* Crash Engine — home page: community games (shared library) with search + built-in starter games. */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);

  function el(tag, props, ...children) {
    const node = document.createElement(tag);
    if (props) {
      for (const k of Object.keys(props)) {
        const v = props[k];
        if (v === null || v === undefined || v === false) continue;
        if (k === 'class') node.className = v;
        else if (k === 'text') node.textContent = v;
        else if (k === 'style' && typeof v === 'object') Object.assign(node.style, v);
        else if (k.indexOf('on') === 0 && typeof v === 'function') node.addEventListener(k.slice(2), v);
        else node.setAttribute(k, v === true ? '' : v);
      }
    }
    children.forEach(c => {
      if (c === null || c === undefined || c === false) return;
      node.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    });
    return node;
  }

  const DEFAULT_THUMB = 'linear-gradient(135deg,#334155,#1e293b)';

  function backdropCss(id) {
    const b = (window.BACKDROPS || []).find(x => x.id === id);
    return b ? b.css : DEFAULT_THUMB;
  }

  function isAssetRef(v) {
    return typeof v === 'string' && v.indexOf('asset:') === 0 && v.length > 6;
  }

  /** Find an embedded image in the project (data:image/... only). */
  function projectAsset(project, id) {
    const list = (project && Array.isArray(project.assets)) ? project.assets : [];
    const a = list.find(x => x && x.id === id);
    return (a && typeof a.data === 'string' && a.data.indexOf('data:image/') === 0) ? a : null;
  }

  /** A logo is an embedded data:image/... picture or a short emoji — anything else is ignored. */
  function logoOf(project) {
    const v = project && project.logo;
    if (typeof v !== 'string') return null;
    if (v.indexOf('data:image/') === 0) return { type: 'img', src: v };
    const t = v.trim();
    if (t && t.length <= 8 && !/[<>"'&]/.test(t)) return { type: 'emoji', text: t };
    return null;
  }

  function formatDate(ts) {
    if (!ts) return '';
    try {
      const d = new Date(ts);
      const diff = Date.now() - ts;
      if (diff >= 0 && diff < 86400000 && d.getDate() === new Date().getDate()) return 'today';
      if (diff >= 0 && diff < 7 * 86400000) return Math.max(1, Math.round(diff / 86400000)) + 'd ago';
      return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
    } catch (e) { return ''; }
  }

  function remix(project) {
    try {
      localStorage.setItem('crash.remix', JSON.stringify(project));
      location.href = 'editor.html?remix=1';
    } catch (e) {
      alert('Could not open the editor: ' + e.message);
    }
  }

  /** Thumbnail sprite: emoji text, or an <img> when the costume points at an embedded asset. */
  function thumbSprite(project, costume, extraClass) {
    if (isAssetRef(costume)) {
      const asset = projectAsset(project, costume.slice(6));
      if (asset) return el('img', { class: 'thumb-emoji thumb-emoji-img' + (extraClass ? ' ' + extraClass : ''), src: asset.data, alt: '', draggable: 'false' });
      return el('span', { class: 'thumb-emoji' + (extraClass ? ' ' + extraClass : '') }, '🖼');
    }
    return el('span', { class: 'thumb-emoji' + (extraClass ? ' ' + extraClass : '') }, costume || '⭐');
  }

  function logoNode(logo, cls) {
    if (logo.type === 'img') return el('img', { class: cls + ' logo-img', src: logo.src, alt: '', draggable: 'false' });
    return el('span', { class: cls + ' logo-emoji' }, logo.text);
  }

  function makeCard(project, opts) {
    const sprites = (project.sprites || []).filter(s => s.visible !== false);
    const backdrop = project.stage && project.stage.backdrop;
    const thumb = el('div', { class: 'game-thumb' });

    // Background: built-in CSS backdrop, or an embedded backdrop picture.
    const bgAsset = isAssetRef(backdrop) ? projectAsset(project, backdrop.slice(6)) : null;
    if (bgAsset) {
      thumb.classList.add('has-bg-img');
      thumb.appendChild(el('img', { class: 'game-thumb-bg', src: bgAsset.data, alt: '', draggable: 'false' }));
    } else {
      thumb.style.background = backdropCss(backdrop);
    }

    if (sprites[0]) thumb.appendChild(thumbSprite(project, sprites[0].costume, ''));
    if (sprites[1]) thumb.appendChild(thumbSprite(project, sprites[1].costume, 'small'));
    if (!sprites.length) thumb.appendChild(el('span', { class: 'thumb-emoji' }, '🎮'));

    const logo = logoOf(project);
    if (logo) thumb.appendChild(logoNode(logo, 'game-logo'));
    if (opts.demo) thumb.appendChild(el('span', { class: 'badge-official' }, 'Starter'));

    const playHref = opts.demo ? ('play.html?demo=' + encodeURIComponent(project.id)) : ('play.html?id=' + encodeURIComponent(opts.slug));
    const actions = el('div', { class: 'game-actions' },
      el('a', { class: 'btn primary small', href: playHref }, '▶ Play'),
      el('button', { class: 'btn ghost-dark small', type: 'button', onclick: () => remix(project), title: 'Open a copy of this game in the editor' }, '🔁 Remix')
    );

    // Built-in starter games are not published anywhere, so they have no publish date.
    const byLine = opts.demo
      ? 'by Crash Engine · built-in starter'
      : 'by ' + (project.author || 'Anonymous') + (formatDate(project.updatedAt) ? ' · ' + formatDate(project.updatedAt) : '');

    return el('article', { class: 'game-card' },
      thumb,
      el('div', { class: 'game-body' },
        el('div', { class: 'game-title-row' },
          logo ? logoNode(logo, 'game-title-logo') : null,
          el('div', { class: 'game-title' }, project.title || 'Untitled game')
        ),
        el('div', { class: 'game-by' }, byLine),
        el('div', { class: 'game-desc' }, project.description || 'No description yet — press Play to see what it does!'),
        actions
      )
    );
  }

  function renderDemos() {
    const grid = $('demos-grid');
    if (!grid) return;
    grid.innerHTML = '';
    (window.DEMO_GAMES || []).forEach(demo => grid.appendChild(makeCard(demo, { demo: true })));
  }

  // ---- community section + search ------------------------------------------------
  let communityGames = [];   // last loaded list; [] when none / not loaded
  let communityLoaded = false;

  function searchWords() {
    const input = $('games-search');
    const q = input ? input.value : '';
    return { raw: q.trim(), words: q.trim().toLowerCase().split(/\s+/).filter(Boolean) };
  }

  function matches(project, slug, words) {
    if (!words.length) return true;
    const hay = [
      project.title || '', project.author || '', project.description || '',
      slug || '', project.owner || ''
    ].join(' ').toLowerCase();
    return words.every(w => hay.indexOf(w) !== -1);
  }

  function clearSearch() {
    const input = $('games-search');
    if (!input) return;
    input.value = '';
    renderCommunity();
    try { input.focus(); } catch (e) { /* ignore */ }
  }

  function renderCommunity() {
    const grid = $('games-grid');
    const status = $('games-status');
    if (!grid || !communityLoaded) return;
    const { raw, words } = searchWords();
    grid.innerHTML = '';

    if (!communityGames.length) {
      grid.appendChild(el('div', { class: 'empty-state' },
        el('strong', null, 'No community games yet — be the first!'),
        el('span', null, 'Hit “Create a game”, build something fun, then press Publish. Your game will show up right here.'),
        el('a', { class: 'btn primary', href: 'editor.html?new=1' }, 'Create a game')
      ));
      if (status) {
        status.className = 'status-line';
        status.textContent = 'Library: namespace "' + window.CrashStore.namespace() + '" — shared community library.';
      }
      return;
    }

    const shown = communityGames.filter(g => matches(g.project, g.slug, words));
    if (!shown.length) {
      grid.appendChild(el('div', { class: 'empty-state' },
        el('strong', null, 'No games match “' + raw + '”'),
        el('span', null, 'Try a different word — search looks at game titles, authors, descriptions and links.'),
        el('button', { class: 'btn primary small', type: 'button', id: 'games-search-clear', onclick: clearSearch }, 'Clear search')
      ));
    } else {
      shown.forEach(g => grid.appendChild(makeCard(g.project, { slug: g.slug })));
    }
    if (status) {
      status.className = 'status-line';
      if (words.length) {
        status.textContent = shown.length + ' of ' + communityGames.length + ' games match "' + raw + '" — in the shared community library';
      } else {
        status.textContent = communityGames.length + (communityGames.length === 1 ? ' game' : ' games') + ' in the shared community library';
      }
    }
  }

  async function loadCommunity() {
    const grid = $('games-grid');
    const status = $('games-status');
    grid.innerHTML = '';
    status.className = 'status-line';
    status.textContent = 'Loading community games…';
    for (let i = 0; i < 4; i++) grid.appendChild(el('div', { class: 'skeleton' }));

    let games;
    try {
      games = await window.CrashStore.listGames();
    } catch (e) {
      communityLoaded = false;
      grid.innerHTML = '';
      status.textContent = '';
      const box = el('div', { class: 'empty-state' },
        el('strong', null, 'Community games could not be loaded'),
        el('span', null, ((e && e.message) || 'Network error') + ' — starter games below still work!')
      );
      const retry = el('button', { class: 'btn primary small', type: 'button', onclick: loadCommunity, style: { marginTop: '16px' } }, 'Try again');
      box.appendChild(retry);
      grid.appendChild(box);
      return;
    }

    communityGames = games;
    communityLoaded = true;
    renderCommunity();
  }

  function init() {
    renderDemos();
    const input = $('games-search');
    if (input) {
      input.addEventListener('input', renderCommunity);
      input.addEventListener('keydown', e => {
        if (e.key === 'Escape' && input.value) { e.stopPropagation(); clearSearch(); }
      });
    }
    const refresh = $('btn-refresh');
    if (refresh) refresh.addEventListener('click', loadCommunity);
    loadCommunity();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
