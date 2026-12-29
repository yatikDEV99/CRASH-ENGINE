# Crash Engine

A Scratch-style 2D block-coding studio: snap blocks together, run your game on the stage, publish it with one click, and now build whole games from a sentence with the **AI builder**. Four pages, zero build step:

| Page | What it does |
| --- | --- |
| `index.html` | Home + **Community games** gallery (search, play, remix). |
| `editor.html` | The block editor: searchable palette, workspace, stage, sprites, Painter, Asset Store, publishing, AI widget. |
| `play.html?id=<slug>` | Full-screen player for a published game (`?embed=1` for iframes). |
| `owner.html` | **Owner panel** (served by the included Node server): every account, AI credits, published games. |

---

## Two ways to run it

### 1. Full mode — with the Crash Engine server (recommended)

```bash
node server/server.js          # needs Node 18+ (no npm install; zero dependencies)
# → http://127.0.0.1:8787/editor.html
# → http://127.0.0.1:8787/owner.html   (owner panel)
```

The server does three jobs:

* serves every page in this folder (it **never** serves `server/`, dotfiles or `keys.json`);
* holds the AI provider key, the block compiler and the daily credit ledger — the browser only talks to `/api/*`;
* runs the owner panel with real server-side checks.

Server configuration lives in **`server/keys.json`** (copy `server/keys.example.json`, fill in real values, keep it private):

| Key | Meaning |
| --- | --- |
| `aiKey`, `aiBase`, `aiAuthHeader`, `models` | Your AI provider endpoint, key, auth header name and model list (tried in order). |
| `ownerKey` | Long random secret that unlocks `/owner.html`. It is **not** the `yatik_anand` password. |
| `tokenSecret` | Random string used to sign session tokens. Keep it stable so sessions survive restarts. |
| `ownerUsername` | Which account gets unlimited credits and the owner role (default `yatik_anand`). |
| `port`, `host` | Default `8787` on `127.0.0.1` (localhost only). |
| `storeBase`, `namespace` | Shared JSON store for accounts, projects and published games (same as `js/config.js`). |
| `dailyCredits` | Credits per player per day (default **10**). |
| `globalDailyCap` | Total AI games all players may generate per day (default **300**). The owner is not counted. |
| `maxPromptChars` | Prompt length limit (default 500). |
| `cooldownMs` | Minimum gap between two player generations (default 2500). |
| `maxOutputTokens`, `projectInputMaxChars`, `requestTimeoutMs`, `totalBudgetMs` | AI call limits (output cap, how much of the current game is sent with a change request — default **24000** compact characters; bigger games are refused with “no credit used” instead of being cut in half — per-try timeout, total budget across models). |

Environment overrides (useful on a host): `CRASH_AI_KEY`, `CRASH_OWNER_KEY`, `CRASH_TOKEN_SECRET`, `CRASH_PORT`, `CRASH_HOST`, `CRASH_AI_API_BASE`, `CRASH_AI_AUTH_HEADER`, `CRASH_AI_MODELS`, `CRASH_OWNER_USERNAME`, `CRASH_STORE_BASE`, `CRASH_NAMESPACE`, `CRASH_DATA_DIR`, `CRASH_KEYS_FILE`, `CRASH_LOG_PROMPTS=1`. When every required value is set by the environment the server runs **without** `server/keys.json` at all (that is how the Railway deployment works).

`server/keys.json` and `server/data/` are git-ignored. **Never** upload the `server/` folder to a static host.

#### Running on Railway (live deployment)

The project is deployed on Railway as project **crash-engine** → service **crash-engine** → environment **production**, with the public domain **https://crash-engine-production.up.railway.app** (`/editor.html`, `/owner.html`).

* **Image:** `Dockerfile` (`node:20-alpine`) copies the pages, `css/`, `assets/`, `js/` and `server/server.js`, exposes port 8080 and runs `node server/server.js`. `.dockerignore` keeps `server/keys.json`, `server/data/` and docs out of the image.
* **Runtime config:** every secret and setting is a Railway variable on the service — `CRASH_AI_KEY`, `CRASH_AI_API_BASE`, `CRASH_AI_AUTH_HEADER`, `CRASH_AI_MODELS`, `CRASH_OWNER_KEY`, `CRASH_OWNER_USERNAME`, `CRASH_TOKEN_SECRET`, `CRASH_STORE_BASE`, `CRASH_NAMESPACE`, `CRASH_HOST=0.0.0.0`, `CRASH_DATA_DIR=/data`. Nothing secret is baked into the image.
* **Persistence:** volume `crash-engine-volume` is mounted at `/data`, so `ledger.json` survives restarts and redeploys.
* **Health check:** `railway.toml` sets the builder to `DOCKERFILE`, the start command to `node server/server.js` and the health check to `/api/health`.
* **Upload exclusions:** `.railwayignore` keeps `server/keys.json`, `server/data/` and `crash-engine-upload/` out of `railway up` uploads.

