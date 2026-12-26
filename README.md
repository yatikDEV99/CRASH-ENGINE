# 💥 Crash Engine

A Scratch-style block-coding studio that runs entirely in the browser. Snap blocks together, run your game on the stage, publish it in one click, and remix anything the community shares. No build step, no dependencies, no backend of your own — just static files plus [MantleDB](https://mantledb.sh) as a hosted JSON store.

![Logo](assets/logo-256.png)

## What you can do

- **Build with blocks** — Motion, Looks, Sound, Events, Control, Sensing, Operators, Variables, Pen, 🕹️ **Arcade** and 🛠️ **Maker**. Drag blocks from the palette, drop reporters into inputs, nest loops and conditions.
- **🕹️ Arcade blocks (MakeCode-Arcade style)** — gravity, jump power, jump, velocity x/y, on ground?, ground level, lives, out of lives?, shake screen, flash screen, `when touching [sprite/edge/mouse]`, and clones (`create clone of`, `when I start as a clone`, `delete this clone`). **Gravity is on by default (1) for every sprite** so sprites fall and land on the ground line at y = -140 and `jump` works straight away. For top-down or Scratch-style games, put `set gravity to 0` at the top of the script (the classic starter games do this).
- **🛠️ Maker blocks, sorted easy → pro** — the palette shows 🟢 Easy / 🟡 Medium / 🔴 Pro headings:
  - Easy: ease glide to x/y, wait until key pressed, chance of %, uppercase, lowercase, clamp, point towards, is between
  - Medium: round to decimal places, replace text, save value in slot, value in slot, math functions (sqrt, abs, floor, ceiling, log, ln, sin, cos, tan)
  - Pro: text matches regex pattern, lerp, bitwise ops (AND/OR/XOR/shift), random id
- **🎨 Painter** — draw your own pixel art: pencil, eraser, fill bucket, line, rectangle, ellipse, color picker, 32 colors + custom color, brush sizes 1/2/4/8, mirror mode, undo, clear. Sprites are 32×32, backdrops 480×360, game logos 64×64. Open it with 🎨 on a sprite card, the 🎨 backdrop button, or from the Asset Store / publish dialog.
- **🛍️ Asset Store** — **313 built-in assets**: 259 emoji sprites, 24 hand-made pixel-art SVGs (slime, coin, bomb, knight, ship, ghost…) and 30 SVG scene backdrops, with tabs and search. Click **＋ Add sprite**, the 🛍️ backdrop button, or **🛍️ Pick icon** in the publish dialog. Picked assets are copied into the project, so games stay self-contained.
- **Sprites & stage** — multiple sprites with emoji or embedded image costumes, built-in or embedded image backdrops, x/y/direction/size/visible controls, sound effects, fullscreen stage.
- **🏷️ Game logo at publish** — pick an emoji, a pixel icon, or paint a logo; it shows on the Community games card and on the play page.
- **🔎 Community game search** — the Community games section has a search box (title, author, description, slug) with a live "N of M games" count.
- **Extras beyond Scratch** — one-click publish, one-click remix, undo/redo for blocks, sprites, inputs and workspace drags, starter games, embed snippets, copy-link, keyboard shortcuts.
- **Accounts** — sign up with a display name, username and password. Publishing requires an account, and games show your display name as the author. There is also a built-in **owner account** (see below).
- **Saved in two places** — every project is saved **locally in the browser** automatically, and when you are signed in it is **also saved in your account** on MantleDB. Sign in on another device and your projects are there too (Editor → **My projects**).
- **Play & remix** — the home page lists published games; `play.html?id=<slug>` plays one; remix copies it into the editor as a fresh project of your own. **Starter games** (Star Catcher, Dance Party, Pen Painter, Sky Hopper) are built into the site, are not published to MantleDB, and therefore show no publish date.

## Run it locally

It is all static files, so any static server works:

```powershell
cd crash-engine
python -m http.server 8000 --bind 127.0.0.1
# open http://127.0.0.1:8000/index.html
```

(Opening `index.html` directly via `file://` works for most things, but a local server is recommended so `localStorage` and fetch behave consistently.)

## Deploy to GitHub Pages

`index.html` alone is **not** enough — it loads the CSS, JavaScript and logo images from the other files. Every file and folder in `crash-engine/` must be uploaded, keeping the same folder layout:

```
index.html  editor.html  play.html  .nojekyll  README.md
css/style.css
js/config.js  js/assets.js  js/blocks.js  js/runtime.js  js/painter.js
js/demo-games.js  js/mantle.js  js/auth.js  js/editor.js  js/gallery.js  js/player.js
assets/logo.png  assets/logo-256.png  assets/logo-64.png
```

**Option A — upload in the browser (no git needed):**

1. On GitHub create a new repository (e.g. `crash-engine`), **Public**.
2. On the empty repo page click **uploading an existing file**.
3. Drag the **contents** of your `crash-engine` folder into the page — `index.html`, `editor.html`, `play.html`, the `css` folder, the `js` folder and the `assets` folder (drag the folders themselves; GitHub keeps their paths). Make sure `.nojekyll` is included if you can see hidden files (it is not strictly required, but avoids Jekyll processing).
4. Write a commit message and click **Commit changes**.
5. Go to **Settings → Pages**, under **Build and deployment** choose **Deploy from a branch**, branch `main`, folder `/ (root)`, then **Save**.
6. Wait a minute or two. The site is at `https://<your-username>.github.io/<repo>/` — test `.../editor.html?new=1` and `.../index.html`.

**Option B — with git:**

1. Create a repository, e.g. `crash-engine`, and push the **contents of this folder** (`index.html`, `editor.html`, `play.html`, `css/`, `js/`, `assets/`, `.nojekyll`) to the `main` branch.
2. On GitHub open **Settings → Pages**.
3. Under **Build and deployment** choose **Deploy from a branch**, branch `main`, folder `/ (root)`, then **Save**.
4. Wait a minute or two; the site is at `https://<your-username>.github.io/<repo>/`.
5. Optionally set `publicUrl` in `js/config.js` (e.g. `https://<your-username>.github.io/crash-engine/`) so "Copy link" / embed snippets always use the public address. Leave it empty and the current page address is used.

All paths in the site are relative, so it works from a repository sub-path as well as a custom domain. The empty `.nojekyll` file tells GitHub Pages not to run Jekyll.

### Before going live

Open `js/config.js`. The default MantleDB namespace is `crash-engine-games`. **This namespace is unclaimed** (see [Security notes](#security-notes)) — if you want your own space, pick a unique namespace name and change `namespace` in `js/config.js`, then redeploy. Changing the namespace gives you an empty library; existing games in the old namespace are not migrated. To try things in a scratch space without touching real data, run this in the browser console:

```js
localStorage.setItem('crash.namespaceOverride', 'crash-engine-playground-xyz');
location.reload();
```

Remove the key (`localStorage.removeItem('crash.namespaceOverride')`) to go back to the configured namespace.

## How accounts work

- **Sign up** in the editor (**Sign in → Create account**) with a display name, username (`a–z`, `0–9`, `_`, 3–20 chars) and a password (6+ chars).
- The password is never stored. A random 16-byte salt is generated and the password is hashed with **PBKDF2-SHA256, 150,000 iterations**, via the browser's Web Crypto API.
- The account record is stored at `accounts/<username>` in MantleDB:

  ```json
  {
    "username": "alex_test",
    "displayName": "Alex Tester",
    "salt": "…base64…",
    "hash": "…base64…",
    "iterations": 150000,
    "createdAt": 1798284229550,
    "projects": [
      { "id": "p1o57t5o", "title": "My first game", "updatedAt": 1798284571555, "slug": null }
    ]
  }
  ```

- **Signing in** reads `accounts/<username>`, derives the key from the typed password with the stored salt, and compares the hash. The session (`username`, `displayName`, `createdAt`, `role`, **not** the password) is kept in `localStorage['crash.session']` until you sign out.
- Reserved usernames: `admin`, `crash`, `crash_engine`, `yatik_anand`.

### Built-in owner account

The site has one built-in owner account, created automatically (and idempotently) on MantleDB the first time the editor loads or the owner signs in:

| Field | Value |
| --- | --- |
| Display name | **Yatik Anand** |
| Username | `yatik_anand` |
| Password | `yatikyt99` |
| Role | `owner` |

- **This password is public** — it sits in `js/auth.js` like all client-side code, along with the pre-computed PBKDF2 hash/salt. Change it in `js/auth.js` (recompute `salt`/`hash`) if you fork the project.
- The owner account gets a golden **👑 Owner** badge in the account dialog and an **👑 Owner panel** button. The panel lists every account (with saved-project counts) and every published game, and lets the owner:
  - **delete any account** — removes the account record, every `projects/<username>/*` entry saved in it, and every game it published (cascade). The owner account cannot be deleted.
  - **delete any published game** by slug.
- Non-owner accounts never see the Owner panel. **The role check is client-side only** — see [Security notes](#security-notes).

## How projects are saved

Every project is stored in **both** places:

1. **In this browser** — `localStorage` keys `crash.project.<id>` (full project), `crash.projects` (index) and `crash.lastProject`. Saving happens automatically as you edit, and immediately on **Save** (`Ctrl/⌘+S`).
2. **In your account** — when signed in, each save is also written to MantleDB at `projects/<username>/<projectId>` and listed in the account's `projects` index. Automatic saves are pushed in the background shortly after they happen (debounced); pressing **Save** waits for the push and tells you whether it succeeded. A failed sync never loses your local copy.

**My projects** shows two sections: *On this device* and *In your account (@username)*. Projects saved in your account on one device can be opened from any other device after signing in. Deleting from the account keeps the local copy, and vice versa. The account index holds the 60 most recent projects; publishing always syncs the project into the account as well.

The session is per browser, so signing in on another device does not upload that device's existing local projects automatically — use **Save** on each project you want copied into the account.

### Project format

`format: "crash-engine/1"`:

```json
{
  "format": "crash-engine/1",
  "id": "p1o57t5o",
  "publishedSlug": null,
  "owner": "alex_test",
  "title": "My first game",
  "author": "Alex Tester",
  "description": "",
  "createdAt": 1798284419979,
  "updatedAt": 1798284525027,
  "stage": { "backdrop": "sky" },
  "variables": [], "broadcasts": [],
  "assets": [
    { "id": "a3k9x2", "name": "Slime", "kind": "pixel", "w": 12, "h": 12, "data": "data:image/svg+xml;base64,…" },
    { "id": "a7q1mz", "name": "My backdrop", "kind": "backdrop", "w": 480, "h": 360, "data": "data:image/png;base64,…" }
  ],
  "logo": "data:image/svg+xml;base64,…",
  "sprites": [
    { "id": "s2qycq4u", "name": "Cat", "x": 0, "y": 0, "direction": 90, "size": 100, "visible": true,
      "costume": "🐱", "scripts": [ [ { "id": "b1", "type": "events_whenflagclicked", "inputs": {}, "fields": {} } ] ] }
  ]
}
```

- `assets` holds embedded pictures copied from the Asset Store or drawn in the Painter (max 80 on publish, 40 added in the editor). `data` must be a `data:image/...` URI; `kind` is `sprite`, `pixel`, `backdrop` or `logo`.
- Costumes and backdrops refer to them as `"asset:<id>"`. Emoji costumes and the built-in CSS backdrops work as before.
- `logo` is either an embedded `data:image/...` picture or a short emoji (≤ 8 characters). URLs and HTML are rejected by `Mantle.cleanLogo`.

Projects can also be exported to / imported from `.json` files from **My projects**.

## Publishing

- Open a project in `editor.html`, click **Publish**, give it a title and optional description, pick a **game logo** (emoji, pixel icon, or 🎨 paint a 64×64 logo), and confirm. You must be signed in; if you are not, the account dialog opens first and publishing continues afterwards.
- Published games are stored at `games/<slug>` in the namespace, marked `public_read`, and get the slug from the title (duplicates get `-2`, `-3`, …).
- The logo is stored in the project as `logo`; the gallery shows it on the game card thumbnail and next to the title, and the play page shows it beside the title. Games without a logo get a default icon.
- On the home page, the Community games section has a search box that filters by title, author, description, owner and slug (all words must match, case-insensitive) and shows “N of M games match”. No account is needed to search, play or remix.
- Your project records `owner` (username), `author` (display name) and `publishedSlug`. Publishing again from the same account updates the same game and keeps the link; the dialog switches to **Update game**.
- When you publish a remix of someone else's game (or open a game that belongs to another account), the original is untouched — you get your own new slug and the original author stays credited on the original.
- **Remix** from the gallery or a play page clears `owner`, `author` and `publishedSlug`, so a remix starts as your own unpublished project.
- Share a game with `play.html?id=<slug>` or use the embed snippet generated after publishing:

  ```html
  <iframe src="https://your-site/play.html?id=<slug>&embed=1" width="520" height="440" style="border:0;border-radius:16px" allowfullscreen></iframe>
  ```

## Security notes

Be aware of what a purely static, client-side site can and cannot guarantee:

- **Accounts here are convenience-level, not tamper-proof.** Anyone can call the MantleDB HTTP API directly. The default namespace is **unclaimed**, which means anyone who knows its name could write to it (including modifying games, accounts, or project entries) without using this site. The `public_read` flag makes entries readable; the site never relies on a secret key.
- **Do not reuse an important password.** Passwords are hashed with PBKDF2 in the browser and only the salt/hash are stored, but the account check happens in the browser and the account record itself lives in a namespace that is not access-controlled.
- **No email recovery, no email verification, no password reset.** If you forget your password the account cannot be recovered.
- **Ownership checks are client-side.** The UI only offers "Update game" for games your session owns and marks remixes as new copies, but the storage layer itself does not enforce ownership.
- **The owner role is not real security.** The built-in owner account (`yatik_anand`), its password, its password hash, and the Owner panel checks all live in public JavaScript / `localStorage`. Anyone can read the password, sign in as the owner, or edit `localStorage['crash.session']` to claim `role: "owner"`, and then delete accounts or games through the site. The Owner panel is a convenience for the site owner on a static site, **not** access control. Real protection requires a server that checks sessions before deleting.
- **Publishing/account writes have no per-user key.** Because the namespace is unclaimed and the site ships no secret, anyone can write any entry via the MantleDB API; the owner tools cannot prevent that and only clean up through the same public API.
- **Account project entries are world-readable** (needed so a signed-in user can open their projects on another device). Treat them as public, just like published games.
- **Embedded assets count against MantleDB's 64 KB per-entry limit.** Assets copied from the Asset Store are small SVGs, but a 480×360 painted backdrop or 64×64 painted logo is stored as a PNG data URI and can be tens of KB. Keep painted pictures limited and use the Painter for sprites/logos rather than huge detailed backdrops if you plan to publish. Uploaded files are not accepted — only `data:image/` pictures created by the Painter or the built-in store are kept by `Mantle.normalizeGame`.
- MantleDB **rate limits** apply (free tier: roughly 10,000 requests per 24 h, 100 entries, 64 KB per entry, 1 MB per namespace). The site handles `429` with a friendly message. The Asset Store, Painter and search all run locally and work offline; only publishing, accounts and community loading need MantleDB.

If you need real accounts, ownership enforcement and private projects, the natural upgrade is a small backend or serverless function that holds the storage credentials and checks sessions server-side; the editor's project format and API calls in `js/mantle.js` / `js/auth.js` are small and easy to point at one.

## MantleDB API used

All requests go to `https://mantledb.sh` (configurable via `mantleBase`):

| Purpose | Request |
| --- | --- |
| List everything in the namespace | `GET /v2/list/:ns` (404 → empty) |
| Read an entry | `GET /v2/:ns/*path` |
| Create / overwrite an entry | `POST /v2/:ns/*path` (JSON body) |
| Make an entry publicly readable | `PUT /v2/visibility/:ns/*path` with `{ "public_read": true }` |
| Delete an entry | `DELETE /v2/:ns/*path` |

Paths used: `games/<slug>`, `accounts/<username>`, `projects/<username>/<projectId>`. An optional key can be supplied with `localStorage['crash.mantleKey']` and is sent as `X-Mantle-Key`; the public site does not need one. MantleDB reads can lag a little behind writes, so a freshly published game or account update may take a few seconds to show up in list calls even though the write succeeded.

## Project structure

```
crash-engine/
├─ index.html          Home page: community gallery, starter games, how it works
├─ editor.html         Editor: palette, workspace, stage, sprites, top bar, modals
├─ play.html           Player page (also embeddable with &embed=1)
├─ css/style.css       Whole site's styling
├─ js/config.js        Site name, MantleDB base URL + namespace, publicUrl
├─ js/assets.js        Asset Store catalog: 259 emoji, 24 pixel SVGs, 30 SVG backdrops (CrashAssets)
├─ js/blocks.js        Block toolbox definitions (categories, types, defaults, Maker levels)
├─ js/runtime.js       Block interpreter + physics/clones/assets + stage renderer (editor and player)
├─ js/painter.js       Painter: pixel-art editor for sprites, backdrops and logos
├─ js/demo-games.js    Built-in starter games (Star Catcher, Dance Party, Pen Painter, Sky Hopper)
├─ js/mantle.js        MantleDB client: games, raw entries, publish/unique slugs, asset/logo sanitising
├─ js/auth.js          Accounts (PBKDF2), account project storage, owner seeding + owner tools
├─ js/editor.js        Editor: block drag/drop, undo/redo, sprites, Asset Store, Painter pickers, publish, modals, owner panel
├─ js/gallery.js       Home page: community gallery with search, logos, image thumbs, starter cards
├─ js/player.js        Play page wiring, logo, remix hand-off
├─ assets/             Logo (logo.png, logo-256.png, logo-64.png)
├─ .nojekyll           Tells GitHub Pages to serve files as-is
└─ README.md
```

## Keyboard shortcuts (editor)

| Shortcut | Action |
| --- | --- |
| `Ctrl/⌘ + Z` | Undo |
| `Ctrl/⌘ + Y` or `Ctrl/⌘ + Shift + Z` | Redo |
| `Ctrl/⌘ + S` | Save now (browser + account) |
| `Esc` | Close dialog / exit fullscreen (closes the Painter first, then the Asset Store) |
| `Ctrl/⌘ + Z` (in Painter) | Undo a paint stroke |

## Honest limitations

- No cloud variables or multiplayer; games run entirely in each visitor's browser.
- Sounds are synthesized with the Web Audio API (presets + a few effects); there is no sound upload.
- Sprites can be emoji, Asset Store pixel art, or pictures drawn in the Painter — there is no photo/file upload (only embedded `data:image/` pictures are accepted in project files).
- Projects are JSON with pictures embedded as data URIs; very large projects can approach MantleDB's 64 KB per-entry limit (the editor reports this when publishing/saving to the account). Painted 480×360 backdrops cost the most bytes; painted sprites/logos and Asset Store items are small.
- Clones share their parent sprite's scripts and start from its current look/position; they are capped at 300 live sprites.
- "When touching" hats fire on the frame contact starts (not every frame while touching).
- Gravity is 1 (falling) for every sprite unless a script sets it to 0 — old Scratch-style projects need `set gravity to 0`.
- The Asset Store catalog is built in (`js/assets.js`); it is not fetched from a server and cannot be extended from the UI beyond the Painter.
- Maker slots persist per browser (`localStorage`), not per account.
- The owner tools are client-side and forgeable (see Security notes); use them for tidy-up, not for protecting against attackers.
- MantleDB is a third-party free service; if it is down, editing, local saving, the Painter, the Asset Store and starter games still work; account sync, publishing and the community list will report failures.

## Credits

Built as a static site for GitHub Pages. Storage by [MantleDB](https://mantledb.sh). Scratch is a project of the Scratch Foundation; Crash Engine is an independent, Scratch-inspired tool and is not affiliated with or endorsed by Scratch.
