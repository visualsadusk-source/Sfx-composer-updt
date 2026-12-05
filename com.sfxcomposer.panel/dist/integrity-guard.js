/*!
 * SFX Composer Pro — Runtime File Integrity & Provenance Guard
 * Copyright (c) 2026 SFX Composer. All rights reserved.
 * Official Website: https://sfxcomposer.in/
 *
 * Proprietary software owned by SFX Composer.
 * Provides internal tamper detection and integrity reporting without
 * displaying intrusive warnings to ordinary users or modifying user data.
 */
(function (root) {
  'use strict';

  var OFFICIAL_URL = 'https://sfxcomposer.in/';
  var MANIFEST_REL_PATH = 'dist/integrity-manifest.json';

  // ECDSA P-256 SubjectPublicKeyInfo (SPKI) Base64 public key.
  // Corresponding private signing key is stored exclusively offline outside the package.
  var RELEASE_PUBLIC_KEY_SPKI_B64 =
    'MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEliaE/pR2eln0fWKTDpR6K/lqMJnztV0ntc8tyGDcSKDnePM7WyUmWgfllEzTjoh6aCczl46QowjcKct7cMLD7w==';

  var PROTECTED_FILES = [
    'OWNERSHIP.json',
    'CSXS/manifest.xml',
    'dist/index.html',
    'dist/product-identity.js',
    'dist/adobe-compat.js',
    'dist/supabase-service.js',
    'dist/hardware-identity.js',
    'dist/license-manager.js',
    'dist/license-ui.js',
    'dist/live-volume-control.js',
    'dist/preview-gain-control.js',
    'dist/browser-tab.js',
    'dist/browser-view.js',
    'dist/sfx-preset-manager.js',
    'dist/library-import-fix.js',
    'dist/update-manager.js',
    'dist/notification-center.js',
    'dist/notification-center.css',
    'dist/header-menu.js',
    'dist/workspace-settings.js',
    'dist/host/sfxbox.jsx',
    'dist/assets/index-DZrtWpoP.js'
  ];

  var lastResult = null;

  function getNodeModules() {
    var req = null;
    if (typeof window !== 'undefined' && window.cep_node && typeof window.cep_node.require === 'function') {
      req = window.cep_node.require;
    } else if (typeof require === 'function') {
      req = require;
    }
    if (!req) return null;
    try {
      return {
        fs: req('fs'),
        path: req('path'),
        crypto: req('crypto')
      };
    } catch (e) {
      return null;
    }
  }

  function spkiB64ToPem(b64) {
    var clean = String(b64 || '').replace(/\s+/g, '');
    var lines = [];
    for (var i = 0; i < clean.length; i += 64) {
      lines.push(clean.slice(i, i + 64));
    }
    return '-----BEGIN PUBLIC KEY-----\n' + lines.join('\n') + '\n-----END PUBLIC KEY-----\n';
  }

  function sortObjectKeys(obj) {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return obj;
    var keys = Object.keys(obj).sort();
    var out = {};
    for (var i = 0; i < keys.length; i++) {
      out[keys[i]] = sortObjectKeys(obj[keys[i]]);
    }
    return out;
  }

  function canonicalizeManifestPayload(manifest) {
    var payload = {
      algorithm: (manifest && manifest.algorithm) || 'SHA-256',
      files: sortObjectKeys((manifest && manifest.files) || {}),
      generatedAt: (manifest && manifest.generatedAt) || '',
      product: (manifest && manifest.product) || 'SFX Composer',
      signatureAlgorithm: (manifest && manifest.signatureAlgorithm) || 'ECDSA-P256-SHA256',
      website: (manifest && manifest.website) || OFFICIAL_URL
    };
    if (manifest && manifest.provenance) {
      payload.provenance = sortObjectKeys(manifest.provenance);
    }
    if (manifest && Array.isArray(manifest.expectedDistScripts)) {
      payload.expectedDistScripts = manifest.expectedDistScripts.slice().sort();
    }
    return JSON.stringify(payload);
  }

  function resolveExtensionRoot(node) {
    if (typeof __dirname === 'string' && __dirname) {
      return node.path.resolve(__dirname, '..');
    }
    if (typeof window !== 'undefined' && window.location && window.location.pathname) {
      var p = decodeURIComponent(window.location.pathname);
      if (/^\/[A-Za-z]:/.test(p)) {
        p = p.slice(1);
      }
      var distDir = node.path.dirname(p);
      return node.path.dirname(distDir);
    }
    return null;
  }

  function findUnexpectedDistScripts(node, extRoot, expectedList) {
    if (!Array.isArray(expectedList) || expectedList.length === 0) return [];
    var expectedSet = {};
    var i;
    for (i = 0; i < expectedList.length; i++) {
      expectedSet[String(expectedList[i])] = true;
    }
    var unexpected = [];
    try {
      var distDir = node.path.join(extRoot, 'dist');
      if (!node.fs.existsSync(distDir)) return [];
      var entries = node.fs.readdirSync(distDir);
      for (i = 0; i < entries.length; i++) {
        var name = entries[i];
        if (!/\.js$/i.test(name)) continue;
        var rel = 'dist/' + name;
        if (!expectedSet[rel]) {
          unexpected.push(rel);
        }
      }
    } catch (e) {}
    return unexpected.sort();
  }

  function buildReport(fields) {
    var modified = fields.modified || [];
    var missing = fields.missing || [];
    var unexpected = fields.unexpected || [];
    return {
      ok: Boolean(fields.ok),
      skipped: Boolean(fields.skipped),
      reason: fields.reason || 'unknown',
      checkedAt: new Date().toISOString(),
      product: 'SFX Composer Pro',
      owner: 'SFX Composer',
      domain: OFFICIAL_URL,
      provenance: fields.provenance || null,
      modified: modified,
      mismatches: modified,
      missing: missing,
      unexpected: unexpected,
      checkedFileCount: fields.checkedFileCount || 0
    };
  }

  function verifyIntegrity(options) {
    var opts = options || {};
    var node = getNodeModules();
    if (!node) {
      lastResult = buildReport({
        ok: true,
        skipped: true,
        reason: 'node_unavailable'
      });
      return lastResult;
    }

    var extRoot = opts.extensionRoot || resolveExtensionRoot(node);
    if (!extRoot) {
      lastResult = buildReport({
        ok: true,
        skipped: true,
        reason: 'root_unresolved'
      });
      return lastResult;
    }

    var manifestPath = node.path.join(extRoot, MANIFEST_REL_PATH);
    if (!node.fs.existsSync(manifestPath)) {
      lastResult = buildReport({
        ok: false,
        skipped: false,
        reason: 'manifest_missing',
        missing: [MANIFEST_REL_PATH]
      });
      return lastResult;
    }

    var manifest;
    try {
      manifest = JSON.parse(node.fs.readFileSync(manifestPath, 'utf8'));
    } catch (e) {
      lastResult = buildReport({
        ok: false,
        skipped: false,
        reason: 'manifest_invalid_json',
        modified: [MANIFEST_REL_PATH]
      });
      return lastResult;
    }

    if (!manifest || !manifest.signature || !manifest.files || typeof manifest.files !== 'object') {
      lastResult = buildReport({
        ok: false,
        skipped: false,
        reason: 'manifest_malformed',
        modified: [MANIFEST_REL_PATH]
      });
      return lastResult;
    }

    // 1. Verify ECDSA P-256 signature over the canonical manifest payload
    var pubKeyPem = spkiB64ToPem(opts.publicKeySpkiB64 || RELEASE_PUBLIC_KEY_SPKI_B64);
    var payload = canonicalizeManifestPayload(manifest);
    var sigValid = false;
    try {
      var verifier = node.crypto.createVerify('SHA256');
      verifier.update(payload, 'utf8');
      sigValid = verifier.verify(pubKeyPem, manifest.signature, 'base64');
    } catch (e) {
      sigValid = false;
    }

    if (!sigValid) {
      lastResult = buildReport({
        ok: false,
        skipped: false,
        reason: 'invalid_signature',
        provenance: manifest.provenance || null,
        modified: [MANIFEST_REL_PATH]
      });
      return lastResult;
    }

    // 2. Verify every required protected file is covered and matches its SHA-256 hash
    var modified = [];
    var missing = [];
    var checked = {};
    var checkedCount = 0;
    var i;

    for (i = 0; i < PROTECTED_FILES.length; i++) {
      var reqRel = PROTECTED_FILES[i];
      checked[reqRel] = true;
      checkedCount++;
      if (!manifest.files[reqRel]) {
        missing.push(reqRel);
        continue;
      }
      var reqAbs = node.path.join(extRoot, reqRel);
      if (!node.fs.existsSync(reqAbs)) {
        missing.push(reqRel);
        continue;
      }
      var actualHash = node.crypto.createHash('sha256').update(node.fs.readFileSync(reqAbs)).digest('hex');
      if (actualHash !== manifest.files[reqRel]) {
        modified.push(reqRel);
      }
    }

    var manifestKeys = Object.keys(manifest.files);
    for (i = 0; i < manifestKeys.length; i++) {
      var rel = manifestKeys[i];
      if (checked[rel]) continue;
      checkedCount++;
      var abs = node.path.join(extRoot, rel);
      if (!node.fs.existsSync(abs)) {
        missing.push(rel);
        continue;
      }
      var hash = node.crypto.createHash('sha256').update(node.fs.readFileSync(abs)).digest('hex');
      if (hash !== manifest.files[rel]) {
        modified.push(rel);
      }
    }

    // 3. Detect unexpected executable script files in dist/ (reported internally; never deletes anything)
    var unexpected = findUnexpectedDistScripts(node, extRoot, manifest.expectedDistScripts);

    var ok = modified.length === 0 && missing.length === 0 && unexpected.length === 0;
    var reason = 'verified';
    if (modified.length > 0 || missing.length > 0) {
      reason = 'file_integrity_mismatch';
    } else if (unexpected.length > 0) {
      reason = 'unexpected_files_detected';
    }

    lastResult = buildReport({
      ok: ok,
      skipped: false,
      reason: reason,
      provenance: manifest.provenance || null,
      modified: modified,
      missing: missing,
      unexpected: unexpected,
      checkedFileCount: checkedCount
    });
    return lastResult;
  }

  function getReport() {
    if (!lastResult) {
      return verifyIntegrity();
    }
    return lastResult;
  }

  var api = {
    verify: verifyIntegrity,
    getReport: getReport,
    getLastResult: function () {
      return lastResult;
    },
    canonicalizeManifestPayload: canonicalizeManifestPayload,
    PUBLIC_KEY_SPKI_B64: RELEASE_PUBLIC_KEY_SPKI_B64,
    PROTECTED_FILES: PROTECTED_FILES
  };

  if (typeof window !== 'undefined') {
    window.__sfxIntegrity = api;
    // Perform silent internal integrity verification at startup.
    // Never displays ownership popups to ordinary users or modifies user data.
    var runSilentCheck = function () {
      var res = verifyIntegrity();
      if (res && !res.skipped && !res.ok) {
        if (typeof console !== 'undefined' && console.warn) {
          console.warn('[SFX Composer Pro] Internal integrity report:', res.reason, {
            modified: res.modified,
            missing: res.missing,
            unexpected: res.unexpected
          });
        }
      }
    };
    if (typeof document !== 'undefined') {
      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', runSilentCheck);
      } else {
        setTimeout(runSilentCheck, 0);
      }
    }
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : global);