Redeploy after changing any file (from this folder):

```powershell
railway login                 # once per machine; opens the browser or use --browserless
railway link                  # once per folder: choose crash-engine / production / crash-engine
railway up --ci               # build the image, deploy and stream build logs
```

Change a secret or setting without touching files:

```powershell
railway variable set CRASH_OWNER_KEY --stdin --service crash-engine   # paste value, then Ctrl+Z + Enter on Windows
railway redeploy --service crash-engine
```

Useful checks: `railway status --json`, `railway deployment list --json`, `railway logs --service crash-engine`, `railway domain list --service crash-engine`, `railway volume list --json`. The Railway CLI (`@railway/cli`) is installed globally; on Windows PowerShell where `npm.ps1` is blocked, run `& "$env:APPDATA\npm\railway.cmd"` instead of bare `railway`.

**Do not** add `Dockerfile`, `.dockerignore`, `.railwayignore`, `railway.toml` or `server/` to the static `crash-engine-upload` folder — that folder stays a pure static mirror for GitHub Pages.

### 2. Static mode — GitHub Pages / any static host

Upload every file **except** `server/`, `.gitignore` and `.nojekyll` (keep `.nojekyll` actually if you use GitHub Pages). Accounts, project sync, publishing, the Painter, Asset Store, starter games and the **AI builder** all work (the browser talks to the shared JSON store directly, and on `*.github.io` pages the AI widget calls the hosted Crash Engine API listed on the `corsOrigins` allow-list — see below). The owner panel (`owner.html`) still needs the server, so in static mode it cannot sign in.

* AI from a static page: `js/ai-config.js` automatically points `apiBase` at `https://crash-engine-production.up.railway.app/api` when the page is served from `*.github.io` (override with `localStorage.setItem('crash.aiApiBase', '...')`). The server sends CORS headers only to origins in `corsOrigins` (default `https://yatikdev99.github.io,https://*.github.io`).
* Sign in (or sign up) once on the static site: the account lives in the shared store and the browser also receives a server session token, which is what the AI builder spends credits against. If you were already signed in before the site was switched to the hosted API, sign out and in again once.
* Nothing else changes: if the hosted API is unreachable the credits chip shows `⚡ offline` and the rest of the editor keeps working.

If you host the server yourself, put the same files behind `node server/server.js` and share that address instead.

---

## JavaScript view (MakeCode-Arcade style)

The code area has three tabs: **Blocks**, **JavaScript** and **🎬 Animation**. The JavaScript tab shows the selected sprite's scripts as real, editable JavaScript; press **Apply to Blocks** (or `Ctrl/⌘ + Enter`) and it is compiled back into normal blocks - blocks stay the source of truth and the game runs on the same runtime. Switching back to **Blocks** applies pending edits automatically. Mistakes are reported with the exact line and column, the line is highlighted in the editor, and you cannot run or save until the mistake is fixed (or you choose to discard the edits).

```js
whenFlagClicked(() => {
  score = 0;
  listClear("items");
  forever(() => {
    if (keyPressed("right arrow")) moveSteps(6);
    if (touching("edge")) bounceOffEdges();
  });
});

whenKeyPressed("space", () => {
  listAdd("items", pickRandom(1, 6));
  score += 1;
  playNote(60, 0.2);
});
```

