/*!
 * SFX Composer Pro — Centered Floating Notification & Update Center
 * Copyright (c) 2026 SFX Composer. All rights reserved.
 * Official Website: https://sfxcomposer.in/
 *
 * Unified centered floating card containing BOTH:
 *   1. Product Updates (wired directly to window.__sfxUpdate)
 *   2. Admin Messages / Announcements ('announcement', 'important', 'update')
 *
 * Automatic Behavior:
 *   - Opens automatically when a genuinely new unread message arrives.
 *   - Mark as Read permanently marks that single message read and auto-closes
 *     the card when no unread messages remain.
 *   - Close / X dismisses for the current session only without marking read;
 *     next fresh launch reminds again, and a NEW message later reopens automatically.
 * Pure ES5 for Adobe CEP 2020–2027 compatibility.
 */
(function (global) {
  'use strict';

  var STORAGE_KEYS = {
    READ_MAP: 'sfx_nc_read_map_v1',
    CACHE_ITEMS: 'sfx_nc_cached_items_v1',
    DEVICE_ID: 'sfx_nc_device_id_v1',
    LEGACY_READ_MAP: 'sfx_creator_ann_read_v1'
  };

  var VALID_CATEGORIES = {
    announcement: true,
    update: true,
    important: true
  };

  var state = {
    remoteItems: [],
    updateNotification: null,
    updateCheckStatus: 'idle', // 'idle' | 'checking' | 'latest' | 'available' | 'error'
    updateCheckError: '',
    isOpen: false,
    activeFilter: 'all', // 'all' | 'unread' | 'announcement' | 'important'
    loading: false,
    offline: false,
    error: '',
    lastFetchedAt: 0,
    // Session-only dismissal state (resets on every fresh plugin launch!)
    sessionDismissedPanel: false,
    sessionDismissedUpdateVersion: '',
    sessionSeenUnreadIds: {}
  };

  var pollTimerId = null;

  /* --------------------------------------------------------------------------
     Safe Utilities (Zero XSS, Strict URL Validation, SemVer Compare)
     -------------------------------------------------------------------------- */
  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function sanitizeUrl(url) {
    if (!url) return '';
    var raw = String(url).trim();
    if (!raw) return '';
    try {
      var parsed = new URL(raw);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.href;
      }
    } catch (e) {}
    return '';
  }

  function compareVersions(a, b) {
    var pa = String(a || '0').replace(/^v/i, '').split('.');
    var pb = String(b || '0').replace(/^v/i, '').split('.');
    var len = Math.max(pa.length, pb.length);
    for (var i = 0; i < len; i++) {
      var na = parseInt(pa[i] || '0', 10);
      var nb = parseInt(pb[i] || '0', 10);
      if (isNaN(na)) na = 0;
      if (isNaN(nb)) nb = 0;
      if (na > nb) return 1;
      if (na < nb) return -1;
    }
    return 0;
  }

  function getInstalledVersion() {
    if (global.__sfxUpdate && typeof global.__sfxUpdate.getState === 'function') {
      var st = global.__sfxUpdate.getState();
      if (st && st.installedVersion) return String(st.installedVersion);
    }
    if (global.__sfxProductIdentity && typeof global.__sfxProductIdentity.getVersion === 'function') {
      return String(global.__sfxProductIdentity.getVersion());
    }
    return '2.2.3';
  }

  function getStorage(key) {
    try {
      if (typeof global.localStorage !== 'undefined') {
        return global.localStorage.getItem(key);
      }
    } catch (e) {}
    return null;
  }

  function setStorage(key, val) {
    try {
      if (typeof global.localStorage !== 'undefined') {
        global.localStorage.setItem(key, val);
      }
    } catch (e) {}
  }

  function getReadMap() {
    var merged = {};
    try {
      var legacy = JSON.parse(getStorage(STORAGE_KEYS.LEGACY_READ_MAP) || '{}');
      if (legacy && typeof legacy === 'object') {
        for (var lk in legacy) {
          if (Object.prototype.hasOwnProperty.call(legacy, lk)) merged[lk] = legacy[lk];
        }
      }
    } catch (e) {}
    try {
      var cur = JSON.parse(getStorage(STORAGE_KEYS.READ_MAP) || '{}');
      if (cur && typeof cur === 'object') {
        for (var ck in cur) {
          if (Object.prototype.hasOwnProperty.call(cur, ck)) merged[ck] = cur[ck];
        }
      }
    } catch (e2) {}
    return merged;
  }

  function saveReadMap(map) {
    setStorage(STORAGE_KEYS.READ_MAP, JSON.stringify(map || {}));
  }

  function getDeviceId() {
    if (global.__sfxHardwareIdentity && typeof global.__sfxHardwareIdentity.getCachedFingerprint === 'function') {
      var fp = global.__sfxHardwareIdentity.getCachedFingerprint();
      if (fp) return String(fp).slice(0, 64);
    }
    var id = getStorage(STORAGE_KEYS.DEVICE_ID);
    if (!id) {
      id = 'dev_' + Math.random().toString(36).slice(2) + '_' + Date.now().toString(36);
      setStorage(STORAGE_KEYS.DEVICE_ID, id);
    }
    return id;
  }

  function getAuthAccessToken() {
    try {
      if (global.__sfxLicense && typeof global.__sfxLicense.getSessionToken === 'function') {
        return global.__sfxLicense.getSessionToken() || '';
      }
    } catch (e) {}
    return '';
  }

  function openExternalUrl(url) {
    var safe = sanitizeUrl(url);
    if (!safe) return;
    try {
      if (typeof global.CSInterface === 'function') {
        var cs = new global.CSInterface();
        if (cs && typeof cs.openURLInDefaultBrowser === 'function') {
          cs.openURLInDefaultBrowser(safe);
          return;
        }
      }
    } catch (e) {}
    try {
      if (typeof global.open === 'function') {
        global.open(safe, '_blank');
      }
    } catch (e2) {}
  }

  function formatDate(iso) {
    if (!iso) return '';
    try {
      var d = new Date(iso);
      if (isNaN(d.getTime())) return '';
      return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
    } catch (e) {
      return '';
    }
  }

  /* --------------------------------------------------------------------------
     Normalization & Filtering of Remote Admin Messages
     -------------------------------------------------------------------------- */
  function normalizeCategory(raw) {
    var c = String(raw || 'announcement').toLowerCase().trim();
    if (VALID_CATEGORIES[c]) return c;
    if (c === 'security' || c === 'license' || c === 'policy' || c === 'warning' || c === 'critical' || c === 'maintenance') return 'important';
    if (c === 'release' || c === 'plugin_update') return 'update';
    return 'announcement';
  }

  function normalizeRemoteNotification(row) {
    if (!row || typeof row !== 'object') return null;
    var id = row.id ? String(row.id).trim() : '';
    var title = String(row.title || '').trim();
    var message = String(row.message != null ? row.message : (row.description || '')).trim();
    if (!id || !title) return null;

    var isActive = row.is_active !== undefined
      ? Boolean(row.is_active)
      : (row.status === 'published' || row.status === 'scheduled');
    if (!isActive) return null;

    var now = Date.now();
    var pubRaw = row.published_at || row.scheduled_for || row.created_at || null;
    if (pubRaw) {
      var pubMs = new Date(pubRaw).getTime();
      if (!isNaN(pubMs) && pubMs > now) return null;
    }
    if (row.expires_at) {
      var expMs = new Date(row.expires_at).getTime();
      if (!isNaN(expMs) && expMs <= now) return null;
    }

    var minVer = row.min_plugin_version || (row.target_audience === 'version' ? row.target_version : null);
    if (minVer && compareVersions(getInstalledVersion(), minVer) < 0) {
      return null;
    }

    return {
      id: id,
      title: title,
      message: message,
      category: normalizeCategory(row.category),
      publishedAt: pubRaw || new Date().toISOString(),
      expiresAt: row.expires_at || null,
      minPluginVersion: minVer || null,
      actionLabel: row.action_label ? String(row.action_label).trim().slice(0, 60) : '',
      actionUrl: sanitizeUrl(row.action_url || ''),
      source: 'remote'
    };
  }

  /* --------------------------------------------------------------------------
     Independent Product Update System Integration (Reuses window.__sfxUpdate)
     -------------------------------------------------------------------------- */
  function buildUpdateNotificationFromManifest(manifest) {
    if (!manifest || !manifest.latest_version) return null;
    var installed = getInstalledVersion();
    var latest = String(manifest.latest_version).trim();

    if (compareVersions(latest, installed) <= 0) {
      return null;
    }

    var notes = [];
    if (Array.isArray(manifest.changelog)) {
      for (var i = 0; i < manifest.changelog.length; i++) {
        if (manifest.changelog[i]) notes.push(String(manifest.changelog[i]).trim());
      }
    } else if (typeof manifest.release_notes === 'string' && manifest.release_notes.trim()) {
      notes.push(manifest.release_notes.trim());
    }

    var dlUrl = sanitizeUrl(manifest.download_url || 'https://sfxcomposer.in/downloads/auto.html');

    return {
      id: 'update-v' + latest,
      title: 'SFX Composer Pro v' + latest + ' Available',
      message: 'A new version of SFX Composer Pro is ready to install.',
      category: 'update',
      publishedAt: manifest.release_date || new Date().toISOString(),
      currentVersion: installed,
      latestVersion: latest,
      releaseNotes: notes,
      downloadUrl: dlUrl,
      manifest: manifest,
      source: 'update'
    };
  }

  function syncUpdateNotification(manifestOverride) {
    var manifest = manifestOverride || null;
    var upd = global.__sfxUpdate;
    if (!manifest && upd && typeof upd.getState === 'function') {
      var st = upd.getState();
      if (st && st.latestManifest) manifest = st.latestManifest;
      if (st && st.statusKind === 'error' && !manifest) {
        state.updateCheckStatus = 'error';
        state.updateCheckError = st.statusText || 'Unable to check for updates.';
      }
    }

    state.updateNotification = buildUpdateNotificationFromManifest(manifest);
    if (state.updateNotification) {
      state.updateCheckStatus = 'available';
      state.updateCheckError = '';
    } else {
      state.sessionDismissedUpdateVersion = '';
      if (manifest) {
        state.updateCheckStatus = 'latest';
        state.updateCheckError = '';
      } else if (state.updateCheckStatus !== 'error' && state.updateCheckStatus !== 'checking') {
        state.updateCheckStatus = 'latest';
      }
    }

    updateUnreadBadge();
    if (state.isOpen) renderPanelBody();
    return state.updateNotification;
  }

  function checkForUpdatesNow(isManual) {
    var upd = global.__sfxUpdate;
    if (!upd || typeof upd.checkForUpdates !== 'function') {
      state.updateCheckStatus = 'error';
      state.updateCheckError = 'Update service unavailable.';
      if (state.isOpen) renderPanelBody();
      return Promise.resolve({ ok: false, error: state.updateCheckError });
    }

    state.updateCheckStatus = 'checking';
    state.updateCheckError = '';
    if (state.isOpen) renderPanelBody();

    return Promise.resolve(upd.checkForUpdates({ manual: Boolean(isManual), force: true }))
      .then(function (res) {
        if (res && res.ok === false) {
          state.updateCheckStatus = 'error';
          state.updateCheckError = res.error || 'Unable to check for updates.';
        } else if (res && res.manifest) {
          syncUpdateNotification(res.manifest);
        } else {
          syncUpdateNotification();
        }
        if (state.isOpen) renderPanelBody();
        return res;
      })
      .catch(function (err) {
        state.updateCheckStatus = 'error';
        state.updateCheckError = (err && err.message) ? err.message : 'Unable to check for updates.';
        if (state.isOpen) renderPanelBody();
        return { ok: false, error: state.updateCheckError };
      });
  }

  /* --------------------------------------------------------------------------
     Supabase Fetching & Read-Receipt Sync (Graceful Offline Fallback)
     -------------------------------------------------------------------------- */
  function loadCachedRemoteItems() {
    try {
      var cached = JSON.parse(getStorage(STORAGE_KEYS.CACHE_ITEMS) || '[]');
      if (Array.isArray(cached)) {
        var valid = [];
        for (var i = 0; i < cached.length; i++) {
          var n = normalizeRemoteNotification(cached[i]);
          if (n) valid.push(n);
        }
        return valid;
      }
    } catch (e) {}
    return [];
  }

  function syncAccountReadsFromSupabase() {
    var supa = global.__sfxSupabase;
    var token = getAuthAccessToken();
    if (!supa || !token || typeof fetch !== 'function') return Promise.resolve();

    return fetch(
      supa.getUrl() + '/rest/v1/sfx_notification_reads?select=notification_id,read_at',
      {
        method: 'GET',
        headers: supa.getHeaders({ Authorization: 'Bearer ' + token })
      }
    )
      .then(function (res) { return res.ok ? res.json() : []; })
      .then(function (rows) {
        if (!Array.isArray(rows) || rows.length === 0) return;
        var map = getReadMap();
        var changed = false;
        for (var i = 0; i < rows.length; i++) {
          if (rows[i] && rows[i].notification_id && !map[rows[i].notification_id]) {
            map[rows[i].notification_id] = rows[i].read_at || Date.now();
            changed = true;
          }
        }
        if (changed) {
          saveReadMap(map);
          updateUnreadBadge();
        }
      })
      .catch(function () {});
  }

  function fetchNotifications(force) {
    if (!force && state.remoteItems.length > 0 && (Date.now() - state.lastFetchedAt) < 300000) {
      syncUpdateNotification();
      return Promise.resolve(getAllNotifications());
    }

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      state.offline = true;
      state.error = '';
      if (state.remoteItems.length === 0) {
        state.remoteItems = loadCachedRemoteItems();
      }
      syncUpdateNotification();
      return Promise.resolve(getAllNotifications());
    }

    var supa = global.__sfxSupabase;
    if (!supa || typeof supa.getUrl !== 'function' || typeof fetch !== 'function') {
      state.offline = true;
      state.remoteItems = loadCachedRemoteItems();
      syncUpdateNotification();
      return Promise.resolve(getAllNotifications());
    }

    state.loading = true;
    state.offline = false;
    state.error = '';

    var primaryUrl =
      supa.getUrl() +
      '/rest/v1/sfx_notifications?select=id,title,message,category,published_at,expires_at,min_plugin_version,action_label,action_url,is_active&is_active=eq.true&order=published_at.desc&limit=25';

    var legacyUrl =
      supa.getUrl() +
      '/rest/v1/creator_announcements?select=id,title,description,category,status,target_audience,target_version,published_at,scheduled_for,expires_at&order=published_at.desc.nullslast&limit=25';

    return fetch(primaryUrl, { method: 'GET', headers: supa.getHeaders() })
      .then(function (res) {
        if (res.status === 404) {
          return fetch(legacyUrl, { method: 'GET', headers: supa.getHeaders() });
        }
        return res;
      })
      .then(function (res) {
        if (!res || !res.ok) {
          throw new Error('Notification service unavailable (HTTP ' + (res ? res.status : 'ERR') + ')');
        }
        return res.json();
      })
      .then(function (rows) {
        var list = [];
        if (Array.isArray(rows)) {
          for (var i = 0; i < rows.length; i++) {
            var norm = normalizeRemoteNotification(rows[i]);
            if (norm) list.push(norm);
          }
        }
        state.remoteItems = list;
        state.lastFetchedAt = Date.now();
        setStorage(STORAGE_KEYS.CACHE_ITEMS, JSON.stringify(rows || []));
        return syncAccountReadsFromSupabase();
      })
      .catch(function (err) {
        state.offline = true;
        state.error = err && err.message ? err.message : 'Unable to reach notification service.';
        if (state.remoteItems.length === 0) {
          state.remoteItems = loadCachedRemoteItems();
        }
      })
      .then(function () {
        state.loading = false;
        syncUpdateNotification();
        updateUnreadBadge();
        if (state.isOpen) renderPanelBody();
        return getAllNotifications();
      });
  }

  function markAsRead(notificationId) {
    if (!notificationId) return Promise.resolve({ ok: false });
    if (String(notificationId).indexOf('update-v') === 0) {
      return Promise.resolve({ ok: false, reason: 'update_requires_install' });
    }

    var map = getReadMap();
    if (!map[notificationId]) {
      map[notificationId] = new Date().toISOString();
      saveReadMap(map);
      updateUnreadBadge();
    }

    // Auto-close the centered card if NO unread messages remain (and no pending un-dismissed update)
    var remainingUnread = getUnreadNotifications();
    var hasActionableUnread = false;
    for (var i = 0; i < remainingUnread.length; i++) {
      var item = remainingUnread[i];
      if (item.source === 'update') {
        if (state.sessionDismissedUpdateVersion !== item.latestVersion) {
          hasActionableUnread = true;
          break;
        }
      } else {
        hasActionableUnread = true;
        break;
      }
    }

    if (state.isOpen) {
      if (!hasActionableUnread) {
        closeModal();
      } else {
        renderPanelBody();
      }
    }

    var supa = global.__sfxSupabase;
    if (supa && typeof supa.rpc === 'function') {
      var token = getAuthAccessToken();
      var hdrs = token ? { Authorization: 'Bearer ' + token } : undefined;
      return supa
        .rpc(
          'sfx_mark_notification_read',
          {
            p_notification_id: notificationId,
            p_device_id: getDeviceId(),
            p_plugin_version: getInstalledVersion()
          },
          hdrs ? { headers: hdrs } : undefined
        )
        .catch(function () {
          return { ok: true, synced: false };
        });
    }
    return Promise.resolve({ ok: true, synced: false });
  }

  /* --------------------------------------------------------------------------
     Read / Unread Queries & Automatic Opening Rules (Scenarios A, B, C, D)
     -------------------------------------------------------------------------- */
  function isItemUnread(item) {
    if (!item) return false;
    if (item.source === 'update') {
      return compareVersions(item.latestVersion, getInstalledVersion()) > 0;
    }
    var map = getReadMap();
    return !map[item.id];
  }

  function getAllNotifications() {
    var list = [];
    if (state.updateNotification) {
      list.push(state.updateNotification);
    }
    for (var i = 0; i < state.remoteItems.length; i++) {
      list.push(state.remoteItems[i]);
    }
    return list;
  }

  function getUnreadNotifications() {
    var all = getAllNotifications();
    var out = [];
    for (var i = 0; i < all.length; i++) {
      if (isItemUnread(all[i])) out.push(all[i]);
    }
    return out;
  }

  function getUnreadCount() {
    return getUnreadNotifications().length;
  }

  function getUnseenNewUnreadIds() {
    var unread = getUnreadNotifications();
    var unseen = [];
    for (var i = 0; i < unread.length; i++) {
      var item = unread[i];
      if (item.source === 'update') {
        if (state.sessionDismissedUpdateVersion !== item.latestVersion && !state.sessionSeenUnreadIds[item.id]) {
          unseen.push(item.id);
        }
      } else if (!state.sessionSeenUnreadIds[item.id]) {
        unseen.push(item.id);
      }
    }
    return unseen;
  }

  function shouldAutoOpenOnLaunch() {
    var unseen = getUnseenNewUnreadIds();
    return unseen.length > 0;
  }

  function markCurrentUnreadAsSeenInSession() {
    var unread = getUnreadNotifications();
    for (var i = 0; i < unread.length; i++) {
      state.sessionSeenUnreadIds[unread[i].id] = true;
    }
  }

  function evaluateLaunchNotifications() {
    syncUpdateNotification();
    updateUnreadBadge();
    if (shouldAutoOpenOnLaunch()) {
      markCurrentUnreadAsSeenInSession();
      state.sessionDismissedPanel = false;
      openModal();
      return true;
    }
    return false;
  }

  function remindUpdateLater(version) {
    var ver = version || (state.updateNotification ? state.updateNotification.latestVersion : '');
    state.sessionDismissedUpdateVersion = String(ver || '');
    if (ver) state.sessionSeenUnreadIds['update-v' + ver] = true;
    closeModal();
  }

  function dismissForCurrentSession() {
    state.sessionDismissedPanel = true;
    markCurrentUnreadAsSeenInSession();
    closeModal();
  }

  /* --------------------------------------------------------------------------
     UI Rendering (Centered Floating Rounded-Square Card)
     -------------------------------------------------------------------------- */
  function updateUnreadBadge() {
    if (typeof document === 'undefined') return;
    var count = getUnreadCount();
    var ids = ['sfx-hm-ann-badge', 'sfx-nc-badge'];
    for (var i = 0; i < ids.length; i++) {
      var el = document.getElementById(ids[i]);
      if (!el) continue;
      el.style.display = count > 0 ? '' : 'none';
      el.textContent = count > 9 ? '9+' : String(count);
    }
  }

  function getCategoryLabel(cat) {
    if (cat === 'update') return 'Update Notice';
    if (cat === 'important') return 'Important';
    return 'Announcement';
  }

  function ensureModalDom() {
    if (typeof document === 'undefined' || !document.body) return null;
    var backdrop = document.getElementById('sfx-nc-backdrop');
    if (backdrop) return backdrop;

    backdrop = document.createElement('div');
    backdrop.id = 'sfx-nc-backdrop';
    backdrop.className = 'sfx-nc-backdrop';
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.setAttribute('aria-label', 'SFX Composer Notification & Update Center');

    backdrop.innerHTML =
      '<div class="sfx-nc-panel" id="sfx-nc-panel">' +
      '  <div class="sfx-nc-header">' +
      '    <div class="sfx-nc-header-left">' +
      '      <span class="sfx-nc-brand-dot" aria-hidden="true">' +
      '        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>' +
      '      </span>' +
      '      <div class="sfx-nc-title-wrap">' +
      '        <h3 class="sfx-nc-title">Messages &amp; Updates</h3>' +
      '      </div>' +
      '    </div>' +
      '    <button type="button" class="sfx-nc-close" id="sfx-nc-close" aria-label="Close" title="Close">' +
      '      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>' +
      '    </button>' +
      '  </div>' +
      '  <div class="sfx-nc-body" id="sfx-nc-body"></div>' +
      '  <div class="sfx-nc-footer">' +
      '    <span class="sfx-nc-status" id="sfx-nc-status">SFX Composer v' + escapeHtml(getInstalledVersion()) + '</span>' +
      '    <span>sfxcomposer.in</span>' +
      '  </div>' +
      '</div>';

    document.body.appendChild(backdrop);

    backdrop.querySelector('#sfx-nc-close').addEventListener('click', function () {
      dismissForCurrentSession();
    });

    backdrop.addEventListener('click', function (ev) {
      if (ev.target === backdrop) {
        dismissForCurrentSession();
      }
    });

    return backdrop;
  }

  function renderUpdateSection() {
    var box = document.createElement('section');
    var updNotif = state.updateNotification;
    var installed = getInstalledVersion();
    var latestLabel = updNotif ? ('v' + updNotif.latestVersion) : ('v' + installed);
    box.className = 'sfx-nc-update-box' + (updNotif ? ' is-available' : '');
    box.id = 'sfx-nc-update-section';

    var badgeClass = 'is-latest';
    var badgeText = "You're up to date";
    if (state.updateCheckStatus === 'checking') {
      badgeClass = 'is-available';
      badgeText = 'Checking…';
    } else if (updNotif) {
      badgeClass = 'is-available';
      badgeText = 'Update Available';
    } else if (state.updateCheckStatus === 'error') {
      badgeClass = 'is-error';
      badgeText = 'Check Failed';
    }

    var head = document.createElement('div');
    head.className = 'sfx-nc-sec-head';
    head.innerHTML =
      '<span class="sfx-nc-sec-title">Product Updates</span>' +
      '<span class="sfx-nc-badge-pill ' + badgeClass + '">' + escapeHtml(badgeText) + '</span>';
    box.appendChild(head);

    var vGrid = document.createElement('div');
    vGrid.className = 'sfx-nc-version-grid';
    vGrid.innerHTML =
      '<div><div class="sfx-nc-ver-label">Installed Version</div><div class="sfx-nc-ver-val">v' + escapeHtml(installed) + '</div></div>' +
      '<div><div class="sfx-nc-ver-label">Latest Version</div><div class="sfx-nc-ver-val' + (updNotif ? ' is-latest' : '') + '">' + escapeHtml(latestLabel) + '</div></div>';
    box.appendChild(vGrid);

    if (state.updateCheckStatus === 'error' && state.updateCheckError) {
      var errP = document.createElement('p');
      errP.className = 'sfx-nc-card-msg';
      errP.style.color = '#fca5a5';
      errP.textContent = state.updateCheckError;
      box.appendChild(errP);
    } else if (updNotif) {
      var desc = document.createElement('p');
      desc.className = 'sfx-nc-card-msg';
      desc.textContent = updNotif.message;
      box.appendChild(desc);

      if (updNotif.releaseNotes && updNotif.releaseNotes.length > 0) {
        var ul = document.createElement('ul');
        ul.className = 'sfx-nc-notes';
        for (var n = 0; n < updNotif.releaseNotes.length; n++) {
          var li = document.createElement('li');
          li.textContent = updNotif.releaseNotes[n];
          ul.appendChild(li);
        }
        box.appendChild(ul);
      }
    } else {
      var okP = document.createElement('p');
      okP.className = 'sfx-nc-card-msg';
      okP.textContent = "You're running the latest official release of SFX Composer Pro.";
      box.appendChild(okP);
    }

    var actions = document.createElement('div');
    actions.className = 'sfx-nc-actions';

    if (updNotif) {
      var installBtn = document.createElement('button');
      installBtn.type = 'button';
      installBtn.className = 'sfx-nc-btn is-primary';
      installBtn.textContent = 'Download / Install Update';
      installBtn.addEventListener('click', function () {
        if (global.__sfxUpdate && typeof global.__sfxUpdate.startGuidedUpdate === 'function' && updNotif.manifest) {
          closeModal();
          global.__sfxUpdate.startGuidedUpdate(updNotif.manifest);
        } else if (global.__sfxUpdate && typeof global.__sfxUpdate.openWebsiteDownload === 'function') {
          global.__sfxUpdate.openWebsiteDownload();
        } else if (updNotif.downloadUrl) {
          openExternalUrl(updNotif.downloadUrl);
        }
      });
      actions.appendChild(installBtn);

      var laterBtn = document.createElement('button');
      laterBtn.type = 'button';
      laterBtn.className = 'sfx-nc-btn is-ghost';
      laterBtn.textContent = 'Remind Me Later';
      laterBtn.addEventListener('click', function () {
        remindUpdateLater(updNotif.latestVersion);
      });
      actions.appendChild(laterBtn);
    }

    var checkBtn = document.createElement('button');
    checkBtn.type = 'button';
    checkBtn.className = 'sfx-nc-btn';
    checkBtn.id = 'sfx-nc-check-updates';
    checkBtn.disabled = state.updateCheckStatus === 'checking';
    checkBtn.textContent = state.updateCheckStatus === 'checking'
      ? 'Checking…'
      : (state.updateCheckStatus === 'error' ? 'Retry Check' : 'Check for Updates');
    checkBtn.addEventListener('click', function () {
      checkForUpdatesNow(true);
    });
    actions.appendChild(checkBtn);

    box.appendChild(actions);
    return box;
  }

  function filterRemoteMessages(items) {
    var f = state.activeFilter || 'all';
    if (f === 'all') return items;
    var out = [];
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      if (f === 'unread' && isItemUnread(it)) out.push(it);
      else if (f === it.category) out.push(it);
    }
    return out;
  }

  function renderMessageCard(item) {
    var unread = isItemUnread(item);
    var card = document.createElement('article');
    card.className = 'sfx-nc-card is-' + item.category + (unread ? ' is-unread' : '');
    card.setAttribute('data-notif-id', item.id);

    var meta = document.createElement('div');
    meta.className = 'sfx-nc-card-meta';
    meta.innerHTML =
      '<div class="sfx-nc-pill-group">' +
      (unread ? '<span class="sfx-nc-unread-dot" title="Unread" aria-label="Unread"></span>' : '') +
      '  <span class="sfx-nc-cat is-' + escapeHtml(item.category) + '">' + escapeHtml(getCategoryLabel(item.category)) + '</span>' +
      '</div>' +
      '<span class="sfx-nc-date">' + escapeHtml(formatDate(item.publishedAt)) + '</span>';
    card.appendChild(meta);

    var title = document.createElement('h4');
    title.className = 'sfx-nc-card-title';
    title.textContent = item.title;
    card.appendChild(title);

    if (item.message) {
      var msg = document.createElement('p');
      msg.className = 'sfx-nc-card-msg';
      msg.textContent = item.message;
      card.appendChild(msg);
    }

    var actions = document.createElement('div');
    actions.className = 'sfx-nc-actions';

    if (unread) {
      var readBtn = document.createElement('button');
      readBtn.type = 'button';
      readBtn.className = 'sfx-nc-btn is-primary';
      readBtn.textContent = 'Mark as Read';
      readBtn.addEventListener('click', function () {
        markAsRead(item.id);
      });
      actions.appendChild(readBtn);
    } else {
      var readTag = document.createElement('span');
      readTag.className = 'sfx-nc-read-label';
      readTag.textContent = 'Read';
      actions.appendChild(readTag);
    }

    if (item.actionUrl) {
      var actBtn = document.createElement('button');
      actBtn.type = 'button';
      actBtn.className = 'sfx-nc-btn';
      actBtn.textContent = item.actionLabel || 'Learn More';
      actBtn.addEventListener('click', function () {
        openExternalUrl(item.actionUrl);
      });
      actions.appendChild(actBtn);
    }

    card.appendChild(actions);
    return card;
  }

  function renderPanelBody() {
    if (typeof document === 'undefined') return;
    var backdrop = document.getElementById('sfx-nc-backdrop');
    if (!backdrop) return;

    var statusEl = backdrop.querySelector('#sfx-nc-status');
    if (statusEl) {
      var verText = 'SFX Composer Pro v' + getInstalledVersion();
      if (state.loading) statusEl.textContent = verText + ' · Syncing messages…';
      else if (state.offline) statusEl.textContent = verText + ' · Offline mode';
      else statusEl.textContent = verText;
    }

    var body = backdrop.querySelector('#sfx-nc-body');
    if (!body) return;
    body.innerHTML = '';

    // 1. Always render independent Product Updates section
    body.appendChild(renderUpdateSection());

    // 2. Render Admin Messages & Announcements section
    var msgSection = document.createElement('section');
    msgSection.className = 'sfx-nc-msg-section';

    var msgHead = document.createElement('div');
    msgHead.className = 'sfx-nc-msg-header';

    var unreadMsgCount = 0;
    for (var u = 0; u < state.remoteItems.length; u++) {
      if (isItemUnread(state.remoteItems[u])) unreadMsgCount++;
    }

    var titleSpan = document.createElement('span');
    titleSpan.className = 'sfx-nc-sec-title';
    titleSpan.textContent = unreadMsgCount > 0 ? ('Messages & Announcements (' + unreadMsgCount + ')') : 'Messages & Announcements';
    msgHead.appendChild(titleSpan);
    msgSection.appendChild(msgHead);

    var tabs = document.createElement('div');
    tabs.className = 'sfx-nc-tabs';
    tabs.setAttribute('role', 'tablist');
    var filters = [
      { id: 'all', label: 'All' },
      { id: 'unread', label: 'Unread' },
      { id: 'announcement', label: 'Announcements' },
      { id: 'important', label: 'Important' }
    ];
    for (var f = 0; f < filters.length; f++) {
      (function (flt) {
        var b = document.createElement('button');
        b.type = 'button';
        b.setAttribute('role', 'tab');
        b.setAttribute('aria-selected', state.activeFilter === flt.id ? 'true' : 'false');
        b.className = 'sfx-nc-tab' + (state.activeFilter === flt.id ? ' is-active' : '');
        b.textContent = flt.label;
        b.addEventListener('click', function () {
          state.activeFilter = flt.id;
          renderPanelBody();
        });
        tabs.appendChild(b);
      })(filters[f]);
    }
    msgSection.appendChild(tabs);

    var listWrap = document.createElement('div');
    listWrap.className = 'sfx-nc-messages-list';
    var items = filterRemoteMessages(state.remoteItems);

    if (items.length === 0) {
      var empty = document.createElement('div');
      empty.className = 'sfx-nc-empty';
      empty.innerHTML =
        '<div class="sfx-nc-empty-title">No ' + (state.activeFilter === 'unread' ? 'unread ' : '') + 'messages</div>' +
        '<div class="sfx-nc-empty-sub">Announcements and notices will appear here.</div>';
      listWrap.appendChild(empty);
    } else {
      for (var i = 0; i < items.length; i++) {
        listWrap.appendChild(renderMessageCard(items[i]));
      }
    }
    msgSection.appendChild(listWrap);
    body.appendChild(msgSection);
  }

  function openModal() {
    var backdrop = ensureModalDom();
    state.isOpen = true;
    syncUpdateNotification();
    if (backdrop) {
      renderPanelBody();
      backdrop.classList.add('is-open');
    }
    // Retrieve fresh update info independently when opened if not yet checked
    if (state.updateCheckStatus === 'idle' && global.__sfxUpdate && typeof global.__sfxUpdate.checkForUpdates === 'function') {
      checkForUpdatesNow(false);
    }
  }

  function closeModal() {
    state.isOpen = false;
    var backdrop = typeof document !== 'undefined' ? document.getElementById('sfx-nc-backdrop') : null;
    if (backdrop) {
      backdrop.classList.remove('is-open');
    }
  }

  function toggleModal() {
    if (state.isOpen) {
      dismissForCurrentSession();
    } else {
      openModal();
    }
  }

  /* --------------------------------------------------------------------------
     Lifecycle & Startup / Background Detection
     -------------------------------------------------------------------------- */
  function startBackgroundChecks() {
    if (pollTimerId || typeof setTimeout !== 'function') return;

    setTimeout(function () {
      fetchNotifications(true)
        .then(function () {
          evaluateLaunchNotifications();
        })
        .catch(function () {});
    }, 1800);

    if (typeof setInterval === 'function') {
      pollTimerId = setInterval(function () {
        if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
        fetchNotifications(true)
          .then(function () {
            // Scenario B: If a genuinely NEW unread message arrived later, open automatically
            evaluateLaunchNotifications();
          })
          .catch(function () {});
      }, 5 * 60 * 1000);
      if (pollTimerId && typeof pollTimerId.unref === 'function') {
        pollTimerId.unref();
      }
    }
  }

  var api = {
    openModal: openModal,
    closeModal: closeModal,
    dismissForCurrentSession: dismissForCurrentSession,
    toggleModal: toggleModal,
    fetchNotifications: fetchNotifications,
    fetchAnnouncements: fetchNotifications,
    checkForUpdatesNow: checkForUpdatesNow,
    markAsRead: markAsRead,
    remindUpdateLater: remindUpdateLater,
    syncUpdateNotification: syncUpdateNotification,
    evaluateLaunchNotifications: evaluateLaunchNotifications,
    shouldAutoOpenOnLaunch: shouldAutoOpenOnLaunch,
    getAllNotifications: getAllNotifications,
    getItems: getAllNotifications,
    getUnreadNotifications: getUnreadNotifications,
    getUnreadCount: getUnreadCount,
    isItemUnread: isItemUnread,
    sanitizeUrl: sanitizeUrl,
    compareVersions: compareVersions,
    normalizeRemoteNotification: normalizeRemoteNotification,
    getState: function () {
      return {
        isOpen: state.isOpen,
        loading: state.loading,
        offline: state.offline,
        error: state.error,
        activeFilter: state.activeFilter,
        unreadCount: getUnreadCount(),
        hasUpdate: Boolean(state.updateNotification),
        updateCheckStatus: state.updateCheckStatus,
        updateCheckError: state.updateCheckError,
        sessionDismissedPanel: state.sessionDismissedPanel,
        sessionDismissedUpdateVersion: state.sessionDismissedUpdateVersion
      };
    },
    _resetSessionForTest: function () {
      state.isOpen = false;
      state.sessionDismissedPanel = false;
      state.sessionDismissedUpdateVersion = '';
      state.sessionSeenUnreadIds = {};
    },
    _setRemoteItemsForTest: function (rows) {
      var list = [];
      for (var i = 0; i < (rows || []).length; i++) {
        var norm = normalizeRemoteNotification(rows[i]);
        if (norm) list.push(norm);
      }
      state.remoteItems = list;
      updateUnreadBadge();
    }
  };

  if (typeof window !== 'undefined') {
    window.__sfxNotificationCenter = api;
    window.__sfxAnnouncements = api;
    if (typeof document !== 'undefined') {
      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', startBackgroundChecks);
      } else {
        startBackgroundChecks();
      }
    }
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : global);
