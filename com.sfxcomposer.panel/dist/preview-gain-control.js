/*!
 * SFX Composer Pro — Independent SFX Library Preview Gain Controller
 * Copyright (c) 2026 SFX Composer. All rights reserved.
 * Official Website: https://sfxcomposer.in/
 *
 * Strictly controls SFX Library PREVIEW audio playback ONLY.
 *   - Never changes Adobe Premiere Pro / After Effects timeline volume.
 *   - Never modifies original audio files on disk.
 *   - Never applies preview gain to imported/inserted timeline clips.
 * Pure ES5 syntax for Adobe CEP 2020–2027 compatibility.
 */
(function (global) {
  'use strict';

  var STORAGE_KEY = 'sfx_preview_gain_db_v1';
  var MIN_GAIN_DB = -24;
  var MAX_GAIN_DB = 12;
  var GAIN_SMOOTH_TAU = 0.012;

  function clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
  }

  function round1(val) {
    return Math.round(val * 10) / 10;
  }

  function dbToLinear(db) {
    var clamped = clamp(Number(db || 0), MIN_GAIN_DB, MAX_GAIN_DB);
    if (clamped <= -60) return 0;
    return Math.pow(10, clamped / 20);
  }

  function loadSavedGainDb() {
    try {
      if (typeof global.localStorage !== 'undefined') {
        var raw = global.localStorage.getItem(STORAGE_KEY);
        if (raw !== null && raw !== '') {
          var n = Number(raw);
          if (isFinite(n)) return clamp(round1(n), MIN_GAIN_DB, MAX_GAIN_DB);
        }
      }
    } catch (e) {}
    return 0;
  }

  function saveGainDb(db) {
    try {
      if (typeof global.localStorage !== 'undefined') {
        global.localStorage.setItem(STORAGE_KEY, String(clamp(round1(db), MIN_GAIN_DB, MAX_GAIN_DB)));
      }
    } catch (e) {}
  }

  var state = {
    gainDb: loadSavedGainDb(),
    boundAudio: null,
    audioUnsub: null,
    bridgeWrapped: false
  };

  function getServices() {
    return (typeof global !== 'undefined' && global.__sfxServices) ? global.__sfxServices : null;
  }

  function applyToPreviewAudio() {
    var services = getServices();
    if (!services || !services.audio) return false;
    var audio = services.audio;
    var linear = dbToLinear(state.gainDb);

    try {
      // Single GainNode update (zero double gain): ramp smoothly on audio.gainNode
      if (audio.gainNode && audio.gainNode.gain) {
        var g = audio.gainNode.gain;
        var now = (audio.context && typeof audio.context.currentTime === 'number') ? audio.context.currentTime : 0;
        if (typeof g.cancelScheduledValues === 'function') {
          g.cancelScheduledValues(now);
        }
        if (typeof g.setTargetAtTime === 'function') {
          g.setTargetAtTime(linear, now, GAIN_SMOOTH_TAU);
        } else {
          g.value = linear;
        }
        return true;
      }
      if (typeof audio.setVolume === 'function') {
        audio.setVolume(Math.min(1, linear));
        return true;
      }
    } catch (e) {}
    return false;
  }

  function isTimelineInsertOrReplaceCommand(cmd, params) {
    if (!params || typeof params !== 'object') return false;
    if (!params.path || typeof params.gainDb !== 'number') return false;
    var c = String(cmd || '').toLowerCase();
    // Never alter dedicated Audio Tools or Live Timeline Volume commands
    if (c.indexOf('audiotools') !== -1 || c.indexOf('setselectedaudiovolume') !== -1 || c.indexOf('bgm.') !== -1) {
      return false;
    }
    return true;
  }

  function wrapBridgeForCleanTimelineInsert() {
    var services = getServices();
    if (!services || !services.bridge || typeof services.bridge.invoke !== 'function') return;
    if (services.bridge.__sfxPreviewGainWrapped) return;

    var origInvoke = services.bridge.invoke;
    services.bridge.invoke = function (cmd, params) {
      if (isTimelineInsertOrReplaceCommand(cmd, params)) {
        // Strict separation: Preview Gain must NEVER alter imported/replaced timeline clips.
        // Force unity 0 dB on insert so imported clips follow Live Volume on the timeline.
        var cleanParams = {};
        for (var k in params) {
          if (Object.prototype.hasOwnProperty.call(params, k)) {
            cleanParams[k] = params[k];
          }
        }
        cleanParams.gainDb = 0;
        return origInvoke.call(this, cmd, cleanParams);
      }
      return origInvoke.apply(this, arguments);
    };
    services.bridge.__sfxPreviewGainWrapped = true;
    state.bridgeWrapped = true;
  }

  function bindAudioEngine() {
    var services = getServices();
    if (!services || !services.audio) return;
    wrapBridgeForCleanTimelineInsert();

    if (state.boundAudio === services.audio) return;
    if (typeof state.audioUnsub === 'function') {
      try { state.audioUnsub(); } catch (e) {}
      state.audioUnsub = null;
    }

    state.boundAudio = services.audio;
    applyToPreviewAudio();

    if (typeof services.audio.subscribe === 'function') {
      try {
        state.audioUnsub = services.audio.subscribe(function (playState) {
          if (playState === 'playing' || (playState && (playState.status === 'playing' || playState.isPlaying))) {
            applyToPreviewAudio();
          }
        });
      } catch (e2) {}
    }
  }

  function syncSliderElement(inputEl) {
    if (!inputEl) return;
    var desired = String(round1(state.gainDb));
    if (String(inputEl.value) === desired) return;
    try {
      var proto = (typeof HTMLInputElement !== 'undefined') ? HTMLInputElement.prototype : null;
      var desc = proto ? Object.getOwnPropertyDescriptor(proto, 'value') : null;
      if (desc && typeof desc.set === 'function') {
        desc.set.call(inputEl, desired);
      } else {
        inputEl.value = desired;
      }
      if (typeof Event === 'function') {
        inputEl.dispatchEvent(new Event('input', { bubbles: true }));
      }
    } catch (e) {
      inputEl.value = desired;
    }
  }

  function setGainDb(nextDb, skipDomSync) {
    var num = Number(nextDb);
    if (!isFinite(num)) return state.gainDb;
    state.gainDb = clamp(round1(num), MIN_GAIN_DB, MAX_GAIN_DB);
    saveGainDb(state.gainDb);
    bindAudioEngine();
    applyToPreviewAudio();

    if (!skipDomSync && typeof document !== 'undefined') {
      var sliders = document.querySelectorAll('.sfx-gain input[type="range"]');
      for (var i = 0; i < sliders.length; i++) {
        syncSliderElement(sliders[i]);
      }
    }

    if (typeof global.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
      try {
        global.dispatchEvent(new CustomEvent('sfx-preview-gain-changed', {
          detail: {
            gainDb: state.gainDb,
            linearGain: dbToLinear(state.gainDb)
          }
        }));
      } catch (e) {}
    }
    return state.gainDb;
  }

  function handleSliderEvent(ev) {
    var target = ev && ev.target;
    if (!target || target.tagName !== 'INPUT' || target.type !== 'range') return;
    if (typeof target.closest !== 'function' || !target.closest('.sfx-gain')) return;
    var val = Number(target.value);
    if (isFinite(val)) {
      setGainDb(val, true);
    }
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

  function computeRangeValueAtClientX(inputEl, clientX) {
    if (!inputEl || typeof inputEl.getBoundingClientRect !== 'function') return null;
    var rect = inputEl.getBoundingClientRect();
    if (!rect || rect.width <= 0) return null;
    var zoom = getEffectiveCssZoom(inputEl);
    var normX = clientX;
    if (zoom !== 1 && typeof inputEl.offsetWidth === 'number' && inputEl.offsetWidth > 0) {
      if (Math.abs(rect.width - inputEl.offsetWidth) < Math.abs(rect.width - inputEl.offsetWidth * zoom)) {
        normX = clientX / zoom;
      }
    }
    var minVal = isFinite(Number(inputEl.min)) ? Number(inputEl.min) : MIN_GAIN_DB;
    var maxVal = isFinite(Number(inputEl.max)) ? Number(inputEl.max) : MAX_GAIN_DB;
    var stepVal = isFinite(Number(inputEl.step)) && Number(inputEl.step) > 0 ? Number(inputEl.step) : 0.1;
    var frac = clamp((normX - rect.left) / rect.width, 0, 1);
    var raw = minVal + frac * (maxVal - minVal);
    var stepped = Math.round(raw / stepVal) * stepVal;
    return clamp(round1(stepped), minVal, maxVal);
  }

  function bindPrecisionRangePointer(inputEl) {
    if (!inputEl || inputEl.getAttribute('data-sfx-pg-ptr') === '1') return;
    inputEl.setAttribute('data-sfx-pg-ptr', '1');
    var activeCleanup = null;

    var start = function (e) {
      if (e.button !== undefined && e.button !== 0) return;
      var zoom = getEffectiveCssZoom(inputEl);
      // Only intercept native range pointer when CSS zoom is active (prevents legacy CEF zoom offset bug)
      if (zoom === 1) return;
      if (e.cancelable) e.preventDefault();
      if (activeCleanup) { activeCleanup(); activeCleanup = null; }

      var pointerId = e.pointerId;
      if (pointerId !== undefined && typeof inputEl.setPointerCapture === 'function') {
        try { inputEl.setPointerCapture(pointerId); } catch (err) {}
      }

      var applyAt = function (cx) {
        var next = computeRangeValueAtClientX(inputEl, cx);
        if (next !== null) {
          setGainDb(next, false);
        }
      };

      applyAt(e.clientX);

      var onMove = function (mv) {
        if (pointerId !== undefined && mv.pointerId !== undefined && mv.pointerId !== pointerId) return;
        if (mv.cancelable) mv.preventDefault();
        applyAt(mv.clientX);
      };
      var onEnd = function (up) {
        if (up && pointerId !== undefined && up.pointerId !== undefined && up.pointerId !== pointerId) return;
        if (up && typeof up.clientX === 'number') applyAt(up.clientX);
        if (pointerId !== undefined && typeof inputEl.releasePointerCapture === 'function') {
          try { inputEl.releasePointerCapture(pointerId); } catch (err) {}
        }
        if (activeCleanup) { activeCleanup(); activeCleanup = null; }
      };

      window.addEventListener('pointermove', onMove, { passive: false });
      window.addEventListener('pointerup', onEnd);
      window.addEventListener('pointercancel', onEnd);
      inputEl.addEventListener('lostpointercapture', onEnd);
      window.addEventListener('blur', onEnd);

      activeCleanup = function () {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onEnd);
        window.removeEventListener('pointercancel', onEnd);
        inputEl.removeEventListener('lostpointercapture', onEnd);
        window.removeEventListener('blur', onEnd);
      };
    };

    inputEl.addEventListener('pointerdown', start);
  }

  function syncExistingSliders() {
    if (typeof document === 'undefined') return;
    var sliders = document.querySelectorAll('.sfx-gain input[type="range"]');
    for (var i = 0; i < sliders.length; i++) {
      bindPrecisionRangePointer(sliders[i]);
      if (sliders[i].getAttribute('data-sfx-pg-init') !== '1') {
        sliders[i].setAttribute('data-sfx-pg-init', '1');
        syncSliderElement(sliders[i]);
      }
    }
  }

  function initDomBindings() {
    if (typeof document === 'undefined') return;
    document.addEventListener('input', handleSliderEvent, true);
    document.addEventListener('change', handleSliderEvent, true);

    syncExistingSliders();
    bindAudioEngine();

    if (typeof MutationObserver !== 'undefined' && document.body) {
      var pgRafPending = false;
      var obs = new MutationObserver(function () {
        if (pgRafPending) return;
        pgRafPending = true;
        var raf = typeof requestAnimationFrame === 'function' ? requestAnimationFrame : function (cb) { return setTimeout(cb, 32); };
        raf(function () {
          pgRafPending = false;
          syncExistingSliders();
          if (!state.boundAudio) bindAudioEngine();
        });
      });
      obs.observe(document.getElementById('root') || document.body, { childList: true, subtree: true });
    }
  }

  var api = {
    getGainDb: function () { return state.gainDb; },
    setGainDb: function (db) { return setGainDb(db, false); },
    getLinearGain: function () { return dbToLinear(state.gainDb); },
    applyToPreviewAudio: applyToPreviewAudio,
    bindAudioEngine: bindAudioEngine,
    getState: function () {
      return {
        gainDb: state.gainDb,
        linearGain: dbToLinear(state.gainDb),
        minDb: MIN_GAIN_DB,
        maxDb: MAX_GAIN_DB,
        bridgeWrapped: state.bridgeWrapped
      };
    }
  };

  if (typeof global !== 'undefined') {
    global.__sfxPreviewGain = api;
  }
  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', initDomBindings);
    } else {
      setTimeout(initDomBindings, 0);
    }
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : global);
