/* ==========================================================================
   SFX COMPOSER — PRECISION LIVE VOLUME CONTROL SYSTEM
   - Exact 1:1 cursor-to-thumb alignment with window-scoped drag + rAF (60 FPS)
   - Click-to-edit inline numeric dB input (integer/decimal, Enter/Escape)
   - Configurable Volume Presets (1 / 2 / 3) with safe global key handling
   - Direct real-time connection to existing preview audio engine & Premiere clips
   ========================================================================== */

(function () {
  'use strict';

  var MIN_UI_DB = -60;  // Displayed as -∞ dB (Mute) at left end of slider
  var MAX_UI_DB = 12;   // +12.0 dB maximum at right end of slider
  var HOST_MIN_DB = -96;
  var POLL_INTERVAL_MS = 700;
  var DRAG_DEBOUNCE_MS = 24;
  var GAIN_SMOOTH_TAU = 0.012;
  var PRESETS_STORAGE_KEY = 'sfx_live_volume_presets_v1';
  var DEFAULT_PRESETS = [-12, -6, 0];

  var state = {
    connected: false,
    hasSequence: false,
    timelineName: '',
    signature: '',
    clips: [],
    baselineClips: [],
    baselineAvgDb: 0,
    currentDb: 0,
    dragFrac: null,
    mixed: false,
    videoOnlyCount: 0,
    isDragging: false,
    isEditingDb: false,
    presetsOpen: false,
    presets: loadPresets(),
    suppressPollUntil: 0,
    setInFlight: false,
    pendingPayload: null,
    debounceTimer: null,
    lastError: ''
  };

  var container = null;
  var pollTimer = null;
  var syncPromise = null;
  var backoffUntil = 0;
  var rafId = 0;
  var pendingVisualFrac = null;
  var dragRect = null;
  var activeDragCleanup = null;
  var audioSubCleanup = null;
  var lastAppliedLinearGain = null;

  var dom = {
    autoTag: null,
    count: null,
    mixed: null,
    sliderWrap: null,
    track: null,
    fill: null,
    handle: null,
    tooltip: null,
    readout: null,
    dbReadout: null,
    dbInput: null,
    presetBtn: null,
    presetsPopover: null,
    presetInputs: []
  };

  function clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
  }

  function round1(val) {
    return Math.round(val * 10) / 10;
  }

  function round2(val) {
    return Math.round(val * 100) / 100;
  }

  function dbToLinear(db) {
    if (db <= MIN_UI_DB) return 0;
    return Math.pow(10, clamp(db, MIN_UI_DB, MAX_UI_DB) / 20);
  }

  function linearToDb(linear) {
    if (!(linear > 0)) return MIN_UI_DB;
    return clamp(round1(20 * Math.log(linear) / Math.LN10), MIN_UI_DB, MAX_UI_DB);
  }

  function formatDb(db) {
    if (db <= MIN_UI_DB) return '-\u221E dB';
    var rounded = round1(db);
    if (Object.is && Object.is(rounded, -0)) rounded = 0;
    if (rounded === 0) rounded = 0;
    var prefix = rounded > 0 ? '+' : '';
    return prefix + rounded.toFixed(1) + ' dB';
  }

  function parseDbInput(raw) {
    if (raw === null || raw === undefined) return null;
    var s = String(raw).trim().toLowerCase();
    if (!s) return null;
    if (s === '-inf' || s === '-infinity' || s === '-\u221e' || s === '-\u221e db' || s === 'mute' || s === 'off') {
      return MIN_UI_DB;
    }
    s = s.replace(/\s*db$/i, '').trim();
    if (!/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(s)) return null;
    var num = Number(s);
    if (!isFinite(num)) return null;
    return clamp(round1(num), MIN_UI_DB, MAX_UI_DB);
  }

  function dbToFraction(db) {
    var clamped = clamp(db, MIN_UI_DB, MAX_UI_DB);
    return (clamped - MIN_UI_DB) / (MAX_UI_DB - MIN_UI_DB);
  }

  function fractionToDb(frac) {
    var f = clamp(frac, 0, 1);
    return round1(MIN_UI_DB + f * (MAX_UI_DB - MIN_UI_DB));
  }

  function loadPresets() {
    try {
      if (typeof localStorage !== 'undefined') {
        var raw = localStorage.getItem(PRESETS_STORAGE_KEY);
        if (raw) {
          var parsed = JSON.parse(raw);
          if (Array.isArray(parsed) && parsed.length === 3) {
            return parsed.map(function (v, idx) {
              var n = Number(v);
              return isFinite(n) ? clamp(round1(n), MIN_UI_DB, MAX_UI_DB) : DEFAULT_PRESETS[idx];
            });
          }
        }
      }
    } catch (e) {}
    return DEFAULT_PRESETS.slice();
  }

  function savePresets(next) {
    state.presets = next.map(function (v, idx) {
      var n = Number(v);
      return isFinite(n) ? clamp(round1(n), MIN_UI_DB, MAX_UI_DB) : DEFAULT_PRESETS[idx];
    });
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(PRESETS_STORAGE_KEY, JSON.stringify(state.presets));
      }
    } catch (e) {}
  }

  function getServices() {
    return (typeof window !== 'undefined' && window.__sfxServices) ? window.__sfxServices : null;
  }

  function applyPreviewAudioGain(db) {
    var services = getServices();
    if (!services || !services.audio) return;
    var audio = services.audio;
    var linear = dbToLinear(db);
    lastAppliedLinearGain = linear;

    try {
      if (typeof audio.setVolume === 'function') {
        audio.setVolume(Math.min(1, linear));
      }
      if (audio.gainNode && audio.gainNode.gain && audio.context) {
        var now = Number(audio.context.currentTime) || 0;
        var g = audio.gainNode.gain;
        if (typeof g.cancelScheduledValues === 'function') {
          g.cancelScheduledValues(now);
        }
        if (typeof g.setTargetAtTime === 'function') {
          g.setTargetAtTime(linear, now, GAIN_SMOOTH_TAU);
        } else {
          g.value = linear;
        }
      }
    } catch (e) {}
  }

  function bindPreviewAudioSubscription() {
    if (audioSubCleanup) return;
    var services = getServices();
    if (!services) return;

    if (services.settings && services.settings.value && typeof services.settings.value.previewVolume === 'number' && state.clips.length === 0) {
      state.currentDb = linearToDb(services.settings.value.previewVolume);
      lastAppliedLinearGain = dbToLinear(state.currentDb);
    }

    if (services.audio && typeof services.audio.subscribe === 'function') {
      try {
        audioSubCleanup = services.audio.subscribe(function (playState) {
          if (playState === 'playing' || (playState && playState.status === 'playing')) {
            applyPreviewAudioGain(state.currentDb);
          }
        });
      } catch (e) {}
    }
  }

  function ensureBridgeTimeouts(bridge) {
    if (!bridge || typeof bridge !== 'object') return;
    if (!bridge.timeouts || typeof bridge.timeouts !== 'object') {
      bridge.timeouts = {};
    }
    if (!bridge.timeouts['timeline.getSelectedAudioVolume']) {
      bridge.timeouts['timeline.getSelectedAudioVolume'] = 4000;
    }
    if (!bridge.timeouts['timeline.setSelectedAudioVolume']) {
      bridge.timeouts['timeline.setSelectedAudioVolume'] = 4000;
    }
  }

  function invokeBridge(cmd, params) {
    var services = getServices();
    if (services && services.bridge && typeof services.bridge.invoke === 'function') {
      ensureBridgeTimeouts(services.bridge);
      return services.bridge.invoke(cmd, params);
    }
    return Promise.reject(new Error('Bridge unavailable'));
  }

  function build() {
    if (container) return container;

    container = document.createElement('div');
    container.id = 'sfx-live-volume';
    container.className = 'sfx-lv is-disabled';

    container.innerHTML =
      '<div class="sfx-lv__row">' +
      '  <div class="sfx-lv__left">' +
      '    <span class="sfx-lv__auto-tag">AUTO</span>' +
      '    <span class="sfx-lv__count">Preview</span>' +
      '    <span class="sfx-lv__mixed" title="Selected clips have different starting levels; relative offsets preserved">Mix</span>' +
      '  </div>' +
      '  <div class="sfx-lv__control-group">' +
      '    <div class="sfx-lv__slider-wrap" role="slider" aria-label="Live Volume in dB" aria-valuemin="' + MIN_UI_DB + '" aria-valuemax="' + MAX_UI_DB + '" aria-valuenow="0" tabindex="0" title="Drag left/right to adjust volume (-\u221E dB to +12 dB). Double-click for 0 dB">' +
      '      <div class="sfx-lv__tooltip">0.0 dB</div>' +
      '      <div class="sfx-lv__track">' +
      '        <div class="sfx-lv__fill"></div>' +
      '        <div class="sfx-lv__handle"></div>' +
      '      </div>' +
      '    </div>' +
      '    <div class="sfx-lv__readout">' +
      '      <span class="sfx-lv__db" title="Click to enter dB value">0.0 dB</span>' +
      '      <button type="button" class="sfx-lv__preset-btn" title="Volume Presets (Keys 1, 2, 3)" aria-label="Configure Volume Presets">P</button>' +
      '      <div class="sfx-lv__presets-popover" role="dialog" aria-label="Volume Presets">' +
      '        <div class="sfx-lv__presets-head">' +
      '          <span>Volume Presets</span>' +
      '          <span style="opacity:.65">Keys 1-3</span>' +
      '        </div>' +
      '        <div class="sfx-lv__presets-list">' +
      '          <div class="sfx-lv__preset-row">' +
      '            <button type="button" class="sfx-lv__preset-key" data-preset-apply="0" title="Apply Preset 1 (Key 1)">1</button>' +
      '            <span class="sfx-lv__preset-label">Preset 1</span>' +
      '            <input type="text" class="sfx-lv__preset-input" data-preset-idx="0" aria-label="Preset 1 dB" />' +
      '          </div>' +
      '          <div class="sfx-lv__preset-row">' +
      '            <button type="button" class="sfx-lv__preset-key" data-preset-apply="1" title="Apply Preset 2 (Key 2)">2</button>' +
      '            <span class="sfx-lv__preset-label">Preset 2</span>' +
      '            <input type="text" class="sfx-lv__preset-input" data-preset-idx="1" aria-label="Preset 2 dB" />' +
      '          </div>' +
      '          <div class="sfx-lv__preset-row">' +
      '            <button type="button" class="sfx-lv__preset-key" data-preset-apply="2" title="Apply Preset 3 (Key 3)">3</button>' +
      '            <span class="sfx-lv__preset-label">Preset 3</span>' +
      '            <input type="text" class="sfx-lv__preset-input" data-preset-idx="2" aria-label="Preset 3 dB" />' +
      '          </div>' +
      '        </div>' +
      '        <div class="sfx-lv__presets-foot">' +
      '          <button type="button" class="sfx-lv__presets-action" data-preset-reset="1">Reset</button>' +
      '          <button type="button" class="sfx-lv__presets-action sfx-lv__presets-action--primary" data-preset-save="1">Save</button>' +
      '        </div>' +
      '      </div>' +
      '    </div>' +
      '  </div>' +
      '</div>';

    dom.autoTag = container.querySelector('.sfx-lv__auto-tag');
    dom.count = container.querySelector('.sfx-lv__count');
    dom.mixed = container.querySelector('.sfx-lv__mixed');
    dom.sliderWrap = container.querySelector('.sfx-lv__slider-wrap');
    dom.track = container.querySelector('.sfx-lv__track');
    dom.fill = container.querySelector('.sfx-lv__fill');
    dom.handle = container.querySelector('.sfx-lv__handle');
    dom.tooltip = container.querySelector('.sfx-lv__tooltip');
    dom.readout = container.querySelector('.sfx-lv__readout');
    dom.dbReadout = container.querySelector('.sfx-lv__db');
    dom.presetBtn = container.querySelector('.sfx-lv__preset-btn');
    dom.presetsPopover = container.querySelector('.sfx-lv__presets-popover');
    dom.presetInputs = Array.prototype.slice.call(container.querySelectorAll('.sfx-lv__preset-input'));

    bindPreviewAudioSubscription();
    bindSliderInteractions();
    bindNumericInputInteractions();
    bindPresetPopoverInteractions();
    render();
    return container;
  }

  function updateSliderVisuals(frac, dbValue) {
    var pct = (clamp(frac, 0, 1) * 100).toFixed(3) + '%';
    var dbLabel = formatDb(dbValue);
    if (dom.fill) dom.fill.style.width = pct;
    if (dom.handle) dom.handle.style.left = pct;
    if (dom.tooltip) {
      dom.tooltip.style.left = pct;
      dom.tooltip.textContent = dbLabel;
    }
    if (dom.sliderWrap) {
      dom.sliderWrap.setAttribute('aria-valuenow', String(round1(dbValue)));
    }
    if (dom.dbReadout && !state.isEditingDb) {
      dom.dbReadout.textContent = dbLabel;
    }
  }

  function render() {
    if (!container) return;
    var hasClips = state.clips.length > 0;

    container.classList.toggle('is-active', hasClips);
    container.classList.toggle('is-disabled', !hasClips);
    container.classList.toggle('is-syncing', state.setInFlight);

    if (dom.count) {
      if (hasClips) {
        dom.count.textContent = state.clips.length === 1
          ? (state.clips[0].name || '1 audio clip')
          : (state.clips.length + ' audio clips');
      } else if (!state.connected) {
        dom.count.textContent = 'Preview';
      } else if (!state.hasSequence) {
        dom.count.textContent = 'Preview';
      } else if (state.videoOnlyCount > 0) {
        dom.count.textContent = 'Video only (' + state.videoOnlyCount + ')';
      } else {
        dom.count.textContent = 'Preview';
      }
    }

    if (dom.mixed) {
      dom.mixed.classList.toggle('is-visible', hasClips && state.mixed);
    }

    var displayDb = clamp(state.currentDb, MIN_UI_DB, MAX_UI_DB);
    var frac = state.isDragging && state.dragFrac !== null ? state.dragFrac : dbToFraction(displayDb);
    updateSliderVisuals(frac, displayDb);

    if (dom.sliderWrap) {
      dom.sliderWrap.setAttribute('aria-disabled', 'false');
    }

    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
      try {
        window.dispatchEvent(new CustomEvent('sfx-live-volume-state', {
          detail: {
            connected: state.connected,
            hasSequence: state.hasSequence,
            count: state.clips.length,
            videoOnlyCount: state.videoOnlyCount,
            currentDb: state.currentDb,
            linearGain: dbToLinear(state.currentDb),
            mixed: state.mixed
          }
        }));
      } catch (e) {}
    }
  }

  function buildPayloadForDb(targetAvgDb) {
    var deltaDb = targetAvgDb - state.baselineAvgDb;
    var targets = state.baselineClips.map(function (c) {
      var nextDb = c.initialDb + deltaDb;
      if (targetAvgDb <= MIN_UI_DB && deltaDb < 0) {
        nextDb = HOST_MIN_DB;
      } else {
        nextDb = clamp(round2(nextDb), HOST_MIN_DB, MAX_UI_DB);
      }
      return { id: c.id, db: nextDb };
    });
    return { expectedSignature: state.signature, targets: targets };
  }

  function flushSetVolume() {
    if (state.setInFlight || !state.pendingPayload) return;
    var payload = state.pendingPayload;
    var sentSig = payload.expectedSignature;
    state.pendingPayload = null;
    state.setInFlight = true;
    state.suppressPollUntil = Date.now() + 650;
    if (container) container.classList.add('is-syncing');

    invokeBridge('timeline.setSelectedAudioVolume', payload)
      .then(function (res) {
        state.setInFlight = false;
        if (sentSig !== state.signature) {
          if (!state.isDragging) render();
          return;
        }
        state.suppressPollUntil = Date.now() + 500;
        if (res && res.ok && Array.isArray(res.clips)) {
          state.clips = res.clips;
          state.lastError = '';
        } else if (res && res.stale && !state.isDragging) {
          syncFromHost();
        } else if (res && res.error) {
          state.lastError = String(res.error);
        }
        if (!state.isDragging) render();
        if (state.pendingPayload && state.pendingPayload.expectedSignature === state.signature) {
          flushSetVolume();
        }
      })
      .catch(function (err) {
        state.setInFlight = false;
        state.lastError = err && err.message ? err.message : 'Volume update failed';
        if (!state.isDragging) render();
        if (state.pendingPayload && state.pendingPayload.expectedSignature === state.signature) {
          flushSetVolume();
        }
      });
  }

  function scheduleHostSync(immediate) {
    if (state.baselineClips.length === 0 || !state.signature) return;
    state.suppressPollUntil = Date.now() + 650;
    state.pendingPayload = buildPayloadForDb(state.currentDb);

    if (state.debounceTimer) {
      clearTimeout(state.debounceTimer);
      state.debounceTimer = null;
    }

    if (immediate) {
      flushSetVolume();
    } else {
      state.debounceTimer = setTimeout(function () {
        state.debounceTimer = null;
        flushSetVolume();
      }, DRAG_DEBOUNCE_MS);
    }
  }

  function scheduleVolumeUpdate(nextDb, immediate, skipRender) {
    state.currentDb = clamp(round1(nextDb), MIN_UI_DB, MAX_UI_DB);
    applyPreviewAudioGain(state.currentDb);
    if (!skipRender) {
      render();
    }
    scheduleHostSync(immediate);
  }

  function getClientX(e) {
    if (!e) return 0;
    if (typeof e.clientX === 'number') return e.clientX;
    if (e.touches && e.touches[0] && typeof e.touches[0].clientX === 'number') return e.touches[0].clientX;
    if (e.changedTouches && e.changedTouches[0] && typeof e.changedTouches[0].clientX === 'number') return e.changedTouches[0].clientX;
    return 0;
  }

  function refreshTrackRect() {
    if (!dom.track || typeof dom.track.getBoundingClientRect !== 'function') {
      dragRect = null;
      return null;
    }
    var rect = dom.track.getBoundingClientRect();
    if (rect && rect.width > 0) {
      dragRect = rect;
    }
    return dragRect;
  }

  function clientXToFraction(clientX) {
    var rect = refreshTrackRect();
    if (!rect || rect.width <= 0) return dbToFraction(state.currentDb);
    return clamp((clientX - rect.left) / rect.width, 0, 1);
  }

  function applyDragAtClientX(clientX) {
    var frac = clientXToFraction(clientX);
    state.dragFrac = frac;
    var db = fractionToDb(frac);
    state.currentDb = db;
    // Immediate synchronous visual update so thumb stays 1:1 under cursor with zero frame lag
    updateSliderVisuals(frac, db);
    applyPreviewAudioGain(db);
    scheduleHostSync(false);
  }

  function stopDragging(commit) {
    if (!state.isDragging) return;
    if (rafId && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    pendingVisualFrac = null;
    state.isDragging = false;
    state.dragFrac = null;
    dragRect = null;
    if (activeDragCleanup) {
      activeDragCleanup();
      activeDragCleanup = null;
    }
    if (dom.sliderWrap) dom.sliderWrap.classList.remove('is-dragging');
    if (commit) {
      scheduleVolumeUpdate(state.currentDb, true, false);
    } else {
      render();
    }
  }

  function bindSliderInteractions() {
    if (!dom.sliderWrap || dom.sliderWrap.getAttribute('data-lv-bound') === '1') return;
    dom.sliderWrap.setAttribute('data-lv-bound', '1');

    var hasPointer = typeof window !== 'undefined' && 'PointerEvent' in window;

    var startDrag = function (e) {
      if (e.button !== undefined && e.button !== 0) return;
      if (e.cancelable) e.preventDefault();
      e.stopPropagation();

      if (state.isEditingDb && dom.dbInput) {
        dom.dbInput.blur();
      }
      closePresetsPopover();

      state.isDragging = true;
      dom.sliderWrap.classList.add('is-dragging');

      var pointerId = e.pointerId;
      if (pointerId !== undefined && typeof dom.sliderWrap.setPointerCapture === 'function') {
        try { dom.sliderWrap.setPointerCapture(pointerId); } catch (err) {}
      }

      applyDragAtClientX(getClientX(e));

      var onMove = function (moveEvt) {
        if (!state.isDragging) return;
        if (moveEvt.cancelable) moveEvt.preventDefault();
        applyDragAtClientX(getClientX(moveEvt));
      };

      var onEnd = function (endEvt) {
        if (!state.isDragging) return;
        if (pointerId !== undefined && typeof dom.sliderWrap.releasePointerCapture === 'function') {
          try { dom.sliderWrap.releasePointerCapture(pointerId); } catch (err) {}
        }
        if (endEvt && (typeof endEvt.clientX === 'number' || (endEvt.changedTouches && endEvt.changedTouches[0]))) {
          var endFrac = clientXToFraction(getClientX(endEvt));
          state.dragFrac = endFrac;
          state.currentDb = fractionToDb(endFrac);
        }
        stopDragging(true);
      };

      if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
        if (hasPointer) {
          window.addEventListener('pointermove', onMove, { passive: false });
          window.addEventListener('pointerup', onEnd);
          window.addEventListener('pointercancel', onEnd);
        } else {
          window.addEventListener('mousemove', onMove, { passive: false });
          window.addEventListener('mouseup', onEnd);
          window.addEventListener('touchmove', onMove, { passive: false });
          window.addEventListener('touchend', onEnd);
          window.addEventListener('touchcancel', onEnd);
        }
        window.addEventListener('blur', onEnd);

        activeDragCleanup = function () {
          if (hasPointer) {
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onEnd);
            window.removeEventListener('pointercancel', onEnd);
          } else {
            window.removeEventListener('mousemove', onMove);
            window.removeEventListener('mouseup', onEnd);
            window.removeEventListener('touchmove', onMove);
            window.removeEventListener('touchend', onEnd);
            window.removeEventListener('touchcancel', onEnd);
          }
          window.removeEventListener('blur', onEnd);
        };
      }
    };

    if (hasPointer) {
      dom.sliderWrap.addEventListener('pointerdown', startDrag);
    } else {
      dom.sliderWrap.addEventListener('mousedown', startDrag);
      dom.sliderWrap.addEventListener('touchstart', startDrag, { passive: false });
    }

    dom.sliderWrap.addEventListener('wheel', function (e) {
      e.preventDefault();
      e.stopPropagation();
      var step = e.shiftKey ? 0.2 : 1.0;
      var dir = e.deltaY < 0 || e.deltaX > 0 ? 1 : -1;
      scheduleVolumeUpdate(state.currentDb + dir * step, false, false);
    }, { passive: false });

    dom.sliderWrap.addEventListener('dblclick', function (e) {
      e.stopPropagation();
      scheduleVolumeUpdate(0, true, false);
    });

    dom.sliderWrap.addEventListener('keydown', function (e) {
      if (state.isEditingDb) return;
      var step = e.shiftKey ? 0.1 : 1.0;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
        e.preventDefault();
        scheduleVolumeUpdate(state.currentDb - step, true, false);
      } else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
        e.preventDefault();
        scheduleVolumeUpdate(state.currentDb + step, true, false);
      } else if (e.key === 'Home') {
        e.preventDefault();
        scheduleVolumeUpdate(MIN_UI_DB, true, false);
      } else if (e.key === 'End') {
        e.preventDefault();
        scheduleVolumeUpdate(MAX_UI_DB, true, false);
      }
    });
  }

  function openDbNumericInput() {
    if (!dom.dbReadout || !dom.readout || state.isEditingDb) return;
    state.isEditingDb = true;
    closePresetsPopover();

    var input = document.createElement('input');
    input.type = 'text';
    input.className = 'sfx-lv__db-input';
    input.setAttribute('aria-label', 'Enter volume in dB');
    input.value = state.currentDb <= MIN_UI_DB ? String(MIN_UI_DB) : String(round1(state.currentDb));

    dom.dbInput = input;
    dom.dbReadout.style.display = 'none';
    dom.readout.insertBefore(input, dom.dbReadout);

    var finished = false;
    var finish = function (commit) {
      if (finished) return;
      finished = true;
      state.isEditingDb = false;
      var val = commit ? parseDbInput(input.value) : null;
      if (input.parentNode) {
        input.parentNode.removeChild(input);
      }
      dom.dbInput = null;
      if (dom.dbReadout) {
        dom.dbReadout.style.display = '';
      }
      if (commit && val !== null) {
        scheduleVolumeUpdate(val, true, false);
      } else {
        render();
      }
    };

    input.addEventListener('keydown', function (e) {
      e.stopPropagation();
      if (e.key === 'Enter') {
        e.preventDefault();
        finish(true);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        finish(false);
      }
    });

    input.addEventListener('blur', function () {
      finish(true);
    });

    input.focus();
    if (typeof input.select === 'function') input.select();
  }

  function bindNumericInputInteractions() {
    if (!dom.dbReadout || dom.dbReadout.getAttribute('data-lv-edit-bound') === '1') return;
    dom.dbReadout.setAttribute('data-lv-edit-bound', '1');
    dom.dbReadout.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      openDbNumericInput();
    });
  }

  function syncPresetInputs() {
    dom.presetInputs.forEach(function (inp, idx) {
      inp.value = String(round1(state.presets[idx]));
    });
  }

  function openPresetsPopover() {
    if (!dom.presetsPopover) return;
    syncPresetInputs();
    state.presetsOpen = true;
    dom.presetsPopover.classList.add('is-open');
    if (dom.presetBtn) dom.presetBtn.classList.add('is-open');
  }

  function closePresetsPopover() {
    if (!dom.presetsPopover) return;
    state.presetsOpen = false;
    dom.presetsPopover.classList.remove('is-open');
    if (dom.presetBtn) dom.presetBtn.classList.remove('is-open');
  }

  function applyPreset(index) {
    if (index < 0 || index >= state.presets.length) return;
    var db = clamp(round1(Number(state.presets[index])), MIN_UI_DB, MAX_UI_DB);
    scheduleVolumeUpdate(db, true, false);
  }

  function savePresetsFromInputs() {
    var next = state.presets.slice();
    dom.presetInputs.forEach(function (inp, idx) {
      var parsed = parseDbInput(inp.value);
      if (parsed !== null) {
        next[idx] = parsed;
      }
    });
    savePresets(next);
    syncPresetInputs();
    closePresetsPopover();
  }

  function bindPresetPopoverInteractions() {
    if (!dom.presetBtn || dom.presetBtn.getAttribute('data-lv-preset-bound') === '1') return;
    dom.presetBtn.setAttribute('data-lv-preset-bound', '1');

    dom.presetBtn.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      if (state.presetsOpen) closePresetsPopover();
      else openPresetsPopover();
    });

    if (dom.presetsPopover) {
      dom.presetsPopover.addEventListener('click', function (e) {
        e.stopPropagation();
        var target = e.target;
        if (!target || !target.getAttribute) return;
        var applyIdx = target.getAttribute('data-preset-apply');
        if (applyIdx !== null) {
          applyPreset(Number(applyIdx));
          return;
        }
        if (target.getAttribute('data-preset-save') === '1') {
          savePresetsFromInputs();
          return;
        }
        if (target.getAttribute('data-preset-reset') === '1') {
          savePresets(DEFAULT_PRESETS.slice());
          syncPresetInputs();
        }
      });

      dom.presetInputs.forEach(function (inp) {
        inp.addEventListener('keydown', function (e) {
          e.stopPropagation();
          if (e.key === 'Enter') {
            e.preventDefault();
            savePresetsFromInputs();
          } else if (e.key === 'Escape') {
            e.preventDefault();
            closePresetsPopover();
          }
        });
      });
    }
  }

  function isEditableTarget(el) {
    if (!el) return false;
    var tag = String(el.tagName || '').toUpperCase();
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
    if (el.isContentEditable) return true;
    if (typeof el.closest === 'function' && el.closest('[contenteditable="true"]')) return true;
    return false;
  }

  function applyHostSelection(res) {
    if (!res || typeof res !== 'object') return;
    state.connected = !!res.connected;
    state.hasSequence = !!res.hasSequence;
    state.timelineName = String(res.timelineName || '');
    state.videoOnlyCount = Number(res.videoOnlyCount || 0);

    var nextClips = Array.isArray(res.clips) ? res.clips : [];
    var nextSig = String(res.signature || '');
    var selectionChanged = nextSig !== state.signature;

    if (selectionChanged) {
      state.signature = nextSig;
      state.clips = nextClips;
      state.baselineClips = nextClips.map(function (c) {
        return { id: c.id, name: c.name, initialDb: Number(c.db || 0) };
      });
      if (nextClips.length > 0) {
        state.baselineAvgDb = clamp(Number(res.avgDb || 0), MIN_UI_DB, MAX_UI_DB);
        if (!state.isDragging && !state.isEditingDb) {
          state.currentDb = state.baselineAvgDb;
          applyPreviewAudioGain(state.currentDb);
        }
      } else {
        state.baselineAvgDb = 0;
      }
      state.mixed = !!res.mixed;
      state.pendingPayload = null;
      if (state.debounceTimer) {
        clearTimeout(state.debounceTimer);
        state.debounceTimer = null;
      }
      if (!state.isDragging) render();
      return;
    }

    if (!state.isDragging && !state.isEditingDb && !state.setInFlight && !state.pendingPayload && Date.now() >= state.suppressPollUntil) {
      state.clips = nextClips;
      state.mixed = !!res.mixed;
      if (nextClips.length > 0) {
        state.currentDb = clamp(Number(res.avgDb || 0), MIN_UI_DB, MAX_UI_DB);
      }
      render();
    }
  }

  function syncFromHost() {
    if (typeof window !== 'undefined' && window.__sfxBooting) {
      return Promise.resolve(state);
    }
    if (Date.now() < backoffUntil) {
      return Promise.resolve(state);
    }
    if (syncPromise) return syncPromise;
    syncPromise = invokeBridge('timeline.getSelectedAudioVolume', {})
      .then(function (res) {
        syncPromise = null;
        backoffUntil = 0;
        if (res && res.ok) {
          applyHostSelection(res);
        }
        return state;
      })
      .catch(function () {
        syncPromise = null;
        backoffUntil = Date.now() + 3000;
        return state;
      });
    return syncPromise;
  }

  function attach() {
    if (!container) build();
    var hostPanel = document.querySelector('#sfx-layer-labels [data-panel="L"]');
    if (hostPanel) {
      if (container.parentNode !== hostPanel) {
        hostPanel.innerHTML = '';
        hostPanel.appendChild(container);
      }
      return true;
    }
    return false;
  }

  function bindGlobalEvents() {
    if (typeof window === 'undefined' || window.__sfxLiveVolumeEventsBound) return;
    window.__sfxLiveVolumeEventsBound = true;

    var onGlobalRelease = function () { stopDragging(true); };

    var onDocClick = function (e) {
      if (!state.presetsOpen || !dom.readout) return;
      if (e && e.target && dom.readout.contains(e.target)) return;
      closePresetsPopover();
    };

    var onKeyDown = function (e) {
      if (!e || e.ctrlKey || e.metaKey || e.altKey) return;
      if (isEditableTarget(e.target) || isEditableTarget(typeof document !== 'undefined' ? document.activeElement : null)) {
        return;
      }
      if (e.key === '1' || e.key === '2' || e.key === '3') {
        var idx = Number(e.key) - 1;
        applyPreset(idx);
      }
    };

    if (typeof window.addEventListener === 'function') {
      window.addEventListener('focus', syncFromHost);
      window.addEventListener('sfx-timeline-selection-changed', syncFromHost);
      window.addEventListener('blur', onGlobalRelease);
      window.addEventListener('beforeunload', function () {
        if (pollTimer) {
          clearInterval(pollTimer);
          pollTimer = null;
        }
        if (state.debounceTimer) {
          clearTimeout(state.debounceTimer);
          state.debounceTimer = null;
        }
        if (activeDragCleanup) {
          activeDragCleanup();
          activeDragCleanup = null;
        }
        if (typeof audioSubCleanup === 'function') {
          try { audioSubCleanup(); } catch (err) {}
          audioSubCleanup = null;
        }
        window.removeEventListener('focus', syncFromHost);
        window.removeEventListener('sfx-timeline-selection-changed', syncFromHost);
        window.removeEventListener('blur', onGlobalRelease);
        if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
          document.removeEventListener('keydown', onKeyDown);
          document.removeEventListener('click', onDocClick);
        }
      });
    }

    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('keydown', onKeyDown);
      document.addEventListener('click', onDocClick);
      document.addEventListener('visibilitychange', function () {
        if (document.hidden) stopDragging(false);
        else syncFromHost();
      });
    }
  }

  function start() {
    attach();
    bindGlobalEvents();
    bindPreviewAudioSubscription();
    syncFromHost();

    if (!pollTimer && typeof setInterval === 'function') {
      pollTimer = setInterval(function () {
        if (typeof document !== 'undefined' && document.hidden) return;
        // Pause background ExtendScript polling when another full-screen tool or non-L tab is active
        if (typeof document !== 'undefined' && document.documentElement && document.documentElement.classList && document.documentElement.classList.contains('sfx-has-tool-open')) {
          return;
        }
        if (typeof window !== 'undefined' && window.__sfxLayerLabels && typeof window.__sfxLayerLabels.getActiveTab === 'function' && window.__sfxLayerLabels.getActiveTab() !== 'L') {
          return;
        }
        if (container && document.body && document.body.contains(container)) {
          syncFromHost();
        }
      }, POLL_INTERVAL_MS);
    }
  }

  window.__sfxLiveVolume = {
    createElement: function () { return build(); },
    mount: function () { attach(); bindPreviewAudioSubscription(); syncFromHost(); },
    syncNow: syncFromHost,
    setVolumeDb: function (db) { scheduleVolumeUpdate(Number(db), true, false); },
    getLinearGain: function () { return dbToLinear(state.currentDb); },
    getPresets: function () { return state.presets.slice(); },
    setPreset: function (index, db) {
      if (index < 0 || index > 2) return;
      var parsed = parseDbInput(db);
      if (parsed === null) return;
      var next = state.presets.slice();
      next[index] = parsed;
      savePresets(next);
      if (state.presetsOpen) syncPresetInputs();
    },
    applyPreset: applyPreset,
    resetPresets: function () {
      savePresets(DEFAULT_PRESETS.slice());
      if (state.presetsOpen) syncPresetInputs();
    },
    getState: function () {
      return {
        connected: state.connected,
        hasSequence: state.hasSequence,
        signature: state.signature,
        count: state.clips.length,
        currentDb: state.currentDb,
        linearGain: dbToLinear(state.currentDb),
        baselineAvgDb: state.baselineAvgDb,
        mixed: state.mixed,
        isDragging: state.isDragging,
        isEditingDb: state.isEditingDb,
        presets: state.presets.slice(),
        clips: state.clips.slice()
      };
    }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    setTimeout(start, 0);
  }
})();
