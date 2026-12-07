/*!
 * SFX Composer Pro — Top Navigation & Header Menu
 * Copyright (c) 2026 SFX Composer. All rights reserved.
 * Official Website: https://sfxcomposer.in/
 */
/*
  SFX Composer — header menu.

  Puts tool buttons (Browser, AI SFX, Analytics, Scene AI) in the panel's top bar,
  right beside the "SFX Composer" title, instead of floating at the bottom.
  The tools themselves are unchanged; this only decides where their buttons are
  and where their panels open (below the top bar).

  The top bar belongs to the main app, which may re-render it. A
  MutationObserver puts the menu back if that happens. If the top bar can't be
  found at all, nothing here activates and the original floating buttons stay.
*/
(function () {
  'use strict';

  var ICON = {
    globe:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/></svg>',
    sparkle:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3z"/><path d="M19 3l.6 1.7L21 5.3l-1.4.6L19 7.6l-.6-1.7L17 5.3l1.4-.6L19 3z"/></svg>',
    chart:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19V5M4 19h16M8 17V9M12 17v-6M16 17v-3"/></svg>',
    film:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 4v16M17 4v16M3 12h18"/></svg>',
    wave:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M3 12h2l2-6 3 12 3-9 2 3h6"/></svg>',
    music:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>',
    cloudDownload:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242M12 12v9M8 17l4 4 4-4"/></svg>',
    presets:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M9 21V9"/><path d="M13 13h4M13 17h2"/></svg>',
    buddy:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="6" width="16" height="12" rx="3"/><circle cx="9" cy="11" r="1.5" fill="currentColor"/><circle cx="15" cy="11" r="1.5" fill="currentColor"/><path d="M10 15h4M12 2v4M2 12h2M20 12h2"/></svg>'
  };

  // Feature Flags configuration
  // Controls future feature rollouts. Scene AI implementation is preserved for future release.
  var FEATURE_FLAGS = Object.assign({
    sceneAI: false // Temporarily hidden; will launch in a future product update
  }, (typeof window !== 'undefined' && window.__sfxFeatures) ? window.__sfxFeatures : {});

  var TOOLS = [
    { id: 'browser', label: 'Browser', icon: ICON.globe, title: 'Built-in browser, downloads and import', api: function () { return window.__sfxBrowserTab ? { isOpen: window.__sfxBrowserTab.isOpen, setOpen: function (v) { v ? window.__sfxBrowserTab.open() : window.__sfxBrowserTab.close(); } } : null; } },
    { id: 'ai', label: 'AI SFX', icon: ICON.sparkle, title: 'AI SFX Assistant (local AI)', api: function () { return window.__sfxAiAssistant || null; } },
    { id: 'downloader', label: 'Downloader', icon: ICON.cloudDownload, title: 'Online Downloader — Media & Audio download manager', api: function () { return window.__sfxDownloader || null; } },
    { id: 'presets', label: 'Presets', icon: ICON.presets, title: 'SFX Preset Library — Save, export, and restore SFX arrangements', api: function () { return window.__sfxPresetManager || null; } },
    { id: 'bgm', label: 'BGM Flow', icon: ICON.music, title: 'Background music start and end transitions', api: function () { return window.__sfxBgmFlow || null; } },
    { id: 'analytics', label: 'Analytics', icon: ICON.chart, title: 'Usage analytics (local only)', api: function () { return window.__sfxAnalytics || null; } },
    { id: 'scene', label: 'Scene AI', icon: ICON.film, title: 'Local Scene Sound Designer', featureFlag: 'sceneAI', api: function () { return window.__sfxSceneDesigner || null; } },
    { id: 'audio', label: 'Audio Tools', icon: ICON.wave, title: 'Trim, fade, normalize, volume (non-destructive)', api: function () { return window.__sfxAudioTools || null; } }
  ];

  var menu = null;
  var utilsGroup = null;
  var buttons = {};

  function build() {
    menu = document.createElement('div');
    menu.id = 'sfx-header-menu';
    menu.setAttribute('role', 'toolbar');
    menu.setAttribute('aria-label', 'SFX Composer tools');

    TOOLS.forEach(function (tool) {
      if (tool.featureFlag && !FEATURE_FLAGS[tool.featureFlag]) {
        return; // Temporarily omitted from navigation
      }
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'sfx-hm__btn';
      b.title = tool.title;
      b.setAttribute('aria-pressed', 'false');
      b.setAttribute('data-tool', tool.id);
      var i18n = typeof window !== 'undefined' ? window.__sfxI18n : null;
      var locLabel = i18n ? i18n.t('nav.' + tool.id) : tool.label;
      var locTooltip = i18n ? i18n.t('nav.tooltip.' + tool.id) : tool.title;
      b.innerHTML = tool.icon + '<span class="sfx-hm__label" data-i18n="nav.' + tool.id + '"></span>';
      b.lastChild.textContent = locLabel !== ('nav.' + tool.id) ? locLabel : tool.label;
      b.title = (locLabel !== ('nav.' + tool.id) ? locLabel : tool.label) + ' — ' + (locTooltip !== ('nav.tooltip.' + tool.id) ? locTooltip : tool.title);
      b.addEventListener('click', function (event) {
        event.stopPropagation();
        activate(tool.id);
      });
      buttons[tool.id] = b;
      menu.appendChild(b);
    });

    // Separate Right-Side Utility Group (beside user profile)
    utilsGroup = document.createElement('div');
    utilsGroup.id = 'sfx-hm-right-utils';
    utilsGroup.className = 'sfx-hm__utils';

    // Notification Center & Plugin Updates button
    var annBtn = document.createElement('button');
    annBtn.type = 'button';
    annBtn.id = 'sfx-hm-ann-btn';
    annBtn.className = 'sfx-hm__util-btn';
    annBtn.title = 'Notification Center & Plugin Updates';
    annBtn.setAttribute('aria-label', 'Notification Center');
    annBtn.innerHTML =
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>' +
      '<span id="sfx-hm-ann-badge" class="sfx-hm__unread-dot" style="display:none;">0</span>';
    annBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      if (window.__sfxNotificationCenter) window.__sfxNotificationCenter.toggleModal();
      else if (window.__sfxAnnouncements) window.__sfxAnnouncements.openModal();
    });
    utilsGroup.appendChild(annBtn);

    // Workspace Settings button
    var wsBtn = document.createElement('button');
    wsBtn.type = 'button';
    wsBtn.id = 'sfx-hm-ws-btn';
    wsBtn.className = 'sfx-hm__util-btn';
    wsBtn.title = 'Workspace Settings (Display Mode, Visible Tabs, Auto Save)';
    wsBtn.innerHTML =
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/></svg>';
    wsBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      if (window.__sfxWorkspaceSettings) window.__sfxWorkspaceSettings.openModal();
    });
    utilsGroup.appendChild(wsBtn);
  }

  var MODULE_SCRIPTS = {
    browser: ['./browser-companion-client.js', './browser-tab.js', './browser-downloads.js', './browser-view.js'],
    ai: ['./ai-providers.js', './ai-assistant.js'],
    downloader: ['./online-downloader.js'],
    presets: ['./sfx-preset-manager.js'],
    bgm: ['./bgm-flow.js'],
    analytics: ['./analytics.js'],
    scene: ['./timeline-control.js', './scene-designer.js'],
    audio: ['./audio-context-manager.js', './ai-enhance-service.js', './essential-sound.js', './fluid-waveform.js', './audio-tools.js']
  };

  var loadedScripts = Object.create(null);
  var loadingModules = Object.create(null);

  function loadScriptOnce(src) {
    if (loadedScripts[src]) return loadedScripts[src];
    loadedScripts[src] = new Promise(function (resolve, reject) {
      if (typeof document === 'undefined' || !document.head) {
        resolve();
        return;
      }
      var s = document.createElement('script');
      s.src = src;
      s.async = false;
      s.onload = function () { resolve(); };
      s.onerror = function () { reject(new Error('Failed to load module script: ' + src)); };
      document.head.appendChild(s);
    });
    return loadedScripts[src];
  }

  function ensureToolLoaded(id) {
    var list = MODULE_SCRIPTS[id];
    if (!list || !list.length) return Promise.resolve();
    if (loadingModules[id]) return loadingModules[id];
    loadingModules[id] = Promise.all(list.map(function (src) {
      return loadScriptOnce(src);
    }));
    return loadingModules[id];
  }

  function preloadModulesIdle() {
    var ids = TOOLS.filter(function (t) {
      return !(t.featureFlag && !FEATURE_FLAGS[t.featureFlag]) && MODULE_SCRIPTS[t.id];
    }).map(function (t) { return t.id; });
    var idx = 0;
    function step() {
      if (idx >= ids.length) return;
      var id = ids[idx++];
      ensureToolLoaded(id).catch(function () {});
      if (idx < ids.length) {
        if (typeof requestIdleCallback === 'function') {
          requestIdleCallback(step, { timeout: 250 });
        } else {
          setTimeout(step, 40);
        }
      }
    }
    if (typeof requestIdleCallback === 'function') {
      requestIdleCallback(step, { timeout: 300 });
    } else {
      setTimeout(step, 120);
    }
  }

  if (typeof window !== 'undefined') {
    window.__sfxModuleLoader = {
      loadTool: ensureToolLoaded,
      getModuleScripts: function () { return Object.assign({}, MODULE_SCRIPTS); },
      getLoadedScripts: function () { return Object.keys(loadedScripts); }
    };
  }

  function activate(id) {
    var target = null;
    TOOLS.forEach(function (tool) {
      if (tool.id === id) target = tool.api();
    });
    if (!target) {
      if (MODULE_SCRIPTS[id]) {
        ensureToolLoaded(id).then(function () {
          var loadedTarget = null;
          TOOLS.forEach(function (tool) {
            if (tool.id === id) loadedTarget = tool.api();
          });
          if (loadedTarget && typeof loadedTarget.setOpen === 'function') {
            activate(id);
          }
        }).catch(function () {});
        return;
      }
      // If module is still loading, retry after short wait
      setTimeout(function () {
        TOOLS.forEach(function (tool) {
          if (tool.id === id) target = tool.api();
        });
        if (target && typeof target.setOpen === 'function') {
          activate(id);
        }
      }, 150);
      return;
    }
    var opening = typeof target.isOpen === 'function' ? !target.isOpen() : true;
    // Release active audio preview when switching tabs
    if (window.__sfxAnalytics && typeof window.__sfxAnalytics.stopPreview === 'function') {
      try { window.__sfxAnalytics.stopPreview(); } catch (eStop) {}
    }
    // Close Settings overlay if open, so the newly selected tool is immediately visible
    var curSettings = document.querySelector('.sfx-settings');
    if (curSettings) {
      var doneBtn = curSettings.querySelector('.sfx-settings__bar .sfx-button');
      if (doneBtn) {
        try { doneBtn.click(); } catch (err) {}
      }
    }
    // Open the target tool FIRST (when opening) so the underlying SFX Library
    // is never exposed between closing the previous tool and opening the new one.
    if (opening && typeof document !== 'undefined' && document.documentElement) {
      document.documentElement.classList.add('sfx-has-tool-open');
    }
    if (opening && typeof target.setOpen === 'function') {
      target.setOpen(true);
    }
    // Now close any other open tools.
    TOOLS.forEach(function (tool) {
      if (tool.id === id) return;
      var other = tool.api();
      if (other && typeof other.setOpen === 'function' && typeof other.isOpen === 'function' && other.isOpen()) {
        try { other.setOpen(false); } catch (e) {}
      }
    });
    if (!opening && typeof target.setOpen === 'function') {
      target.setOpen(false);
    }
    refresh();
  }

  function refresh() {
    var ws = window.__sfxWorkspaceSettings ? window.__sfxWorkspaceSettings.getSettings() : null;
    if (menu && ws) {
      menu.classList.toggle('sfx-hm--icons', !!ws.compactNav);
    }
    var anyOpen = false;
    TOOLS.forEach(function (tool) {
      var api = tool.api();
      var open = !!(api && typeof api.isOpen === 'function' && api.isOpen());
      if (open) anyOpen = true;
      var btn = buttons[tool.id];
      if (!btn) return;
      if (ws && ws.visibleTabs && Object.prototype.hasOwnProperty.call(ws.visibleTabs, tool.id)) {
        btn.style.display = ws.visibleTabs[tool.id] === false ? 'none' : '';
      }
      btn.setAttribute('aria-pressed', open ? 'true' : 'false');
      // Keep buttons fully responsive and at 100% opacity
      btn.disabled = false;
      if (open) {
        btn.classList.add('is-active');
      } else {
        btn.classList.remove('is-active');
      }
    });
    if (typeof document !== 'undefined' && document.documentElement) {
      document.documentElement.classList.toggle('sfx-has-tool-open', anyOpen);
    }
  }

  var lastMeasuredBottom = -1;
  function measure(header) {
    var r = header.getBoundingClientRect();
    var scale = (typeof document !== 'undefined' && document.documentElement && document.documentElement.classList && document.documentElement.classList.contains('sfx-display-laptop')) ? 0.82 : 1;
    var bottom = Math.round(r.bottom / scale);
    if (bottom === lastMeasuredBottom) return;
    lastMeasuredBottom = bottom;
    var root = document.documentElement.style;
    root.setProperty('--sfx-hm-bottom', bottom + 'px');
    root.setProperty('--sfx-hm-top', (bottom + 6) + 'px');
  }

  function attach() {
    var header = document.querySelector('.sfx-shell__header');
    var title = header && header.querySelector('.sfx-shell__title');
    if (!header || !title) {
      document.documentElement.classList.remove('sfx-has-header-menu');
      return false;
    }
    if (!menu) build();
    if (menu.previousElementSibling !== title || menu.parentNode !== header) {
      title.insertAdjacentElement('afterend', menu);
    }
    if (utilsGroup) {
      var profile = header.querySelector('.sfx-profile');
      if (profile) {
        if (utilsGroup.nextElementSibling !== profile || utilsGroup.parentNode !== header) {
          header.insertBefore(utilsGroup, profile);
        }
      } else if (utilsGroup.parentNode !== header) {
        header.appendChild(utilsGroup);
      }
    }
    document.documentElement.classList.add('sfx-has-header-menu');
    measure(header);
    refresh();
    return true;
  }

  function start() {
    var tries = 0;
    (function wait() {
      if (attach()) {
        // The app can re-render its header; observe #root (direct children) instead of document.body subtree.
        var pending = false;
        var rootNode = document.getElementById('root') || document.body;
        new MutationObserver(function () {
          if (pending) return;
          pending = true;
          var raf = typeof requestAnimationFrame === 'function' ? requestAnimationFrame : function (cb) { return setTimeout(cb, 50); };
          raf(function () {
            pending = false;
            var h = document.querySelector('.sfx-shell__header');
            if (!h || !menu || menu.parentNode !== h) attach();
          });
        }).observe(rootNode, { childList: true });
        window.addEventListener('resize', attach);
        window.addEventListener('sfx-license-changed', refresh);
        window.addEventListener('sfx-ai-assistant-ready', refresh);
        window.addEventListener('sfx-browser-tab-ready', refresh);
        window.addEventListener('sfx-bgm-flow-ready', refresh);
        window.addEventListener('sfx-scene-designer-ready', refresh);
        window.addEventListener('sfx-audio-tools-ready', refresh);
        window.addEventListener('sfx-buddy-ready', refresh);
        window.addEventListener('sfx-preset-manager-ready', refresh);
        window.addEventListener('sfx-downloader-ready', refresh);
        if (window.__sfxWorkspaceSettings && typeof window.__sfxWorkspaceSettings.subscribe === 'function') {
          window.__sfxWorkspaceSettings.subscribe(refresh);
        }
        if (window.__sfxAnnouncements && typeof window.__sfxAnnouncements.fetchAnnouncements === 'function') {
          setTimeout(function () { window.__sfxAnnouncements.fetchAnnouncements(false).catch(function () {}); }, 1500);
        }
        // Keep lazy tool modules strictly on-demand via ensureToolLoaded(id) to avoid startup CPU/RAM spikes.
        document.addEventListener('click', function (e) {
          var t = e && e.target;
          if (t && t.closest && t.closest('button') && !(menu && menu.contains && menu.contains(t))) {
            setTimeout(refresh, 0);
          }
        });
        document.addEventListener('keydown', function (e) {
          if (e && e.key === 'Escape') {
            setTimeout(refresh, 0);
          }
        });
        refresh();
        return;
      }
      tries += 1;
      if (tries < 100) setTimeout(wait, 150); // ~15 s, then leave the floating buttons alone
    })();
  }

  // ── Global Application-Level Settings Controller ──
  function isSettingsOpen() {
    return !!(typeof document !== 'undefined' && document.querySelector('.sfx-settings'));
  }

  function openSettings() {
    if (!isSettingsOpen()) {
      var profBtn = document.querySelector('.sfx-profile');
      if (profBtn) profBtn.click();
    }
  }

  function closeSettings() {
    var curSettings = document.querySelector('.sfx-settings');
    if (curSettings) {
      var doneBtn = curSettings.querySelector('.sfx-settings__bar .sfx-button');
      if (doneBtn) {
        try { doneBtn.click(); } catch (err) {}
      }
    }
  }

  function toggleSettings() {
    if (isSettingsOpen()) closeSettings();
    else openSettings();
  }

  // Profile button toggle: if Settings is already open, clicking Profile toggles it closed
  if (typeof document !== 'undefined') {
    document.addEventListener('click', function (e) {
      var prof = e.target && e.target.closest && e.target.closest('.sfx-profile');
      if (prof) {
        if (isSettingsOpen()) {
          e.preventDefault();
          e.stopPropagation();
          closeSettings();
        }
      }
    }, true);

    // Escape key closes Settings overlay and returns to active tool
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && isSettingsOpen()) {
        e.preventDefault();
        e.stopPropagation();
        closeSettings();
      }
    }, true);

    // Observe Settings view opening/closing on #root (avoid document.body subtree:true)
    if (typeof MutationObserver !== 'undefined') {
      var settingsRafPending = false;
      var syncSettingsState = function () {
        settingsRafPending = false;
        var open = isSettingsOpen();
        var profBtn = document.querySelector('.sfx-profile');
        if (open) {
          if (document.documentElement) document.documentElement.classList.add('sfx-has-settings-open');
          if (profBtn) {
            profBtn.classList.add('is-active');
            profBtn.setAttribute('aria-expanded', 'true');
          }
        } else {
          if (document.documentElement) document.documentElement.classList.remove('sfx-has-settings-open');
          if (profBtn) {
            profBtn.classList.remove('is-active');
            profBtn.setAttribute('aria-expanded', 'false');
          }
        }
      };
      var settingsObserver = new MutationObserver(function () {
        if (settingsRafPending) return;
        settingsRafPending = true;
        var raf = typeof requestAnimationFrame === 'function' ? requestAnimationFrame : function (cb) { return setTimeout(cb, 16); };
        raf(syncSettingsState);
      });
      var attachSettingsObs = function () {
        var target = document.getElementById('root') || document.body;
        if (target) settingsObserver.observe(target, { childList: true });
      };
      if (document.body) {
        attachSettingsObs();
      } else {
        document.addEventListener('DOMContentLoaded', attachSettingsObs);
      }
    }
  }

  window.__sfxSettings = {
    isOpen: isSettingsOpen,
    open: openSettings,
    close: closeSettings,
    toggle: toggleSettings
  };

  window.__sfxHeaderMenu = {
    refresh: refresh,
    activate: activate,
    getFeatureFlags: function () {
      return Object.assign({}, FEATURE_FLAGS);
    },
    setFeatureFlag: function (name, enabled) {
      FEATURE_FLAGS[name] = !!enabled;
      if (menu && menu.parentNode) {
        menu.remove();
        menu = null;
        buttons = {};
        attach();
      }
    }
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
