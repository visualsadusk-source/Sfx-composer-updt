/*!
 * SFX Composer — Proprietary Adobe CEP Plugin (workspace-settings.js)
 * Original Owner: SFX Composer | Official Domain: https://sfxcomposer.in/
 * Copyright (c) 2026 SFX Composer. All Rights Reserved.
 * Proprietary software. Preserve original ownership attribution.
 */
/* SFX Composer — Workspace Settings, Display Mode, Visible Tabs, Auto Save & Message from Creator */
(function (global) {
  'use strict';

  var STORAGE_KEY = 'sfx_workspace_settings.v1';
  var READS_KEY = 'sfx_announcement_reads.v1';
  var DISMISSED_KEY = 'sfx_announcement_dismissed.v1';
  var DEVICE_KEY = 'sfx_device_id.v1';

  var ALL_TABS = [
    { id: 'browser', label: 'Browser' },
    { id: 'ai', label: 'AI SFX' },
    { id: 'downloader', label: 'Downloader' },
    { id: 'presets', label: 'Presets' },
    { id: 'bgm', label: 'BGM Flow' },
    { id: 'analytics', label: 'Analytics' },
    { id: 'audio', label: 'Audio Tools' }
  ];

  function defaultSettings() {
    var vis = {};
    ALL_TABS.forEach(function (t) { vis[t.id] = true; });
    return {
      displayMode: 'pc', // 'pc' | 'laptop'
      compactNav: true,
      visibleTabs: vis,
      updatedAt: 0
    };
  }

  function loadSettings() {
    var def = defaultSettings();
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return def;
      var parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return def;
      var vis = Object.assign({}, def.visibleTabs, parsed.visibleTabs || {});
      return {
        displayMode: parsed.displayMode === 'laptop' ? 'laptop' : 'pc',
        compactNav: parsed.compactNav !== false,
        visibleTabs: vis,
        updatedAt: Number(parsed.updatedAt) || 0
      };
    } catch (e) {
      return def;
    }
  }

  var settings = loadSettings();
  var saveState = 'saved'; // 'idle' | 'saving' | 'saved' | 'error'
  var saveError = '';
  var saveTimer = null;
  var lastSavedJson = JSON.stringify(settings);
  var listeners = [];

  function notify() {
    listeners.slice(0).forEach(function (fn) {
      try { fn(getSettings(), { status: saveState, error: saveError }); } catch (e) {}
    });
    updateSavePillUi();
  }

  function applyDisplayMode(mode) {
    if (typeof document === 'undefined' || !document.documentElement) return;
    var isLaptop = (mode === 'laptop');
    document.documentElement.classList.toggle('sfx-display-laptop', isLaptop);
    document.documentElement.setAttribute('data-sfx-display-mode', isLaptop ? 'laptop' : 'pc');
    syncDisplayModeButtons();
    if (typeof window !== 'undefined') {
      try {
        if (window.__sfxHeaderMenu && typeof window.__sfxHeaderMenu.refresh === 'function') {
          window.__sfxHeaderMenu.refresh();
        }
        if (typeof window.dispatchEvent === 'function' && typeof Event === 'function') {
          window.dispatchEvent(new Event('resize'));
        }
      } catch (e) {}
    }
  }

  function syncDisplayModeButtons() {
    if (typeof document === 'undefined' || typeof document.querySelectorAll !== 'function') return;
    var activeMode = settings.displayMode === 'laptop' ? 'laptop' : 'pc';
    document.querySelectorAll('[data-sfx-display-btn]').forEach(function (btn) {
      btn.classList.toggle('is-active', btn.getAttribute('data-sfx-display-btn') === activeMode);
    });
  }

  function buildDisplayModeSectionHtml() {
    return (
      '<div class="sfx-ws-sec-title">Display Mode</div>' +
      '<div class="sfx-ws-mode-grid">' +
      '  <button type="button" class="sfx-ws-mode-btn ' + (settings.displayMode === 'pc' ? 'is-active' : '') + '" data-mode="pc" data-sfx-display-btn="pc"><strong>PC Mode (100%)</strong><span>Default interface size &amp; spacing</span></button>' +
      '  <button type="button" class="sfx-ws-mode-btn ' + (settings.displayMode === 'laptop' ? 'is-active' : '') + '" data-mode="laptop" data-sfx-display-btn="laptop"><strong>Laptop Mode (82%)</strong><span>Compact global UI scale for laptop displays</span></button>' +
      '</div>'
    );
  }

  function wireDisplayModeButtons(rootEl) {
    if (!rootEl) return;
    rootEl.querySelectorAll('[data-mode]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        setDisplayMode(btn.getAttribute('data-mode'));
        syncDisplayModeButtons();
      });
    });
  }

  function buildLanguageSectionHtml() {
    var i18n = global.__sfxI18n;
    var locales = i18n && typeof i18n.getSupportedLocales === 'function'
      ? i18n.getSupportedLocales()
      : [{ code: 'en', nativeName: 'English', englishName: 'English' }];
    var current = i18n && typeof i18n.getLocale === 'function' ? i18n.getLocale() : 'en';
    var titleTxt = i18n ? i18n.t('settings.language') : 'Language';
    var descTxt = i18n ? i18n.t('settings.languageDesc') : 'Choose your preferred interface language. Changes apply immediately.';
    var activeObj = locales.find(function (l) { return l.code === current; }) || locales[0];
    var optsHtml = locales.map(function (loc) {
      var sel = loc.code === current ? ' selected' : '';
      return '<option value="' + loc.code + '"' + sel + ' data-no-i18n="1">' + loc.nativeName + '</option>';
    }).join('');
    return (
      '<div class="sfx-ws-sec-title" data-i18n="settings.language">' + titleTxt + '</div>' +
      '<div class="sfx-lang-sec">' +
      '  <div class="sfx-lang-row">' +
      '    <select class="sfx-lang-select" data-sfx-lang-select="1" aria-label="' + titleTxt + '">' + optsHtml + '</select>' +
      '    <span class="sfx-lang-badge" data-sfx-lang-badge="1" data-no-i18n="1">' + (activeObj ? activeObj.nativeName : 'English') + '</span>' +
      '  </div>' +
      '  <p class="sfx-lang-desc" data-i18n="settings.languageDesc">' + descTxt + '</p>' +
      '</div>'
    );
  }

  function syncLanguageSelectors() {
    if (typeof document === 'undefined' || typeof document.querySelectorAll !== 'function') return;
    var i18n = global.__sfxI18n;
    if (!i18n) return;
    var cur = i18n.getLocale();
    var locales = i18n.getSupportedLocales();
    var activeObj = locales.find(function (l) { return l.code === cur; }) || locales[0];
    document.querySelectorAll('[data-sfx-lang-select]').forEach(function (sel) {
      if (sel.value !== cur) sel.value = cur;
    });
    document.querySelectorAll('[data-sfx-lang-badge]').forEach(function (badge) {
      badge.textContent = activeObj ? activeObj.nativeName : 'English';
    });
  }

  function wireLanguageSelector(rootEl) {
    if (!rootEl) return;
    rootEl.querySelectorAll('[data-sfx-lang-select]').forEach(function (sel) {
      sel.addEventListener('change', function () {
        if (global.__sfxI18n && typeof global.__sfxI18n.setLocale === 'function') {
          global.__sfxI18n.setLocale(sel.value);
          syncLanguageSelectors();
        }
      });
    });
  }

  function mountSettingsDisplayMode() {
    if (typeof document === 'undefined' || typeof document.querySelector !== 'function') return;
    var settingsBody = document.querySelector('.sfx-settings__body');
    if (!settingsBody) return;
    if (!document.getElementById('sfx-settings-display-mode')) {
      var sec = document.createElement('div');
      sec.id = 'sfx-settings-display-mode';
      sec.className = 'sfx-ws-sec';
      sec.innerHTML = buildDisplayModeSectionHtml();
      if (settingsBody.firstChild) {
        settingsBody.insertBefore(sec, settingsBody.firstChild);
      } else {
        settingsBody.appendChild(sec);
      }
      wireDisplayModeButtons(sec);
    }
    if (!document.getElementById('sfx-settings-language')) {
      var langSec = document.createElement('div');
      langSec.id = 'sfx-settings-language';
      langSec.className = 'sfx-ws-sec';
      langSec.innerHTML = buildLanguageSectionHtml();
      var disp = document.getElementById('sfx-settings-display-mode');
      if (disp && disp.nextSibling) {
        settingsBody.insertBefore(langSec, disp.nextSibling);
      } else {
        settingsBody.appendChild(langSec);
      }
      wireLanguageSelector(langSec);
    }
  }

  function commitSaveNow() {
    settings.updatedAt = Date.now();
    var serialized = JSON.stringify(settings);
    if (serialized === lastSavedJson && saveState === 'saved') return true;
    try {
      localStorage.setItem(STORAGE_KEY, serialized);
      lastSavedJson = serialized;
      saveState = 'saved';
      saveError = '';
      notify();
      return true;
    } catch (err) {
      saveState = 'error';
      saveError = err && err.message ? err.message : 'Storage write failed';
      notify();
      return false;
    }
  }

  function scheduleAutoSave() {
    saveState = 'saving';
    saveError = '';
    notify();
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      saveTimer = null;
      commitSaveNow();
    }, 120);
  }

  function getSettings() {
    return {
      displayMode: settings.displayMode,
      compactNav: settings.compactNav,
      visibleTabs: Object.assign({}, settings.visibleTabs),
      updatedAt: settings.updatedAt
    };
  }

  function setDisplayMode(mode, immediate) {
    var next = mode === 'laptop' ? 'laptop' : 'pc';
    if (settings.displayMode === next) return getSettings();
    settings.displayMode = next;
    applyDisplayMode(next);
    if (immediate) commitSaveNow();
    else scheduleAutoSave();
    return getSettings();
  }

  function setCompactNav(on, immediate) {
    var next = !!on;
    if (settings.compactNav === next) return getSettings();
    settings.compactNav = next;
    if (immediate) commitSaveNow();
    else scheduleAutoSave();
    return getSettings();
  }

  function setTabVisible(tabId, visible, immediate) {
    if (!Object.prototype.hasOwnProperty.call(settings.visibleTabs, tabId)) return getSettings();
    var next = !!visible;
    if (settings.visibleTabs[tabId] === next) return getSettings();
    settings.visibleTabs[tabId] = next;
    if (immediate) commitSaveNow();
    else scheduleAutoSave();
    return getSettings();
  }

  function restoreDefaults(immediate) {
    settings = defaultSettings();
    applyDisplayMode(settings.displayMode);
    if (immediate) commitSaveNow();
    else scheduleAutoSave();
    return getSettings();
  }

  /* ========================================================================
   * Creator Announcements System ("Message from Creator")
   * ======================================================================== */
  var annState = {
    items: [],
    loading: false,
    error: '',
    lastFetchedAt: 0
  };

  function getDeviceId() {
    try {
      var id = localStorage.getItem(DEVICE_KEY);
      if (id) return id;
      id = 'dev_' + Math.random().toString(36).slice(2) + Date.now().toString(36);
      localStorage.setItem(DEVICE_KEY, id);
      return id;
    } catch (e) {
      return 'dev_session';
    }
  }

  function getReadMap() {
    try {
      var raw = localStorage.getItem(READS_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch (e) {
      return {};
    }
  }

  function saveReadMap(map) {
    try { localStorage.setItem(READS_KEY, JSON.stringify(map)); } catch (e) {}
  }

  function getDismissedMap() {
    try {
      var raw = localStorage.getItem(DISMISSED_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') return parsed;
      }
    } catch (e) {}
    return {};
  }

  function saveDismissedMap(map) {
    try { localStorage.setItem(DISMISSED_KEY, JSON.stringify(map)); } catch (e) {}
  }

  function getPluginVersion() {
    var upd = global.__sfxUpdate || global.__sfxUpdateManager;
    if (upd && typeof upd.getState === 'function') {
      var st = upd.getState();
      if (st && st.installedVersion) return st.installedVersion;
    }
    return '2.2.3';
  }

  function sanitizeText(str) {
    return String(str || '').replace(/[<>]/g, function (c) { return c === '<' ? '&lt;' : '&gt;'; }).trim();
  }

  function sanitizeImgUrl(url) {
    if (!url) return '';
    try {
      var u = new URL(String(url).trim());
      return (u.protocol === 'https:' || u.protocol === 'http:') ? u.href : '';
    } catch (e) {
      return '';
    }
  }

  async function fetchAnnouncements(force) {
    if (!force && annState.items.length > 0 && (Date.now() - annState.lastFetchedAt) < 120000) {
      return annState.items;
    }
    var supa = global.__sfxSupabase;
    if (!supa || typeof supa.getUrl !== 'function') {
      annState.error = 'Supabase client unavailable.';
      return annState.items;
    }
    annState.loading = true;
    annState.error = '';
    try {
      var res = await fetch(
        supa.getUrl() + '/rest/v1/creator_announcements?select=id,title,description,category,image_url,status,target_audience,target_version,published_at,scheduled_for,expires_at&order=published_at.desc.nullslast',
        { method: 'GET', headers: supa.getHeaders() }
      );
      if (!res.ok) {
        var errMsg = 'Could not load announcements (HTTP ' + res.status + ').';
        if (res.status === 404) {
          errMsg = 'Announcements table not found on Supabase (HTTP 404). Apply the creator_announcements migration.';
        } else if (res.status === 401 || res.status === 403) {
          errMsg = 'Permission error loading announcements (HTTP ' + res.status + ').';
        }
        throw new Error(errMsg);
      }
      var rows = await res.json();
      var now = Date.now();
      var ver = getPluginVersion();
      annState.items = (Array.isArray(rows) ? rows : []).filter(function (a) {
        if (!a) return false;
        var isLive = a.status === 'published' || (a.status === 'scheduled' && a.scheduled_for && new Date(a.scheduled_for).getTime() <= now);
        if (!isLive) return false;
        if (a.expires_at && new Date(a.expires_at).getTime() <= now) return false;
        if (a.target_audience === 'version' && a.target_version && String(a.target_version).trim() !== String(ver).trim()) return false;
        return true;
      });
      annState.lastFetchedAt = now;
    } catch (err) {
      annState.error = err && err.message ? err.message : 'Failed to load announcements.';
    } finally {
      annState.loading = false;
      updateUnreadBadgeUi();
      enqueueUnseenPopups();
    }
    return annState.items;
  }

  async function markAnnouncementRead(id) {
    if (!id) return;
    var map = getReadMap();
    if (!map[id]) {
      map[id] = Date.now();
      saveReadMap(map);
      updateUnreadBadgeUi();
      var supa = global.__sfxSupabase;
      if (supa && typeof supa.getUrl === 'function') {
        try {
          await fetch(supa.getUrl() + '/rest/v1/announcement_reads', {
            method: 'POST',
            headers: supa.getHeaders({ 'Prefer': 'resolution=ignore-duplicates' }),
            body: JSON.stringify({
              announcement_id: id,
              device_id: getDeviceId(),
              plugin_version: getPluginVersion()
            })
          });
        } catch (e) {}
      }
    }
  }

  function getUnreadCount() {
    var map = getReadMap();
    return annState.items.filter(function (a) { return !map[a.id]; }).length;
  }

  /* ========================================================================
   * Modals UI (Workspace Settings & Message from Creator)
   * ======================================================================== */
  function updateSavePillUi() {
    if (typeof document === 'undefined') return;
    var pill = document.getElementById('sfx-ws-save-pill');
    if (!pill) return;
    pill.className = 'sfx-ws-save-pill is-' + saveState;
    pill.textContent = saveState === 'saving' ? 'Saving…' : (saveState === 'error' ? 'Error: ' + saveError : 'Saved');
  }

  function updateUnreadBadgeUi() {
    if (typeof document === 'undefined') return;
    var badge = document.getElementById('sfx-hm-ann-badge');
    if (!badge) return;
    var n = getUnreadCount();
    badge.style.display = n > 0 ? '' : 'none';
    badge.textContent = n > 9 ? '9+' : String(n);
  }

  function openWorkspaceSettingsModal() {
    if (typeof document === 'undefined') return;
    var ov = document.getElementById('sfx-ws-modal');
    if (!ov) {
      ov = document.createElement('div');
      ov.id = 'sfx-ws-modal';
      ov.className = 'sfx-ws-overlay';
      ov.innerHTML =
        '<div class="sfx-ws-card">' +
        '  <div class="sfx-ws-head">' +
        '    <h3>Workspace Settings</h3>' +
        '    <div style="display:flex;align-items:center;gap:8px;">' +
        '      <span id="sfx-ws-save-pill" class="sfx-ws-save-pill is-saved">Saved</span>' +
        '      <button type="button" id="sfx-ws-close" class="sfx-ws-btn">Close</button>' +
        '    </div>' +
        '  </div>' +
        '  <div class="sfx-ws-body" id="sfx-ws-body"></div>' +
        '</div>';
      document.body.appendChild(ov);
      ov.querySelector('#sfx-ws-close').addEventListener('click', function () { ov.classList.remove('is-open'); });
      ov.addEventListener('click', function (e) { if (e.target === ov) ov.classList.remove('is-open'); });
    }
    renderWorkspaceSettingsBody();
    ov.classList.add('is-open');
    updateSavePillUi();
  }

  function renderWorkspaceSettingsBody() {
    var body = document.getElementById('sfx-ws-body');
    if (!body) return;
    body.innerHTML =
      '<div class="sfx-ws-sec">' +
      buildDisplayModeSectionHtml() +
      '</div>' +
      '<div class="sfx-ws-sec" id="sfx-ws-language-sec">' +
      buildLanguageSectionHtml() +
      '</div>' +
      '<div class="sfx-ws-sec">' +
      '  <div class="sfx-ws-sec-title">Navigation</div>' +
      '  <label class="sfx-ws-check"><input type="checkbox" id="sfx-ws-compact-nav" ' + (settings.compactNav ? 'checked' : '') + ' /> Compact icon-based navigation with active module label</label>' +
      '</div>' +
      '<div class="sfx-ws-sec">' +
      '  <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">' +
      '    <div class="sfx-ws-sec-title" style="margin:0;">Visible Tabs</div>' +
      '    <button type="button" id="sfx-ws-restore" class="sfx-ws-btn">Restore Defaults</button>' +
      '  </div>' +
      '  <div class="sfx-ws-tabs-grid">' +
      ALL_TABS.map(function (t) {
        return '<label class="sfx-ws-check"><input type="checkbox" data-tab-vis="' + t.id + '" ' + (settings.visibleTabs[t.id] !== false ? 'checked' : '') + ' /> ' + t.label + '</label>';
      }).join('') +
      '  </div>' +
      '</div>';

    wireLanguageSelector(body);
    if (global.__sfxI18n && typeof global.__sfxI18n.translateTree === 'function') {
      global.__sfxI18n.translateTree(body);
    }

    body.querySelectorAll('[data-mode]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        setDisplayMode(btn.getAttribute('data-mode'));
        renderWorkspaceSettingsBody();
      });
    });
    var navChk = body.querySelector('#sfx-ws-compact-nav');
    if (navChk) navChk.addEventListener('change', function () { setCompactNav(navChk.checked); });
    body.querySelectorAll('[data-tab-vis]').forEach(function (chk) {
      chk.addEventListener('change', function () {
        setTabVisible(chk.getAttribute('data-tab-vis'), chk.checked);
      });
    });
    var restBtn = body.querySelector('#sfx-ws-restore');
    if (restBtn) restBtn.addEventListener('click', function () {
      restoreDefaults();
      renderWorkspaceSettingsBody();
    });
  }

  function getUpdateSectionSnapshot() {
    var upd = global.__sfxUpdate;
    if (!upd || typeof upd.getState !== 'function') {
      return {
        status: 'failed',
        installedVersion: getPluginVersion(),
        latestVersion: '',
        error: 'Update manager unavailable.',
        verifiedInstalled: false
      };
    }
    var st = upd.getState();
    var installed = st.installedVersion || getPluginVersion();
    var latest = st.latestManifest && st.latestManifest.latest_version ? String(st.latestManifest.latest_version) : '';
    if (st.isChecking || st.isInstalling) {
      return {
        status: 'in_progress',
        installedVersion: installed,
        latestVersion: latest,
        label: st.isInstalling ? 'Downloading / installing update…' : 'Checking for updates…',
        verifiedInstalled: false
      };
    }
    if (st.statusKind === 'error' || st.statusKind === 'offline') {
      return {
        status: 'failed',
        installedVersion: installed,
        latestVersion: latest,
        error: st.statusText || 'Update check failed.',
        verifiedInstalled: false
      };
    }
    if (st.statusKind === 'available' || (latest && typeof upd.compareVersions === 'function' && upd.compareVersions(latest, installed) > 0)) {
      return {
        status: 'available',
        installedVersion: installed,
        latestVersion: latest,
        manifest: st.latestManifest,
        verifiedInstalled: false
      };
    }
    if (st.lastInstallVerified && latest && typeof upd.verifyInstalledVersion === 'function') {
      var ver = upd.verifyInstalledVersion(latest, st.extensionRoot);
      if (ver.verified) {
        return {
          status: 'completed',
          installedVersion: ver.installedVersion,
          latestVersion: latest,
          verifiedInstalled: true
        };
      }
    }
    return {
      status: 'latest',
      installedVersion: installed,
      latestVersion: latest || installed,
      verifiedInstalled: false
    };
  }

  async function openAnnouncementsModal() {
    if (typeof document === 'undefined') return;
    var ov = document.getElementById('sfx-ann-modal');
    if (!ov) {
      ov = document.createElement('div');
      ov.id = 'sfx-ann-modal';
      ov.className = 'sfx-ws-overlay';
      ov.innerHTML =
        '<div class="sfx-ws-card" style="max-width:460px;max-height:86vh;">' +
        '  <div class="sfx-ws-head">' +
        '    <h3>Creator &amp; Updates</h3>' +
        '    <div style="display:flex;align-items:center;gap:6px;">' +
        '      <button type="button" id="sfx-ann-refresh" class="sfx-ws-btn">Refresh</button>' +
        '      <button type="button" id="sfx-ann-close" class="sfx-ws-btn">Close</button>' +
        '    </div>' +
        '  </div>' +
        '  <div class="sfx-ws-body" id="sfx-ann-body"></div>' +
        '</div>';
      document.body.appendChild(ov);
      ov.querySelector('#sfx-ann-close').addEventListener('click', function () { ov.classList.remove('is-open'); });
      ov.querySelector('#sfx-ann-refresh').addEventListener('click', async function () {
        await fetchAnnouncements(true);
        if (global.__sfxUpdate && typeof global.__sfxUpdate.checkForUpdates === 'function') {
          try { await global.__sfxUpdate.checkForUpdates(true); } catch (e) {}
        }
        renderAnnouncementsBody();
      });
      ov.addEventListener('click', function (e) { if (e.target === ov) ov.classList.remove('is-open'); });
    }
    ov.classList.add('is-open');
    renderAnnouncementsBody();
    await fetchAnnouncements(true);
    renderAnnouncementsBody();
  }

  function renderAnnouncementsBody() {
    var body = document.getElementById('sfx-ann-body');
    if (!body) return;
    body.innerHTML = '';

    // Section A: Message from Creator
    var annSec = document.createElement('div');
    annSec.className = 'sfx-ws-sec';
    annSec.innerHTML = '<div class="sfx-ws-sec-title" style="display:flex;justify-content:space-between;align-items:center;"><span>Message from Creator</span><span style="font-size:10px;color:#60a5fa;">' + getUnreadCount() + ' unread</span></div>';

    if (annState.loading && !annState.items.length) {
      annSec.innerHTML += '<div style="text-align:center;padding:16px;color:var(--sfx-text-muted);">Loading announcements…</div>';
    } else if (annState.error && !annState.items.length) {
      var errBox = document.createElement('div');
      errBox.style.cssText = 'padding:10px;border-radius:6px;background:rgba(239,68,68,0.12);color:#fca5a5;display:flex;justify-content:space-between;align-items:center;gap:8px;';
      errBox.innerHTML = '<span>' + sanitizeText(annState.error) + '</span>';
      var retryBtn = document.createElement('button');
      retryBtn.type = 'button';
      retryBtn.className = 'sfx-ws-btn';
      retryBtn.textContent = 'Retry';
      retryBtn.addEventListener('click', async function () {
        await fetchAnnouncements(true);
        renderAnnouncementsBody();
      });
      errBox.appendChild(retryBtn);
      annSec.appendChild(errBox);
    } else if (!annState.items.length) {
      annSec.innerHTML += '<div style="text-align:center;padding:14px;color:var(--sfx-text-muted);">No announcements published yet.</div>';
    } else {
      var reads = getReadMap();
      var listWrap = document.createElement('div');
      listWrap.style.cssText = 'display:flex;flex-direction:column;gap:8px;max-height:220px;overflow-y:auto;';
      annState.items.forEach(function (a) {
        var unread = !reads[a.id];
        var card = document.createElement('div');
        card.className = 'sfx-ann-item' + (unread ? ' is-unread' : '');
        var safeImg = sanitizeImgUrl(a.image_url);
        card.innerHTML =
          '<div class="sfx-ann-top">' +
          '  <span class="sfx-ann-badge ' + (unread ? 'is-unread' : '') + '">' + (unread ? 'Unread' : 'Read') + '</span>' +
          '  <span class="sfx-ann-badge">' + sanitizeText(a.category || 'Update') + '</span>' +
          '  <span class="sfx-ann-title">' + sanitizeText(a.title) + '</span>' +
          '</div>' +
          (safeImg ? '<img class="sfx-ann-img" src="' + safeImg + '" alt="" />' : '') +
          '<p class="sfx-ann-desc">' + sanitizeText(a.description) + '</p>' +
          '<div class="sfx-ann-foot">' +
          '  <span>' + (a.published_at ? new Date(a.published_at).toLocaleDateString() : '') + '</span>' +
          (unread ? '<button type="button" class="sfx-ws-btn sfx-ws-btn--primary">Mark as Read</button>' : '<span>Read</span>') +
          '</div>';
        var btn = card.querySelector('button');
        if (btn) {
          btn.addEventListener('click', async function () {
            await markAnnouncementRead(a.id);
            renderAnnouncementsBody();
          });
        }
        listWrap.appendChild(card);
      });
      annSec.appendChild(listWrap);
    }
    body.appendChild(annSec);

    // Section B: Plugin Update
    var updInfo = getUpdateSectionSnapshot();
    var updSec = document.createElement('div');
    updSec.className = 'sfx-ws-sec';
    updSec.id = 'sfx-creator-update-sec';
    var statusTitle = "You're up to date";
    var statusSub = 'Latest version is installed.';
    var actionHtml = '<button type="button" id="sfx-cu-check" class="sfx-ws-btn">Check for Updates</button>';

    if (updInfo.status === 'available') {
      statusTitle = 'Update Available (v' + sanitizeText(updInfo.latestVersion) + ')';
      statusSub = 'A newer version of SFX Composer is ready to download.';
      actionHtml = '<button type="button" id="sfx-cu-update" class="sfx-ws-btn sfx-ws-btn--primary">Update</button>';
    } else if (updInfo.status === 'in_progress') {
      statusTitle = 'Update in Progress';
      statusSub = updInfo.label || 'Checking / downloading update…';
      actionHtml = '<span class="sfx-ws-save-pill is-saving">Working…</span>';
    } else if (updInfo.status === 'completed') {
      statusTitle = 'Plugin successfully updated.';
      statusSub = 'Verified installed version v' + sanitizeText(updInfo.installedVersion) + '.';
      actionHtml = '<span class="sfx-ws-save-pill is-saved">Verified</span>';
    } else if (updInfo.status === 'failed') {
      statusTitle = 'Update check failed';
      statusSub = updInfo.error || 'Could not reach GitHub update manifest.';
      actionHtml = '<button type="button" id="sfx-cu-retry" class="sfx-ws-btn">Retry</button>';
    }

    updSec.innerHTML =
      '<div class="sfx-ws-sec-title">Plugin Update</div>' +
      '<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;">' +
      '  <div>' +
      '    <div style="font-weight:700;font-size:12.5px;margin-bottom:2px;">' + sanitizeText(statusTitle) + '</div>' +
      '    <div style="font-size:11px;color:var(--sfx-text-muted);">' + sanitizeText(statusSub) + '</div>' +
      '    <div style="font-size:10.5px;color:var(--sfx-text-muted);margin-top:4px;">Installed Version: <strong>V' + sanitizeText(updInfo.installedVersion) + '</strong>' + (updInfo.latestVersion ? ' &middot; Latest: <strong>V' + sanitizeText(updInfo.latestVersion) + '</strong>' : '') + '</div>' +
      '  </div>' +
      '  <div>' + actionHtml + '</div>' +
      '</div>';

    var chkBtn = updSec.querySelector('#sfx-cu-check') || updSec.querySelector('#sfx-cu-retry');
    if (chkBtn && global.__sfxUpdate && typeof global.__sfxUpdate.checkForUpdates === 'function') {
      chkBtn.addEventListener('click', async function () {
        await global.__sfxUpdate.checkForUpdates(true);
        renderAnnouncementsBody();
      });
    }
    var goBtn = updSec.querySelector('#sfx-cu-update');
    if (goBtn && global.__sfxUpdate && typeof global.__sfxUpdate.startGuidedUpdate === 'function') {
      goBtn.addEventListener('click', function () {
        global.__sfxUpdate.startGuidedUpdate(updInfo.manifest);
      });
    }
    body.appendChild(updSec);
  }

  /* ========================================================================
   * Global Announcement Popup Queue & Background Polling
   * ======================================================================== */
  var popupQueue = [];
  var activePopupId = null;
  var pollTimerId = null;

  function isCriticalOperationActive() {
    try {
      if (global.__sfxAudioTools && typeof global.__sfxAudioTools.getEnhance2State === 'function') {
        var aie = global.__sfxAudioTools.getEnhance2State();
        if (aie && (aie.isEnhancing || aie.isApplying)) return true;
      }
      if (global.__sfxUpdate && typeof global.__sfxUpdate.getState === 'function') {
        var u = global.__sfxUpdate.getState();
        if (u && (u.isInstalling || u.isNotificationOpen)) return true;
      }
      if (typeof document !== 'undefined') {
        if (document.querySelector('#sfx-update-overlay.is-open, #sfx-ann-modal.is-open, #sfx-ws-modal.is-open')) {
          return true;
        }
      }
    } catch (e) {}
    return false;
  }

  function enqueueUnseenPopups() {
    if (typeof document === 'undefined' || !document.body) return;
    var readMap = getReadMap();
    var dismissedMap = getDismissedMap();
    var added = false;

    for (var i = 0; i < annState.items.length; i++) {
      var item = annState.items[i];
      if (!item || !item.id) continue;
      if (readMap[item.id] || dismissedMap[item.id]) continue;
      if (activePopupId === item.id) continue;
      if (popupQueue.some(function (q) { return q.id === item.id; })) continue;
      popupQueue.push(item);
      added = true;
    }

    if ((added || popupQueue.length > 0) && !activePopupId) {
      showNextGlobalPopup();
    }
  }

  function closeGlobalPopup() {
    if (typeof document === 'undefined') return;
    var ov = document.getElementById('sfx-global-ann-popup');
    if (ov) ov.classList.remove('is-open');
    activePopupId = null;
  }

  function showNextGlobalPopup() {
    if (typeof document === 'undefined' || !document.body) return;
    if (activePopupId || popupQueue.length === 0) return;
    if (isCriticalOperationActive()) return;

    var item = popupQueue.shift();
    if (!item) return;

    var readMap = getReadMap();
    var dismissedMap = getDismissedMap();
    if (readMap[item.id] || dismissedMap[item.id]) {
      showNextGlobalPopup();
      return;
    }

    activePopupId = item.id;
    var updInfo = getUpdateSectionSnapshot();
    var isUpdateCat = /^(update|release)$/i.test(String(item.category || ''));
    var hasRealUpdate = isUpdateCat && updInfo.status === 'available';

    var ov = document.getElementById('sfx-global-ann-popup');
    if (!ov) {
      ov = document.createElement('div');
      ov.id = 'sfx-global-ann-popup';
      ov.className = 'sfx-gann-overlay';
      ov.setAttribute('role', 'dialog');
      ov.setAttribute('aria-modal', 'true');
      document.body.appendChild(ov);
    }

    var catLabel = hasRealUpdate ? 'Update Available' : sanitizeText(item.category || 'Announcement');
    var dateText = item.published_at ? new Date(item.published_at).toLocaleDateString() : 'Just now';
    var iconSvg = hasRealUpdate
      ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>'
      : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>';

    var verHtml = '';
    if (hasRealUpdate) {
      verHtml =
        '<div class="sfx-gann-ver-box">' +
        '  <span>Installed: <strong>v' + sanitizeText(updInfo.installedVersion) + '</strong></span>' +
        '  <span>Latest: <strong>v' + sanitizeText(updInfo.latestVersion) + '</strong></span>' +
        '</div>';
    }

    var safeImg = sanitizeImgUrl(item.image_url);
    var remaining = popupQueue.length;

    ov.innerHTML =
      '<div class="sfx-gann-card' + (hasRealUpdate ? ' is-update' : '') + '">' +
      '  <div class="sfx-gann-head">' +
      '    <div class="sfx-gann-icon">' + iconSvg + '</div>' +
      '    <div class="sfx-gann-head-main">' +
      '      <div class="sfx-gann-badges">' +
      '        <span class="sfx-gann-cat' + (hasRealUpdate ? ' sfx-gann-cat--update' : '') + '">' + catLabel + '</span>' +
      '        <span class="sfx-gann-date">' + sanitizeText(dateText) + '</span>' +
      '      </div>' +
      '      <h3 class="sfx-gann-title">' + sanitizeText(item.title) + '</h3>' +
      '    </div>' +
      '  </div>' +
      '  <div class="sfx-gann-body">' +
      verHtml +
      (safeImg ? '<img class="sfx-ann-img" src="' + safeImg + '" alt="" />' : '') +
      '    <p class="sfx-gann-desc">' + sanitizeText(item.description) + '</p>' +
      '  </div>' +
      '  <div class="sfx-gann-foot">' +
      (remaining > 0 ? '<span class="sfx-gann-queue-note">' + remaining + ' more unread</span>' : '<span></span>') +
      '    <div class="sfx-gann-actions">' +
      '      <button type="button" class="sfx-ws-btn" id="sfx-gann-dismiss">Dismiss</button>' +
      '      <button type="button" class="sfx-ws-btn' + (hasRealUpdate ? '' : ' sfx-ws-btn--primary') + '" id="sfx-gann-view">View Details</button>' +
      (hasRealUpdate ? '<button type="button" class="sfx-ws-btn sfx-ws-btn--primary" id="sfx-gann-update">Update Now</button>' : '') +
      '    </div>' +
      '  </div>' +
      '</div>';

    var dismissBtn = ov.querySelector('#sfx-gann-dismiss');
    var viewBtn = ov.querySelector('#sfx-gann-view');
    var updBtn = ov.querySelector('#sfx-gann-update');

    function handleDismiss() {
      var dMap = getDismissedMap();
      dMap[item.id] = Date.now();
      saveDismissedMap(dMap);
      closeGlobalPopup();
      if (popupQueue.length > 0) {
        setTimeout(showNextGlobalPopup, 160);
      }
    }

    if (dismissBtn) dismissBtn.addEventListener('click', handleDismiss);
    if (viewBtn) {
      viewBtn.addEventListener('click', async function () {
        var dMap = getDismissedMap();
        dMap[item.id] = Date.now();
        saveDismissedMap(dMap);
        await markAnnouncementRead(item.id);
        closeGlobalPopup();
        openAnnouncementsModal();
      });
    }
    if (updBtn) {
      updBtn.addEventListener('click', async function () {
        var dMap = getDismissedMap();
        dMap[item.id] = Date.now();
        saveDismissedMap(dMap);
        await markAnnouncementRead(item.id);
        closeGlobalPopup();
        if (global.__sfxUpdate && typeof global.__sfxUpdate.openWebsiteDownload === 'function') {
          global.__sfxUpdate.openWebsiteDownload();
        } else if (global.__sfxUpdate && typeof global.__sfxUpdate.showUpdateNotification === 'function' && updInfo.manifest) {
          global.__sfxUpdate.showUpdateNotification(updInfo.manifest);
        }
      });
    }

    ov.classList.add('is-open');
  }

  function startAnnouncementPolling() {
    if (pollTimerId || typeof setInterval !== 'function') return;
    // Initial fetch shortly after startup — defer to unified Smart Notification Center if loaded
    setTimeout(function () {
      if (global.__sfxNotificationCenter) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      fetchAnnouncements(true).catch(function () {});
    }, 1500);

    pollTimerId = setInterval(function () {
      if (global.__sfxNotificationCenter) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      if (activePopupId) return;
      fetchAnnouncements(true).catch(function () {});
    }, 60000);
    if (pollTimerId && typeof pollTimerId.unref === 'function') {
      pollTimerId.unref();
    }
    if (typeof global.addEventListener === 'function') {
      global.addEventListener('focus', function () {
        if (global.__sfxNotificationCenter) return;
        if (!activePopupId) fetchAnnouncements(true).catch(function () {});
      });
    }
  }
  startAnnouncementPolling();

  applyDisplayMode(settings.displayMode);

  if (typeof document !== 'undefined' && typeof MutationObserver !== 'undefined') {
    var dmRafPending = false;
    var dmObserver = new MutationObserver(function () {
      if (dmRafPending) return;
      dmRafPending = true;
      var raf = typeof requestAnimationFrame === 'function' ? requestAnimationFrame : function (cb) { return setTimeout(cb, 16); };
      raf(function () {
        dmRafPending = false;
        mountSettingsDisplayMode();
      });
    });
    var attachDmObs = function () {
      mountSettingsDisplayMode();
      var target = (typeof document.getElementById === 'function' && document.getElementById('root')) || document.body;
      if (target) dmObserver.observe(target, { childList: true });
    };
    if (document.body) {
      attachDmObs();
    } else if (typeof document.addEventListener === 'function') {
      document.addEventListener('DOMContentLoaded', attachDmObs);
    }
  }

  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('sfx-locale-changed', function () {
      syncLanguageSelectors();
      var wsModal = typeof document !== 'undefined' ? document.getElementById('sfx-ws-modal') : null;
      if (wsModal && wsModal.classList && wsModal.classList.contains('is-open')) {
        renderWorkspaceSettingsBody();
      }
    });
  }

  global.__sfxWorkspaceSettings = {
    ALL_TABS: ALL_TABS,
    getSettings: getSettings,
    setDisplayMode: setDisplayMode,
    setCompactNav: setCompactNav,
    setTabVisible: setTabVisible,
    restoreDefaults: restoreDefaults,
    getSaveState: function () { return { status: saveState, error: saveError }; },
    flushSave: commitSaveNow,
    openModal: openWorkspaceSettingsModal,
    subscribe: function (fn) { if (typeof fn === 'function') listeners.push(fn); }
  };

  global.__sfxAnnouncements = {
    fetchAnnouncements: fetchAnnouncements,
    markAsRead: markAnnouncementRead,
    getUnreadCount: getUnreadCount,
    getItems: function () { return annState.items.slice(); },
    openModal: openAnnouncementsModal,
    checkPopups: enqueueUnseenPopups,
    getActivePopupId: function () { return activePopupId; }
  };
})(typeof window !== 'undefined' ? window : globalThis);
