/*!
 * SFX Composer — Premium Animated Startup Screen (CEP Panel-Instance Lifecycle)
 * Copyright (c) 2026 SFX Composer. All rights reserved.
 * Official Website: https://sfxcomposer.in/
 *
 * Panel-Instance Lifecycle:
 *   - Plays ONCE per fresh CEP panel launch (including every time the user
 *     completely closes the CEP panel and reopens it via Window -> Extensions).
 *   - Never replays during navigation, section switching (Browser, AI SFX,
 *     Downloader, Presets, BGM Flow, Audio Tools), React remounts, UI updates,
 *     or internal page reloads inside an already-open panel.
 *   - Uses NO host-session-wide ExtendScript flag and NO permanent localStorage
 *     flag that would block future fresh panel openings.
 */
(function () {
  'use strict';

  var STORAGE_KEY_ONBOARDING = 'sfx_onboarding_completed';
  var PANEL_SESSION_KEY = 'sfx_panel_instance_launched.v1';

  // Panel-instance in-memory guard: lives strictly for this CEP panel window
  var hasPlayedInThisPanel = false;
  var startupEvaluated = false;

  function isInternalPanelReload() {
    // 1. Already played in this open panel instance (in-memory)
    if (hasPlayedInThisPanel || (typeof window !== 'undefined' && window.__sfxWelcomePanelPlayed === true)) {
      return true;
    }
    // 2. Internal page reload (e.g. location.reload()) within the same panel instance
    try {
      if (typeof sessionStorage !== 'undefined' && sessionStorage.getItem(PANEL_SESSION_KEY) === '1') {
        return true;
      }
    } catch (e) {}
    try {
      if (typeof window !== 'undefined' && window.performance) {
        if (typeof window.performance.getEntriesByType === 'function') {
          var entries = window.performance.getEntriesByType('navigation');
          if (entries && entries.length > 0 && entries[0].type === 'reload') {
            return true;
          }
        }
        if (window.performance.navigation && window.performance.navigation.type === 1) {
          return true;
        }
      }
    } catch (e) {}
    return false;
  }

  function markPanelInstanceLaunched() {
    hasPlayedInThisPanel = true;
    if (typeof window !== 'undefined') {
      window.__sfxWelcomePanelPlayed = true;
    }
    // sessionStorage is scoped to the CEP panel instance: survives internal reload,
    // and is automatically cleared by CEP when the panel is closed & freshly reopened.
    try {
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.setItem(PANEL_SESSION_KEY, '1');
      }
    } catch (e) {}
  }

  // Legacy compatibility helpers (preserved for license-ui.js; never block fresh panel launches)
  function isOnboardingCompleted() {
    try { return localStorage.getItem(STORAGE_KEY_ONBOARDING) === 'true'; } catch (e) { return false; }
  }
  function markOnboardingCompleted() {
    try { localStorage.setItem(STORAGE_KEY_ONBOARDING, 'true'); } catch (e) {}
  }
  function resetOnboardingState() {
    hasPlayedInThisPanel = false;
    startupEvaluated = false;
    if (typeof window !== 'undefined') delete window.__sfxWelcomePanelPlayed;
    try { localStorage.removeItem(STORAGE_KEY_ONBOARDING); } catch (e) {}
    try { if (typeof sessionStorage !== 'undefined') sessionStorage.removeItem(PANEL_SESSION_KEY); } catch (e) {}
  }

  // ── DOM & Animation Lifecycle ──────────────────────────────────────────────
  var activeState = {
    playing: false,
    overlay: null,
    timers: [],
    cleanupFns: []
  };

  function clearActiveResources() {
    for (var i = 0; i < activeState.timers.length; i++) {
      clearTimeout(activeState.timers[i]);
    }
    activeState.timers = [];
    for (var j = 0; j < activeState.cleanupFns.length; j++) {
      try { activeState.cleanupFns[j](); } catch (e) {}
    }
    activeState.cleanupFns = [];
  }

  function setBodyWelcomeActive(on) {
    if (typeof document !== 'undefined' && document.body && document.body.classList) {
      document.body.classList.toggle('sfx-welcome-active', !!on);
    }
  }

  function createOverlay() {
    var existing = document.getElementById('sfx-welcome-overlay');
    if (existing && existing.parentNode) existing.parentNode.removeChild(existing);

    var i18n = typeof window !== 'undefined' ? window.__sfxI18n : null;
    var titleText = i18n ? i18n.t('welcome.title') : 'Welcome to SFX Composer';
    if (!titleText || titleText === 'welcome.title') titleText = 'Welcome to SFX Composer';

    var overlay = document.createElement('div');
    overlay.id = 'sfx-welcome-overlay';
    overlay.setAttribute('role', 'status');
    overlay.setAttribute('aria-label', titleText);

    overlay.innerHTML = [
      '<div class="sfx-welcome__inner">',
      '  <div class="sfx-welcome__stage">',
      '    <div class="sfx-welcome__ring" aria-hidden="true"></div>',
      '    <div class="sfx-welcome__pulse" aria-hidden="true"></div>',
      '    <div class="sfx-welcome__logo-wrap">',
      '      <img class="sfx-welcome__logo-img" src="./assets/sfx-brand-mark-squircle.png" alt="SFX Composer" onerror="this.onerror=null;this.src=\'./assets/mark-128.png\';" />',
      '    </div>',
      '  </div>',
      '  <div class="sfx-welcome__content">',
      '    <h1 class="sfx-welcome__title">' + titleText + '</h1>',
      '    <p class="sfx-welcome__tagline">Your Sound Design Workspace</p>',
      '  </div>',
      '  <div class="sfx-welcome__loader" id="sfx-welcome-loader" aria-hidden="true">',
      '    <div class="sfx-welcome__loader-bar"></div>',
      '  </div>',
      '  <div class="sfx-welcome__error" id="sfx-welcome-error" role="alert">',
      '    <div class="sfx-welcome__error-msg" id="sfx-welcome-error-msg"></div>',
      '    <button type="button" class="sfx-welcome__retry-btn" id="sfx-welcome-retry">Retry</button>',
      '  </div>',
      '</div>'
    ].join('\n');

    setBodyWelcomeActive(true);
    document.body.appendChild(overlay);
    return overlay;
  }

  function showInitError(message, onRetry) {
    var overlay = activeState.overlay || document.getElementById('sfx-welcome-overlay');
    if (!overlay) return;
    clearActiveResources();
    var errBox = overlay.querySelector('#sfx-welcome-error');
    var errMsg = overlay.querySelector('#sfx-welcome-error-msg');
    var retryBtn = overlay.querySelector('#sfx-welcome-retry');
    var loader = overlay.querySelector('#sfx-welcome-loader');
    if (loader) loader.style.display = 'none';
    if (errMsg) errMsg.textContent = message || 'Initialization failed. Please retry.';
    if (errBox) errBox.classList.add('is-visible');
    if (retryBtn) {
      retryBtn.onclick = function () {
        if (typeof onRetry === 'function') onRetry();
        else if (typeof window !== 'undefined' && window.location && typeof window.location.reload === 'function') {
          window.location.reload();
        }
      };
    }
  }

  function waitForAppReady() {
    return new Promise(function (resolve) {
      var checks = 0;
      function poll() {
        var placeholder = typeof document !== 'undefined' ? document.getElementById('sfx-boot-placeholder') : null;
        var bootErr = typeof document !== 'undefined' ? document.getElementById('sfx-boot-error') : null;
        if (bootErr) {
          resolve({ ok: false, error: 'SFX Composer encountered a startup error.' });
          return;
        }
        if (!placeholder || checks >= 25) {
          resolve({ ok: true });
          return;
        }
        checks++;
        activeState.timers.push(setTimeout(poll, 80));
      }
      poll();
    });
  }

  function playStartupAnimation(onComplete, options) {
    options = options || {};
    if (typeof document === 'undefined' || !document.body) {
      if (typeof onComplete === 'function') onComplete();
      return;
    }
    if (activeState.playing) return;
    activeState.playing = true;
    clearActiveResources();

    var overlay = createOverlay();
    activeState.overlay = overlay;
    var loader = overlay.querySelector('#sfx-welcome-loader');
    var reducedMotion = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false;
    var minHoldMs = options.minHoldMs != null ? Number(options.minHoldMs) : (reducedMotion ? 500 : 1400);
    var startTs = Date.now();
    var finished = false;

    function finish(markPlayed) {
      if (finished) return;
      finished = true;
      clearActiveResources();
      if (loader && loader.classList) loader.classList.add('is-ready');

      if (markPlayed !== false) {
        markOnboardingCompleted();
        markPanelInstanceLaunched();
      }

      overlay.classList.add('is-fading-out');
      var fadeTimer = setTimeout(function () {
        activeState.playing = false;
        activeState.overlay = null;
        setBodyWelcomeActive(false);
        if (overlay && overlay.parentNode) {
          overlay.parentNode.removeChild(overlay);
        }
        if (typeof onComplete === 'function') onComplete();
      }, reducedMotion ? 120 : 320);
      activeState.timers.push(fadeTimer);
    }

    function onKey(e) {
      if (e && e.key === 'Escape') {
        finish(true);
      }
    }
    function onPanelClose() {
      clearActiveResources();
      activeState.playing = false;
      activeState.overlay = null;
      setBodyWelcomeActive(false);
    }

    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('keydown', onKey);
      window.addEventListener('pagehide', onPanelClose);
      window.addEventListener('beforeunload', onPanelClose);
      activeState.cleanupFns.push(function () {
        window.removeEventListener('keydown', onKey);
        window.removeEventListener('pagehide', onPanelClose);
        window.removeEventListener('beforeunload', onPanelClose);
      });
    }

    waitForAppReady().then(function (readyRes) {
      if (finished) return;
      if (!readyRes.ok) {
        activeState.playing = false;
        showInitError(readyRes.error);
        return;
      }
      var elapsed = Date.now() - startTs;
      var remaining = Math.max(0, minHoldMs - elapsed);
      activeState.timers.push(setTimeout(function () {
        finish(true);
      }, remaining));
    });

    // Safety timeout: never freeze startup screen
    activeState.timers.push(setTimeout(function () {
      if (!finished) finish(true);
    }, 3500));
  }

  // ── Panel-Instance Startup Evaluation ──────────────────────────────────────
  function checkAndTriggerOnStartup() {
    if (startupEvaluated || isInternalPanelReload()) {
      return Promise.resolve(false);
    }
    startupEvaluated = true;

    return new Promise(function (resolve) {
      var tries = 0;
      function checkLic() {
        if (typeof window !== 'undefined' && window.__sfxLicense && typeof window.__sfxLicense.getStatus === 'function') {
          var st = window.__sfxLicense.getStatus();
          if (st && st.isActivated === false) {
            resolve(false);
            return;
          }
        } else if (tries < 6) {
          tries++;
          setTimeout(checkLic, 40);
          return;
        }
        playStartupAnimation(function () { resolve(true); });
      }
      checkLic();
    });
  }

  var WelcomeManager = {
    isOnboardingCompleted: isOnboardingCompleted,
    markOnboardingCompleted: markOnboardingCompleted,
    resetOnboardingState: resetOnboardingState,
    isPanelRefresh: isInternalPanelReload,
    markSessionLaunched: markPanelInstanceLaunched,
    hasPlayedInPanelInstance: function () { return hasPlayedInThisPanel; },
    playFullWelcome: function (cb, opts) { playStartupAnimation(cb, opts); },
    playCompactLaunch: function (cb, opts) { playStartupAnimation(cb, opts); },
    showInitError: showInitError,
    checkAndTriggerOnStartup: checkAndTriggerOnStartup
  };

  if (typeof window !== 'undefined') {
    window.__sfxWelcome = WelcomeManager;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WelcomeManager;
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', checkAndTriggerOnStartup);
    } else {
      checkAndTriggerOnStartup();
    }
  }
})();
