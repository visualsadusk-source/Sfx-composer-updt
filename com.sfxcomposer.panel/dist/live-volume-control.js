/* ==========================================================================
   SFX COMPOSER — PRECISION LIVE TIMELINE VOLUME CONTROL SYSTEM
   Copyright (c) 2026 SFX Composer. All rights reserved.
   Official Website: https://sfxcomposer.in/

   Strictly controls Adobe Premiere Pro / After Effects TIMELINE playback audio ONLY.
   Never modifies SFX Library preview audio or preview gain.
   Synchronizes:
   - Rotary Volume Knob + clickable dB readout
   - Long Horizontal Slider (1:1 pointer tracking)
   - Quick Volume Buttons (Mute, -12, -6, 0 dB, +6)
   - Real-time Premiere Pro / After Effects timeline audio playback
   Pure ES5 syntax for Adobe CEP 9-12 compatibility.
   ========================================================================== */

(function () {
  'use strict';

  var MIN_UI_DB = -60;
  var MAX_UI_DB = 12;
  var HOST_MIN_DB = -96;
  var POLL_INTERVAL_MS = 700;
  var DRAG_DEBOUNCE_MS = 24;
  var PRESETS_STORAGE_KEY = 'sfx_live_volume_presets_v1';
  var TIMELINE_STATE_STORAGE_KEY = 'sfx_live_volume_timeline_state_v1';
  var DEFAULT_PRESETS = [-12, -6, 0];

  function loadPersistedTimelineState() {
    try {
      if (typeof localStorage !== 'undefined') {
        var raw = localStorage.getItem(TIMELINE_STATE_STORAGE_KEY);
        if (raw) {
          var parsed = JSON.parse(raw);
          if (parsed && typeof parsed === 'object') {
            var db = Number(parsed.db);
            return {
              db: isFinite(db) ? Math.max(MIN_UI_DB, Math.min(MAX_UI_DB, Math.round(db * 10) / 10)) : 0,
              muted: !!parsed.muted
            };
          }
        }
      }
    } catch (e) {}
    return { db: 0, muted: false };
  }

  function savePersistedTimelineState(db, muted) {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(TIMELINE_STATE_STORAGE_KEY, JSON.stringify({
          db: Math.max(MIN_UI_DB, Math.min(MAX_UI_DB, Math.round(Number(db || 0) * 10) / 10)),
          muted: !!muted
        }));
      }
    } catch (e) {}
  }

  var persistedTimeline = loadPersistedTimelineState();

  var state = {
    connected: false,
    hasSequence: false,
    timelineName: '',
    signature: '',
    clips: [],
    baselineClips: [],
    baselineAvgDb: 0,
    currentDb: persistedTimeline.db,
    muted: persistedTimeline.muted,
    dragFrac: null,
    mixed: false,
    videoOnlyCount: 0,
    isDragging: false,
    isKnobDragging: false,
    isEditingDb: false,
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
  var activeDragCleanup = null;
  var activeKnobCleanup = null;

  var dom = {
    knob: null,
    knobArcFill: null,
    knobPointer: null,
    knobDot: null,
    knobTitle: null,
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
    qBtns: []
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

  function getEffectiveDb() {
    return state.muted ? MIN_UI_DB : state.currentDb;
  }

  function getEffectiveLinearGain() {
    if (state.muted) return 0;
    return dbToLinear(state.currentDb);
  }

  function formatDb(db) {
    if (db <= MIN_UI_DB) return '-\u221E dB';
    var rounded = round1(db);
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

  // Strict audio separation: Live Volume NEVER touches window.__sfxServices.audio (SFX Library preview).
  // All volume updates are routed exclusively to the Adobe Premiere Pro / After Effects host timeline.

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

  function polarToCartesian(cx, cy, r, angleDeg) {
    var rad = (angleDeg - 90) * Math.PI / 180.0;
    return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
  }

  function describeArc(cx, cy, r, startAngle, endAngle) {
    var start = polarToCartesian(cx, cy, r, endAngle);
    var end = polarToCartesian(cx, cy, r, startAngle);
    var largeArcFlag = (endAngle - startAngle <= 180) ? '0' : '1';
    return 'M ' + start.x.toFixed(2) + ' ' + start.y.toFixed(2) +
           ' A ' + r + ' ' + r + ' 0 ' + largeArcFlag + ' 0 ' +
           end.x.toFixed(2) + ' ' + end.y.toFixed(2);
  }

  function build() {
    if (container) return container;

    container = document.createElement('div');
    container.id = 'sfx-live-volume';
    container.className = 'sfx-lv';

    var trackArc = describeArc(14, 14, 11, -135, 135);

    container.innerHTML =
      '<div class="sfx-lv__row">' +
      '  <div class="sfx-lv__knob-group">' +
      '    <div class="sfx-lv__knob" role="slider" aria-label="Volume Knob in dB" aria-valuemin="' + MIN_UI_DB + '" aria-valuemax="' + MAX_UI_DB + '" aria-valuenow="0" tabindex="0" title="Drag up/down to adjust volume. Double-click for 0.0 dB">' +
      '      <svg viewBox="0 0 28 28">' +
      '        <circle class="sfx-lv__knob-bg" cx="14" cy="14" r="9.5" />' +
      '        <path class="sfx-lv__knob-arc-track" d="' + trackArc + '" />' +
      '        <path class="sfx-lv__knob-arc-fill" d="" />' +
      '        <line class="sfx-lv__knob-pointer" x1="14" y1="14" x2="14" y2="6" />' +
      '        <circle class="sfx-lv__knob-dot" cx="14" cy="7" r="1.4" />' +
      '      </svg>' +
      '    </div>' +
      '    <div class="sfx-lv__knob-meta">' +
      '      <div class="sfx-lv__knob-head">' +
      '        <span class="sfx-lv__status-dot"></span>' +
      '        <span class="sfx-lv__knob-title">VOLUME KNOB</span>' +
      '        <span class="sfx-lv__mixed" title="Mixed clip levels">Mix</span>' +
      '      </div>' +
      '      <div class="sfx-lv__readout">' +
      '        <span class="sfx-lv__db" title="Click to enter dB value">0.0 dB</span>' +
      '      </div>' +
      '    </div>' +
      '  </div>' +
      '  <span class="sfx-lv__count">Timeline</span>' +
      '  <div class="sfx-lv__slider-wrap" role="slider" aria-label="Volume Slider in dB" aria-valuemin="' + MIN_UI_DB + '" aria-valuemax="' + MAX_UI_DB + '" aria-valuenow="0" tabindex="0" title="Drag left/right to adjust volume. Double-click for 0.0 dB">' +
      '    <div class="sfx-lv__tooltip">0.0 dB</div>' +
      '    <div class="sfx-lv__track">' +
      '      <div class="sfx-lv__fill"></div>' +
      '      <div class="sfx-lv__handle"></div>' +
      '    </div>' +
      '  </div>' +
      '  <div class="sfx-lv__quick-btns">' +
      '    <button type="button" class="sfx-lv__qbtn sfx-lv__qbtn--mute" data-lv-action="mute" title="Mute / Unmute">Mute</button>' +
      '    <button type="button" class="sfx-lv__qbtn" data-lv-db="-12" title="Set -12.0 dB">-12</button>' +
      '    <button type="button" class="sfx-lv__qbtn" data-lv-db="-6" title="Set -6.0 dB">-6</button>' +
      '    <button type="button" class="sfx-lv__qbtn" data-lv-db="0" title="Set 0.0 dB">0 dB</button>' +
      '    <button type="button" class="sfx-lv__qbtn" data-lv-db="6" title="Set +6.0 dB">+6</button>' +
      '  </div>' +
      '</div>';

    dom.knob = container.querySelector('.sfx-lv__knob');
    dom.knobArcFill = container.querySelector('.sfx-lv__knob-arc-fill');
    dom.knobPointer = container.querySelector('.sfx-lv__knob-pointer');
    dom.knobDot = container.querySelector('.sfx-lv__knob-dot');
    dom.knobTitle = container.querySelector('.sfx-lv__knob-title');
    dom.count = container.querySelector('.sfx-lv__count');
    dom.mixed = container.querySelector('.sfx-lv__mixed');
    dom.sliderWrap = container.querySelector('.sfx-lv__slider-wrap');
    dom.track = container.querySelector('.sfx-lv__track');
    dom.fill = container.querySelector('.sfx-lv__fill');
    dom.handle = container.querySelector('.sfx-lv__handle');
    dom.tooltip = container.querySelector('.sfx-lv__tooltip');
    dom.readout = container.querySelector('.sfx-lv__readout');
    dom.dbReadout = container.querySelector('.sfx-lv__db');
    dom.qBtns = Array.prototype.slice.call(container.querySelectorAll('.sfx-lv__qbtn'));

    bindKnobInteractions();
    bindSliderInteractions();
    bindNumericInputInteractions();
    bindQuickButtonInteractions();
    render();
    return container;
  }

  function updateControlsVisuals(frac, dbValue) {
    var clampedFrac = clamp(frac, 0, 1);
    var pct = (clampedFrac * 100).toFixed(3) + '%';
    var dbLabel = formatDb(dbValue);

    // 1. Slider
    if (dom.fill) dom.fill.style.width = pct;
    if (dom.handle) dom.handle.style.left = pct;
    if (dom.tooltip) {
      dom.tooltip.style.left = pct;
      dom.tooltip.textContent = dbLabel;
    }
    if (dom.sliderWrap) {
      dom.sliderWrap.setAttribute('aria-valuenow', String(round1(dbValue)));
    }

    // 2. Rotary Knob (-135 deg to +135 deg)
    var angle = -135 + clampedFrac * 270;
    if (dom.knob) dom.knob.setAttribute('aria-valuenow', String(round1(dbValue)));
    if (dom.knobArcFill) {
      if (clampedFrac <= 0.002) {
        dom.knobArcFill.setAttribute('d', '');
      } else {
        dom.knobArcFill.setAttribute('d', describeArc(14, 14, 11, -135, angle));
      }
    }
    if (dom.knobPointer) {
      var tip = polarToCartesian(14, 14, 8.2, angle);
      dom.knobPointer.setAttribute('x2', tip.x.toFixed(2));
      dom.knobPointer.setAttribute('y2', tip.y.toFixed(2));
    }
    if (dom.knobDot) {
      var dotPt = polarToCartesian(14, 14, 6.8, angle);
      dom.knobDot.setAttribute('cx', dotPt.x.toFixed(2));
      dom.knobDot.setAttribute('cy', dotPt.y.toFixed(2));
    }

    // 3. Numerical dB Readout
    if (dom.dbReadout && !state.isEditingDb) {
      dom.dbReadout.textContent = dbLabel;
    }

    // 4. Quick Buttons active state
    var roundedDb = round1(dbValue);
    for (var i = 0; i < dom.qBtns.length; i++) {
      var b = dom.qBtns[i];
      var act = b.getAttribute('data-lv-action');
      if (act === 'mute') {
        b.classList.toggle('is-active', !!state.muted);
      } else {
        var target = Number(b.getAttribute('data-lv-db'));
        b.classList.toggle('is-active', !state.muted && Math.abs(roundedDb - target) < 0.05);
      }
    }
  }

  function render() {
    if (!container) return;
    var hasClips = state.clips.length > 0;

    container.classList.toggle('is-active', hasClips);
    container.classList.toggle('is-muted', !!state.muted);
    container.classList.toggle('is-syncing', state.setInFlight);

    if (dom.mixed) {
      dom.mixed.classList.toggle('is-visible', hasClips && state.mixed);
    }

    var displayDb = clamp(state.currentDb, MIN_UI_DB, MAX_UI_DB);
    var frac = state.isDragging && state.dragFrac !== null ? state.dragFrac : dbToFraction(displayDb);
    updateControlsVisuals(frac, displayDb);

    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
      try {
        window.dispatchEvent(new CustomEvent('sfx-live-volume-state', {
          detail: {
            connected: state.connected,
            hasSequence: state.hasSequence,
            count: state.clips.length,
            videoOnlyCount: state.videoOnlyCount,
            currentDb: state.currentDb,
            effectiveDb: getEffectiveDb(),
            muted: state.muted,
            linearGain: getEffectiveLinearGain(),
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
      if (state.muted || (targetAvgDb <= MIN_UI_DB && deltaDb < 0)) {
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
          if (!state.isDragging && !state.isKnobDragging) render();
          return;
        }
        state.suppressPollUntil = Date.now() + 500;
        if (res && res.ok && Array.isArray(res.clips)) {
          state.clips = res.clips;
          state.lastError = '';
        } else if (res && res.stale && !state.isDragging && !state.isKnobDragging) {
          syncFromHost();
        } else if (res && res.error) {
          state.lastError = String(res.error);
        }
        if (!state.isDragging && !state.isKnobDragging) render();
        if (state.pendingPayload && state.pendingPayload.expectedSignature === state.signature) {
          flushSetVolume();
        }
      })
      .catch(function (err) {
        state.setInFlight = false;
        state.lastError = err && err.message ? err.message : 'Volume update failed';
        if (!state.isDragging && !state.isKnobDragging) render();
        if (state.pendingPayload && state.pendingPayload.expectedSignature === state.signature) {
          flushSetVolume();
        }
      });
  }

  function scheduleHostSync(immediate) {
    if (state.baselineClips.length === 0 || !state.signature) return;
    state.suppressPollUntil = Date.now() + 650;
    state.pendingPayload = buildPayloadForDb(getEffectiveDb());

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
    savePersistedTimelineState(state.currentDb, state.muted);
    if (!skipRender) {
      render();
    }
    scheduleHostSync(immediate);
  }

  function setMuted(nextMuted) {
    state.muted = !!nextMuted;
    savePersistedTimelineState(state.currentDb, state.muted);
    render();
    scheduleHostSync(true);
  }

  function toggleMute() {
    setMuted(!state.muted);
  }

  function getClientX(e) {
    if (!e) return 0;
    if (typeof e.clientX === 'number') return e.clientX;
    if (e.touches && e.touches[0] && typeof e.touches[0].clientX === 'number') return e.touches[0].clientX;
    if (e.changedTouches && e.changedTouches[0] && typeof e.changedTouches[0].clientX === 'number') return e.changedTouches[0].clientX;
    return 0;
  }

  function getClientY(e) {
    if (!e) return 0;
    if (typeof e.clientY === 'number') return e.clientY;
    if (e.touches && e.touches[0] && typeof e.touches[0].clientY === 'number') return e.touches[0].clientY;
    if (e.changedTouches && e.changedTouches[0] && typeof e.changedTouches[0].clientY === 'number') return e.changedTouches[0].clientY;
    return 0;
  }

  function getEffectiveCssZoom(el) {
    var z = 1;
    if (typeof window === 'undefined' || typeof window.getComputedStyle !== 'function') return 1;
    var cur = el;
    while (cur && cur.nodeType === 1) {
      try {
        var cs = window.getComputedStyle(cur);
        var cz = cs && cs.zoom ? parseFloat(cs.zoom) : 1;
        if (isFinite(cz) && cz > 0 && cz !== 1) z *= cz;
      } catch (e) {}
      cur = cur.parentElement;
    }
    return z;
  }

  function normalizeClientXForRect(clientX, el, rect) {
    var zoom = getEffectiveCssZoom(el);
    if (zoom === 1) return clientX;
    var layoutW = el && typeof el.offsetWidth === 'number' ? el.offsetWidth : 0;
    if (layoutW > 0) {
      // Legacy Chromium / Adobe CEP CEF (<128): getBoundingClientRect() is unzoomed
      // while Pointer/MouseEvent clientX is in viewport (zoomed) pixels.
      // Modern Chromium (>=128): getBoundingClientRect() is already multiplied by zoom.
      var diffUnzoomed = Math.abs(rect.width - layoutW);
      var diffZoomed = Math.abs(rect.width - layoutW * zoom);
      if (diffUnzoomed < diffZoomed) {
        return clientX / zoom;
      }
    }
    return clientX;
  }

  function clientXToFraction(clientX) {
    if (!dom.track || typeof dom.track.getBoundingClientRect !== 'function') {
      return dbToFraction(state.currentDb);
    }
    var rect = dom.track.getBoundingClientRect();
    if (!rect || rect.width <= 0) return dbToFraction(state.currentDb);
    var normX = normalizeClientXForRect(clientX, dom.track, rect);
    return clamp((normX - rect.left) / rect.width, 0, 1);
  }

  function applyDragAtClientX(clientX) {
    var frac = clientXToFraction(clientX);
    state.dragFrac = frac;
    var db = fractionToDb(frac);
    if (state.muted && db > MIN_UI_DB) state.muted = false;
    state.currentDb = db;
    updateControlsVisuals(frac, db);
    scheduleHostSync(false);
  }

  function stopDragging(commit) {
    if (!state.isDragging) return;
    state.isDragging = false;
    state.dragFrac = null;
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

  function stopKnobDragging(commit) {
    if (!state.isKnobDragging) return;
    state.isKnobDragging = false;
    if (activeKnobCleanup) {
      activeKnobCleanup();
      activeKnobCleanup = null;
    }
    if (dom.knob) dom.knob.classList.remove('is-dragging');
    if (commit) {
      scheduleVolumeUpdate(state.currentDb, true, false);
    } else {
      render();
    }
  }

  function bindKnobInteractions() {
    if (!dom.knob || dom.knob.getAttribute('data-lv-knob-bound') === '1') return;
    dom.knob.setAttribute('data-lv-knob-bound', '1');

    var hasPointer = typeof window !== 'undefined' && 'PointerEvent' in window;

    var startKnob = function (e) {
      if (e.button !== undefined && e.button !== 0) return;
      if (e.cancelable) e.preventDefault();
      e.stopPropagation();

      // Always clean up any stale listeners before registering new ones
      if (activeKnobCleanup) {
        activeKnobCleanup();
        activeKnobCleanup = null;
      }

      if (state.isEditingDb && dom.dbInput) dom.dbInput.blur();
      state.isKnobDragging = true;
      dom.knob.classList.add('is-dragging');

      var pointerId = e.pointerId;
      if (pointerId !== undefined && typeof dom.knob.setPointerCapture === 'function') {
        try { dom.knob.setPointerCapture(pointerId); } catch (err) {}
      }

      var startY = getClientY(e);
      var startX = getClientX(e);
      var startFrac = dbToFraction(state.currentDb);

      var onMove = function (moveEvt) {
        if (!state.isKnobDragging) return;
        if (pointerId !== undefined && moveEvt.pointerId !== undefined && moveEvt.pointerId !== pointerId) return;
        if (moveEvt.cancelable) moveEvt.preventDefault();
        var dy = startY - getClientY(moveEvt);
        var dx = getClientX(moveEvt) - startX;
        var sensitivity = moveEvt.shiftKey ? 280 : 140;
        var nextFrac = clamp(startFrac + (dx + dy) / sensitivity, 0, 1);
        var db = fractionToDb(nextFrac);
        if (state.muted && db > MIN_UI_DB) state.muted = false;
        if (Math.abs(db - state.currentDb) >= 0.05) {
          state.currentDb = db;
          updateControlsVisuals(nextFrac, db);
          scheduleHostSync(false);
        }
      };

      var onEnd = function (endEvt) {
        if (!state.isKnobDragging) return;
        if (endEvt && pointerId !== undefined && endEvt.pointerId !== undefined && endEvt.pointerId !== pointerId) return;
        if (pointerId !== undefined && typeof dom.knob.releasePointerCapture === 'function') {
          try { dom.knob.releasePointerCapture(pointerId); } catch (err) {}
        }
        stopKnobDragging(true);
      };

      if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
        if (hasPointer) {
          window.addEventListener('pointermove', onMove, { passive: false });
          window.addEventListener('pointerup', onEnd);
          window.addEventListener('pointercancel', onEnd);
          dom.knob.addEventListener('lostpointercapture', onEnd);
        } else {
          window.addEventListener('mousemove', onMove, { passive: false });
          window.addEventListener('mouseup', onEnd);
        }
        window.addEventListener('blur', onEnd);

        activeKnobCleanup = function () {
          if (hasPointer) {
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onEnd);
            window.removeEventListener('pointercancel', onEnd);
            dom.knob.removeEventListener('lostpointercapture', onEnd);
          } else {
            window.removeEventListener('mousemove', onMove);
            window.removeEventListener('mouseup', onEnd);
          }
          window.removeEventListener('blur', onEnd);
        };
      }
    };

    if (hasPointer) dom.knob.addEventListener('pointerdown', startKnob);
    else dom.knob.addEventListener('mousedown', startKnob);

    dom.knob.addEventListener('wheel', function (e) {
      e.preventDefault();
      e.stopPropagation();
      var step = e.shiftKey ? 0.2 : 1.0;
      var dir = e.deltaY < 0 || e.deltaX > 0 ? 1 : -1;
      scheduleVolumeUpdate(state.currentDb + dir * step, false, false);
    }, { passive: false });

    dom.knob.addEventListener('dblclick', function (e) {
      e.stopPropagation();
      scheduleVolumeUpdate(0, true, false);
    });
  }

  function bindSliderInteractions() {
    if (!dom.sliderWrap || dom.sliderWrap.getAttribute('data-lv-bound') === '1') return;
    dom.sliderWrap.setAttribute('data-lv-bound', '1');

    var hasPointer = typeof window !== 'undefined' && 'PointerEvent' in window;

    var startDrag = function (e) {
      if (e.button !== undefined && e.button !== 0) return;
      if (e.cancelable) e.preventDefault();
      e.stopPropagation();

      if (activeDragCleanup) {
        activeDragCleanup();
        activeDragCleanup = null;
      }

      if (state.isEditingDb && dom.dbInput) dom.dbInput.blur();

      state.isDragging = true;
      dom.sliderWrap.classList.add('is-dragging');

      var pointerId = e.pointerId;
      if (pointerId !== undefined && typeof dom.sliderWrap.setPointerCapture === 'function') {
        try { dom.sliderWrap.setPointerCapture(pointerId); } catch (err) {}
      }

      applyDragAtClientX(getClientX(e));

      var onMove = function (moveEvt) {
        if (!state.isDragging) return;
        if (pointerId !== undefined && moveEvt.pointerId !== undefined && moveEvt.pointerId !== pointerId) return;
        if (moveEvt.cancelable) moveEvt.preventDefault();
        applyDragAtClientX(getClientX(moveEvt));
      };

      var onEnd = function (endEvt) {
        if (!state.isDragging) return;
        if (endEvt && pointerId !== undefined && endEvt.pointerId !== undefined && endEvt.pointerId !== pointerId) return;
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
          dom.sliderWrap.addEventListener('lostpointercapture', onEnd);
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
            dom.sliderWrap.removeEventListener('lostpointercapture', onEnd);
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
      if (input.parentNode) input.parentNode.removeChild(input);
      dom.dbInput = null;
      if (dom.dbReadout) dom.dbReadout.style.display = '';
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

  function bindQuickButtonInteractions() {
    for (var i = 0; i < dom.qBtns.length; i++) {
      (function (btn) {
        if (btn.getAttribute('data-lv-qbound') === '1') return;
        btn.setAttribute('data-lv-qbound', '1');
        btn.addEventListener('click', function (e) {
          e.preventDefault();
          e.stopPropagation();
          var act = btn.getAttribute('data-lv-action');
          if (act === 'mute') {
            toggleMute();
            return;
          }
          var dbVal = Number(btn.getAttribute('data-lv-db'));
          if (isFinite(dbVal)) {
            if (state.muted) state.muted = false;
            scheduleVolumeUpdate(dbVal, true, false);
          }
        });
      })(dom.qBtns[i]);
    }
  }

  function applyPreset(index) {
    if (index < 0 || index >= state.presets.length) return;
    var db = clamp(round1(Number(state.presets[index])), MIN_UI_DB, MAX_UI_DB);
    scheduleVolumeUpdate(db, true, false);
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
        if (!state.isDragging && !state.isKnobDragging && !state.isEditingDb) {
          state.currentDb = state.baselineAvgDb;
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
      if (!state.isDragging && !state.isKnobDragging) render();
      return;
    }

    if (!state.isDragging && !state.isKnobDragging && !state.isEditingDb && !state.setInFlight && !state.pendingPayload && Date.now() >= state.suppressPollUntil) {
      var prevMixed = state.mixed;
      var prevCount = state.clips.length;
      state.clips = nextClips;
      state.mixed = !!res.mixed;
      var nextDb = nextClips.length > 0 ? clamp(Number(res.avgDb || 0), MIN_UI_DB, MAX_UI_DB) : state.currentDb;
      var dbChanged = nextClips.length > 0 && Math.abs(nextDb - state.currentDb) >= 0.05;
      if (dbChanged) {
        state.currentDb = nextDb;
      }
      // Only re-render when host feedback actually differs from current UI state (prevents feedback loops)
      if (dbChanged || prevMixed !== state.mixed || prevCount !== nextClips.length) {
        render();
      }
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

    var onGlobalRelease = function () {
      stopDragging(true);
      stopKnobDragging(true);
    };

    var onKeyDown = function (e) {
      if (!e || e.ctrlKey || e.metaKey || e.altKey) return;
      if (isEditableTarget(e.target) || isEditableTarget(typeof document !== 'undefined' ? document.activeElement : null)) {
        return;
      }
      if (e.key === '1' || e.key === '2' || e.key === '3') {
        applyPreset(Number(e.key) - 1);
      }
    };

    if (typeof window.addEventListener === 'function') {
      window.addEventListener('focus', syncFromHost);
      window.addEventListener('sfx-timeline-selection-changed', syncFromHost);
      window.addEventListener('blur', onGlobalRelease);
      window.addEventListener('beforeunload', function () {
        if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
        if (state.debounceTimer) { clearTimeout(state.debounceTimer); state.debounceTimer = null; }
        if (activeDragCleanup) { activeDragCleanup(); activeDragCleanup = null; }
        if (activeKnobCleanup) { activeKnobCleanup(); activeKnobCleanup = null; }
        window.removeEventListener('focus', syncFromHost);
        window.removeEventListener('sfx-timeline-selection-changed', syncFromHost);
        window.removeEventListener('blur', onGlobalRelease);
        if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
          document.removeEventListener('keydown', onKeyDown);
        }
      });
    }

    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('keydown', onKeyDown);
      document.addEventListener('visibilitychange', function () {
        if (document.hidden) {
          stopDragging(false);
          stopKnobDragging(false);
        } else {
          syncFromHost();
        }
      });
    }
  }

  function start() {
    attach();
    bindGlobalEvents();
    syncFromHost();

    if (!pollTimer && typeof setInterval === 'function') {
      pollTimer = setInterval(function () {
        if (typeof document !== 'undefined' && document.hidden) return;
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
    mount: function () { attach(); syncFromHost(); },
    syncNow: syncFromHost,
    setVolumeDb: function (db) { scheduleVolumeUpdate(Number(db), true, false); },
    setMuted: setMuted,
    toggleMute: toggleMute,
    getLinearGain: getEffectiveLinearGain,
    getPresets: function () { return state.presets.slice(); },
    setPreset: function (index, db) {
      if (index < 0 || index > 2) return;
      var parsed = parseDbInput(db);
      if (parsed === null) return;
      var next = state.presets.slice();
      next[index] = parsed;
      savePresets(next);
    },
    applyPreset: applyPreset,
    resetPresets: function () { savePresets(DEFAULT_PRESETS.slice()); },
    getState: function () {
      return {
        connected: state.connected,
        hasSequence: state.hasSequence,
        signature: state.signature,
        count: state.clips.length,
        currentDb: state.currentDb,
        effectiveDb: getEffectiveDb(),
        muted: state.muted,
        linearGain: getEffectiveLinearGain(),
        baselineAvgDb: state.baselineAvgDb,
        mixed: state.mixed,
        isDragging: state.isDragging,
        isKnobDragging: state.isKnobDragging,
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
