/*!
 * SFX Composer — Proprietary Adobe CEP Plugin (sfx-preset-manager.js)
 * Original Owner: SFX Composer | Official Domain: https://sfxcomposer.in/
 * Copyright (c) 2026 SFX Composer. All Rights Reserved.
 * Proprietary software. Preserve original ownership attribution.
 */
/* ==========================================================================
   SFX COMPOSER — SFX PRESET LIBRARY 2.0
   Dedicated UI and engine for saving, importing, exporting, and restoring
   SFX timeline arrangements, folders, audio assets, and project files.
   ========================================================================== */

(function () {
  'use strict';

  var STORAGE_KEY = 'sfx_timeline_presets';
  var STORAGE_PROJECTS = 'sfx_preset_projects';
  var AUDIO_EXTS = {
    wav: 1, aif: 1, aiff: 1, mp3: 1, m4a: 1, flac: 1, aac: 1, ogg: 1, opus: 1, wma: 1
  };

  var ICON = {
    presets:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M9 21V9"/><path d="M13 13h4M13 17h2"/></svg>',
    plus:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>',
    folder:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>',
    upload:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>',
    download:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>',
    search:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>',
    clear:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>',
    grid:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/></svg>',
    list:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg>',
    play:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polygon points="5 3 19 12 5 21 5 3"/></svg>',
    more:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="1"/><circle cx="12" cy="5" r="1"/><circle cx="12" cy="19" r="1"/></svg>',
    trash:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>',
    copy:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',
    edit:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>',
    info:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>',
    check:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>',
    music:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>',
    waveform:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M3 12h2l2-6 3 12 3-9 2 3h6"/></svg>',
    clock:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>',
    layers:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/></svg>'
  };

  function getNodeRequire() {
    try {
      if (typeof window !== 'undefined' && window.cep_node && typeof window.cep_node.require === 'function') {
        return window.cep_node.require;
      }
      if (typeof window !== 'undefined' && typeof window.require === 'function') {
        return window.require;
      }
      if (typeof require === 'function') {
        return require;
      }
    } catch (e) {}
    return null;
  }

  var req = getNodeRequire();
  var nodeFs = req ? req('fs') : null;
  var nodeFsp = nodeFs && nodeFs.promises ? nodeFs.promises : null;
  var nodePath = req ? req('path') : null;
  var nodeOs = req ? req('os') : null;
  var nodeCrypto = req ? req('crypto') : null;

  function normalizePath(p) {
    if (typeof p !== 'string') return '';
    var s = p.trim();
    if (!s) return '';
    if (s.indexOf('file://') === 0) {
      s = s.slice(7);
      try { s = decodeURIComponent(s); } catch (e) {}
      if (/^\/[a-zA-Z]:/.test(s)) s = s.slice(1);
    }
    var slash = s.replace(/\\/g, '/');
    if (/^[a-zA-Z]:\/+$/.test(slash)) return slash.slice(0, 3);
    if (slash.length > 1) slash = slash.replace(/\/+$/, '');
    return slash;
  }

  function getPresetsRootDir() {
    try {
      if (nodeOs && nodePath) {
        var docs = nodePath.join(nodeOs.homedir(), 'Documents', 'SFX Composer', 'Presets');
        if (nodeFs && !nodeFs.existsSync(docs)) nodeFs.mkdirSync(docs, { recursive: true });
        return docs;
      }
    } catch (e) {}
    return 'C:\\Users\\visua\\Documents\\SFX Composer\\Presets';
  }

  function getPresetAssetsDir() {
    try {
      if (nodeOs && nodePath) {
        var assets = nodePath.join(nodeOs.homedir(), 'Documents', 'SFX Composer', 'Preset Assets');
        if (nodeFs && !nodeFs.existsSync(assets)) nodeFs.mkdirSync(assets, { recursive: true });
        return assets;
      }
    } catch (e) {}
    return 'C:\\Users\\visua\\Documents\\SFX Composer\\Preset Assets';
  }

  function getProjectsRootDir() {
    try {
      if (nodeOs && nodePath) {
        var proj = nodePath.join(nodeOs.homedir(), 'Documents', 'SFX Composer', 'Projects');
        if (nodeFs && !nodeFs.existsSync(proj)) nodeFs.mkdirSync(proj, { recursive: true });
        return proj;
      }
    } catch (e) {}
    return 'C:\\Users\\visua\\Documents\\SFX Composer\\Projects';
  }

  function sha256Hex(content) {
    if (nodeCrypto) {
      try { return nodeCrypto.createHash('sha256').update(content).digest('hex'); } catch (e) {}
    }
    var hash = 0;
    var str = String(content);
    for (var i = 0; i < str.length; i++) {
      hash = (hash << 5) - hash + str.charCodeAt(i);
      hash |= 0;
    }
    return 'hash_' + Math.abs(hash).toString(16);
  }

  async function writeFileAtomicAsync(targetPath, content) {
    if (!nodeFsp) {
      if (nodeFs) nodeFs.writeFileSync(targetPath, content, 'utf8');
      return;
    }
    var tmpPath = targetPath + '.' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6) + '.tmp';
    await nodeFsp.writeFile(tmpPath, content, 'utf8');
    var maxAttempts = 4;
    for (var attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        await nodeFsp.rename(tmpPath, targetPath);
        return;
      } catch (err) {
        var code = err && err.code ? String(err.code) : '';
        var retryable = code === 'EPERM' || code === 'EBUSY' || code === 'EACCES';
        if (retryable && attempt < maxAttempts) {
          await new Promise(function (r) { setTimeout(r, 25 * attempt); });
          continue;
        }
        try { await nodeFsp.unlink(tmpPath); } catch (eU) {}
        if (retryable) {
          await nodeFsp.writeFile(targetPath, content, 'utf8');
          return;
        }
        throw err;
      }
    }
  }

  var FAKE_SEED_IDS = {
    'preset_cinematic_impact_rise': 1,
    'preset_ui_foley_click_suite': 1,
    'preset_action_trailer_stabs': 1
  };

  var state = {
    presets: [],
    projects: [],
    category: 'all', // 'all', 'my', 'imported', 'favorites', 'recent'
    searchQuery: '',
    sortBy: 'newest',
    viewMode: 'grid',
    activePopover: null,
    activePopoverAnchor: null,
    hostStatus: { connected: true, name: 'Premiere Pro', sequenceName: 'Active Timeline' },
    scanData: null,
    selectedClipsMap: {},
    importStatus: {
      active: false,
      cancelled: false,
      visible: false,
      folderName: '',
      totalDiscovered: 0,
      supportedAudio: 0,
      processed: 0,
      imported: 0,
      skipped: 0,
      failed: 0,
      failedFiles: [],
      errorMessage: '',
      lastRetryArgs: null
    }
  };

  var panel = null;
  var requestSeq = 0;
  var inflightCapture = null;
  var inflightRestore = false;
  var activePreviewAudio = null;
  var globalListenersBound = false;

  function getServices() {
    return typeof window !== 'undefined' && window.__sfxServices ? window.__sfxServices : null;
  }

  function ensureBridgeTimeouts(bridge) {
    if (!bridge || typeof bridge !== 'object') return;
    if (!bridge.timeouts || typeof bridge.timeouts !== 'object') bridge.timeouts = {};
    if (!bridge.timeouts['timeline.getSfxArrangement']) bridge.timeouts['timeline.getSfxArrangement'] = 15000;
    if (!bridge.timeouts['timeline.restoreSfxArrangement']) bridge.timeouts['timeline.restoreSfxArrangement'] = 30000;
    if (!bridge.timeouts['fs.pickFolder']) bridge.timeouts['fs.pickFolder'] = 300000;
  }

  function invokeBridge(cmd, params) {
    var services = getServices();
    if (services && services.bridge && typeof services.bridge.invoke === 'function') {
      ensureBridgeTimeouts(services.bridge);
      var reqId = ++requestSeq;
      if (cmd === 'timeline.getSfxArrangement') {
        if (inflightCapture) return inflightCapture;
        var p = services.bridge.invoke(cmd, Object.assign({}, params, { _requestId: reqId }))
          .then(function (r) { inflightCapture = null; return r; }, function (err) { inflightCapture = null; throw err; });
        inflightCapture = p;
        return p;
      }
      return services.bridge.invoke(cmd, Object.assign({}, params, { _requestId: reqId }));
    }
    return Promise.reject(new Error('Bridge unavailable'));
  }

  function loadPresets() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          state.presets = parsed.filter(function (p) { return p && p.id && !FAKE_SEED_IDS[p.id]; });
        }
      }
    } catch (e) {
      state.presets = [];
    }
    try {
      var rawProj = localStorage.getItem(STORAGE_PROJECTS);
      if (rawProj) {
        var parsedProj = JSON.parse(rawProj);
        if (Array.isArray(parsedProj)) state.projects = parsedProj;
      }
    } catch (e2) {
      state.projects = [];
    }
  }

  function savePresets() {
    try {
      var serialized = JSON.stringify(state.presets);
      localStorage.setItem(STORAGE_KEY, serialized);
      return { ok: true };
    } catch (e) {
      // Strip any large inline base64 blobs on QuotaExceededError and retry
      try {
        var compact = state.presets.map(function (p) {
          if (!p || !p.bundledAssets) return p;
          var copy = Object.assign({}, p);
          delete copy.bundledAssets;
          return copy;
        });
        localStorage.setItem(STORAGE_KEY, JSON.stringify(compact));
        state.presets = compact;
        return { ok: true };
      } catch (e2) {
        return { ok: false, error: e2 && e2.message ? e2.message : 'Storage write failed' };
      }
    }
  }

  function saveProjectsIndex() {
    try {
      localStorage.setItem(STORAGE_PROJECTS, JSON.stringify(state.projects));
      return { ok: true };
    } catch (e) {
      return { ok: false, error: e && e.message ? e.message : 'Project index write failed' };
    }
  }

  function formatDuration(sec) {
    var s = Math.max(0, Number(sec) || 0);
    var mins = Math.floor(s / 60);
    var remainder = (s % 60).toFixed(2);
    if (Number(remainder) < 10) remainder = '0' + remainder;
    return (mins < 10 ? '0' + mins : mins) + ':' + remainder;
  }

  function formatDate(ts) {
    if (!ts) return 'Recent';
    var d = new Date(ts);
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  }

  function escapeHtmlText(str) {
    return String(str || '').replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }

  function isAudioFilename(name) {
    var dot = String(name || '').lastIndexOf('.');
    if (dot < 0) return false;
    var ext = name.slice(dot + 1).toLowerCase();
    return !!AUDIO_EXTS[ext];
  }

  function renderImportBar() {
    if (!panel) return;
    var bar = panel.querySelector('.sfx-pm__import-bar');
    if (!bar) return;
    var st = state.importStatus;
    var hasErr = !!(st.errorMessage || st.failed > 0);
    bar.classList.toggle('is-visible', !!st.visible);
    bar.classList.toggle('is-error', !st.active && hasErr);

    var title = bar.querySelector('.sfx-pm__import-title');
    var detail = bar.querySelector('.sfx-pm__import-detail');
    var cancelBtn = bar.querySelector('[data-pm-imp-cancel]');
    var retryBtn = bar.querySelector('[data-pm-imp-retry]');
    var dismissBtn = bar.querySelector('[data-pm-imp-dismiss]');

    if (title) {
      if (st.active) title.textContent = 'Importing ' + (st.folderName || 'assets') + '…';
      else if (st.errorMessage) title.textContent = 'Import issue';
      else if (st.cancelled) title.textContent = 'Import cancelled';
      else if (st.failed > 0) title.textContent = 'Import finished with ' + st.failed + ' error(s)';
      else title.textContent = 'Import complete';
    }
    if (detail) {
      if (st.errorMessage) {
        detail.textContent = st.errorMessage;
      } else {
        var parts = [
          st.totalDiscovered + ' discovered',
          st.supportedAudio + ' audio',
          st.imported + ' imported'
        ];
        if (st.skipped > 0) parts.push(st.skipped + ' skipped');
        if (st.failed > 0) parts.push(st.failed + ' failed');
        detail.textContent = parts.join(' · ');
      }
    }
    if (cancelBtn) cancelBtn.style.display = st.active ? '' : 'none';
    if (retryBtn) retryBtn.style.display = (!st.active && st.failedFiles.length > 0) ? '' : 'none';
    if (dismissBtn) dismissBtn.style.display = st.active ? 'none' : '';
  }

  // ── Build UI Components ──
  function build() {
    if (panel) return;

    panel = document.createElement('div');
    panel.id = 'sfx-preset-manager';
    panel.className = 'sfx-pm';

    var header = document.createElement('div');
    header.className = 'sfx-pm__header';

    var hLeft = document.createElement('div');
    hLeft.className = 'sfx-pm__header-left';
    hLeft.innerHTML =
      '<div class="sfx-pm__icon-badge">' + ICON.presets + '</div>' +
      '<div class="sfx-pm__title-group">' +
      '<div class="sfx-pm__title">SFX Preset Library ' +
      '<span class="sfx-pm__status-pill"><span class="sfx-pm__status-dot"></span>Ready</span>' +
      '</div>' +
      '<div class="sfx-pm__subtitle">Save, import, export, and restore reusable SFX arrangements & projects</div>' +
      '</div>';
    header.appendChild(hLeft);

    var hRight = document.createElement('div');
    hRight.className = 'sfx-pm__header-right';

    var impFolderBtn = document.createElement('button');
    impFolderBtn.type = 'button';
    impFolderBtn.className = 'sfx-pm__btn sfx-pm__btn--secondary';
    impFolderBtn.innerHTML = ICON.folder + '<span>Import Folder</span>';
    impFolderBtn.title = 'Recursively import a folder of SFX audio files';
    impFolderBtn.addEventListener('click', function () { pickAndImportFolder(); });
    hRight.appendChild(impFolderBtn);

    var impFileBtn = document.createElement('button');
    impFileBtn.type = 'button';
    impFileBtn.className = 'sfx-pm__btn sfx-pm__btn--secondary';
    impFileBtn.innerHTML = ICON.upload + '<span>Import</span>';
    impFileBtn.title = 'Import audio files, .sfxpreset, or .sfxproj project files';
    impFileBtn.addEventListener('click', function () { pickAndImportFiles(); });
    hRight.appendChild(impFileBtn);

    var saveProjBtn = document.createElement('button');
    saveProjBtn.type = 'button';
    saveProjBtn.className = 'sfx-pm__btn sfx-pm__btn--secondary';
    saveProjBtn.innerHTML = ICON.download + '<span>Project</span>';
    saveProjBtn.title = 'Save or export SFX Preset Library project (.sfxproj)';
    saveProjBtn.addEventListener('click', function () { openProjectModal(); });
    hRight.appendChild(saveProjBtn);

    var saveBtn = document.createElement('button');
    saveBtn.type = 'button';
    saveBtn.className = 'sfx-pm__btn sfx-pm__btn--primary';
    saveBtn.innerHTML = ICON.plus + '<span>Save SFX Timeline</span>';
    saveBtn.title = 'Capture audio SFX arrangement from active timeline';
    saveBtn.addEventListener('click', function () { openSaveTimelineModal(); });
    hRight.appendChild(saveBtn);

    header.appendChild(hRight);
    panel.appendChild(header);

    // Import status bar
    var impBar = document.createElement('div');
    impBar.className = 'sfx-pm__import-bar';
    impBar.innerHTML =
      '<div class="sfx-pm__import-info">' +
      '  <div class="sfx-pm__import-title"></div>' +
      '  <div class="sfx-pm__import-detail"></div>' +
      '</div>' +
      '<div class="sfx-pm__import-actions">' +
      '  <button type="button" class="sfx-pm__btn sfx-pm__btn--secondary" style="height:22px;font-size:10px;" data-pm-imp-cancel="1">Cancel</button>' +
      '  <button type="button" class="sfx-pm__btn sfx-pm__btn--primary" style="height:22px;font-size:10px;" data-pm-imp-retry="1">Retry Failed</button>' +
      '  <button type="button" class="sfx-pm__btn sfx-pm__btn--secondary" style="height:22px;font-size:10px;" data-pm-imp-dismiss="1">Dismiss</button>' +
      '</div>';
    impBar.querySelector('[data-pm-imp-cancel]').addEventListener('click', function () {
      state.importStatus.cancelled = true;
      state.importStatus.active = false;
      renderImportBar();
    });
    impBar.querySelector('[data-pm-imp-retry]').addEventListener('click', function () {
      retryFailedImport();
    });
    impBar.querySelector('[data-pm-imp-dismiss]').addEventListener('click', function () {
      state.importStatus.visible = false;
      state.importStatus.errorMessage = '';
      renderImportBar();
    });
    panel.appendChild(impBar);

    // Filter Toolbar
    var toolbar = document.createElement('div');
    toolbar.className = 'sfx-pm__toolbar';

    var tabs = document.createElement('div');
    tabs.className = 'sfx-pm__tabs';
    tabs.innerHTML =
      '<button type="button" class="sfx-pm__tab is-active" data-cat="all">All <span class="sfx-pm__tab-count">0</span></button>' +
      '<button type="button" class="sfx-pm__tab" data-cat="my">My Presets <span class="sfx-pm__tab-count">0</span></button>' +
      '<button type="button" class="sfx-pm__tab" data-cat="imported">Imported <span class="sfx-pm__tab-count">0</span></button>' +
      '<button type="button" class="sfx-pm__tab" data-cat="favorites">Favorites <span class="sfx-pm__tab-count">0</span></button>' +
      '<button type="button" class="sfx-pm__tab" data-cat="recent">Recent <span class="sfx-pm__tab-count">0</span></button>';

    tabs.querySelectorAll('.sfx-pm__tab').forEach(function (tab) {
      tab.addEventListener('click', function () {
        tabs.querySelectorAll('.sfx-pm__tab').forEach(function (t) { t.classList.remove('is-active'); });
        tab.classList.add('is-active');
        state.category = tab.getAttribute('data-cat') || 'all';
        renderPresetCards();
      });
    });
    toolbar.appendChild(tabs);

    var tRight = document.createElement('div');
    tRight.className = 'sfx-pm__toolbar-right';

    var sWrap = document.createElement('div');
    sWrap.className = 'sfx-pm__search-wrap';
    sWrap.innerHTML =
      '<span class="sfx-pm__search-icon">' + ICON.search + '</span>' +
      '<input type="text" class="sfx-pm__search-input" placeholder="Search presets, tags..." />' +
      '<button type="button" class="sfx-pm__search-clear">' + ICON.clear + '</button>';

    var sInput = sWrap.querySelector('.sfx-pm__search-input');
    var sClear = sWrap.querySelector('.sfx-pm__search-clear');
    if (sInput) {
      sInput.addEventListener('input', function () {
        state.searchQuery = sInput.value.trim().toLowerCase();
        if (sClear) sClear.classList.toggle('is-visible', state.searchQuery.length > 0);
        renderPresetCards();
      });
    }
    if (sClear) {
      sClear.addEventListener('click', function () {
        if (sInput) sInput.value = '';
        state.searchQuery = '';
        sClear.classList.remove('is-visible');
        renderPresetCards();
      });
    }
    tRight.appendChild(sWrap);

    var sortSel = document.createElement('select');
    sortSel.className = 'sfx-pm__sort-select';
    sortSel.innerHTML =
      '<option value="newest">Newest First</option>' +
      '<option value="oldest">Oldest First</option>' +
      '<option value="name">Name (A-Z)</option>' +
      '<option value="duration">Duration (Longest)</option>' +
      '<option value="clips">Clip Count</option>';
    sortSel.addEventListener('change', function () {
      state.sortBy = sortSel.value;
      renderPresetCards();
    });
    tRight.appendChild(sortSel);

    var vToggle = document.createElement('div');
    vToggle.className = 'sfx-pm__view-toggle';
    vToggle.innerHTML =
      '<button type="button" class="sfx-pm__view-btn is-active" data-view="grid" title="Grid View">' + ICON.grid + '</button>' +
      '<button type="button" class="sfx-pm__view-btn" data-view="list" title="List View">' + ICON.list + '</button>';
    vToggle.querySelectorAll('.sfx-pm__view-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        vToggle.querySelectorAll('.sfx-pm__view-btn').forEach(function (b) { b.classList.remove('is-active'); });
        btn.classList.add('is-active');
        state.viewMode = btn.getAttribute('data-view');
        renderPresetCards();
      });
    });
    tRight.appendChild(vToggle);

    toolbar.appendChild(tRight);
    panel.appendChild(toolbar);

    var content = document.createElement('div');
    content.className = 'sfx-pm__content';
    panel.appendChild(content);

    var modalContainer = document.createElement('div');
    modalContainer.id = 'sfx-pm-modals';
    panel.appendChild(modalContainer);

    document.body.appendChild(panel);

    if (!globalListenersBound) {
      globalListenersBound = true;
      var onDocClick = function (e) {
        if (!e.target || (!e.target.closest('.sfx-pm__action-menu-btn') && !e.target.closest('.sfx-pm__popover'))) {
          closePopover();
        }
      };
      document.addEventListener('click', onDocClick);
      window.addEventListener('beforeunload', function () {
        document.removeEventListener('click', onDocClick);
        stopPreviewAudio();
      });
    }

    loadPresets();
    updateTabCounts();
    renderPresetCards();
  }

  function isPresetImported(p) {
    return p.category === 'Imported Presets' || p.category === 'Imported' || p.sourceType === 'folder' || p.sourceType === 'file';
  }

  function getFilteredPresets() {
    var recentCutoff = Date.now() - (7 * 24 * 60 * 60 * 1000);
    return state.presets.filter(function (p) {
      if (state.category === 'my' && isPresetImported(p)) return false;
      if (state.category === 'imported' && !isPresetImported(p)) return false;
      if (state.category === 'favorites' && !p.favorite) return false;
      if (state.category === 'recent' && (p.createdAt || 0) < recentCutoff) return false;

      if (state.searchQuery) {
        var q = state.searchQuery;
        var matchName = String(p.name || '').toLowerCase().indexOf(q) >= 0;
        var matchDesc = String(p.description || '').toLowerCase().indexOf(q) >= 0;
        var matchCat = String(p.category || '').toLowerCase().indexOf(q) >= 0;
        var matchTags = Array.isArray(p.tags) && p.tags.some(function (t) { return String(t).toLowerCase().indexOf(q) >= 0; });
        if (!matchName && !matchDesc && !matchCat && !matchTags) return false;
      }
      return true;
    }).sort(function (a, b) {
      if (state.sortBy === 'newest') return (b.createdAt || 0) - (a.createdAt || 0);
      if (state.sortBy === 'oldest') return (a.createdAt || 0) - (b.createdAt || 0);
      if (state.sortBy === 'name') return String(a.name || '').localeCompare(String(b.name || ''));
      if (state.sortBy === 'duration') return ((b.summary && b.summary.durationSeconds) || 0) - ((a.summary && a.summary.durationSeconds) || 0);
      if (state.sortBy === 'clips') return ((b.summary && b.summary.clipCount) || 0) - ((a.summary && a.summary.clipCount) || 0);
      return 0;
    });
  }

  function updateTabCounts() {
    if (!panel) return;
    var recentCutoff = Date.now() - (7 * 24 * 60 * 60 * 1000);
    var counts = {
      all: state.presets.length,
      my: state.presets.filter(function (p) { return !isPresetImported(p); }).length,
      imported: state.presets.filter(function (p) { return isPresetImported(p); }).length,
      favorites: state.presets.filter(function (p) { return !!p.favorite; }).length,
      recent: state.presets.filter(function (p) { return (p.createdAt || 0) >= recentCutoff; }).length
    };
    panel.querySelectorAll('.sfx-pm__tab').forEach(function (tab) {
      var cat = tab.getAttribute('data-cat');
      var cEl = tab.querySelector('.sfx-pm__tab-count');
      if (cEl && cat in counts) cEl.textContent = counts[cat];
    });
  }

  function renderPresetCards() {
    if (!panel) return;
    var container = panel.querySelector('.sfx-pm__content');
    if (!container) return;
    container.innerHTML = '';

    var filtered = getFilteredPresets();
    if (filtered.length === 0) {
      var empty = document.createElement('div');
      empty.className = 'sfx-pm__empty';
      empty.innerHTML =
        '<div class="sfx-pm__empty-icon">' + ICON.presets + '</div>' +
        '<div class="sfx-pm__empty-title">No SFX Presets Found</div>' +
        '<div class="sfx-pm__empty-sub">' +
        (state.searchQuery
          ? 'No presets matched "' + escapeHtmlText(state.searchQuery) + '".'
          : 'Capture your active SFX timeline, import a folder of audio files, or import a .sfxpreset / .sfxproj file.') +
        '</div>';

      var emptyActions = document.createElement('div');
      emptyActions.className = 'sfx-pm__empty-actions';

      var saveBtn = document.createElement('button');
      saveBtn.type = 'button';
      saveBtn.className = 'sfx-pm__btn sfx-pm__btn--primary sfx-pm__empty-save';
      saveBtn.innerHTML = ICON.plus + '<span>Save SFX Timeline</span>';
      saveBtn.addEventListener('click', function () { openSaveTimelineModal(); });
      emptyActions.appendChild(saveBtn);

      var fldBtn = document.createElement('button');
      fldBtn.type = 'button';
      fldBtn.className = 'sfx-pm__btn sfx-pm__btn--secondary';
      fldBtn.innerHTML = ICON.folder + '<span>Import Folder</span>';
      fldBtn.addEventListener('click', function () { pickAndImportFolder(); });
      emptyActions.appendChild(fldBtn);

      var impBtn = document.createElement('button');
      impBtn.type = 'button';
      impBtn.className = 'sfx-pm__btn sfx-pm__btn--secondary sfx-pm__empty-import';
      impBtn.innerHTML = ICON.upload + '<span>Import Files</span>';
      impBtn.addEventListener('click', function () { pickAndImportFiles(); });
      emptyActions.appendChild(impBtn);

      empty.appendChild(emptyActions);
      container.appendChild(empty);
      return;
    }

    if (state.viewMode === 'list') {
      var list = document.createElement('div');
      list.className = 'sfx-pm__list';
      filtered.forEach(function (preset) { list.appendChild(createListRow(preset)); });
      container.appendChild(list);
    } else {
      var grid = document.createElement('div');
      grid.className = 'sfx-pm__grid';
      filtered.forEach(function (preset) { grid.appendChild(createGridCard(preset)); });
      container.appendChild(grid);
    }
  }

  function createGridCard(preset) {
    var card = document.createElement('div');
    card.className = 'sfx-pm__card';
    card.setAttribute('data-id', preset.id);

    var top = document.createElement('div');
    top.className = 'sfx-pm__card-top';
    var isImported = isPresetImported(preset);
    top.innerHTML =
      '<div class="sfx-pm__card-title-wrap">' +
      '<div class="sfx-pm__card-title" title="' + escapeHtmlText(preset.name) + '">' + escapeHtmlText(preset.name) + '</div>' +
      '<div class="sfx-pm__card-desc" title="' + escapeHtmlText(preset.description || '') + '">' + escapeHtmlText(preset.description || preset.category || 'Preset') + '</div>' +
      '</div>' +
      '<button type="button" class="sfx-pm__fav-btn ' + (preset.favorite ? 'is-fav' : '') + '" title="Toggle Favorite">&#9733;</button>' +
      '<span class="sfx-pm__card-badge ' + (isImported ? 'sfx-pm__card-badge--imported' : '') + '">' +
      (isImported ? 'Imported' : 'Preset') +
      '</span>';
    top.querySelector('.sfx-pm__fav-btn').addEventListener('click', function (e) {
      e.stopPropagation();
      toggleFavorite(preset.id);
    });
    card.appendChild(top);

    var lanes = document.createElement('div');
    lanes.className = 'sfx-pm__card-lanes';
    var summary = preset.summary || {
      clipCount: (preset.clips ? preset.clips.length : 0),
      trackCount: (preset.tracks ? preset.tracks.length : 1),
      durationSeconds: 1
    };
    var clipsList = preset.clips || [];
    var computedMax = 0;
    var trackNumSet = {};
    clipsList.forEach(function (c) {
      var tn = Number(c.trackNumber || (c.trackIndex !== undefined ? c.trackIndex + 1 : 1));
      trackNumSet[tn] = true;
      var end = (Number(c.relativeStartSeconds) || 0) + (Number(c.durationSeconds) || 0);
      if (end > computedMax) computedMax = end;
    });
    var distinctTracks = Object.keys(trackNumSet).map(Number).sort(function (a, b) { return a - b; });
    if (distinctTracks.length === 0) {
      var tc = Math.max(1, Math.min(summary.trackCount || 1, 6));
      for (var ti = 1; ti <= tc; ti++) distinctTracks.push(ti);
    }
    var maxDur = Math.max(0.1, Number(summary.durationSeconds) || computedMax || 1);
    distinctTracks.slice(0, 6).forEach(function (trackNum) {
      var lane = document.createElement('div');
      lane.className = 'sfx-pm__lane-track';
      lane.title = 'Audio Track ' + trackNum;
      var trackClips = clipsList.filter(function (c) {
        return Number(c.trackNumber || (c.trackIndex !== undefined ? c.trackIndex + 1 : 1)) === trackNum;
      });
      trackClips.forEach(function (clip, cIdx) {
        var block = document.createElement('div');
        block.className = 'sfx-pm__lane-block';
        var leftPct = Math.max(0, Math.min(96, ((Number(clip.relativeStartSeconds) || 0) / maxDur) * 100));
        var widthPct = Math.max(4, Math.min(100 - leftPct, ((Number(clip.durationSeconds) || 0.25) / maxDur) * 100));
        block.style.left = leftPct.toFixed(2) + '%';
        block.style.width = widthPct.toFixed(2) + '%';
        block.style.opacity = (cIdx % 2 === 0) ? '0.92' : '0.74';
        block.title = (clip.name || 'SFX') + ' (+' + (Number(clip.relativeStartSeconds) || 0).toFixed(2) + 's)';
        lane.appendChild(block);
      });
      lanes.appendChild(lane);
    });
    card.appendChild(lanes);

    if (Array.isArray(preset.tags) && preset.tags.length > 0) {
      var tagsRow = document.createElement('div');
      tagsRow.className = 'sfx-pm__tags';
      preset.tags.slice(0, 4).forEach(function (t) {
        var sp = document.createElement('span');
        sp.className = 'sfx-pm__tag';
        sp.textContent = t;
        tagsRow.appendChild(sp);
      });
      card.appendChild(tagsRow);
    }

    var meta = document.createElement('div');
    meta.className = 'sfx-pm__card-meta';
    meta.innerHTML =
      '<div class="sfx-pm__meta-pill">' + ICON.music + '<span>' + (summary.clipCount || clipsList.length) + ' Clips</span></div>' +
      '<div class="sfx-pm__meta-pill">' + ICON.layers + '<span>' + (summary.trackCount || 1) + ' Tracks</span></div>' +
      '<div class="sfx-pm__meta-pill">' + ICON.clock + '<span>' + formatDuration(summary.durationSeconds) + '</span></div>';
    card.appendChild(meta);

    var actions = document.createElement('div');
    actions.className = 'sfx-pm__card-actions';

    var prevBtn = document.createElement('button');
    prevBtn.type = 'button';
    prevBtn.className = 'sfx-pm__action-menu-btn';
    prevBtn.innerHTML = ICON.waveform;
    prevBtn.title = 'Preview Preset Audio';
    prevBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      previewPreset(preset);
    });
    actions.appendChild(prevBtn);

    var placeBtn = document.createElement('button');
    placeBtn.type = 'button';
    placeBtn.className = 'sfx-pm__action-btn sfx-pm__action-btn--place';
    placeBtn.innerHTML = ICON.play + '<span>Apply</span>';
    placeBtn.title = 'Insert SFX arrangement onto active timeline';
    placeBtn.addEventListener('click', function () { openRestoreModal(preset, 'playhead'); });
    actions.appendChild(placeBtn);

    var menuBtn = document.createElement('button');
    menuBtn.type = 'button';
    menuBtn.className = 'sfx-pm__action-menu-btn';
    menuBtn.innerHTML = ICON.more;
    menuBtn.title = 'More preset actions';
    menuBtn.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      openPopover(preset, menuBtn);
    });
    actions.appendChild(menuBtn);

    card.appendChild(actions);
    return card;
  }

  function createListRow(preset) {
    var row = document.createElement('div');
    row.className = 'sfx-pm__list-row';
    row.setAttribute('data-id', preset.id);
    var summary = preset.summary || {
      clipCount: (preset.clips ? preset.clips.length : 0),
      trackCount: (preset.tracks ? preset.tracks.length : 1),
      durationSeconds: 0
    };

    row.innerHTML =
      '<div class="sfx-pm__list-waveform">' + ICON.waveform + '</div>' +
      '<div class="sfx-pm__list-info">' +
      '<div class="sfx-pm__list-name">' + escapeHtmlText(preset.name) + '</div>' +
      '<div class="sfx-pm__list-sub">' + escapeHtmlText(preset.description || formatDate(preset.createdAt)) + '</div>' +
      '</div>' +
      '<div class="sfx-pm__list-stats">' +
      '<span>' + (summary.clipCount || (preset.clips ? preset.clips.length : 0)) + ' Clips</span>' +
      '<span>·</span>' +
      '<span>' + (summary.trackCount || 1) + ' Tracks</span>' +
      '<span>·</span>' +
      '<span>' + formatDuration(summary.durationSeconds) + '</span>' +
      '</div>' +
      '<div class="sfx-pm__list-actions">' +
      '<button type="button" class="sfx-pm__fav-btn ' + (preset.favorite ? 'is-fav' : '') + '" title="Toggle Favorite">&#9733;</button>' +
      '<button type="button" class="sfx-pm__btn sfx-pm__btn--primary sfx-pm__list-place" style="height:26px;font-size:11px;">Apply</button>' +
      '<button type="button" class="sfx-pm__action-menu-btn sfx-pm__list-more">' + ICON.more + '</button>' +
      '</div>';

    row.querySelector('.sfx-pm__fav-btn').addEventListener('click', function () { toggleFavorite(preset.id); });
    row.querySelector('.sfx-pm__list-place').addEventListener('click', function () { openRestoreModal(preset, 'playhead'); });
    var menuBtn = row.querySelector('.sfx-pm__list-more');
    menuBtn.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      openPopover(preset, menuBtn);
    });
    return row;
  }

  function openPopover(preset, anchorEl) {
    if (state.activePopover && state.activePopoverAnchor === anchorEl) {
      closePopover();
      return;
    }
    closePopover();
    var pop = document.createElement('div');
    pop.className = 'sfx-pm__popover is-open';
    pop.addEventListener('click', function (e) { e.stopPropagation(); });

    pop.innerHTML =
      '<button type="button" class="sfx-pm__popover-item sfx-pm__pop-preview">' + ICON.play + '<span>Preview Audio</span></button>' +
      '<button type="button" class="sfx-pm__popover-item sfx-pm__pop-export">' + ICON.download + '<span>Export .sfxpreset</span></button>' +
      '<button type="button" class="sfx-pm__popover-item sfx-pm__pop-duplicate">' + ICON.copy + '<span>Duplicate</span></button>' +
      '<button type="button" class="sfx-pm__popover-item sfx-pm__pop-rename">' + ICON.edit + '<span>Rename</span></button>' +
      '<button type="button" class="sfx-pm__popover-item sfx-pm__pop-details">' + ICON.info + '<span>Preset Details</span></button>' +
      '<button type="button" class="sfx-pm__popover-item sfx-pm__popover-item--danger sfx-pm__pop-delete">' + ICON.trash + '<span>Delete Preset</span></button>';

    pop.querySelector('.sfx-pm__pop-preview').addEventListener('click', function () { closePopover(); previewPreset(preset); });
    pop.querySelector('.sfx-pm__pop-export').addEventListener('click', function () { closePopover(); exportPresetPackage(preset); });
    pop.querySelector('.sfx-pm__pop-duplicate').addEventListener('click', function () { closePopover(); duplicatePreset(preset.id); });
    pop.querySelector('.sfx-pm__pop-rename').addEventListener('click', function () { closePopover(); openRenameModal(preset); });
    pop.querySelector('.sfx-pm__pop-details').addEventListener('click', function () { closePopover(); openDetailsModal(preset); });
    pop.querySelector('.sfx-pm__pop-delete').addEventListener('click', function () { closePopover(); openDeleteConfirmModal(preset); });

    document.body.appendChild(pop);
    state.activePopover = pop;
    state.activePopoverAnchor = anchorEl;

    var rect = anchorEl.getBoundingClientRect ? anchorEl.getBoundingClientRect() : { top: 80, bottom: 100, left: 80, right: 220 };
    var vw = window.innerWidth || 900;
    var vh = window.innerHeight || 700;
    var popW = pop.offsetWidth || 165;
    var popH = pop.offsetHeight || 195;
    var topPos = (rect.bottom + 4 + popH > vh) ? Math.max(8, rect.top - popH - 4) : (rect.bottom + 4);
    var leftPos = Math.max(8, Math.min(vw - popW - 8, rect.right - popW));
    pop.style.top = topPos + 'px';
    pop.style.left = leftPos + 'px';
  }

  function closePopover() {
    if (state.activePopover && state.activePopover.parentNode) {
      state.activePopover.parentNode.removeChild(state.activePopover);
    }
    state.activePopover = null;
    state.activePopoverAnchor = null;
  }

  function stopPreviewAudio() {
    if (activePreviewAudio) {
      try { activePreviewAudio.pause(); } catch (e) {}
      activePreviewAudio = null;
    }
  }

  function previewPreset(preset) {
    stopPreviewAudio();
    var clips = materializePresetAssets(preset);
    var first = clips.find(function (c) {
      var p = c.mediaPath || c.portableMediaPath || c.sourceMediaPath;
      return p && (!nodeFs || nodeFs.existsSync(p));
    });
    if (!first) {
      showNotification('No playable audio file found on disk for "' + preset.name + '".', true);
      return;
    }
    var filePath = first.mediaPath || first.portableMediaPath || first.sourceMediaPath;
    var services = getServices();
    if (services && services.audio && typeof services.audio.play === 'function') {
      try {
        services.audio.play({ id: preset.id, path: filePath, name: first.name || preset.name });
        return;
      } catch (e) {}
    }
    try {
      var url = filePath.indexOf('file://') === 0 ? filePath : ('file:///' + normalizePath(filePath).replace(/^\/+/, ''));
      var audio = new Audio(url);
      activePreviewAudio = audio;
      if (window.__sfxLiveVolume && typeof window.__sfxLiveVolume.getLinearGain === 'function') {
        audio.volume = Math.max(0, Math.min(1, window.__sfxLiveVolume.getLinearGain()));
      }
      audio.play().catch(function (err) {
        showNotification('Preview failed: ' + (err && err.message ? err.message : 'Unsupported format'), true);
      });
    } catch (e2) {
      showNotification('Preview failed: ' + (e2 && e2.message ? e2.message : 'Audio error'), true);
    }
  }

  // ── Save Timeline Modal (with Scope, Progress States, & Retry) ──
  function openSaveTimelineModal() {
    var modalContainer = document.getElementById('sfx-pm-modals');
    if (!modalContainer) return;
    modalContainer.innerHTML = '';

    var backdrop = document.createElement('div');
    backdrop.className = 'sfx-pm__modal-backdrop is-open';

    var modal = document.createElement('div');
    modal.className = 'sfx-pm__modal';
    var onlySelected = false;
    var closed = false;

    modal.innerHTML =
      '<div class="sfx-pm__modal-head">' +
      '<div class="sfx-pm__modal-title">Save SFX Timeline as Preset</div>' +
      '<button type="button" class="sfx-pm__btn sfx-pm__btn--icon-only sfx-pm__modal-close">' + ICON.clear + '</button>' +
      '</div>' +
      '<div class="sfx-pm__modal-body">' +
      '<div class="sfx-pm__scope-row">' +
      '  <button type="button" class="sfx-pm__btn sfx-pm__btn--primary" data-scope="all" style="height:24px;font-size:11px;">Full Timeline</button>' +
      '  <button type="button" class="sfx-pm__btn sfx-pm__btn--secondary" data-scope="sel" style="height:24px;font-size:11px;">Selected Clips Only</button>' +
      '</div>' +
      '<div class="sfx-pm__step-status">Reading active timeline…</div>' +
      '<div class="sfx-pm__save-form"></div>' +
      '</div>' +
      '<div class="sfx-pm__modal-foot">' +
      '<button type="button" class="sfx-pm__btn sfx-pm__btn--secondary sfx-pm__modal-cancel">Cancel</button>' +
      '<button type="button" class="sfx-pm__btn sfx-pm__btn--secondary sfx-pm__modal-retry" style="display:none;">Retry</button>' +
      '<button type="button" class="sfx-pm__btn sfx-pm__btn--primary sfx-pm__modal-save" disabled>Save Preset</button>' +
      '</div>';

    backdrop.appendChild(modal);
    modalContainer.appendChild(backdrop);

    var close = function () {
      closed = true;
      inflightCapture = null;
      backdrop.classList.remove('is-open');
      setTimeout(function () { if (modalContainer) modalContainer.innerHTML = ''; }, 200);
    };

    modal.querySelector('.sfx-pm__modal-close').addEventListener('click', close);
    modal.querySelector('.sfx-pm__modal-cancel').addEventListener('click', close);

    var stepEl = modal.querySelector('.sfx-pm__step-status');
    var formEl = modal.querySelector('.sfx-pm__save-form');
    var retryBtn = modal.querySelector('.sfx-pm__modal-retry');
    var saveBtn = modal.querySelector('.sfx-pm__modal-save');

    function runCapture() {
      if (closed) return;
      saveBtn.disabled = true;
      retryBtn.style.display = 'none';
      formEl.innerHTML = '';
      stepEl.className = 'sfx-pm__step-status';
      stepEl.textContent = 'Reading active timeline…';

      invokeBridge('timeline.getSfxArrangement', { onlySelected: onlySelected, includeKeyframes: !onlySelected ? true : true })
        .then(function (res) {
          if (closed) return;
          if (!res || res.ok === false || !Array.isArray(res.clips) || res.clips.length === 0) {
            stepEl.className = 'sfx-pm__step-status is-error';
            stepEl.textContent = (res && res.message) || 'Active timeline is empty. Add audio SFX clips to your sequence and retry.';
            retryBtn.style.display = '';
            return;
          }
          stepEl.className = 'sfx-pm__step-status is-ok';
          stepEl.textContent = 'Arrangement ready (' + res.clips.length + ' clips' + (res.truncated ? ', capped at 400' : '') + ').';
          populateSaveModal(modal, res, stepEl, formEl, close);
        })
        .catch(function (err) {
          if (closed) return;
          stepEl.className = 'sfx-pm__step-status is-error';
          stepEl.textContent = 'Could not read active timeline: ' + ((err && err.message) ? err.message : 'Host bridge unavailable.');
          retryBtn.style.display = '';
        });
    }

    modal.querySelectorAll('[data-scope]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        onlySelected = btn.getAttribute('data-scope') === 'sel';
        modal.querySelectorAll('[data-scope]').forEach(function (b) {
          b.className = b === btn ? 'sfx-pm__btn sfx-pm__btn--primary' : 'sfx-pm__btn sfx-pm__btn--secondary';
        });
        inflightCapture = null;
        runCapture();
      });
    });

    retryBtn.addEventListener('click', runCapture);
    runCapture();
  }

  function populateSaveModal(modal, data, stepEl, formEl, closeModal) {
    state.scanData = data;
    state.selectedClipsMap = {};
    (data.clips || []).forEach(function (c) { state.selectedClipsMap[c.id] = true; });

    formEl.innerHTML =
      '<div class="sfx-pm__field">' +
      '<label class="sfx-pm__field-label">Preset Name *</label>' +
      '<input type="text" class="sfx-pm__field-input sfx-pm__save-name" value="' + escapeHtmlText(data.sequenceName ? data.sequenceName + ' SFX' : 'Custom SFX Arrangement') + '" placeholder="e.g. Cinematic Stabs & Risers" />' +
      '</div>' +
      '<div class="sfx-pm__field">' +
      '<label class="sfx-pm__field-label">Description (Optional)</label>' +
      '<input type="text" class="sfx-pm__field-input sfx-pm__save-desc" placeholder="Brief note about this arrangement..." />' +
      '</div>' +
      '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">' +
      '<div class="sfx-pm__field">' +
      '<label class="sfx-pm__field-label">Category</label>' +
      '<select class="sfx-pm__field-input sfx-pm__save-cat">' +
      '<option value="My Presets">My Presets</option>' +
      '<option value="Cinematic">Cinematic</option>' +
      '<option value="Foley & UI">Foley & UI</option>' +
      '<option value="Action">Action</option>' +
      '<option value="Horror">Horror</option>' +
      '</select>' +
      '</div>' +
      '<div class="sfx-pm__field">' +
      '<label class="sfx-pm__field-label">Tags (comma-separated)</label>' +
      '<input type="text" class="sfx-pm__field-input sfx-pm__save-tags" placeholder="whoosh, hit, riser" />' +
      '</div>' +
      '</div>' +
      '<div class="sfx-pm__scan-preview">' +
      '<div class="sfx-pm__scan-header">' +
      '<span>Detected: ' + data.summary.clipCount + ' SFX Clips across ' + data.summary.trackCount + ' Audio Tracks</span>' +
      '<span>Duration: ' + formatDuration(data.summary.durationSeconds) + '</span>' +
      '</div>' +
      '<div class="sfx-pm__track-list"></div>' +
      '</div>';

    var trackList = formEl.querySelector('.sfx-pm__track-list');
    (data.tracks || []).forEach(function (tr) {
      var row = document.createElement('div');
      row.className = 'sfx-pm__track-row';
      row.innerHTML =
        '<label class="sfx-pm__track-label">' +
        '<input type="checkbox" checked data-track="' + tr.trackNumber + '" />' +
        '<span>Track ' + tr.trackNumber + ': ' + escapeHtmlText(tr.name || 'Audio ' + tr.trackNumber) + '</span>' +
        '</label>' +
        '<span style="color:#71717a">' + tr.clipCount + ' clips</span>';

      row.querySelector('input').addEventListener('change', function (e) {
        var trackNum = Number(e.target.getAttribute('data-track'));
        (data.clips || []).forEach(function (c) {
          if (c.trackNumber === trackNum) state.selectedClipsMap[c.id] = e.target.checked;
        });
        updateSaveBtnState();
      });
      trackList.appendChild(row);
    });

    var saveBtn = modal.querySelector('.sfx-pm__modal-save');
    saveBtn.disabled = false;

    function updateSaveBtnState() {
      var hasAny = Object.keys(state.selectedClipsMap).some(function (k) { return state.selectedClipsMap[k]; });
      saveBtn.disabled = !hasAny;
    }

    saveBtn.onclick = async function () {
      var nameIn = formEl.querySelector('.sfx-pm__save-name').value.trim() || 'Custom SFX Arrangement';
      var descIn = formEl.querySelector('.sfx-pm__save-desc').value.trim();
      var catIn = formEl.querySelector('.sfx-pm__save-cat').value;
      var tagsRaw = formEl.querySelector('.sfx-pm__save-tags').value;
      var tags = tagsRaw ? tagsRaw.split(',').map(function (t) { return t.trim(); }).filter(Boolean) : [];

      saveBtn.disabled = true;
      stepEl.className = 'sfx-pm__step-status';
      stepEl.textContent = 'Processing arrangement…';

      var chosenClips = (data.clips || []).filter(function (c) { return state.selectedClipsMap[c.id]; });
      var existingIdx = state.presets.findIndex(function (p) { return p.name.toLowerCase() === nameIn.toLowerCase(); });

      var newPreset = {
        id: existingIdx !== -1 ? state.presets[existingIdx].id : ('preset_' + Date.now()),
        name: nameIn,
        description: descIn,
        category: catIn,
        tags: tags,
        favorite: existingIdx !== -1 ? !!state.presets[existingIdx].favorite : false,
        createdAt: existingIdx !== -1 ? state.presets[existingIdx].createdAt : Date.now(),
        modifiedAt: Date.now(),
        host: data.host || 'premiere',
        timelineConfig: data.timelineConfig || null,
        summary: {
          clipCount: chosenClips.length,
          trackCount: data.summary.trackCount,
          durationSeconds: data.summary.durationSeconds,
          minStartSeconds: data.summary.minStartSeconds,
          maxEndSeconds: data.summary.maxEndSeconds
        },
        tracks: data.tracks || [],
        clips: chosenClips
      };

      stepEl.textContent = 'Saving preset…';
      if (existingIdx !== -1) state.presets[existingIdx] = newPreset;
      else state.presets.unshift(newPreset);

      var diskRes = await savePresetToDiskAsync(newPreset);
      var memRes = savePresets();
      if (!memRes.ok || (diskRes && !diskRes.ok)) {
        stepEl.className = 'sfx-pm__step-status is-error';
        stepEl.textContent = 'Save failed: ' + (memRes.error || (diskRes && diskRes.error) || 'Unknown error');
        saveBtn.disabled = false;
        return;
      }

      updateTabCounts();
      renderPresetCards();
      stepEl.className = 'sfx-pm__step-status is-ok';
      stepEl.textContent = 'Save successful!';
      showNotification('Saved preset: ' + newPreset.name);
      setTimeout(closeModal, 350);
    };
  }

  // ── Media Verification & Restore Modal ──
  function verifyPresetMedia(preset) {
    var clips = materializePresetAssets(preset);
    var readyCount = 0;
    var missing = [];
    clips.forEach(function (c) {
      var p = c.mediaPath || c.portableMediaPath || c.sourceMediaPath || '';
      var exists = !nodeFs ? !!p : (!!p && nodeFs.existsSync(p));
      if (exists) readyCount++;
      else missing.push(c.name || p || 'Unknown asset');
    });
    return { clips: clips, readyCount: readyCount, total: clips.length, missing: missing };
  }

  function openRestoreModal(preset, preferredMode) {
    var modalContainer = document.getElementById('sfx-pm-modals');
    if (!modalContainer) return;
    modalContainer.innerHTML = '';

    var verification = verifyPresetMedia(preset);
    var allReady = verification.readyCount === verification.total && verification.total > 0;

    var backdrop = document.createElement('div');
    backdrop.className = 'sfx-pm__modal-backdrop is-open';

    var modal = document.createElement('div');
    modal.className = 'sfx-pm__modal';
    var mode = preferredMode || 'playhead';

    modal.innerHTML =
      '<div class="sfx-pm__modal-head">' +
      '<div class="sfx-pm__modal-title">Apply SFX Preset to Timeline</div>' +
      '<button type="button" class="sfx-pm__btn sfx-pm__btn--icon-only sfx-pm__modal-close">' + ICON.clear + '</button>' +
      '</div>' +
      '<div class="sfx-pm__modal-body">' +
      '<div style="font-size:13px;font-weight:600;color:var(--sfx-text);margin-bottom:4px;">' + escapeHtmlText(preset.name) + '</div>' +
      '<div style="font-size:11px;color:var(--sfx-text-muted);margin-bottom:12px;">' + verification.total + ' SFX clips across ' + ((preset.summary && preset.summary.trackCount) || 1) + ' audio tracks · ' + formatDuration((preset.summary && preset.summary.durationSeconds) || 0) + '</div>' +
      '<div class="sfx-pm__field">' +
      '<label class="sfx-pm__field-label">Placement Mode</label>' +
      '<div style="display:flex;flex-direction:column;gap:8px;">' +
      '<label style="display:flex;align-items:flex-start;gap:8px;font-size:12px;cursor:pointer;">' +
      '<input type="radio" name="sfx-restore-mode" value="playhead" ' + (mode === 'playhead' ? 'checked' : '') + ' />' +
      '<div><div style="font-weight:500;color:var(--sfx-text);">Insert at Playhead (Recommended)</div><div style="color:var(--sfx-text-muted);font-size:11px;">Places arrangement at current timeline cursor, preserving spacing & gain.</div></div>' +
      '</label>' +
      '<label style="display:flex;align-items:flex-start;gap:8px;font-size:12px;cursor:pointer;">' +
      '<input type="radio" name="sfx-restore-mode" value="relative" ' + (mode === 'relative' ? 'checked' : '') + ' />' +
      '<div><div style="font-weight:500;color:var(--sfx-text);">Original Relative Arrangement</div><div style="color:var(--sfx-text-muted);font-size:11px;">Restores arrangement using original project timecodes.</div></div>' +
      '</label>' +
      '</div>' +
      '</div>' +
      '<div class="sfx-pm__scan-preview" style="margin-top:4px;">' +
      '<div class="sfx-pm__scan-header" style="color:' + (allReady ? 'var(--sfx-positive)' : '#fbbf24') + ';">' +
      '<span>' + (allReady ? 'Media Verification: All audio source files ready' : ('Missing ' + verification.missing.length + ' source file(s): ' + escapeHtmlText(verification.missing.slice(0, 3).join(', ')))) + '</span>' +
      '<span>' + verification.readyCount + ' / ' + verification.total + ' OK</span>' +
      '</div>' +
      '<div style="font-size:11px;color:var(--sfx-text-muted);">Non-destructive placement. Existing timeline clips will not be overwritten.</div>' +
      '</div>' +
      '</div>' +
      '<div class="sfx-pm__modal-foot">' +
      '<button type="button" class="sfx-pm__btn sfx-pm__btn--secondary sfx-pm__modal-cancel">Cancel</button>' +
      '<button type="button" class="sfx-pm__btn sfx-pm__btn--primary sfx-pm__modal-confirm" ' + (verification.readyCount === 0 ? 'disabled' : '') + '>Insert SFX Arrangement</button>' +
      '</div>';

    backdrop.appendChild(modal);
    modalContainer.appendChild(backdrop);

    var close = function () {
      backdrop.classList.remove('is-open');
      setTimeout(function () { modalContainer.innerHTML = ''; }, 200);
    };
    modal.querySelector('.sfx-pm__modal-close').addEventListener('click', close);
    modal.querySelector('.sfx-pm__modal-cancel').addEventListener('click', close);

    modal.querySelector('.sfx-pm__modal-confirm').addEventListener('click', function () {
      if (inflightRestore) return;
      inflightRestore = true;
      var selectedRadio = modal.querySelector('input[name="sfx-restore-mode"]:checked');
      var chosenMode = selectedRadio ? selectedRadio.value : 'playhead';
      var confirmBtn = modal.querySelector('.sfx-pm__modal-confirm');
      confirmBtn.disabled = true;
      confirmBtn.textContent = 'Inserting...';

      var readyClips = verification.clips.filter(function (c) {
        var p = c.mediaPath || c.portableMediaPath || c.sourceMediaPath || '';
        return !nodeFs ? !!p : (!!p && nodeFs.existsSync(p));
      });

      invokeBridge('timeline.restoreSfxArrangement', {
        mode: chosenMode,
        clips: readyClips,
        timelineConfig: preset.timelineConfig || null,
        minStartSeconds: (preset.summary && preset.summary.minStartSeconds) || 0
      })
        .then(function (res) {
          inflightRestore = false;
          close();
          if (!res || res.ok === false || (res.placedCount !== undefined && res.placedCount <= 0)) {
            showNotification((res && res.message) || 'Could not place SFX arrangement onto the active timeline.', true);
            return;
          }
          var skipped = (res.failedCount || 0) + verification.missing.length;
          var msg = 'Restored "' + preset.name + '" (' + (res.placedCount || readyClips.length) + ' clips placed';
          if (skipped) msg += ', ' + skipped + ' skipped';
          msg += ').';
          showNotification(msg, skipped > 0);
        })
        .catch(function (err) {
          inflightRestore = false;
          close();
          showNotification('Failed to apply preset: ' + ((err && err.message) ? err.message : 'Host bridge unavailable.'), true);
        });
    });
  }

  function openDetailsModal(preset) {
    var modalContainer = document.getElementById('sfx-pm-modals');
    if (!modalContainer) return;
    modalContainer.innerHTML = '';

    var backdrop = document.createElement('div');
    backdrop.className = 'sfx-pm__modal-backdrop is-open';
    var modal = document.createElement('div');
    modal.className = 'sfx-pm__modal';

    var clipRows = (preset.clips || []).map(function (c) {
      return (
        '<div style="display:flex;align-items:center;justify-content:space-between;padding:6px 8px;background:var(--sfx-surface-sunken);border-radius:4px;font-size:11px;">' +
        '<div style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:260px;">' +
        '<span style="color:var(--sfx-accent);font-weight:600;margin-right:6px;">Track ' + (c.trackNumber || 1) + '</span>' +
        '<span style="color:var(--sfx-text);">' + escapeHtmlText(c.name) + '</span>' +
        '</div>' +
        '<div style="color:var(--sfx-text-muted);font-variant-numeric:tabular-nums;">' +
        '<span>+' + (Number(c.relativeStartSeconds) || 0).toFixed(2) + 's</span> · ' +
        '<span>' + (Number(c.durationSeconds) || 0).toFixed(2) + 's</span>' +
        '</div>' +
        '</div>'
      );
    }).join('');

    var summary = preset.summary || { clipCount: (preset.clips || []).length, trackCount: 1, durationSeconds: 0 };
    modal.innerHTML =
      '<div class="sfx-pm__modal-head">' +
      '<div class="sfx-pm__modal-title">Preset Details — ' + escapeHtmlText(preset.name) + '</div>' +
      '<button type="button" class="sfx-pm__btn sfx-pm__btn--icon-only sfx-pm__modal-close">' + ICON.clear + '</button>' +
      '</div>' +
      '<div class="sfx-pm__modal-body">' +
      '<div style="font-size:12px;color:var(--sfx-text-muted);margin-bottom:8px;">' + escapeHtmlText(preset.description || 'No description provided.') + '</div>' +
      '<div style="display:grid;grid-template-columns:repeat(3, 1fr);gap:8px;margin-bottom:12px;">' +
      '<div style="background:var(--sfx-surface-sunken);padding:8px;border-radius:6px;border:1px solid var(--sfx-border);text-align:center;"><div style="font-size:10px;color:var(--sfx-text-muted);">Total Clips</div><div style="font-size:14px;font-weight:600;color:var(--sfx-text);">' + summary.clipCount + '</div></div>' +
      '<div style="background:var(--sfx-surface-sunken);padding:8px;border-radius:6px;border:1px solid var(--sfx-border);text-align:center;"><div style="font-size:10px;color:var(--sfx-text-muted);">Audio Tracks</div><div style="font-size:14px;font-weight:600;color:var(--sfx-text);">' + summary.trackCount + '</div></div>' +
      '<div style="background:var(--sfx-surface-sunken);padding:8px;border-radius:6px;border:1px solid var(--sfx-border);text-align:center;"><div style="font-size:10px;color:var(--sfx-text-muted);">Duration</div><div style="font-size:14px;font-weight:600;color:var(--sfx-text);">' + formatDuration(summary.durationSeconds) + '</div></div>' +
      '</div>' +
      '<div style="font-size:11px;font-weight:600;color:var(--sfx-text);margin-bottom:6px;">Clips Breakdown</div>' +
      '<div style="display:flex;flex-direction:column;gap:4px;max-height:180px;overflow-y:auto;">' + clipRows + '</div>' +
      '</div>' +
      '<div class="sfx-pm__modal-foot"><button type="button" class="sfx-pm__btn sfx-pm__btn--primary sfx-pm__modal-close">Done</button></div>';

    backdrop.appendChild(modal);
    modalContainer.appendChild(backdrop);
    var close = function () {
      backdrop.classList.remove('is-open');
      setTimeout(function () { modalContainer.innerHTML = ''; }, 200);
    };
    modal.querySelectorAll('.sfx-pm__modal-close').forEach(function (b) { b.addEventListener('click', close); });
  }

  // ── Non-Blocking Asset Packaging & Materialization ──
  async function packagePresetAssetsAsync(preset) {
    var bundledAssets = {};
    if (!nodeFs || !nodePath || !preset || !Array.isArray(preset.clips)) return bundledAssets;
    var assetsRoot = nodePath.join(getPresetAssetsDir(), preset.id || 'shared');
    try {
      if (!nodeFs.existsSync(assetsRoot)) nodeFs.mkdirSync(assetsRoot, { recursive: true });
    } catch (e) {}

    var MAX_EMBED_BYTES = 20 * 1024 * 1024;
    for (var i = 0; i < preset.clips.length; i++) {
      var clip = preset.clips[i];
      var srcPath = clip.mediaPath || clip.sourceMediaPath;
      if (!srcPath || !nodeFs.existsSync(srcPath)) continue;
      try {
        var stat = nodeFsp ? await nodeFsp.stat(srcPath) : nodeFs.statSync(srcPath);
        if (!stat || !stat.isFile()) continue;
        var baseName = nodePath.basename(srcPath);
        var assetKey = 'asset_' + sha256Hex(srcPath).slice(0, 12) + '_' + baseName;
        var localCopy = nodePath.join(assetsRoot, assetKey);
        if (!nodeFs.existsSync(localCopy)) {
          if (nodeFsp && typeof nodeFsp.copyFile === 'function') await nodeFsp.copyFile(srcPath, localCopy);
          else nodeFs.copyFileSync(srcPath, localCopy);
        }
        clip.bundledAssetKey = assetKey;
        clip.portableMediaPath = localCopy;
        if (!bundledAssets[assetKey] && stat.size <= MAX_EMBED_BYTES) {
          var buf = nodeFsp ? await nodeFsp.readFile(srcPath) : nodeFs.readFileSync(srcPath);
          bundledAssets[assetKey] = {
            filename: baseName,
            size: stat.size,
            dataBase64: buf.toString('base64')
          };
        }
      } catch (eCopy) {}
    }
    return bundledAssets;
  }

  function materializePresetAssets(preset) {
    if (!preset || !Array.isArray(preset.clips)) return [];
    var assetsRoot = (nodePath && nodeFs) ? nodePath.join(getPresetAssetsDir(), preset.id || 'imported') : '';
    if (assetsRoot && nodeFs && !nodeFs.existsSync(assetsRoot)) {
      try { nodeFs.mkdirSync(assetsRoot, { recursive: true }); } catch (e) {}
    }
    var bundled = preset.bundledAssets || {};
    return preset.clips.map(function (clip) {
      var cloned = Object.assign({}, clip);
      var orig = cloned.mediaPath || cloned.sourceMediaPath || '';
      if (nodeFs && orig && nodeFs.existsSync(orig)) {
        cloned.mediaPath = orig;
        return cloned;
      }
      if (nodeFs && cloned.portableMediaPath && nodeFs.existsSync(cloned.portableMediaPath)) {
        cloned.mediaPath = cloned.portableMediaPath;
        return cloned;
      }
      if (nodeFs && nodePath && cloned.bundledAssetKey && bundled[cloned.bundledAssetKey]) {
        try {
          var b = bundled[cloned.bundledAssetKey];
          var outPath = nodePath.join(assetsRoot, cloned.bundledAssetKey);
          if (!nodeFs.existsSync(outPath) && b.dataBase64) {
            nodeFs.writeFileSync(outPath, Buffer.from(b.dataBase64, 'base64'));
          }
          if (nodeFs.existsSync(outPath)) {
            cloned.mediaPath = outPath;
            cloned.portableMediaPath = outPath;
          }
        } catch (eMat) {}
      }
      return cloned;
    });
  }

  async function buildPortablePresetPackageAsync(preset) {
    var bundledAssets = await packagePresetAssetsAsync(preset);
    return {
      format: 'sfxpreset',
      version: '2.0',
      id: preset.id,
      name: preset.name,
      description: preset.description,
      category: preset.category,
      tags: preset.tags || [],
      favorite: !!preset.favorite,
      host: preset.host || 'premiere',
      createdAt: preset.createdAt,
      modifiedAt: preset.modifiedAt || Date.now(),
      timelineConfig: preset.timelineConfig || null,
      summary: preset.summary,
      tracks: preset.tracks,
      clips: preset.clips,
      bundledAssets: bundledAssets,
      integrityHash: sha256Hex(JSON.stringify(preset.clips))
    };
  }

  async function savePresetToDiskAsync(preset) {
    if (!nodeFs || !nodePath) return { ok: true, skipped: true };
    try {
      var dir = getPresetsRootDir();
      var cleanBase = String(preset.name || 'preset').replace(/[^a-zA-Z0-9_\-\s]/g, '').trim().replace(/\s+/g, '_') || 'preset';
      var suffix = String(preset.id || '').slice(-6);
      var filename = cleanBase + (suffix ? '_' + suffix : '') + '.sfxpreset';
      var fullPath = nodePath.join(dir, filename);
      var exportObj = await buildPortablePresetPackageAsync(preset);
      await writeFileAtomicAsync(fullPath, JSON.stringify(exportObj, null, 2));
      preset.diskPath = fullPath;
      return { ok: true, path: fullPath };
    } catch (e) {
      return { ok: false, error: e && e.message ? e.message : 'Disk save failed' };
    }
  }

  async function exportPresetPackage(preset) {
    var exportObj = await buildPortablePresetPackageAsync(preset);
    var jsonStr = JSON.stringify(exportObj, null, 2);
    var cleanName = (String(preset.name || 'preset').replace(/[^a-zA-Z0-9_\-\s]/g, '').trim().replace(/\s+/g, '_') || 'preset') + '.sfxpreset';

    if (nodeFs && nodePath) {
      try {
        var dir = getPresetsRootDir();
        var dest = nodePath.join(dir, cleanName);
        await writeFileAtomicAsync(dest, jsonStr);
        showNotification('Preset exported to: ' + dest);
        return { ok: true, path: dest };
      } catch (e) {
        showNotification('Export failed: ' + (e && e.message ? e.message : 'Write error'), true);
        return { ok: false, error: e && e.message };
      }
    }

    var blob = new Blob([jsonStr], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = cleanName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showNotification('Exported preset package: ' + cleanName);
    return { ok: true };
  }

  // ── Folder Import Engine (Non-Blocking Recursive + Symlinks + Duplicate Guard) ──
  async function scanFolderRecursiveAsync(rootFolder, onProgress) {
    var result = { totalDiscovered: 0, supportedAudio: 0, files: [], failedFiles: [] };
    if (!nodeFsp || !nodePath) {
      return result;
    }
    var normRoot = normalizePath(rootFolder);
    var queue = [{ path: normRoot, rel: '' }];
    var visited = new Set();

    while (queue.length > 0) {
      if (state.importStatus.cancelled) break;
      var item = queue.shift();
      var key = item.path.toLowerCase();
      if (visited.has(key)) continue;
      visited.add(key);

      var entries;
      try {
        entries = await nodeFsp.readdir(item.path, { withFileTypes: true });
      } catch (err) {
        result.failedFiles.push({ path: item.path, name: nodePath.basename(item.path), reason: err && err.message ? err.message : 'Folder unreadable' });
        continue;
      }

      for (var i = 0; i < entries.length; i++) {
        if (state.importStatus.cancelled) break;
        var ent = entries[i];
        var entName = typeof ent === 'string' ? ent : ent.name;
        if (!entName || entName.indexOf('._') === 0 || entName === '.DS_Store') continue;
        var fullPath = nodePath.join(item.path, entName);
        var relSub = item.rel ? (item.rel + '/' + entName) : entName;

        var isDir = false;
        var isFile = false;
        try {
          if (typeof ent === 'string' || (ent.isSymbolicLink && ent.isSymbolicLink())) {
            var st = await nodeFsp.stat(fullPath);
            isDir = st.isDirectory();
            isFile = st.isFile();
          } else {
            isDir = ent.isDirectory();
            isFile = ent.isFile();
          }
        } catch (eStat) {
          result.failedFiles.push({ path: fullPath, name: entName, reason: eStat && eStat.message ? eStat.message : 'Stat failed' });
          continue;
        }

        if (isDir) {
          if (entName.charAt(0) === '.') continue;
          queue.push({ path: fullPath, rel: relSub });
        } else if (isFile) {
          result.totalDiscovered++;
          if (isAudioFilename(entName)) {
            result.supportedAudio++;
            result.files.push({ fullPath: fullPath, name: entName, relPath: relSub, folderRel: item.rel || nodePath.basename(normRoot) });
          }
        }
      }

      if (onProgress) onProgress(result);
      // Yield to UI thread periodically
      await new Promise(function (r) { setTimeout(r, 0); });
    }
    return result;
  }

  async function importAudioFilesList(fileList, folderLabel) {
    var existingPaths = {};
    state.presets.forEach(function (p) {
      (p.clips || []).forEach(function (c) {
        var mp = normalizePath(c.mediaPath || c.sourceMediaPath || '').toLowerCase();
        if (mp) existingPaths[mp] = true;
      });
    });

    var imported = 0;
    var skipped = 0;
    var failed = 0;
    var failedFiles = [];

    for (var i = 0; i < fileList.length; i++) {
      if (state.importStatus.cancelled) break;
      var f = fileList[i];
      var norm = normalizePath(f.fullPath).toLowerCase();
      if (existingPaths[norm]) {
        skipped++;
        state.importStatus.skipped = skipped;
        state.importStatus.processed = i + 1;
        renderImportBar();
        continue;
      }

      try {
        if (nodeFs && !nodeFs.existsSync(f.fullPath)) {
          throw new Error('File not found');
        }
        var base = f.name.replace(/\.[^.]+$/, '');
        var newPreset = {
          id: 'imported_' + Date.now() + '_' + i,
          name: base,
          description: f.folderRel ? ('Folder: ' + f.folderRel) : (folderLabel || 'Imported Audio'),
          category: 'Imported Presets',
          sourceType: 'folder',
          tags: f.folderRel ? f.folderRel.split('/').filter(Boolean).slice(0, 3) : [],
          favorite: false,
          createdAt: Date.now(),
          modifiedAt: Date.now(),
          host: 'premiere',
          summary: { clipCount: 1, trackCount: 1, durationSeconds: 1.0, minStartSeconds: 0, maxEndSeconds: 1.0 },
          tracks: [{ trackNumber: 1, trackIndex: 0, name: 'Audio 1', clipCount: 1 }],
          clips: [{
            id: 'clip_1',
            name: base,
            trackIndex: 0,
            trackNumber: 1,
            trackName: 'Audio 1',
            timelineStart: 0,
            timelineEnd: 1,
            relativeStartSeconds: 0,
            durationSeconds: 1.0,
            sourceIn: 0,
            sourceOut: 1.0,
            mediaPath: f.fullPath,
            sourceMediaPath: f.fullPath,
            playbackSpeed: 1,
            gainDb: 0,
            effects: []
          }]
        };
        state.presets.unshift(newPreset);
        existingPaths[norm] = true;
        imported++;
      } catch (err) {
        failed++;
        failedFiles.push({ path: f.fullPath, name: f.name, reason: err && err.message ? err.message : 'Import failed' });
      }

      state.importStatus.imported = imported;
      state.importStatus.failed = failed;
      state.importStatus.processed = i + 1;
      if (i % 15 === 0) {
        renderImportBar();
        await new Promise(function (r) { setTimeout(r, 0); });
      }
    }

    var saveRes = savePresets();
    if (!saveRes.ok) {
      state.importStatus.errorMessage = 'Failed to persist imported presets: ' + saveRes.error;
    }
    updateTabCounts();
    renderPresetCards();
    return { imported: imported, skipped: skipped, failed: failed, failedFiles: failedFiles };
  }

  async function importFolder(folderPath) {
    var norm = normalizePath(folderPath);
    if (!norm) return { ok: false, error: 'Empty folder path' };

    state.importStatus = {
      active: true,
      cancelled: false,
      visible: true,
      folderName: nodePath ? nodePath.basename(norm) : norm,
      totalDiscovered: 0,
      supportedAudio: 0,
      processed: 0,
      imported: 0,
      skipped: 0,
      failed: 0,
      failedFiles: [],
      errorMessage: '',
      lastRetryArgs: null
    };
    renderImportBar();

    if (nodeFs && !nodeFs.existsSync(norm)) {
      state.importStatus.active = false;
      state.importStatus.errorMessage = 'Folder does not exist: ' + norm;
      renderImportBar();
      return { ok: false, error: state.importStatus.errorMessage };
    }

    var scanRes = await scanFolderRecursiveAsync(norm, function (prog) {
      state.importStatus.totalDiscovered = prog.totalDiscovered;
      state.importStatus.supportedAudio = prog.supportedAudio;
      renderImportBar();
    });

    state.importStatus.totalDiscovered = scanRes.totalDiscovered;
    state.importStatus.supportedAudio = scanRes.supportedAudio;
    var impRes = await importAudioFilesList(scanRes.files, state.importStatus.folderName);

    state.importStatus.active = false;
    state.importStatus.imported = impRes.imported;
    state.importStatus.skipped = impRes.skipped;
    state.importStatus.failed = impRes.failed + scanRes.failedFiles.length;
    state.importStatus.failedFiles = scanRes.failedFiles.concat(impRes.failedFiles);
    state.importStatus.lastRetryArgs = state.importStatus.failedFiles.map(function (ff) {
      return { fullPath: ff.path, name: ff.name, folderRel: state.importStatus.folderName };
    });
    renderImportBar();

    return {
      ok: state.importStatus.failed === 0 && !state.importStatus.errorMessage,
      imported: state.importStatus.imported,
      skipped: state.importStatus.skipped,
      failed: state.importStatus.failed,
      cancelled: state.importStatus.cancelled
    };
  }

  async function retryFailedImport() {
    var retryList = state.importStatus.lastRetryArgs || [];
    if (!retryList.length) return;
    state.importStatus.active = true;
    state.importStatus.cancelled = false;
    state.importStatus.errorMessage = '';
    state.importStatus.failed = 0;
    state.importStatus.failedFiles = [];
    renderImportBar();
    var res = await importAudioFilesList(retryList, state.importStatus.folderName);
    state.importStatus.active = false;
    state.importStatus.failed = res.failed;
    state.importStatus.failedFiles = res.failedFiles;
    renderImportBar();
  }

  function pickAndImportFolder() {
    if (typeof window !== 'undefined' && window.cep && window.cep.fs && typeof window.cep.fs.showOpenDialogEx === 'function') {
      try {
        var res = window.cep.fs.showOpenDialogEx(false, true, 'Choose a folder of SFX audio files', '', []);
        if (res && res.err === 0 && Array.isArray(res.data) && res.data[0]) {
          importFolder(res.data[0]);
          return;
        }
        if (res && res.err === 0) return;
      } catch (e) {}
    }

    invokeBridge('fs.pickFolder', { prompt: 'Choose a folder of SFX audio files', startPath: '' })
      .then(function (r) {
        if (r && r.path) importFolder(r.path);
      })
      .catch(function () {
        // Browser webkitdirectory fallback
        var input = document.createElement('input');
        input.type = 'file';
        input.webkitdirectory = true;
        input.multiple = true;
        input.style.display = 'none';
        document.body.appendChild(input);
        input.addEventListener('change', function () {
          var files = Array.prototype.slice.call(input.files || []);
          var audioList = files.filter(function (f) { return isAudioFilename(f.name); }).map(function (f) {
            return { fullPath: f.path || f.name, name: f.name, folderRel: f.webkitRelativePath ? f.webkitRelativePath.split('/')[0] : 'Folder' };
          });
          if (audioList.length) importAudioFilesList(audioList, 'Folder');
          document.body.removeChild(input);
        });
        input.click();
      });
  }

  function pickAndImportFiles() {
    var input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    input.accept = '.sfxpreset,.sfxproj,.json,.wav,.mp3,.aif,.aiff,.flac,.ogg,.m4a,.aac,.opus';
    input.style.display = 'none';
    document.body.appendChild(input);

    input.addEventListener('change', async function () {
      var files = Array.prototype.slice.call(input.files || []);
      var audioBatch = [];
      for (var i = 0; i < files.length; i++) {
        var file = files[i];
        var lower = file.name.toLowerCase();
        if (lower.endsWith('.sfxpreset') || lower.endsWith('.sfxproj') || lower.endsWith('.json')) {
          await new Promise(function (resolve) {
            var reader = new FileReader();
            reader.onload = function (e) {
              if (lower.endsWith('.sfxproj')) importProjectContent(e.target.result, file.name);
              else importPresetContent(e.target.result, file.name);
              resolve();
            };
            reader.onerror = function () { resolve(); };
            reader.readAsText(file);
          });
        } else if (isAudioFilename(file.name)) {
          audioBatch.push({ fullPath: file.path || file.name, name: file.name, folderRel: 'Imported Files' });
        }
      }
      if (audioBatch.length > 0) {
        await importAudioFilesList(audioBatch, 'Imported Files');
      }
      document.body.removeChild(input);
    });
    input.click();
  }

  function importPresetContent(rawContent, filename) {
    try {
      var data = JSON.parse(rawContent);
      if (data && data.format === 'sfxproj') {
        return importProjectContent(rawContent, filename);
      }
      if (!data || !data.clips || !Array.isArray(data.clips)) {
        throw new Error('Invalid .sfxpreset structure');
      }

      var preset = {
        id: 'imported_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
        name: data.name || (filename ? filename.replace(/\.sfxpreset$/i, '') : 'Imported Preset'),
        description: data.description || 'Imported SFX arrangement',
        category: 'Imported Presets',
        tags: Array.isArray(data.tags) ? data.tags : [],
        favorite: !!data.favorite,
        createdAt: Date.now(),
        modifiedAt: Date.now(),
        host: data.host || 'premiere',
        timelineConfig: data.timelineConfig || null,
        summary: data.summary || {
          clipCount: data.clips.length,
          trackCount: data.tracks ? data.tracks.length : 1,
          durationSeconds: 0
        },
        tracks: data.tracks || [],
        clips: data.clips || [],
        bundledAssets: data.bundledAssets || {}
      };
      preset.clips = materializePresetAssets(preset);
      if (nodeFs && preset.bundledAssets && Object.keys(preset.bundledAssets).length > 0) {
        delete preset.bundledAssets;
      }

      if (data.integrityHash) {
        var checkHash = sha256Hex(JSON.stringify(data.clips));
        if (checkHash !== data.integrityHash) {
          console.warn('[sfx-preset] Integrity hash mismatch, importing with caution');
        }
      }

      state.presets.unshift(preset);
      var saveRes = savePresets();
      if (!saveRes.ok) throw new Error(saveRes.error || 'Storage full');
      updateTabCounts();
      renderPresetCards();
      showNotification('Successfully imported preset: ' + preset.name);
      return { ok: true, preset: preset };
    } catch (err) {
      showNotification('Failed to import preset: ' + err.message, true);
      return { ok: false, error: err.message };
    }
  }

  // ── Project File (.sfxproj) Creation, Saving, Reopening, Export, Import ──
  async function saveProjectFileAsync(projectName, notes) {
    var cleanName = String(projectName || '').trim() || ('SFX_Project_' + new Date().toISOString().slice(0, 10));
    var projObj = {
      format: 'sfxproj',
      version: '2.0',
      id: 'proj_' + Date.now(),
      name: cleanName,
      notes: String(notes || ''),
      createdAt: Date.now(),
      modifiedAt: Date.now(),
      presetCount: state.presets.length,
      presets: state.presets.map(function (p) {
        var copy = Object.assign({}, p);
        delete copy.bundledAssets;
        return copy;
      })
    };
    projObj.integrityHash = sha256Hex(JSON.stringify(projObj.presets));

    var existingIdx = state.projects.findIndex(function (pr) { return pr.name.toLowerCase() === cleanName.toLowerCase(); });
    if (existingIdx !== -1) {
      projObj.id = state.projects[existingIdx].id;
      projObj.createdAt = state.projects[existingIdx].createdAt;
      state.projects[existingIdx] = projObj;
    } else {
      state.projects.unshift(projObj);
    }

    var filePath = null;
    if (nodeFs && nodePath) {
      var dir = getProjectsRootDir();
      var safeFile = (cleanName.replace(/[^a-zA-Z0-9_\-\s]/g, '').trim().replace(/\s+/g, '_') || 'project') + '.sfxproj';
      filePath = nodePath.join(dir, safeFile);
      await writeFileAtomicAsync(filePath, JSON.stringify(projObj, null, 2));
      projObj.filePath = filePath;
    }
    var idxRes = saveProjectsIndex();
    if (!idxRes.ok) {
      return { ok: false, error: idxRes.error };
    }
    return { ok: true, project: projObj, path: filePath };
  }

  function importProjectContent(rawContent, filename) {
    try {
      var proj = JSON.parse(rawContent);
      if (!proj || !Array.isArray(proj.presets)) {
        throw new Error('Invalid .sfxproj project file');
      }
      var existingIds = {};
      state.presets.forEach(function (p) { existingIds[p.id] = true; });
      var added = 0;
      proj.presets.forEach(function (p) {
        if (!p || !p.id) return;
        if (!existingIds[p.id]) {
          state.presets.push(p);
          existingIds[p.id] = true;
          added++;
        }
      });
      var res = savePresets();
      if (!res.ok) throw new Error(res.error);
      updateTabCounts();
      renderPresetCards();
      showNotification('Opened project "' + (proj.name || filename || 'Project') + '" (' + added + ' presets loaded).');
      return { ok: true, added: added, project: proj };
    } catch (err) {
      showNotification('Failed to open project: ' + err.message, true);
      return { ok: false, error: err.message };
    }
  }

  function openProjectModal() {
    var modalContainer = document.getElementById('sfx-pm-modals');
    if (!modalContainer) return;
    modalContainer.innerHTML = '';

    var backdrop = document.createElement('div');
    backdrop.className = 'sfx-pm__modal-backdrop is-open';
    var modal = document.createElement('div');
    modal.className = 'sfx-pm__modal';

    var savedRows = state.projects.slice(0, 6).map(function (pr) {
      return (
        '<div style="display:flex;align-items:center;justify-content:space-between;padding:6px 8px;background:var(--sfx-surface-sunken);border-radius:4px;font-size:11px;">' +
        '<div><strong>' + escapeHtmlText(pr.name) + '</strong> · ' + (pr.presets ? pr.presets.length : 0) + ' presets</div>' +
        '<button type="button" class="sfx-pm__btn sfx-pm__btn--secondary" style="height:22px;font-size:10px;" data-reopen-proj="' + escapeHtmlText(pr.id) + '">Reopen</button>' +
        '</div>'
      );
    }).join('');

    modal.innerHTML =
      '<div class="sfx-pm__modal-head">' +
      '<div class="sfx-pm__modal-title">SFX Preset Library — Project File</div>' +
      '<button type="button" class="sfx-pm__btn sfx-pm__btn--icon-only sfx-pm__modal-close">' + ICON.clear + '</button>' +
      '</div>' +
      '<div class="sfx-pm__modal-body">' +
      '<div class="sfx-pm__field"><label class="sfx-pm__field-label">Project Name</label><input type="text" class="sfx-pm__field-input sfx-pm__proj-name" value="SFX Library Project" /></div>' +
      '<div class="sfx-pm__field"><label class="sfx-pm__field-label">Notes (Optional)</label><input type="text" class="sfx-pm__field-input sfx-pm__proj-notes" placeholder="Project notes..." /></div>' +
      '<div class="sfx-pm__step-status sfx-pm__proj-status" style="display:none;"></div>' +
      (savedRows ? '<div style="margin-top:8px;font-size:11px;font-weight:600;">Saved Projects</div><div style="display:flex;flex-direction:column;gap:4px;margin-top:4px;">' + savedRows + '</div>' : '') +
      '</div>' +
      '<div class="sfx-pm__modal-foot">' +
      '<button type="button" class="sfx-pm__btn sfx-pm__btn--secondary sfx-pm__modal-close">Close</button>' +
      '<button type="button" class="sfx-pm__btn sfx-pm__btn--primary sfx-pm__proj-save">Save .sfxproj</button>' +
      '</div>';

    backdrop.appendChild(modal);
    modalContainer.appendChild(backdrop);

    var close = function () {
      backdrop.classList.remove('is-open');
      setTimeout(function () { modalContainer.innerHTML = ''; }, 200);
    };
    modal.querySelectorAll('.sfx-pm__modal-close').forEach(function (b) { b.addEventListener('click', close); });

    modal.querySelectorAll('[data-reopen-proj]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var pid = btn.getAttribute('data-reopen-proj');
        var found = state.projects.find(function (pr) { return pr.id === pid; });
        if (found) {
          importProjectContent(JSON.stringify(found), found.name + '.sfxproj');
          close();
        }
      });
    });

    modal.querySelector('.sfx-pm__proj-save').addEventListener('click', async function () {
      var name = modal.querySelector('.sfx-pm__proj-name').value;
      var notes = modal.querySelector('.sfx-pm__proj-notes').value;
      var statusEl = modal.querySelector('.sfx-pm__proj-status');
      statusEl.style.display = 'block';
      statusEl.className = 'sfx-pm__step-status';
      statusEl.textContent = 'Saving project file…';
      try {
        var res = await saveProjectFileAsync(name, notes);
        if (!res.ok) throw new Error(res.error || 'Project save failed');
        statusEl.className = 'sfx-pm__step-status is-ok';
        statusEl.textContent = res.path ? ('Saved to ' + res.path) : 'Project saved!';
        showNotification('Saved project: ' + res.project.name);
      } catch (err) {
        statusEl.className = 'sfx-pm__step-status is-error';
        statusEl.textContent = 'Failed: ' + (err && err.message ? err.message : 'Write error');
      }
    });
  }

  function toggleFavorite(id) {
    var found = state.presets.find(function (p) { return p.id === id; });
    if (!found) return;
    found.favorite = !found.favorite;
    found.modifiedAt = Date.now();
    savePresets();
    updateTabCounts();
    renderPresetCards();
  }

  function duplicatePreset(id) {
    var found = state.presets.find(function (p) { return p.id === id; });
    if (!found) return;
    var dup = JSON.parse(JSON.stringify(found));
    dup.id = 'preset_' + Date.now();
    dup.name = dup.name + ' (Copy)';
    dup.createdAt = Date.now();
    dup.modifiedAt = Date.now();
    state.presets.unshift(dup);
    savePresets();
    updateTabCounts();
    renderPresetCards();
    showNotification('Duplicated preset: ' + dup.name);
  }

  function renamePreset(id, newName) {
    var found = state.presets.find(function (p) { return p.id === id; });
    var trimmed = String(newName || '').trim();
    if (!found || !trimmed) return false;
    found.name = trimmed;
    found.modifiedAt = Date.now();
    var res = savePresets();
    updateTabCounts();
    renderPresetCards();
    return res.ok;
  }

  function openRenameModal(preset) {
    var modalContainer = document.getElementById('sfx-pm-modals');
    if (!modalContainer) return;
    modalContainer.innerHTML = '';

    var backdrop = document.createElement('div');
    backdrop.className = 'sfx-pm__modal-backdrop is-open';
    var modal = document.createElement('div');
    modal.className = 'sfx-pm__modal';
    modal.innerHTML =
      '<div class="sfx-pm__modal-head"><div class="sfx-pm__modal-title">Rename Preset</div><button type="button" class="sfx-pm__btn sfx-pm__btn--icon-only sfx-pm__modal-close">' + ICON.clear + '</button></div>' +
      '<div class="sfx-pm__modal-body"><div class="sfx-pm__field"><label class="sfx-pm__field-label">New Name</label><input type="text" class="sfx-pm__field-input sfx-pm__rename-input" value="' + escapeHtmlText(preset.name) + '" /></div></div>' +
      '<div class="sfx-pm__modal-foot"><button type="button" class="sfx-pm__btn sfx-pm__btn--secondary sfx-pm__modal-cancel">Cancel</button><button type="button" class="sfx-pm__btn sfx-pm__btn--primary sfx-pm__rename-save">Rename</button></div>';

    backdrop.appendChild(modal);
    modalContainer.appendChild(backdrop);

    var close = function () {
      backdrop.classList.remove('is-open');
      setTimeout(function () { modalContainer.innerHTML = ''; }, 180);
    };
    var inp = modal.querySelector('.sfx-pm__rename-input');
    modal.querySelector('.sfx-pm__modal-close').addEventListener('click', close);
    modal.querySelector('.sfx-pm__modal-cancel').addEventListener('click', close);
    modal.querySelector('.sfx-pm__rename-save').addEventListener('click', function () {
      if (renamePreset(preset.id, inp.value)) {
        showNotification('Preset renamed to: ' + inp.value.trim());
      }
      close();
    });
    inp.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        if (renamePreset(preset.id, inp.value)) showNotification('Preset renamed to: ' + inp.value.trim());
        close();
      } else if (e.key === 'Escape') {
        close();
      }
    });
    inp.focus();
    inp.select();
  }

  function performPermanentDelete(id) {
    var idx = state.presets.findIndex(function (p) { return p.id === id; });
    if (idx === -1) return false;
    var preset = state.presets[idx];
    var name = preset.name;
    var others = state.presets.filter(function (p) { return p.id !== id; });

    try {
      if (nodeFs && nodePath) {
        if (preset.diskPath && nodeFs.existsSync(preset.diskPath)) {
          try { nodeFs.unlinkSync(preset.diskPath); } catch (eDsk) {}
        }
        if (preset.id) {
          var privDir = nodePath.join(getPresetAssetsDir(), String(preset.id));
          if (nodeFs.existsSync(privDir)) {
            var normPriv = privDir.replace(/\\/g, '/').toLowerCase() + '/';
            var sharedAsset = others.some(function (p) {
              return (p.clips || []).some(function (c) {
                var mp = String(c.mediaPath || c.portableMediaPath || '').replace(/\\/g, '/').toLowerCase();
                return mp.indexOf(normPriv) === 0;
              });
            });
            if (!sharedAsset) {
              if (typeof nodeFs.rmSync === 'function') {
                nodeFs.rmSync(privDir, { recursive: true, force: true });
              } else {
                nodeFs.readdirSync(privDir).forEach(function (f) {
                  try { nodeFs.unlinkSync(nodePath.join(privDir, f)); } catch (eF) {}
                });
                try { nodeFs.rmdirSync(privDir); } catch (eD) {}
              }
            }
          }
        }
      }

      state.presets.splice(idx, 1);
      savePresets();
      updateTabCounts();
      renderPresetCards();
      showNotification('Preset deleted: ' + name);
      return true;
    } catch (err) {
      showNotification('Failed to delete preset: ' + (err && err.message ? err.message : String(err)), true);
      return false;
    }
  }

  function openDeleteConfirmModal(preset) {
    if (!preset) return;
    var modalContainer = document.getElementById('sfx-pm-modals');
    if (!modalContainer) {
      deletePreset(preset.id);
      return;
    }
    modalContainer.innerHTML = '';

    var backdrop = document.createElement('div');
    backdrop.className = 'sfx-pm__modal-backdrop is-open';
    var modal = document.createElement('div');
    modal.className = 'sfx-pm__modal sfx-pm__delete-modal';
    modal.innerHTML =
      '<div class="sfx-pm__modal-head"><div class="sfx-pm__modal-title">Delete Preset?</div><button type="button" class="sfx-pm__btn sfx-pm__btn--icon-only sfx-pm__modal-close">' + ICON.clear + '</button></div>' +
      '<div class="sfx-pm__modal-body"><div style="font-size:12.5px;color:var(--sfx-text);line-height:1.5;">Are you sure you want to permanently delete <strong>"' + escapeHtmlText(preset.name) + '"</strong>?</div><div style="font-size:11px;color:var(--sfx-text-muted);margin-top:6px;">Original SFX library files and timeline clips will not be affected.</div></div>' +
      '<div class="sfx-pm__modal-foot"><button type="button" class="sfx-pm__btn sfx-pm__btn--secondary sfx-pm__modal-cancel">Cancel</button><button type="button" class="sfx-pm__btn sfx-pm__btn--primary sfx-pm__modal-confirm-delete" style="background:#e11d48;border-color:#e11d48;color:#ffffff;">Delete</button></div>';

    backdrop.appendChild(modal);
    modalContainer.appendChild(backdrop);
    var close = function () {
      backdrop.classList.remove('is-open');
      setTimeout(function () { modalContainer.innerHTML = ''; }, 180);
    };
    modal.querySelector('.sfx-pm__modal-close').addEventListener('click', close);
    modal.querySelector('.sfx-pm__modal-cancel').addEventListener('click', close);
    modal.querySelector('.sfx-pm__modal-confirm-delete').addEventListener('click', function () {
      performPermanentDelete(preset.id);
      close();
    });
  }

  function deletePreset(id) {
    return performPermanentDelete(id);
  }

  function showNotification(msg, isError) {
    var existing = document.getElementById('sfx-pm-toast');
    if (existing) existing.parentNode.removeChild(existing);
    var toast = document.createElement('div');
    toast.id = 'sfx-pm-toast';
    toast.style.cssText =
      'position:fixed;bottom:24px;left:50%;transform:translateX(-50%);z-index:999999;' +
      'background:' + (isError ? '#f43f5e' : '#10b981') + ';color:#ffffff;padding:8px 16px;border-radius:6px;' +
      'font-size:12px;font-weight:500;box-shadow:0 4px 16px rgba(0,0,0,0.5);pointer-events:none;' +
      'transition:opacity 0.2s ease;opacity:0;';
    toast.textContent = msg;
    document.body.appendChild(toast);
    setTimeout(function () { toast.style.opacity = '1'; }, 10);
    setTimeout(function () {
      toast.style.opacity = '0';
      setTimeout(function () { if (toast.parentNode) toast.parentNode.removeChild(toast); }, 200);
    }, 2800);
  }

  function setOpen(open) {
    build();
    if (!panel) return;
    if (document.body && !panel.parentNode) document.body.appendChild(panel);
    if (open) {
      panel.classList.add('is-open');
      loadPresets();
      updateTabCounts();
      renderPresetCards();
    } else {
      panel.classList.remove('is-open');
      closePopover();
    }
  }

  var api = {
    open: function () { setOpen(true); },
    close: function () { setOpen(false); },
    toggle: function () { setOpen(!api.isOpen()); },
    setOpen: setOpen,
    isOpen: function () { return !!(panel && panel.classList.contains('is-open')); },
    getState: function () { return JSON.parse(JSON.stringify(state)); },
    getPresets: function () { return state.presets.slice(); },
    savePreset: function (p) { state.presets.unshift(p); var r = savePresets(); updateTabCounts(); renderPresetCards(); return r; },
    duplicatePreset: duplicatePreset,
    renamePreset: renamePreset,
    toggleFavorite: toggleFavorite,
    deletePreset: deletePreset,
    importFolder: importFolder,
    importAudioFiles: importAudioFilesList,
    importPresetContent: importPresetContent,
    exportPresetPackage: exportPresetPackage,
    saveProjectFile: saveProjectFileAsync,
    importProjectContent: importProjectContent,
    verifyPresetMedia: verifyPresetMedia,
    formatDuration: formatDuration,
    sha256Hex: sha256Hex
  };

  window.__sfxPresetManager = api;

  if (typeof window !== 'undefined' && window.__sfxAuth && typeof window.__sfxAuth.registerModule === 'function') {
    window.__sfxAuth.registerModule('presets');
  }

  try {
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new CustomEvent('sfx-preset-manager-ready'));
    }
  } catch (e) {}

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', build);
  } else {
    setTimeout(build, 0);
  }
})();