* **Events** are top-level calls with a code body: `whenFlagClicked`, `whenKeyPressed("space", ...)`, `whenClicked`, `whenIReceive("go", ...)`, `whenBackdropSwitches("night", ...)`, `whenStartAsClone`, `whenTouching("Enemy", ...)`.
* **Statements**: `moveSteps(10)`, `say("Hi")`, `turnRight(15)`, `setGravity(0)`, `playNote(60, 0.5)`, `penDown()`, `stamp()` ... every block is a camelCase function. A variable, list or message you mention is created automatically.
* **Control**: `if / else if / else`, `while (cond) { ... }`, `repeat(10, () => { ... })`, `forever(() => { ... })`, `waitUntil(() => cond)`, `repeatUntil(() => cond, () => { ... })`.
* **Variables**: `score = 0; score += 1; score -= 2; score++; let lives = 3;` - or `setVar("high score", 0)` / `changeVar("high score", 1)` / `getVar("high score")` for names with spaces.
* **Lists** take the list name first: `listAdd("items", value)`, `listDelete("items", 3)`, `listInsert("items", value, 2)`, `listSetItem("items", 1, value)`, `listClear("items")`, `listItem("items", 1)`, `listLength("items")`, `listContains("items", value)`, `listIndexOf("items", value)`.
* **Operators** are normal infix: `+ - * / % ** < <= > >= == != && || !`, plus reporter functions such as `join`, `letterOf`, `lengthOf`, `contains`, `pickRandom`, `round`, `mathOp("sqrt", 9)` and the Maker helpers (`minOf`, `maxOf`, `randomDecimal`, `trim`, `substring`, `startsWith`, `endsWith`, `indexOfText`, ...).
* **Text**: `showText("Hello!", 0, 80)`, `showTextFor("Ready?", 0, 0, 2)`, `clearText()`, `repeatText("ha", 3)`, `reverseText("abc")`, `capitalizeText("hello world")`, `countText("a", "banana")`, `numberFrom("42")`, `wordOf(2, "hello world")`.
* **Animation**: `playAnimation("walk", "loop")` (mode `"auto"`, `"loop"` or `"once"`), `stopAnimation()`, and the hat `whenAnimationFinishes(() => { ... })`. The animation name is resolved against your project's animations; passing a new name creates a placeholder animation you can edit in the 🎬 Animation tab.
* `//` and `/* ... */` comments are allowed; `Tab` inserts two spaces and `Enter` keeps indentation.
* This is a friendly subset, not the whole language: custom `function`s, `for` loops, `do...while`, classes, template strings, arrays, indexing with `[ ]` and `.push()` are rejected with a clear message pointing at the exact line - use the block functions above instead.

Run its tests:

```bash
node server/test-js-code.js
```

### New blocks since v2

* **Lists** category: add, delete, insert, replace item, clear, item, length, contains, index of, plus **Make a List** in the palette. Lists live in the project JSON as `lists: [{ id, name, items }]` and the runtime starts each run from the project's copy (normally empty until your code adds to it).
* **Looks**: go to front layer, go to back layer.
* **Sound**: play note (pitch) for (secs), set volume to (%).
* **Events**: when backdrop switches to (backdrop) hat.
* **Operators**: `^` (power).
* **Pen**: stamp.
* **Arcade**: bounce off edges (keep speed).
* **Maker**: min, max, random decimal, trim, substring, starts with, ends with, index of, plus new math functions asin, acos, atan, exp and 10^.
* **🔤 Text** category: `show text %TEXT at x %X y %Y`, `show text … for %SECS seconds`, `clear all stage text`, and text helpers — `repeat text %TEXT %TIMES times`, `reverse text %TEXT`, `capitalize text %TEXT`, `count %PART in %TEXT`, `number from %TEXT`, `word %N of %TEXT`. Stage text is big, white with a dark outline, wrapped and centered at stage coordinates (x right, y up); it is cleared by `clear all stage text`, by ⏹ stop, or when its timer runs out.
* **🎞️ Animation** category: `play animation [ANIM] [MODE]` (mode `as set`, `loop`, `once`), `stop animation`, and the hat `when animation finishes`. Animations are frame-by-frame like MakeCode Arcade — each frame is an emoji or a painted image from your project — and are stored in the project as `animations: [{ id, name, fps, loop, frames }]` (fps 1–60, up to 48 frames, up to 40 in the editor / 20 from the AI).

### Speed, Turbo, debugger & 24 more blocks

