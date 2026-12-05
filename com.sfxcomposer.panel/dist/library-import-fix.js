/*!
 * SFX Composer — Proprietary Adobe CEP Plugin (library-import-fix.js)
 * Original Owner: SFX Composer | Official Domain: https://sfxcomposer.in/
 * Copyright (c) 2026 SFX Composer. All Rights Reserved.
 * Proprietary software. Preserve original ownership attribution.
 */
/* ==========================================================================
   SFX COMPOSER — MAIN SFX LIBRARY FOLDER IMPORT REPAIR
   Scope: Main SFX Library only (services.fs, services.bridge fs.pickFolder,
   services.library.addLocation & rescan). Does not touch Preset Library or
   unrelated modules.
   ========================================================================== */

(function () {
  'use strict';

  var AUDIO_EXTS = {
    wav: 1, aif: 1, aiff: 1, mp3: 1, m4a: 1, flac: 1, aac: 1, ogg: 1, opus: 1
  };

  var importState = {
    active: false,
    folderName: '',
    totalDiscovered: 0,
    supportedAudio: 0,
    processed: 0,
    imported: 0,
    skipped: 0,
    failed: 0,
    failedFiles: [],
    unreadableFolders: [],
    errorMessage: '',
    cancelled: false,
    visible: false
  };

  var barEl = null;
  var dom = { title: null, detail: null, cancelBtn: null, retryBtn: null, dismissBtn: null };
  var statusListeners = [];

  function normalizeFolderPath(p) {
    if (typeof p !== 'string') return '';
    var s = p.trim();
    if (!s) return '';
    if (s.indexOf('file://') === 0) {
      s = s.slice(7);
      try { s = decodeURIComponent(s); } catch (e) {}
      if (/^\/[a-zA-Z]:/.test(s)) s = s.slice(1);
    }
    var slash = s.replace(/\\/g, '/');
    // Strip trailing slashes except for root "/" or "C:/"
    if (/^[a-zA-Z]:\/+$/.test(slash)) {
      return slash.slice(0, 3);
    }
    if (slash.length > 1) {
      slash = slash.replace(/\/+$/, '');
    }
    return slash;
  }

  function pathBaseName(p) {
    var norm = normalizeFolderPath(p);
    var parts = norm.split('/').filter(Boolean);
    return parts.length ? parts[parts.length - 1] : norm;
  }

  function isSameOrNestedPath(a, b) {
    var na = normalizeFolderPath(a).toLowerCase();
    var nb = normalizeFolderPath(b).toLowerCase();
    if (!na || !nb) return false;
    if (na === nb) return true;
    var aPrefix = na.endsWith('/') ? na : na + '/';
    var bPrefix = nb.endsWith('/') ? nb : nb + '/';
    return nb.indexOf(aPrefix) === 0 || na.indexOf(bPrefix) === 0;
  }

  function emitImportState() {
    renderBar();
    var snap = getImportState();
    for (var i = 0; i < statusListeners.length; i++) {
      try { statusListeners[i](snap); } catch (e) {}
    }
  }

  function getImportState() {
    return {
      active: importState.active,
      folderName: importState.folderName,
      totalDiscovered: importState.totalDiscovered,
      supportedAudio: importState.supportedAudio,
      processed: importState.processed,
      imported: importState.imported,
      skipped: importState.skipped,
      failed: importState.failed,
      failedFiles: importState.failedFiles.slice(),
      unreadableFolders: importState.unreadableFolders.slice(),
      errorMessage: importState.errorMessage,
      cancelled: importState.cancelled,
      visible: importState.visible
    };
  }

  function ensureBarMounted() {
    if (typeof document === 'undefined') return null;
    if (!barEl) {
      barEl = document.createElement('div');
      barEl.className = 'sfx-lib-import-bar';
      barEl.innerHTML =
        '<div class="sfx-lib-import-bar__info">' +
        '  <div class="sfx-lib-import-bar__title"></div>' +
        '  <div class="sfx-lib-import-bar__detail"></div>' +
        '</div>' +
        '<div class="sfx-lib-import-bar__actions">' +
        '  <button type="button" class="sfx-lib-import-bar__btn" data-imp-cancel="1">Cancel</button>' +
        '  <button type="button" class="sfx-lib-import-bar__btn sfx-lib-import-bar__btn--primary" data-imp-retry="1">Retry Failed</button>' +
        '  <button type="button" class="sfx-lib-import-bar__btn" data-imp-dismiss="1">Dismiss</button>' +
        '</div>';
      dom.title = barEl.querySelector('.sfx-lib-import-bar__title');
      dom.detail = barEl.querySelector('.sfx-lib-import-bar__detail');
      dom.cancelBtn = barEl.querySelector('[data-imp-cancel]');
      dom.retryBtn = barEl.querySelector('[data-imp-retry]');
      dom.dismissBtn = barEl.querySelector('[data-imp-dismiss]');

      dom.cancelBtn.addEventListener('click', function () {
        var svc = window.__sfxServices;
        if (svc && svc.library && typeof svc.library.abortScan === 'function') {
          importState.cancelled = true;
          svc.library.abortScan();
          importState.active = false;
          emitImportState();
        }
      });

      dom.retryBtn.addEventListener('click', function () {
        retryFailedFiles();
      });

      dom.dismissBtn.addEventListener('click', function () {
        importState.visible = false;
        importState.errorMessage = '';
        renderBar();
      });
    }

    var libRoot = document.querySelector('.sfx-library');
    if (libRoot && barEl.parentNode !== libRoot) {
      libRoot.insertBefore(barEl, libRoot.firstChild || null);
    }
    return barEl;
  }

  function renderBar() {
    if (typeof document === 'undefined') return;
    var el = ensureBarMounted();
    if (!el) return;

    var hasErrors = !!(importState.errorMessage || importState.failed > 0 || importState.unreadableFolders.length > 0);
    el.classList.toggle('is-visible', !!importState.visible);
    el.classList.toggle('is-error', !importState.active && hasErrors);

    if (dom.title) {
      if (importState.active) {
        dom.title.textContent = 'Importing ' + (importState.folderName || 'folder') + '…';
      } else if (importState.errorMessage) {
        dom.title.textContent = 'Folder import issue';
      } else if (importState.cancelled) {
        dom.title.textContent = 'Import cancelled (' + (importState.folderName || 'folder') + ')';
      } else if (hasErrors) {
        dom.title.textContent = 'Import finished with warnings';
      } else {
        dom.title.textContent = 'Import complete';
      }
    }

    if (dom.detail) {
      if (importState.errorMessage) {
        dom.detail.textContent = importState.errorMessage;
      } else {
        var parts = [
          importState.totalDiscovered + ' discovered',
          importState.supportedAudio + ' audio',
          importState.imported + ' imported'
        ];
        if (importState.skipped > 0) parts.push(importState.skipped + ' skipped');
        if (importState.failed > 0) parts.push(importState.failed + ' failed');
        if (importState.unreadableFolders.length > 0) parts.push(importState.unreadableFolders.length + ' unreadable folder(s)');
        dom.detail.textContent = parts.join(' · ');
      }
    }

    if (dom.cancelBtn) dom.cancelBtn.style.display = importState.active ? '' : 'none';
    if (dom.retryBtn) dom.retryBtn.style.display = (!importState.active && importState.failedFiles.length > 0) ? '' : 'none';
    if (dom.dismissBtn) dom.dismissBtn.style.display = importState.active ? 'none' : '';
  }

  function patchFs(fsWrapper) {
    if (!fsWrapper || fsWrapper.__sfxImportPatched) return;
    fsWrapper.__sfxImportPatched = true;

    fsWrapper.__unreadableErrors = [];

    fsWrapper.readDirectory = async function (dirPath) {
      var target = normalizeFolderPath(dirPath) || dirPath;
      var nodeFs = this.fs;
      var self = this;

      try {
        var raw = await nodeFs.readdir(target, { withFileTypes: true });
        if (!Array.isArray(raw)) return [];

        var out = [];
        for (var i = 0; i < raw.length; i++) {
          var entry = raw[i];
          if (typeof entry === 'string') {
            // Node < 10.10 fallback where withFileTypes is ignored
            var st = await self.stat(self.join(target, entry));
            if (st) {
              // Use nodeFs.stat directly to distinguish dir vs file
              try {
                var fullSt = await nodeFs.stat(self.join(target, entry));
                if (fullSt.isDirectory() || fullSt.isFile()) {
                  out.push({ name: entry, isDirectory: fullSt.isDirectory() });
                }
              } catch (eStat) {}
            }
            continue;
          }

          if (entry.isDirectory && entry.isDirectory()) {
            out.push({ name: entry.name, isDirectory: true });
          } else if (entry.isFile && entry.isFile()) {
            out.push({ name: entry.name, isDirectory: false });
          } else if (entry.isSymbolicLink && entry.isSymbolicLink()) {
            try {
              var linkStat = await nodeFs.stat(self.join(target, entry.name));
              if (linkStat.isDirectory() || linkStat.isFile()) {
                out.push({ name: entry.name, isDirectory: linkStat.isDirectory(), isSymlink: true });
              }
            } catch (eLink) {
              fsWrapper.__unreadableErrors.push({ path: self.join(target, entry.name), reason: eLink && eLink.message ? eLink.message : 'Broken symlink' });
            }
          }
        }
        return out;
      } catch (err) {
        fsWrapper.__unreadableErrors.push({
          path: target,
          reason: err && err.code ? (err.code + ': ' + err.message) : String(err && err.message || err)
        });
        return [];
      }
    };

    var origWriteTextAtomic = typeof fsWrapper.writeTextAtomic === 'function'
      ? fsWrapper.writeTextAtomic.bind(fsWrapper)
      : null;

    fsWrapper.writeTextAtomic = async function (targetPath, text) {
      var nodeFs = this.fs;
      var maxAttempts = 4;
      for (var attempt = 1; attempt <= maxAttempts; attempt++) {
        try {
          if (origWriteTextAtomic) {
            return await origWriteTextAtomic(targetPath, text);
          }
          var tmp = targetPath + '.' + Date.now().toString(36) + '.tmp';
          await nodeFs.writeFile(tmp, text, 'utf8');
          await nodeFs.rename(tmp, targetPath);
          return;
        } catch (err) {
          var code = err && err.code ? String(err.code) : '';
          var retryable = code === 'EPERM' || code === 'EBUSY' || code === 'EACCES';
          if (retryable && attempt < maxAttempts) {
            await new Promise(function (r) { setTimeout(r, 25 * attempt); });
            continue;
          }
          if (retryable && nodeFs && typeof nodeFs.writeFile === 'function') {
            // Windows Defender / indexer lock fallback after retries
            await nodeFs.writeFile(targetPath, text, 'utf8');
            return;
          }
          throw err;
        }
      }
    };
  }

  function pickFolderViaCep(promptText, startPath) {
    return new Promise(function (resolve) {
      try {
        if (typeof window !== 'undefined' && window.cep && window.cep.fs && typeof window.cep.fs.showOpenDialogEx === 'function') {
          var res = window.cep.fs.showOpenDialogEx(false, true, promptText || 'Choose a folder of sound effects', startPath || '', []);
          if (res && res.err === 0 && Array.isArray(res.data) && res.data.length > 0 && res.data[0]) {
            resolve({ path: normalizeFolderPath(res.data[0]) });
            return;
          }
          resolve({ path: null });
          return;
        }
      } catch (e) {}
      resolve({ path: null });
    });
  }

  function patchBridge(bridge) {
    if (!bridge || bridge.__sfxImportBridgePatched || typeof bridge.invoke !== 'function') return;
    bridge.__sfxImportBridgePatched = true;
    var origInvoke = bridge.invoke.bind(bridge);

    bridge.invoke = async function (cmd, params) {
      if (cmd !== 'fs.pickFolder') {
        return origInvoke(cmd, params);
      }

      var promptText = params && params.prompt ? String(params.prompt) : 'Choose a folder of sound effects';
      var startPath = params && params.startPath ? String(params.startPath) : '';

      try {
        var hostRes = await origInvoke(cmd, params);
        if (hostRes && hostRes.path) {
          return { path: normalizeFolderPath(hostRes.path) };
        }
        return hostRes;
      } catch (hostErr) {
        // Fallback to native CEP folder dialog when ExtendScript host is unavailable/modal
        var cepRes = await pickFolderViaCep(promptText, startPath);
        if (cepRes && cepRes.path) {
          return cepRes;
        }
        importState.errorMessage = 'Could not open folder picker: ' + (hostErr && hostErr.message ? hostErr.message : 'Host unavailable');
        importState.visible = true;
        emitImportState();
        throw hostErr;
      }
    };
  }

  async function retryFailedFiles() {
    var svc = window.__sfxServices;
    if (!svc || !svc.library || typeof svc.library.rescan !== 'function') return;
    importState.errorMessage = '';
    importState.failed = 0;
    importState.failedFiles = [];
    importState.unreadableFolders = [];
    await svc.library.rescan();
  }

  function patchLibrary(library, fsWrapper) {
    if (!library || library.__sfxImportLibPatched) return;
    library.__sfxImportLibPatched = true;

    var origAddLocation = typeof library.addLocation === 'function' ? library.addLocation.bind(library) : null;
    var origRescan = typeof library.rescan === 'function' ? library.rescan.bind(library) : null;

    if (origAddLocation) {
      library.addLocation = async function (folderPath, label) {
        var norm = normalizeFolderPath(folderPath);
        if (!norm) {
          importState.errorMessage = 'Invalid or empty folder path.';
          importState.visible = true;
          emitImportState();
          return null;
        }

        // Validate folder existence and readability before registering
        try {
          var exists = await fsWrapper.exists(norm);
          if (!exists) {
            importState.errorMessage = 'Folder does not exist or is inaccessible: ' + norm;
            importState.visible = true;
            emitImportState();
            return null;
          }
          // Probe directory readability
          if (fsWrapper.fs && typeof fsWrapper.fs.readdir === 'function') {
            await fsWrapper.fs.readdir(norm);
          }
        } catch (err) {
          importState.errorMessage = 'Cannot access "' + pathBaseName(norm) + '": ' + (err && err.message ? err.message : 'Permission denied');
          importState.visible = true;
          emitImportState();
          return null;
        }

        // Duplicate / nested path check with normalized trailing slashes
        var existing = Array.isArray(this.locations) ? this.locations : [];
        for (var i = 0; i < existing.length; i++) {
          if (isSameOrNestedPath(existing[i].path, norm)) {
            return null;
          }
        }

        importState.folderName = label || pathBaseName(norm);
        importState.errorMessage = '';
        return origAddLocation(norm, label || pathBaseName(norm));
      };
    }

    if (origRescan) {
      library.rescan = async function () {
        if (fsWrapper) fsWrapper.__unreadableErrors = [];
        var prevAssetCount = Array.isArray(this.assets) ? this.assets.length : 0;
        var locs = Array.isArray(this.locations) ? this.locations : [];
        importState.active = true;
        importState.cancelled = false;
        importState.errorMessage = '';
        importState.folderName = importState.folderName || (locs.length ? locs[locs.length - 1].label : 'Library');
        importState.totalDiscovered = 0;
        importState.supportedAudio = 0;
        importState.processed = 0;
        importState.imported = 0;
        importState.skipped = 0;
        importState.failed = 0;
        importState.failedFiles = [];
        importState.unreadableFolders = [];
        importState.visible = true;
        emitImportState();

        var unsub = typeof this.subscribe === 'function'
          ? this.subscribe(function (snap) {
              if (!snap || !snap.status) return;
              if (snap.status.kind === 'scanning' && snap.status.progress) {
                var p = snap.status.progress;
                importState.folderName = p.locationLabel || importState.folderName;
                importState.processed = Number(p.examined || 0);
                importState.supportedAudio = Number(p.examined || 0);
                importState.totalDiscovered = Math.max(importState.totalDiscovered, importState.processed);
                renderBar();
              }
            })
          : null;

        try {
          var result = await origRescan();
          var nextCount = Array.isArray(this.assets) ? this.assets.length : 0;
          importState.active = false;
          importState.supportedAudio = nextCount;
          importState.totalDiscovered = Math.max(importState.totalDiscovered, nextCount);
          importState.imported = Math.max(0, nextCount - prevAssetCount) || nextCount;

          if (this.status && this.status.kind === 'error') {
            importState.errorMessage = this.status.message || 'Scan failed.';
          }
          if (fsWrapper && Array.isArray(fsWrapper.__unreadableErrors) && fsWrapper.__unreadableErrors.length > 0) {
            importState.unreadableFolders = fsWrapper.__unreadableErrors.slice();
            importState.failed = fsWrapper.__unreadableErrors.length;
            importState.failedFiles = fsWrapper.__unreadableErrors.slice();
          }
          if (this.status && this.status.kind === 'idle' && importState.cancelled) {
            importState.visible = true;
          } else if (!importState.errorMessage && importState.failed === 0 && importState.unreadableFolders.length === 0) {
            // Auto-hide clean success after a brief moment so UI stays uncluttered
            setTimeout(function () {
              if (!importState.active && !importState.errorMessage && importState.failed === 0) {
                importState.visible = false;
                renderBar();
              }
            }, 3500);
          }
          emitImportState();
          return result;
        } catch (err) {
          importState.active = false;
          importState.errorMessage = err && err.message ? err.message : 'Folder import failed';
          emitImportState();
          throw err;
        } finally {
          if (typeof unsub === 'function') {
            try { unsub(); } catch (e) {}
          }
        }
      };
    }

    library.retryFailedImport = retryFailedFiles;
    library.getImportStatus = getImportState;
  }

  function applyPatches(services) {
    if (!services || typeof services !== 'object') return;
    if (services.fs) patchFs(services.fs);
    if (services.bridge) patchBridge(services.bridge);
    if (services.library && services.fs) patchLibrary(services.library, services.fs);
  }

  if (typeof window !== 'undefined') {
    var currentServices = window.__sfxServices;
    if (currentServices) {
      applyPatches(currentServices);
    }
    try {
      Object.defineProperty(window, '__sfxServices', {
        configurable: true,
        enumerable: true,
        get: function () { return currentServices; },
        set: function (val) {
          currentServices = val;
          applyPatches(val);
        }
      });
    } catch (e) {
      // Fallback poll if property already non-configurable
      var t = setInterval(function () {
        if (window.__sfxServices) {
          clearInterval(t);
          applyPatches(window.__sfxServices);
        }
      }, 50);
    }

    window.__sfxLibraryImport = {
      normalizeFolderPath: normalizeFolderPath,
      getImportState: getImportState,
      subscribe: function (fn) {
        statusListeners.push(fn);
        return function () {
          statusListeners = statusListeners.filter(function (f) { return f !== fn; });
        };
      },
      retryFailed: retryFailedFiles,
      applyPatches: applyPatches
    };
  }
})();
