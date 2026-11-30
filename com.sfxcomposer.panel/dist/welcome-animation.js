/*
 * SFX Composer — Smart Welcome Animation & First-Run Experience Engine
 *
 * Implements:
 * 1. First-Time Activation Experience:
 *    - Triggers only after:
 *      * Successful plugin installation
 *      * Successful license key verification
 *      * First-time user details completed
 *      * Plugin ready to initialize main workspace
 *    - Choreography (2.5–3s duration):
 *      1. Clean dark background (#08090C)
 *      2. ORIGINAL SFX Composer squircle mark reveal
 *      3. Circular blue light rings & orbital light sweeps
 *      4. Refined harmonic audio-wave canvas movement
 *      5. Typography: "Welcome to SFX Composer"
 *      6. Wordmark & Pro Studio indicator
 *      7. Smooth workspace transition
 * 2. Normal Daily Launch Experience (0.5–0.7s duration):
 *    - Compact subtle logo reveal & direct workspace transition
 *    - Never replayed on tab switches, panel refreshes, section changes, or re-renders
 * 3. State Persistence & Lifecycle:
 *    - Multi-tiered storage: Local extension file, localStorage, ~/.sfxcomposer/settings.json
 *    - Preserved across plugin updates
 *    - Clean reset support for uninstallation / reactivation
 *    - Safety fallback: guaranteed timeout recovery, zero frozen states
 */

