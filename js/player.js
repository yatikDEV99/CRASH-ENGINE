/* Crash Engine — player page (play.html?id=<slug>, ?demo=<id>, &embed=1). */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  const embed = params.get('embed') === '1';
  if (embed) document.body.classList.add('embed');

  function showError(message) {
    $('play-loading').hidden = true;
    $('play-card').hidden = true;
    $('play-error').hidden = false;
    if (message) $('play-error-text').textContent = message;
  }

  function copyToClipboard(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text).then(() => true).catch(() => fallbackCopy(text));
    }
    return Promise.resolve(fallbackCopy(text));
  }
  function fallbackCopy(text) {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch (e) { return false; }
  }

  async function init() {
    const demoId = params.get('demo');
    const slug = params.get('id');
    let project = null;
    let isDemo = false;

    try {
      if (demoId) {
        const demo = (window.DEMO_GAMES || []).find(g => g.id === demoId);
        if (!demo) throw new Error('That starter game does not exist.');
        project = JSON.parse(JSON.stringify(demo));
        isDemo = true;
      } else if (slug) {
        project = await window.CrashStore.getGame(slug);
        if (!project) throw new Error('We could not find that game. It may have been removed, or the link is wrong.');
      } else {
        throw new Error('No game was specified. Pick one from the home page.');
      }
    } catch (e) {
      showError(e && e.message);
      return;
    }

    project = window.CrashStore.normalizeGame(project, project.id || slug || demoId);
    document.title = project.title + ' — Crash Engine';

    // Fill in the info panel (textContent only: published games are untrusted input).
    $('play-title').textContent = project.title || 'Untitled game';
    const logoEl = $('play-logo');
    if (logoEl) {
      logoEl.innerHTML = '';
      const logo = project.logo || '';
      if (logo.indexOf('data:image/') === 0) {
        const img = document.createElement('img');
        img.src = logo; img.alt = '';
        logoEl.appendChild(img);
        logoEl.hidden = false;
        logoEl.classList.add('is-img');
      } else if (logo) {
        logoEl.textContent = logo;
        logoEl.hidden = false;
      }
    }
    $('play-author').textContent = 'by ' + (project.author || 'Anonymous');
    const desc = (project.description || '').trim();
    $('play-desc').textContent = desc || 'No description provided. Press the green flag and see what happens!';
    $('play-desc').hidden = false;
    $('play-badge').textContent = isDemo ? 'Starter game' : 'Community game';

    $('play-loading').hidden = true;
    $('play-card').hidden = false;

    const canvas = $('stage');
    let rt;
    try {
      rt = new window.CrashRuntime(project, canvas);
      window.crashRuntime = rt; // handy for debugging games from the browser console
    } catch (e) {
      console.error(e);
      showError('This game could not be started: ' + (e.message || 'unknown error'));
      return;
    }

    const label = $('stage-label');
    $('btn-flag').addEventListener('click', () => {
      rt._audio();
      rt.greenFlag();
      if (label) label.textContent = 'Running — click ⏹ to stop';
    });
    $('btn-stop').addEventListener('click', () => {
      rt.stopAll();
      if (label) label.textContent = 'Stopped';
    });

    $('play-remix').addEventListener('click', () => {
      try {
        localStorage.setItem('crash.remix', JSON.stringify(project));
        location.href = 'editor.html?remix=1';
      } catch (e) {
        alert('Could not open the editor: ' + e.message);
      }
    });

    const copyBtn = $('play-copy');
    copyBtn.addEventListener('click', async () => {
      const cfg = window.CRASH_CONFIG || {};
      let link;
      if (cfg.publicUrl) {
        link = String(cfg.publicUrl).replace(/\/+$/, '') + '/play.html?' + (isDemo ? 'demo=' + encodeURIComponent(demoId) : 'id=' + encodeURIComponent(slug));
      } else {
        const u = new URL(location.href);
        u.searchParams.delete('embed');
        u.hash = '';
        link = u.href;
      }
      const ok = await copyToClipboard(link);
      copyBtn.textContent = ok ? 'Link copied!' : 'Press Ctrl+C to copy';
      setTimeout(() => { copyBtn.textContent = 'Copy link'; }, 1600);
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