* **Stage speed (⚙ next to the stage).** Pick 15 / 30 / 60 / 120 / 144 FPS, type any custom 10–240 FPS, or choose **⚡ Turbo**. The value is saved as `stage.fps` inside the project (`60` is normal; `0` = Turbo) and also applies in My Projects and published games. When a cap is lower than the screen refresh the runtime skips frames to hit the target; Turbo keeps running extra logic steps inside an ~8 ms budget on every screen frame (max 12 substeps, physics time stays real).
* **⚡ Turbo badge + 📊 live debugger.** In Turbo the stage shows a `⚡ Turbo` badge and the settings button turns into ⚡. The debugger overlay (also auto-opened with `?debug=1` in the editor URL) shows target mode, measured real FPS, logic steps/s, live threads, clones, sprite instances and run status, refreshed four times a second.
* **Control — `run without screen refresh`** (`warp` in the AI language, `runWithoutScreenRefresh(() => { ... })` in JavaScript view): runs the whole C-block inside one screen refresh, so loops finish instantly instead of one step per frame. Real waits inside are still respected, and a 200,000-iteration safety yield keeps huge loops from freezing the tab.
* **Sensing**: `ask %QUESTION and wait` (uses a prompt dialog), `answer` reporter, `current [TYPE]` reporter with year / month / date / day of week / hour / minute / second / days since 2000, `frames per second` and `frame time (ms)` reporters.
* **Looks**: `go forward %NUM layers`, `go backward %NUM layers`, and reporters `costume number`, `costume name`, `backdrop number`, `backdrop name`.
* **Sound**: `change volume by %DELTA`, `volume %` reporter.
* **Pen**: `set pen color to %COLOR` with any hex / named colour from a text reporter, `change pen size by %DELTA`, `set pen transparency to %VALUE %`, `change pen transparency by %VALUE %` (0 = solid, 100 = invisible).
* **Animation**: `animation playing?` boolean and `current animation frame` reporter (1-based, 0 when stopped).
* **Variables / Lists**: `show variable`, `hide variable`, `show list`, `hide list` paint live monitors on the stage; monitors are stored in `project.stage.monitors` and drawn top-left (lists show up to 8 rows plus a "… more" line).
* AI builder and JavaScript view understand every one of these blocks (aliases `warp`, `ask`, `answer`, `current`, `fps`, `frametime`, `goforward`, `gobackward`, `costumenumber`, `costumename`, `backdropnumber`, `backdropname`, `changevolume`, `volume`, `setpenhex`, `changepensize`, `settransparency`, `changetransparency`, `isplaying`, `frame`, `showvar`, `hidevar`, `showlist`, `hidelist`; optional top-level `fps` in AI JSON).

### Speed control, hit-stop, clone limits, pen RGB & list power tools

* **Runtime speed control**: `set stage speed to %FPS FPS (0 = Turbo)` switches FPS/Turbo from inside a script (`setStageSpeed` in JS view, `setfps` in AI JSON); the debugger badge updates immediately.
* **Hit-stop freeze**: `freeze everything for %SECS seconds` pauses physics, scripts and animations for a short moment — perfect for punchy impacts, explosions and boss hits (`freezeEverything` / `freeze`). `frozen?` (boolean) reports whether the freeze is active. Waits simply continue afterwards and timers keep real time.
* **Clone tools**: `set clone limit to %N` (runtime range 1–1000, default 300; a project may also start with `stage.cloneLimit`) and the `number of clones` reporter; the debugger shows clones as `active / limit`.
* **Motion & looks**: `point towards x: %X y: %Y` aims at any point (e.g. the mouse), and the `size %` reporter reads the sprite's current size.
* **Pen colour tools**: `set pen color to R %R G %G B %B` (0–255 channels) and `change pen hue by %DEG degrees` (rotates the current pen colour around the colour wheel — works from hex, RGB, or named colours like `red`, `gold`, `teal`).
* **List power tools**: `join [LIST] with %SEP` (turns a list into text), `last item of [LIST]`, `sum of [LIST]` (adds all numeric items), `sort [LIST]` (numbers ascending, otherwise case-insensitive text) and `reverse [LIST]`.
* **Live debugger extras**: the 📊 panel now also counts project scripts and blocks (including nested reporters), shows the clone limit, and displays `❄ frozen` during hit-stop.
* All of these work from blocks, the JavaScript view (`setStageSpeed`, `freezeEverything`, `frozen`, `setCloneLimit`, `cloneCount`, `pointTowardsXY`, `size`, `setPenColorRGB`, `changePenHueBy`, `joinList`, `listLast`, `listSum`, `sortList`, `reverseList`) and the AI builder (`setfps`, `freeze`, `frozen`, `clonelimit`, `clonecount`, `pointtowardsxy`, `size`, `setpenrgb`, `changehue`, `joinlist`, `last`, `sum`, `sort`, `reverselist`).

### Palette search, screen fades, tempo & musical waits, split lists, delete all clones

