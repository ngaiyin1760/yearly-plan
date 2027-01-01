# Targets — Yearly Plan & Follow-Up Tracker

An offline-first Progressive Web App (PWA) dashboard replacing your Google Keep yearly plan notes, built with an authentic **Google Pixel Cosmic Material You** 2-column widget layout featuring **`JetBrains Mono`** typography (`+ Noto Sans TC`), squircle tonal widgets, full-pill controls, **Dark Cosmic Charcoal** (`#0e1015`, default) & **Light Mist** (`#f0f4f9`) themes, a series-aligned **Cerulean Sky & Crimson Bullseye Astrolabe Target** icon, and a **Slide-Over Inspector Drawer**. Works locally from OneDrive (`index.html`), deploys directly to GitHub Pages, installs cleanly on iPhone/iPad and Android, and supports optional phone ↔ laptop sync through GitHub.

**Live App (GitHub Pages):** `https://ngaiyin1760.github.io/yearly-plan/`

---

## Dashboard Overview (3-Tab Material You Cosmic Workspace)

- **Asymmetric 2-Column Layout & Mobile-First Phone View** — Single-row pill header on desktop with a 2-column workspace (targets primary on the left, sticky progress ring / category bars / quick-jump mini tiles on the right). On phones, targets appear immediately above the fold alongside an expandable mobile search toggle, 3-tab floating bottom dock, and `+` action button.
- **1. Plans** — Track yearly goals across years with chronological year navigation (`<` / `>` arrows, always-visible `All` button, and always-visible `+ Year` button for adding new years), inline-editable mottos, active-first goal grouping (**To Do** above a clean **Completed** divider), a sticky progress ring & momentum card, interactive Category Progress bars (with inline `+ Category`), and 2-up quick-jump mini tiles.
- **2. Follow-Up** — Organize ongoing curiosity and project items across topic groups (`AI & Agents`, `Engineering & Hardware`, `Dev & Automation`, `Finance & Quant`, `STEM & Curiosity`, `Career & Content`, plus custom topics), with Grouped/List views and one-click **Promote to Year**.
- **3. Insights (6-Widget Analysis Observatory)** — Pure-SVG, offline-safe analytics:
  - **Top Metric Cards:** All-Time Rate (with recent-4-year delta), Peak Year, Current-Year Momentum vs. average, and Follow-Up Velocity.
  - **Target Trajectory & Cumulative Growth:** Toggle between **Stacked** (`Done` / `To Do` bars + `%` trend line) and **Cumulative** dual-curve area growth across all recorded years.
  - **Category Share & Efficiency:** Toggle between the interactive **Share Donut** and sorted **Category Efficiency** completion bars (click to filter).
  - **Recurring Themes & Focus Signals:** Automatically clusters multi-year themes with clickable year pills plus **Strongest** & **Needs Focus** callouts.
  - **Year × Category Focus Heatmap:** Toggle between **Volume** and **Rate `%`** modes — click any cell to jump straight to that year filtered by that category.
  - **Follow-Up by Topic & Year-by-Year Scorecard:** Clickable topic progress bars alongside a compact year-by-year scorecard table.

---

## Effortless Editing & Shortcuts

- **Effortless year creation (`+ Year`):** Add `2027` (or any year) directly from the always-visible `+ Year` pill in the year bar, inside the **All Years** view, or inline inside the Slide-Over Inspector Drawer (with optional carry-over of unfinished goals).
- **Inline editing & bulletproof auto-save:** Click any item's title or year motto to edit in place — edits auto-save immediately on `Enter`, on blur, and on tab hide/close (`pagehide` / `visibilitychange`), with a clickable header **Auto-saved** status indicator. Click any category/topic badge to cycle it on the spot.
- **Custom categories & topics:** Add new yearly categories or follow-up topics directly from the Bento widgets or inside the Slide-Over Inspector Drawer.
- **Bulk Edit mode:** Select multiple items to bulk-mark **Done** or **To Do**, change category/topic, move to another year, or delete (with an **Undo** toast).
- **Drag-and-drop reordering:** Reorder goals or follow-up items cleanly when unfiltered.
- **Keyboard shortcuts:**
  - `/` — Focus global search
  - `N` — Open the **New Item** slide-over drawer
  - `Esc` — Close an open drawer, modal, or menu

---

## Local OneDrive Offline Usage

Double-click [`index.html`](./index.html) in Microsoft Edge, Chrome, Safari, or Firefox. No server, build step, or internet connection is required.

