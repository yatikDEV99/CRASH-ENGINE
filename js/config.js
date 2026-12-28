/* Crash Engine — site configuration.
 * Change the namespace to something unique to you before publishing.
 * The store endpoint below is the hosted JSON storage used for accounts, projects and published games.
 */
(function () {
  // Decoded at load time so the hosting provider is not named in plain text
  // anywhere in the site files. (In static hosting mode browsers still connect
  // to it directly — see README → Static hosting.)
  let storeBase = '';
  try { storeBase = atob('aHR0cHM6Ly9tYW50bGVkYi5zaA=='); } catch (e) { storeBase = ''; }
  window.CRASH_CONFIG = {
    siteName: 'Crash Engine',
    version: '1.0.0',
    storeBase: storeBase,
  // Site data lives under /v2/<namespace>/ :
  //   games/<slug>                    published, playable games (public)
  //   accounts/<username>             account record + small project index (public)
  //   projects/<username>/<projectId> full saved projects (public)
  // For testing without touching the real data, override per browser with:
  //   localStorage.setItem('crash.namespaceOverride', 'my-test-namespace')
  namespace: 'crash-engine-games',
  projectFormat: 'crash-engine/1',
  // Where the site lives once published (used for "copy link" / embed snippets).
  // Leave empty to use the current page address (works on any GitHub Pages URL).
    publicUrl: ''
  };
})();
