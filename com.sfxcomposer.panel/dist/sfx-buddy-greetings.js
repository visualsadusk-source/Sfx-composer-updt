/*!
 * SFX Buddy — Personalized Welcome Greetings
 * Copyright (c) 2026 SFX Composer. All rights reserved.
 * Official Website: https://sfxcomposer.in/
 *
 * Lightweight, non-intrusive floating welcome companion bubble anchored near
 * the existing #sfx-buddy-launcher icon. Reuses existing profile data, icon,
 * and SFX Buddy chat API with zero external dependencies.
 */
(function (root) {
  'use strict';

  var POPUP_ID = 'sfx-buddy-greeting';
  var LAUNCHER_ID = 'sfx-buddy-launcher';
  var STORAGE_KEY = 'sfxBuddyGreetingState.v1';
  var SESSION_KEY = 'sfxBuddyGreetingShownSession.v1';

  var DEFAULT_CONFIG = {
    initialDelayMs: 1200,
    autoDismissMs: 6000,       // 5–7s auto dismiss
    hoverResumeMs: 2200,
    cooldownMs: 20 * 60 * 1000, // 20 minutes configurable cooldown
    modalRetryMs: 2500,
    maxModalRetries: 6
  };

  // 24 personalized greetings ({name} is replaced with the saved first name)
  var PERSONALIZED_GREETINGS = [
    { id: 'p01', text: "Hey {name}! 👋 How's your editing going today?" },
    { id: 'p02', text: "Welcome back, {name}! Ready to create something awesome?" },
    { id: 'p03', text: "Hey {name}! Got something exciting to work on?" },
    { id: 'p04', text: "Good to see you, {name} — what's on the timeline today?" },
    { id: 'p05', text: "Hey {name}! Let's make this cut sound incredible. 🎧" },
    { id: 'p06', text: "Back in the edit suite, {name}? Let's dial in the sound." },
    { id: 'p07', text: "Hey {name}, hope today's edit is flowing smoothly!" },
    { id: 'p08', text: "Welcome back, {name}! Need any sounds for this sequence?" },
    { id: 'p09', text: "Hey {name}! What kind of vibe are we building today?" },
    { id: 'p10', text: "Nice to see you again, {name}! Ready when you are." },
    { id: 'p11', text: "Hey {name}! Let's bring this scene to life. ✨" },
    { id: 'p12', text: "Hope you're having a productive session, {name}! 🚀" },
    { id: 'p13', text: "Hey {name}, got a big project on the timeline today?" },
    { id: 'p14', text: "Welcome back, {name} — let's make those transitions hit." },
    { id: 'p15', text: "Hey {name}! Just chilling here if you need a quick SFX." },
    { id: 'p16', text: "Good to have you back, {name}. Let's craft something clean." },
    { id: 'p17', text: "Hey {name}! Ready to level up today's audio?" },
    { id: 'p18', text: "What's up, {name}? Let's make some magic on the timeline." },
    { id: 'p19', text: "Hey {name}! Coffee's up, timeline's open — let's roll. ☕" },
    { id: 'p20', text: "Welcome back, {name}! I'm right here if you need sound ideas." },
    { id: 'p21', text: "Hey {name}, how's the cut coming along so far?" },
    { id: 'p22', text: "Glad you're back, {name}! Let's find the right texture for this edit." },
    { id: 'p23', text: "Hey {name}! Another great day to build something memorable." },
    { id: 'p24', text: "Back at it, {name}? Let's make this one feel cinematic. 🎬" }
  ];

  // 20 neutral greetings (used when no profile name is saved, or mixed in naturally)
  var NEUTRAL_GREETINGS = [
    { id: 'n01', text: "Hey! What are we creating today? 🎧" },
    { id: 'n02', text: "Back at it again? Let's make some magic!" },
    { id: 'n03', text: "Hope you're having a productive day! 🚀" },
    { id: 'n04', text: "Hey there! 👋 How's your editing going today?" },
    { id: 'n05', text: "Welcome back! Ready to create something awesome?" },
    { id: 'n06', text: "Timeline's open — let's make this cut hit hard." },
    { id: 'n07', text: "Got something exciting on the timeline today?" },
    { id: 'n08', text: "Good to see you! I'm here whenever you need a sound." },
    { id: 'n09', text: "Let's bring this edit to life with the right audio. ✨" },
    { id: 'n10', text: "Hey! What kind of mood are we building today?" },
    { id: 'n11', text: "Ready for a smooth editing session? Let's get into it." },
    { id: 'n12', text: "Welcome back to the suite! Need help finding a sound?" },
    { id: 'n13', text: "Quietly hanging out here if you need SFX ideas. 🎛️" },
    { id: 'n14', text: "Another day, another timeline. Let's make it crisp." },
    { id: 'n15', text: "Hey! Ready to dial in some killer transitions?" },
    { id: 'n16', text: "Good vibes only. What are we cutting today?" },
    { id: 'n17', text: "Welcome back! Let's find the exact sound your scene needs." },
    { id: 'n18', text: "Hope the render gods are kind to you today! 😄" },
    { id: 'n19', text: "Fresh session, fresh ideas — let's make it cinematic. 🎬" },
    { id: 'n20', text: "Hey there! Tap anytime if you want help hunting for sounds." }
  ];

  var GENERIC_NAMES = {
    user: true,
    guest: true,
    default: true,
    admin: true,
    profile: true,
    account: true,
    settings: true,
    'sfx composer': true,
    'sfx box': true,
    unknown: true,
    'n/a': true
  };

  var config = Object.assign({}, DEFAULT_CONFIG);
  var state = {
    popupEl: null,
    initTimer: null,
    dismissTimer: null,
    fadeTimer: null,
    retryTimer: null,
    retryCount: 0,
    shownInMemory: false,
    destroyed: false,
    cleanupFns: []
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

  function readState() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') return parsed;
      }
    } catch (e) {}
    return {};
  }

  function writeState(patch) {
    try {
      var cur = readState();
      var next = Object.assign({}, cur, patch);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      return next;
    } catch (e) {
      return patch || {};
    }
  }

  function sanitizeProfileName(raw) {
    if (!raw || typeof raw !== 'string') return '';
    var cleaned = raw.trim().replace(/\s+/g, ' ');
    if (!cleaned || cleaned.length < 2 || cleaned.length > 48) return '';
    // Reject obvious placeholder/repeated-char noise like "aaaaaaa" or emails
    if (cleaned.indexOf('@') !== -1) return '';
    if (/^(.)\1{3,}$/.test(cleaned)) return '';
    if (GENERIC_NAMES[cleaned.toLowerCase()]) return '';
    // Use first name for natural casual greetings
    var first = cleaned.split(' ')[0];
    if (!first || first.length < 2 || GENERIC_NAMES[first.toLowerCase()]) return '';
    if (!/^[A-Za-z\u00C0-\u024F0-9._'-]+$/.test(first)) return '';
    // Capitalize first letter if all-lowercase
    if (first === first.toLowerCase()) {
      first = first.charAt(0).toUpperCase() + first.slice(1);
    }
    return first;
  }

  function readNameFromSettingsFile() {
    var req = getNodeRequire();
    if (!req) return '';
    try {
      var fs = req('fs');
      var path = req('path');
      var os = req('os');
      var dirs = [];
      if (typeof process !== 'undefined' && process.env && process.env.APPDATA) {
        dirs.push(path.join(process.env.APPDATA, 'SFX Composer'));
        dirs.push(path.join(process.env.APPDATA, 'SFX Box'));
      }
      var home = os.homedir ? os.homedir() : '';
      if (home) {
        dirs.push(path.join(home, 'Library', 'Application Support', 'SFX Composer'));
        dirs.push(path.join(home, 'Library', 'Application Support', 'SFX Box'));
      }
      for (var i = 0; i < dirs.length; i++) {
        var file = path.join(dirs[i], 'settings.json');
        if (fs.existsSync(file)) {
          var raw = fs.readFileSync(file, 'utf8');
          var parsed = JSON.parse(raw);
          var data = parsed && parsed.data ? parsed.data : parsed;
          var candidate =
            (data && data.brand && data.brand.userName) ||
            (data && data.profile && data.profile.name) ||
            (data && data.userName) ||
            '';
          var valid = sanitizeProfileName(candidate);
          if (valid) return valid;
        }
      }
    } catch (e) {}
    return '';
  }

  function readNameFromLocalStorage() {
    try {
      var keys = ['sfx_user_profile', 'sfxBuddyProfile', 'sfx_activation_session'];
      for (var i = 0; i < keys.length; i++) {
        var raw = localStorage.getItem(keys[i]);
        if (!raw) continue;
        try {
          var obj = JSON.parse(raw);
          var candidate =
            (obj && (obj.userName || obj.displayName || obj.customer_name || obj.customerName || obj.name)) || '';
          var valid = sanitizeProfileName(candidate);
          if (valid) return valid;
        } catch (parseErr) {
          var plainValid = sanitizeProfileName(raw);
          if (plainValid) return plainValid;
        }
      }
    } catch (e) {}
    return '';
  }

  function readNameFromDom() {
    if (typeof document === 'undefined') return '';
    try {
      var selectors = ['.sfx-profile__name', '.sfx-profile [data-user-name]', '.sfx-profile'];
      for (var i = 0; i < selectors.length; i++) {
        var el = document.querySelector(selectors[i]);
        if (!el) continue;
        var raw = el.getAttribute && el.getAttribute('data-user-name')
          ? el.getAttribute('data-user-name')
          : (el.textContent || '');
        var valid = sanitizeProfileName(raw);
        if (valid) return valid;
      }
    } catch (e) {}
    return '';
  }

  function getProfileName() {
    return readNameFromSettingsFile() || readNameFromLocalStorage() || readNameFromDom() || '';
  }

  function isBuddyEnabled() {
    try {
      if (localStorage.getItem('sfxBuddyFloating') === 'false') return false;
      if (localStorage.getItem('sfxBuddyEnabled') === 'false') return false;
      if (localStorage.getItem('sfxBuddyMode') === 'hidden') return false;
      var raw = localStorage.getItem('sfxBuddyPreferences.v2');
      if (raw) {
        var p = JSON.parse(raw);
        if (p.assistantEnabled === false || p.floatingEnabled === false || p.displayMode === 'hidden') {
          return false;
        }
      }
      if (typeof window !== 'undefined' && window.__sfxBuddy && typeof window.__sfxBuddy.isAssistantEnabled === 'function') {
        if (!window.__sfxBuddy.isAssistantEnabled()) return false;
      }
    } catch (e) {}
    return true;
  }

  function isElementVisible(el) {
    if (!el) return false;
    if (el.hidden || el.getAttribute('aria-hidden') === 'true') return false;
    if (el.classList && (el.classList.contains('is-hidden') || el.classList.contains('is-disabled'))) return false;
    if (el.style && (el.style.display === 'none' || el.style.visibility === 'hidden' || el.style.opacity === '0')) {
      return false;
    }
    try {
      if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
        var cs = window.getComputedStyle(el);
        if (cs && (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0')) return false;
      }
    } catch (e) {}
    return true;
  }

  function isBlockingModalOpen() {
    if (typeof document === 'undefined') return false;
    var modalIds = [
      'sfx-welcome-overlay',
      'sfx-license-overlay',
      'sfx-nc-backdrop',
      'sfx-ws-backdrop',
      'sfx-update-modal',
      'sfx-boot-error'
    ];
    for (var i = 0; i < modalIds.length; i++) {
      var m = document.getElementById(modalIds[i]);
      if (m && isElementVisible(m)) return true;
    }
    // Don't pop up if SFX Buddy chat itself is already open
    var buddyPanel = document.getElementById('sfx-buddy-panel');
    if (buddyPanel && buddyPanel.classList && buddyPanel.classList.contains('is-open')) {
      return true;
    }
    if (typeof window !== 'undefined' && window.__sfxBuddy && typeof window.__sfxBuddy.isOpen === 'function') {
      try {
        if (window.__sfxBuddy.isOpen()) return true;
      } catch (e) {}
    }
    try {
      var dialogs = document.querySelectorAll('[role="dialog"], .sfx-modal.is-open');
      for (var d = 0; d < dialogs.length; d++) {
        if (isElementVisible(dialogs[d])) return true;
      }
    } catch (e) {}
    return false;
  }

  function pickGreeting(name, lastId) {
    var hasName = !!name;
    var i18n = typeof window !== 'undefined' ? window.__sfxI18n : null;
    var activeLocale = i18n && typeof i18n.getLocale === 'function' ? i18n.getLocale() : 'en';

    if (i18n && activeLocale && activeLocale !== 'en') {
      var pKeys = ['p01', 'p02', 'p03', 'p04', 'p05', 'p06'];
      var nKeys = ['n01', 'n02', 'n03', 'n04', 'n05', 'n06'];
      var usePersonal = hasName && Math.random() < 0.75;
      var keys = usePersonal ? pKeys : nKeys;
      var filtered = keys.filter(function (k) { return k !== lastId; });
      if (!filtered.length) filtered = keys;
      var chosenKey = filtered[Math.floor(Math.random() * filtered.length)];
      var localizedText = i18n.t('greetings.' + chosenKey, hasName ? { name: name } : undefined);
      if (localizedText && localizedText !== 'greetings.' + chosenKey) {
        return { id: chosenKey, text: localizedText, personalized: usePersonal };
      }
    }

    // When name is known, use personalized pool (~75%) mixed with neutral pool (~25%)
    // so greetings stay warm and never feel robotic.
    var pool = hasName
      ? (Math.random() < 0.75 ? PERSONALIZED_GREETINGS : NEUTRAL_GREETINGS)
      : NEUTRAL_GREETINGS;

    var candidates = pool.filter(function (g) { return g.id !== lastId; });
    if (!candidates.length) candidates = pool;

    var chosen = candidates[Math.floor(Math.random() * candidates.length)];
    var text = hasName ? chosen.text.replace(/\{name\}/g, name) : chosen.text;
    return { id: chosen.id, text: text, personalized: hasName && chosen.id.charAt(0) === 'p' };
  }

  function canShowNow(force) {
    if (state.destroyed) return false;
    if (!isBuddyEnabled()) return false;
    if (state.popupEl) return false;
    if (isBlockingModalOpen()) return false;
    if (force) return true;

    if (state.shownInMemory) return false;
    try {
      if (typeof sessionStorage !== 'undefined' && sessionStorage.getItem(SESSION_KEY) === '1') {
        return false;
      }
    } catch (e) {}

    var saved = readState();
    var cooldown = typeof saved.cooldownMs === 'number' && saved.cooldownMs >= 0
      ? saved.cooldownMs
      : config.cooldownMs;
    var now = Date.now();
    if (saved.lastShownAt && (now - saved.lastShownAt) < cooldown) {
      return false;
    }
    if (saved.lastDismissedAt && (now - saved.lastDismissedAt) < cooldown) {
      return false;
    }
    return true;
  }

  function positionNearLauncher(popup) {
    if (typeof document === 'undefined' || !popup) return;
    var launcher = document.getElementById(LAUNCHER_ID);
    var rightPx = 16;
    var bottomPx = 70;
    if (launcher && typeof window !== 'undefined') {
      try {
        var cs = window.getComputedStyle ? window.getComputedStyle(launcher) : null;
        var parsedRight = cs && cs.right ? parseInt(cs.right, 10) : NaN;
        var parsedBottom = cs && cs.bottom ? parseInt(cs.bottom, 10) : NaN;
        if (!isNaN(parsedRight)) rightPx = Math.max(12, Math.min(parsedRight, Math.max(12, (window.innerWidth || 800) - 290)));
        if (!isNaN(parsedBottom)) bottomPx = Math.max(54, Math.min(parsedBottom + 48, Math.max(54, (window.innerHeight || 600) - 110)));
      } catch (e) {}
    }
    popup.style.right = rightPx + 'px';
    popup.style.bottom = bottomPx + 'px';
  }

  function clearDismissTimers() {
    if (state.dismissTimer) {
      clearTimeout(state.dismissTimer);
      state.dismissTimer = null;
    }
    if (state.fadeTimer) {
      clearTimeout(state.fadeTimer);
      state.fadeTimer = null;
    }
  }

  function scheduleAutoDismiss(ms) {
    clearDismissTimers();
    var duration = typeof ms === 'number' && ms > 0 ? ms : config.autoDismissMs;
    state.dismissTimer = setTimeout(function () {
      dismiss(false);
    }, duration);
  }

  function dismiss(manual) {
    clearDismissTimers();
    if (manual) {
      writeState({ lastDismissedAt: Date.now() });
    }
    var el = state.popupEl;
    if (!el) return;
    state.popupEl = null;
    if (el.classList) {
      el.classList.remove('is-visible');
      el.classList.add('is-leaving');
    }
    state.fadeTimer = setTimeout(function () {
      state.fadeTimer = null;
      try {
        if (el.parentNode) el.parentNode.removeChild(el);
      } catch (e) {}
    }, 200);
  }

  function show(options) {
    var opts = options || {};
    var force = !!opts.force;
    if (typeof document === 'undefined' || !document.body) return null;

    // Prevent duplicate popups at all costs
    var existing = document.getElementById(POPUP_ID);
    if (existing) {
      if (!force) return null;
      try { existing.parentNode && existing.parentNode.removeChild(existing); } catch (e) {}
      state.popupEl = null;
    }

    if (!canShowNow(force)) return null;

    var saved = readState();
    var name = typeof opts.name === 'string' ? sanitizeProfileName(opts.name) : getProfileName();
    var greeting = pickGreeting(name, saved.lastId || null);

    var popup = document.createElement('div');
    popup.id = POPUP_ID;
    popup.className = 'sfx-buddy-greeting';
    popup.setAttribute('role', 'status');
    popup.setAttribute('aria-live', 'polite');

    var avatar = document.createElement('img');
    avatar.className = 'sfx-buddy-greeting__avatar';
    avatar.src = './assets/mark-128.png';
    avatar.alt = 'SFX Buddy';

    var bodyWrap = document.createElement('div');
    bodyWrap.className = 'sfx-buddy-greeting__body';

    var label = document.createElement('div');
    label.className = 'sfx-buddy-greeting__label';
    label.textContent = 'SFX Buddy';

    var msg = document.createElement('div');
    msg.className = 'sfx-buddy-greeting__text';
    msg.textContent = greeting.text;

    bodyWrap.appendChild(label);
    bodyWrap.appendChild(msg);

    var closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'sfx-buddy-greeting__close';
    closeBtn.setAttribute('aria-label', 'Dismiss greeting');
    closeBtn.title = 'Dismiss';
    closeBtn.innerHTML = '&times;';
    closeBtn.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      dismiss(true);
    });

    popup.appendChild(avatar);
    popup.appendChild(bodyWrap);
    popup.appendChild(closeBtn);

    // Clicking the greeting opens the existing SFX Buddy chat cleanly
    popup.addEventListener('click', function (e) {
      if (e && e.target === closeBtn) return;
      dismiss(false);
      if (typeof window !== 'undefined' && window.__sfxBuddy && typeof window.__sfxBuddy.open === 'function') {
        try { window.__sfxBuddy.open(); } catch (err) {}
      }
    });

    // Pause auto-dismiss on hover; resume briefly on mouseleave
    popup.addEventListener('mouseenter', function () {
      clearDismissTimers();
    });
    popup.addEventListener('mouseleave', function () {
      if (state.popupEl === popup) {
        scheduleAutoDismiss(config.hoverResumeMs);
      }
    });

    positionNearLauncher(popup);
    document.body.appendChild(popup);
    state.popupEl = popup;
    state.shownInMemory = true;

    try {
      if (typeof sessionStorage !== 'undefined') sessionStorage.setItem(SESSION_KEY, '1');
    } catch (e) {}

    writeState({
      lastId: greeting.id,
      lastShownAt: Date.now()
    });

    // Trigger CSS entrance transition on next frame
    var triggerIn = function () {
      if (state.popupEl === popup && popup.classList) {
        popup.classList.add('is-visible');
      }
    };
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(triggerIn);
    } else {
      setTimeout(triggerIn, 16);
    }

    scheduleAutoDismiss(opts.autoDismissMs || config.autoDismissMs);
    return greeting;
  }

  function attemptStartupGreeting() {
    if (state.destroyed || state.shownInMemory) return;
    if (!isBuddyEnabled()) return;

    var launcher = typeof document !== 'undefined' ? document.getElementById(LAUNCHER_ID) : null;
    if (!launcher || isBlockingModalOpen()) {
      if (state.retryCount < config.maxModalRetries) {
        state.retryCount++;
        state.retryTimer = setTimeout(attemptStartupGreeting, config.modalRetryMs);
      }
      return;
    }

    show({ force: false });
  }

  function onBuddyModeChanged(e) {
    if (e && e.detail && e.detail.enabled === false) {
      dismiss(false);
    }
  }

  function onLauncherClick(e) {
    if (state.popupEl && e && e.target && e.target.closest && e.target.closest('#' + LAUNCHER_ID)) {
      dismiss(false);
    }
  }

  function destroy() {
    state.destroyed = true;
    clearDismissTimers();
    if (state.initTimer) { clearTimeout(state.initTimer); state.initTimer = null; }
    if (state.retryTimer) { clearTimeout(state.retryTimer); state.retryTimer = null; }
    if (state.popupEl) {
      try { state.popupEl.parentNode && state.popupEl.parentNode.removeChild(state.popupEl); } catch (e) {}
      state.popupEl = null;
    }
    for (var i = 0; i < state.cleanupFns.length; i++) {
      try { state.cleanupFns[i](); } catch (e) {}
    }
    state.cleanupFns = [];
  }

  function init() {
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('sfx-buddy-mode-changed', onBuddyModeChanged);
      window.addEventListener('pagehide', destroy);
      window.addEventListener('beforeunload', destroy);
      state.cleanupFns.push(function () {
        window.removeEventListener('sfx-buddy-mode-changed', onBuddyModeChanged);
        window.removeEventListener('pagehide', destroy);
        window.removeEventListener('beforeunload', destroy);
      });
    }
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('click', onLauncherClick, true);
      state.cleanupFns.push(function () {
        document.removeEventListener('click', onLauncherClick, true);
      });
    }

    state.initTimer = setTimeout(attemptStartupGreeting, config.initialDelayMs);
  }

  var api = {
    show: show,
    dismiss: dismiss,
    getProfileName: getProfileName,
    pickGreeting: pickGreeting,
    setCooldown: function (ms) {
      if (typeof ms === 'number' && ms >= 0) {
        config.cooldownMs = ms;
        writeState({ cooldownMs: ms });
      }
    },
    getConfig: function () { return Object.assign({}, config); },
    getPools: function () {
      return {
        personalizedCount: PERSONALIZED_GREETINGS.length,
        neutralCount: NEUTRAL_GREETINGS.length,
        totalCount: PERSONALIZED_GREETINGS.length + NEUTRAL_GREETINGS.length
      };
    },
    destroy: destroy
  };

  if (typeof window !== 'undefined') {
    window.__sfxBuddyGreetings = api;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', init);
    } else {
      init();
    }
  }
})(typeof window !== 'undefined' ? window : this);