(function () {
  'use strict';

  var STORAGE_KEY_ONBOARDING = 'sfx_onboarding_completed';
  var STORAGE_KEY_SESSION_LAUNCHED = 'sfx_session_launched';
  var VERSION = '2.2.1';

  // Node helper resolver
  function getNodeModule(name) {
    try {
      if (typeof window !== 'undefined' && window.cep_node && typeof window.cep_node.require === 'function') {
        return window.cep_node.require(name);
      }
      if (typeof window !== 'undefined' && typeof window.require === 'function') {
        return window.require(name);
      }
      if (typeof require === 'function') {
        return require(name);
      }
    } catch (e) {}
    return null;
  }

  var nodeFs = getNodeModule('fs');
  var nodePath = getNodeModule('path');
  var nodeOs = getNodeModule('os');

  // Paths for persistent settings
  function getPersistentSettingsPath() {
    if (!nodeOs || !nodeFs || !nodePath) return null;
    try {
      var baseDir = (typeof window !== 'undefined' && window.__sfxHomeDir) 
        ? window.__sfxHomeDir 
        : nodePath.join(nodeOs.homedir(), '.sfxcomposer');
      if (!nodeFs.existsSync(baseDir)) nodeFs.mkdirSync(baseDir, { recursive: true });
      return nodePath.join(baseDir, 'settings.json');
    } catch (e) {
      return null;
    }
  }

  function getLocalInstallStatePath() {
    if (!nodeFs || !nodePath) return null;
    try {
      // Relative to extension dist directory
      var dir = '';
      if (typeof window !== 'undefined' && window.__sfxDistDir) {
        dir = window.__sfxDistDir;
      } else if (typeof __dirname !== 'undefined') {
        dir = __dirname;
      }
      if (!dir) return null;
      return nodePath.join(dir, '.onboarding_state.json');
    } catch (e) {
      return null;
    }
  }

  // ── State Management ────────────────────────────────────────────────────────
  function isOnboardingCompleted() {
    // 1. Check in-memory / localStorage
    try {
      if (localStorage.getItem(STORAGE_KEY_ONBOARDING) === 'true') {
        return true;
      }
    } catch (e) {}

    // 2. Check ~/.sfxcomposer/settings.json
    var settingsPath = getPersistentSettingsPath();
    if (settingsPath && nodeFs) {
      try {
        if (nodeFs.existsSync(settingsPath)) {
          var data = JSON.parse(nodeFs.readFileSync(settingsPath, 'utf8'));
          if (data && data.onboarding_completed === true) {
            try { localStorage.setItem(STORAGE_KEY_ONBOARDING, 'true'); } catch (e) {}
            return true;
          }
        }
      } catch (e) {}
    }

    // 3. Check local extension installation state
    var localPath = getLocalInstallStatePath();
    if (localPath && nodeFs) {
      try {
        if (nodeFs.existsSync(localPath)) {
          var ldata = JSON.parse(nodeFs.readFileSync(localPath, 'utf8'));
          if (ldata && ldata.onboarding_completed === true) {
            try { localStorage.setItem(STORAGE_KEY_ONBOARDING, 'true'); } catch (e) {}
            return true;
          }
        }
      } catch (e) {}
    }

    return false;
  }

  function markOnboardingCompleted() {
    try {
      localStorage.setItem(STORAGE_KEY_ONBOARDING, 'true');
    } catch (e) {}

    var payload = {
      onboarding_completed: true,
      completed_at: new Date().toISOString(),
      version: VERSION
    };

    // Save to ~/.sfxcomposer/settings.json
    var settingsPath = getPersistentSettingsPath();
    if (settingsPath && nodeFs) {
      try {
        var existing = {};
        if (nodeFs.existsSync(settingsPath)) {
          try { existing = JSON.parse(nodeFs.readFileSync(settingsPath, 'utf8')) || {}; } catch (e) {}
        }
        existing.onboarding_completed = true;
        existing.completed_at = payload.completed_at;
        existing.version = VERSION;
        nodeFs.writeFileSync(settingsPath, JSON.stringify(existing, null, 2), 'utf8');
      } catch (e) {
        console.warn('[SFX Welcome] Failed saving settings.json:', e);
      }
    }

    // Save to local extension state
    var localPath = getLocalInstallStatePath();
    if (localPath && nodeFs) {
      try {
        nodeFs.writeFileSync(localPath, JSON.stringify(payload, null, 2), 'utf8');
      } catch (e) {}
    }
  }

  function resetOnboardingState() {
    try {
      localStorage.removeItem(STORAGE_KEY_ONBOARDING);
      sessionStorage.removeItem(STORAGE_KEY_SESSION_LAUNCHED);
    } catch (e) {}

    var settingsPath = getPersistentSettingsPath();
    if (settingsPath && nodeFs) {
      try {
        if (nodeFs.existsSync(settingsPath)) {
          var existing = {};
          try { existing = JSON.parse(nodeFs.readFileSync(settingsPath, 'utf8')) || {}; } catch (e) {}
          delete existing.onboarding_completed;
          delete existing.completed_at;
          nodeFs.writeFileSync(settingsPath, JSON.stringify(existing, null, 2), 'utf8');
        }
      } catch (e) {}
    }

    var localPath = getLocalInstallStatePath();
    if (localPath && nodeFs) {
      try {
        if (nodeFs.existsSync(localPath)) {
          nodeFs.unlinkSync(localPath);
        }
      } catch (e) {}
    }
  }

  function isPanelRefresh() {
    // 1. Session storage presence indicates panel is still in same session
    try {
      if (sessionStorage.getItem(STORAGE_KEY_SESSION_LAUNCHED) === 'true') {
        return true;
      }
    } catch (e) {}

    // 2. Navigation type check
    try {
      if (window.performance) {
        if (typeof window.performance.getEntriesByType === 'function') {
          var navEntries = window.performance.getEntriesByType('navigation');
          if (navEntries && navEntries.length > 0 && navEntries[0].type === 'reload') {
            return true;
          }
        }
        if (window.performance.navigation && window.performance.navigation.type === 1) {
          return true; // TYPE_RELOAD
        }
      }
    } catch (e) {}

    return false;
  }

  function markSessionLaunched() {
    try {
      sessionStorage.setItem(STORAGE_KEY_SESSION_LAUNCHED, 'true');
    } catch (e) {}
  }

  // ── Audio Wave Canvas Simulation ──────────────────────────────────────────
  function setupAudioWaveCanvas(canvas) {
    if (!canvas) return { stop: function () {} };

    var ctx = canvas.getContext('2d');
    if (!ctx) return { stop: function () {} };

    var dpr = window.devicePixelRatio || 1;
    var width = canvas.clientWidth || 320;
    var height = canvas.clientHeight || 260;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.scale(dpr, dpr);

    var animId = null;
    var startTime = performance.now();
    var isRunning = true;

    // Expanding acoustic ripple shockwaves
    var ripples = [
      { r: 48, maxR: 125, speed: 28, alpha: 0.7 },
      { r: 68, maxR: 135, speed: 24, alpha: 0.5 },
      { r: 88, maxR: 145, speed: 20, alpha: 0.3 }
    ];

    function render(now) {
      if (!isRunning) return;
      var elapsed = (now - startTime) / 1000;
      ctx.clearRect(0, 0, width, height);

      var cx = width / 2;
      var cy = height / 2 - 12;

      // 1. Draw expanding acoustic circular ripples
      for (var i = 0; i < ripples.length; i++) {
        var rip = ripples[i];
        var curR = rip.r + (elapsed * rip.speed) % (rip.maxR - rip.r);
        var progress = (curR - rip.r) / (rip.maxR - rip.r);
        var curAlpha = rip.alpha * (1 - progress) * Math.min(1, elapsed * 2);

        ctx.beginPath();
        ctx.arc(cx, cy, curR, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(56, 189, 248, ' + curAlpha.toFixed(3) + ')';
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }

      // 2. Draw symmetrical frequency audio waveform spectrum bars beneath logo
      var barCount = 18;
      var barWidth = 3;
      var barGap = 3.5;
      var baselineY = cy + 62;
      var totalSpan = barCount * (barWidth + barGap);

      for (var b = 0; b < barCount; b++) {
        // Multi-frequency harmonic wave formula
        var waveA = Math.sin(elapsed * 4.2 + b * 0.42);
        var waveB = Math.cos(elapsed * 2.8 + b * 0.28);
        var intensity = Math.abs(waveA * 0.65 + waveB * 0.35);
        var barHeight = Math.max(3, intensity * 24 * Math.min(1, elapsed * 1.8));

        var grad = ctx.createLinearGradient(0, baselineY - barHeight, 0, baselineY + barHeight);
        grad.addColorStop(0, '#38bdf8');
        grad.addColorStop(0.5, '#0a84ff');
        grad.addColorStop(1, 'rgba(16, 64, 128, 0.4)');
        ctx.fillStyle = grad;

        // Right side bar
        var rx = cx + 8 + b * (barWidth + barGap);
        roundRect(ctx, rx, baselineY - barHeight / 2, barWidth, barHeight, 1.5);

        // Left side symmetrical bar
        var lx = cx - 8 - (b + 1) * (barWidth + barGap);
        roundRect(ctx, lx, baselineY - barHeight / 2, barWidth, barHeight, 1.5);
      }

      animId = requestAnimationFrame(render);
    }

    function roundRect(c, x, y, w, h, radius) {
      c.beginPath();
      c.moveTo(x + radius, y);
      c.lineTo(x + w - radius, y);
      c.quadraticCurveTo(x + w, y, x + w, y + radius);
      c.lineTo(x + w, y + h - radius);
      c.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
      c.lineTo(x + radius, y + h);
      c.quadraticCurveTo(x, y + h, x, y + h - radius);
      c.lineTo(x, y + radius);
      c.quadraticCurveTo(x, y, x + radius, y);
      c.closePath();
      c.fill();
    }

    animId = requestAnimationFrame(render);

    return {
      stop: function () {
        isRunning = false;
        if (animId) cancelAnimationFrame(animId);
      }
    };
  }

  // ── DOM Construction ────────────────────────────────────────────────────────
  function createOverlay(isCompact) {
    var existing = document.getElementById('sfx-welcome-overlay');
    if (existing) {
      existing.remove();
    }

    var overlay = document.createElement('div');
    overlay.id = 'sfx-welcome-overlay';
    if (isCompact) {
      overlay.classList.add('is-compact');
    }

    // Resolving logo mark path
    var logoSrc = './assets/sfx-brand-mark-squircle.png';

    overlay.innerHTML = [
      '<div class="sfx-welcome__stage">',
      '  <div class="sfx-welcome__halo"></div>',
      '  <div class="sfx-welcome__ring sfx-welcome__ring--outer"></div>',
      '  <div class="sfx-welcome__ring sfx-welcome__ring--mid"></div>',
      '  <div class="sfx-welcome__ring sfx-welcome__ring--inner"></div>',
      '  <div class="sfx-welcome__canvas-wrap">',
      '    <canvas class="sfx-welcome__canvas"></canvas>',
      '  </div>',
      '  <div class="sfx-welcome__logo-wrap">',
      '    <img class="sfx-welcome__logo-img" src="' + logoSrc + '" alt="SFX Composer" onerror="this.onerror=null;this.src=\'./assets/mark-128.png\';" />',
      '  </div>',
      '</div>',
      '<div class="sfx-welcome__content">',
      '  <h1 class="sfx-welcome__title">Welcome to SFX Composer</h1>',
      '  <div class="sfx-welcome__subtitle-wrap">',
      '    <span class="sfx-welcome__tagline">Professional Sound Design for Editors</span>',
      '    <span class="sfx-welcome__badge">Pro Studio</span>',
      '  </div>',
      '</div>',
      '<button type="button" class="sfx-welcome__skip" id="sfx-welcome-skip" title="Enter workspace">Skip &rarr;</button>'
    ].join('\n');

    document.body.appendChild(overlay);
    return overlay;
  }

  // ── Animation Controllers ───────────────────────────────────────────────────
  var isPlaying = false;

  function playFullWelcome(onComplete) {
    if (isPlaying) {
      var existing = document.getElementById('sfx-welcome-overlay');
      if (existing) existing.remove();
      isPlaying = false;
    }
    isPlaying = true;

    var overlay = createOverlay(false);
    var canvas = overlay.querySelector('.sfx-welcome__canvas');
    var waveSim = setupAudioWaveCanvas(canvas);
    var skipBtn = overlay.querySelector('#sfx-welcome-skip');

    var cleanedUp = false;
    function finish() {
      if (cleanedUp) return;
      cleanedUp = true;
      isPlaying = false;

      // 1. Stop audio wave canvas
      waveSim.stop();

      // 2. Mark onboarding completed permanently
      markOnboardingCompleted();
      markSessionLaunched();

      // 3. Initiate fade out transition
      overlay.classList.add('is-fading-out');

      setTimeout(function () {
        if (overlay && overlay.parentNode) {
          overlay.remove();
        }
        if (typeof onComplete === 'function') {
          onComplete();
        }
      }, 420);
    }

    // Skip button reveal after 1.4s for graceful user control
    setTimeout(function () {
      if (!cleanedUp && skipBtn) {
        skipBtn.classList.add('is-visible');
      }
    }, 1400);

    if (skipBtn) {
      skipBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        finish();
      });
    }

    // Allow click or Escape/Space to advance smoothly
    function onKey(e) {
      if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') {
        window.removeEventListener('keydown', onKey);
        finish();
      }
    }
    window.addEventListener('keydown', onKey);

    // Target sequence duration: 2.2s hold + 0.4s fade = 2.6s (within 2.5–3.0s requirement)
    var timer = setTimeout(function () {
      window.removeEventListener('keydown', onKey);
      finish();
    }, 2200);

    // Absolute safety timeout: never freeze the screen
    setTimeout(function () {
      if (!cleanedUp) {
        clearTimeout(timer);
        finish();
      }
    }, 2800);
  }

  function playCompactLaunch(onComplete) {
    if (isPlaying) {
      var existing = document.getElementById('sfx-welcome-overlay');
      if (existing) existing.remove();
      isPlaying = false;
    }
    isPlaying = true;

    var overlay = createOverlay(true);
    var cleanedUp = false;

    function finish() {
      if (cleanedUp) return;
      cleanedUp = true;
      isPlaying = false;

      markSessionLaunched();
      overlay.classList.add('is-fading-out');

      setTimeout(function () {
        if (overlay && overlay.parentNode) {
          overlay.remove();
        }
        if (typeof onComplete === 'function') {
          onComplete();
        }
      }, 160);
    }

    // Compact duration: 0.42s hold + 0.16s fade = 0.58s (within 0.5–0.7s requirement)
    setTimeout(function () {
      finish();
    }, 420);

    // Safety timeout
    setTimeout(function () {
      if (!cleanedUp) finish();
    }, 750);
  }

  // ── Startup Evaluation ──────────────────────────────────────────────────────
  function checkAndTriggerOnStartup() {
    // 1. If panel was refreshed in this session, skip all animations instantly
    if (isPanelRefresh()) {
      markSessionLaunched();
      return;
    }

    // 2. Wait for license manager to resolve status
    function checkLicense() {
      if (!window.__sfxLicense) {
        setTimeout(checkLicense, 60);
        return;
      }

      var status = window.__sfxLicense.getStatus();
      if (!status.isActivated) {
        // Not activated yet: License gate will handle activation.
        // Full welcome will trigger upon successful activation.
        return;
      }

      // If already activated:
      if (!isOnboardingCompleted()) {
        // Activated but first-time welcome has not completed yet
        WelcomeManager.playFullWelcome();
      } else {
        // Normal daily launch (0.5–0.7s subtle logo reveal)
        WelcomeManager.playCompactLaunch();
      }
    }

    checkLicense();
  }

  // Public API
  var WelcomeManager = {
    isOnboardingCompleted: isOnboardingCompleted,
    markOnboardingCompleted: markOnboardingCompleted,
    resetOnboardingState: resetOnboardingState,
    isPanelRefresh: isPanelRefresh,
    markSessionLaunched: markSessionLaunched,
    playFullWelcome: playFullWelcome,
    playCompactLaunch: playCompactLaunch,
    checkAndTriggerOnStartup: checkAndTriggerOnStartup
  };

  window.__sfxWelcome = WelcomeManager;

  // Initialize startup inspection
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', checkAndTriggerOnStartup);
  } else {
    checkAndTriggerOnStartup();
  }
})();
