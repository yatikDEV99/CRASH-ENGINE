/* Crash Engine — AI settings used by the browser.
 * The AI key is NOT here: it lives on the server (see server/keys.example.json).
 * The widget talks to the server on the same origin under /api.
 */
window.CRASH_AI_CONFIG = {
  enabled: true,
  // Same-origin API prefix served by server/server.js. On plain static hosting
  // there is no /api, so the AI widget shows "server not connected".
  apiBase: '/api',
  // Longest prompt the server accepts (the server may enforce a lower value).
  limits: {
    maxPromptChars: 500
  }
};