- **Automatic browser persistence (`localStorage`):** Every add, edit, blur save, toggle, reorder, bulk update, or delete is saved immediately and flushed on tab close/background (`pagehide` / `visibilitychange`).
- **Direct local / OneDrive auto-save (Edge / Chrome):** Open **Data → Link `data.json`** (Chromium File System Access API) and select a personal `data.json` kept outside this repository (for example in a OneDrive folder). The file handle is remembered across reloads via IndexedDB (`yearly_plan_fs_v1`), automatically writing edits back to that file whenever permission is granted. `data.json` in the repo root is git-ignored and is never committed.
- **Manual backups & exports:** Use **Data → Export JSON** / **Import JSON** anytime, or **Export Markdown** for a clean checklist snapshot. JSON exports contain only your dashboard data (`years`, `followUp`, categories) — never tokens or sync settings.

---

## Data Separation & Security

This repository is **public** and hosts only app code. Personal data is separated from it:

- **Public code repo:** `https://github.com/ngaiyin1760/yearly-plan` — `index.html`, `app.js`, `styles.css`, `sw.js`, icons, `seed-data.js` (an **empty starter dataset**: default categories and topics, no goals or follow-ups), and docs. It contains no personal goals, notes, or follow-ups.
- **Private data repo:** `https://github.com/ngaiyin1760/yearly-plan-data` (private) — holds your personal `data.json`, accessed only through the GitHub API. The app's default sync target is `ngaiyin1760/yearly-plan-data`, branch `main`, path `data.json`.
- **Refusal guard:** Sync (test, pull, push, reconcile, setup link) refuses to talk to `ngaiyin1760/yearly-plan`, and saved configs pointing at the old public repo are migrated to `yearly-plan-data` automatically.
- **Token handling:** Your fine-grained Personal Access Token is stored **only** in this browser's `localStorage` under `yearly_plan_gh_sync_v1`. It is never placed in code, `data.json`, JSON/Markdown exports, or URLs. Without a token, cloud sync does nothing.
- **No unauthenticated reads:** The app no longer fetches `data.json` from the public site, and the service worker no longer precaches or serves `data.json`.
- **Setup links carry no token:** `Copy Setup Link` copies a `#sync=...` URL containing only `owner`/`repo`/`branch`/`path`/`autoSync`. The receiving device keeps any PAT already saved there and otherwise prompts you to paste your own PAT. Legacy links that contained a token are accepted for their settings only — the embedded token is ignored and discarded (hash scrubbed immediately).
- **Personal data locations:** browser `localStorage` (this device), an optional locally linked `data.json` outside version control, and the private `yearly-plan-data` repo. Nowhere else.

---

## GitHub Pages Deployment

The repository includes `.nojekyll`, `site.webmanifest`, `sw.js`, and generated Polaris app icons ready for static hosting:

1. Push the `main` branch to `https://github.com/ngaiyin1760/yearly-plan` (public code repo — code only).
2. In GitHub, open **Settings → Pages**.
3. Under **Build and deployment**, set **Source** to **Deploy from a branch**, select branch **`main`** and folder **`/ (root)`**, then click **Save**.
4. Open `https://ngaiyin1760.github.io/yearly-plan/`.

### Privacy guard (CI)

`.github/workflows/privacy-guard.yml` runs on every push and pull request:

- `python scripts/privacy_check.py` — scans tracked/untracked files and git history, failing on committed `data.json` / `HANDOVER.md`, populated `seed-data.js` or dataset files, token/private-key patterns, `data.json` references in `sw.js`, or token leaks in `app.js` sync code. It reports only file paths and reasons.
- `python -m unittest tests.test_privacy_guard -v` — regression tests over temporary fixtures plus `node --check` on the app scripts.

---

## Install as a PWA (Mobile & Desktop)

- **iPhone / iPad (Safari):**
  1. Open `https://ngaiyin1760.github.io/yearly-plan/` in Safari.
  2. Tap **Share** → **Add to Home Screen** → **Add**.
  3. Launch from your Home Screen for standalone fullscreen mode, 3-tab mobile bottom dock, floating `+` button, and offline caching.
- **Android (Chrome):**
  1. Open `https://ngaiyin1760.github.io/yearly-plan/` in Chrome.
  2. Tap the **Install app** prompt or open the menu (**⋮**) → **Install app** / **Add to Home Screen**.

---

## Phone ↔ Laptop GitHub Cloud Sync (Always-On Bidirectional)

Sync your personal `data.json` seamlessly across your phone and laptop through the **private** `ngaiyin1760/yearly-plan-data` repository using the built-in **GitHub Sync** modal (UTF-8 safe, preserving Chinese mottos and symbols):

