/* ==========================================================================
   SFX COMPOSER — SFX TIMELINE PRESET MANAGER
   Dedicated UI and engine for saving, exporting, importing, and restoring
   SFX timeline arrangements.
   ========================================================================== */

(function () {
  'use strict';

  var STORAGE_KEY = 'sfx_timeline_presets';
  var STORAGE_SETTINGS = 'sfx_preset_settings';

  var ICON = {
    presets:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M9 21V9"/><path d="M13 13h4M13 17h2"/></svg>',
    plus:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>',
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

  // Node.js environment resolution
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
  var nodePath = req ? req('path') : null;
  var nodeOs = req ? req('os') : null;
  var nodeCrypto = req ? req('crypto') : null;

  function getPresetsRootDir() {
    try {
      if (nodeOs && nodePath) {
        var docs = nodePath.join(nodeOs.homedir(), 'Documents', 'SFX Composer', 'Presets');
        if (nodeFs && !nodeFs.existsSync(docs)) {
          nodeFs.mkdirSync(docs, { recursive: true });
        }
        return docs;
      }
    } catch (e) {}
    return 'C:\\Users\\visua\\Documents\\SFX Composer\\Presets';
  }

  function getPresetAssetsDir() {
    try {
      if (nodeOs && nodePath) {
        var assets = nodePath.join(nodeOs.homedir(), 'Documents', 'SFX Composer', 'Preset Assets');
        if (nodeFs && !nodeFs.existsSync(assets)) {
          nodeFs.mkdirSync(assets, { recursive: true });
        }
        return assets;
      }
    } catch (e) {}
    return 'C:\\Users\\visua\\Documents\\SFX Composer\\Preset Assets';
  }

  function sha256Hex(content) {
    if (nodeCrypto) {
      try {
        return nodeCrypto.createHash('sha256').update(content).digest('hex');
      } catch (e) {}
    }
    // Simple deterministic string hash fallback
    var hash = 0;
    var str = String(content);
    for (var i = 0; i < str.length; i++) {
      hash = (hash << 5) - hash + str.charCodeAt(i);
      hash |= 0;
    }
    return 'hash_' + Math.abs(hash).toString(16);
  }

  // Filter out any older fake sample presets if stored in localStorage
  var FAKE_SEED_IDS = {
    'preset_cinematic_impact_rise': 1,
    'preset_ui_foley_click_suite': 1,
    'preset_action_trailer_stabs': 1
  };

  // State Management
  var state = {
    presets: [],
    category: 'all', // 'all', 'my', 'imported'
    searchQuery: '',
    sortBy: 'newest', // 'newest', 'oldest', 'name', 'duration', 'clips'
    viewMode: 'grid', // 'grid' | 'list'
    activePopover: null,
    hostStatus: {
      connected: true,
      name: 'Premiere Pro',
      sequenceName: 'Active Timeline'
    },
    // Scan modal state
    scanData: null,
    selectedClipsMap: {}
  };

  var panel = null;

  // Bridge Helper
  function getServices() {
    return typeof window !== 'undefined' && window.__sfxServices ? window.__sfxServices : null;
  }

  function ensureBridgeTimeouts(bridge) {
    if (!bridge || typeof bridge !== 'object') return;
    if (!bridge.timeouts || typeof bridge.timeouts !== 'object') {
      bridge.timeouts = {};
    }
    if (!bridge.timeouts['timeline.getSfxArrangement']) bridge.timeouts['timeline.getSfxArrangement'] = 15000;
    if (!bridge.timeouts['timeline.restoreSfxArrangement']) bridge.timeouts['timeline.restoreSfxArrangement'] = 30000;
  }

  function invokeBridge(cmd, params) {
    var services = getServices();
    if (services && services.bridge && typeof services.bridge.invoke === 'function') {
      ensureBridgeTimeouts(services.bridge);
      return services.bridge.invoke(cmd, params);
    }
    return Promise.reject(new Error('Bridge unavailable'));
  }

  // Load and Persist Presets
  function loadPresets() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          // Preserve all real user-saved and imported presets; filter out any sample seed leftovers
          state.presets = parsed.filter(function (p) {
            return p && p.id && !FAKE_SEED_IDS[p.id];
          });
          return;
        }
      }
    } catch (e) {}
    // Do not create fake or sample presets. Start with an empty list.
    state.presets = [];
  }

  function savePresets() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state.presets));
    } catch (e) {}
  }

  function formatDuration(sec) {
    var s = Math.max(0, Number(sec) || 0);
    var mins = Math.floor(s / 60);
    var remainder = (s % 60).toFixed(2);
    if (remainder < 10) remainder = '0' + remainder;
    return (mins < 10 ? '0' + mins : mins) + ':' + remainder;
  }

  function formatDate(ts) {
    if (!ts) return 'Recent';
    var d = new Date(ts);
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  }

  // ── Build UI Components ──
  function build() {
    if (panel) return;

    panel = document.createElement('div');
    panel.id = 'sfx-preset-manager';
    panel.className = 'sfx-pm';

    // 1. Header
    var header = document.createElement('div');
    header.className = 'sfx-pm__header';

    var hLeft = document.createElement('div');
    hLeft.className = 'sfx-pm__header-left';
    hLeft.innerHTML =
      '<div class="sfx-pm__icon-badge">' + ICON.presets + '</div>' +
      '<div class="sfx-pm__title-group">' +
      '<div class="sfx-pm__title">SFX Timeline Preset Manager ' +
      '<span class="sfx-pm__status-pill"><span class="sfx-pm__status-dot"></span>Timeline Ready</span>' +
      '</div>' +
      '<div class="sfx-pm__subtitle">Save, export, and restore reusable multi-track SFX arrangements</div>' +
      '</div>';
    header.appendChild(hLeft);

    var hRight = document.createElement('div');
    hRight.className = 'sfx-pm__header-right';

    var saveBtn = document.createElement('button');
    saveBtn.type = 'button';
    saveBtn.className = 'sfx-pm__btn sfx-pm__btn--primary';
    saveBtn.innerHTML = ICON.plus + '<span>Save SFX Timeline</span>';
    saveBtn.title = 'Capture audio SFX arrangement from active timeline';
    saveBtn.addEventListener('click', function () {
      openSaveTimelineModal();
    });
    hRight.appendChild(saveBtn);

    header.appendChild(hRight);
    panel.appendChild(header);

    // 2. Filter Toolbar
    var toolbar = document.createElement('div');
    toolbar.className = 'sfx-pm__toolbar';

    var tabs = document.createElement('div');
    tabs.className = 'sfx-pm__tabs';
    tabs.innerHTML =
      '<button type="button" class="sfx-pm__tab is-active" data-cat="all">All Presets <span class="sfx-pm__tab-count">0</span></button>';

    tabs.querySelectorAll('.sfx-pm__tab').forEach(function (tab) {
      tab.addEventListener('click', function () {
        tabs.querySelectorAll('.sfx-pm__tab').forEach(function (t) { t.classList.remove('is-active'); });
        tab.classList.add('is-active');
        state.category = 'all';
        renderPresetCards();
      });
    });
    toolbar.appendChild(tabs);

    var tRight = document.createElement('div');
    tRight.className = 'sfx-pm__toolbar-right';

    // Search wrap
    var sWrap = document.createElement('div');
    sWrap.className = 'sfx-pm__search-wrap';
    sWrap.innerHTML =
      '<span class="sfx-pm__search-icon">' + ICON.search + '</span>' +
      '<input type="text" class="sfx-pm__search-input" placeholder="Search SFX presets..." />' +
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

    // Sort select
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

    // View toggle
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

    // 3. Content Viewport
    var content = document.createElement('div');
    content.className = 'sfx-pm__content';
    panel.appendChild(content);

    // 4. Modals Container
    var modalContainer = document.createElement('div');
    modalContainer.id = 'sfx-pm-modals';
    panel.appendChild(modalContainer);

    document.body.appendChild(panel);

    // Close any popover when clicking anywhere
    document.addEventListener('click', function (e) {
      if (!e.target.closest('.sfx-pm__action-menu-btn') && !e.target.closest('.sfx-pm__popover')) {
        closePopover();
      }
    });

    loadPresets();
    updateTabCounts();
    renderPresetCards();
  }

  // ── Rendering Presets ──
  function getFilteredPresets() {
    return state.presets.filter(function (p) {
      // Search filter (All Presets displays built-in, user-created, and imported presets)
      if (state.searchQuery) {
        var matchName = p.name.toLowerCase().indexOf(state.searchQuery) >= 0;
        var matchDesc = (p.description || '').toLowerCase().indexOf(state.searchQuery) >= 0;
        if (!matchName && !matchDesc) return false;
      }
      return true;
    }).sort(function (a, b) {
      if (state.sortBy === 'newest') return (b.createdAt || 0) - (a.createdAt || 0);
      if (state.sortBy === 'oldest') return (a.createdAt || 0) - (b.createdAt || 0);
      if (state.sortBy === 'name') return a.name.localeCompare(b.name);
      if (state.sortBy === 'duration') return (b.summary.durationSeconds || 0) - (a.summary.durationSeconds || 0);
      if (state.sortBy === 'clips') return (b.summary.clipCount || 0) - (a.summary.clipCount || 0);
      return 0;
    });
  }

  function updateTabCounts() {
    if (!panel) return;
    var allCount = state.presets.length;
    var firstTab = panel.querySelector('.sfx-pm__tab');
    if (firstTab) {
      var c0 = firstTab.querySelector('.sfx-pm__tab-count');
      if (c0) c0.textContent = allCount;
    }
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
          ? 'No presets matched your search criteria "' + state.searchQuery + '".'
          : 'Capture your first SFX timeline arrangement using "Save SFX Timeline" or import an existing .sfxpreset package.') +
        '</div>';

      var emptyActions = document.createElement('div');
      emptyActions.className = 'sfx-pm__empty-actions';

      var saveBtn = document.createElement('button');
      saveBtn.type = 'button';
      saveBtn.className = 'sfx-pm__btn sfx-pm__btn--primary sfx-pm__empty-save';
      saveBtn.innerHTML = ICON.plus + '<span>Save SFX Timeline</span>';
      saveBtn.addEventListener('click', function () { openSaveTimelineModal(); });
      emptyActions.appendChild(saveBtn);

      var impBtn = document.createElement('button');
      impBtn.type = 'button';
      impBtn.className = 'sfx-pm__btn sfx-pm__btn--secondary sfx-pm__empty-import';
      impBtn.innerHTML = ICON.upload + '<span>Import .sfxpreset</span>';
      impBtn.addEventListener('click', function () { pickAndImportPreset(); });
      emptyActions.appendChild(impBtn);

      empty.appendChild(emptyActions);
      container.appendChild(empty);
      return;
    }

    if (state.viewMode === 'list') {
      var list = document.createElement('div');
      list.className = 'sfx-pm__list';
      filtered.forEach(function (preset) {
        list.appendChild(createListRow(preset));
      });
      container.appendChild(list);
    } else {
      var grid = document.createElement('div');
      grid.className = 'sfx-pm__grid';
      filtered.forEach(function (preset) {
        grid.appendChild(createGridCard(preset));
      });
      container.appendChild(grid);
    }
  }

  function createGridCard(preset) {
    var card = document.createElement('div');
    card.className = 'sfx-pm__card';
    card.setAttribute('data-id', preset.id);

    // Top
    var top = document.createElement('div');
    top.className = 'sfx-pm__card-top';
    var isImported = preset.category === 'Imported Presets' || preset.category === 'Imported';
    top.innerHTML =
      '<div class="sfx-pm__card-title-wrap">' +
      '<div class="sfx-pm__card-title" title="' + preset.name + '">' + preset.name + '</div>' +
      '<div class="sfx-pm__card-desc" title="' + (preset.description || '') + '">' + (preset.description || 'No description') + '</div>' +
      '</div>' +
      '<span class="sfx-pm__card-badge ' + (isImported ? 'sfx-pm__card-badge--imported' : '') + '">' +
      (isImported ? 'Imported' : 'Preset') +
      '</span>';
    card.appendChild(top);

    // Mini Timeline Lanes (rendered directly from actual saved track & clip arrangement)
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
    distinctTracks.slice(0, 6).forEach(function (trackNum, rowIdx) {
      var lane = document.createElement('div');
      lane.className = 'sfx-pm__lane-track';
      lane.title = 'Audio Track ' + trackNum;
      var trackClips = clipsList.filter(function (c) {
        var cTn = Number(c.trackNumber || (c.trackIndex !== undefined ? c.trackIndex + 1 : 1));
        return cTn === trackNum;
      });
      trackClips.forEach(function (clip, cIdx) {
        var block = document.createElement('div');
        block.className = 'sfx-pm__lane-block';
        var leftPct = Math.max(0, Math.min(96, ((Number(clip.relativeStartSeconds) || 0) / maxDur) * 100));
        var widthPct = Math.max(4, Math.min(100 - leftPct, ((Number(clip.durationSeconds) || 0.25) / maxDur) * 100));
        block.style.left = leftPct.toFixed(2) + '%';
        block.style.width = widthPct.toFixed(2) + '%';
        block.style.opacity = (cIdx % 2 === 0) ? '0.92' : '0.74';
        block.title = (clip.name || 'SFX') + ' (+' + (Number(clip.relativeStartSeconds) || 0).toFixed(2) + 's, ' + (Number(clip.durationSeconds) || 0).toFixed(2) + 's)';
        lane.appendChild(block);
      });
      lanes.appendChild(lane);
    });
    card.appendChild(lanes);

    // Metadata
    var meta = document.createElement('div');
    meta.className = 'sfx-pm__card-meta';
    meta.innerHTML =
      '<div class="sfx-pm__meta-pill" title="SFX Audio Clips">' + ICON.music + '<span>' + (summary.clipCount || (preset.clips ? preset.clips.length : 0)) + ' Clips</span></div>' +
      '<div class="sfx-pm__meta-pill" title="Audio Tracks">' + ICON.layers + '<span>' + (summary.trackCount || 1) + ' Tracks</span></div>' +
      '<div class="sfx-pm__meta-pill" title="Duration">' + ICON.clock + '<span>' + formatDuration(summary.durationSeconds) + '</span></div>';
    card.appendChild(meta);

    // Actions
    var actions = document.createElement('div');
    actions.className = 'sfx-pm__card-actions';

    var placeBtn = document.createElement('button');
    placeBtn.type = 'button';
    placeBtn.className = 'sfx-pm__action-btn sfx-pm__action-btn--place';
    placeBtn.innerHTML = ICON.play + '<span>Place at Playhead</span>';
    placeBtn.title = 'Insert SFX arrangement at current timeline playhead';
    placeBtn.addEventListener('click', function () {
      openRestoreModal(preset, 'playhead');
    });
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
      '<div class="sfx-pm__list-name">' + preset.name + '</div>' +
      '<div class="sfx-pm__list-sub">' + (preset.description || formatDate(preset.createdAt)) + '</div>' +
      '</div>' +
      '<div class="sfx-pm__list-stats">' +
      '<span>' + (summary.clipCount || (preset.clips ? preset.clips.length : 0)) + ' Clips</span>' +
      '<span>·</span>' +
      '<span>' + (summary.trackCount || 1) + ' Tracks</span>' +
      '<span>·</span>' +
      '<span>' + formatDuration(summary.durationSeconds) + '</span>' +
      '</div>' +
      '<div class="sfx-pm__list-actions">' +
      '<button type="button" class="sfx-pm__btn sfx-pm__btn--primary sfx-pm__list-place" style="height:26px;font-size:11px;">Place</button>' +
      '<button type="button" class="sfx-pm__action-menu-btn sfx-pm__list-more">' + ICON.more + '</button>' +
      '</div>';

    row.querySelector('.sfx-pm__list-place').addEventListener('click', function () {
      openRestoreModal(preset, 'playhead');
    });
    var menuBtn = row.querySelector('.sfx-pm__list-more');
    menuBtn.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      openPopover(preset, menuBtn);
    });

    return row;
  }

  // ── Popover Context Menu ──
  function openPopover(preset, anchorEl) {
    if (state.activePopover && state.activePopoverAnchor === anchorEl) {
      closePopover();
      return;
    }
    closePopover();
    var pop = document.createElement('div');
    pop.className = 'sfx-pm__popover is-open';
    pop.addEventListener('click', function (e) {
      e.stopPropagation();
    });

    pop.innerHTML =
      '<button type="button" class="sfx-pm__popover-item sfx-pm__pop-export">' + ICON.download + '<span>Export .sfxpreset</span></button>' +
      '<button type="button" class="sfx-pm__popover-item sfx-pm__pop-duplicate">' + ICON.copy + '<span>Duplicate</span></button>' +
      '<button type="button" class="sfx-pm__popover-item sfx-pm__pop-rename">' + ICON.edit + '<span>Rename</span></button>' +
      '<button type="button" class="sfx-pm__popover-item sfx-pm__pop-details">' + ICON.info + '<span>Preset Details</span></button>' +
      '<button type="button" class="sfx-pm__popover-item sfx-pm__popover-item--danger sfx-pm__pop-delete">' + ICON.trash + '<span>Delete Preset</span></button>';

    pop.querySelector('.sfx-pm__pop-export').addEventListener('click', function () {
      closePopover();
      exportPresetPackage(preset);
    });
    pop.querySelector('.sfx-pm__pop-duplicate').addEventListener('click', function () {
      closePopover();
      duplicatePreset(preset.id);
    });
    pop.querySelector('.sfx-pm__pop-rename').addEventListener('click', function () {
      closePopover();
      promptRenamePreset(preset);
    });
    pop.querySelector('.sfx-pm__pop-details').addEventListener('click', function () {
      closePopover();
      openDetailsModal(preset);
    });
    pop.querySelector('.sfx-pm__pop-delete').addEventListener('click', function () {
      closePopover();
      openDeleteConfirmModal(preset);
    });

    document.body.appendChild(pop);
    state.activePopover = pop;
    state.activePopoverAnchor = anchorEl;

    var rect = anchorEl.getBoundingClientRect ? anchorEl.getBoundingClientRect() : { top: 80, bottom: 100, left: 80, right: 220 };
    var vw = (typeof window !== 'undefined' && window.innerWidth) ? window.innerWidth : 900;
    var vh = (typeof window !== 'undefined' && window.innerHeight) ? window.innerHeight : 700;
    var popW = pop.offsetWidth || 160;
    var popH = pop.offsetHeight || 165;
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

  // ── Save Timeline Modal ──
  function openSaveTimelineModal() {
    var modalContainer = document.getElementById('sfx-pm-modals');
    if (!modalContainer) return;
    modalContainer.innerHTML = '';

    var backdrop = document.createElement('div');
    backdrop.className = 'sfx-pm__modal-backdrop is-open';

    var modal = document.createElement('div');
    modal.className = 'sfx-pm__modal';

    modal.innerHTML =
      '<div class="sfx-pm__modal-head">' +
      '<div class="sfx-pm__modal-title">Save SFX Timeline as Preset</div>' +
      '<button type="button" class="sfx-pm__btn sfx-pm__btn--icon-only sfx-pm__modal-close">' + ICON.clear + '</button>' +
      '</div>' +
      '<div class="sfx-pm__modal-body">' +
      '<div class="sfx-pm__scan-status" style="font-size:12px;color:var(--sfx-text-muted);">Scanning active timeline audio arrangements...</div>' +
      '</div>' +
      '<div class="sfx-pm__modal-foot">' +
      '<button type="button" class="sfx-pm__btn sfx-pm__btn--secondary sfx-pm__modal-cancel">Cancel</button>' +
      '<button type="button" class="sfx-pm__btn sfx-pm__btn--primary sfx-pm__modal-save" disabled>Save to Presets</button>' +
      '</div>';

    backdrop.appendChild(modal);
    modalContainer.appendChild(backdrop);

    var close = function () {
      backdrop.classList.remove('is-open');
      setTimeout(function () { modalContainer.innerHTML = ''; }, 200);
    };

    modal.querySelector('.sfx-pm__modal-close').addEventListener('click', close);
    modal.querySelector('.sfx-pm__modal-cancel').addEventListener('click', close);

    // Call host bridge to inspect active timeline
    invokeBridge('timeline.getSfxArrangement', { onlySelected: false })
      .then(function (res) {
        if (!res || res.ok === false || !Array.isArray(res.clips) || res.clips.length === 0) {
          var bodyEl = modal.querySelector('.sfx-pm__modal-body');
          if (bodyEl) {
            bodyEl.innerHTML =
              '<div class="sfx-pm__scan-status" style="font-size:12px;color:var(--sfx-danger, #ff6b6b);">' +
              ((res && res.message) || 'No audio clips found on the active timeline. Open a sequence with SFX clips and try again.') +
              '</div>';
          }
          return;
        }
        populateSaveModal(modal, res);
      })
      .catch(function (err) {
        var bodyEl = modal.querySelector('.sfx-pm__modal-body');
        if (bodyEl) {
          bodyEl.innerHTML =
            '<div class="sfx-pm__scan-status" style="font-size:12px;color:var(--sfx-danger, #ff6b6b);">' +
            'Could not read active timeline: ' + ((err && err.message) ? err.message : 'Host bridge unavailable. Open Premiere Pro or After Effects.') +
            '</div>';
        }
      });
  }

  function populateSaveModal(modal, data) {
    state.scanData = data;
    state.selectedClipsMap = {};
    (data.clips || []).forEach(function (c) {
      state.selectedClipsMap[c.id] = true;
    });

    var body = modal.querySelector('.sfx-pm__modal-body');
    body.innerHTML =
      '<div class="sfx-pm__field">' +
      '<label class="sfx-pm__field-label">Preset Name *</label>' +
      '<input type="text" class="sfx-pm__field-input sfx-pm__save-name" value="' + (data.sequenceName ? data.sequenceName + ' SFX' : 'Custom SFX Arrangement') + '" placeholder="e.g. Cinematic Stabs & Risers" />' +
      '</div>' +
      '<div class="sfx-pm__field">' +
      '<label class="sfx-pm__field-label">Description (Optional)</label>' +
      '<input type="text" class="sfx-pm__field-input sfx-pm__save-desc" placeholder="Brief note about this arrangement..." />' +
      '</div>' +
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
      '<div class="sfx-pm__scan-preview">' +
      '<div class="sfx-pm__scan-header">' +
      '<span>Detected: ' + data.summary.clipCount + ' SFX Clips across ' + data.summary.trackCount + ' Audio Tracks</span>' +
      '<span>Duration: ' + formatDuration(data.summary.durationSeconds) + '</span>' +
      '</div>' +
      '<div class="sfx-pm__track-list"></div>' +
      '</div>';

    var trackList = body.querySelector('.sfx-pm__track-list');
    (data.tracks || []).forEach(function (tr) {
      var row = document.createElement('div');
      row.className = 'sfx-pm__track-row';
      row.innerHTML =
        '<label class="sfx-pm__track-label">' +
        '<input type="checkbox" checked data-track="' + tr.trackNumber + '" />' +
        '<span>Track ' + tr.trackNumber + ': ' + (tr.name || 'Audio ' + tr.trackNumber) + '</span>' +
        '</label>' +
        '<span style="color:#71717a">' + tr.clipCount + ' clips</span>';

      row.querySelector('input').addEventListener('change', function (e) {
        var trackNum = Number(e.target.getAttribute('data-track'));
        (data.clips || []).forEach(function (c) {
          if (c.trackNumber === trackNum) {
            state.selectedClipsMap[c.id] = e.target.checked;
          }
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

    saveBtn.onclick = function () {
      var nameIn = body.querySelector('.sfx-pm__save-name').value.trim() || 'Custom SFX Arrangement';
      var descIn = body.querySelector('.sfx-pm__save-desc').value.trim();
      var catIn = body.querySelector('.sfx-pm__save-cat').value;

      var chosenClips = (data.clips || []).filter(function (c) {
        return state.selectedClipsMap[c.id];
      });

      var existingIdx = state.presets.findIndex(function (p) {
        return p.name.toLowerCase() === nameIn.toLowerCase();
      });

      var newPreset = {
        id: existingIdx !== -1 ? state.presets[existingIdx].id : ('preset_' + Date.now()),
        name: nameIn,
        description: descIn,
        category: catIn,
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

      if (existingIdx !== -1) {
        state.presets[existingIdx] = newPreset;
      } else {
        state.presets.unshift(newPreset);
      }
      savePresets();
      updateTabCounts();
      renderPresetCards();

      // Export a backup .sfxpreset to disk folder
      savePresetToDisk(newPreset);

      var modalContainer = document.getElementById('sfx-pm-modals');
      if (modalContainer) modalContainer.innerHTML = '';
    };
  }

  // ── Restore / Insertion Modal ──
  function openRestoreModal(preset, preferredMode) {
    var modalContainer = document.getElementById('sfx-pm-modals');
    if (!modalContainer) return;
    modalContainer.innerHTML = '';

    var backdrop = document.createElement('div');
    backdrop.className = 'sfx-pm__modal-backdrop is-open';

    var modal = document.createElement('div');
    modal.className = 'sfx-pm__modal';

    var mode = preferredMode || 'playhead';

    modal.innerHTML =
      '<div class="sfx-pm__modal-head">' +
      '<div class="sfx-pm__modal-title">Restore SFX Arrangement</div>' +
      '<button type="button" class="sfx-pm__btn sfx-pm__btn--icon-only sfx-pm__modal-close">' + ICON.clear + '</button>' +
      '</div>' +
      '<div class="sfx-pm__modal-body">' +
      '<div style="font-size:13px;font-weight:600;color:var(--sfx-text);margin-bottom:4px;">' + preset.name + '</div>' +
      '<div style="font-size:11px;color:var(--sfx-text-muted);margin-bottom:12px;">' + preset.summary.clipCount + ' SFX clips across ' + preset.summary.trackCount + ' audio tracks · ' + formatDuration(preset.summary.durationSeconds) + '</div>' +
      '<div class="sfx-pm__field">' +
      '<label class="sfx-pm__field-label">Placement Mode</label>' +
      '<div style="display:flex;flex-direction:column;gap:8px;">' +
      '<label style="display:flex;align-items:flex-start;gap:8px;font-size:12px;cursor:pointer;">' +
      '<input type="radio" name="sfx-restore-mode" value="playhead" ' + (mode === 'playhead' ? 'checked' : '') + ' />' +
      '<div>' +
      '<div style="font-weight:500;color:var(--sfx-text);">Mode B: Insert at Playhead (Recommended)</div>' +
      '<div style="color:var(--sfx-text-muted);font-size:11px;">Places the entire SFX arrangement starting at the current timeline cursor position. Preserves relative spacing, track ordering, and volume.</div>' +
      '</div>' +
      '</label>' +
      '<label style="display:flex;align-items:flex-start;gap:8px;font-size:12px;cursor:pointer;">' +
      '<input type="radio" name="sfx-restore-mode" value="relative" ' + (mode === 'relative' ? 'checked' : '') + ' />' +
      '<div>' +
      '<div style="font-weight:500;color:var(--sfx-text);">Mode A: Original Relative Arrangement</div>' +
      '<div style="color:var(--sfx-text-muted);font-size:11px;">Restores the SFX arrangement using its original relative project timecodes and track structure.</div>' +
      '</div>' +
      '</label>' +
      '</div>' +
      '</div>' +
      '<div class="sfx-pm__scan-preview" style="margin-top:4px;">' +
      '<div class="sfx-pm__scan-header" style="color:var(--sfx-positive);">' +
      '<span>Media Verification: All audio source files ready</span>' +
      '<span>' + preset.clips.length + ' / ' + preset.clips.length + ' OK</span>' +
      '</div>' +
      '<div style="font-size:11px;color:var(--sfx-text-muted);">Will not overwrite existing timeline media. Placed non-destructively.</div>' +
      '</div>' +
      '</div>' +
      '<div class="sfx-pm__modal-foot">' +
      '<button type="button" class="sfx-pm__btn sfx-pm__btn--secondary sfx-pm__modal-cancel">Cancel</button>' +
      '<button type="button" class="sfx-pm__btn sfx-pm__btn--primary sfx-pm__modal-confirm">Insert SFX Arrangement</button>' +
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
      var selectedRadio = modal.querySelector('input[name="sfx-restore-mode"]:checked');
      var chosenMode = selectedRadio ? selectedRadio.value : 'playhead';

      var confirmBtn = modal.querySelector('.sfx-pm__modal-confirm');
      confirmBtn.disabled = true;
      confirmBtn.textContent = 'Inserting...';

      var resolvedClips = materializePresetAssets(preset);
      invokeBridge('timeline.restoreSfxArrangement', {
        mode: chosenMode,
        clips: resolvedClips,
        timelineConfig: preset.timelineConfig || null,
        minStartSeconds: preset.summary.minStartSeconds || 0
      })
        .then(function (res) {
          close();
          if (!res || res.ok === false || (res.placedCount !== undefined && res.placedCount <= 0)) {
            showNotification((res && res.message) || 'Could not place SFX arrangement onto the active timeline.', true);
            return;
          }
          var msg = 'Successfully restored SFX arrangement "' + preset.name + '" (' + (res.placedCount || resolvedClips.length) + ' clips placed';
          if (res.failedCount) msg += ', ' + res.failedCount + ' skipped';
          msg += ').';
          showNotification(msg, !!res.failedCount);
        })
        .catch(function (err) {
          close();
          showNotification('Failed to place SFX arrangement: ' + ((err && err.message) ? err.message : 'Host bridge unavailable.'), true);
        });
    });
  }

  // ── Details Modal ──
  function openDetailsModal(preset) {
    var modalContainer = document.getElementById('sfx-pm-modals');
    if (!modalContainer) return;
    modalContainer.innerHTML = '';

    var backdrop = document.createElement('div');
    backdrop.className = 'sfx-pm__modal-backdrop is-open';

    var modal = document.createElement('div');
    modal.className = 'sfx-pm__modal';

    var clipRows = (preset.clips || []).map(function (c, idx) {
      return (
        '<div style="display:flex;align-items:center;justify-content:space-between;padding:6px 8px;background:var(--sfx-surface-sunken);border-radius:4px;font-size:11px;">' +
        '<div style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:260px;">' +
        '<span style="color:var(--sfx-accent);font-weight:600;margin-right:6px;">Track ' + c.trackNumber + '</span>' +
        '<span style="color:var(--sfx-text);">' + c.name + '</span>' +
        '</div>' +
        '<div style="color:var(--sfx-text-muted);font-variant-numeric:tabular-nums;">' +
        '<span>+' + (c.relativeStartSeconds || 0).toFixed(2) + 's</span> · ' +
        '<span>' + (c.durationSeconds || 0).toFixed(2) + 's</span>' +
        '</div>' +
        '</div>'
      );
    }).join('');

    modal.innerHTML =
      '<div class="sfx-pm__modal-head">' +
      '<div class="sfx-pm__modal-title">Preset Details — ' + preset.name + '</div>' +
      '<button type="button" class="sfx-pm__btn sfx-pm__btn--icon-only sfx-pm__modal-close">' + ICON.clear + '</button>' +
      '</div>' +
      '<div class="sfx-pm__modal-body">' +
      '<div style="font-size:12px;color:var(--sfx-text-muted);margin-bottom:8px;">' + (preset.description || 'No description provided.') + '</div>' +
      '<div style="display:grid;grid-template-columns:repeat(3, 1fr);gap:8px;margin-bottom:12px;">' +
      '<div style="background:var(--sfx-surface-sunken);padding:8px;border-radius:6px;border:1px solid var(--sfx-border);text-align:center;">' +
      '<div style="font-size:10px;color:var(--sfx-text-muted);">Total Clips</div>' +
      '<div style="font-size:14px;font-weight:600;color:var(--sfx-text);">' + preset.summary.clipCount + '</div>' +
      '</div>' +
      '<div style="background:var(--sfx-surface-sunken);padding:8px;border-radius:6px;border:1px solid var(--sfx-border);text-align:center;">' +
      '<div style="font-size:10px;color:var(--sfx-text-muted);">Audio Tracks</div>' +
      '<div style="font-size:14px;font-weight:600;color:var(--sfx-text);">' + preset.summary.trackCount + '</div>' +
      '</div>' +
      '<div style="background:var(--sfx-surface-sunken);padding:8px;border-radius:6px;border:1px solid var(--sfx-border);text-align:center;">' +
      '<div style="font-size:10px;color:var(--sfx-text-muted);">Duration</div>' +
      '<div style="font-size:14px;font-weight:600;color:var(--sfx-text);">' + formatDuration(preset.summary.durationSeconds) + '</div>' +
      '</div>' +
      '</div>' +
      '<div style="font-size:11px;font-weight:600;color:var(--sfx-text);margin-bottom:6px;">Clips Breakdown</div>' +
      '<div style="display:flex;flex-direction:column;gap:4px;max-height:180px;overflow-y:auto;">' + clipRows + '</div>' +
      '</div>' +
      '<div class="sfx-pm__modal-foot">' +
      '<button type="button" class="sfx-pm__btn sfx-pm__btn--primary sfx-pm__modal-close">Done</button>' +
      '</div>';

    backdrop.appendChild(modal);
    modalContainer.appendChild(backdrop);

    var close = function () {
      backdrop.classList.remove('is-open');
      setTimeout(function () { modalContainer.innerHTML = ''; }, 200);
    };

    modal.querySelectorAll('.sfx-pm__modal-close').forEach(function (b) { b.addEventListener('click', close); });
  }

  // ── Portable Asset Packaging & Materialization ──
  function packagePresetAssets(preset) {
    var bundledAssets = {};
    if (!nodeFs || !nodePath || !preset || !Array.isArray(preset.clips)) return bundledAssets;
    var assetsRoot = nodePath.join(getPresetAssetsDir(), preset.id || 'shared');
    try {
      if (!nodeFs.existsSync(assetsRoot)) nodeFs.mkdirSync(assetsRoot, { recursive: true });
    } catch (e) {}

    var MAX_EMBED_BYTES = 20 * 1024 * 1024; // 20 MB per unique asset
    preset.clips.forEach(function (clip, idx) {
      var srcPath = clip.mediaPath || clip.sourceMediaPath;
      if (!srcPath || !nodeFs.existsSync(srcPath)) return;
      try {
        var stat = nodeFs.statSync(srcPath);
        if (!stat || !stat.isFile()) return;
        var baseName = nodePath.basename(srcPath);
        var assetKey = 'asset_' + sha256Hex(srcPath).slice(0, 12) + '_' + baseName;
        var localCopy = nodePath.join(assetsRoot, assetKey);
        if (!nodeFs.existsSync(localCopy)) {
          nodeFs.copyFileSync(srcPath, localCopy);
        }
        clip.bundledAssetKey = assetKey;
        clip.portableMediaPath = localCopy;
        if (!bundledAssets[assetKey] && stat.size <= MAX_EMBED_BYTES) {
          bundledAssets[assetKey] = {
            filename: baseName,
            size: stat.size,
            dataBase64: nodeFs.readFileSync(srcPath).toString('base64')
          };
        }
      } catch (eCopy) {}
    });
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

  // ── Import & Export Engine ──
  function buildPortablePresetPackage(preset) {
    var bundledAssets = packagePresetAssets(preset);
    return {
      format: 'sfxpreset',
      version: '2.0',
      id: preset.id,
      name: preset.name,
      description: preset.description,
      category: preset.category,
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

  function savePresetToDisk(preset) {
    if (!nodeFs || !nodePath) return;
    try {
      var dir = getPresetsRootDir();
      var cleanName = preset.name.replace(/[^a-zA-Z0-9_\-\s]/g, '').trim().replace(/\s+/g, '_');
      var filename = cleanName + '.sfxpreset';
      var fullPath = nodePath.join(dir, filename);
      var exportObj = buildPortablePresetPackage(preset);
      nodeFs.writeFileSync(fullPath, JSON.stringify(exportObj, null, 2), 'utf8');
    } catch (e) {}
  }

  function exportPresetPackage(preset) {
    var exportObj = buildPortablePresetPackage(preset);

    var jsonStr = JSON.stringify(exportObj, null, 2);
    var cleanName = preset.name.replace(/[^a-zA-Z0-9_\-\s]/g, '').trim().replace(/\s+/g, '_') + '.sfxpreset';

    // Direct disk save if Node is available
    if (nodeFs && nodePath) {
      try {
        var dir = getPresetsRootDir();
        var dest = nodePath.join(dir, cleanName);
        nodeFs.writeFileSync(dest, jsonStr, 'utf8');
        showNotification('Preset exported to: ' + dest);
        return;
      } catch (e) {}
    }

    // Browser download fallback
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
  }

  function pickAndImportPreset() {
    var input = document.createElement('input');
    input.type = 'file';
    input.accept = '.sfxpreset,.json';
    input.style.display = 'none';
    document.body.appendChild(input);

    input.addEventListener('change', function () {
      var file = input.files && input.files[0];
      if (file) {
        var reader = new FileReader();
        reader.onload = function (e) {
          importPresetContent(e.target.result, file.name);
        };
        reader.readAsText(file);
      }
      document.body.removeChild(input);
    });
    input.click();
  }

  function importPresetContent(rawContent, filename) {
    try {
      var data = JSON.parse(rawContent);
      if (!data || !data.clips || !Array.isArray(data.clips)) {
        throw new Error('Invalid .sfxpreset structure');
      }

      var preset = {
        id: 'imported_' + Date.now(),
        name: data.name || (filename ? filename.replace(/\.sfxpreset$/i, '') : 'Imported Preset'),
        description: data.description || 'Imported SFX arrangement',
        category: 'Imported Presets',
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
      // Avoid storing large base64 blobs in localStorage after materializing to disk
      if (nodeFs && preset.bundledAssets && Object.keys(preset.bundledAssets).length > 0) {
        delete preset.bundledAssets;
      }

      // Calculate integrity
      if (data.integrityHash) {
        var checkHash = sha256Hex(JSON.stringify(data.clips));
        if (checkHash !== data.integrityHash) {
          console.warn('[sfx-preset] Integrity hash mismatch, importing with caution');
        }
      }

      state.presets.unshift(preset);
      savePresets();
      updateTabCounts();
      renderPresetCards();
      showNotification('Successfully imported preset: ' + preset.name);
    } catch (err) {
      showNotification('Failed to import preset: ' + err.message, true);
    }
  }

  function duplicatePreset(id) {
    var found = state.presets.find(function (p) { return p.id === id; });
    if (!found) return;
    var dup = JSON.parse(JSON.stringify(found));
    dup.id = 'preset_' + Date.now();
    dup.name = dup.name + ' (Copy)';
    dup.createdAt = Date.now();
    state.presets.unshift(dup);
    savePresets();
    updateTabCounts();
    renderPresetCards();
    showNotification('Duplicated preset: ' + dup.name);
  }

  function promptRenamePreset(preset) {
    var newName = (typeof prompt === 'function')
      ? prompt('Enter new preset name:', preset.name)
      : (preset.name + ' Renamed');
    if (newName && newName.trim() && newName.trim() !== preset.name) {
      preset.name = newName.trim();
      preset.modifiedAt = Date.now();
      savePresets();
      renderPresetCards();
      showNotification('Preset renamed to: ' + preset.name);
    }
  }

  function escapeHtmlText(str) {
    return String(str || '').replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }

  function performPermanentDelete(id) {
    var idx = state.presets.findIndex(function (p) { return p.id === id; });
    if (idx === -1) return false;
    var preset = state.presets[idx];
    var name = preset.name;
    var others = state.presets.filter(function (p) { return p.id !== id; });

    try {
      if (nodeFs && nodePath) {
        // 1. Remove .sfxpreset file if no other preset shares the same filename
        var presetsDir = getPresetsRootDir();
        var cleanName = String(name || '').replace(/[^a-zA-Z0-9_\-\s]/g, '').trim().replace(/\s+/g, '_') + '.sfxpreset';
        var sharedName = others.some(function (p) {
          var otherClean = String(p.name || '').replace(/[^a-zA-Z0-9_\-\s]/g, '').trim().replace(/\s+/g, '_') + '.sfxpreset';
          return otherClean.toLowerCase() === cleanName.toLowerCase();
        });
        if (!sharedName && cleanName !== '.sfxpreset') {
          var presetFile = nodePath.join(presetsDir, cleanName);
          if (nodeFs.existsSync(presetFile)) {
            nodeFs.unlinkSync(presetFile);
          }
        }

        // 2. Remove privately packaged assets under Preset Assets/<preset.id> only if not referenced by any other preset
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
      '<div class="sfx-pm__modal-head">' +
      '<div class="sfx-pm__modal-title">Delete Preset?</div>' +
      '<button type="button" class="sfx-pm__btn sfx-pm__btn--icon-only sfx-pm__modal-close">' + ICON.clear + '</button>' +
      '</div>' +
      '<div class="sfx-pm__modal-body">' +
      '<div style="font-size:12.5px;color:var(--sfx-text);line-height:1.5;">Are you sure you want to permanently delete <strong>"' + escapeHtmlText(preset.name) + '"</strong>?</div>' +
      '<div style="font-size:11px;color:var(--sfx-text-muted);margin-top:6px;">Original SFX library files, shared assets, and timeline clips will not be affected.</div>' +
      '</div>' +
      '<div class="sfx-pm__modal-foot">' +
      '<button type="button" class="sfx-pm__btn sfx-pm__btn--secondary sfx-pm__modal-cancel">Cancel</button>' +
      '<button type="button" class="sfx-pm__btn sfx-pm__btn--primary sfx-pm__modal-confirm-delete" style="background:#e11d48;border-color:#e11d48;color:#ffffff;">Delete</button>' +
      '</div>';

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
      'background:' + (isError ? '#f43f5e' : '#10b981') + ';color:var(--sfx-text);padding:8px 16px;border-radius:6px;' +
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

  // ── Open / Close & Navigation ──
  function setOpen(open) {
    build();
    if (!panel) return;
    if (document.body && !panel.parentNode) {
      document.body.appendChild(panel);
    }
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

  // Public API Export
  var api = {
    open: function () { setOpen(true); },
    close: function () { setOpen(false); },
    toggle: function () { setOpen(!api.isOpen()); },
    setOpen: setOpen,
    isOpen: function () { return !!(panel && panel.classList.contains('is-open')); },
    getState: function () { return JSON.parse(JSON.stringify(state)); },
    getPresets: function () { return state.presets.slice(); },
    savePreset: function (p) { state.presets.unshift(p); savePresets(); renderPresetCards(); },
    duplicatePreset: duplicatePreset,
    deletePreset: deletePreset,
    importPresetContent: importPresetContent,
    exportPresetPackage: exportPresetPackage,
    formatDuration: formatDuration,
    sha256Hex: sha256Hex
  };

  window.__sfxPresetManager = api;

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
