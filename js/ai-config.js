/* Crash Engine — AI settings used by the browser.
 * The AI key is NOT here: it lives on the server (see server/keys.example.json).
 * The widget talks to the server under /api. On a pure static host (GitHub
 * Pages) there is no local /api, so the hosted Crash Engine API is used
 * instead — the browser still holds no keys and no provider details.
 * Override for testing with localStorage.setItem('crash.aiApiBase', 'http://...')
 */
(function () {
  var host = '';
  try { host = String(location.hostname || ''); } catch (e) { host = ''; }
  var isPages = /\.github\.io$/i.test(host);
  var apiBase = '/api';
  try {
    var saved = localStorage.getItem('crash.aiApiBase');
    if (saved) apiBase = saved;
    else if (isPages) apiBase = 'https://crash-engine-production.up.railway.app/api';
  } catch (e) {
    if (isPages) apiBase = 'https://crash-engine-production.up.railway.app/api';
  }
  window.CRASH_AI_CONFIG = {
    enabled: true,
    apiBase: apiBase,
    // Longest prompt the server accepts (the server may enforce a lower value).
    limits: {
      maxPromptChars: 500
    }
  };
})();
