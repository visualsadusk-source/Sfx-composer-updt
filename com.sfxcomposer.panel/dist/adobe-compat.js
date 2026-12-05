/*!
 * SFX Composer — Proprietary Adobe CEP Plugin (adobe-compat.js)
 * Original Owner: SFX Composer | Official Domain: https://sfxcomposer.in/
 * Copyright (c) 2026 SFX Composer. All Rights Reserved.
 * Proprietary software. Preserve original ownership attribution.
 */
/* ==========================================================================
   SFX COMPOSER — UNIVERSAL ADOBE COMPATIBILITY LAYER (2020 - 2027)
   Pure ES5 runtime polyfills + host/CEP/Node feature detection for:
   - Adobe Premiere Pro 2020 (14.x) - 2027 (27.x)
   - Adobe After Effects 2020 (17.x) - 2027 (27.x)
   - CEP / CSXS 9.0 - 12.0 (Chromium 74 - 113+, Node 8 - 20+)
   ========================================================================== */
(function () {
  'use strict';

  /* ── 1. Safe ES5 Polyfills for Older CEP Runtimes (CEP 9 / 10) ── */
  if (typeof globalThis === 'undefined' && typeof window !== 'undefined') {
    window.globalThis = window;
  }

  if (typeof Object.fromEntries !== 'function') {
    Object.fromEntries = function (entries) {
      var obj = {};
      if (!entries) return obj;
      for (var i = 0; i < entries.length; i++) {
        var pair = entries[i];
        if (pair && pair.length >= 2) {
          obj[pair[0]] = pair[1];
        }
      }
      return obj;
    };
  }

  if (typeof Object.hasOwn !== 'function') {
    Object.hasOwn = function (obj, prop) {
      return obj !== null && obj !== undefined && Object.prototype.hasOwnProperty.call(obj, prop);
    };
  }

  if (typeof Promise !== 'undefined' && typeof Promise.allSettled !== 'function') {
    Promise.allSettled = function (promises) {
      return Promise.all(Array.prototype.map.call(promises || [], function (p) {
        return Promise.resolve(p).then(
          function (value) { return { status: 'fulfilled', value: value }; },
          function (reason) { return { status: 'rejected', reason: reason }; }
        );
      }));
    };
  }

  if (typeof String.prototype.replaceAll !== 'function') {
    String.prototype.replaceAll = function (search, replacement) {
      if (search instanceof RegExp) {
        if (!search.global) throw new TypeError('replaceAll must be called with a global RegExp');
        return this.replace(search, replacement);
      }
      return this.split(String(search)).join(String(replacement));
    };
  }

  if (typeof Array.prototype.flat !== 'function') {
    Array.prototype.flat = function (depth) {
      var d = depth === undefined ? 1 : Number(depth);
      var out = [];
      for (var i = 0; i < this.length; i++) {
        if (Array.isArray(this[i]) && d > 0) {
          out = out.concat(this[i].flat(d - 1));
        } else {
          out.push(this[i]);
        }
      }
      return out;
    };
  }

  if (typeof Array.prototype.flatMap !== 'function') {
    Array.prototype.flatMap = function (fn, thisArg) {
      return this.map(fn, thisArg).flat(1);
    };
  }

  if (typeof Array.prototype.at !== 'function') {
    Array.prototype.at = function (idx) {
      var i = Math.trunc(idx) || 0;
      if (i < 0) i += this.length;
      if (i < 0 || i >= this.length) return undefined;
      return this[i];
    };
  }

  if (typeof String.prototype.at !== 'function') {
    String.prototype.at = function (idx) {
      var i = Math.trunc(idx) || 0;
      if (i < 0) i += this.length;
      if (i < 0 || i >= this.length) return undefined;
      return this.charAt(i);
    };
  }

  /* ── 2. Version & Environment Detection ── */
  function parseMajorVersion(verStr) {
    if (!verStr) return 0;
    var m = String(verStr).match(/(\d+)/);
    return m ? parseInt(m[1], 10) : 0;
  }

  function mapAdobeYear(appId, verStr) {
    var major = parseMajorVersion(verStr);
    if (!major) return null;
    if (appId === 'PPRO') {
      if (major === 13) return 2019;
      if (major === 14) return 2020;
      if (major === 15) return 2021;
      if (major >= 22 && major <= 28) return 2000 + major;
    } else if (appId === 'AEFT') {
      if (major === 16) return 2019;
      if (major === 17) return 2020;
      if (major === 18) return 2021;
      if (major >= 22 && major <= 28) return 2000 + major;
    }
    return null;
  }

  function detectRuntime() {
    var info = {
      appId: 'unknown',
      appName: 'Unknown Host',
      hostKind: 'unknown',
      appVersion: '',
      adobeYear: null,
      cepVersion: '',
      cepMajor: 0,
      chromeVersion: '',
      chromeMajor: 0,
      nodeVersion: '',
      nodeMajor: 0,
      platform: (typeof navigator !== 'undefined' && /mac/i.test(navigator.platform || '')) ? 'darwin' : 'win32'
    };

    try {
      if (typeof window !== 'undefined' && window.__adobe_cep__) {
        if (typeof window.__adobe_cep__.getHostEnvironment === 'function') {
          var envRaw = window.__adobe_cep__.getHostEnvironment();
          var env = typeof envRaw === 'string' ? JSON.parse(envRaw) : envRaw;
          if (env && env.appName) {
            info.appId = String(env.appName);
            if (info.appId === 'PPRO') {
              info.appName = 'Adobe Premiere Pro';
              info.hostKind = 'premiere';
            } else if (info.appId === 'AEFT') {
              info.appName = 'Adobe After Effects';
              info.hostKind = 'aftereffects';
            }
          }
          if (env && env.appVersion) {
            info.appVersion = String(env.appVersion);
            info.adobeYear = mapAdobeYear(info.appId, info.appVersion);
          }
        }
        if (typeof window.__adobe_cep__.getCurrentApiVersion === 'function') {
          var apiRaw = window.__adobe_cep__.getCurrentApiVersion();
          var apiObj = typeof apiRaw === 'string' ? JSON.parse(apiRaw) : apiRaw;
          if (apiObj && apiObj.major !== undefined) {
            info.cepMajor = Number(apiObj.major) || 0;
            info.cepVersion = apiObj.major + '.' + (apiObj.minor || 0) + '.' + (apiObj.micro || 0);
          }
        }
      }
    } catch (e) {}

    try {
      if (typeof navigator !== 'undefined' && navigator.userAgent) {
        var cm = navigator.userAgent.match(/Chrome\/(\d+(?:\.\d+)*)/i);
        if (cm) {
          info.chromeVersion = cm[1];
          info.chromeMajor = parseMajorVersion(cm[1]);
        }
      }
    } catch (e2) {}

    try {
      var p = (typeof process !== 'undefined') ? process : null;
      if (!p && typeof window !== 'undefined' && window.cep_node && window.cep_node.process) {
        p = window.cep_node.process;
      }
      if (p && p.versions && p.versions.node) {
        info.nodeVersion = String(p.versions.node);
        info.nodeMajor = parseMajorVersion(info.nodeVersion);
      }
      if (p && p.platform) info.platform = String(p.platform);
    } catch (e3) {}

    return info;
  }

  var state = detectRuntime();
  var hostCaps = {};

  function getCapabilities() {
    var hasNode = !!(
      (typeof window !== 'undefined' && window.cep_node && typeof window.cep_node.require === 'function') ||
      (typeof window !== 'undefined' && typeof window.require === 'function') ||
      (typeof require === 'function')
    );
    var hasCepFs = !!(typeof window !== 'undefined' && window.cep && window.cep.fs);
    var hasAudio = !!(typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext));
    return {
      hostKind: state.hostKind,
      appId: state.appId,
      adobeYear: state.adobeYear,
      cepMajor: state.cepMajor,
      chromeMajor: state.chromeMajor,
      nodeMajor: state.nodeMajor,
      hasNode: hasNode,
      hasCepFs: hasCepFs,
      hasAudioContext: hasAudio,
      hasFlexGap: state.chromeMajor === 0 || state.chromeMajor >= 84,
      supportsES2020: state.chromeMajor === 0 || state.chromeMajor >= 80,
      hostCapabilities: hostCaps
    };
  }

  function applyDomFlags() {
    try {
      if (typeof document !== 'undefined' && document.documentElement) {
        var root = document.documentElement;
        if (state.appId && state.appId !== 'unknown') {
          root.setAttribute('data-sfx-host', state.appId.toLowerCase());
        }
        if (state.cepMajor) {
          root.setAttribute('data-sfx-cep', String(state.cepMajor));
        }
        if (state.adobeYear) {
          root.setAttribute('data-sfx-adobe-year', String(state.adobeYear));
        }
      }
    } catch (e) {}
  }

  function updateFromHandshake(hs) {
    if (!hs || typeof hs !== 'object') return;
    if (hs.hostKind) {
      state.hostKind = String(hs.hostKind);
      if (state.appId === 'unknown') {
        state.appId = state.hostKind === 'premiere' ? 'PPRO' : (state.hostKind === 'aftereffects' ? 'AEFT' : 'unknown');
        state.appName = state.hostKind === 'premiere' ? 'Adobe Premiere Pro' : (state.hostKind === 'aftereffects' ? 'Adobe After Effects' : state.appName);
      }
    }
    if (hs.appVersion) {
      state.appVersion = String(hs.appVersion);
      state.adobeYear = hs.adobeYear || mapAdobeYear(state.appId, state.appVersion) || state.adobeYear;
    }
    if (hs.capabilities && typeof hs.capabilities === 'object') {
      hostCaps = hs.capabilities;
    }
    applyDomFlags();
  }

  applyDomFlags();

  if (typeof window !== 'undefined') {
    window.__sfxCompat = {
      getInfo: function () { return Object.assign({}, state); },
      getCapabilities: getCapabilities,
      supports: function (feature) {
        var caps = getCapabilities();
        return !!(caps[feature] || (hostCaps && hostCaps[feature]));
      },
      updateFromHandshake: updateFromHandshake,
      mapAdobeYear: mapAdobeYear,
      formatSummary: function () {
        var yr = state.adobeYear ? (' ' + state.adobeYear) : '';
        return state.appName + yr + ' (v' + (state.appVersion || '?') + ') · CEP ' + (state.cepMajor || '?');
      }
    };
  }
})();
