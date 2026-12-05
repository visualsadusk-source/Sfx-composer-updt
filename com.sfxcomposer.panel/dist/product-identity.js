/*!
 * SFX Composer Pro — Central Product Identity & Provenance Module
 * Copyright (c) 2026 SFX Composer. All rights reserved.
 * Official Website: https://sfxcomposer.in/
 *
 * Proprietary software owned by SFX Composer.
 * Unauthorized redistribution or removal of ownership notices is prohibited.
 */
(function (root) {
  'use strict';

  var IDENTITY = {
    productName: 'SFX Composer',
    officialIdentity: 'SFX Composer Pro',
    owner: 'SFX Composer',
    domain: 'https://sfxcomposer.in/',
    extensionId: 'com.sfxcomposer.panel',
    copyright: '© 2026 SFX Composer. All rights reserved.',
    version: '2.2.5'
  };

  function getNodeMods() {
    var req = null;
    if (typeof window !== 'undefined' && window.cep_node && typeof window.cep_node.require === 'function') {
      req = window.cep_node.require;
    } else if (typeof require === 'function') {
      req = require;
    }
    if (!req) return null;
    try {
      return { fs: req('fs'), path: req('path') };
    } catch (e) {
      return null;
    }
  }

  function resolveExtensionRoot(node) {
    if (typeof __dirname === 'string' && __dirname) {
      return node.path.resolve(__dirname, '..');
    }
    if (typeof window !== 'undefined' && window.location && window.location.pathname) {
      var p = decodeURIComponent(window.location.pathname);
      if (/^\/[A-Za-z]:/.test(p)) p = p.slice(1);
      return node.path.dirname(node.path.dirname(p));
    }
    return null;
  }

  function readVersionFromManifest(extRoot) {
    var node = getNodeMods();
    if (!node) return IDENTITY.version;
    var rootDir = extRoot || resolveExtensionRoot(node);
    if (!rootDir) return IDENTITY.version;
    try {
      var xmlPath = node.path.join(rootDir, 'CSXS', 'manifest.xml');
      if (!node.fs.existsSync(xmlPath)) return IDENTITY.version;
      var xml = node.fs.readFileSync(xmlPath, 'utf8');
      var m = xml.match(/ExtensionBundleVersion="([^"]+)"/i);
      if (m && m[1]) return String(m[1]).trim();
    } catch (e) {}
    return IDENTITY.version;
  }

  function getBuildProvenance(extRoot) {
    var node = getNodeMods();
    if (!node) {
      return {
        product: IDENTITY.productName,
        officialIdentity: IDENTITY.officialIdentity,
        owner: IDENTITY.owner,
        domain: IDENTITY.domain,
        version: IDENTITY.version,
        channel: 'official',
        buildId: null,
        builtAt: null,
        gitCommit: null
      };
    }
    var rootDir = extRoot || resolveExtensionRoot(node);
    if (rootDir) {
      try {
        var mfPath = node.path.join(rootDir, 'dist', 'integrity-manifest.json');
        if (node.fs.existsSync(mfPath)) {
          var mf = JSON.parse(node.fs.readFileSync(mfPath, 'utf8'));
          if (mf && mf.provenance && typeof mf.provenance === 'object') {
            return mf.provenance;
          }
        }
      } catch (e) {}
    }
    return {
      product: IDENTITY.productName,
      officialIdentity: IDENTITY.officialIdentity,
      owner: IDENTITY.owner,
      domain: IDENTITY.domain,
      version: readVersionFromManifest(rootDir),
      channel: 'official',
      buildId: null,
      builtAt: null,
      gitCommit: null
    };
  }

  function getSummary(extRoot) {
    var ver = readVersionFromManifest(extRoot);
    return {
      productName: IDENTITY.productName,
      officialIdentity: IDENTITY.officialIdentity,
      owner: IDENTITY.owner,
      domain: IDENTITY.domain,
      extensionId: IDENTITY.extensionId,
      copyright: IDENTITY.copyright,
      version: ver,
      provenance: getBuildProvenance(extRoot)
    };
  }

  function verifyOwnership(options) {
    var opts = options || {};
    var extRoot = opts.extensionRoot || null;
    var summary = getSummary(extRoot);
    var guard = (typeof window !== 'undefined' && window.__sfxIntegrity)
      ? window.__sfxIntegrity
      : null;
    if (!guard && typeof require === 'function') {
      try { guard = require('./integrity-guard.js'); } catch (e) {}
    }

    var report = null;
    if (guard && typeof guard.verify === 'function') {
      report = guard.verify(extRoot ? { extensionRoot: extRoot } : undefined);
    }

    // Never describe an unsigned, skipped, or modified copy as an authenticated official release
    var isOfficialAuthenticated = Boolean(
      report &&
      report.ok === true &&
      report.skipped !== true &&
      report.reason === 'verified'
    );

    return {
      product: summary.productName,
      officialIdentity: summary.officialIdentity,
      productType: 'Proprietary Adobe CEP Plugin',
      owner: summary.owner,
      domain: summary.domain,
      copyright: summary.copyright,
      extensionId: summary.extensionId,
      version: summary.version,
      releaseStatus: isOfficialAuthenticated ? 'official_verified' : 'unverified_or_modified',
      isOfficialAuthenticatedRelease: isOfficialAuthenticated,
      filesModified: report ? ((report.modified && report.modified.length > 0) || (report.missing && report.missing.length > 0) || (report.unexpected && report.unexpected.length > 0)) : true,
      modifiedFiles: report && report.modified ? report.modified.slice() : [],
      missingFiles: report && report.missing ? report.missing.slice() : [],
      unexpectedFiles: report && report.unexpected ? report.unexpected.slice() : [],
      provenance: isOfficialAuthenticated ? (report.provenance || summary.provenance) : null
    };
  }

  var api = {
    PRODUCT_NAME: IDENTITY.productName,
    OFFICIAL_IDENTITY: IDENTITY.officialIdentity,
    OWNER: IDENTITY.owner,
    DOMAIN: IDENTITY.domain,
    EXTENSION_ID: IDENTITY.extensionId,
    COPYRIGHT: IDENTITY.copyright,
    getVersion: readVersionFromManifest,
    getBuildProvenance: getBuildProvenance,
    getSummary: getSummary,
    verifyOwnership: verifyOwnership
  };

  if (typeof window !== 'undefined') {
    window.__sfxProductIdentity = api;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : global);