* **🔎 Palette search (editor).** A search box now sits at the top of the block palette. Type to search **every category at once** — results are grouped under coloured category headers and the info line shows how many blocks match. It matches block labels, template text, category names, the JavaScript function name and the AI builder alias, and every word you type must match (so “fade out”, “list sort”, “pen rgb”, “clone count” all narrow down exactly). Press **`/`** in the Blocks tab to jump to the box, **Esc** clears it and returns to browsing, and clicking any category button also clears the search. Drag results into the workspace like normal blocks.
* **Screen fades (Looks):** `fade out over %SECS seconds` and `fade in over %SECS seconds` smoothly fade the whole stage to black and back — blocking animations, so the next block (or next scene) starts exactly when the fade finishes. `fade darkness %` (0–100) reports how dark the overlay currently is. Washes are drawn over sprites, monitors and pen, and reset on 🏁 / stop. JS: `fadeOut(secs)`, `fadeIn(secs)`, `fadeDarkness()`. AI: `["fadeout",0.4]`, `["fadein",0.4]`, `["fade"]`.
* **Tempo & blocking sound waits (Sound):** `set tempo to %BPM BPM` (20–400, default 120; `setTempo` / `["settempo",140]`), `tempo (BPM)` reporter (`tempo()` / `["tempo"]`), `start sound [SOUND] until done` (`startSoundUntilDone` / `["playwait","coin"]`) which waits for the whole preset sound to finish, and `play note %NOTE for %BEATS beats and wait` (`playNoteUntilDone` / `["playnotewait",60,0.5]`). Notes and beat waits follow the tempo — one beat is `60 / BPM` seconds, and the classic `play note for beats` also uses it. Tempo resets to 120 on 🏁.
* **Split text (Lists):** `split %TEXT by %SEP into [LIST]` fills a list from text — `"a,b,c"` by `,` gives three items, an empty separator splits into characters (emoji safe), empty text gives an empty list and a missing separator keeps the whole text. Works with `join`, `sum`, `sort` and the rest of the list tools. JS: `splitToList(text, sep, "list")`. AI: `["split","a,b,c",",","items"]`.
* **Delete all clones (Control):** `delete all clones` removes every clone of every sprite in one block while keeping originals and the running script — ideal for “game over”, level resets and scene changes. JS: `deleteAllClones()`. AI: `["delete_clones"]`.
* All new blocks work in blocks, JavaScript view and the AI builder; the AI system prompt was updated with the new aliases and recipes.

The block language now has **200 blocks** (up from 153 before the speed and toolbox batches).

---

## 🎬 Animation tab (MakeCode-Arcade style)

Open the **🎬 Animation** tab at the top of the code area:

