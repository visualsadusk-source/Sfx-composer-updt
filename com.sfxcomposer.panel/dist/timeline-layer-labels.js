/* ==========================================================================
   SFX COMPOSER — INLINE TIMELINE LAYER COLOR LABELS
   Directly integrates into the main SFX Library interface to allow 1-click
   timeline layer/clip color labeling without leaving the library.
   ========================================================================== */

(function () {
  'use strict';

  var STORAGE_KEY = 'sfx_layer_label_colors';
  var AUTOSAVE_KEY = 'sfx_lcft_autosave_enabled';
  var AUTOSAVE_INTERVAL_MS = 30000; // 30 seconds

  function loadAutoSavePref() {
    try {
      var v = localStorage.getItem(AUTOSAVE_KEY);
      if (v === 'false' || v === '0') return false;
    } catch (e) {}
    return true; // Default: ON
  }

  var DEFAULT_COLORS = [
    { key: 'red', name: 'Red', hex: '#ff3b30', premiereIndex: 6, aeIndex: 1 },
    { key: 'yellow', name: 'Yellow', hex: '#ffcc00', premiereIndex: 15, aeIndex: 2 },
    { key: 'green', name: 'Green', hex: '#34c759', premiereIndex: 13, aeIndex: 9 },
    { key: 'blue', name: 'Blue', hex: '#007aff', premiereIndex: 9, aeIndex: 8 },
    { key: 'purple', name: 'Purple', hex: '#af52de', premiereIndex: 8, aeIndex: 10 },
    { key: 'orange', name: 'Orange', hex: '#ff9500', premiereIndex: 7, aeIndex: 11 },
    { key: 'neutral', name: 'Neutral', hex: '#8e8e93', premiereIndex: 12, aeIndex: 0 }
  ];

  var state = {
    colors: loadColors(),
    activeKey: null,
    activeMode: 'L', // 'L' (Labels), 'C' (Clear Cache), 'S' (Auto Save)
    autoSaveEnabled: loadAutoSavePref(),
    autoSaveStatus: '',
    dirty: false,
    dirtySeq: 0,
    lastSavedSignature: '',
    lastSavedAt: 0,
    manualSavedAt: 0,
    popoverOpen: false,
    selection: {
      connected: false,
      host: '',
      timelineName: '',
      count: 0,
      labelIndex: -1,
      colorKey: '',
      mixed: false,
      selectedNames: [],
      reason: ''
    }
  };

  var container = null;
  var observer = null;
  var syncTimer = null;
  var syncing = false;

  function loadColors() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        return DEFAULT_COLORS.map(function (c) {
          return Object.assign({}, c, { hex: parsed[c.key] || c.hex });
        });
      }
    } catch (e) {}
    return DEFAULT_COLORS.map(function (c) { return Object.assign({}, c); });
  }

  function saveColors() {
    try {
      var map = {};
      state.colors.forEach(function (c) { map[c.key] = c.hex; });
      localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
    } catch (e) {}
  }

  function getServices() {
    return (typeof window !== 'undefined' && window.__sfxServices) ? window.__sfxServices : null;
  }

  var paletteSyncedForHost = '';

  function ensureBridgeTimeouts(bridge) {
    if (!bridge || typeof bridge !== 'object') return;
    if (!bridge.timeouts || typeof bridge.timeouts !== 'object') {
      bridge.timeouts = {};
    }
    if (!bridge.timeouts['timeline.getLabelColor']) bridge.timeouts['timeline.getLabelColor'] = 5000;
    if (!bridge.timeouts['timeline.setLabelColor']) bridge.timeouts['timeline.setLabelColor'] = 8000;
    if (!bridge.timeouts['timeline.getLabelPalette']) bridge.timeouts['timeline.getLabelPalette'] = 5000;
  }

  function invokeBridge(cmd, params) {
    var services = getServices();
    if (services && services.bridge && typeof services.bridge.invoke === 'function') {
      ensureBridgeTimeouts(services.bridge);
      return services.bridge.invoke(cmd, params);
    }
    return Promise.reject(new Error('Bridge unavailable'));
  }

  // ── Build DOM ──
  function build() {
    if (container) return container;

    container = document.createElement('div');
    container.id = 'sfx-layer-labels';
    container.className = 'sfx-ll';

    // 1. Header Row
    var head = document.createElement('div');
    head.className = 'sfx-ll__header';

    var left = document.createElement('div');
    left.className = 'sfx-ll__title-wrap';
    left.innerHTML =
      '<span class="sfx-ll__dot"></span>' +
      '<span class="sfx-ll__title">Labels</span>' +
      '<span class="sfx-ll__status" title="Active timeline selection">No selection</span>' +
      '<button type="button" class="sfx-ll__settings-btn" title="Customize Label Colors">' +
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
      '<circle cx="12" cy="12" r="3"/>' +
      '<path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/>' +
      '</svg>' +
      '</button>';

    left.querySelector('.sfx-ll__settings-btn').addEventListener('click', function (e) {
      e.stopPropagation();
      togglePopover();
    });
    head.appendChild(left);

    // Right side: compact tab buttons (L, C, S, O, T)
    var badgesWrap = document.createElement('div');
    badgesWrap.className = 'sfx-ll__badges';
    badgesWrap.setAttribute('role', 'tablist');
    var modes = [
      { id: 'L', title: 'Labels (L)' },
      { id: 'C', title: 'Clear Cache (C)' },
      { id: 'S', title: 'Auto Save (S)' }
    ];
    var tabButtons = {};
    var panels = {};

    modes.forEach(function (m) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'sfx-ll__badge' + (m.id === state.activeMode ? ' is-active' : '');
      b.setAttribute('data-badge', m.id);
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-selected', m.id === state.activeMode ? 'true' : 'false');
      b.title = m.title;
      b.textContent = m.id;
      b.addEventListener('click', function () {
        setActiveTab(m.id);
      });
      tabButtons[m.id] = b;
      badgesWrap.appendChild(b);
    });
    head.appendChild(badgesWrap);
    container.appendChild(head);

    // 2. Tab Panels (only active tab's panel is displayed)
    // 2a. L — Labels Panel (Continuous Color Strip)
    var labelsPanel = document.createElement('div');
    labelsPanel.className = 'sfx-ll__panel sfx-ll__panel--labels' + (state.activeMode === 'L' ? ' is-active' : '');
    labelsPanel.setAttribute('data-panel', 'L');

    var strip = document.createElement('div');
    strip.className = 'sfx-ll__strip';

    state.colors.forEach(function (c) {
      var swatch = document.createElement('button');
      swatch.type = 'button';
      swatch.className = 'sfx-ll__swatch';
      swatch.setAttribute('data-key', c.key);
      swatch.title = c.name + ' (' + c.hex + ')';
      swatch.style.backgroundColor = c.hex;

      swatch.addEventListener('click', function () {
        applyColor(c.key);
      });

      strip.appendChild(swatch);
    });
    labelsPanel.appendChild(strip);
    panels.L = labelsPanel;
    container.appendChild(labelsPanel);

    // 2b. C — Clear Cache Panel
    var cachePanel = document.createElement('div');
    cachePanel.id = 'sfx-ll-cache-panel';
    cachePanel.className = 'sfx-ll__panel sfx-ll__panel--cache' + (state.activeMode === 'C' ? ' is-active' : '');
    cachePanel.setAttribute('data-panel', 'C');
    cachePanel.innerHTML =
      '<div class="sfx-ll__cache-row">' +
      '  <button type="button" id="sfx-ll-clear-cache-btn" class="sfx-ll__cache-btn">' +
      '    <svg class="sfx-ll__broom-icon" viewBox="0 0 24 24" fill="none" stroke="#f59e0b" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 3l-7 7"/><path d="M12 10l-7 7 3 3 7-7"/><path d="M5 17l-2 4 4-2"/></svg>' +
      '    <span class="sfx-ll__cache-txt-red">Clear</span> <span class="sfx-ll__cache-txt-white">Full Cache</span>' +
      '  </button>' +
      '  <div id="sfx-ll-cache-status" class="sfx-ll__cache-status">Premiere Pro Media Cache</div>' +
      '</div>';
    panels.C = cachePanel;
    container.appendChild(cachePanel);

    var clearBtn = cachePanel.querySelector('#sfx-ll-clear-cache-btn');
    var cacheStatusEl = cachePanel.querySelector('#sfx-ll-cache-status');
    if (clearBtn) {
      clearBtn.addEventListener('click', function () {
        if (clearBtn.disabled) return;
        clearBtn.disabled = true;
        if (cacheStatusEl) {
          cacheStatusEl.textContent = 'Clearing Media Cache…';
          cacheStatusEl.className = 'sfx-ll__cache-status';
        }
        setTimeout(function () {
          var res = clearPremiereMediaCache();
          clearBtn.disabled = false;
          if (!res.ok) {
            if (cacheStatusEl) {
              cacheStatusEl.textContent = res.error || 'Could not clear cache.';
              cacheStatusEl.className = 'sfx-ll__cache-status is-error';
            }
            return;
          }
          var msg = res.deletedFiles > 0
            ? ('Cleared ' + res.deletedFiles + ' files (' + formatBytes(res.freedBytes) + ')' + (res.lockedSkipped > 0 ? ', ' + res.lockedSkipped + ' in use' : ''))
            : (res.lockedSkipped > 0 ? (res.lockedSkipped + ' files in use by Premiere Pro') : 'Already clean (0 B)');
          if (cacheStatusEl) {
            cacheStatusEl.textContent = msg;
            cacheStatusEl.className = 'sfx-ll__cache-status is-ok';
          }
        }, 0);
      });
    }

    // 2c. S — Auto Save Panel
    var savePanel = document.createElement('div');
    savePanel.id = 'sfx-ll-autosave-panel';
    savePanel.className = 'sfx-ll__panel sfx-ll__panel--autosave' + (state.activeMode === 'S' ? ' is-active' : '');
    savePanel.setAttribute('data-panel', 'S');
    savePanel.innerHTML =
      '<div class="sfx-ll__as-row">' +
      '  <div class="sfx-ll__as-left">' +
      '    <span class="sfx-ll__as-label">Auto Save</span>' +
      '    <button type="button" id="sfx-ll-autosave-toggle" class="sfx-ll__as-toggle' + (state.autoSaveEnabled ? ' is-on' : '') + '" role="switch" aria-checked="' + (state.autoSaveEnabled ? 'true' : 'false') + '">' +
      '      <span class="sfx-ll__as-track"><span class="sfx-ll__as-knob"></span></span>' +
      '      <span class="sfx-ll__as-state">' + (state.autoSaveEnabled ? 'ON' : 'OFF') + '</span>' +
      '    </button>' +
      '  </div>' +
      '  <div id="sfx-ll-autosave-status" class="sfx-ll__as-status">' + (state.autoSaveEnabled ? 'Ready' : 'Off') + '</div>' +
      '</div>';
    panels.S = savePanel;
    container.appendChild(savePanel);

    var asToggle = savePanel.querySelector('#sfx-ll-autosave-toggle');
    if (asToggle) {
      asToggle.addEventListener('click', function () {
        setAutoSaveEnabled(!state.autoSaveEnabled);
      });
    }

    function setActiveTab(tabId) {
      if (!panels[tabId]) return;
      state.activeMode = tabId;
      Object.keys(tabButtons).forEach(function (k) {
        var active = (k === tabId);
        tabButtons[k].classList.toggle('is-active', active);
        tabButtons[k].setAttribute('aria-selected', active ? 'true' : 'false');
      });
      Object.keys(panels).forEach(function (k) {
        panels[k].classList.toggle('is-active', k === tabId);
      });
      var titleEl = container.querySelector('.sfx-ll__title');
      var statusEl = container.querySelector('.sfx-ll__status');
      var settingsBtn = container.querySelector('.sfx-ll__settings-btn');
      if (titleEl) {
        titleEl.textContent = tabId === 'L' ? 'Labels' : tabId === 'C' ? 'Clear Cache' : tabId === 'S' ? 'Auto Save' : (tabId + ' Panel');
      }
      if (statusEl) statusEl.style.display = tabId === 'L' ? '' : 'none';
      if (settingsBtn) settingsBtn.style.display = tabId === 'L' ? '' : 'none';
      if (tabId !== 'L') setPopoverOpen(false);
    }
    container._setActiveTab = setActiveTab;

    // 3. Settings Popover
    var popover = document.createElement('div');
    popover.className = 'sfx-ll__popover';
    popover.innerHTML =
      '<div class="sfx-ll__popover-head">' +
      '<span class="sfx-ll__popover-title">Custom Label Colors</span>' +
      '<button type="button" class="sfx-ll__popover-close">' +
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:14px;height:14px;"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>' +
      '</button>' +
      '</div>' +
      '<div class="sfx-ll__color-rows"></div>' +
      '<div class="sfx-ll__popover-actions">' +
      '<button type="button" class="sfx-ll__btn-subtle sfx-ll__reset-btn">Reset Defaults</button>' +
      '<button type="button" class="sfx-ll__btn-done sfx-ll__done-btn">Done</button>' +
      '</div>';

    popover.querySelector('.sfx-ll__popover-close').addEventListener('click', function () {
      setPopoverOpen(false);
    });
    popover.querySelector('.sfx-ll__done-btn').addEventListener('click', function () {
      setPopoverOpen(false);
    });
    popover.querySelector('.sfx-ll__reset-btn').addEventListener('click', function () {
      resetColors();
    });

    container.appendChild(popover);

    // 4. Toast element
    var toast = document.createElement('div');
    toast.className = 'sfx-ll__toast';
    container.appendChild(toast);

    // Close popover when clicking outside
    document.addEventListener('click', function (e) {
      if (state.popoverOpen && !container.contains(e.target)) {
        setPopoverOpen(false);
      }
    });

    renderColorRows();
    return container;
  }

  function renderColorRows() {
    if (!container) return;
    var rowsWrap = container.querySelector('.sfx-ll__color-rows');
    if (!rowsWrap) return;
    rowsWrap.innerHTML = '';

    state.colors.forEach(function (c) {
      var row = document.createElement('div');
      row.className = 'sfx-ll__color-row';

      var left = document.createElement('div');
      left.className = 'sfx-ll__row-left';

      var pickerWrap = document.createElement('div');
      pickerWrap.className = 'sfx-ll__color-picker-wrap';
      pickerWrap.style.backgroundColor = c.hex;

      var colorIn = document.createElement('input');
      colorIn.type = 'color';
      colorIn.value = c.hex;

      pickerWrap.appendChild(colorIn);

      var lbl = document.createElement('span');
      lbl.className = 'sfx-ll__color-label';
      lbl.textContent = c.name;

      left.appendChild(pickerWrap);
      left.appendChild(lbl);
      row.appendChild(left);

      var hexIn = document.createElement('input');
      hexIn.type = 'text';
      hexIn.className = 'sfx-ll__hex-input';
      hexIn.value = c.hex;
      hexIn.maxLength = 7;

      colorIn.addEventListener('input', function () {
        c.hex = colorIn.value;
        pickerWrap.style.backgroundColor = c.hex;
        hexIn.value = c.hex;
        updateStripColor(c.key, c.hex);
        saveColors();
      });

      hexIn.addEventListener('change', function () {
        var v = hexIn.value.trim();
        if (/^#[0-9a-f]{6}$/i.test(v)) {
          c.hex = v;
          colorIn.value = v;
          pickerWrap.style.backgroundColor = v;
          updateStripColor(c.key, v);
          saveColors();
        } else {
          hexIn.value = c.hex;
        }
      });

      row.appendChild(hexIn);
      rowsWrap.appendChild(row);
    });
  }

  function updateStripColor(key, hex) {
    if (!container) return;
    var swatch = container.querySelector('.sfx-ll__swatch[data-key="' + key + '"]');
    if (swatch) {
      swatch.style.backgroundColor = hex;
      swatch.title = key.toUpperCase() + ' (' + hex + ')';
    }
  }

  function resetColors() {
    state.colors = DEFAULT_COLORS.map(function (c) { return Object.assign({}, c); });
    saveColors();
    state.colors.forEach(function (c) {
      updateStripColor(c.key, c.hex);
    });
    renderColorRows();
    showToast('Restored default label colors');
  }

  function setPopoverOpen(open) {
    state.popoverOpen = open;
    if (!container) return;
    var pop = container.querySelector('.sfx-ll__popover');
    if (pop) {
      if (open) pop.classList.add('is-open');
      else pop.classList.remove('is-open');
    }
  }

  function togglePopover() {
    setPopoverOpen(!state.popoverOpen);
  }

  function showToast(msg) {
    if (!container) return;
    var toast = container.querySelector('.sfx-ll__toast');
    if (!toast) return;
    toast.textContent = msg;
    toast.classList.add('is-visible');
    setTimeout(function () {
      toast.classList.remove('is-visible');
    }, 2200);
  }

  function resolveKeyFromIndex(host, labelIndex) {
    if (labelIndex === undefined || labelIndex === null || labelIndex < 0) return '';
    var idx = Number(labelIndex);
    var match = state.colors.find(function (c) {
      return host === 'aftereffects' ? c.aeIndex === idx : c.premiereIndex === idx;
    });
    return match ? match.key : '';
  }

  function updateSelectionUI(sel) {
    sel = sel || state.selection;
    if (!container) return;

    var dot = container.querySelector('.sfx-ll__dot');
    var statusEl = container.querySelector('.sfx-ll__status');
    var count = Number(sel.count) || 0;
    var key = sel.mixed ? '' : (sel.colorKey || resolveKeyFromIndex(sel.host, sel.labelIndex));
    state.activeKey = key || null;

    container.querySelectorAll('.sfx-ll__swatch').forEach(function (el) {
      el.classList.toggle('is-selected', !!key && el.getAttribute('data-key') === key);
    });

    if (dot) {
      var cObj = key ? state.colors.find(function (x) { return x.key === key; }) : null;
      dot.style.background = cObj ? cObj.hex : (count > 0 ? '#34c759' : '#9ca3af');
    }

    if (statusEl) {
      statusEl.classList.toggle('is-active', count > 0);
      if (!sel.connected) {
        statusEl.textContent = 'Host offline';
        statusEl.title = sel.reason || 'Open Premiere Pro or After Effects';
      } else if (sel.ok === false && sel.reason) {
        statusEl.textContent = 'No timeline';
        statusEl.title = sel.reason;
      } else if (count === 0) {
        statusEl.textContent = 'No selection';
        statusEl.title = sel.timelineName ? ('Active: ' + sel.timelineName + ' — Select a clip or layer') : 'Select a clip or layer in the timeline';
      } else {
        var unit = sel.host === 'aftereffects' ? (count === 1 ? 'layer' : 'layers') : (count === 1 ? 'clip' : 'clips');
        var colorLabel = sel.mixed ? 'Mixed' : (key ? (key.charAt(0).toUpperCase() + key.slice(1)) : 'Selected');
        statusEl.textContent = count + ' ' + unit + ' · ' + colorLabel;
        statusEl.title = (sel.selectedNames && sel.selectedNames.length)
          ? sel.selectedNames.join(', ')
          : (sel.timelineName || 'Timeline selection synchronized');
      }
    }
  }

  function applySelectionSnapshot(res, connected) {
    res = res || {};
    state.selection = {
      connected: connected !== false,
      ok: res.ok !== false,
      host: res.host || state.selection.host || '',
      timelineName: res.timelineName || '',
      count: Number(res.count) || 0,
      labelIndex: res.labelIndex !== undefined ? Number(res.labelIndex) : -1,
      colorKey: res.colorKey || '',
      mixed: !!res.mixed,
      selectedNames: Array.isArray(res.selectedNames) ? res.selectedNames : [],
      reason: res.reason || ''
    };
    updateSelectionUI(state.selection);
    return state.selection;
  }

  function syncPaletteFromHost(host) {
    if (!host || paletteSyncedForHost === host) return Promise.resolve();
    paletteSyncedForHost = host;
    return invokeBridge('timeline.getLabelPalette', {})
      .then(function (res) {
        if (!res || !res.ok || !Array.isArray(res.labels) || !res.labels.length) return;
        res.labels.forEach(function (nl) {
          var target = state.colors.find(function (c) { return c.key === nl.key; });
          if (!target) return;
          if (nl.name) target.name = nl.name;
          if (host === 'aftereffects') target.aeIndex = Number(nl.index);
          else target.premiereIndex = Number(nl.index);
          if (nl.hex && /^#[0-9a-f]{6}$/i.test(nl.hex)) {
            target.hex = nl.hex;
            updateStripColor(target.key, target.hex);
          }
        });
        renderColorRows();
      })
      .catch(function () {});
  }

  function syncFromHost() {
    if (syncing) return Promise.resolve(state.selection);
    var services = getServices();
    if (!services || !services.bridge || typeof services.bridge.invoke !== 'function') {
      return Promise.resolve(applySelectionSnapshot({ ok: false, count: 0, reason: 'Bridge unavailable' }, false));
    }
    syncing = true;
    return invokeBridge('timeline.getLabelColor', {})
      .then(function (res) {
        syncing = false;
        if (res && res.host) syncPaletteFromHost(res.host);
        return applySelectionSnapshot(res, true);
      })
      .catch(function (err) {
        syncing = false;
        return applySelectionSnapshot({
          ok: false,
          count: 0,
          reason: (err && err.message) ? err.message : 'Host unavailable'
        }, false);
      });
  }

  // ── Color Action & Timeline Application ──
  function applyColor(key) {
    var colorObj = state.colors.find(function (c) { return c.key === key; });
    if (!colorObj) return Promise.resolve({ ok: false });

    var prevKey = state.activeKey;
    state.activeKey = key;

    // Call host ExtendScript to apply color to the CURRENTLY selected timeline items
    return invokeBridge('timeline.setLabelColor', {
      mode: state.activeMode,
      colorKey: key,
      colorHex: colorObj.hex,
      colorIndex: colorObj.premiereIndex,
      premiereIndex: colorObj.premiereIndex,
      aeIndex: colorObj.aeIndex
    })
      .then(function (res) {
        if (!res || res.ok === false || (res.updatedCount !== undefined && res.updatedCount <= 0)) {
          state.activeKey = prevKey;
          updateSelectionUI(state.selection);
          var failMsg = (res && res.message) || 'Select a clip or layer first.';
          showToast(failMsg);
          syncFromHost();
          return res || { ok: false, message: failMsg };
        }
        if (res.selection) {
          applySelectionSnapshot(res.selection, true);
        } else {
          state.activeKey = key;
          if (container) {
            container.querySelectorAll('.sfx-ll__swatch').forEach(function (el) {
              el.classList.toggle('is-selected', el.getAttribute('data-key') === key);
            });
          }
          syncFromHost();
        }
        var count = res.updatedCount || 1;
        var unit = res.host === 'aftereffects' ? (count > 1 ? 'layers' : 'layer') : (count > 1 ? 'clips' : 'clip');
        showToast('Applied ' + colorObj.name + ' to ' + count + ' ' + unit);
        return res;
      })
      .catch(function (err) {
        state.activeKey = prevKey;
        updateSelectionUI(state.selection);
        var msg = err && err.message ? err.message : '';
        if (msg && msg !== 'Bridge unavailable') {
          showToast(msg);
          syncFromHost();
        } else {
          showToast('Host unavailable — select a clip or layer in Premiere Pro / After Effects');
        }
        return { ok: false, message: msg || 'Bridge unavailable' };
      });
  }

  // ── Mount into Main SFX Library ──
  function attach() {
    var library = document.querySelector('.sfx-library');
    if (!library) {
      // If not yet available, fallback to shell content or root
      var content = document.querySelector('.sfx-shell__content');
      if (content) library = content;
    }
    if (!library) return false;

    if (!container) build();

    var toolbar = library.querySelector('.sfx-toolbar');
    if (toolbar && toolbar.nextSibling !== container) {
      // Place right below the toolbar and above the asset split view
      toolbar.insertAdjacentElement('afterend', container);
      return true;
    } else if (!toolbar && library.firstChild !== container) {
      library.insertBefore(container, library.firstChild);
      return true;
    }
    return true;
  }

  function start() {
    attach();
    syncFromHost();
    observer = new MutationObserver(function () {
      attach();
    });
    observer.observe(document.body, { childList: true, subtree: true });
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('resize', attach);
      window.addEventListener('focus', syncFromHost);
      window.addEventListener('sfx-timeline-selection-changed', function () {
        markDirty();
        syncFromHost();
      });
    }
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('visibilitychange', function () {
        if (!document.hidden) syncFromHost();
      });
    }
    if (!syncTimer && typeof setInterval === 'function') {
      syncTimer = setInterval(function () {
        if (typeof document !== 'undefined' && document.hidden) return;
        if (container && document.body && document.body.contains(container)) {
          syncFromHost();
        }
      }, 900);
    }
  }

  function getNodeRequire() {
    try {
      if (typeof window !== 'undefined') {
        if (window.cep_node && typeof window.cep_node.require === 'function') return window.cep_node.require;
        if (typeof window.require === 'function') return window.require;
      }
      if (typeof require === 'function') return require;
    } catch (e) {}
    return null;
  }

  function formatBytes(bytes) {
    bytes = Number(bytes) || 0;
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    if (bytes < 1024 * 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
    return (bytes / (1024 * 1024 * 1024)).toFixed(2) + ' GB';
  }

  function getPremiereMediaCacheDirs(pathMod, osMod) {
    var dirs = [];
    var plat = osMod.platform();
    if (plat === 'win32') {
      var appData = process.env.APPDATA || pathMod.join(osMod.homedir(), 'AppData', 'Roaming');
      var localApp = process.env.LOCALAPPDATA || pathMod.join(osMod.homedir(), 'AppData', 'Local');
      ['Media Cache', 'Media Cache Files', 'Peak Files'].forEach(function (sub) {
        dirs.push(pathMod.join(appData, 'Adobe', 'Common', sub));
        dirs.push(pathMod.join(localApp, 'Adobe', 'Common', sub));
      });
    } else if (plat === 'darwin') {
      var home = osMod.homedir();
      ['Media Cache', 'Media Cache Files', 'Peak Files'].forEach(function (sub) {
        dirs.push(pathMod.join(home, 'Library', 'Application Support', 'Adobe', 'Common', sub));
        dirs.push(pathMod.join(home, 'Library', 'Caches', 'Adobe', 'Common', sub));
      });
    }
    return dirs;
  }

  function isSafeCacheDir(dirPath, pathMod) {
    var norm = pathMod.resolve(dirPath).replace(/\\/g, '/').toLowerCase();
    return /\/adobe\/common\/(media cache|media cache files|peak files)$/.test(norm) ||
           /sfx-premiere-cache-test/.test(norm);
  }

  function clearPremiereMediaCache(overrideDirs) {
    var req = getNodeRequire();
    if (!req) return { ok: false, error: 'File system access unavailable in this host.' };
    try {
      var fs = req('fs');
      var pathMod = req('path');
      var osMod = req('os');
      var targets = Array.isArray(overrideDirs) && overrideDirs.length ? overrideDirs : getPremiereMediaCacheDirs(pathMod, osMod);
      var deletedFiles = 0;
      var freedBytes = 0;
      var lockedSkipped = 0;
      var errors = [];
      var scannedDirs = [];

      function cleanDir(dir) {
        if (!fs.existsSync(dir)) return;
        var entries = fs.readdirSync(dir, { withFileTypes: true });
        for (var i = 0; i < entries.length; i++) {
          var ent = entries[i];
          var full = pathMod.join(dir, ent.name);
          if (ent.isDirectory()) {
            cleanDir(full);
            try { fs.rmdirSync(full); } catch (eDir) {}
          } else if (ent.isFile()) {
            if (/\.(prproj|aep)$/i.test(ent.name)) continue;
            try {
              var st = fs.statSync(full);
              fs.unlinkSync(full);
              deletedFiles += 1;
              freedBytes += st ? (st.size || 0) : 0;
            } catch (err) {
              if (err && (err.code === 'EBUSY' || err.code === 'EPERM' || err.code === 'EACCES')) {
                lockedSkipped += 1;
              } else {
                errors.push(err && err.message ? err.message : String(err));
              }
            }
          }
        }
      }

      targets.forEach(function (d) {
        if (!isSafeCacheDir(d, pathMod)) return;
        if (fs.existsSync(d)) {
          scannedDirs.push(d);
          cleanDir(d);
        }
      });

      if (errors.length > 0 && deletedFiles === 0) {
        return { ok: false, error: errors[0], deletedFiles: 0, freedBytes: 0, lockedSkipped: lockedSkipped };
      }
      return {
        ok: true,
        scannedDirs: scannedDirs,
        deletedFiles: deletedFiles,
        freedBytes: freedBytes,
        lockedSkipped: lockedSkipped,
        errors: errors
      };
    } catch (e) {
      return { ok: false, error: e && e.message ? e.message : 'Cache cleanup failed.' };
    }
  }

  // ── Auto Save & Crash Recovery Controller (30s Interval + Atomic Writes) ──
  var autoSaveTimer = null;
  var autoSaveInFlight = false;
  var pendingSaveAfterFlight = false;
  var overrideAutoSaveDir = null;

  function getAutoSavePaths() {
    var req = getNodeRequire();
    if (!req) return null;
    try {
      var fsMod = req('fs');
      var pathMod = req('path');
      var osMod = req('os');
      var dir = overrideAutoSaveDir;
      if (!dir) {
        var base = process.platform === 'win32'
          ? (process.env.APPDATA || pathMod.join(osMod.homedir(), 'AppData', 'Roaming'))
          : (process.platform === 'darwin'
            ? pathMod.join(osMod.homedir(), 'Library', 'Application Support')
            : (process.env.XDG_CONFIG_HOME || pathMod.join(osMod.homedir(), '.config')));
        dir = pathMod.join(base, 'SFX Composer', 'AutoSave');
      }
      return {
        fs: fsMod,
        path: pathMod,
        dir: dir,
        projectFile: pathMod.join(dir, 'project_state.json'),
        recoveryFile: pathMod.join(dir, 'recovery.json')
      };
    } catch (e) {
      return null;
    }
  }

  function atomicWriteJson(fsMod, pathMod, targetPath, dataObj) {
    var dir = pathMod.dirname(targetPath);
    fsMod.mkdirSync(dir, { recursive: true });
    var tmpPath = targetPath + '.tmp.' + (typeof process !== 'undefined' && process.pid ? process.pid : '0') + '.' + Date.now();
    var json = JSON.stringify(dataObj, null, 2);
    try {
      fsMod.writeFileSync(tmpPath, json, 'utf8');
      var st = fsMod.statSync(tmpPath);
      if (!st || st.size === 0) throw new Error('Empty temp file');
      fsMod.renameSync(tmpPath, targetPath);
      return { ok: true };
    } catch (err) {
      try { if (fsMod.existsSync(tmpPath)) fsMod.unlinkSync(tmpPath); } catch (eCleanup) {}
      return { ok: false, error: err && err.message ? err.message : 'Atomic write failed' };
    }
  }

  function collectProjectSnapshot(info, cleanExit) {
    var wsSettings = null;
    try {
      if (typeof window !== 'undefined' && window.__sfxWorkspaceSettings && typeof window.__sfxWorkspaceSettings.getSettings === 'function') {
        wsSettings = window.__sfxWorkspaceSettings.getSettings();
      }
    } catch (e) {}
    var presets = null;
    try {
      if (typeof window !== 'undefined' && window.__sfxPresetManager && typeof window.__sfxPresetManager.getPresets === 'function') {
        presets = window.__sfxPresetManager.getPresets();
      }
    } catch (e) {}
    var cfg = {};
    try {
      if (typeof localStorage !== 'undefined') {
        ['sfx_layer_label_colors', 'sfx_workspace_settings.v1', 'sfx_bgm_flow_settings', 'sfx_audio_tools_settings'].forEach(function (k) {
          var v = localStorage.getItem(k);
          if (v !== null) cfg[k] = v;
        });
      }
    } catch (e) {}
    return {
      version: 1,
      savedAt: Date.now(),
      manualSavedAt: state.manualSavedAt || 0,
      cleanExit: !!cleanExit,
      projectInfo: info || null,
      selection: Object.assign({}, state.selection),
      colors: state.colors.slice(),
      workspaceSettings: wsSettings,
      presetsCount: Array.isArray(presets) ? presets.length : 0,
      config: cfg
    };
  }

  function formatSaveTime(ts) {
    var d = ts ? new Date(ts) : new Date();
    return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  }

  function updateAutoSaveUI(statusText, statusKind) {
    if (!container) return;
    var btn = container.querySelector('#sfx-ll-autosave-toggle');
    if (btn) {
      btn.classList.toggle('is-on', !!state.autoSaveEnabled);
      btn.setAttribute('aria-checked', state.autoSaveEnabled ? 'true' : 'false');
      var lbl = btn.querySelector('.sfx-ll__as-state');
      if (lbl) lbl.textContent = state.autoSaveEnabled ? 'ON' : 'OFF';
    }
    var st = container.querySelector('#sfx-ll-autosave-status');
    if (st && statusText !== undefined) {
      st.textContent = statusText;
      st.className = 'sfx-ll__as-status' + (statusKind ? (' is-' + statusKind) : '');
    }
  }

  function markDirty() {
    state.dirty = true;
    state.dirtySeq += 1;
    updateAutoSaveUI('Unsaved Changes', 'dirty');
  }

  function buildSaveSignature(info) {
    var p = info && info.projectPath ? String(info.projectPath) : '';
    var t = info && info.timelineName ? String(info.timelineName) : '';
    var c = state.selection ? String(state.selection.count || 0) : '0';
    return p + '|' + t + '|' + c + '|' + String(state.dirtySeq);
  }

  function writeRecoverySnapshot(info, cleanExit) {
    var paths = getAutoSavePaths();
    if (!paths) return { ok: false, error: 'Filesystem unavailable' };
    var snap = collectProjectSnapshot(info, cleanExit);
    var recRes = atomicWriteJson(paths.fs, paths.path, paths.recoveryFile, snap);
    if (!recRes.ok) return recRes;
    if (cleanExit || state.manualSavedAt > 0) {
      atomicWriteJson(paths.fs, paths.path, paths.projectFile, snap);
    }
    return { ok: true, snapshot: snap };
  }

  function checkRecoveryAvailable() {
    var paths = getAutoSavePaths();
    if (!paths) return null;
    try {
      if (!paths.fs.existsSync(paths.recoveryFile)) return null;
      var rec = JSON.parse(paths.fs.readFileSync(paths.recoveryFile, 'utf8'));
      if (!rec || rec.cleanExit === true || !rec.savedAt) return null;
      var manualTs = 0;
      if (paths.fs.existsSync(paths.projectFile)) {
        try {
          var proj = JSON.parse(paths.fs.readFileSync(paths.projectFile, 'utf8'));
          manualTs = Number(proj && proj.manualSavedAt) || 0;
        } catch (e) {}
      }
      if (manualTs > 0 && rec.savedAt <= manualTs) {
        return null; // Never replace a newer manually saved project with an older backup
      }
      return rec;
    } catch (e) {
      return null;
    }
  }

  function applyRecoverySnapshot(rec) {
    if (!rec || typeof rec !== 'object') return false;
    try {
      if (Array.isArray(rec.colors) && rec.colors.length) {
        state.colors = rec.colors.map(function (c) { return Object.assign({}, c); });
        saveColors();
      }
      if (rec.config && typeof localStorage !== 'undefined') {
        Object.keys(rec.config).forEach(function (k) {
          localStorage.setItem(k, String(rec.config[k]));
        });
      }
      var paths = getAutoSavePaths();
      if (paths) {
        var finalized = Object.assign({}, rec, { cleanExit: true, recoveredAt: Date.now() });
        atomicWriteJson(paths.fs, paths.path, paths.recoveryFile, finalized);
      }
      state.dirty = false;
      updateAutoSaveUI('Recovered ' + formatSaveTime(rec.savedAt), 'saved');
      return true;
    } catch (e) {
      return false;
    }
  }

  function dismissRecovery() {
    var paths = getAutoSavePaths();
    if (!paths) return;
    try {
      if (paths.fs.existsSync(paths.recoveryFile)) {
        var rec = JSON.parse(paths.fs.readFileSync(paths.recoveryFile, 'utf8'));
        rec.cleanExit = true;
        atomicWriteJson(paths.fs, paths.path, paths.recoveryFile, rec);
      }
    } catch (e) {}
  }

  function renderRecoveryBanner() {
    if (!container) return;
    var rec = checkRecoveryAvailable();
    var existing = container.querySelector('#sfx-ll-recovery-bar');
    if (!rec) {
      if (existing) existing.remove();
      return;
    }
    if (existing) return;
    var bar = document.createElement('div');
    bar.id = 'sfx-ll-recovery-bar';
    bar.className = 'sfx-ll__recovery';
    bar.innerHTML =
      '<span class="sfx-ll__recovery-txt">Recovery available (' + formatSaveTime(rec.savedAt) + ')</span>' +
      '<div class="sfx-ll__recovery-btns">' +
      '  <button type="button" class="sfx-ll__rec-btn is-primary" data-rec="apply">Recover</button>' +
      '  <button type="button" class="sfx-ll__rec-btn" data-rec="dismiss">Dismiss</button>' +
      '</div>';
    bar.querySelector('[data-rec="apply"]').addEventListener('click', function () {
      if (applyRecoverySnapshot(rec)) bar.remove();
    });
    bar.querySelector('[data-rec="dismiss"]').addEventListener('click', function () {
      dismissRecovery();
      bar.remove();
    });
    container.appendChild(bar);
  }

  function triggerAutoSave(force) {
    var isManual = !!force;
    if (!isManual && !state.autoSaveEnabled) {
      return Promise.resolve({ ok: false, disabled: true });
    }
    if (autoSaveInFlight) {
      if (isManual) pendingSaveAfterFlight = true;
      return Promise.resolve({ ok: false, busy: true });
    }

    autoSaveInFlight = true;
    var services = getServices();
    var hasBridge = !!(services && services.bridge && typeof services.bridge.invoke === 'function');
    var infoPromise = hasBridge
      ? invokeBridge('project.info').catch(function () { return null; })
      : Promise.resolve(null);

    return infoPromise.then(function (info) {
      var sig = buildSaveSignature(info);
      if (!isManual && !state.dirty && state.lastSavedSignature && sig === state.lastSavedSignature) {
        autoSaveInFlight = false;
        return { ok: true, skipped: true, reason: 'No changes detected' };
      }

      updateAutoSaveUI('Saving\u2026', 'saving');
      saveColors();
      if (typeof window !== 'undefined' && window.__sfxWorkspaceSettings && typeof window.__sfxWorkspaceSettings.flushSave === 'function') {
        try { window.__sfxWorkspaceSettings.flushSave(); } catch (e) {}
      }

      if (isManual) {
        state.manualSavedAt = Date.now();
      }

      var localRes = writeRecoverySnapshot(info, false);
      var hostPromise = hasBridge
        ? invokeBridge('project.save')
        : Promise.resolve({ ok: localRes.ok, localOnly: true });

      return hostPromise
        .then(function (res) {
          autoSaveInFlight = false;
          var ok = (res && res.ok) || (res && res.skipped && localRes.ok);
          if (ok) {
            state.dirty = false;
            state.lastSavedSignature = sig;
            state.lastSavedAt = Date.now();
            updateAutoSaveUI('Saved ' + formatSaveTime(state.lastSavedAt), 'saved');
            if (pendingSaveAfterFlight) {
              pendingSaveAfterFlight = false;
              triggerAutoSave(true);
            }
            return { ok: true, res: res, local: localRes };
          }
          updateAutoSaveUI('Save Failed', 'error');
          if (pendingSaveAfterFlight) {
            pendingSaveAfterFlight = false;
            triggerAutoSave(true);
          }
          return { ok: false, error: (res && res.error && res.error.message) || localRes.error || 'Save Failed' };
        })
        .catch(function (err) {
          autoSaveInFlight = false;
          updateAutoSaveUI('Save Failed', 'error');
          if (pendingSaveAfterFlight) {
            pendingSaveAfterFlight = false;
            triggerAutoSave(true);
          }
          return { ok: false, error: (err && err.message) ? err.message : 'Save Failed' };
        });
    });
  }

  function stopAutoSaveTimer() {
    if (autoSaveTimer) {
      clearInterval(autoSaveTimer);
      autoSaveTimer = null;
    }
  }

  function startAutoSaveTimer() {
    stopAutoSaveTimer();
    if (!state.autoSaveEnabled || typeof setInterval !== 'function') return;
    autoSaveTimer = setInterval(function () {
      if (state.autoSaveEnabled) {
        triggerAutoSave(false);
      }
    }, AUTOSAVE_INTERVAL_MS);
  }

  function setAutoSaveEnabled(on) {
    state.autoSaveEnabled = !!on;
    try {
      localStorage.setItem(AUTOSAVE_KEY, state.autoSaveEnabled ? 'true' : 'false');
    } catch (e) {}
    if (state.autoSaveEnabled) {
      startAutoSaveTimer();
      updateAutoSaveUI(state.dirty ? 'Unsaved Changes' : (state.lastSavedAt ? 'Saved ' + formatSaveTime(state.lastSavedAt) : 'Saved'), state.dirty ? 'dirty' : 'saved');
    } else {
      stopAutoSaveTimer();
      updateAutoSaveUI('Off', '');
    }
    return state.autoSaveEnabled;
  }

  if (state.autoSaveEnabled) {
    startAutoSaveTimer();
  }
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('beforeunload', function () {
      stopAutoSaveTimer();
      if (state.autoSaveEnabled && state.dirty) {
        writeRecoverySnapshot(null, true);
      } else {
        dismissRecovery();
      }
    });
  }

  function installKeyboardShortcuts() {
    if (typeof document === 'undefined' || typeof window === 'undefined') return;
    if (window.__sfxLlShortcutsBound) return;
    window.__sfxLlShortcutsBound = true;
    document.addEventListener('keydown', function (evt) {
      if (!evt || evt.ctrlKey || evt.metaKey || evt.altKey) return;
      var tgt = evt.target;
      if (tgt) {
        var tag = String(tgt.tagName || '').toUpperCase();
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tgt.isContentEditable) return;
      }
      var k = String(evt.key || '').toUpperCase();
      if (k === 'L' || k === 'C' || k === 'S') {
        if (container && typeof container._setActiveTab === 'function') {
          container._setActiveTab(k);
        }
      }
    });
  }
  installKeyboardShortcuts();

  // ── Public API ──
  var api = {
    mount: function () { attach(); syncFromHost(); renderRecoveryBanner(); },
    syncNow: syncFromHost,
    getSelectionState: function () { return Object.assign({}, state.selection); },
    applyColor: applyColor,
    getColors: function () { return state.colors.slice(); },
    getActiveKey: function () { return state.activeKey; },
    getActiveTab: function () { return state.activeMode; },
    setActiveTab: function (tabId) { if (container && typeof container._setActiveTab === 'function') container._setActiveTab(tabId); },
    getAutoSaveEnabled: function () { return !!state.autoSaveEnabled; },
    setAutoSaveEnabled: setAutoSaveEnabled,
    triggerAutoSave: triggerAutoSave,
    markDirty: markDirty,
    checkRecoveryAvailable: checkRecoveryAvailable,
    applyRecoverySnapshot: applyRecoverySnapshot,
    dismissRecovery: dismissRecovery,
    _setAutoSaveDirForTest: function (dir) { overrideAutoSaveDir = dir || null; },
    resetColors: resetColors,
    clearPremiereMediaCache: clearPremiereMediaCache,
    setCustomColor: function (key, hex) {
      var c = state.colors.find(function (x) { return x.key === key; });
      if (c && /^#[0-9a-f]{6}$/i.test(hex)) {
        c.hex = hex;
        updateStripColor(key, hex);
        saveColors();
        return true;
      }
      return false;
    },
    isOpen: function () { return !!(container && document.body.contains(container)); }
  };

  window.__sfxLayerLabels = api;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    setTimeout(start, 0);
  }
})();
