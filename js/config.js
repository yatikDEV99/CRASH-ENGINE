/* Crash Engine — site configuration.
 * Change the namespace to something unique to you before publishing.
 */
window.CRASH_CONFIG = {
  siteName: 'Crash Engine',
  version: '1.0.0',
  // MantleDB (https://mantledb.sh) — a hosted JSON store with a plain HTTP API.
  mantleBase: 'https://mantledb.sh',
  // All site data lives under /v2/<namespace>/ :
  //   games/<slug>                    published, playable games (public_read)
  //   accounts/<username>             account record + small project index (public_read)
  //   projects/<username>/<projectId> full saved projects (public_read)
  // See README.md — read the security notes before going live.
  // For testing without touching the real data, override per browser with:
  //   localStorage.setItem('crash.namespaceOverride', 'my-test-namespace')
  namespace: 'crash-engine-games',
  projectFormat: 'crash-engine/1',
  // Where the site lives once published (used for "copy link" / embed snippets).
  // Leave empty to use the current page address (works on any GitHub Pages URL).
  publicUrl: ''
};