* **＋ New** creates an animation (default `Animation N`, 8 fps, looping, frames `😀 😃 😄`). Pick animations from the dropdown, **✎ Rename** them (blocks that use the animation keep working because they reference its id), or **🗑 Delete** (it warns if blocks still use it).
* **Frames strip** — click a frame to select it, **double-click** (or select and use the frame tools) to replace it. The frame picker offers every emoji plus any image painted with the 🎨 Painter in your project (`asset:<id>`). Add a frame after the selection, duplicate it, delete it, or move it left/right.
* **Settings** — **Speed** in fps (1–60), **Loop forever** (off = play once, then restore the sprite's old costume and fire *when animation finishes*).
* **Preview** — the dark canvas shows the selected frame with its number and fps; **▶ Play / ⏸ Pause** animates it at the chosen speed, and ◀ / ▶ step frame by frame. Playback highlights the active frame in the strip and stops automatically when you leave the tab.
* **In your game** — go back to 🧩 Blocks, add a sprite's `play animation [name] [as set / loop / once]` block (the dropdown lists the animations from this tab) and press 🏁. Animations are per sprite: clones can play different animations, `stop animation` (or a `switch costume` / `next costume` block) restores the original costume, and a `once` animation triggers `when animation finishes`.
* Every frame change updates the stage runtime and is **undoable** (Ctrl+Z / Ctrl+Y) and saved with the project. Animations from the AI builder appear here too, ready to tweak.
* The Animation tab works on the whole project (not one sprite), so the palette is dimmed while it is open; switch back to 🧩 Blocks to drag blocks.

---

## ✨ AI builder widget

Open it with **✨ AI** or the **⚡ credits chip** in the editor top bar.

* **Small, floating, draggable and resizable.** It docks bottom-right as a compact 340px dialog (max height 78vh / 600px) and can be dragged anywhere by its header (position is remembered), minimised to a slim bar, closed, and docked back by double-clicking the header. Drag the **bottom-right corner** to resize it to any size between 264×210 and 760px wide — the size is remembered. The **⤡** button in the header switches to an extra-small 276×240 preset (**⤢** restores your previous size).
* **Always edits the open game.** There is no New game / Tweak mode any more: the widget sends the complete current project (sprites, scripts, variables, lists, broadcasts and animations) with every request, so the AI can see the current blocks and change the game that is open in the editor — “add 5 lives”, “make the hero walk with an animation”, “show the score as big text”. It keeps everything you did not ask to change. A new project starts as an empty template, so describing a whole game there builds it inside that project. If no game is open, the widget says so.
* **Thinking state.** While the server works you see an animated `Thinking…` bubble with a live timer. The prompt box is already free for your next idea.
* **Preview + code.** Each finished change appears as a card with a **🎮 Preview** tab (a live, auto-running mini stage with 🏁 / ⏹ buttons) and a **🧩 Code** tab (the readable updated block program + Copy); the card meta says `… · updated · 1 credit used`. Only one preview runs at a time; it stops when you switch tabs, minimise, close or ask for another change.
* **Credits.** The top-bar chip and the widget header show `⚡ 9/10` for players, `⚡ ∞` for the owner, `⚡ offline` without the server. One credit is spent **only after** a valid game is produced; failed, invalid, quota-blocked, cooling-down or busy answers are free.
* **Daily refill.** Players get 10 credits per day (configurable). Unused credits do not accumulate; the counter refills to the daily allowance at the start of each new day (server local time). The owner account has unlimited credits and does not touch the global cap.
* **Friendly errors.** Out of credits, global daily cap reached, cooldown countdown, too-long prompt, server busy, session expired (re-opens sign-in) and not connected are explained in the chat; your prompt is put back in the box so you never lose it.
* **No provider details in the browser.** The key, endpoint and model list live only on the server. The browser only knows `/api/health`, `/api/ai/quota` and `/api/ai/generate`.

### What "code anything" means

The server sends the AI a complete reference of the Crash Engine block language (`js/ai-code.js` → `manual()`): every block and its alias, arguments, C-block mouths, controls, lists, text, animations, pen, arcade physics, clones, maker blocks, plus recipes and game-design tips. With every request it also sends the current game as compact JSON; the AI answers with the complete updated game JSON:

```json
{"title":"Star Catcher","description":"…","logo":"🐱","backdrop":"night",
 "variables":[{"name":"score","value":0}],"broadcasts":["start"],
 "lists":[{"name":"items","items":["a","b"]}],
 "animations":[{"name":"walk","fps":8,"loop":true,"frames":["🚶","🏃"]}],
 "sprites":[{"name":"Cat","costume":"🐱","x":0,"y":-120,"direction":90,"size":100,"visible":true,
   "scripts":[[["whenflagclicked"],["set","score",0],["forever",[["if",["keypressed","right arrow"],[["changex",8]]]]]]]}]}
```

* A block is `["alias", ...args, ...mouths]`; C-blocks (`if`, `if_else`, `repeat`, `forever`, `repeat_until`) take their inner stacks as extra array arguments after the normal arguments.
* A missing green-flag hat is added automatically; variables and messages used in blocks are created on demand; sprite names in blocks resolve to real sprites.
* Unknown or malformed blocks are skipped with a visible warning instead of breaking the game.
* Limits: 20 sprites, 48 scripts per sprite, 900 blocks, nesting depth 14, 12 lists, 20 animations (48 frames each, fps 1–60), prompts ≤ 500 characters, and compact current-game input ≤ `projectInputMaxChars` (default 24000 characters; a game that is too big for one request is refused with a “no credit used” message rather than truncated).
* Animations in the AI answer are validated and sanitised: frames must be 1–24 character emoji/text (no HTML characters) — `asset:` frame refs from the AI are ignored; an unknown animation name used by a block is auto-created with placeholder frames and a warning.
* Every updated game is a normal Crash Engine project: real, editable blocks; it opens in the editor, runs on the stage, saves to your account and can be published, remixed and changed again.
* The server retries up to 3 times when an answer is malformed (it also repairs common bracket / object-style slips), and retries with a reminder when the model returns an empty game. Nothing is charged unless a usable game is returned.

Run the compiler test suite (97 checks: aliases, manual completeness, text/animation blocks, C-blocks, round-trips, limits, malformed input):

```bash
node server/test-ai-code.js
node server/test-js-code.js
node server/test-runtime-extra.js
```

---

## 👑 Owner panel (`/owner.html`)

Open `http://127.0.0.1:8787/owner.html` and paste the `ownerKey` from `server/keys.json`.

* Lists **every account** (hosted and ledger-known): display name, join date, project count, daily allowance, bonus, used today, credits left, all-time AI games, owner badge.
* Per account: `−5`, `−1`, `+1`, `+5`, custom **Give / Take**, **Set daily…** (0–10000), **Reset today**, **Delete account**.
* **Give** adds bonus credits on top of the daily allowance. **Take** reduces available credits today (recorded as a negative or reduced bonus so it does not come back after a reset).
* **Delete account** removes the account record, all its saved projects, every game it published (also matched through its project index), its legacy usage file and its ledger entry, then writes a tombstone so every token issued to it before deletion is rejected (the browser gets a 401 and is asked to sign in again). The owner account cannot be deleted or limited.
* **Published games** list with Open / Delete (removes the public play link).
* The panel header shows whether AI is configured, today's global AI games vs. the cap, all-time count, account count and the default daily allowance. All actions are authorised **on the server** by an owner token; nothing is trusted from the browser.

The owner key is separate from the `yatik_anand` account password. Signing in to `yatik_anand` in the editor with the password only gives a normal 10/day user session (the password ships in a public file, so it cannot be a secret). To get `⚡ ∞` in the editor on the same browser, sign in to the owner panel as well while `yatik_anand` is the editor's signed-in account: the owner token is then used for the editor too. Signing out of the owner panel removes it.

---

## Credits & quota model (server ledger)

`server/data/ledger.json` (created automatically, never shipped):

```json
{"accounts":{"name":{"daily":10,"bonus":0,"used":0,"day":"2026-12-27","usedTotal":0,"lastAt":0,"ownerUsed":0,"ownerTotal":0,"createdAt":0}},
 "deleted":{"name":1798377818000},
 "global":{"day":"2026-12-27","used":0,"total":0}}
```

* Remaining credits = `daily + bonus − used` (never below 0).
* On the first request of a new day `used` (and `ownerUsed`) resets to 0; the allowance does **not** accumulate.
* `bonus` stays until it is used or changed by the owner. `daily` can be changed per account by the owner.
* Player generations increment `used` and `global.used`; owner generations only count in `ownerUsed` / `ownerTotal`.
* `globalDailyCap` (300) is a server-wide safety limit for players; when it is reached the AI refuses new player generations until the next day and spends no credits. Raising or lowering it is one line in `server/keys.json`.
* Ledger writes are atomic (temp file + rename) and the file is created with owner-only permissions where the OS supports it.

---

## How the AI call works (server only)

1. `POST /api/ai/generate` with the session token, `{kind:"tweak", prompt, project}` — the widget always sends the open project. The server also treats a request as a change whenever a `project` is present; only a legacy `kind:"build"` request with no project at all builds from scratch.
2. The server checks auth, prompt length, quota, the global cap and the cooldown **before** calling the AI.
3. It builds the request: the block-language manual as the system instruction, and the current game as compact JSON plus the requested change as the message. The game JSON is never silently truncated: if it exceeds `projectInputMaxChars` the request is refused (413, `too-big`) before any credit is spent, telling the player to remove a few sprites or scripts first. The AI is told to return the complete updated game, keeping everything the player did not ask to change.
4. It calls the provider endpoint from `aiBase` + `models` in order, with the auth header from `aiAuthHeader`, a per-try timeout and a total budget. It asks for JSON output with a token cap (`maxOutputTokens`, default 1600) and low randomness.
5. The answer is parsed (with tolerant repair), compiled by `js/ai-code.js` and validated (at least one real script). Failures are retried (max 3) and never charged.
6. Only then is one credit recorded and `{project, warnings, blocks, quota}` returned.

The browser receives the compiled project, not the raw AI text. Errors are logged briefly server-side without ever printing keys.

---

## Project layout

```
index.html, editor.html, play.html, owner.html
css/style.css            core site styles
css/ai-widget.css        credits chip + floating AI widget
css/owner.css            owner panel
js/config.js             site name, store endpoint, namespace
js/blocks.js             block definitions
js/runtime.js            game runtime (canvas, physics, clones, pen/RGB colours, sounds, lists, notes, stage text, animations, FPS/Turbo, warp, hit-stop, clone limits, monitors, debugger stats)
js/js-code.js            JavaScript view: blocks <-> JavaScript compiler (window.CrashCode)
js/assets.js             emoji / pixel art library
js/painter.js            pixel-art editor
js/store.js              shared-store client + project sanitising (window.CrashStore)
js/auth.js               accounts, sessions, server tokens, CrashAuth.api()
js/editor.js             block editor, save/sync, publish, help, AI widget hooks
js/gallery.js            community games gallery
js/player.js             play page
js/ai-config.js          API base + prompt limit (no keys)
js/ai-code.js            block-language reference + compiler / decompiler / pretty printer
js/ai-client.js          calls /api/health, /api/ai/quota, /api/ai/generate
js/ai-widget.js          floating AI builder widget (window.CrashAIWidget)
js/owner.js              owner panel logic
js/demo-games.js         starter games
server/server.js         zero-dependency Node server (static + API + ledger + provider call)
server/keys.example.json template for server/keys.json
server/keys.json         YOUR secrets (git-ignored, never ship)
server/data/             ledger + local data (git-ignored)
server/test-ai-code.js   compiler unit tests
server/test-js-code.js   JavaScript view unit tests (blocks <-> JavaScript round-trips)
server/test-runtime-extra.js runtime tests (Turbo/FPS cap, warp, hit-stop, clone limit/delete-all, colour tools, list tools/split, fades, tempo/sound waits, ask/answer, time, layers, pen extras, monitors, animation reporters, JS/AI round-trips)
Dockerfile               Railway image (site + server), secrets come from env at runtime
.dockerignore            keeps secrets/local data/README out of the image
.railwayignore           keeps secrets/local data/static mirror out of railway up
railway.toml             Railway build + deploy + health check config
```

---

## Accounts, saving and publishing

* Accounts: username (3–20 chars, lowercase letters / numbers / `_`), display name, password hashed with PBKDF2-SHA256 (150,000 iterations, random salt) in the browser before it is stored. The shared store keeps `accounts/<username>`, `projects/<username>/<projectId>` and `games/<slug>`.
* Publishing a game writes `games/<slug>` with the project, author, owner and update time; the play link is `play.html?id=<slug>`.
* When the server is running, signing in or signing up also fetches a signed server token (`POST /api/auth/login`) used for AI credits; in static mode that step silently fails and everything else keeps working.
* Projects are saved locally (`localStorage`) on every change and copied to the account when signed in.

### Static hosting (GitHub Pages)

Copy everything except `server/` (and `.gitignore`) into your repository and enable Pages. Notes:

* In static mode the browser reaches the shared JSON store directly (its address is decoded from an encoded string in `js/config.js`); the store namespace is public and unauthenticated, so accounts/publishing are convenience-level only.
* AI generation works from the static site too: `js/ai-config.js` points `apiBase` at the hosted API on `*.github.io` and the server allows those origins via `corsOrigins` (`CRASH_CORS_ORIGINS`, default `https://yatikdev99.github.io,https://*.github.io`). Keys never reach the browser.
* The owner panel (`owner.html`) is still unavailable in static mode.
* If you later host `node server/server.js` somewhere, the same files work unchanged because every page uses relative URLs and `/api`.

---

## Security notes (honest version)

**With the server (`node server/server.js`):**

* The AI key, endpoint and models never reach the browser. Credits, cooldowns, the daily cap, the global cap and owner powers are enforced server-side.
* Session tokens are HMAC-SHA256 signed (`tokenSecret`), carry role and expiry (7 days for users, 30 days for owners); deleted accounts are rejected through tombstones.
* Owner actions require an owner token obtained with the owner key; login attempts are rate-limited per IP; the owner key check is constant-time.
* Static file serving blocks `server/`, dotfiles, encoded traversal and non-GET/HEAD methods; API bodies are size-limited; security headers are sent.
* The shared JSON store itself is public/unauthenticated, so a determined person could still write to store entries directly (published games, account records). Do not store secrets in projects or account records.
* `node server/server.js` binds to `127.0.0.1` by default. If you expose it to the internet (hosting), put it behind HTTPS (reverse proxy) and set a strong `ownerKey` and `tokenSecret`. Railway serves the deployed instance over HTTPS (see “Running on Railway” above); anywhere else, run it locally, on a machine you control, or on any host that runs Node 18+.
* Ledger data is local to the server (`server/data/`): players on another machine who use your server share the same credits. Back it up if credits matter.

**Static mode (no server):**

* There is no secret in the shipped files, and the store is writable by anyone who knows the namespace. Treat accounts as convenience features.
* On `*.github.io` the AI widget calls the hosted API with the user's server session token (CORS allow-list on the server). The AI key still never reaches the browser; credits, cooldown and caps stay server-enforced.

**Always:** never commit `server/keys.json` or `server/data/`, and never upload `server/` to a static host.

---

## Limitations

* The AI writes programs in the block language above, so a game is only as good as the model's answer. If a try fails, nothing is charged and the widget tells you to rephrase or try again.
* Unusual prompts may produce simpler games; prompts are capped at 500 characters and games at 900 blocks.
* Live preview runs one game at a time inside the widget; the full editor stage is the place for serious playtesting.
* Sounds in the preview may be muted until you click inside the page (browser autoplay rules).
* The JavaScript view is a block-friendly subset of JavaScript, not a general-purpose JS engine: there are no user-defined functions, `for` loops, classes, arrays or methods. Unsupported syntax is rejected with a line/column message rather than executed. Edits live in the JavaScript tab until you apply them (or run, save, switch sprite/tab, publish or ask the AI builder - those apply them for you).
* Animation frames are emoji/text (up to 24 characters) or images painted in the project's Painter; font-drawn emoji frames can look slightly different across operating systems. Animations are edited for the whole project in the 🎬 Animation tab; the AI builder can create up to 20 animations with up to 48 frames each.
* The shared store enforces its own request/entry limits (large projects with embedded art may hit them); the editor reports save/publish errors when that happens.
* Scratch is a project of the Scratch Foundation; this project is not affiliated with or endorsed by it.