- **Always-on reconciliation:** Automatically checks and syncs on app boot, tab/app resume (`visibilitychange`), window focus, network reconnect (`online`), and every 60 seconds while visible — plus instant cross-tab `storage` sync within the same browser.
- **Durable offline queue & automatic conflict merge:** Edits made offline are queued and flushed automatically on reconnect. If both devices edit concurrently (`HTTP 409`), a non-destructive two-device merge combines goals, categories, and follow-ups from both sides without losing additions.
- **Authenticated only:** Every GitHub request carries your PAT. Without a token the app does no network sync at all; on a fresh device with no local data and a token configured, the app pulls your state from the private repo on boot (and falls back to the empty starter when offline or unconfigured).
- **Setup link (`Copy Setup Link`):** Copies a `#sync=...` URL containing only `owner`/`repo`/`branch`/`path`/`autoSync` — **no token**. Opening it on your phone/laptop applies those settings, keeps any PAT already saved on that device, immediately scrubs the URL hash, and asks you to paste your own PAT there if none is stored.

### 1. Create a Scoped Fine-Grained Personal Access Token (PAT)

1. On GitHub, create the **private** repository `ngaiyin1760/yearly-plan-data` (this holds your `data.json`).
2. Go to **Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token**.
3. Give it a name (e.g., `yearly-plan-sync`) and choose an expiration.
4. Under **Repository access**, select **Only select repositories** → **`ngaiyin1760/yearly-plan-data`** only.
5. Under **Repository permissions**, set **Contents** to **Read and write** (leave all other permissions off).
6. Generate and copy the token.

### 2. Connect Each Device

Open the **GitHub Sync** modal (defaults prefilled for `ngaiyin1760/yearly-plan-data`, branch `main`, path `data.json`), paste your PAT, and use:

- **Test Connection** — Verify repository and token access.
- **Pull** — Fetch the latest `data.json` from the private repo into the current browser.
- **Push** — Commit your current dashboard state back to `data.json` in the private repo.
- **Auto-sync on changes (enabled by default):** Automatically debounces and pushes edits in the background, queues offline edits, flushes pending syncs on tab hide/close, and auto-reconciles across devices.
- **Copy Setup Link** — Copy the token-free setup link (`#sync=...`) to prefill the sync target on another device; paste your PAT there separately.
- **Disconnect** — Remove the stored token from the current device.

> **Security Note:** Your GitHub PAT is stored **only** in browser `localStorage` under the separate key `yearly_plan_gh_sync_v1`. It is **never** written into `data.json`, JSON exports, Git commits, setup links, or any URL. The app refuses to sync personal data to the public `ngaiyin1760/yearly-plan` code repository.

---

## Imported Google Keep Conventions

- Items marked with **`x` / `X`** in Google Keep were imported as **Done**.
- Month labels (`1:`, `1月:`, etc.) and empty month placeholders were stripped out for a clean yearly checklist.

---

## Files in This Folder

| File | Purpose |
| --- | --- |
| `index.html` | 3-tab Google Pixel Cosmic Planner markup, `JetBrains Mono` fonts, mobile search toggle, PWA metadata, and drawer/modals |
| `styles.css` | Material You Pixel Cosmic 2-column tonal widgets (`#0e1015` / `#f0f4f9`), pill controls, and Analysis Observatory styles |
| `app.js` | State management, chronological year nav, active-first grouping, inline & bulk editing, 6-widget Insights, File System Access, and GitHub Sync |
| `seed-data.js` | `window.INITIAL_PLAN_DATA` **empty starter** (default categories/topics only, no goals or follow-ups) for offline `file://` first load and Reset |
| `data.json` | **Not committed** (git-ignored). Personal dataset lives in browser `localStorage`, an optional locally linked file, and the private `ngaiyin1760/yearly-plan-data` repo |
| `site.webmanifest` | PWA install manifest (`Targets`, `standalone`, relative scope, `any` + `maskable` Astrolabe Target icons) |
| `sw.js` | Service worker (`yearly-plan-pwa-v12`; network-first for HTML, cache-first for static assets; no `data.json` handling) |
| `icons/` | Cerulean Sky & Crimson Bullseye Astrolabe Target vector sources (`icon.svg`, `icon-maskable.svg`) and raster icons (`icon-192.png`, `icon-512.png`, `icon-maskable-512.png`, `apple-touch-icon.png`) |
| `favicon.ico` | Multi-size browser tab icon (`16×16`, `32×32`, `48×48`) |
| `.nojekyll` | Disables Jekyll processing on GitHub Pages |
| `scripts/privacy_check.py` | Privacy scanner for working tree and git history (paths/reasons only, never prints personal values) |
| `tests/test_privacy_guard.py` | `unittest` regression suite with temporary fixtures and `node --check` syntax checks |
| `.github/workflows/privacy-guard.yml` | CI workflow running the privacy scanner and tests on push / pull request |
