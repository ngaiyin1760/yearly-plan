/* Yearly Plan — VisionOS Bento Dashboard (app.js) */
(() => {
  'use strict';

  const STORAGE_KEY = 'yearly_plan_dashboard_v1';
  const THEME_KEY = 'yearly_plan_theme_v1';
  const GH_SYNC_KEY = 'yearly_plan_gh_sync_v1';

  const DEFAULT_CATEGORIES = ['Career', 'Startup', 'Health', 'Learning', 'Finance', 'Personal'];
  const DEFAULT_GROUPS = [
    'AI & Agents',
    'Engineering & Hardware',
    'Dev & Automation',
    'Finance & Quant',
    'STEM & Curiosity',
    'Career & Content'
  ];
  const COSMIC_COLORS = ['#8ab4f8', '#c58af9', '#81c995', '#fdd663', '#f28b82', '#7aa2f7', '#78d9ec', '#f9ab00'];
  const KNOWN_CAT_COLORS = {
    Career: '#8ab4f8',
    Startup: '#c58af9',
    Health: '#81c995',
    Learning: '#7aa2f7',
    Finance: '#fdd663',
    Personal: '#f28b82'
  };

  const DEFAULT_GH_CONFIG = {
    owner: 'ngaiyin1760',
    repo: 'yearly-plan-data',
    branch: 'main',
    path: 'data.json',
    token: '',
    autoSync: true,
    lastSyncAt: '',
    pendingPush: false,
    lastSha: ''
  };

  const PUBLIC_CODE_REPO = { owner: 'ngaiyin1760', repo: 'yearly-plan' };
  const PUBLIC_REPO_REFUSAL = 'Refusing to sync to ngaiyin1760/yearly-plan — that is the public code repository. Personal data must sync only to the private ngaiyin1760/yearly-plan-data repository.';

  const state = {
    data: null,
    fileHandle: null,
    hasLocalEdit: false,
    ghConfig: null,
    ghStatus: { kind: 'idle', message: 'Not connected' },
    ghTimer: null,
    ghSyncing: false,
    lastReconcileAt: 0,
    reconcileTimer: null,
    undoSnapshot: null,
    undoTimer: null,
    toastTimer: null,
    confirmCallback: null,
    modalCtx: null,
    dragCtx: null,
    ui: {
      tab: 'yearly',
      selectedYear: null,
      yearlyFilter: 'all', // all | todo | done
      yearlyCategory: 'all',
      yearlyBatch: false,
      yearlySelected: new Set(),
      yearlyAddCatOpen: false,
      yearlyMoreOpen: false,
      editingMotto: false,
      followFilter: 'todo', // todo | done | all
      followGroup: 'all',
      followMode: 'grouped', // grouped | list
      followBatch: false,
      followSelected: new Set(),
      followAddGroupOpen: false,
      insightChartMode: 'stacked', // stacked | cumulative
      insightCatMode: 'donut',     // donut | efficiency
      insightHeatMode: 'volume',   // volume | rate
      search: '',
      inlineEdit: null, // { type: 'yearly'|'followup', year?, id }
      quickCat: '',
      quickGroup: ''
    }
  };

  const $ = (id) => document.getElementById(id);
  const el = {};

  function cacheDom() {
    [
      'themeColorMeta', 'saveStatus', 'saveDot', 'saveText',
      'tabYearly', 'tabCountYearly', 'tabFollowUp', 'tabCountFollowUp', 'tabInsights',
      'mobCountYearly', 'mobCountFollowUp', 'btnMobileFab', 'btnMobileSearch',
      'globalSearch', 'searchClear', 'searchBanner', 'searchBannerText', 'searchBannerClear',
      'btnQuickNew', 'btnCloudSync', 'syncBadgeDot', 'btnThemeToggle',
      'dataDropdown', 'btnDataMenu', 'dataMenu',
      'btnOpenCloudSync', 'cloudSyncDesc', 'btnLinkFile', 'linkFileDesc', 'btnUnlinkFile',
      'btnExportJson', 'btnImportJson', 'btnExportMd', 'btnResetSeed', 'importFileInput',
      'viewYearly', 'viewFollowUp', 'viewInsights',
      'itemModalBackdrop', 'itemModalTitle', 'itemModalForm', 'fieldItemType', 'itemTypeSelect',
      'itemTitleInput', 'fieldItemYear', 'itemYearSelect', 'itemCategoryLabel', 'itemCategorySelect',
      'btnDrawerAddCat', 'drawerNewCatWrap', 'drawerNewCatInput', 'btnDrawerNewCatSave',
      'btnDrawerAddYear', 'drawerNewYearWrap', 'drawerNewYearInput', 'btnDrawerNewYearSave',
      'itemCompletedWrap', 'itemCompletedInput', 'itemNotesInput',
      'btnModalDelete', 'btnModalDuplicate', 'btnModalSave',
      'yearModalBackdrop', 'yearModalForm', 'yearNumberInput', 'yearMottoInput',
      'carryOverWrap', 'yearCarryOverInput', 'carryOverLabel',
      'syncModalBackdrop', 'syncStatusBox', 'syncModalForm',
      'syncOwnerInput', 'syncRepoInput', 'syncBranchInput', 'syncPathInput',
      'syncTokenInput', 'btnToggleTokenVis', 'syncAutoToggle',
      'btnSyncTest', 'btnSyncPull', 'btnSyncPush', 'btnCopySyncLink', 'btnSyncDisconnect',
      'confirmModalBackdrop', 'confirmModalTitle', 'confirmModalText', 'btnConfirmOk',
      'toastRegion'
    ].forEach((id) => { el[id] = $(id); });
  }

  /* ── Utilities ── */
  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function uid(prefix) {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  }

  function fmtPct(done, total) {
    return total ? Math.round((done / total) * 100) : 0;
  }

  function formatTimeShort(iso) {
    if (!iso) return '';
    try {
      const d = new Date(iso);
      return d.toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit' });
    } catch (_) {
      return '';
    }
  }

  function catColor(name, list) {
    if (KNOWN_CAT_COLORS[name]) return KNOWN_CAT_COLORS[name];
    const pool = Array.isArray(list) ? list : (state.data ? state.data.yearlyCategories : DEFAULT_CATEGORIES);
    const idx = Math.max(0, pool.indexOf(name));
    return COSMIC_COLORS[idx % COSMIC_COLORS.length];
  }

  function getSortedYears() {
    return [...(state.data.years || [])].sort((a, b) => Number(b.year) - Number(a.year));
  }

  function getYearObj(year) {
    return (state.data.years || []).find((y) => Number(y.year) === Number(year)) || null;
  }

  function ensureActiveYear() {
    const years = getSortedYears();
    if (!years.length) {
      state.ui.selectedYear = 'all';
      return;
    }
    if (state.ui.selectedYear === 'all') return;
    const exists = years.some((y) => Number(y.year) === Number(state.ui.selectedYear));
    if (!exists) state.ui.selectedYear = years[0].year;
  }

  function normalizeData(raw) {
    const src = (raw && typeof raw === 'object') ? raw : {};
    const cats = Array.isArray(src.yearlyCategories) && src.yearlyCategories.length
      ? [...new Set(src.yearlyCategories.map((s) => String(s || '').trim()).filter(Boolean))]
      : [...DEFAULT_CATEGORIES];
    const groups = Array.isArray(src.followUpGroups) && src.followUpGroups.length
      ? [...new Set(src.followUpGroups.map((s) => String(s || '').trim()).filter(Boolean))]
      : [...DEFAULT_GROUPS];

    const years = Array.isArray(src.years) ? src.years.map((y) => {
      const yNum = Number(y && y.year);
      if (!Number.isFinite(yNum)) return null;
      const goals = Array.isArray(y.goals) ? y.goals.map((g) => {
        if (!g || !String(g.title || '').trim()) return null;
        const cat = String(g.category || cats[0] || 'Personal').trim();
        if (cat && !cats.includes(cat)) cats.push(cat);
        const item = {
          id: String(g.id || uid('g')),
          title: String(g.title).trim(),
          category: cat,
          completed: Boolean(g.completed),
          notes: String(g.notes || '')
        };
        if (typeof g.starred === 'boolean') item.starred = g.starred;
        return item;
      }).filter(Boolean) : [];
      return { year: yNum, motto: String(y.motto || ''), goals };
    }).filter(Boolean) : [];
    years.sort((a, b) => b.year - a.year);

    const followUp = Array.isArray(src.followUp) ? src.followUp.map((f) => {
      if (!f || !String(f.title || '').trim()) return null;
      const grp = String(f.group || groups[0] || 'General').trim();
      if (grp && !groups.includes(grp)) groups.push(grp);
      const item = {
        id: String(f.id || uid('f')),
        title: String(f.title).trim(),
        group: grp,
        completed: Boolean(f.completed),
        notes: String(f.notes || '')
      };
      if (typeof f.starred === 'boolean') item.starred = f.starred;
      return item;
    }).filter(Boolean) : [];

    const out = {
      schemaVersion: Number(src.schemaVersion || 2),
      updatedAt: String(src.updatedAt || new Date().toISOString()),
      yearlyCategories: cats,
      followUpGroups: groups,
      years,
      followUp
    };
    // Silently preserve historical articles data on disk/export without rendering UI
    if (Array.isArray(src.articleTopics)) out.articleTopics = clone(src.articleTopics);
    if (Array.isArray(src.articles)) out.articles = clone(src.articles);
    return out;
  }

  /* ── Theme ── */
  function initTheme() {
    let saved = 'dark';
    try {
      const v = localStorage.getItem(THEME_KEY);
      if (v === 'light' || v === 'dark') saved = v;
    } catch (_) {}
    applyTheme(saved);
  }

  function applyTheme(theme) {
    const t = theme === 'light' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', t);
    if (el.themeColorMeta) {
      el.themeColorMeta.setAttribute('content', t === 'dark' ? '#0e1015' : '#f0f4f9');
    }
    try { localStorage.setItem(THEME_KEY, t); } catch (_) {}
  }

  function toggleTheme() {
    const cur = document.documentElement.getAttribute('data-theme');
    applyTheme(cur === 'light' ? 'dark' : 'light');
  }

  /* ── Orbital Ring SVG Helper ── */
  function ringSvg(size, radius, stroke, pct, gradId, c1, c2, cls) {
    const cx = size / 2;
    const circ = 2 * Math.PI * radius;
    const clamped = Math.max(0, Math.min(100, pct));
    const dash = circ - (clamped / 100) * circ;
    return `
      <svg class="${cls || 'ring-svg'}" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-hidden="true">
        <defs>
          <linearGradient id="${gradId}" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="${c1}" />
            <stop offset="100%" stop-color="${c2}" />
          </linearGradient>
        </defs>
        <circle cx="${cx}" cy="${cx}" r="${radius}" fill="none" stroke="var(--ring-track, rgba(148,163,184,0.18))" stroke-width="${stroke}" />
        <circle cx="${cx}" cy="${cx}" r="${radius}" fill="none" stroke="url(#${gradId})" stroke-width="${stroke}" stroke-linecap="round"
          stroke-dasharray="${circ.toFixed(2)}" stroke-dashoffset="${dash.toFixed(2)}" />
      </svg>`;
  }

  /* ── Toast & Undo ── */
  function showToast(message, opts = {}) {
    if (!el.toastRegion) return;
    clearTimeout(state.toastTimer);
    el.toastRegion.innerHTML = '';
    const box = document.createElement('div');
    box.className = `toast${opts.kind ? ' toast-' + opts.kind : ''}`;
    box.setAttribute('role', 'status');
    const txt = document.createElement('span');
    txt.textContent = message;
    box.appendChild(txt);
    if (opts.undo) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'toast-undo';
      btn.textContent = 'Undo';
      btn.addEventListener('click', performUndo);
      box.appendChild(btn);
    }
    el.toastRegion.appendChild(box);
    state.toastTimer = setTimeout(() => {
      if (el.toastRegion.contains(box)) box.remove();
    }, opts.duration || (opts.undo ? 6500 : 3200));
  }

  function saveSnapshotForUndo(label) {
    state.undoSnapshot = { label, data: clone(state.data) };
    clearTimeout(state.undoTimer);
    state.undoTimer = setTimeout(() => { state.undoSnapshot = null; }, 12000);
  }

  function performUndo() {
    if (!state.undoSnapshot) return;
    const snap = state.undoSnapshot;
    state.undoSnapshot = null;
    clearTimeout(state.undoTimer);
    state.data = normalizeData(snap.data);
    state.ui.yearlySelected.clear();
    state.ui.followSelected.clear();
    ensureActiveYear();
    persistData({ skipSync: false });
    renderAll();
    showToast(`Undid: ${snap.label}`);
  }

  /* ── Persistence ── */
  function setSaveStatus(text, kind) {
    if (el.saveText) el.saveText.textContent = text;
    if (el.saveStatus) {
      el.saveStatus.classList.remove('saving', 'error');
      if (kind === 'warn') el.saveStatus.classList.add('saving');
      else if (kind === 'err') el.saveStatus.classList.add('error');
    }
  }

  function loadLocalData() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return normalizeData(JSON.parse(raw));
    } catch (_) {}
    return null;
  }

  const FS_DB_NAME = 'yearly_plan_fs_v1';
  const FS_STORE = 'handles';
  const FS_KEY = 'data_json';

  function openFsDb() {
    return new Promise((resolve, reject) => {
      if (!('indexedDB' in window)) return reject(new Error('No IndexedDB'));
      const req = indexedDB.open(FS_DB_NAME, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(FS_STORE)) {
          req.result.createObjectStore(FS_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function saveHandleToIdb(handle) {
    try {
      const db = await openFsDb();
      await new Promise((res, rej) => {
        const tx = db.transaction(FS_STORE, 'readwrite');
        tx.objectStore(FS_STORE).put(handle, FS_KEY);
        tx.oncomplete = res;
        tx.onerror = () => rej(tx.error);
      });
      db.close();
    } catch (_) {}
  }

  async function loadHandleFromIdb() {
    try {
      const db = await openFsDb();
      const handle = await new Promise((res, rej) => {
        const tx = db.transaction(FS_STORE, 'readonly');
        const req = tx.objectStore(FS_STORE).get(FS_KEY);
        req.onsuccess = () => res(req.result || null);
        req.onerror = () => rej(req.error);
      });
      db.close();
      return handle;
    } catch (_) {
      return null;
    }
  }

  async function deleteHandleFromIdb() {
    try {
      const db = await openFsDb();
      await new Promise((res, rej) => {
        const tx = db.transaction(FS_STORE, 'readwrite');
        tx.objectStore(FS_STORE).delete(FS_KEY);
        tx.oncomplete = res;
        tx.onerror = () => rej(tx.error);
      });
      db.close();
    } catch (_) {}
  }

  function persistData(opts = {}) {
    state.hasLocalEdit = true;
    const nowIso = new Date().toISOString();
    state.data.updatedAt = nowIso;
    const t = formatTimeShort(nowIso);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state.data));
      setSaveStatus(state.fileHandle ? `Saved + file · ${t}` : `Saved · ${t}`, 'ok');
    } catch (_) {
      setSaveStatus('Save failed', 'err');
    }
    if (state.fileHandle) writeToLinkedFile();
    if (!opts.skipSync && state.ghConfig && state.ghConfig.autoSync && state.ghConfig.token) {
      state.ghConfig.pendingPush = true;
      saveGhConfig();
      scheduleAutoSync();
    }
  }

  function starterData() {
    const data = normalizeData(window.INITIAL_PLAN_DATA || {});
    data.updatedAt = '';
    return data;
  }

  async function hydrateFromServerIfEmpty() {
    if (state.hasLocalEdit || loadLocalData()) return false;
    const cfg = state.ghConfig;
    if (!cfg || !cfg.token) return false;
    if (refusePublicRepoTarget(cfg, { silent: true })) return false;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
    if (location.protocol !== 'http:' && location.protocol !== 'https:') return false;
    state.ghSyncing = true;
    setGhStatus('syncing', 'Loading data from private repo…');
    try {
      const { meta, data: remoteData } = await fetchRemoteData(cfg);
      state.lastReconcileAt = Date.now();
      if (state.hasLocalEdit || loadLocalData()) return false;
      state.data = remoteData;
      ensureActiveYear();
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state.data)); } catch (_) {}
      cfg.lastSha = meta.sha || cfg.lastSha || '';
      cfg.lastSyncAt = new Date().toISOString();
      saveGhConfig();
      setGhStatus('ok', `Synced · ${formatTimeShort(cfg.lastSyncAt)}`);
      setSaveStatus(`Saved · ${formatTimeShort(state.data.updatedAt)}`, 'ok');
      renderAll();
      return true;
    } catch (err) {
      state.lastReconcileAt = Date.now();
      if (/HTTP 404/.test(String(err && err.message))) {
        setGhStatus('ok', `Ready (${cfg.owner}/${cfg.repo} has no data yet)`);
      } else {
        setGhStatus('err', `Load failed: ${err.message}`);
      }
      return false;
    } finally {
      state.ghSyncing = false;
      updateSyncUi();
    }
  }

  /* ── File System Access API ── */
  async function linkFile() {
    if (!window.showOpenFilePicker) {
      showToast('File linking requires Chrome or Edge desktop.', { kind: 'warn' });
      return;
    }
    try {
      const [handle] = await window.showOpenFilePicker({
        types: [{ description: 'JSON Data', accept: { 'application/json': ['.json'] } }]
      });
      if (!handle) return;
      const file = await handle.getFile();
      const text = await file.text();
      const parsed = JSON.parse(text);
      state.fileHandle = handle;
      await saveHandleToIdb(handle);
      state.data = normalizeData(parsed);
      ensureActiveYear();
      persistData({ skipSync: true });
      updateFileLinkUi();
      renderAll();
      showToast(`Linked ${handle.name}`);
    } catch (err) {
      if (err && err.name !== 'AbortError') showToast('Could not link file.', { kind: 'err' });
    }
  }

  function unlinkFile() {
    state.fileHandle = null;
    deleteHandleFromIdb();
    updateFileLinkUi();
    setSaveStatus(`Saved · ${formatTimeShort(state.data?.updatedAt)}`, 'ok');
    showToast('Unlinked local data.json');
  }

  async function writeToLinkedFile() {
    if (!state.fileHandle) return;
    try {
      const perm = await state.fileHandle.queryPermission({ mode: 'readwrite' });
      if (perm !== 'granted') {
        const req = await state.fileHandle.requestPermission({ mode: 'readwrite' });
        if (req !== 'granted') return;
      }
      const writable = await state.fileHandle.createWritable();
      await writable.write(JSON.stringify(state.data, null, 2));
      await writable.close();
      setSaveStatus(`Saved + file · ${formatTimeShort(state.data?.updatedAt)}`, 'ok');
    } catch (_) {
      setSaveStatus('File write paused', 'warn');
    }
  }

  async function restoreLinkedFile() {
    if (!window.showOpenFilePicker) return;
    const handle = await loadHandleFromIdb();
    if (!handle) return;
    state.fileHandle = handle;
    updateFileLinkUi();
    try {
      const perm = await handle.queryPermission({ mode: 'readwrite' });
      if (perm !== 'granted') return;
      if (!loadLocalData() && !state.hasLocalEdit) {
        try {
          const file = await handle.getFile();
          const parsed = JSON.parse(await file.text());
          if (!loadLocalData() && !state.hasLocalEdit) {
            state.data = normalizeData(parsed);
            ensureActiveYear();
            renderAll();
          }
        } catch (_) {}
        return;
      }
      const writable = await handle.createWritable();
      await writable.write(JSON.stringify(state.data, null, 2));
      await writable.close();
      setSaveStatus(`Saved + file · ${formatTimeShort(state.data?.updatedAt)}`, 'ok');
    } catch (_) {}
  }

  function updateFileLinkUi() {
    const linked = Boolean(state.fileHandle);
    if (el.btnUnlinkFile) el.btnUnlinkFile.hidden = !linked;
    if (el.linkFileDesc) {
      el.linkFileDesc.textContent = linked
        ? `Linked to ${state.fileHandle.name}`
        : 'Auto-save directly to OneDrive file';
    }
  }

  /* ── UTF-8 Base64 & GitHub Cloud Sync ── */
  function toBase64Utf8(str) {
    const bytes = new TextEncoder().encode(str);
    let bin = '';
    for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }

  function fromBase64Utf8(b64) {
    const clean = String(b64 || '').replace(/\s+/g, '');
    const bin = atob(clean);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }

  function isPublicCodeRepoTarget(cfg) {
    if (!cfg) return false;
    return String(cfg.owner || '').trim().toLowerCase() === PUBLIC_CODE_REPO.owner &&
      String(cfg.repo || '').trim().toLowerCase() === PUBLIC_CODE_REPO.repo;
  }

  function refusePublicRepoTarget(cfg, { silent = false } = {}) {
    if (!isPublicCodeRepoTarget(cfg)) return false;
    setGhStatus('err', PUBLIC_REPO_REFUSAL);
    if (!silent) showToast(PUBLIC_REPO_REFUSAL, { kind: 'err', duration: 6000 });
    return true;
  }

  function loadGhConfig() {
    let cfg = { ...DEFAULT_GH_CONFIG };
    let migrated = false;
    try {
      const raw = localStorage.getItem(GH_SYNC_KEY);
      if (raw) {
        cfg = { ...DEFAULT_GH_CONFIG, ...JSON.parse(raw) };
        if (isPublicCodeRepoTarget(cfg)) {
          cfg.repo = DEFAULT_GH_CONFIG.repo;
          migrated = true;
        }
      }
    } catch (_) {}
    if (migrated) {
      try { localStorage.setItem(GH_SYNC_KEY, JSON.stringify(cfg)); } catch (_) {}
    }
    return cfg;
  }

  function saveGhConfig() {
    try { localStorage.setItem(GH_SYNC_KEY, JSON.stringify(state.ghConfig)); } catch (_) {}
    updateSyncUi();
  }

  function readSyncFormIntoConfig() {
    state.ghConfig.owner = (el.syncOwnerInput.value || DEFAULT_GH_CONFIG.owner).trim();
    state.ghConfig.repo = (el.syncRepoInput.value || DEFAULT_GH_CONFIG.repo).trim();
    state.ghConfig.branch = (el.syncBranchInput.value || DEFAULT_GH_CONFIG.branch).trim();
    state.ghConfig.path = (el.syncPathInput.value || DEFAULT_GH_CONFIG.path).trim().replace(/^\/+/, '');
    state.ghConfig.token = (el.syncTokenInput.value || '').trim();
    state.ghConfig.autoSync = Boolean(el.syncAutoToggle.checked);
    saveGhConfig();
  }

  function populateSyncForm() {
    const c = state.ghConfig || DEFAULT_GH_CONFIG;
    if (el.syncOwnerInput) el.syncOwnerInput.value = c.owner;
    if (el.syncRepoInput) el.syncRepoInput.value = c.repo;
    if (el.syncBranchInput) el.syncBranchInput.value = c.branch;
    if (el.syncPathInput) el.syncPathInput.value = c.path;
    if (el.syncTokenInput) el.syncTokenInput.value = c.token;
    if (el.syncAutoToggle) el.syncAutoToggle.checked = Boolean(c.autoSync);
    updateSyncUi();
  }

  function updateSyncUi() {
    const c = state.ghConfig || DEFAULT_GH_CONFIG;
    const connected = Boolean(c.token);
    if (el.btnSyncDisconnect) el.btnSyncDisconnect.hidden = !connected;
    if (el.btnCopySyncLink) el.btnCopySyncLink.hidden = !connected;
    if (el.syncBadgeDot) {
      el.syncBadgeDot.className = 'sync-dot' +
        (state.ghSyncing ? ' syncing' : state.ghStatus.kind === 'err' ? ' error' : connected ? ' connected' : '');
    }
    if (el.cloudSyncDesc) {
      el.cloudSyncDesc.textContent = connected
        ? `${c.owner}/${c.repo}${c.lastSyncAt ? ' · ' + formatTimeShort(c.lastSyncAt) : ''}`
        : 'Sync across phone & laptop';
    }
    if (el.syncStatusBox) {
      el.syncStatusBox.className = `sync-status-box${state.ghStatus.kind ? ' ' + state.ghStatus.kind : ''}`;
      el.syncStatusBox.textContent = state.ghStatus.message || (connected ? 'Connected' : 'Not connected');
    }
  }

  function setGhStatus(kind, message) {
    state.ghStatus = { kind, message };
    updateSyncUi();
  }

  function ghContentUrl(cfg) {
    const p = cfg.path.split('/').map(encodeURIComponent).join('/');
    return `https://api.github.com/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}/contents/${p}`;
  }

  async function ghFetch(url, cfg, opts = {}) {
    const headers = {
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      ...(opts.headers || {})
    };
    if (cfg.token) headers.Authorization = `Bearer ${cfg.token}`;
    return fetch(url, { ...opts, headers, cache: 'no-store' });
  }

  async function fetchRemoteData(cfg) {
    const url = `${ghContentUrl(cfg)}?ref=${encodeURIComponent(cfg.branch)}`;
    const res = await ghFetch(url, cfg);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const meta = await res.json();
    const parsed = JSON.parse(fromBase64Utf8(meta.content));
    return { meta, data: normalizeData(parsed) };
  }

  async function testConnection() {
    readSyncFormIntoConfig();
    const cfg = state.ghConfig;
    if (refusePublicRepoTarget(cfg)) return;
    if (!cfg.token) return setGhStatus('err', 'Enter a GitHub PAT first.');
    state.ghSyncing = true;
    setGhStatus('syncing', 'Testing connection…');
    try {
      const repoRes = await ghFetch(`https://api.github.com/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}`, cfg);
      if (!repoRes.ok) throw new Error(`HTTP ${repoRes.status}`);
      const repo = await repoRes.json();
      setGhStatus('ok', `Connected to ${repo.full_name} (${cfg.branch})`);
      showToast('GitHub connection verified');
    } catch (err) {
      setGhStatus('err', `Connection failed: ${err.message}`);
    } finally {
      state.ghSyncing = false;
      updateSyncUi();
    }
  }

  async function pullFromGitHub() {
    readSyncFormIntoConfig();
    const cfg = state.ghConfig;
    if (refusePublicRepoTarget(cfg)) return;
    if (!cfg.token) return setGhStatus('err', 'Enter a GitHub PAT first.');
    state.ghSyncing = true;
    setGhStatus('syncing', 'Pulling from GitHub…');
    try {
      const { meta, data } = await fetchRemoteData(cfg);
      saveSnapshotForUndo('Pull from GitHub');
      state.data = data;
      ensureActiveYear();
      persistData({ skipSync: true });
      cfg.lastSha = meta.sha || cfg.lastSha || '';
      cfg.lastSyncAt = new Date().toISOString();
      saveGhConfig();
      setGhStatus('ok', `Pulled ${cfg.path} at ${formatTimeShort(cfg.lastSyncAt)}`);
      renderAll();
      showToast('Pulled latest data from GitHub', { undo: true });
    } catch (err) {
      setGhStatus('err', `Pull failed: ${err.message}`);
      showToast(`GitHub pull failed: ${err.message}`, { kind: 'err' });
    } finally {
      state.ghSyncing = false;
      updateSyncUi();
    }
  }

  /* ── Smart Two-Device Merge & Base64URL Pairing Helpers (v11) ── */
  function toBase64Url(str) {
    return toBase64Utf8(str).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  }

  function fromBase64Url(b64url) {
    let s = String(b64url || '').replace(/-/g, '+').replace(/_/g, '/');
    while (s.length % 4) s += '=';
    return fromBase64Utf8(s);
  }

  function mergeDatasets(local, remote) {
    const a = normalizeData(local);
    const b = normalizeData(remote);
    const aTime = Date.parse(a.updatedAt || '') || 0;
    const bTime = Date.parse(b.updatedAt || '') || 0;
    const primary = aTime >= bTime ? a : b;
    const secondary = aTime >= bTime ? b : a;

    const unionStrings = (xs, ys) => [...new Set([...(xs || []), ...(ys || [])])];
    const mergeById = (primList, secList) => {
      const map = new Map();
      (secList || []).forEach((it) => map.set(it.id, clone(it)));
      (primList || []).forEach((it) => map.set(it.id, clone(it)));
      return [...map.values()];
    };

    const yearMap = new Map();
    for (const y of [...(secondary.years || []), ...(primary.years || [])]) {
      const key = Number(y.year);
      if (!yearMap.has(key)) yearMap.set(key, { prim: null, sec: null });
    }
    (primary.years || []).forEach((y) => { yearMap.get(Number(y.year)).prim = y; });
    (secondary.years || []).forEach((y) => { yearMap.get(Number(y.year)).sec = y; });

    const mergedYears = [...yearMap.entries()].map(([yr, pair]) => {
      const p = pair.prim;
      const s = pair.sec;
      if (p && !s) return clone(p);
      if (s && !p) return clone(s);
      return {
        year: yr,
        motto: p.motto || s.motto || '',
        goals: mergeById(p.goals, s.goals)
      };
    }).sort((x, y) => y.year - x.year);

    const out = {
      schemaVersion: Math.max(a.schemaVersion || 2, b.schemaVersion || 2),
      updatedAt: new Date(Math.max(Date.now(), aTime, bTime)).toISOString(),
      yearlyCategories: unionStrings(primary.yearlyCategories, secondary.yearlyCategories),
      followUpGroups: unionStrings(primary.followUpGroups, secondary.followUpGroups),
      years: mergedYears,
      followUp: mergeById(primary.followUp, secondary.followUp)
    };
    if (Array.isArray(primary.articleTopics || secondary.articleTopics)) {
      out.articleTopics = unionStrings(primary.articleTopics, secondary.articleTopics);
    }
    if (Array.isArray(primary.articles || secondary.articles)) {
      out.articles = mergeById(primary.articles, secondary.articles);
    }
    return normalizeData(out);
  }

  async function copyPairLink() {
    const c = state.ghConfig;
    if (!c) return showToast('Configure GitHub sync first.', { kind: 'warn' });
    if (refusePublicRepoTarget(c)) return;
    const payload = {
      owner: c.owner,
      repo: c.repo,
      branch: c.branch,
      path: c.path,
      autoSync: true
    };
    const url = `${location.origin}${location.pathname}#sync=${toBase64Url(JSON.stringify(payload))}`;
    try {
      await navigator.clipboard.writeText(url);
    } catch (_) {
      const ta = document.createElement('textarea');
      ta.value = url;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); } catch (_) {}
      ta.remove();
    }
    showToast('Setup link copied. It contains no token — paste your own GitHub PAT on the other device.', { duration: 5600 });
  }

  function consumeSyncHashFromUrl() {
    const h = location.hash || '';
    if (!h.startsWith('#sync=')) return false;
    const raw = h.slice(6);
    history.replaceState(null, '', location.pathname + location.search);
    let parsed = null;
    try { parsed = JSON.parse(fromBase64Url(raw)); } catch (_) { parsed = null; }
    if (!parsed || typeof parsed !== 'object') return false;
    const current = state.ghConfig || loadGhConfig();
    const next = {
      ...DEFAULT_GH_CONFIG,
      owner: String(parsed.owner || current.owner || DEFAULT_GH_CONFIG.owner).trim(),
      repo: String(parsed.repo || current.repo || DEFAULT_GH_CONFIG.repo).trim(),
      branch: String(parsed.branch || current.branch || DEFAULT_GH_CONFIG.branch).trim(),
      path: String(parsed.path || current.path || DEFAULT_GH_CONFIG.path).trim().replace(/^\/+/, ''),
      token: current.token || '',
      autoSync: parsed.autoSync !== undefined ? Boolean(parsed.autoSync) : true,
      pendingPush: false
    };
    if (isPublicCodeRepoTarget(next)) next.repo = DEFAULT_GH_CONFIG.repo;
    state.ghConfig = next;
    saveGhConfig();
    populateSyncForm();
    showToast(
      state.ghConfig.token
        ? 'Sync settings applied from setup link. The link carried no token — using the PAT already saved on this device.'
        : 'Sync settings applied from setup link. The link carries no token — enter your own GitHub PAT on this device to sync.',
      { duration: 6000 }
    );
    return true;
  }

  function isUserEditingOrModalOpen() {
    if (document.querySelector('.inline-title-input') || $('mottoEditInput')) return true;
    if (el.itemModalBackdrop && !el.itemModalBackdrop.hidden) return true;
    return false;
  }

  async function pushToGitHub(silent = false, fetchOpts = {}, isConflictRetry = false) {
    if (!silent) readSyncFormIntoConfig();
    const cfg = state.ghConfig;
    if (refusePublicRepoTarget(cfg, { silent })) return;
    if (!cfg.token) {
      if (!silent) setGhStatus('err', 'Enter a GitHub PAT first.');
      return;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      cfg.pendingPush = true;
      saveGhConfig();
      setGhStatus('warn', 'Offline · queued');
      setSaveStatus('Offline · queued', 'warn');
      return;
    }
    state.ghSyncing = true;
    setGhStatus('syncing', 'Syncing…');
    setSaveStatus('Syncing…', 'warn');
    try {
      let sha = null;
      const getRes = await ghFetch(`${ghContentUrl(cfg)}?ref=${encodeURIComponent(cfg.branch)}`, cfg, fetchOpts);
      if (getRes.ok) {
        const existing = await getRes.json();
        sha = existing.sha || null;
      } else if (getRes.status !== 404) {
        throw new Error(`Read failed (HTTP ${getRes.status})`);
      }
      const payload = {
        message: `Update ${cfg.path} via Targets (${new Date().toISOString().slice(0, 16)}Z)`,
        content: toBase64Utf8(JSON.stringify(state.data, null, 2)),
        branch: cfg.branch
      };
      if (sha) payload.sha = sha;
      const putRes = await ghFetch(ghContentUrl(cfg), cfg, {
        ...fetchOpts,
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (putRes.status === 409 && !isConflictRetry) {
        // Concurrent update from another device: smart-merge and retry once
        const latestRes = await ghFetch(`${ghContentUrl(cfg)}?ref=${encodeURIComponent(cfg.branch)}`, cfg, fetchOpts);
        if (latestRes.ok) {
          const latestMeta = await latestRes.json();
          const remoteData = normalizeData(JSON.parse(fromBase64Utf8(latestMeta.content)));
          state.data = mergeDatasets(state.data, remoteData);
          ensureActiveYear();
          try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state.data)); } catch (_) {}
          renderAll();
          state.ghSyncing = false;
          return pushToGitHub(silent, fetchOpts, true);
        }
      }
      if (!putRes.ok) throw new Error(`HTTP ${putRes.status}`);
      const putJson = await putRes.json().catch(() => ({}));
      cfg.pendingPush = false;
      cfg.lastSha = putJson?.content?.sha || sha || cfg.lastSha || '';
      cfg.lastSyncAt = new Date().toISOString();
      saveGhConfig();
      const t = formatTimeShort(cfg.lastSyncAt);
      setGhStatus('ok', `Synced · ${t}`);
      setSaveStatus(`Synced · ${t}`, 'ok');
      if (!silent) showToast('Pushed data to GitHub');
    } catch (err) {
      cfg.pendingPush = true;
      saveGhConfig();
      const offline = (typeof navigator !== 'undefined' && navigator.onLine === false) || /Failed to fetch|NetworkError/i.test(String(err?.message || ''));
      setGhStatus(offline ? 'warn' : 'err', offline ? 'Offline · queued' : `Push failed: ${err.message}`);
      setSaveStatus(offline ? 'Offline · queued' : `Saved · ${formatTimeShort(state.data?.updatedAt)}`, 'warn');
      if (!silent) showToast(`GitHub push failed: ${err.message}`, { kind: 'err' });
    } finally {
      state.ghSyncing = false;
      updateSyncUi();
    }
  }

  function isEmptyDataset(data) {
    if (!data) return true;
    const goals = (data.years || []).reduce((n, y) => n + ((y && y.goals) || []).length, 0);
    return goals === 0 && (data.followUp || []).length === 0 && (data.articles || []).length === 0;
  }

  async function reconcileWithGitHub({ silent = true, force = false } = {}) {
    const cfg = state.ghConfig;
    if (!cfg) return;
    if (state.ghSyncing) return;
    if (refusePublicRepoTarget(cfg, { silent: true })) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      if (cfg.pendingPush) setSaveStatus('Offline · queued', 'warn');
      return;
    }
    if (isUserEditingOrModalOpen()) return;
    const now = Date.now();
    if (!force && !cfg.pendingPush && (now - state.lastReconcileAt) < 12000) return;
    state.lastReconcileAt = now;

    if (!cfg.token) return;

    if (!cfg.autoSync && !force && !cfg.pendingPush) return;

    try {
      const url = `${ghContentUrl(cfg)}?ref=${encodeURIComponent(cfg.branch)}`;
      const res = await ghFetch(url, cfg);
      if (res.status === 404) {
        if (cfg.pendingPush || (cfg.autoSync && !isEmptyDataset(state.data))) await pushToGitHub(silent);
        return;
      }
      if (!res.ok) return;
      const meta = await res.json();
      const remoteData = normalizeData(JSON.parse(fromBase64Utf8(meta.content)));
      const remoteTs = Date.parse(remoteData.updatedAt || '') || 0;
      const localTs = Date.parse(state.data?.updatedAt || '') || 0;

      if (cfg.pendingPush && remoteTs > localTs) {
        state.data = mergeDatasets(state.data, remoteData);
        ensureActiveYear();
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state.data)); } catch (_) {}
        renderAll();
        await pushToGitHub(silent);
      } else if (cfg.pendingPush) {
        await pushToGitHub(silent);
      } else if (remoteTs > localTs) {
        state.data = remoteData;
        ensureActiveYear();
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state.data)); } catch (_) {}
        cfg.lastSha = meta.sha || cfg.lastSha || '';
        cfg.lastSyncAt = new Date().toISOString();
        saveGhConfig();
        const t = formatTimeShort(cfg.lastSyncAt);
        setGhStatus('ok', `Synced · ${t}`);
        setSaveStatus(`Synced · ${t}`, 'ok');
        renderAll();
        if (!silent || localTs > 0) showToast('Synced updates from cloud', { duration: 2600 });
      } else if (localTs > remoteTs && cfg.autoSync) {
        if (!state.hasLocalEdit && isEmptyDataset(state.data)) {
          cfg.lastSha = meta.sha || cfg.lastSha || '';
          saveGhConfig();
        } else {
          await pushToGitHub(silent);
        }
      } else {
        cfg.lastSha = meta.sha || cfg.lastSha || '';
        saveGhConfig();
        const t = formatTimeShort(cfg.lastSyncAt || new Date().toISOString());
        setGhStatus('ok', `Synced · ${t}`);
        setSaveStatus(`Synced · ${t}`, 'ok');
      }
    } catch (_) {
      if (cfg.pendingPush) setSaveStatus('Offline · queued', 'warn');
    }
  }

  function scheduleAutoSync() {
    clearTimeout(state.ghTimer);
    setGhStatus('syncing', 'Syncing…');
    setSaveStatus('Syncing…', 'warn');
    state.ghTimer = setTimeout(() => {
      state.ghTimer = null;
      pushToGitHub(true);
    }, 1500);
  }

  function disconnectGitHub() {
    clearTimeout(state.ghTimer);
    state.ghConfig = { ...DEFAULT_GH_CONFIG };
    saveGhConfig();
    populateSyncForm();
    setGhStatus('idle', 'Disconnected');
    showToast('GitHub sync disconnected');
  }

  /* ── Exports / Imports ── */
  function downloadBlob(content, filename, type) {
    const blob = new Blob([content], { type });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function exportJson() {
    downloadBlob(JSON.stringify(state.data, null, 2), `yearly-plan-${new Date().toISOString().slice(0, 10)}.json`, 'application/json');
    showToast('Exported JSON backup');
  }

  function exportMarkdown() {
    const lines = ['# Yearly Plan', ''];
    for (const y of getSortedYears()) {
      const done = y.goals.filter((g) => g.completed).length;
      lines.push(`## ${y.year} (${done}/${y.goals.length})`);
      if (y.motto) lines.push(`> ${y.motto}`, '');
      for (const g of y.goals) {
        lines.push(`- [${g.completed ? 'x' : ' '}] ${g.title} \`${g.category}\``);
        if (g.notes) lines.push(`  - Note: ${g.notes.replace(/\n+/g, ' ')}`);
      }
      lines.push('');
    }
    lines.push('## Follow-Up List', '');
    for (const grp of state.data.followUpGroups) {
      const items = state.data.followUp.filter((f) => f.group === grp);
      if (!items.length) continue;
      lines.push(`### ${grp}`);
      for (const f of items) {
        lines.push(`- [${f.completed ? 'x' : ' '}] ${f.title}`);
        if (f.notes) lines.push(`  - Note: ${f.notes.replace(/\n+/g, ' ')}`);
      }
      lines.push('');
    }
    downloadBlob(lines.join('\n'), `yearly-plan-${new Date().toISOString().slice(0, 10)}.md`, 'text/markdown;charset=utf-8');
    showToast('Exported Markdown summary');
  }

  function importJsonFile(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || '{}'));
        saveSnapshotForUndo('Import JSON');
        state.data = normalizeData(parsed);
        ensureActiveYear();
        persistData();
        renderAll();
        showToast('Imported JSON backup', { undo: true });
      } catch (_) {
        showToast('Invalid JSON file.', { kind: 'err' });
      }
    };
    reader.readAsText(file);
  }

  /* ── Shared Filtering & Header Sync ── */
  function matchesSearch(text, extra) {
    const q = state.ui.search.trim().toLowerCase();
    if (!q) return true;
    return `${text || ''} ${extra || ''}`.toLowerCase().includes(q);
  }

  function updateChromeCounts() {
    const years = getSortedYears();
    let totalGoals = 0;
    let doneGoals = 0;
    for (const y of years) {
      totalGoals += y.goals.length;
      doneGoals += y.goals.filter((g) => g.completed).length;
    }
    const openGoals = totalGoals - doneGoals;
    const openFollow = state.data.followUp.filter((f) => !f.completed).length;

    if (el.tabCountYearly) el.tabCountYearly.textContent = String(openGoals);
    if (el.tabCountFollowUp) el.tabCountFollowUp.textContent = String(openFollow);
    if (el.mobCountYearly) el.mobCountYearly.textContent = String(openGoals);
    if (el.mobCountFollowUp) el.mobCountFollowUp.textContent = String(openFollow);

    // Tab active state (desktop + mobile)
    const tabs = [
      ['yearly', el.tabYearly, el.viewYearly],
      ['followup', el.tabFollowUp, el.viewFollowUp],
      ['insights', el.tabInsights, el.viewInsights]
    ];
    for (const [key, btn, view] of tabs) {
      const active = state.ui.tab === key;
      if (btn) {
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-selected', String(active));
      }
      if (view) view.hidden = !active;
    }
    document.querySelectorAll('.mobile-nav-btn[data-tab]').forEach((btn) => {
      const active = btn.getAttribute('data-tab') === state.ui.tab;
      btn.classList.toggle('active', active);
      if (active) btn.setAttribute('aria-current', 'page');
      else btn.removeAttribute('aria-current');
    });

    // Global search banner
    const q = state.ui.search.trim();
    if (el.searchClear) el.searchClear.hidden = !q;
    if (el.searchBanner) {
      if (q) {
        const gHits = years.reduce((n, y) => n + y.goals.filter((g) => matchesSearch(g.title, `${g.category} ${g.notes} ${y.year}`)).length, 0);
        const fHits = state.data.followUp.filter((f) => matchesSearch(f.title, `${f.group} ${f.notes}`)).length;
        el.searchBanner.hidden = false;
        el.searchBannerText.textContent = `Search “${q}” · ${gHits} plan${gHits === 1 ? '' : 's'}, ${fHits} follow-up${fHits === 1 ? '' : 's'}`;
      } else {
        el.searchBanner.hidden = true;
      }
    }
  }

  function renderAll() {
    ensureActiveYear();
    updateChromeCounts();
    if (state.ui.tab === 'yearly') renderYearlyView();
    else if (state.ui.tab === 'followup') renderFollowUpView();
    else if (state.ui.tab === 'insights') renderInsightsView();
  }

  function iconSvg(name) {
    switch (name) {
      case 'check':
        return '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>';
      case 'edit':
        return '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z"/></svg>';
      case 'trash':
        return '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/></svg>';
      case 'up':
        return '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m18 15-6-6-6 6"/></svg>';
      case 'down':
        return '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
      case 'left':
        return '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>';
      case 'right':
        return '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>';
      case 'promote':
        return '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7"/><path d="M7 7h10v10"/></svg>';
      case 'more':
        return '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg>';
      case 'grip':
        return '<svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="9" cy="6" r="1.8"/><circle cx="15" cy="6" r="1.8"/><circle cx="9" cy="12" r="1.8"/><circle cx="15" cy="12" r="1.8"/><circle cx="9" cy="18" r="1.8"/><circle cx="15" cy="18" r="1.8"/></svg>';
      default:
        return '';
    }
  }

  /* ── Yearly Plans Asymmetric 2-Col Material You View (v7) ── */
  function renderYearlyView() {
    const years = getSortedYears(); // descending (2026..2019)
    if (!years.length) {
      el.viewYearly.innerHTML = `
        <div class="widget empty-state">
          <h3>No years yet</h3>
          <p class="muted">Create your first year plan to start tracking goals.</p>
          <button type="button" class="btn btn-primary" data-action="open-new-year">+ New Year</button>
        </div>`;
      return;
    }

    if (state.ui.selectedYear === 'all') {
      renderAllYearsGrid(years);
      return;
    }

    const yearsAsc = [...years].sort((a, b) => a.year - b.year); // chronological LEFT->RIGHT (2019..2026)
    const yObj = getYearObj(state.ui.selectedYear) || years[0];
    const ascIdx = yearsAsc.findIndex((y) => y.year === yObj.year);
    const olderYear = ascIdx > 0 ? yearsAsc[ascIdx - 1].year : null;           // LEFT arrow (<)
    const newerYear = ascIdx < yearsAsc.length - 1 ? yearsAsc[ascIdx + 1].year : null; // RIGHT arrow (>)

    const total = yObj.goals.length;
    const done = yObj.goals.filter((g) => g.completed).length;
    const rem = total - done;
    const pct = fmtPct(done, total);

    // All-years pulse stats
    let allTotal = 0;
    let allDone = 0;
    for (const y of years) {
      allTotal += y.goals.length;
      allDone += y.goals.filter((g) => g.completed).length;
    }
    const allPct = fmtPct(allDone, allTotal);
    const deltaPts = pct - allPct;
    const fTotal = state.data.followUp.length;
    const fDone = state.data.followUp.filter((f) => f.completed).length;
    const openFollow = fTotal - fDone;

    // Categories split: active (with goals this year) vs empty (0 goals this year)
    const activeCatRows = [];
    const emptyCatChips = [];
    for (const cat of state.data.yearlyCategories) {
      const items = yObj.goals.filter((g) => g.category === cat);
      const cDone = items.filter((g) => g.completed).length;
      const cTotal = items.length;
      const cPct = fmtPct(cDone, cTotal);
      const isSelected = state.ui.yearlyCategory === cat;
      const color = catColor(cat, state.data.yearlyCategories);
      if (cTotal > 0 || isSelected) {
        activeCatRows.push(`
          <button type="button" class="cat-bar-item${isSelected ? ' active' : ''}" data-action="toggle-yearly-cat" data-cat="${esc(cat)}">
            <div class="cat-bar-top">
              <span class="cat-bar-name"><span class="cat-dot" style="background:${color}"></span>${esc(cat)}</span>
              <span class="cat-bar-count">${cDone}/${cTotal}</span>
            </div>
            <div class="cat-bar-track">
              <div class="cat-bar-fill" style="width:${cPct}%; background:${color}"></div>
            </div>
          </button>`);
      } else {
        emptyCatChips.push(`
          <button type="button" class="group-chip" data-action="toggle-yearly-cat" data-cat="${esc(cat)}" title="Filter or add ${esc(cat)} goal" style="height:26px;padding:0 10px;font-size:11px;opacity:.75">
            <span class="cat-dot" style="background:${color}"></span>${esc(cat)}
          </button>`);
      }
    }

    // Filtered goals
    const q = state.ui.search.trim();
    const isUnfiltered = !q && state.ui.yearlyFilter === 'all' && state.ui.yearlyCategory === 'all';
    const filtered = yObj.goals.filter((g) => {
      if (state.ui.yearlyFilter === 'todo' && g.completed) return false;
      if (state.ui.yearlyFilter === 'done' && !g.completed) return false;
      if (state.ui.yearlyCategory !== 'all' && g.category !== state.ui.yearlyCategory) return false;
      if (q && !matchesSearch(g.title, `${g.category} ${g.notes} ${yObj.year}`)) return false;
      return true;
    });

    const quickCat = state.ui.quickCat && state.data.yearlyCategories.includes(state.ui.quickCat)
      ? state.ui.quickCat
      : (state.ui.yearlyCategory !== 'all' ? state.ui.yearlyCategory : state.data.yearlyCategories[0] || 'Personal');

    const yearPillsHtml = yearsAsc.map((y) =>
      `<button type="button" class="hero-pill${y.year === yObj.year ? ' active' : ''}" data-action="select-year" data-year="${y.year}">${y.year}</button>`
    ).join('');

    const mottoHtml = state.ui.editingMotto
      ? `<form class="motto-edit-form" id="mottoEditForm">
           <input type="text" id="mottoEditInput" maxlength="160" value="${esc(yObj.motto)}" placeholder="Write a theme or motto for ${yObj.year}…" />
           <button type="submit" class="widget-mini-btn">Save</button>
           <button type="button" class="widget-mini-btn" data-action="cancel-motto">Cancel</button>
         </form>`
      : `<button type="button" class="motto-btn" data-action="edit-motto" title="Click to edit motto">${yObj.motto ? esc(yObj.motto) : '<span class="muted">+ Add a year motto…</span>'}</button>`;

    const addCatFormHtml = state.ui.yearlyAddCatOpen
      ? `<form class="inline-add-form" id="inlineAddCatForm">
           <input type="text" id="inlineAddCatInput" maxlength="40" placeholder="New category name…" required />
           <button type="submit" class="btn btn-primary btn-sm">Add</button>
           <button type="button" class="btn btn-secondary btn-sm" data-action="toggle-add-cat">×</button>
         </form>`
      : '';

    const batchCount = state.ui.yearlySelected.size;
    const batchToolbarHtml = state.ui.yearlyBatch
      ? `<div class="batch-toolbar">
           <span class="batch-count">${batchCount} selected</span>
           <button type="button" class="btn btn-secondary btn-sm" data-action="y-batch-select-all">Select All</button>
           <button type="button" class="btn btn-secondary btn-sm" data-action="y-batch-clear">Clear</button>
           <button type="button" class="btn btn-secondary btn-sm" data-action="y-batch-done">Done</button>
           <button type="button" class="btn btn-secondary btn-sm" data-action="y-batch-todo">To Do</button>
           <select class="batch-select" data-action="y-batch-cat" aria-label="Change category">
             <option value="">Category…</option>
             ${state.data.yearlyCategories.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join('')}
           </select>
           <select class="batch-select" data-action="y-batch-move" aria-label="Move to year">
             <option value="">Move year…</option>
             ${yearsAsc.map((y) => `<option value="${y.year}">${y.year}</option>`).join('')}
           </select>
           <button type="button" class="btn btn-danger-ghost btn-sm" data-action="y-batch-delete">Delete</button>
         </div>`
      : '';

    // Active-First grouping when viewing 'all' with both To Do and Done goals
    let listHtml = '';
    if (!filtered.length) {
      listHtml = `<div class="empty-state">
           <p class="muted">${total ? 'No goals match the current filter.' : `No goals planned for ${yObj.year} yet.`}</p>
           ${total && !isUnfiltered ? '<button type="button" class="btn btn-secondary btn-sm" data-action="clear-yearly-filters">Clear filters</button>' : ''}
         </div>`;
    } else if (state.ui.yearlyFilter === 'all') {
      const todoRows = filtered.filter((g) => !g.completed);
      const doneRows = filtered.filter((g) => g.completed);
      if (todoRows.length && doneRows.length) {
        listHtml = todoRows.map((g) => renderYearlyRow(g, yObj, isUnfiltered)).join('') +
          `<div class="done-divider"><span>Completed (${doneRows.length})</span></div>` +
          doneRows.map((g) => renderYearlyRow(g, yObj, isUnfiltered)).join('');
      } else {
        listHtml = filtered.map((g) => renderYearlyRow(g, yObj, isUnfiltered)).join('');
      }
    } else {
      listHtml = filtered.map((g) => renderYearlyRow(g, yObj, isUnfiltered)).join('');
    }

    el.viewYearly.innerHTML = `
      <div class="yearly-grid">
        <div class="yearly-main">
          <section class="widget widget-year-bar">
            <div class="hero-nav-row year-nav-row">
              <button type="button" class="hero-arrow-btn" data-action="select-year" data-year="${olderYear || ''}" ${olderYear ? '' : 'disabled'} aria-label="Older year" title="Previous year">${iconSvg('left')}</button>
              <div class="hero-year-pills" id="yearlyPillsTrack">${yearPillsHtml}</div>
              <button type="button" class="hero-arrow-btn" data-action="select-year" data-year="${newerYear || ''}" ${newerYear ? '' : 'disabled'} aria-label="Newer year" title="Next year">${iconSvg('right')}</button>
              <button type="button" class="hero-pill hero-all-btn" data-action="select-year" data-year="all">All</button>
              <button type="button" class="hero-add-year-btn" data-action="open-new-year" title="Add new year (e.g. 2027)" aria-label="Add new year">+ <span class="hide-xs">Year</span></button>
              <div class="hero-more-wrap">
                <button type="button" class="hero-more-btn" data-action="toggle-hero-more" aria-label="Year actions" aria-expanded="${state.ui.yearlyMoreOpen}">${iconSvg('more')}</button>
                <div class="hero-more-menu" ${state.ui.yearlyMoreOpen ? '' : 'hidden'}>
                  <button type="button" data-action="open-new-year">Add new year</button>
                  <button type="button" data-action="edit-motto">Edit motto</button>
                  <button type="button" data-action="toggle-add-cat">Add category</button>
                  <button type="button" class="danger" data-action="delete-year" data-year="${yObj.year}">Delete ${yObj.year}</button>
                </div>
              </div>
            </div>
            <div class="hero-compact-row" style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;margin-top:12px">
              <div style="display:flex;align-items:baseline;flex-wrap:wrap;gap:10px;min-width:0">
                <h2 class="hero-title" style="margin:0">${yObj.year}</h2>
                ${mottoHtml}
              </div>
              <div class="hero-inline-progress" style="display:flex;align-items:center;gap:10px">
                <span class="muted" style="font-size:12px;white-space:nowrap"><strong>${done}/${total}</strong> &middot; ${pct}%</span>
                <div class="cat-bar-track" style="width:96px;height:6px">
                  <div class="cat-bar-fill" style="width:${pct}%;background:var(--primary, #8ab4f8)"></div>
                </div>
              </div>
            </div>
          </section>

          <section class="widget widget-board">
            <form class="quick-add" id="yearlyQuickAddForm">
              <input type="text" id="yearlyQuickInput" maxlength="240" placeholder="Add a new goal for ${yObj.year}…" required />
              <select id="yearlyQuickCat" aria-label="Category">
                ${state.data.yearlyCategories.map((c) => `<option value="${esc(c)}"${c === quickCat ? ' selected' : ''}>${esc(c)}</option>`).join('')}
              </select>
              <button type="submit" class="btn btn-primary">Add</button>
            </form>

            <div class="filter-bar">
              <div class="segmented" role="group" aria-label="Filter goals">
                <button type="button" class="seg-btn${state.ui.yearlyFilter === 'all' ? ' active' : ''}" data-action="y-filter" data-val="all">All</button>
                <button type="button" class="seg-btn${state.ui.yearlyFilter === 'todo' ? ' active' : ''}" data-action="y-filter" data-val="todo">To Do</button>
                <button type="button" class="seg-btn${state.ui.yearlyFilter === 'done' ? ' active' : ''}" data-action="y-filter" data-val="done">Done</button>
              </div>
              ${state.ui.yearlyCategory !== 'all'
                ? `<button type="button" class="active-filter-chip" data-action="clear-yearly-cat">${esc(state.ui.yearlyCategory)} &times;</button>`
                : ''}
              <div class="filter-bar-spacer"></div>
              <button type="button" class="btn btn-secondary btn-sm${state.ui.yearlyBatch ? ' active' : ''}" data-action="toggle-y-batch">Bulk Edit</button>
            </div>

            ${batchToolbarHtml}
            <div class="item-list" id="yearlyItemList">${listHtml}</div>
          </section>
        </div>

        <aside class="yearly-rail">
          <section class="widget widget-ring-card">
            <div class="hero-main">
              <div class="hero-ring-wrap">
                ${ringSvg(84, 34, 7, pct, 'gradHeroRing', '#8ab4f8', '#81c995')}
                <span class="hero-ring-pct">${pct}%</span>
              </div>
              <div class="hero-info">
                <div class="metric-eyebrow" style="margin-bottom:2px">${yObj.year} Progress</div>
                <p class="hero-subtitle" style="margin:0 0 8px"><strong>${done} done</strong> &middot; ${rem} left</p>
                <span class="delta-pill ${deltaPts >= 0 ? 'pos' : 'warn'}">${deltaPts >= 0 ? '+' : ''}${deltaPts} pts vs avg</span>
              </div>
            </div>
          </section>

          <section class="widget widget-cats">
            <div class="widget-head">
              <h3 class="widget-title">Categories</h3>
              <button type="button" class="widget-mini-btn" data-action="toggle-add-cat">+ Category</button>
            </div>
            ${addCatFormHtml}
            <div class="cat-bar-list">${activeCatRows.length ? activeCatRows.join('') : '<p class="muted" style="font-size:12px">No goals categorized yet.</p>'}</div>
            ${emptyCatChips.length ? `<div class="empty-cats-row" style="display:flex;flex-wrap:wrap;gap:6px;margin-top:12px;padding-top:10px;border-top:1px solid var(--border)">${emptyCatChips.join('')}</div>` : ''}
          </section>

          <div class="mini-tiles-row">
            <button type="button" class="mini-tile" data-action="jump-tab" data-tab="insights">
              <span class="metric-eyebrow">8-Yr Total</span>
              <strong style="font-size:17px">${allDone}/${allTotal}</strong>
              <span class="muted" style="font-size:11.5px">${allPct}% done &rarr;</span>
            </button>
            <button type="button" class="mini-tile" data-action="jump-tab" data-tab="followup">
              <span class="metric-eyebrow">Follow-Up</span>
              <strong style="font-size:17px">${openFollow} left</strong>
              <span class="muted" style="font-size:11.5px">${fDone}/${fTotal} done &rarr;</span>
            </button>
          </div>

          <button type="button" class="btn btn-secondary rail-new-year-btn" data-action="open-new-year" style="width:100%">+ New Year</button>
        </aside>
      </div>`;

    // Horizontally scroll active year pill into view WITHOUT scrolling window
    requestAnimationFrame(scrollActiveYearPill);

    if (state.ui.editingMotto) {
      const inp = $('mottoEditInput');
      if (inp) { inp.focus(); inp.select(); }
    } else if (state.ui.yearlyAddCatOpen) {
      const inp = $('inlineAddCatInput');
      if (inp) inp.focus();
    } else if (state.ui.inlineEdit && state.ui.inlineEdit.type === 'yearly') {
      const inp = el.viewYearly.querySelector('.inline-title-input');
      if (inp) { inp.focus(); inp.select(); }
    }
  }

  function renderYearlyRow(g, yObj, isUnfiltered) {
    const isEditing = state.ui.inlineEdit && state.ui.inlineEdit.type === 'yearly' && state.ui.inlineEdit.id === g.id;
    const isSelected = state.ui.yearlySelected.has(g.id);
    const color = catColor(g.category, state.data.yearlyCategories);
    const idx = yObj.goals.findIndex((x) => x.id === g.id);
    const canDrag = isUnfiltered && !state.ui.yearlyBatch && !isEditing;

    return `
      <div class="item-row${g.completed ? ' completed' : ''}${isSelected ? ' batch-selected' : ''}"
           data-accent-cat="${esc(g.category)}"
           data-item-type="yearly"
           data-year="${yObj.year}"
           data-id="${esc(g.id)}"
           style="--row-accent:${color}"
           ${canDrag ? 'draggable="true"' : ''}>
        ${state.ui.yearlyBatch
          ? `<input type="checkbox" class="batch-check" data-action="y-batch-toggle" data-id="${esc(g.id)}" ${isSelected ? 'checked' : ''} aria-label="Select goal" />`
          : (canDrag ? `<span class="drag-handle" title="Drag to reorder" aria-hidden="true">${iconSvg('grip')}</span>` : '')}
        <button type="button" class="check-btn${g.completed ? ' checked' : ''}" data-action="toggle-yearly-done" data-year="${yObj.year}" data-id="${esc(g.id)}" aria-label="${g.completed ? 'Mark as to do' : 'Mark as done'}">
          ${g.completed ? iconSvg('check') : ''}
        </button>
        <div class="item-body">
          <div class="item-main-line">
            ${isEditing
              ? `<input type="text" class="inline-title-input" maxlength="240" value="${esc(g.title)}" data-inline-type="yearly" data-year="${yObj.year}" data-id="${esc(g.id)}" />`
              : `<span class="item-title" data-action="inline-edit" data-item-type="yearly" data-year="${yObj.year}" data-id="${esc(g.id)}" title="Click to edit title">${esc(g.title)}</span>`}
            <button type="button" class="badge badge-interactive" data-action="cycle-cat" data-cat="${esc(g.category)}" data-year="${yObj.year}" data-id="${esc(g.id)}" title="Click to cycle category" style="--row-accent:${color}">${esc(g.category)}</button>
          </div>
          ${g.notes ? `<p class="item-note-preview">${esc(g.notes)}</p>` : ''}
        </div>
        <div class="row-actions">
          ${isUnfiltered && !state.ui.yearlyBatch ? `
            <button type="button" class="icon-action" data-action="move-yearly" data-dir="-1" data-year="${yObj.year}" data-id="${esc(g.id)}" ${idx === 0 ? 'disabled' : ''} title="Move up" aria-label="Move up">${iconSvg('up')}</button>
            <button type="button" class="icon-action" data-action="move-yearly" data-dir="1" data-year="${yObj.year}" data-id="${esc(g.id)}" ${idx === yObj.goals.length - 1 ? 'disabled' : ''} title="Move down" aria-label="Move down">${iconSvg('down')}</button>
          ` : ''}
          <button type="button" class="icon-action" data-action="edit-yearly" data-year="${yObj.year}" data-id="${esc(g.id)}" title="Edit details" aria-label="Edit details">${iconSvg('edit')}</button>
          <button type="button" class="icon-action danger" data-action="delete-yearly" data-year="${yObj.year}" data-id="${esc(g.id)}" title="Delete" aria-label="Delete">${iconSvg('trash')}</button>
        </div>
      </div>`;
  }

  function scrollActiveYearPill() {
    const tr = $('yearlyPillsTrack');
    const ap = tr?.querySelector('.hero-pill.active');
    if (!tr || !ap) return;
    const trRect = tr.getBoundingClientRect();
    const apRect = ap.getBoundingClientRect();
    const targetLeft = tr.scrollLeft + (apRect.left - trRect.left) - (tr.clientWidth - apRect.width) / 2;
    tr.scrollLeft = Math.max(0, Math.min(tr.scrollWidth - tr.clientWidth, targetLeft));
  }

  function renderAllYearsGrid(years) {
    const yearsAsc = [...years].sort((a, b) => a.year - b.year);
    const latest = years[0].year;
    const q = state.ui.search.trim();
    const pills = yearsAsc.map((y) =>
      `<button type="button" class="hero-pill" data-action="select-year" data-year="${y.year}">${y.year}</button>`
    ).join('');

    const cards = years.map((y) => {
      const done = y.goals.filter((g) => g.completed).length;
      const pct = fmtPct(done, y.goals.length);
      const visible = y.goals.filter((g) => {
        if (state.ui.yearlyCategory !== 'all' && g.category !== state.ui.yearlyCategory) return false;
        if (q && !matchesSearch(g.title, `${g.category} ${g.notes} ${y.year}`)) return false;
        return true;
      });
      return `
        <article class="widget year-bento-card">
          <div class="year-bento-head">
            <div class="year-bento-ring">
              ${ringSvg(46, 18, 5, pct, `gradYr_${y.year}`, '#8ab4f8', '#81c995')}
              <span class="hero-ring-pct" style="font-size:11px">${pct}%</span>
            </div>
            <div class="year-bento-meta">
              <button type="button" class="year-bento-title" data-action="select-year" data-year="${y.year}">${y.year}</button>
              <span class="muted">${done}/${y.goals.length} done</span>
            </div>
            <button type="button" class="widget-mini-btn" data-action="select-year" data-year="${y.year}">Open &rarr;</button>
          </div>
          ${y.motto ? `<p class="year-bento-motto">${esc(y.motto)}</p>` : ''}
          <div class="compact-item-list">
            ${visible.length ? visible.map((g) => `
              <div class="compact-item${g.completed ? ' completed' : ''}">
                <button type="button" class="check-btn check-btn-sm${g.completed ? ' checked' : ''}" data-action="toggle-yearly-done" data-year="${y.year}" data-id="${esc(g.id)}" aria-label="${g.completed ? 'Mark to do' : 'Mark done'}">${g.completed ? iconSvg('check') : ''}</button>
                <span class="compact-title" data-action="edit-yearly" data-year="${y.year}" data-id="${esc(g.id)}">${esc(g.title)}</span>
              </div>`).join('') : '<p class="muted compact-empty">No matching goals.</p>'}
          </div>
        </article>`;
    }).join('');

    el.viewYearly.innerHTML = `
      <section class="widget" style="display:flex;align-items:center;flex-wrap:wrap;gap:12px;margin-bottom:16px;padding:14px 18px">
        <button type="button" class="btn btn-secondary btn-sm" data-action="select-year" data-year="${latest}">&larr; Back to ${latest}</button>
        <div class="hero-year-pills" style="flex:1 1 auto">${pills}</div>
        <button type="button" class="hero-pill hero-all-btn active" data-action="select-year" data-year="all">All</button>
        ${state.ui.yearlyCategory !== 'all'
          ? `<button type="button" class="active-filter-chip" data-action="clear-yearly-cat">${esc(state.ui.yearlyCategory)} &times;</button>`
          : ''}
        <button type="button" class="btn btn-primary btn-sm" data-action="open-new-year">+ Year</button>
      </section>
      <div class="years-grid">${cards}</div>`;
  }

  /* ── Follow-Up Bento View ── */
  function renderFollowUpView() {
    const all = state.data.followUp;
    const total = all.length;
    const done = all.filter((f) => f.completed).length;
    const open = total - done;
    const pct = fmtPct(done, total);
    const latestYear = getSortedYears()[0]?.year || new Date().getFullYear();

    const q = state.ui.search.trim();
    const isUnfiltered = !q && state.ui.followFilter === 'all' && state.ui.followGroup === 'all';
    const filtered = all.filter((f) => {
      if (state.ui.followFilter === 'todo' && f.completed) return false;
      if (state.ui.followFilter === 'done' && !f.completed) return false;
      if (state.ui.followGroup !== 'all' && f.group !== state.ui.followGroup) return false;
      if (q && !matchesSearch(f.title, `${f.group} ${f.notes}`)) return false;
      return true;
    });

    const groupChipsHtml = [
      `<button type="button" class="group-chip${state.ui.followGroup === 'all' ? ' active' : ''}" data-action="f-group" data-group="all">All <span>${total}</span></button>`,
      ...state.data.followUpGroups.map((grp) => {
        const items = all.filter((f) => f.group === grp);
        const grpOpen = items.filter((f) => !f.completed).length;
        const color = catColor(grp, state.data.followUpGroups);
        return `<button type="button" class="group-chip${state.ui.followGroup === grp ? ' active' : ''}" data-action="f-group" data-group="${esc(grp)}">
          <span class="cat-dot" style="background:${color}"></span>${esc(grp)} <span>${grpOpen}/${items.length}</span>
        </button>`;
      })
    ].join('');

    const addGroupFormHtml = state.ui.followAddGroupOpen
      ? `<form class="inline-add-form" id="inlineAddGroupForm">
           <input type="text" id="inlineAddGroupInput" maxlength="48" placeholder="New topic name…" required />
           <button type="submit" class="btn btn-primary btn-sm">Add</button>
           <button type="button" class="btn btn-secondary btn-sm" data-action="toggle-add-group">×</button>
         </form>`
      : '';

    const quickGrp = state.ui.quickGroup && state.data.followUpGroups.includes(state.ui.quickGroup)
      ? state.ui.quickGroup
      : (state.ui.followGroup !== 'all' ? state.ui.followGroup : state.data.followUpGroups[0] || 'General');

    const batchCount = state.ui.followSelected.size;
    const batchToolbarHtml = state.ui.followBatch
      ? `<div class="batch-toolbar">
           <span class="batch-count">${batchCount} selected</span>
           <button type="button" class="btn btn-secondary btn-sm" data-action="f-batch-select-all">Select All</button>
           <button type="button" class="btn btn-secondary btn-sm" data-action="f-batch-clear">Clear</button>
           <button type="button" class="btn btn-secondary btn-sm" data-action="f-batch-done">Done</button>
           <button type="button" class="btn btn-secondary btn-sm" data-action="f-batch-todo">To Do</button>
           <select class="batch-select" data-action="f-batch-group" aria-label="Change topic">
             <option value="">Topic…</option>
             ${state.data.followUpGroups.map((g) => `<option value="${esc(g)}">${esc(g)}</option>`).join('')}
           </select>
           <button type="button" class="btn btn-danger-ghost btn-sm" data-action="f-batch-delete">Delete</button>
         </div>`
      : '';

    let boardHtml = '';
    if (!filtered.length) {
      boardHtml = `<div class="empty-state">
        <p class="muted">${total ? 'No follow-up items match the current filter.' : 'Your follow-up queue is empty.'}</p>
        ${total ? '<button type="button" class="btn btn-secondary btn-sm" data-action="clear-follow-filters">Show all</button>' : ''}
      </div>`;
    } else if (state.ui.followMode === 'grouped' && state.ui.followGroup === 'all') {
      boardHtml = state.data.followUpGroups.map((grp) => {
        const items = filtered.filter((f) => f.group === grp);
        if (!items.length) return '';
        const color = catColor(grp, state.data.followUpGroups);
        const grpAll = all.filter((f) => f.group === grp);
        const grpDone = grpAll.filter((f) => f.completed).length;
        const grpMeta = state.ui.followFilter === 'todo'
          ? `${items.length} to do · ${grpDone}/${grpAll.length} done`
          : `${grpDone}/${grpAll.length} done`;
        return `
          <div class="group-section">
            <div class="group-header">
              <span style="display:inline-flex;align-items:center;gap:8px"><span class="cat-dot" style="background:${color}"></span>${esc(grp)}</span>
              <span class="muted">${grpMeta}</span>
            </div>
            <div class="item-list">
              ${items.map((f) => renderFollowRow(f, latestYear, false)).join('')}
            </div>
          </div>`;
      }).join('');
    } else {
      boardHtml = `<div class="item-list">${filtered.map((f) => renderFollowRow(f, latestYear, isUnfiltered)).join('')}</div>`;
    }

    el.viewFollowUp.innerHTML = `
      <div class="bento-row">
        <section class="widget widget-narrow">
          <div class="hero-main">
            <div class="hero-ring-wrap" style="width:72px;height:72px">
              ${ringSvg(72, 29, 6.5, pct, 'gradFollowRing', '#c58af9', '#8ab4f8', 'ring-svg" style="width:72px;height:72px')}
              <span class="hero-ring-pct" style="font-size:16px">${pct}%</span>
            </div>
            <div class="hero-info">
              <h2 class="widget-title widget-title-lg">Follow-Up</h2>
              <p class="hero-subtitle"><strong>${done}/${total}</strong> done &middot; ${open} pending</p>
              <div class="segmented segmented-sm" role="group" aria-label="Layout mode">
                <button type="button" class="seg-btn${state.ui.followMode === 'grouped' ? ' active' : ''}" data-action="f-mode" data-val="grouped">Grouped</button>
                <button type="button" class="seg-btn${state.ui.followMode === 'list' ? ' active' : ''}" data-action="f-mode" data-val="list">List</button>
              </div>
            </div>
          </div>
        </section>

        <section class="widget widget-wide">
          <div class="widget-head">
            <h3 class="widget-title">Topics</h3>
            <button type="button" class="widget-mini-btn" data-action="toggle-add-group">+ Topic</button>
          </div>
          ${addGroupFormHtml}
          <div class="group-chips">${groupChipsHtml}</div>
        </section>
      </div>

      <section class="widget widget-board">
        <form class="quick-add" id="followQuickAddForm">
          <input type="text" id="followQuickInput" maxlength="240" placeholder="Add a topic, tool, or idea to explore…" required />
          <select id="followQuickGroup" aria-label="Topic">
            ${state.data.followUpGroups.map((g) => `<option value="${esc(g)}"${g === quickGrp ? ' selected' : ''}>${esc(g)}</option>`).join('')}
          </select>
          <button type="submit" class="btn btn-primary">Add</button>
        </form>

        <div class="filter-bar">
          <div class="segmented" role="group" aria-label="Filter follow-ups">
            <button type="button" class="seg-btn${state.ui.followFilter === 'todo' ? ' active' : ''}" data-action="f-filter" data-val="todo">To Do</button>
            <button type="button" class="seg-btn${state.ui.followFilter === 'done' ? ' active' : ''}" data-action="f-filter" data-val="done">Done</button>
            <button type="button" class="seg-btn${state.ui.followFilter === 'all' ? ' active' : ''}" data-action="f-filter" data-val="all">All</button>
          </div>
          ${state.ui.followGroup !== 'all'
            ? `<button type="button" class="active-filter-chip" data-action="f-group" data-group="all">${esc(state.ui.followGroup)} &times;</button>`
            : ''}
          <div class="filter-bar-spacer"></div>
          <button type="button" class="btn btn-secondary btn-sm${state.ui.followBatch ? ' active' : ''}" data-action="toggle-f-batch">Bulk Edit</button>
        </div>

        ${batchToolbarHtml}
        ${boardHtml}
      </section>`;

    if (state.ui.followAddGroupOpen) {
      const inp = $('inlineAddGroupInput');
      if (inp) inp.focus();
    } else if (state.ui.inlineEdit && state.ui.inlineEdit.type === 'followup') {
      const inp = el.viewFollowUp.querySelector('.inline-title-input');
      if (inp) { inp.focus(); inp.select(); }
    }
  }

  function renderFollowRow(f, latestYear, canDrag) {
    const isEditing = state.ui.inlineEdit && state.ui.inlineEdit.type === 'followup' && state.ui.inlineEdit.id === f.id;
    const isSelected = state.ui.followSelected.has(f.id);
    const color = catColor(f.group, state.data.followUpGroups);
    const allowDrag = canDrag && !state.ui.followBatch && !isEditing;

    return `
      <div class="item-row${f.completed ? ' completed' : ''}${isSelected ? ' batch-selected' : ''}"
           data-accent-cat="${esc(f.group)}"
           data-item-type="followup"
           data-id="${esc(f.id)}"
           style="--row-accent:${color}"
           ${allowDrag ? 'draggable="true"' : ''}>
        ${state.ui.followBatch
          ? `<input type="checkbox" class="batch-check" data-action="f-batch-toggle" data-id="${esc(f.id)}" ${isSelected ? 'checked' : ''} aria-label="Select item" />`
          : (allowDrag ? `<span class="drag-handle" title="Drag to reorder" aria-hidden="true">${iconSvg('grip')}</span>` : '')}
        <button type="button" class="check-btn${f.completed ? ' checked' : ''}" data-action="toggle-follow-done" data-id="${esc(f.id)}" aria-label="${f.completed ? 'Mark as to do' : 'Mark as done'}">
          ${f.completed ? iconSvg('check') : ''}
        </button>
        <div class="item-body">
          <div class="item-main-line">
            ${isEditing
              ? `<input type="text" class="inline-title-input" maxlength="240" value="${esc(f.title)}" data-inline-type="followup" data-id="${esc(f.id)}" />`
              : `<span class="item-title" data-action="inline-edit" data-item-type="followup" data-id="${esc(f.id)}" title="Click to edit title">${esc(f.title)}</span>`}
            <button type="button" class="badge badge-interactive" data-action="cycle-group" data-cat="${esc(f.group)}" data-id="${esc(f.id)}" title="Click to cycle topic" style="--row-accent:${color}">${esc(f.group)}</button>
          </div>
          ${f.notes ? `<p class="item-note-preview">${esc(f.notes)}</p>` : ''}
        </div>
        <div class="row-actions">
          <button type="button" class="icon-action" data-action="promote-follow" data-id="${esc(f.id)}" title="Promote to ${latestYear}" aria-label="Promote to ${latestYear}">${iconSvg('promote')}</button>
          <button type="button" class="icon-action" data-action="edit-follow" data-id="${esc(f.id)}" title="Edit details" aria-label="Edit details">${iconSvg('edit')}</button>
          <button type="button" class="icon-action danger" data-action="delete-follow" data-id="${esc(f.id)}" title="Delete" aria-label="Delete">${iconSvg('trash')}</button>
        </div>
      </div>`;
  }

  /* ── Insights Observatory View (v6 — 6 Interactive Analysis Widgets) ── */
  const THEME_MATCHERS = [
    { name: 'Health & Fitness', query: 'Health', re: /exercise|fitness|workout|health|sleep|diet|doctor|wellbeing/i, color: '#81c995' },
    { name: 'Startup & Revenue', query: 'Startup', re: /startup|funding|revenue|contract|customer|product|launch|business/i, color: '#c58af9' },
    { name: 'Career & Growth', query: 'Career', re: /job|promotion|career|interview|role|consultant/i, color: '#8ab4f8' },
    { name: 'AI & Data Science', query: 'data', re: /data science|machine learning|python|github|ai|agentic|cloud|computer vision/i, color: '#7aa2f7' },
    { name: 'Study & Certs', query: 'Learning', re: /degree|master|course|certificate|qualification|exam|study|book|read/i, color: '#fdd663' },
    { name: 'Writing & Habits', query: 'Medium', re: /article|writing|blog|hobby|movie|mentorship|habit/i, color: '#f28b82' }
  ];

  function renderInsightsView() {
    const yearsDesc = getSortedYears();
    const yearsAsc = [...yearsDesc].reverse();
    const cats = state.data.yearlyCategories;
    const allGoals = yearsAsc.flatMap((y) => y.goals);
    const totalGoals = allGoals.length;
    const totalDone = allGoals.filter((g) => g.completed).length;
    const allPct = fmtPct(totalDone, totalGoals);

    const fTotal = state.data.followUp.length;
    const fDone = state.data.followUp.filter((f) => f.completed).length;
    const fLeft = fTotal - fDone;
    const fPct = fmtPct(fDone, fTotal);

    // Recent 4-year rate
    const recentYears = yearsDesc.slice(0, 4);
    const recTotal = recentYears.reduce((n, y) => n + y.goals.length, 0);
    const recDone = recentYears.reduce((n, y) => n + y.goals.filter((g) => g.completed).length, 0);
    const recPct = fmtPct(recDone, recTotal);
    const recSpan = recentYears.length > 1
      ? `${recentYears[recentYears.length - 1].year}–${String(recentYears[0].year).slice(-2)}`
      : (recentYears[0] ? String(recentYears[0].year) : '');

    // Peak year (ignoring 0-goal years, tie-break by done count)
    const nonEmptyYears = yearsDesc.filter((y) => y.goals.length > 0).map((y) => {
      const done = y.goals.filter((g) => g.completed).length;
      const tot = y.goals.length;
      return { year: y.year, done, tot, pct: fmtPct(done, tot) };
    });
    const peak = [...nonEmptyYears].sort((a, b) => (b.pct - a.pct) || (b.done - a.done) || (b.year - a.year))[0] || { year: '—', done: 0, tot: 0, pct: 0 };

    // Latest year vs all-time avg
    const latestY = yearsDesc[0] || { year: '—', goals: [] };
    const latestDone = latestY.goals.filter((g) => g.completed).length;
    const latestTot = latestY.goals.length;
    const latestPct = fmtPct(latestDone, latestTot);
    const deltaPts = latestPct - allPct;

    // 1. Top 4 Metric Widgets
    const kpiGridHtml = `
      <div class="analysis-kpi-grid">
        <div class="metric-widget">
          <div class="metric-eyebrow">All-Time Rate</div>
          <div class="metric-val">${allPct}%</div>
          <div class="metric-sub">${totalDone}/${totalGoals} done</div>
          ${recSpan ? `<span class="delta-pill neutral">${recSpan}: ${recPct}%</span>` : ''}
        </div>
        <button type="button" class="metric-widget" ${peak.tot ? `data-action="jump-year" data-year="${peak.year}"` : 'disabled'} style="text-align:left;cursor:pointer">
          <div class="metric-eyebrow">Peak Year</div>
          <div class="metric-val">${peak.year}</div>
          <div class="metric-sub">${peak.pct}% &middot; ${peak.done}/${peak.tot} done</div>
          <span class="delta-pill pos">Best finish</span>
        </button>
        <button type="button" class="metric-widget" ${latestTot ? `data-action="jump-year" data-year="${latestY.year}"` : 'disabled'} style="text-align:left;cursor:pointer">
          <div class="metric-eyebrow">Current &middot; ${latestY.year}</div>
          <div class="metric-val">${latestPct}%</div>
          <div class="metric-sub">${latestDone}/${latestTot} done</div>
          <span class="delta-pill ${deltaPts >= 0 ? 'pos' : 'warn'}">${deltaPts >= 0 ? '+' : ''}${deltaPts} pts vs avg</span>
        </button>
        <button type="button" class="metric-widget" data-action="jump-tab" data-tab="followup" style="text-align:left;cursor:pointer">
          <div class="metric-eyebrow">Follow-Up Velocity</div>
          <div class="metric-val">${fPct}%</div>
          <div class="metric-sub">${fDone}/${fTotal} done &middot; ${fLeft} left</div>
          <span class="delta-pill neutral">Open queue &rarr;</span>
        </button>
      </div>`;

    // 2. Target Trajectory / Cumulative Growth Chart
    const W = 780;
    const H = 264;
    const pad = { l: 50, r: 52, t: 24, b: 38 };
    const cw = W - pad.l - pad.r;
    const ch = H - pad.t - pad.b;
    const stepX = yearsAsc.length ? cw / yearsAsc.length : cw;
    const chartMode = state.ui.insightChartMode === 'cumulative' ? 'cumulative' : 'stacked';
    let trajInner = '';
    let trajLegend = '';

    if (chartMode === 'stacked') {
      const maxTotal = Math.max(1, ...yearsAsc.map((y) => y.goals.length));
      const barW = Math.min(44, stepX * 0.52);
      const gridLines = [0, 0.25, 0.5, 0.75, 1].map((t) => {
        const yy = pad.t + ch * (1 - t);
        const val = Math.round(maxTotal * t);
        return `<line x1="${pad.l}" y1="${yy.toFixed(1)}" x2="${W - pad.r}" y2="${yy.toFixed(1)}" stroke="rgba(148,163,184,0.14)" stroke-dasharray="${t === 0 ? '' : '3 4'}" />
                <text x="${pad.l - 10}" y="${(yy + 4).toFixed(1)}" text-anchor="end" font-family="var(--font-sans)" font-size="11" fill="var(--text-muted)">${val}</text>
                <text x="${W - pad.r + 10}" y="${(yy + 4).toFixed(1)}" text-anchor="start" font-family="var(--font-sans)" font-size="11" fill="var(--text-muted)">${Math.round(t * 100)}%</text>`;
      }).join('');

      const linePts = [];
      const bars = yearsAsc.map((y, i) => {
        const tot = y.goals.length;
        const done = y.goals.filter((g) => g.completed).length;
        const todo = tot - done;
        const pct = fmtPct(done, tot);
        const cx = pad.l + stepX * i + stepX / 2;
        const bx = cx - barW / 2;
        const doneH = (done / maxTotal) * ch;
        const todoH = (todo / maxTotal) * ch;
        const doneY = pad.t + ch - doneH;
        const todoY = doneY - todoH;
        const lineY = pad.t + ch * (1 - pct / 100);
        linePts.push([cx, lineY, y.year, done, tot, pct]);
        const tip = `${y.year}: ${done}/${tot} done (${pct}%) · ${todo} to do`;
        return `
          <g class="chart-bar-group" data-action="jump-year" data-year="${y.year}" data-tooltip="${esc(tip)}" style="cursor:pointer">
            ${todo > 0 ? `<rect x="${bx.toFixed(1)}" y="${todoY.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(0, todoH).toFixed(1)}" rx="6" fill="rgba(148,163,184,0.28)" />` : ''}
            ${done > 0 ? `<rect x="${bx.toFixed(1)}" y="${doneY.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(0, doneH).toFixed(1)}" rx="6" fill="url(#gradBarDone)" />` : ''}
            <text x="${cx.toFixed(1)}" y="${H - 12}" text-anchor="middle" font-family="var(--font-sans)" font-size="11" font-weight="600" fill="var(--text-secondary)">${y.year}</text>
          </g>`;
      }).join('');

      const poly = linePts.length > 1
        ? `<path d="${linePts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ')}" fill="none" stroke="#8ab4f8" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" filter="url(#glowSky)" />`
        : '';
      const nodes = linePts.map(([cx, cy, yr, done, tot, pct]) => `
        <g data-action="jump-year" data-year="${yr}" data-tooltip="${esc(`${yr}: ${pct}% (${done}/${tot})`)}" style="cursor:pointer">
          <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="8" fill="rgba(138,180,248,0.22)" />
          <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="4" fill="#8ab4f8" stroke="var(--bg, #0e1015)" stroke-width="2" />
        </g>`).join('');

      trajInner = `${gridLines}${bars}${poly}${nodes}`;
      trajLegend = `
        <span style="display:inline-flex;align-items:center;gap:6px"><i style="display:inline-block;width:9px;height:9px;border-radius:3px;background:linear-gradient(90deg,#8ab4f8,#81c995)"></i>Done</span>
        <span style="display:inline-flex;align-items:center;gap:6px"><i style="display:inline-block;width:9px;height:9px;border-radius:3px;background:rgba(148,163,184,0.35)"></i>To Do</span>
        <span style="display:inline-flex;align-items:center;gap:6px"><i style="display:inline-block;width:10px;height:2.5px;border-radius:2px;background:#8ab4f8"></i>Rate %</span>`;
    } else {
      // Cumulative Dual-Curve Area Chart
      let cumSet = 0;
      let cumDone = 0;
      const pts = yearsAsc.map((y, i) => {
        cumSet += y.goals.length;
        cumDone += y.goals.filter((g) => g.completed).length;
        const cx = pad.l + (yearsAsc.length > 1 ? (cw / (yearsAsc.length - 1)) * i : cw / 2);
        return { year: y.year, cumSet, cumDone, pct: fmtPct(cumDone, cumSet), cx };
      });
      const maxCum = Math.max(1, cumSet);
      const baseY = pad.t + ch;
      const gridLines = [0, 0.25, 0.5, 0.75, 1].map((t) => {
        const yy = pad.t + ch * (1 - t);
        return `<line x1="${pad.l}" y1="${yy.toFixed(1)}" x2="${W - pad.r}" y2="${yy.toFixed(1)}" stroke="rgba(148,163,184,0.14)" stroke-dasharray="${t === 0 ? '' : '3 4'}" />
                <text x="${pad.l - 10}" y="${(yy + 4).toFixed(1)}" text-anchor="end" font-family="var(--font-sans)" font-size="11" fill="var(--text-muted)">${Math.round(maxCum * t)}</text>`;
      }).join('');

      const toY = (v) => pad.t + ch * (1 - v / maxCum);
      const setLine = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.cx.toFixed(1)},${toY(p.cumSet).toFixed(1)}`).join(' ');
      const doneLine = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.cx.toFixed(1)},${toY(p.cumDone).toFixed(1)}`).join(' ');
      const setArea = pts.length ? `${setLine} L${pts[pts.length - 1].cx.toFixed(1)},${baseY.toFixed(1)} L${pts[0].cx.toFixed(1)},${baseY.toFixed(1)} Z` : '';
      const doneArea = pts.length ? `${doneLine} L${pts[pts.length - 1].cx.toFixed(1)},${baseY.toFixed(1)} L${pts[0].cx.toFixed(1)},${baseY.toFixed(1)} Z` : '';

      const xLabels = pts.map((p) =>
        `<text x="${p.cx.toFixed(1)}" y="${H - 12}" text-anchor="middle" font-family="var(--font-sans)" font-size="11" font-weight="600" fill="var(--text-secondary)">${p.year}</text>`
      ).join('');
      const dots = pts.map((p) => {
        const tip = `${p.year}: ${p.cumDone}/${p.cumSet} cumulative (${p.pct}%)`;
        return `<g data-action="jump-year" data-year="${p.year}" data-tooltip="${esc(tip)}" style="cursor:pointer">
          <circle cx="${p.cx.toFixed(1)}" cy="${toY(p.cumSet).toFixed(1)}" r="4" fill="#94a3b8" stroke="var(--bg, #0e1015)" stroke-width="1.5" />
          <circle cx="${p.cx.toFixed(1)}" cy="${toY(p.cumDone).toFixed(1)}" r="8" fill="rgba(129,201,149,0.22)" />
          <circle cx="${p.cx.toFixed(1)}" cy="${toY(p.cumDone).toFixed(1)}" r="4" fill="#81c995" stroke="var(--bg, #0e1015)" stroke-width="2" />
        </g>`;
      }).join('');

      trajInner = `
        ${gridLines}
        ${setArea ? `<path d="${setArea}" fill="rgba(148,163,184,0.18)" />` : ''}
        ${setLine ? `<path d="${setLine}" fill="none" stroke="#94a3b8" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />` : ''}
        ${doneArea ? `<path d="${doneArea}" fill="url(#gradCumDone)" />` : ''}
        ${doneLine ? `<path d="${doneLine}" fill="none" stroke="#81c995" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" filter="url(#glowSky)" />` : ''}
        ${xLabels}${dots}`;
      trajLegend = `
        <span style="display:inline-flex;align-items:center;gap:6px"><i style="display:inline-block;width:10px;height:2.5px;border-radius:2px;background:#94a3b8"></i>Targets Set</span>
        <span style="display:inline-flex;align-items:center;gap:6px"><i style="display:inline-block;width:10px;height:2.5px;border-radius:2px;background:linear-gradient(90deg,#8ab4f8,#81c995)"></i>Completed</span>`;
    }

    const trajSvg = `
      <div class="svg-chart-wrap" data-chart="trajectory">
        <svg viewBox="0 0 ${W} ${H}" width="100%" style="height:auto;display:block;" role="img" aria-label="Target trajectory chart">
          <defs>
            <linearGradient id="gradBarDone" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stop-color="#8ab4f8" />
              <stop offset="100%" stop-color="#81c995" />
            </linearGradient>
            <linearGradient id="gradCumDone" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stop-color="rgba(138,180,248,0.34)" />
              <stop offset="100%" stop-color="rgba(129,201,149,0.04)" />
            </linearGradient>
            <filter id="glowSky" x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="2.6" result="b" />
              <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
            </filter>
          </defs>
          ${trajInner}
        </svg>
        <div class="chart-tooltip" hidden></div>
      </div>`;

    // 3. Category Share Donut & Efficiency Bars
    const catStats = cats.map((c) => {
      const items = allGoals.filter((g) => g.category === c);
      const done = items.filter((g) => g.completed).length;
      return { name: c, count: items.length, done, pct: fmtPct(done, items.length), color: catColor(c, cats) };
    }).filter((c) => c.count > 0);

    let catBodyHtml = '';
    if (state.ui.insightCatMode === 'efficiency') {
      const sorted = [...catStats].sort((a, b) => (b.pct - a.pct) || (b.done - a.done));
      catBodyHtml = `<div class="eff-list">${sorted.map((c) => `
        <button type="button" class="eff-row" data-action="jump-all-cat" data-cat="${esc(c.name)}">
          <div class="eff-head">
            <span class="eff-label"><span class="cat-dot" style="background:${c.color}"></span>${esc(c.name)}</span>
            <span class="eff-val">${c.pct}% &middot; ${c.done}/${c.count}</span>
          </div>
          <div class="eff-track">
            <div class="eff-fill" style="width:${c.pct}%;background:${c.color}"></div>
          </div>
        </button>`).join('')}</div>`;
    } else {
      const dSize = 188;
      const dR = 68;
      const dCirc = 2 * Math.PI * dR;
      let offset = 0;
      const segs = catStats.map((c) => {
        const len = totalGoals ? (c.count / totalGoals) * dCirc : 0;
        const sharePct = fmtPct(c.count, totalGoals);
        const html = `<circle class="donut-seg" cx="${dSize / 2}" cy="${dSize / 2}" r="${dR}" fill="none" stroke="${c.color}" stroke-width="24"
          stroke-dasharray="${len.toFixed(2)} ${(dCirc - len).toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}"
          transform="rotate(-90 ${dSize / 2} ${dSize / 2})"
          data-action="jump-all-cat" data-cat="${esc(c.name)}" data-label="${esc(c.name)}" data-val="${c.count} (${sharePct}%)"
          style="cursor:pointer" />`;
        offset += len;
        return html;
      }).join('');
      const donutLegend = catStats.map((c) => `
        <button type="button" class="donut-legend-item" data-action="jump-all-cat" data-cat="${esc(c.name)}">
          <span style="display:inline-flex;align-items:center;gap:8px;min-width:0"><span class="cat-dot" style="background:${c.color}"></span><span>${esc(c.name)}</span></span>
          <span style="font-weight:700;color:var(--text);font-variant-numeric:tabular-nums">${c.done}/${c.count}</span>
        </button>`).join('');
      catBodyHtml = `
        <div class="donut-layout">
          <div class="donut-svg-wrap">
            <svg viewBox="0 0 ${dSize} ${dSize}" width="${dSize}" height="${dSize}" role="img" aria-label="Category share donut">
              <circle cx="${dSize / 2}" cy="${dSize / 2}" r="${dR}" fill="none" stroke="rgba(148,163,184,0.14)" stroke-width="24" />
              ${segs}
            </svg>
            <div class="donut-center-label" id="donutCenterLabel">
              <strong>${totalGoals}</strong>
              <span>goals</span>
            </div>
          </div>
          <div class="donut-legend">${donutLegend}</div>
        </div>`;
    }

    // 4. Recurring Themes & Focus Signals
    const themeStats = THEME_MATCHERS.map((m) => {
      const yearsHit = new Set();
      let count = 0;
      let done = 0;
      for (const y of yearsAsc) {
        for (const g of y.goals) {
          if (m.re.test(g.title)) {
            count += 1;
            if (g.completed) done += 1;
            yearsHit.add(y.year);
          }
        }
      }
      return { ...m, count, done, years: [...yearsHit].sort((a, b) => a - b) };
    }).filter((t) => t.count > 0).sort((a, b) => b.count - a.count).slice(0, 5);

    const strongest = [...catStats].sort((a, b) => (b.pct - a.pct) || (b.done - a.done))[0];
    const focus = [...catStats].sort((a, b) => (a.pct - b.pct) || (b.count - a.count))[0];

    const themesHtml = `
      <div class="theme-list">
        ${themeStats.map((t) => `
          <div class="theme-row">
            <div class="theme-head">
              <button type="button" class="theme-name" data-action="search-theme" data-query="${esc(t.query)}" title="Search goals for ${esc(t.name)}">
                <span class="cat-dot" style="background:${t.color}"></span>${esc(t.name)}
              </button>
              <span class="theme-stat">${t.done}/${t.count}</span>
            </div>
            <div class="theme-years">
              ${t.years.map((yr) => `<button type="button" class="year-tag" data-action="jump-year" data-year="${yr}">${yr}</button>`).join('')}
            </div>
          </div>`).join('')}
      </div>
      ${strongest && focus ? `
        <div class="callout-pair">
          <button type="button" class="callout-chip strong" data-action="jump-all-cat" data-cat="${esc(strongest.name)}">
            <span>Strongest</span>
            <strong>${esc(strongest.name)} ${strongest.pct}%</strong>
          </button>
          <button type="button" class="callout-chip focus" data-action="jump-all-cat" data-cat="${esc(focus.name)}">
            <span>Needs Focus</span>
            <strong>${esc(focus.name)} ${focus.pct}%</strong>
          </button>
        </div>` : ''}`;

    // 5. Year × Category Focus Heatmap (Volume | Rate %)
    const heatMode = state.ui.insightHeatMode === 'rate' ? 'rate' : 'volume';
    const maxCell = Math.max(1, ...cats.flatMap((c) => yearsAsc.map((y) => y.goals.filter((g) => g.category === c).length)));
    const heatHead = `<tr><th class="heatmap-row-head"></th>${yearsAsc.map((y) => `<th class="heatmap-col-head">${y.year}</th>`).join('')}</tr>`;
    const heatBody = cats.map((c) => {
      const cells = yearsAsc.map((y) => {
        const items = y.goals.filter((g) => g.category === c);
        const cnt = items.length;
        const done = items.filter((g) => g.completed).length;
        const cellPct = fmtPct(done, cnt);
        let level = 0;
        let label = '·';
        if (cnt > 0) {
          if (heatMode === 'rate') {
            level = cellPct === 0 ? 0 : cellPct <= 33 ? 1 : cellPct <= 66 ? 2 : cellPct < 100 ? 3 : 4;
            label = `${cellPct}%`;
          } else {
            level = Math.min(4, Math.ceil((cnt / maxCell) * 4));
            label = String(cnt);
          }
        }
        const tip = `${c} · ${y.year}: ${done}/${cnt} done${cnt ? ` (${cellPct}%)` : ''}`;
        return `<td>
          <button type="button" class="heatmap-cell${cnt ? ' clickable' : ''}" data-level="${level}"
                  ${cnt ? `data-action="jump-year-cat" data-year="${y.year}" data-cat="${esc(c)}"` : 'disabled'}
                  data-tooltip="${esc(tip)}" aria-label="${esc(tip)}">${label}</button>
        </td>`;
      }).join('');
      return `<tr><th class="heatmap-row-head"><span class="cat-dot" style="background:${catColor(c, cats)}"></span>${esc(c)}</th>${cells}</tr>`;
    }).join('');

    // 6a. Follow-Up Progress by Topic
    const followBars = state.data.followUpGroups.map((grp) => {
      const items = state.data.followUp.filter((f) => f.group === grp);
      const done = items.filter((f) => f.completed).length;
      const tot = items.length;
      const pct = fmtPct(done, tot);
      const rem = tot - done;
      const color = catColor(grp, state.data.followUpGroups);
      return `
        <button type="button" class="bar-row" data-action="jump-follow-group" data-group="${esc(grp)}">
          <div class="bar-row-head">
            <span class="cat-bar-name"><span class="cat-dot" style="background:${color}"></span>${esc(grp)}</span>
            <span class="cat-bar-count">${pct}% &middot; ${rem} left</span>
          </div>
          <div class="bar-row-track">
            <div class="bar-row-seg" style="width:${pct}%; background:${color}"></div>
          </div>
        </button>`;
    }).join('');

    // 6b. Year-by-Year Scorecard
    const scoreRows = yearsDesc.map((y) => {
      const tot = y.goals.length;
      const done = y.goals.filter((g) => g.completed).length;
      const pct = fmtPct(done, tot);
      const topMap = {};
      y.goals.forEach((g) => { topMap[g.category] = (topMap[g.category] || 0) + 1; });
      const topEntry = Object.entries(topMap).sort((a, b) => b[1] - a[1])[0];
      const topCat = topEntry ? topEntry[0] : '—';
      const topCol = topEntry ? catColor(topCat, cats) : 'var(--text-muted)';
      return `
        <tr data-action="jump-year" data-sc-year="${y.year}" data-year="${y.year}" style="cursor:pointer">
          <td><strong>${y.year}</strong></td>
          <td>${done}/${tot}</td>
          <td>
            <div style="display:flex;align-items:center;gap:8px">
              <div class="sc-bar-track"><div class="sc-bar-fill" style="width:${pct}%"></div></div>
              <span>${pct}%</span>
            </div>
          </td>
          <td>${topEntry ? `<span class="badge" data-cat="${esc(topCat)}" style="--row-accent:${topCol}">${esc(topCat)}</span>` : '—'}</td>
        </tr>`;
    }).join('');

    el.viewInsights.innerHTML = `
      ${kpiGridHtml}
      <div class="insights-bento">
        <section class="widget insight-card full">
          <div class="widget-head" style="flex-wrap:wrap;gap:10px">
            <div>
              <h3 class="widget-title">${chartMode === 'cumulative' ? 'Cumulative Growth' : 'Target Trajectory'}</h3>
              <p class="muted insight-sub">${chartMode === 'cumulative' ? 'Running totals of targets set vs completed over time' : `Stacked goals (Done vs To Do) &amp; completion rate across ${yearsAsc.length} years`} &middot; Click any year</p>
            </div>
            <div style="display:flex;align-items:center;flex-wrap:wrap;gap:12px">
              <div style="display:flex;align-items:center;gap:12px;font-size:11px;font-weight:600;color:var(--text-secondary)">${trajLegend}</div>
              <div class="widget-toggle" role="group" aria-label="Chart mode">
                <button type="button" class="wt-btn${chartMode === 'stacked' ? ' active' : ''}" data-action="insight-chart-mode" data-val="stacked">Stacked</button>
                <button type="button" class="wt-btn${chartMode === 'cumulative' ? ' active' : ''}" data-action="insight-chart-mode" data-val="cumulative">Cumulative</button>
              </div>
            </div>
          </div>
          ${trajSvg}
        </section>

        <section class="widget insight-card">
          <div class="widget-head">
            <h3 class="widget-title">${state.ui.insightCatMode === 'efficiency' ? 'Category Efficiency' : 'Category Share'}</h3>
            <div class="widget-toggle" role="group" aria-label="Category view">
              <button type="button" class="wt-btn${state.ui.insightCatMode === 'donut' ? ' active' : ''}" data-action="insight-cat-mode" data-val="donut">Share</button>
              <button type="button" class="wt-btn${state.ui.insightCatMode === 'efficiency' ? ' active' : ''}" data-action="insight-cat-mode" data-val="efficiency">Efficiency</button>
            </div>
          </div>
          ${catBodyHtml}
        </section>

        <section class="widget insight-card">
          <div class="widget-head">
            <h3 class="widget-title">Recurring Themes</h3>
            <span class="muted">Focus signals</span>
          </div>
          ${themesHtml}
        </section>

        <section class="widget insight-card full">
          <div class="widget-head" style="flex-wrap:wrap;gap:10px">
            <div>
              <h3 class="widget-title">Year &times; Category Focus Matrix</h3>
              <p class="muted insight-sub">${heatMode === 'rate' ? 'Cell intensity shows completion rate % per category &amp; year' : 'Cell intensity shows goal volume'} &middot; Click any cell to inspect</p>
            </div>
            <div class="widget-toggle" role="group" aria-label="Heatmap mode">
              <button type="button" class="wt-btn${heatMode === 'volume' ? ' active' : ''}" data-action="insight-heat-mode" data-val="volume">Volume</button>
              <button type="button" class="wt-btn${heatMode === 'rate' ? ' active' : ''}" data-action="insight-heat-mode" data-val="rate">Rate %</button>
            </div>
          </div>
          <div class="heatmap-wrap" data-chart="heatmap">
            <table class="heatmap-table${heatMode === 'rate' ? ' mode-rate' : ''}">
              <thead>${heatHead}</thead>
              <tbody>${heatBody}</tbody>
            </table>
            <div class="chart-tooltip" hidden></div>
          </div>
        </section>

        <section class="widget insight-card">
          <div class="widget-head">
            <h3 class="widget-title">Follow-Up by Topic</h3>
            <span class="muted">${fDone}/${fTotal} done</span>
          </div>
          <div class="bar-row-list">${followBars}</div>
        </section>

        <section class="widget insight-card">
          <div class="widget-head">
            <h3 class="widget-title">Year-by-Year Scorecard</h3>
            <span class="muted">${yearsDesc.length} years</span>
          </div>
          <div class="scorecard-wrap">
            <table class="scorecard-table">
              <thead>
                <tr><th>Year</th><th>Done</th><th>Rate</th><th>Top Focus</th></tr>
              </thead>
              <tbody>${scoreRows}</tbody>
            </table>
          </div>
        </section>
      </div>`;
  }

  /* ── Modals & Slide-Over Inspector Drawer ── */
  function openBackdrop(id) {
    const node = $(id);
    if (node) node.hidden = false;
  }

  function closeModal(id) {
    const node = $(id);
    if (node) node.hidden = true;
    if (id === 'itemModalBackdrop') {
      state.modalCtx = null;
      if (el.drawerNewCatWrap) el.drawerNewCatWrap.hidden = true;
      if (el.drawerNewYearWrap) el.drawerNewYearWrap.hidden = true;
    }
    if (id === 'confirmModalBackdrop') state.confirmCallback = null;
  }

  function closeMenus() {
    if (el.dataMenu) el.dataMenu.hidden = true;
    if (el.btnDataMenu) el.btnDataMenu.setAttribute('aria-expanded', 'false');
    if (state.ui.yearlyMoreOpen) {
      state.ui.yearlyMoreOpen = false;
      const m = el.viewYearly?.querySelector('.hero-more-menu');
      if (m) m.hidden = true;
    }
  }

  function fillDrawerOptions(type, selectedYear, selectedCat) {
    const years = getSortedYears();
    if (el.fieldItemYear) el.fieldItemYear.hidden = type !== 'yearly';
    if (el.itemYearSelect) {
      el.itemYearSelect.innerHTML = years.map((y) =>
        `<option value="${y.year}"${Number(y.year) === Number(selectedYear) ? ' selected' : ''}>${y.year}</option>`
      ).join('');
    }
    const list = type === 'followup' ? state.data.followUpGroups : state.data.yearlyCategories;
    if (el.itemCategoryLabel) el.itemCategoryLabel.textContent = type === 'followup' ? 'Topic' : 'Category';
    if (el.itemCategorySelect) {
      el.itemCategorySelect.innerHTML = list.map((c) =>
        `<option value="${esc(c)}"${c === selectedCat ? ' selected' : ''}>${esc(c)}</option>`
      ).join('');
    }
  }

  function openItemModal(ctx) {
    state.modalCtx = ctx;
    if (el.drawerNewCatWrap) el.drawerNewCatWrap.hidden = true;
    if (el.drawerNewCatInput) el.drawerNewCatInput.value = '';
    if (el.drawerNewYearWrap) el.drawerNewYearWrap.hidden = true;
    if (el.drawerNewYearInput) el.drawerNewYearInput.value = '';
    const isNew = ctx.mode === 'new';
    const type = isNew ? (ctx.type || (state.ui.tab === 'followup' ? 'followup' : 'yearly')) : ctx.mode === 'edit-followup' ? 'followup' : 'yearly';

    el.itemModalTitle.textContent = isNew ? 'New Item' : (type === 'followup' ? 'Edit Follow-Up' : 'Edit Goal');
    el.fieldItemType.hidden = !isNew;
    el.itemTypeSelect.value = type;
    el.btnModalDelete.hidden = isNew;
    el.btnModalDuplicate.hidden = isNew;
    el.btnModalSave.textContent = isNew ? 'Create' : 'Save';

    if (isNew) {
      const defYear = state.ui.selectedYear !== 'all' ? state.ui.selectedYear : getSortedYears()[0]?.year;
      const defCat = type === 'followup'
        ? (state.ui.followGroup !== 'all' ? state.ui.followGroup : state.data.followUpGroups[0])
        : (state.ui.yearlyCategory !== 'all' ? state.ui.yearlyCategory : state.data.yearlyCategories[0]);
      el.itemTitleInput.value = '';
      el.itemCompletedInput.checked = false;
      el.itemNotesInput.value = '';
      fillDrawerOptions(type, defYear, defCat);
    } else if (type === 'yearly') {
      const yObj = getYearObj(ctx.year);
      const item = yObj?.goals.find((g) => g.id === ctx.id);
      if (!item) return;
      el.itemTitleInput.value = item.title;
      el.itemCompletedInput.checked = item.completed;
      el.itemNotesInput.value = item.notes || '';
      fillDrawerOptions('yearly', yObj.year, item.category);
    } else {
      const item = state.data.followUp.find((f) => f.id === ctx.id);
      if (!item) return;
      el.itemTitleInput.value = item.title;
      el.itemCompletedInput.checked = item.completed;
      el.itemNotesInput.value = item.notes || '';
      fillDrawerOptions('followup', null, item.group);
    }

    openBackdrop('itemModalBackdrop');
    setTimeout(() => el.itemTitleInput.focus(), 40);
  }

  function addDrawerYear() {
    const num = Number(el.drawerNewYearInput?.value);
    if (!Number.isInteger(num) || num < 2000 || num > 2100) {
      showToast('Enter a valid year (2000–2100).', { kind: 'warn' });
      el.drawerNewYearInput?.focus();
      return;
    }
    const existing = getYearObj(num);
    if (!existing) {
      state.data.years.push({ year: num, motto: '', goals: [] });
      state.data.years.sort((a, b) => b.year - a.year);
      persistData();
      showToast(`Added year ${num}`);
    } else {
      showToast(`Selected existing ${num}`);
    }
    fillDrawerOptions('yearly', num, el.itemCategorySelect?.value);
    if (el.drawerNewYearInput) el.drawerNewYearInput.value = '';
    if (el.drawerNewYearWrap) el.drawerNewYearWrap.hidden = true;
  }

  function addDrawerCategory() {
    const raw = (el.drawerNewCatInput.value || '').trim();
    if (!raw) return;
    const type = (state.modalCtx && state.modalCtx.mode === 'new')
      ? el.itemTypeSelect.value
      : (state.modalCtx?.mode === 'edit-followup' ? 'followup' : 'yearly');
    const list = type === 'followup' ? state.data.followUpGroups : state.data.yearlyCategories;
    if (!list.includes(raw)) {
      list.push(raw);
      persistData();
    }
    fillDrawerOptions(type, el.itemYearSelect.value, raw);
    el.drawerNewCatInput.value = '';
    el.drawerNewCatWrap.hidden = true;
    showToast(`Added ${type === 'followup' ? 'topic' : 'category'} “${raw}”`);
  }

  function saveItemModal() {
    const ctx = state.modalCtx;
    if (!ctx) return;
    const title = el.itemTitleInput.value.trim();
    if (!title) return el.itemTitleInput.focus();
    const completed = Boolean(el.itemCompletedInput.checked);
    const notes = el.itemNotesInput.value.trim();
    const cat = el.itemCategorySelect.value;

    if (ctx.mode === 'new') {
      const type = el.itemTypeSelect.value;
      if (type === 'followup') {
        state.data.followUp.unshift({ id: uid('f'), title, group: cat || state.data.followUpGroups[0], completed, notes });
        state.ui.tab = 'followup';
      } else {
        const yObj = getYearObj(el.itemYearSelect.value) || getSortedYears()[0];
        if (!yObj) return;
        yObj.goals.unshift({ id: uid('g'), title, category: cat || state.data.yearlyCategories[0], completed, notes });
        state.ui.tab = 'yearly';
        state.ui.selectedYear = yObj.year;
      }
      showToast('Item created');
    } else if (ctx.mode === 'edit-yearly') {
      const fromYear = getYearObj(ctx.year);
      const idx = fromYear ? fromYear.goals.findIndex((g) => g.id === ctx.id) : -1;
      if (idx < 0) return;
      const item = fromYear.goals[idx];
      item.title = title;
      item.category = cat;
      item.completed = completed;
      item.notes = notes;
      const targetYear = getYearObj(el.itemYearSelect.value);
      if (targetYear && targetYear.year !== fromYear.year) {
        fromYear.goals.splice(idx, 1);
        targetYear.goals.unshift(item);
        state.ui.selectedYear = targetYear.year;
      }
      showToast('Goal saved');
    } else if (ctx.mode === 'edit-followup') {
      const item = state.data.followUp.find((f) => f.id === ctx.id);
      if (!item) return;
      item.title = title;
      item.group = cat;
      item.completed = completed;
      item.notes = notes;
      showToast('Follow-up saved');
    }

    persistData();
    closeModal('itemModalBackdrop');
    renderAll();
  }

  function duplicateModalItem() {
    const ctx = state.modalCtx;
    if (!ctx || ctx.mode === 'new') return;
    if (ctx.mode === 'edit-yearly') {
      const yObj = getYearObj(ctx.year);
      const item = yObj?.goals.find((g) => g.id === ctx.id);
      if (!item) return;
      const copy = { ...clone(item), id: uid('g'), title: `${item.title} (copy)`, completed: false };
      yObj.goals.unshift(copy);
    } else if (ctx.mode === 'edit-followup') {
      const item = state.data.followUp.find((f) => f.id === ctx.id);
      if (!item) return;
      const copy = { ...clone(item), id: uid('f'), title: `${item.title} (copy)`, completed: false };
      state.data.followUp.unshift(copy);
    }
    persistData();
    closeModal('itemModalBackdrop');
    renderAll();
    showToast('Duplicated item');
  }

  function deleteModalItem() {
    const ctx = state.modalCtx;
    if (!ctx || ctx.mode === 'new') return;
    saveSnapshotForUndo('Delete item');
    if (ctx.mode === 'edit-yearly') {
      const yObj = getYearObj(ctx.year);
      if (yObj) yObj.goals = yObj.goals.filter((g) => g.id !== ctx.id);
    } else if (ctx.mode === 'edit-followup') {
      state.data.followUp = state.data.followUp.filter((f) => f.id !== ctx.id);
    }
    persistData();
    closeModal('itemModalBackdrop');
    renderAll();
    showToast('Item deleted', { undo: true });
  }

  function openYearModal() {
    const years = getSortedYears();
    const nextYear = years.length ? years[0].year + 1 : new Date().getFullYear();
    el.yearNumberInput.value = String(nextYear);
    el.yearMottoInput.value = '';
    el.yearCarryOverInput.checked = false;
    if (years.length) {
      el.carryOverWrap.hidden = false;
      const openCount = years[0].goals.filter((g) => !g.completed).length;
      el.carryOverLabel.textContent = `Carry over ${openCount} open goal${openCount === 1 ? '' : 's'} from ${years[0].year}`;
    } else {
      el.carryOverWrap.hidden = true;
    }
    openBackdrop('yearModalBackdrop');
    setTimeout(() => el.yearNumberInput.focus(), 40);
  }

  function saveYearModal() {
    const num = Number(el.yearNumberInput.value);
    if (!Number.isInteger(num) || num < 2000 || num > 2100) {
      return showToast('Enter a valid year (2000–2100).', { kind: 'warn' });
    }
    if (getYearObj(num)) {
      state.ui.selectedYear = num;
      closeModal('yearModalBackdrop');
      renderAll();
      return showToast(`Switched to existing ${num}`);
    }
    const latest = getSortedYears()[0];
    const carry = el.yearCarryOverInput.checked && latest
      ? latest.goals.filter((g) => !g.completed).map((g) => ({
          id: uid('g'),
          title: g.title,
          category: g.category,
          completed: false,
          notes: g.notes || ''
        }))
      : [];
    state.data.years.push({ year: num, motto: el.yearMottoInput.value.trim(), goals: carry });
    state.data.years.sort((a, b) => b.year - a.year);
    state.ui.tab = 'yearly';
    state.ui.selectedYear = num;
    persistData();
    closeModal('yearModalBackdrop');
    renderAll();
    showToast(`Created ${num}${carry.length ? ` with ${carry.length} carried over` : ''}`);
  }

  function openConfirm(title, text, onOk) {
    el.confirmModalTitle.textContent = title;
    el.confirmModalText.textContent = text;
    state.confirmCallback = onOk;
    openBackdrop('confirmModalBackdrop');
  }

  function openSyncModal() {
    closeMenus();
    populateSyncForm();
    openBackdrop('syncModalBackdrop');
  }

  /* ── Inline Editing & Micro-Interactions ── */
  let inlineLock = false;
  function commitInlineEdit(input, cancel = false) {
    if (inlineLock || !state.ui.inlineEdit) return;
    inlineLock = true;
    const ctx = state.ui.inlineEdit;
    state.ui.inlineEdit = null;
    if (!cancel && input) {
      const val = input.value.trim();
      if (val) {
        if (ctx.type === 'yearly') {
          const g = getYearObj(ctx.year)?.goals.find((x) => x.id === ctx.id);
          if (g && g.title !== val) { g.title = val; persistData(); }
        } else {
          const f = state.data.followUp.find((x) => x.id === ctx.id);
          if (f && f.title !== val) { f.title = val; persistData(); }
        }
      }
    }
    renderAll();
    setTimeout(() => { inlineLock = false; }, 0);
  }

  function pulseCheckSparkle(btn) {
    if (!btn) return;
    btn.classList.remove('sparkle');
    void btn.offsetWidth;
    btn.classList.add('sparkle');
    setTimeout(() => btn.classList.remove('sparkle'), 480);
  }

  /* ── Delegated Actions ── */
  function handleClick(e) {
    // Close menus when clicking outside
    if (!e.target.closest('#dataDropdown') && el.dataMenu && !el.dataMenu.hidden) {
      el.dataMenu.hidden = true;
      el.btnDataMenu.setAttribute('aria-expanded', 'false');
    }
    if (!e.target.closest('.hero-more-wrap') && state.ui.yearlyMoreOpen) {
      state.ui.yearlyMoreOpen = false;
      const m = el.viewYearly?.querySelector('.hero-more-menu');
      if (m) m.hidden = true;
    }

    const closeBtn = e.target.closest('[data-close-modal]');
    if (closeBtn) return closeModal(closeBtn.getAttribute('data-close-modal'));
    if (e.target.classList.contains('modal-backdrop')) return closeModal(e.target.id);

    const tabBtn = e.target.closest('.tab-btn[data-tab], .mobile-nav-btn[data-tab]');
    if (tabBtn) {
      state.ui.tab = tabBtn.getAttribute('data-tab');
      state.ui.inlineEdit = null;
      state.ui.editingMotto = false;
      renderAll();
      return;
    }

    const actEl = e.target.closest('[data-action]');
    if (!actEl) return;
    const action = actEl.getAttribute('data-action');
    const id = actEl.getAttribute('data-id');
    const year = actEl.getAttribute('data-year');

    switch (action) {
      case 'select-year':
        if (!year) return;
        state.ui.selectedYear = year === 'all' ? 'all' : Number(year);
        state.ui.yearlySelected.clear();
        state.ui.editingMotto = false;
        state.ui.yearlyMoreOpen = false;
        state.ui.inlineEdit = null;
        renderAll();
        break;
      case 'toggle-hero-more':
        state.ui.yearlyMoreOpen = !state.ui.yearlyMoreOpen;
        {
          const m = el.viewYearly?.querySelector('.hero-more-menu');
          if (m) m.hidden = !state.ui.yearlyMoreOpen;
        }
        break;
      case 'edit-motto':
        state.ui.yearlyMoreOpen = false;
        state.ui.editingMotto = true;
        renderYearlyView();
        break;
      case 'cancel-motto':
        state.ui.editingMotto = false;
        renderYearlyView();
        break;
      case 'toggle-add-cat':
        state.ui.yearlyMoreOpen = false;
        state.ui.yearlyAddCatOpen = !state.ui.yearlyAddCatOpen;
        renderYearlyView();
        break;
      case 'open-new-year':
        state.ui.yearlyMoreOpen = false;
        openYearModal();
        break;
      case 'delete-year':
        state.ui.yearlyMoreOpen = false;
        openConfirm(`Delete ${year}?`, `Remove ${year} and all of its goals? You can undo right after.`, () => {
          saveSnapshotForUndo(`Delete ${year}`);
          state.data.years = state.data.years.filter((y) => y.year !== Number(year));
          state.ui.selectedYear = getSortedYears()[0]?.year || 'all';
          persistData();
          renderAll();
          showToast(`Deleted ${year}`, { undo: true });
        });
        break;
      case 'toggle-yearly-cat': {
        const cat = actEl.getAttribute('data-cat');
        state.ui.yearlyCategory = state.ui.yearlyCategory === cat ? 'all' : cat;
        renderYearlyView();
        break;
      }
      case 'clear-yearly-cat':
        state.ui.yearlyCategory = 'all';
        renderYearlyView();
        break;
      case 'clear-yearly-filters':
        state.ui.yearlyFilter = 'all';
        state.ui.yearlyCategory = 'all';
        state.ui.search = '';
        if (el.globalSearch) el.globalSearch.value = '';
        renderAll();
        break;
      case 'y-filter':
        state.ui.yearlyFilter = actEl.getAttribute('data-val');
        renderYearlyView();
        break;
      case 'toggle-y-batch':
        state.ui.yearlyBatch = !state.ui.yearlyBatch;
        if (!state.ui.yearlyBatch) state.ui.yearlySelected.clear();
        renderYearlyView();
        break;
      case 'y-batch-select-all': {
        const yObj = getYearObj(state.ui.selectedYear);
        if (!yObj) return;
        yObj.goals.forEach((g) => {
          if (state.ui.yearlyFilter === 'todo' && g.completed) return;
          if (state.ui.yearlyFilter === 'done' && !g.completed) return;
          if (state.ui.yearlyCategory !== 'all' && g.category !== state.ui.yearlyCategory) return;
          if (!matchesSearch(g.title, `${g.category} ${g.notes} ${yObj.year}`)) return;
          state.ui.yearlySelected.add(g.id);
        });
        renderYearlyView();
        break;
      }
      case 'y-batch-clear':
        state.ui.yearlySelected.clear();
        renderYearlyView();
        break;
      case 'y-batch-done':
      case 'y-batch-todo': {
        const yObj = getYearObj(state.ui.selectedYear);
        if (!yObj || !state.ui.yearlySelected.size) return;
        const done = action === 'y-batch-done';
        yObj.goals.forEach((g) => { if (state.ui.yearlySelected.has(g.id)) g.completed = done; });
        persistData();
        renderAll();
        showToast(`Marked ${state.ui.yearlySelected.size} as ${done ? 'done' : 'to do'}`);
        break;
      }
      case 'y-batch-delete': {
        const yObj = getYearObj(state.ui.selectedYear);
        if (!yObj || !state.ui.yearlySelected.size) return;
        const n = state.ui.yearlySelected.size;
        saveSnapshotForUndo(`Delete ${n} goals`);
        yObj.goals = yObj.goals.filter((g) => !state.ui.yearlySelected.has(g.id));
        state.ui.yearlySelected.clear();
        persistData();
        renderAll();
        showToast(`Deleted ${n} goals`, { undo: true });
        break;
      }
      case 'toggle-yearly-done': {
        const g = getYearObj(year)?.goals.find((x) => x.id === id);
        if (!g) return;
        g.completed = !g.completed;
        persistData();
        renderAll();
        if (g.completed) {
          const btn = document.querySelector(`.check-btn[data-action="toggle-yearly-done"][data-id="${CSS.escape(id)}"]`);
          pulseCheckSparkle(btn);
        }
        break;
      }
      case 'cycle-cat': {
        const g = getYearObj(year)?.goals.find((x) => x.id === id);
        if (!g) return;
        const cats = state.data.yearlyCategories;
        g.category = cats[(cats.indexOf(g.category) + 1) % cats.length];
        persistData();
        renderYearlyView();
        break;
      }
      case 'inline-edit': {
        const type = actEl.getAttribute('data-item-type');
        state.ui.inlineEdit = { type, year: year ? Number(year) : null, id };
        if (type === 'yearly') renderYearlyView();
        else renderFollowUpView();
        break;
      }
      case 'move-yearly': {
        const yObj = getYearObj(year);
        if (!yObj) return;
        const idx = yObj.goals.findIndex((g) => g.id === id);
        const dir = Number(actEl.getAttribute('data-dir'));
        const next = idx + dir;
        if (idx < 0 || next < 0 || next >= yObj.goals.length) return;
        const [moved] = yObj.goals.splice(idx, 1);
        yObj.goals.splice(next, 0, moved);
        persistData();
        renderYearlyView();
        break;
      }
      case 'edit-yearly':
        openItemModal({ mode: 'edit-yearly', year: Number(year), id });
        break;
      case 'delete-yearly': {
        const yObj = getYearObj(year);
        if (!yObj) return;
        saveSnapshotForUndo('Delete goal');
        yObj.goals = yObj.goals.filter((g) => g.id !== id);
        persistData();
        renderAll();
        showToast('Goal deleted', { undo: true });
        break;
      }
      case 'jump-tab':
        state.ui.tab = actEl.getAttribute('data-tab');
        renderAll();
        break;
      case 'jump-year':
        state.ui.tab = 'yearly';
        state.ui.selectedYear = Number(year);
        state.ui.yearlyCategory = 'all';
        renderAll();
        break;
      case 'jump-cat':
        state.ui.tab = 'yearly';
        if (state.ui.selectedYear === 'all') state.ui.selectedYear = getSortedYears()[0]?.year || 'all';
        state.ui.yearlyCategory = actEl.getAttribute('data-cat');
        renderAll();
        break;
      case 'jump-year-cat':
        state.ui.tab = 'yearly';
        state.ui.selectedYear = Number(year);
        state.ui.yearlyCategory = actEl.getAttribute('data-cat');
        renderAll();
        break;
      case 'jump-all-cat':
        state.ui.tab = 'yearly';
        state.ui.selectedYear = 'all';
        state.ui.yearlyCategory = actEl.getAttribute('data-cat');
        renderAll();
        break;
      case 'insight-chart-mode':
        state.ui.insightChartMode = actEl.getAttribute('data-val');
        renderInsightsView();
        break;
      case 'insight-cat-mode':
        state.ui.insightCatMode = actEl.getAttribute('data-val');
        renderInsightsView();
        break;
      case 'insight-heat-mode':
        state.ui.insightHeatMode = actEl.getAttribute('data-val');
        renderInsightsView();
        break;
      case 'search-theme': {
        const q = actEl.getAttribute('data-query') || '';
        state.ui.search = q;
        if (el.globalSearch) el.globalSearch.value = q;
        state.ui.tab = 'yearly';
        state.ui.selectedYear = 'all';
        state.ui.yearlyCategory = 'all';
        renderAll();
        break;
      }
      case 'jump-follow-group':
        state.ui.tab = 'followup';
        state.ui.followGroup = actEl.getAttribute('data-group');
        state.ui.followFilter = 'all';
        renderAll();
        break;
      case 'f-group':
        state.ui.followGroup = actEl.getAttribute('data-group');
        renderFollowUpView();
        break;
      case 'f-filter':
        state.ui.followFilter = actEl.getAttribute('data-val');
        renderFollowUpView();
        break;
      case 'f-mode':
        state.ui.followMode = actEl.getAttribute('data-val');
        renderFollowUpView();
        break;
      case 'toggle-add-group':
        state.ui.followAddGroupOpen = !state.ui.followAddGroupOpen;
        renderFollowUpView();
        break;
      case 'clear-follow-filters':
        state.ui.followFilter = 'all';
        state.ui.followGroup = 'all';
        state.ui.search = '';
        if (el.globalSearch) el.globalSearch.value = '';
        renderAll();
        break;
      case 'toggle-f-batch':
        state.ui.followBatch = !state.ui.followBatch;
        if (!state.ui.followBatch) state.ui.followSelected.clear();
        renderFollowUpView();
        break;
      case 'f-batch-select-all':
        state.data.followUp.forEach((f) => {
          if (state.ui.followFilter === 'todo' && f.completed) return;
          if (state.ui.followFilter === 'done' && !f.completed) return;
          if (state.ui.followGroup !== 'all' && f.group !== state.ui.followGroup) return;
          if (!matchesSearch(f.title, `${f.group} ${f.notes}`)) return;
          state.ui.followSelected.add(f.id);
        });
        renderFollowUpView();
        break;
      case 'f-batch-clear':
        state.ui.followSelected.clear();
        renderFollowUpView();
        break;
      case 'f-batch-done':
      case 'f-batch-todo': {
        if (!state.ui.followSelected.size) return;
        const done = action === 'f-batch-done';
        state.data.followUp.forEach((f) => { if (state.ui.followSelected.has(f.id)) f.completed = done; });
        persistData();
        renderAll();
        showToast(`Marked ${state.ui.followSelected.size} as ${done ? 'done' : 'to do'}`);
        break;
      }
      case 'f-batch-delete': {
        if (!state.ui.followSelected.size) return;
        const n = state.ui.followSelected.size;
        saveSnapshotForUndo(`Delete ${n} follow-ups`);
        state.data.followUp = state.data.followUp.filter((f) => !state.ui.followSelected.has(f.id));
        state.ui.followSelected.clear();
        persistData();
        renderAll();
        showToast(`Deleted ${n} follow-ups`, { undo: true });
        break;
      }
      case 'toggle-follow-done': {
        const f = state.data.followUp.find((x) => x.id === id);
        if (!f) return;
        f.completed = !f.completed;
        persistData();
        renderAll();
        if (f.completed) {
          const btn = document.querySelector(`.check-btn[data-action="toggle-follow-done"][data-id="${CSS.escape(id)}"]`);
          pulseCheckSparkle(btn);
        }
        break;
      }
      case 'cycle-group': {
        const f = state.data.followUp.find((x) => x.id === id);
        if (!f) return;
        const gs = state.data.followUpGroups;
        f.group = gs[(gs.indexOf(f.group) + 1) % gs.length];
        persistData();
        renderFollowUpView();
        break;
      }
      case 'promote-follow': {
        const f = state.data.followUp.find((x) => x.id === id);
        const latest = getSortedYears()[0];
        if (!f || !latest) return;
        const cat = state.data.yearlyCategories.includes('Learning') ? 'Learning' : state.data.yearlyCategories[0];
        latest.goals.unshift({ id: uid('g'), title: f.title, category: cat, completed: false, notes: f.notes || `Promoted from ${f.group}` });
        persistData();
        updateChromeCounts();
        showToast(`Promoted “${f.title}” to ${latest.year}`);
        break;
      }
      case 'edit-follow':
        openItemModal({ mode: 'edit-followup', id });
        break;
      case 'delete-follow':
        saveSnapshotForUndo('Delete follow-up');
        state.data.followUp = state.data.followUp.filter((f) => f.id !== id);
        persistData();
        renderAll();
        showToast('Follow-up deleted', { undo: true });
        break;
      default:
        break;
    }
  }

  function handleChange(e) {
    const t = e.target;
    const action = t.getAttribute('data-action');
    if (action === 'y-batch-toggle') {
      const id = t.getAttribute('data-id');
      if (t.checked) state.ui.yearlySelected.add(id);
      else state.ui.yearlySelected.delete(id);
      renderYearlyView();
    } else if (action === 'f-batch-toggle') {
      const id = t.getAttribute('data-id');
      if (t.checked) state.ui.followSelected.add(id);
      else state.ui.followSelected.delete(id);
      renderFollowUpView();
    } else if (action === 'y-batch-cat' && t.value) {
      const yObj = getYearObj(state.ui.selectedYear);
      if (yObj) {
        yObj.goals.forEach((g) => { if (state.ui.yearlySelected.has(g.id)) g.category = t.value; });
        persistData();
        renderAll();
        showToast(`Updated category to ${t.value}`);
      }
    } else if (action === 'y-batch-move' && t.value) {
      const fromY = getYearObj(state.ui.selectedYear);
      const toY = getYearObj(t.value);
      if (fromY && toY && fromY.year !== toY.year) {
        const moving = fromY.goals.filter((g) => state.ui.yearlySelected.has(g.id));
        fromY.goals = fromY.goals.filter((g) => !state.ui.yearlySelected.has(g.id));
        toY.goals.unshift(...moving);
        state.ui.yearlySelected.clear();
        persistData();
        renderAll();
        showToast(`Moved ${moving.length} goal${moving.length === 1 ? '' : 's'} to ${toY.year}`);
      }
    } else if (action === 'f-batch-group' && t.value) {
      state.data.followUp.forEach((f) => { if (state.ui.followSelected.has(f.id)) f.group = t.value; });
      persistData();
      renderAll();
      showToast(`Moved topic to ${t.value}`);
    } else if (t.id === 'yearlyQuickCat') {
      state.ui.quickCat = t.value;
    } else if (t.id === 'followQuickGroup') {
      state.ui.quickGroup = t.value;
    }
  }

  function handleSubmit(e) {
    const id = e.target.id;
    if (id === 'yearlyQuickAddForm') {
      e.preventDefault();
      const inp = $('yearlyQuickInput');
      const catSel = $('yearlyQuickCat');
      const title = (inp?.value || '').trim();
      const yObj = getYearObj(state.ui.selectedYear);
      if (!title || !yObj) return;
      const cat = catSel?.value || state.data.yearlyCategories[0];
      state.ui.quickCat = cat;
      yObj.goals.unshift({ id: uid('g'), title, category: cat, completed: false, notes: '' });
      persistData();
      renderAll();
      setTimeout(() => $('yearlyQuickInput')?.focus(), 0);
    } else if (id === 'followQuickAddForm') {
      e.preventDefault();
      const inp = $('followQuickInput');
      const grpSel = $('followQuickGroup');
      const title = (inp?.value || '').trim();
      if (!title) return;
      const grp = grpSel?.value || state.data.followUpGroups[0];
      state.ui.quickGroup = grp;
      state.data.followUp.unshift({ id: uid('f'), title, group: grp, completed: false, notes: '' });
      persistData();
      renderAll();
      setTimeout(() => $('followQuickInput')?.focus(), 0);
    } else if (id === 'mottoEditForm') {
      e.preventDefault();
      const yObj = getYearObj(state.ui.selectedYear);
      if (yObj) {
        yObj.motto = ($('mottoEditInput')?.value || '').trim();
        persistData();
      }
      state.ui.editingMotto = false;
      renderYearlyView();
    } else if (id === 'inlineAddCatForm') {
      e.preventDefault();
      const name = ($('inlineAddCatInput')?.value || '').trim();
      if (name && !state.data.yearlyCategories.includes(name)) {
        state.data.yearlyCategories.push(name);
        persistData();
        showToast(`Added category “${name}”`);
      }
      state.ui.yearlyAddCatOpen = false;
      renderYearlyView();
    } else if (id === 'inlineAddGroupForm') {
      e.preventDefault();
      const name = ($('inlineAddGroupInput')?.value || '').trim();
      if (name && !state.data.followUpGroups.includes(name)) {
        state.data.followUpGroups.push(name);
        persistData();
        showToast(`Added topic “${name}”`);
      }
      state.ui.followAddGroupOpen = false;
      renderFollowUpView();
    } else if (id === 'itemModalForm') {
      e.preventDefault();
      saveItemModal();
    } else if (id === 'yearModalForm') {
      e.preventDefault();
      saveYearModal();
    } else if (id === 'syncModalForm') {
      e.preventDefault();
      pushToGitHub(false);
    }
  }

  /* ── Chart Tooltips & Donut Readout ── */
  function handlePointerMove(e) {
    const seg = e.target.closest('.donut-seg');
    const center = $('donutCenterLabel');
    if (center) {
      if (seg) {
        center.innerHTML = `<strong>${esc(seg.getAttribute('data-val'))}</strong><span>${esc(seg.getAttribute('data-label'))}</span>`;
      } else if (e.target.closest('#viewInsights')) {
        const tot = state.data.years.reduce((n, y) => n + y.goals.length, 0);
        center.innerHTML = `<strong>${tot}</strong><span>goals</span>`;
      }
    }

    const wrap = e.target.closest('[data-chart]');
    document.querySelectorAll('.chart-tooltip').forEach((tt) => {
      if (!wrap || !wrap.contains(tt)) tt.hidden = true;
    });
    if (!wrap) return;
    const tipTarget = e.target.closest('[data-tooltip]');
    const tt = wrap.querySelector('.chart-tooltip');
    if (!tt) return;
    if (!tipTarget) { tt.hidden = true; return; }
    const rect = wrap.getBoundingClientRect();
    tt.textContent = tipTarget.getAttribute('data-tooltip');
    tt.hidden = false;
    const x = Math.min(rect.width - 140, Math.max(8, e.clientX - rect.left + 12));
    const y = Math.max(8, e.clientY - rect.top - 32);
    tt.style.left = `${x}px`;
    tt.style.top = `${y}px`;
  }

  /* ── Drag-and-Drop Reorder ── */
  function bindDrag() {
    document.addEventListener('dragstart', (e) => {
      const row = e.target.closest('.item-row[draggable="true"]');
      if (!row) return;
      state.dragCtx = {
        type: row.getAttribute('data-item-type'),
        year: row.getAttribute('data-year'),
        id: row.getAttribute('data-id')
      };
      row.classList.add('dragging');
      e.dataTransfer.effectAllowed = 'move';
      try { e.dataTransfer.setData('text/plain', state.dragCtx.id); } catch (_) {}
    });

    document.addEventListener('dragover', (e) => {
      if (!state.dragCtx) return;
      const row = e.target.closest('.item-row[draggable="true"]');
      if (!row || row.getAttribute('data-item-type') !== state.dragCtx.type) return;
      if (row.getAttribute('data-id') === state.dragCtx.id) return;
      e.preventDefault();
      const rect = row.getBoundingClientRect();
      const after = e.clientY > rect.top + rect.height / 2;
      row.classList.toggle('drag-over-bottom', after);
      row.classList.toggle('drag-over-top', !after);
    });

    document.addEventListener('dragleave', (e) => {
      const row = e.target.closest('.item-row');
      if (row) row.classList.remove('drag-over-top', 'drag-over-bottom');
    });

    document.addEventListener('drop', (e) => {
      if (!state.dragCtx) return;
      const row = e.target.closest('.item-row[draggable="true"]');
      if (!row || row.getAttribute('data-item-type') !== state.dragCtx.type) return;
      const targetId = row.getAttribute('data-id');
      if (!targetId || targetId === state.dragCtx.id) return;
      e.preventDefault();
      const rect = row.getBoundingClientRect();
      const after = e.clientY > rect.top + rect.height / 2;
      const list = state.dragCtx.type === 'yearly'
        ? getYearObj(state.dragCtx.year)?.goals
        : state.data.followUp;
      if (!list) return;
      const fromIdx = list.findIndex((x) => x.id === state.dragCtx.id);
      if (fromIdx < 0) return;
      const [moved] = list.splice(fromIdx, 1);
      let toIdx = list.findIndex((x) => x.id === targetId);
      if (after) toIdx += 1;
      list.splice(toIdx, 0, moved);
      state.dragCtx = null;
      persistData();
      renderAll();
    });

    document.addEventListener('dragend', () => {
      state.dragCtx = null;
      document.querySelectorAll('.dragging, .drag-over-top, .drag-over-bottom')
        .forEach((n) => n.classList.remove('dragging', 'drag-over-top', 'drag-over-bottom'));
    });
  }

  /* ── Keyboard & Static Controls ── */
  function bindStaticEvents() {
    el.saveStatus?.addEventListener('click', openSyncModal);
    el.btnThemeToggle?.addEventListener('click', toggleTheme);
    el.btnQuickNew?.addEventListener('click', () => openItemModal({ mode: 'new' }));
    el.btnMobileFab?.addEventListener('click', () => openItemModal({ mode: 'new' }));
    el.btnCloudSync?.addEventListener('click', openSyncModal);
    el.btnOpenCloudSync?.addEventListener('click', openSyncModal);

    el.btnDataMenu?.addEventListener('click', (e) => {
      e.stopPropagation();
      const open = el.dataMenu.hidden;
      el.dataMenu.hidden = !open;
      el.btnDataMenu.setAttribute('aria-expanded', String(open));
    });
    el.btnLinkFile?.addEventListener('click', () => { closeMenus(); linkFile(); });
    el.btnUnlinkFile?.addEventListener('click', () => { closeMenus(); unlinkFile(); });
    el.btnExportJson?.addEventListener('click', () => { closeMenus(); exportJson(); });
    el.btnImportJson?.addEventListener('click', () => { closeMenus(); el.importFileInput?.click(); });
    el.importFileInput?.addEventListener('change', (e) => {
      importJsonFile(e.target.files?.[0]);
      e.target.value = '';
    });
    el.btnExportMd?.addEventListener('click', () => { closeMenus(); exportMarkdown(); });
    el.btnResetSeed?.addEventListener('click', () => {
      closeMenus();
      openConfirm('Reset to initial data?', 'Replace current local data with the original seed dataset? You can undo right after.', () => {
        saveSnapshotForUndo('Reset to seed data');
        state.data = normalizeData(window.INITIAL_PLAN_DATA || {});
        ensureActiveYear();
        persistData();
        renderAll();
        showToast('Restored initial data', { undo: true });
      });
    });

    el.globalSearch?.addEventListener('input', () => {
      state.ui.search = el.globalSearch.value;
      renderAll();
    });
    el.btnMobileSearch?.addEventListener('click', () => {
      const open = document.body.classList.toggle('mobile-search-open');
      el.btnMobileSearch.setAttribute('aria-expanded', String(open));
      if (open) setTimeout(() => el.globalSearch?.focus(), 20);
    });
    const clearSearch = () => {
      state.ui.search = '';
      if (el.globalSearch) el.globalSearch.value = '';
      if (document.body.classList.contains('mobile-search-open')) {
        document.body.classList.remove('mobile-search-open');
        el.btnMobileSearch?.setAttribute('aria-expanded', 'false');
      }
      renderAll();
    };
    el.searchClear?.addEventListener('click', clearSearch);
    el.searchBannerClear?.addEventListener('click', clearSearch);

    // Drawer controls
    el.itemTypeSelect?.addEventListener('change', () => {
      const t = el.itemTypeSelect.value;
      const defCat = t === 'followup' ? state.data.followUpGroups[0] : state.data.yearlyCategories[0];
      fillDrawerOptions(t, el.itemYearSelect.value || getSortedYears()[0]?.year, defCat);
      if (el.drawerNewCatWrap) el.drawerNewCatWrap.hidden = true;
    });
    el.btnDrawerAddCat?.addEventListener('click', () => {
      const hidden = el.drawerNewCatWrap.hidden;
      el.drawerNewCatWrap.hidden = !hidden;
      if (hidden) el.drawerNewCatInput?.focus();
    });
    el.btnDrawerNewCatSave?.addEventListener('click', addDrawerCategory);
    el.drawerNewCatInput?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); addDrawerCategory(); }
    });
    el.btnDrawerAddYear?.addEventListener('click', () => {
      if (!el.drawerNewYearWrap) return;
      const opening = el.drawerNewYearWrap.hidden;
      el.drawerNewYearWrap.hidden = !opening;
      if (opening && el.drawerNewYearInput) {
        const nextYr = (getSortedYears()[0]?.year || new Date().getFullYear()) + 1;
        el.drawerNewYearInput.value = String(nextYr);
        el.drawerNewYearInput.focus();
        el.drawerNewYearInput.select();
      }
    });
    el.btnDrawerNewYearSave?.addEventListener('click', addDrawerYear);
    el.drawerNewYearInput?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); addDrawerYear(); }
    });
    el.btnModalDuplicate?.addEventListener('click', duplicateModalItem);
    el.btnModalDelete?.addEventListener('click', deleteModalItem);

    // Confirm modal
    el.btnConfirmOk?.addEventListener('click', () => {
      const cb = state.confirmCallback;
      closeModal('confirmModalBackdrop');
      if (typeof cb === 'function') cb();
    });

    // Sync modal
    el.btnToggleTokenVis?.addEventListener('click', () => {
      const isPwd = el.syncTokenInput.type === 'password';
      el.syncTokenInput.type = isPwd ? 'text' : 'password';
      el.btnToggleTokenVis.textContent = isPwd ? 'Hide' : 'Show';
    });
    ['syncOwnerInput', 'syncRepoInput', 'syncBranchInput', 'syncPathInput', 'syncTokenInput', 'syncAutoToggle']
      .forEach((key) => el[key]?.addEventListener('change', readSyncFormIntoConfig));
    el.btnSyncTest?.addEventListener('click', testConnection);
    el.btnSyncPull?.addEventListener('click', pullFromGitHub);
    el.btnSyncPush?.addEventListener('click', () => pushToGitHub(false));
    el.btnCopySyncLink?.addEventListener('click', copyPairLink);
    el.btnSyncDisconnect?.addEventListener('click', disconnectGitHub);

    // Global delegation
    document.addEventListener('click', handleClick);
    document.addEventListener('change', handleChange);
    document.addEventListener('submit', handleSubmit);
    document.addEventListener('mousemove', handlePointerMove);

    document.addEventListener('keydown', (e) => {
      const inlineInp = e.target.closest?.('.inline-title-input');
      if (inlineInp) {
        if (e.key === 'Enter') { e.preventDefault(); commitInlineEdit(inlineInp, false); }
        else if (e.key === 'Escape') { e.preventDefault(); commitInlineEdit(inlineInp, true); }
        return;
      }
      if (e.target.id === 'mottoEditInput' && e.key === 'Escape') {
        state.ui.editingMotto = false;
        renderYearlyView();
        return;
      }
      if (e.key === 'Escape') {
        closeMenus();
        if (document.body.classList.contains('mobile-search-open')) {
          document.body.classList.remove('mobile-search-open');
          el.btnMobileSearch?.setAttribute('aria-expanded', 'false');
        }
        ['itemModalBackdrop', 'yearModalBackdrop', 'syncModalBackdrop', 'confirmModalBackdrop']
          .forEach((id) => { if (!$(id)?.hidden) closeModal(id); });
        return;
      }
      const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '');
      if (typing) return;
      if (e.key === '/') {
        e.preventDefault();
        el.globalSearch?.focus();
      } else if (e.key === 'n' || e.key === 'N') {
        e.preventDefault();
        openItemModal({ mode: 'new' });
      }
    });

    let cancellingMotto = false;
    document.addEventListener('mousedown', (e) => {
      if (e.target.closest?.('[data-action="cancel-motto"]')) cancellingMotto = true;
    });

    function commitMottoIfActive() {
      if (!state.ui.editingMotto) return;
      const mInp = $('mottoEditInput');
      if (!mInp) return;
      const yObj = getYearObj(state.ui.selectedYear);
      const val = mInp.value.trim();
      state.ui.editingMotto = false;
      if (yObj && yObj.motto !== val) {
        yObj.motto = val;
        persistData();
      }
      renderYearlyView();
    }

    document.addEventListener('focusout', (e) => {
      const inlineInp = e.target.closest?.('.inline-title-input');
      if (inlineInp) {
        commitInlineEdit(inlineInp, false);
        return;
      }
      if (e.target.id === 'mottoEditInput') {
        if (cancellingMotto || e.relatedTarget?.closest?.('[data-action="cancel-motto"]')) {
          cancellingMotto = false;
          return;
        }
        commitMottoIfActive();
      }
    });

    function flushBeforeUnload() {
      const inlineInp = document.querySelector('.inline-title-input');
      if (inlineInp) commitInlineEdit(inlineInp, false);
      if (state.ui.editingMotto) commitMottoIfActive();
      if (state.ghTimer) {
        clearTimeout(state.ghTimer);
        state.ghTimer = null;
        pushToGitHub(true, { keepalive: true });
      }
    }

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') flushBeforeUnload();
      else if (document.visibilityState === 'visible') reconcileWithGitHub({ silent: true });
    });
    window.addEventListener('pagehide', flushBeforeUnload);
    window.addEventListener('focus', () => reconcileWithGitHub({ silent: true }));
    window.addEventListener('online', () => reconcileWithGitHub({ silent: true, force: true }));
    window.addEventListener('storage', (e) => {
      if (e.key === STORAGE_KEY && e.newValue) {
        try {
          state.data = normalizeData(JSON.parse(e.newValue));
          ensureActiveYear();
          renderAll();
        } catch (_) {}
      } else if (e.key === GH_SYNC_KEY) {
        state.ghConfig = loadGhConfig();
        updateSyncUi();
      }
    });
    clearInterval(state.reconcileTimer);
    state.reconcileTimer = setInterval(() => {
      if (document.visibilityState === 'visible') reconcileWithGitHub({ silent: true });
    }, 60000);

    bindDrag();
  }

  /* ── PWA & Boot ── */
  function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    if (location.protocol !== 'http:' && location.protocol !== 'https:') return;
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }

  async function init() {
    cacheDom();
    initTheme();
    state.ghConfig = loadGhConfig();
    state.ghStatus = state.ghConfig.token
      ? { kind: 'ok', message: `Ready (${state.ghConfig.owner}/${state.ghConfig.repo})` }
      : { kind: 'idle', message: 'Not connected' };

    const local = loadLocalData();
    state.data = local || starterData();
    ensureActiveYear();
    updateFileLinkUi();
    updateSyncUi();
    const initTime = formatTimeShort(state.data?.updatedAt);
    setSaveStatus(local ? `Saved${initTime ? ' · ' + initTime : ''}` : 'Saved', 'ok');

    bindStaticEvents();
    const pairedNow = consumeSyncHashFromUrl();
    renderAll();
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => requestAnimationFrame(scrollActiveYearPill));
    }
    registerServiceWorker();
    await hydrateFromServerIfEmpty();
    await restoreLinkedFile();
    reconcileWithGitHub({ silent: !pairedNow, force: pairedNow });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
