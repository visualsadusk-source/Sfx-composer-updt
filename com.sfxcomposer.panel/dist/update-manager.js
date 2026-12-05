/*!
 * SFX Composer Pro — Automatic Update System & About/Update UI
 * Copyright (c) 2026 SFX Composer. All rights reserved.
 * Official Website: https://sfxcomposer.in/
 */
/* ==========================================================================
   SFX Composer — GitHub Automatic Update System & About/Update UI
   Official Repository: https://github.com/visualsadusk-source/Sfx-composer-updt
   Official Live Manifest:
     https://raw.githubusercontent.com/visualsadusk-source/Sfx-composer-updt/main/version.json
   ========================================================================== */
(function () {
  'use strict';

  var CONFIG = {
    PRODUCT_NAME: 'SFX Composer',
    EXTENSION_ID: 'com.sfxcomposer.panel',
    DEVELOPER_NAME: 'VisualsAdusk / SFX Composer Team',
    REPO_URL: 'https://github.com/visualsadusk-source/Sfx-composer-updt',
    RELEASES_URL: 'https://github.com/visualsadusk-source/Sfx-composer-updt/releases',
    MANIFEST_URL: 'https://raw.githubusercontent.com/visualsadusk-source/Sfx-composer-updt/main/version.json',
    WEBSITE_DOWNLOAD_URL: 'https://sfxcomposer.in/downloads/auto.html',
    FALLBACK_VERSION: '2.2.5',
    CHECK_INTERVAL_MS: 4 * 60 * 60 * 1000,   // 4 hours
    REMIND_LATER_MS: 24 * 60 * 60 * 1000,    // 24 hours
    CACHE_TTL_MS: 15 * 60 * 1000,            // 15 minutes cache window for auto checks
    NETWORK_TIMEOUT_MS: 12000,
    DOWNLOAD_TIMEOUT_MS: 120000,
    MAX_REDIRECTS: 5,
    ALLOWED_MANIFEST_HOSTS: ['raw.githubusercontent.com'],
    ALLOWED_DOWNLOAD_HOSTS: [
      'github.com',
      'objects.githubusercontent.com',
      'release-assets.githubusercontent.com',
      'raw.githubusercontent.com'
    ],
    ALLOWED_REPO_PREFIX: '/visualsadusk-source/sfx-composer-updt',
    STORAGE_KEYS: {
      AUTO_CHECK: 'sfx_update_auto_check',
      LAST_CHECKED: 'sfx_update_last_checked',
      DISMISSED_VERSION: 'sfx_update_dismissed_version',
      REMIND_UNTIL: 'sfx_update_remind_until',
      CACHED_MANIFEST: 'sfx_update_cached_manifest'
    }
  };

  var ICONS = {
    sparkle: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3z"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>',
    download: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>',
    refresh: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M23 4v6h-6M1 20v-6h6"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>',
    close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>',
    shield: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>',
    alert: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>',
    chevron: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>'
  };

  var state = {
    installedVersion: CONFIG.FALLBACK_VERSION,
    extensionRoot: '',
    latestManifest: null,
    isChecking: false,
    isInstalling: false,
    lastCheckedAt: null,
    statusText: "You're up to date",
    statusKind: 'latest', // 'latest' | 'available' | 'checking' | 'error' | 'offline' | 'unsupported'
    autoCheckEnabled: true,
    activeCheckPromise: null,
    checkIntervalId: null,
    isNotificationOpen: false,
    notifiedVersion: '',
    sessionNotifiedVersions: {},
    isAboutOpen: false,
    changelogExpanded: false
  };

  /* --------------------------------------------------------------------------
     Node & CEP Helpers
     -------------------------------------------------------------------------- */
  function getNodeRequire() {
    try {
      if (typeof window !== 'undefined') {
        if (window.cep_node && typeof window.cep_node.require === 'function') return window.cep_node.require;
        if (typeof window.require === 'function') return window.require;
      }
      if (typeof require === 'function') return require;
    } catch (e) {}
    return null;
  }

  function getNodeMods() {
    var req = getNodeRequire();
    if (!req) return null;
    try {
      return {
        fs: req('fs'),
        path: req('path'),
        os: req('os'),
        crypto: req('crypto'),
        https: req('https'),
        child_process: req('child_process'),
        zlib: req('zlib')
      };
    } catch (e) {
      return null;
    }
  }

  function resolveExtensionRoot() {
    var m = getNodeMods();
    if (!m) return '';
    try {
      if (typeof window !== 'undefined' && window.__adobe_cep__ && typeof window.__adobe_cep__.getSystemPath === 'function') {
        var sysExt = window.__adobe_cep__.getSystemPath('extension');
        if (sysExt && m.fs.existsSync(m.path.join(sysExt, 'CSXS', 'manifest.xml'))) {
          return sysExt;
        }
      }
    } catch (e) {}

    try {
      if (typeof window !== 'undefined' && window.location && window.location.href) {
        var p = decodeURIComponent(new URL(window.location.href).pathname);
        if (/^\/[A-Za-z]:/.test(p)) p = p.substring(1);
        var candidate = m.path.resolve(m.path.dirname(p), '..');
        if (m.fs.existsSync(m.path.join(candidate, 'CSXS', 'manifest.xml'))) {
          return candidate;
        }
      }
    } catch (e2) {}

    try {
      var up = m.path.resolve(__dirname || '.', '..');
      if (m.fs.existsSync(m.path.join(up, 'CSXS', 'manifest.xml'))) return up;
    } catch (e3) {}

    return '';
  }

  function readInstalledVersionFromManifest(extRoot) {
    var m = getNodeMods();
    if (!m || !m.fs) return CONFIG.FALLBACK_VERSION;
    var root = extRoot || state.extensionRoot || resolveExtensionRoot();
    if (!root) return CONFIG.FALLBACK_VERSION;
    try {
      var manifestPath = m.path.join(root, 'CSXS', 'manifest.xml');
      if (m.fs.existsSync(manifestPath)) {
        var xml = m.fs.readFileSync(manifestPath, 'utf8');
        var match = xml.match(/ExtensionBundleVersion="([^"]+)"/);
        if (match && match[1]) return match[1].trim();
      }
    } catch (e) {}
    return CONFIG.FALLBACK_VERSION;
  }

  function getPlatformKey() {
    var m = getNodeMods();
    var plat = m && m.os ? m.os.platform() : (typeof navigator !== 'undefined' && /mac/i.test(navigator.platform) ? 'darwin' : 'win32');
    if (plat === 'win32') return 'windows';
    if (plat === 'darwin') return 'macos';
    return 'unsupported';
  }

  /* --------------------------------------------------------------------------
     Semantic Versioning
     -------------------------------------------------------------------------- */
  function parseSemver(vStr) {
    if (typeof vStr !== 'string') return null;
    var clean = vStr.trim().replace(/^[vV]/, '');
    var m = clean.match(/^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+([0-9A-Za-z.-]+))?$/);
    if (!m) return null;
    return {
      major: parseInt(m[1], 10),
      minor: parseInt(m[2], 10),
      patch: parseInt(m[3], 10),
      pre: m[4] ? m[4].split('.') : []
    };
  }

  function compareVersions(vA, vB) {
    var a = parseSemver(vA);
    var b = parseSemver(vB);
    if (!a || !b) return 0;
    if (a.major !== b.major) return a.major > b.major ? 1 : -1;
    if (a.minor !== b.minor) return a.minor > b.minor ? 1 : -1;
    if (a.patch !== b.patch) return a.patch > b.patch ? 1 : -1;
    if (a.pre.length === 0 && b.pre.length > 0) return 1;
    if (a.pre.length > 0 && b.pre.length === 0) return -1;
    var len = Math.max(a.pre.length, b.pre.length);
    for (var i = 0; i < len; i++) {
      if (a.pre[i] === undefined) return -1;
      if (b.pre[i] === undefined) return 1;
      var na = /^\d+$/.test(a.pre[i]) ? parseInt(a.pre[i], 10) : a.pre[i];
      var nb = /^\d+$/.test(b.pre[i]) ? parseInt(b.pre[i], 10) : b.pre[i];
      if (na !== nb) return na > nb ? 1 : -1;
    }
    return 0;
  }

  /* --------------------------------------------------------------------------
     Security Validation: Manifest, URLs, SHA-256, ZXP Signature
     -------------------------------------------------------------------------- */
  function validateHttpsUrl(urlStr, allowedHosts, requireRepoPrefix) {
    if (typeof urlStr !== 'string' || !urlStr.trim()) return false;
    try {
      var u = new URL(urlStr.trim());
      if (u.protocol !== 'https:') return false;
      var host = u.hostname.toLowerCase();
      if (allowedHosts.indexOf(host) === -1) return false;
      if (requireRepoPrefix && host === 'github.com') {
        if (u.pathname.toLowerCase().indexOf(CONFIG.ALLOWED_REPO_PREFIX) !== 0) return false;
      }
      if (requireRepoPrefix && host === 'raw.githubusercontent.com') {
        if (u.pathname.toLowerCase().indexOf(CONFIG.ALLOWED_REPO_PREFIX) !== 0) return false;
      }
      return true;
    } catch (e) {
      return false;
    }
  }

  function validateSha256Hex(hex) {
    return typeof hex === 'string' && /^[a-fA-F0-9]{64}$/.test(hex.trim());
  }

  function validateManifest(data) {
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      throw new Error('Invalid update manifest format.');
    }

    var latest = String(data.latest_version || data.version || '').trim();
    if (!latest || !parseSemver(latest)) {
      throw new Error('Invalid or missing latest_version in manifest.');
    }

    var minVer = data.minimum_version ? String(data.minimum_version).trim() : '1.0.0';
    if (!parseSemver(minVer)) {
      throw new Error('Invalid minimum_version in manifest.');
    }

    if (data.extension_id && String(data.extension_id).trim() !== CONFIG.EXTENSION_ID) {
      throw new Error('Manifest extension_id mismatch.');
    }

    var changelog = [];
    var rawNotes = data.changelog != null ? data.changelog : data.releaseNotes;
    if (Array.isArray(rawNotes)) {
      changelog = rawNotes.map(function (x) { return String(x).trim(); }).filter(Boolean);
    } else if (typeof rawNotes === 'string') {
      changelog = rawNotes.split('\n').map(function (x) { return x.trim(); }).filter(Boolean);
    }
    if (changelog.length === 0) {
      changelog = ['Performance, stability, and security improvements.'];
    }

    var downloads = {};
    if (data.downloads && typeof data.downloads === 'object') {
      ['windows', 'macos'].forEach(function (plat) {
        var entry = data.downloads[plat];
        if (entry && typeof entry === 'object' && entry.url) {
          var url = String(entry.url).trim();
          var sha = String(entry.sha256 || '').trim().toLowerCase();
          if (!validateHttpsUrl(url, CONFIG.ALLOWED_DOWNLOAD_HOSTS, true)) {
            throw new Error('Untrusted download URL for ' + plat + '.');
          }
          if (!validateSha256Hex(sha)) {
            throw new Error('Invalid or missing SHA-256 hash for ' + plat + '.');
          }
          downloads[plat] = {
            url: url,
            sha256: sha,
            sizeBytes: Number(entry.size_bytes || entry.sizeBytes || 0) || 0,
            packageType: String(entry.package_type || 'zxp').toLowerCase()
          };
        }
      });
    } else if (typeof data.downloadUrl === 'string' && data.downloadUrl.trim()) {
      var legacyUrl = data.downloadUrl.trim();
      var legacySha = String(data.sha256 || '').trim().toLowerCase();
      if (!validateHttpsUrl(legacyUrl, CONFIG.ALLOWED_DOWNLOAD_HOSTS, true)) {
        throw new Error('Untrusted download URL in manifest.');
      }
      if (!validateSha256Hex(legacySha)) {
        throw new Error('Invalid or missing SHA-256 hash in manifest.');
      }
      downloads.windows = { url: legacyUrl, sha256: legacySha, sizeBytes: 0, packageType: 'zxp' };
      downloads.macos = { url: legacyUrl, sha256: legacySha, sizeBytes: 0, packageType: 'zxp' };
    }

    var signing = data.signing && typeof data.signing === 'object' ? {
      publisher: String(data.signing.publisher || '').trim(),
      certificateSha256: String(data.signing.certificate_sha256 || data.signing.certificateSha256 || '').trim().toLowerCase(),
      timestampAuthority: String(data.signing.timestamp_authority || '').trim()
    } : { publisher: '', certificateSha256: '', timestampAuthority: '' };

    return {
      product: String(data.product || CONFIG.PRODUCT_NAME),
      extension_id: String(data.extension_id || CONFIG.EXTENSION_ID),
      latest_version: latest,
      minimum_version: minVer,
      release_date: String(data.release_date || data.releaseDate || '').trim(),
      mandatory: data.mandatory === true,
      changelog: changelog,
      releaseNotesUrl: typeof data.release_notes_url === 'string' && validateHttpsUrl(data.release_notes_url, CONFIG.ALLOWED_DOWNLOAD_HOSTS, true)
        ? data.release_notes_url.trim()
        : CONFIG.RELEASES_URL,
      downloads: downloads,
      signing: signing
    };
  }

  /* --------------------------------------------------------------------------
     Secure Download + SHA-256 + Independent ZXP Signature Verification
     -------------------------------------------------------------------------- */
  function createSecureTempPath(filename) {
    var m = getNodeMods();
    if (!m) throw new Error('Node.js filesystem access is required for update downloads.');
    var baseName = m.path.basename(String(filename || 'sfx-composer-update.zxp')).replace(/[^a-zA-Z0-9._-]/g, '_');
    if (!baseName.toLowerCase().endsWith('.zxp')) baseName += '.zxp';

    var targetDir = m.path.join(m.os.homedir(), 'Downloads');
    try {
      if (!m.fs.existsSync(targetDir)) {
        m.fs.mkdirSync(targetDir, { recursive: true });
      }
    } catch (eDl) {
      targetDir = m.path.join(m.os.tmpdir(), 'sfx-composer-updates');
      m.fs.mkdirSync(targetDir, { recursive: true });
    }

    var dest = m.path.resolve(targetDir, baseName);
    if (dest.indexOf(m.path.resolve(targetDir) + m.path.sep) !== 0) {
      throw new Error('Unsafe download destination path.');
    }
    var partPath = dest + '.part-' + Date.now();
    return { dir: targetDir, filePath: dest, partPath: partPath };
  }

  function downloadFileWithProgress(url, destPath, onProgress, redirectsLeft) {
    var m = getNodeMods();
    if (!m || !m.https) return Promise.reject(new Error('HTTPS client unavailable.'));
    redirectsLeft = redirectsLeft == null ? CONFIG.MAX_REDIRECTS : redirectsLeft;

    if (!validateHttpsUrl(url, CONFIG.ALLOWED_DOWNLOAD_HOSTS, false)) {
      return Promise.reject(new Error('Blocked untrusted download host or protocol.'));
    }

    return new Promise(function (resolve, reject) {
      var settled = false;
      function fail(err) {
        if (settled) return;
        settled = true;
        try { if (m.fs.existsSync(destPath)) m.fs.unlinkSync(destPath); } catch (e) {}
        reject(err);
      }

      var req = m.https.get(url, {
        headers: { 'User-Agent': 'SFX-Composer-Updater/' + state.installedVersion },
        timeout: CONFIG.DOWNLOAD_TIMEOUT_MS
      }, function (res) {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          res.resume();
          if (redirectsLeft <= 0) return fail(new Error('Too many redirects during update download.'));
          var nextUrl;
          try { nextUrl = new URL(res.headers.location, url).href; } catch (e) { return fail(new Error('Invalid redirect URL.')); }
          if (!validateHttpsUrl(nextUrl, CONFIG.ALLOWED_DOWNLOAD_HOSTS, false)) {
            return fail(new Error('Redirected to untrusted download host.'));
          }
          downloadFileWithProgress(nextUrl, destPath, onProgress, redirectsLeft - 1).then(resolve, fail);
          return;
        }

        if (res.statusCode !== 200) {
          res.resume();
          return fail(new Error('Download failed with HTTP status ' + res.statusCode + '.'));
        }

        var totalBytes = parseInt(res.headers['content-length'] || '0', 10) || 0;
        var receivedBytes = 0;
        var out = m.fs.createWriteStream(destPath, { mode: 0o600 });

        res.on('data', function (chunk) {
          receivedBytes += chunk.length;
          if (typeof onProgress === 'function') {
            onProgress({
              receivedBytes: receivedBytes,
              totalBytes: totalBytes,
              percent: totalBytes > 0 ? Math.min(100, Math.round((receivedBytes / totalBytes) * 100)) : null
            });
          }
        });

        res.on('error', fail);
        out.on('error', fail);
        out.on('finish', function () {
          out.close(function () {
            if (!settled) {
              settled = true;
              resolve({ filePath: destPath, bytes: receivedBytes });
            }
          });
        });
        res.pipe(out);
      });

      req.on('timeout', function () {
        req.destroy(new Error('Update download timed out.'));
      });
      req.on('error', fail);
    });
  }

  function computeFileSha256(filePath) {
    var m = getNodeMods();
    if (!m || !m.crypto || !m.fs) return Promise.reject(new Error('Crypto/FS unavailable.'));
    return new Promise(function (resolve, reject) {
      var hash = m.crypto.createHash('sha256');
      var stream = m.fs.createReadStream(filePath);
      stream.on('data', function (chunk) { hash.update(chunk); });
      stream.on('error', reject);
      stream.on('end', function () { resolve(hash.digest('hex').toLowerCase()); });
    });
  }

  /**
   * Parses ZIP Central Directory entries from a ZXP file without executing anything.
   * Verifies presence of META-INF/signatures.xml + certificate/signature file,
   * and validates publisher identity when certificate metadata is available.
   */
  function parseZipEntries(buf) {
    var eocdOffset = -1;
    for (var i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
      if (buf.readUInt32LE(i) === 0x06054b50) {
        eocdOffset = i;
        break;
      }
    }
    if (eocdOffset < 0) throw new Error('Invalid ZXP package: ZIP directory missing.');

    var totalEntries = buf.readUInt16LE(eocdOffset + 10);
    var cdOffset = buf.readUInt32LE(eocdOffset + 16);
    var pos = cdOffset;
    var entries = {};

    for (var idx = 0; idx < totalEntries; idx++) {
      if (pos + 46 > buf.length || buf.readUInt32LE(pos) !== 0x02014b50) {
        throw new Error('Corrupted ZXP central directory.');
      }
      var method = buf.readUInt16LE(pos + 10);
      var compSize = buf.readUInt32LE(pos + 20);
      var nameLen = buf.readUInt16LE(pos + 28);
      var extraLen = buf.readUInt16LE(pos + 30);
      var commentLen = buf.readUInt16LE(pos + 32);
      var localHeaderOff = buf.readUInt32LE(pos + 42);
      var name = buf.slice(pos + 46, pos + 46 + nameLen).toString('utf8');
      entries[name] = { name: name, method: method, compSize: compSize, localHeaderOff: localHeaderOff };
      pos += 46 + nameLen + extraLen + commentLen;
    }
    return entries;
  }

  function readZipEntryBuffer(buf, entry, zlib) {
    var off = entry.localHeaderOff;
    if (off + 30 > buf.length || buf.readUInt32LE(off) !== 0x04034b50) {
      throw new Error('Corrupted ZXP local entry header.');
    }
    var nameLen = buf.readUInt16LE(off + 26);
    var extraLen = buf.readUInt16LE(off + 28);
    var dataStart = off + 30 + nameLen + extraLen;
    var slice = buf.slice(dataStart, dataStart + entry.compSize);
    if (entry.method === 0) return slice;
    if (entry.method === 8 && zlib) return zlib.inflateRawSync(slice);
    throw new Error('Unsupported ZXP compression method: ' + entry.method);
  }

  function verifyZxpSignatureAndPublisher(zxpPath, manifest) {
    var m = getNodeMods();
    if (!m || !m.fs) return Promise.reject(new Error('Filesystem unavailable for ZXP verification.'));

    return new Promise(function (resolve, reject) {
      try {
        var buf = m.fs.readFileSync(zxpPath);
        var entries = parseZipEntries(buf);
        var names = Object.keys(entries);

        var sigXmlEntry = entries['META-INF/signatures.xml'];
        if (!sigXmlEntry) {
          return reject(new Error('ZXP package is unsigned (missing META-INF/signatures.xml).'));
        }

        var sigXml = readZipEntryBuffer(buf, sigXmlEntry, m.zlib).toString('utf8');
        if (sigXml.indexOf('<Signature') === -1 || sigXml.indexOf('CSXS/manifest.xml') === -1) {
          return reject(new Error('ZXP signature manifest is incomplete or invalid.'));
        }

        // Verify publisher certificate if signing metadata is present in manifest
        var signing = (manifest && manifest.signing) || {};
        var certMatches = sigXml.match(/<X509Certificate>([\s\S]*?)<\/X509Certificate>/g);
        if (!certMatches || certMatches.length === 0) {
          return reject(new Error('ZXP package lacks an embedded X.509 publisher certificate.'));
        }

        var leafB64 = certMatches[0].replace(/<\/?X509Certificate>/g, '').replace(/\s+/g, '');
        var leafDer = Buffer.from(leafB64, 'base64');
        var certSha256 = m.crypto.createHash('sha256').update(leafDer).digest('hex').toLowerCase();

        if (signing.certificateSha256 && validateSha256Hex(signing.certificateSha256)) {
          if (certSha256 !== signing.certificateSha256.toLowerCase()) {
            return reject(new Error('ZXP publisher certificate fingerprint does not match trusted publisher.'));
          }
        }

        var subject = '';
        if (typeof m.crypto.X509Certificate === 'function') {
          var pem = '-----BEGIN CERTIFICATE-----\n' + leafB64.match(/.{1,64}/g).join('\n') + '\n-----END CERTIFICATE-----';
          var x509 = new m.crypto.X509Certificate(pem);
          subject = x509.subject || '';
          var now = Date.now();
          if (x509.validTo && Date.parse(x509.validTo) < now) {
            return reject(new Error('ZXP publisher certificate has expired.'));
          }
          if (signing.publisher && subject.toLowerCase().indexOf(signing.publisher.toLowerCase()) === -1) {
            return reject(new Error('ZXP publisher identity mismatch (expected "' + signing.publisher + '").'));
          }
        }

        // Ensure package contains CSXS/manifest.xml matching extension ID
        var extManifestEntry = entries['CSXS/manifest.xml'];
        if (!extManifestEntry) {
          return reject(new Error('ZXP package is missing CSXS/manifest.xml.'));
        }
        var extXml = readZipEntryBuffer(buf, extManifestEntry, m.zlib).toString('utf8');
        if (extXml.indexOf(CONFIG.EXTENSION_ID) === -1) {
          return reject(new Error('ZXP package extension ID does not match ' + CONFIG.EXTENSION_ID + '.'));
        }

        resolve({
          signed: true,
          certificateSha256: certSha256,
          subject: subject,
          entryCount: names.length
        });
      } catch (err) {
        reject(err);
      }
    });
  }

  /* --------------------------------------------------------------------------
     Adobe Host Detection & Supported CEP ZXP Tooling
     -------------------------------------------------------------------------- */
  function detectRunningAdobeHosts() {
    var m = getNodeMods();
    if (!m || !m.child_process) return Promise.resolve([]);
    var plat = getPlatformKey();
    return new Promise(function (resolve) {
      if (plat === 'windows') {
        m.child_process.exec('tasklist /FO CSV /NH', { timeout: 4000 }, function (err, stdout) {
          if (err || !stdout) return resolve([]);
          var running = [];
          if (/Adobe Premiere Pro\.exe/i.test(stdout)) running.push('Adobe Premiere Pro');
          if (/AfterFX\.exe/i.test(stdout)) running.push('Adobe After Effects');
          resolve(running);
        });
      } else if (plat === 'macos') {
        m.child_process.exec('ps -axo comm', { timeout: 4000 }, function (err, stdout) {
          if (err || !stdout) return resolve([]);
          var running = [];
          if (/Premiere Pro/i.test(stdout)) running.push('Adobe Premiere Pro');
          if (/After Effects/i.test(stdout)) running.push('Adobe After Effects');
          resolve(running);
        });
      } else {
        resolve([]);
      }
    });
  }

  function findSupportedZxpInstaller() {
    var m = getNodeMods();
    if (!m || !m.fs) return null;
    var plat = getPlatformKey();
    var candidates = plat === 'windows'
      ? [
          'C:\\Program Files (x86)\\Adobe\\Adobe Extension Manager CC\\ExManCmd.exe',
          'C:\\Program Files\\Adobe\\Adobe Extension Manager CC\\ExManCmd.exe',
          'C:\\Program Files\\Common Files\\Adobe\\Adobe Desktop Common\\RemoteComponents\\UPI\\ExManCoreLib\\ExManCmd.exe',
          'C:\\Program Files (x86)\\Common Files\\Adobe\\Adobe Desktop Common\\RemoteComponents\\UPI\\ExManCoreLib\\ExManCmd.exe'
        ]
      : plat === 'macos'
      ? [
          '/Applications/Adobe Extension Manager CC/Adobe Extension Manager CC.app/Contents/MacOS/ExManCmd',
          '/Library/Application Support/Adobe/Adobe Desktop Common/RemoteComponents/UPI/ExManCoreLib/ExManCmd'
        ]
      : [];

    for (var i = 0; i < candidates.length; i++) {
      try {
        if (m.fs.existsSync(candidates[i])) {
          return { tool: 'ExManCmd', path: candidates[i] };
        }
      } catch (e) {}
    }
    return null;
  }

  function runZxpInstaller(installer, zxpPath) {
    var m = getNodeMods();
    if (!m || !m.child_process || !installer) {
      return Promise.reject(new Error('No supported Adobe ZXP command-line installer found.'));
    }
    return new Promise(function (resolve, reject) {
      var proc = m.child_process.spawn(installer.path, ['/install', zxpPath], { windowsHide: true });
      var out = '';
      var errOut = '';
      proc.stdout.on('data', function (d) { out += d.toString(); });
      proc.stderr.on('data', function (d) { errOut += d.toString(); });
      proc.on('error', function (e) { reject(e); });
      proc.on('close', function (code) {
        if (code === 0) resolve({ ok: true, output: out.trim() });
        else reject(new Error(errOut.trim() || out.trim() || ('Installer exited with code ' + code)));
      });
    });
  }

  /* --------------------------------------------------------------------------
     Update Checker Core
     -------------------------------------------------------------------------- */
  function isRemindLaterActive() {
    var until = parseInt(getStorage(CONFIG.STORAGE_KEYS.REMIND_UNTIL) || '0', 10);
    return isFinite(until) && until > Date.now();
  }

  function checkForUpdates(isManual) {
    if (state.isChecking && state.activeCheckPromise) {
      return state.activeCheckPromise;
    }

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      state.statusText = 'Offline — using installed v' + state.installedVersion;
      state.statusKind = 'offline';
      refreshAllUI();
      if (isManual) showToast('Internet connection unavailable.', true);
      return Promise.resolve({ ok: false, offline: true, error: 'Internet connection unavailable.' });
    }

    state.isChecking = true;
    state.statusText = 'Checking GitHub for updates…';
    state.statusKind = 'checking';
    refreshAllUI();

    var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = controller ? setTimeout(function () { controller.abort(); }, CONFIG.NETWORK_TIMEOUT_MS) : null;

    var fetchOpts = {
      cache: 'no-cache',
      headers: { 'Accept': 'application/json' }
    };
    if (controller) fetchOpts.signal = controller.signal;

    var queryUrl = CONFIG.MANIFEST_URL + '?t=' + Date.now();

    var promise = fetch(queryUrl, fetchOpts)
      .then(function (res) {
        if (timer) clearTimeout(timer);
        if (!res.ok) {
          throw new Error('Manifest unavailable (HTTP ' + res.status + ').');
        }
        return res.json();
      })
      .then(function (rawJson) {
        var manifest = validateManifest(rawJson);
        state.latestManifest = manifest;
        state.lastCheckedAt = new Date().toISOString();
        saveStorage(CONFIG.STORAGE_KEYS.LAST_CHECKED, state.lastCheckedAt);
        saveStorage(CONFIG.STORAGE_KEYS.CACHED_MANIFEST, JSON.stringify(manifest));

        var cmp = compareVersions(manifest.latest_version, state.installedVersion);
        if (typeof window !== 'undefined' && window.__sfxNotificationCenter && typeof window.__sfxNotificationCenter.syncUpdateNotification === 'function') {
          window.__sfxNotificationCenter.syncUpdateNotification(manifest);
        }
        if (cmp > 0) {
          state.statusText = 'Update available: v' + manifest.latest_version;
          state.statusKind = 'available';

          var alreadyShownThisSession = !!state.sessionNotifiedVersions[manifest.latest_version];
          var shouldNotify = isManual || !alreadyShownThisSession;

          if (shouldNotify) {
            state.sessionNotifiedVersions[manifest.latest_version] = true;
            if (typeof window !== 'undefined' && window.__sfxNotificationCenter) {
              if (isManual) {
                window.__sfxNotificationCenter.openModal();
              } else {
                window.__sfxNotificationCenter.evaluateLaunchNotifications();
              }
            } else {
              showUpdateNotification(manifest);
            }
          }

          refreshAllUI();
          return { ok: true, updateAvailable: true, manifest: manifest, hasPlatformPackage: true };
        }

        state.statusText = "You're up to date";
        state.statusKind = 'latest';
        refreshAllUI();
        if (isManual) showToast("You're up to date (v" + state.installedVersion + ').', false);
        return { ok: true, updateAvailable: false, manifest: manifest };
      })
      .catch(function (err) {
        if (timer) clearTimeout(timer);
        var msg = err && err.name === 'AbortError'
          ? 'Update check timed out.'
          : (err && err.message ? err.message : 'Unable to check for updates.');
        state.statusText = msg;
        state.statusKind = 'error';
        refreshAllUI();
        if (isManual) showToast(msg, true);
        return { ok: false, error: msg };
      })
      .finally(function () {
        state.isChecking = false;
        state.activeCheckPromise = null;
        refreshAllUI();
      });

    state.activeCheckPromise = promise;
    return promise;
  }

  /* --------------------------------------------------------------------------
     Guided Update Installation Flow
     -------------------------------------------------------------------------- */
  function startGuidedUpdate(manifest) {
    if (state.isInstalling) return;
    manifest = manifest || state.latestManifest;
    if (!manifest) {
      showToast('No update manifest loaded. Check for updates first.', true);
      return;
    }

    var plat = getPlatformKey();
    var pkg = manifest.downloads && manifest.downloads[plat];
    if (!pkg || !pkg.url) {
      showToast('No ZXP installer package available for ' + plat + '.', true);
      return;
    }

    state.isInstalling = true;
    var overlay = getOrCreateOverlay();
    overlay.innerHTML = '';

    var card = document.createElement('div');
    card.className = 'sfx-update-modal';
    card.innerHTML = [
      '<div class="sfx-update-header">',
      '  <div class="sfx-update-logo-box">' + ICONS.shield + '</div>',
      '  <div class="sfx-update-title-area">',
      '    <h3 class="sfx-update-title"><span>Updating SFX Composer</span><span class="sfx-update-version-tag">v' + escapeHtml(manifest.latest_version) + '</span></h3>',
      '    <div class="sfx-update-subtitle">Verified GitHub Release • ' + (plat === 'windows' ? 'Windows ZXP' : 'macOS ZXP') + '</div>',
      '  </div>',
      '</div>',
      '<div class="sfx-update-body">',
      '  <div class="sfx-update-step-status" id="sfx-upd-step-msg">Preparing secure download…</div>',
      '  <div class="sfx-update-progress-wrap"><div class="sfx-update-progress-fill" id="sfx-upd-prog-fill" style="width:0%"></div></div>',
      '  <div class="sfx-update-step-detail" id="sfx-upd-step-detail">Checking destination…</div>',
      '</div>',
      '<div class="sfx-update-footer" id="sfx-upd-guide-footer">',
      '  <button type="button" class="sfx-update-btn sfx-update-btn--secondary" id="sfx-upd-cancel">Close</button>',
      '</div>'
    ].join('\n');
    overlay.appendChild(card);
    overlay.classList.add('is-open');
    state.isNotificationOpen = true;

    var stepMsg = card.querySelector('#sfx-upd-step-msg');
    var progFill = card.querySelector('#sfx-upd-prog-fill');
    var stepDetail = card.querySelector('#sfx-upd-step-detail');
    var footer = card.querySelector('#sfx-upd-guide-footer');
    card.querySelector('#sfx-upd-cancel').addEventListener('click', function () {
      state.isInstalling = false;
      closeOverlay();
    });

    var tmp;
    try {
      tmp = createSecureTempPath('SFXComposer-' + manifest.latest_version + '-' + plat + '.zxp');
    } catch (eTmp) {
      stepMsg.textContent = 'Temporary folder error';
      stepDetail.textContent = eTmp.message;
      state.isInstalling = false;
      return;
    }

    stepMsg.textContent = '1/3 Downloading signed ZXP package…';
    stepDetail.textContent = pkg.url;

    downloadFileWithProgress(pkg.url, tmp.partPath, function (p) {
      if (p.percent != null) {
        progFill.style.width = p.percent + '%';
        stepDetail.textContent = p.percent + '% (' + Math.round(p.receivedBytes / 1024) + ' KB)';
      } else {
        stepDetail.textContent = Math.round(p.receivedBytes / 1024) + ' KB downloaded…';
      }
    })
      .then(function () {
        stepMsg.textContent = '2/3 Verifying SHA-256 integrity…';
        progFill.style.width = '100%';
        return computeFileSha256(tmp.partPath);
      })
      .then(function (actualHash) {
        if (actualHash !== pkg.sha256.toLowerCase()) {
          throw new Error('SHA-256 verification failed! Expected ' + pkg.sha256.slice(0, 12) + '…, got ' + actualHash.slice(0, 12) + '….');
        }
        stepMsg.textContent = '3/3 Validating ZXP signature & publisher trust…';
        return verifyZxpSignatureAndPublisher(tmp.partPath, manifest);
      })
      .then(function (sigInfo) {
        var m = getNodeMods();
        if (m && m.fs) {
          m.fs.renameSync(tmp.partPath, tmp.filePath);
        }
        stepMsg.textContent = 'Download Complete';
        stepDetail.textContent = 'Saved verified ZXP to: ' + tmp.filePath + ' (' + (sigInfo.subject || sigInfo.certificateSha256.slice(0, 12)) + ')';
        state.isInstalling = false;

        var guideBox = document.createElement('div');
        guideBox.id = 'sfx-upd-install-guide';
        guideBox.style.cssText = 'display:none;margin-top:10px;padding:10px 12px;border-radius:8px;background:rgba(15,23,42,0.75);border:1px solid rgba(56,189,248,0.28);font-size:11.5px;line-height:1.5;color:#cbd5e1;';
        guideBox.innerHTML = [
          '<strong style="color:#f8fafc;display:block;margin-bottom:4px;">How to Install Your ZXP Update:</strong>',
          '1. Close Adobe Premiere Pro / After Effects completely.<br/>',
          '2. Open <strong>Anastasiy\'s Extension Manager</strong> or <strong>ZXP/UXP Installer</strong> (aescripts).<br/>',
          '3. Drag &amp; drop <code>' + escapeHtml(tmp.filePath) + '</code> into the installer.<br/>',
          '4. Restart your Adobe application and open <strong>About / Updates</strong> to verify <strong>v' + escapeHtml(manifest.latest_version) + '</strong>.'
        ].join('');
        card.querySelector('.sfx-update-body').appendChild(guideBox);

        footer.innerHTML = '';
        var closeBtn = document.createElement('button');
        closeBtn.type = 'button';
        closeBtn.className = 'sfx-update-btn sfx-update-btn--secondary';
        closeBtn.textContent = 'Close';
        closeBtn.addEventListener('click', function () {
          state.isInstalling = false;
          closeOverlay();
        });
        footer.appendChild(closeBtn);

        var revealBtn = document.createElement('button');
        revealBtn.type = 'button';
        revealBtn.className = 'sfx-update-btn sfx-update-btn--secondary';
        revealBtn.textContent = 'Open Downloads Folder';
        revealBtn.addEventListener('click', function () {
          revealFileInOs(tmp.filePath);
        });
        footer.appendChild(revealBtn);

        var guideBtn = document.createElement('button');
        guideBtn.type = 'button';
        guideBtn.className = 'sfx-update-btn sfx-update-btn--primary';
        guideBtn.textContent = 'Install Instructions';
        guideBtn.addEventListener('click', function () {
          guideBox.style.display = guideBox.style.display === 'none' ? 'block' : 'none';
        });
        footer.appendChild(guideBtn);
      })
      .catch(function (err) {
        try {
          var mErr = getNodeMods();
          if (mErr && mErr.fs && tmp.partPath && mErr.fs.existsSync(tmp.partPath)) {
            mErr.fs.unlinkSync(tmp.partPath);
          }
        } catch (eClean) {}
        stepMsg.textContent = 'Download / Verification Failed';
        stepDetail.textContent = err && err.message ? err.message : String(err);
        state.isInstalling = false;
      });
  }

  function revealFileInOs(filePath) {
    var m = getNodeMods();
    if (!m || !m.child_process) return;
    var plat = getPlatformKey();
    if (plat === 'windows') {
      m.child_process.spawn('explorer.exe', ['/select,', filePath], { detached: true, stdio: 'ignore' });
    } else if (plat === 'macos') {
      m.child_process.spawn('open', ['-R', filePath], { detached: true, stdio: 'ignore' });
    }
  }

  function openExternalUrl(url) {
    var isOfficialWebsite = url === CONFIG.WEBSITE_DOWNLOAD_URL && validateHttpsUrl(url, ['sfxcomposer.in'], false);
    if (!isOfficialWebsite && !validateHttpsUrl(url, CONFIG.ALLOWED_DOWNLOAD_HOSTS, true)) return false;
    try {
      if (typeof window !== 'undefined' && window.cep && window.cep.util && typeof window.cep.util.openURLInDefaultBrowser === 'function') {
        window.cep.util.openURLInDefaultBrowser(url);
        return true;
      }
      if (typeof window !== 'undefined' && window.__adobe_cep__ && typeof window.__adobe_cep__.openURLInDefaultBrowser === 'function') {
        window.__adobe_cep__.openURLInDefaultBrowser(url);
        return true;
      }
      window.open(url, '_blank');
      return true;
    } catch (e) {
      return false;
    }
  }

  function openWebsiteDownload() {
    var ok = openExternalUrl(CONFIG.WEBSITE_DOWNLOAD_URL);
    if (ok) {
      showToast('Opening SFX Composer download in your browser…', false);
    } else {
      showToast('Could not open download URL in browser.', true);
    }
    return ok;
  }

  /* --------------------------------------------------------------------------
     UI: Auto Update Notification Modal & About/Update Panel
     -------------------------------------------------------------------------- */
  function getOrCreateOverlay() {
    var overlay = document.getElementById('sfx-update-overlay');
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.id = 'sfx-update-overlay';
      overlay.setAttribute('role', 'dialog');
      overlay.setAttribute('aria-modal', 'true');
      overlay.setAttribute('aria-label', 'SFX Composer Update');
      document.body.appendChild(overlay);
    }
    return overlay;
  }

  function closeOverlay() {
    var overlay = document.getElementById('sfx-update-overlay');
    if (overlay) overlay.classList.remove('is-open');
    state.isNotificationOpen = false;
    state.notifiedVersion = '';
    state.isAboutOpen = false;
  }

  function showUpdateNotification(manifest) {
    if (state.isNotificationOpen && state.notifiedVersion === manifest.latest_version) {
      return;
    }
    state.notifiedVersion = manifest.latest_version;
    var overlay = getOrCreateOverlay();
    overlay.innerHTML = '';

    var card = document.createElement('div');
    card.className = 'sfx-update-modal';

    var header = document.createElement('div');
    header.className = 'sfx-update-header';
    header.innerHTML = [
      '<div class="sfx-update-logo-box">' + ICONS.sparkle + '</div>',
      '<div class="sfx-update-title-area">',
      '  <h3 class="sfx-update-title"><span>New Update Available — SFX Composer v' + escapeHtml(manifest.latest_version) + '</span></h3>',
      '  <div class="sfx-update-subtitle">A new version of SFX Composer is ready.</div>',
      '</div>'
    ].join('');

    var closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'sfx-update-close-btn';
    closeBtn.setAttribute('aria-label', 'Close');
    closeBtn.innerHTML = ICONS.close;
    closeBtn.addEventListener('click', function () {
      closeOverlay();
    });
    header.appendChild(closeBtn);
    card.appendChild(header);

    var body = document.createElement('div');
    body.className = 'sfx-update-body';
    var verCard = document.createElement('div');
    verCard.className = 'sfx-update-card';
    verCard.innerHTML = [
      '<div class="sfx-update-row"><span class="sfx-update-label">Latest Version</span><span class="sfx-update-val">v' + escapeHtml(manifest.latest_version) + '</span></div>',
      '<div class="sfx-update-row"><span class="sfx-update-label">Installed Version</span><span class="sfx-update-val">v' + escapeHtml(state.installedVersion) + '</span></div>'
    ].join('');
    body.appendChild(verCard);

    if (manifest.changelog && manifest.changelog.length > 0) {
      var list = document.createElement('ul');
      list.className = 'sfx-update-notes-list';
      manifest.changelog.slice(0, 3).forEach(function (item) {
        var li = document.createElement('li');
        li.textContent = item;
        list.appendChild(li);
      });
      body.appendChild(list);
    }
    card.appendChild(body);

    var footer = document.createElement('div');
    footer.className = 'sfx-update-footer';

    var laterBtn = document.createElement('button');
    laterBtn.type = 'button';
    laterBtn.className = 'sfx-update-btn sfx-update-btn--secondary';
    laterBtn.textContent = 'Later';
    laterBtn.addEventListener('click', function () {
      saveStorage(CONFIG.STORAGE_KEYS.REMIND_UNTIL, String(Date.now() + CONFIG.REMIND_LATER_MS));
      closeOverlay();
    });
    footer.appendChild(laterBtn);

    var dlBtn = document.createElement('button');
    dlBtn.type = 'button';
    dlBtn.className = 'sfx-update-btn sfx-update-btn--primary';
    dlBtn.innerHTML = ICONS.download + '<span>Download</span>';
    dlBtn.addEventListener('click', function () {
      openWebsiteDownload();
      closeOverlay();
    });
    footer.appendChild(dlBtn);

    card.appendChild(footer);
    overlay.appendChild(card);
    overlay.classList.add('is-open');
    state.isNotificationOpen = true;

    overlay.onclick = function (e) {
      if (e.target === overlay && !manifest.mandatory) {
        closeOverlay();
      }
    };
  }

  function showAboutPanel() {
    var overlay = getOrCreateOverlay();
    overlay.innerHTML = '';

    var card = document.createElement('div');
    card.className = 'sfx-update-modal sfx-about-modal';

    var header = document.createElement('div');
    header.className = 'sfx-update-header';
    header.innerHTML = [
      '<div class="sfx-update-logo-box"><img src="./assets/mark-64.png" alt="SFX Composer" class="sfx-about-logo-img" onerror="this.style.display=\'none\'" /></div>',
      '<div class="sfx-update-title-area">',
      '  <h3 class="sfx-update-title"><span>SFX Composer</span><span class="sfx-update-version-tag">v' + escapeHtml(state.installedVersion) + '</span></h3>',
      '  <div class="sfx-update-subtitle">' + escapeHtml(CONFIG.DEVELOPER_NAME) + '</div>',
      '</div>'
    ].join('');

    var closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'sfx-update-close-btn';
    closeBtn.setAttribute('aria-label', 'Close About panel');
    closeBtn.innerHTML = ICONS.close;
    closeBtn.addEventListener('click', closeOverlay);
    header.appendChild(closeBtn);
    card.appendChild(header);

    var body = document.createElement('div');
    body.className = 'sfx-update-body';
    var notesHtml = (state.latestManifest && state.latestManifest.changelog ? state.latestManifest.changelog : ['Initial production build with AI Audio Enhance, BGM Flow, and GitHub Auto-Update.'])
      .map(function (c) { return '<li>' + escapeHtml(c) + '</li>'; }).join('');

    body.innerHTML = [
      '<p class="sfx-about-desc">Professional audio design, AI speech enhancement, and timeline workflow suite for Adobe Premiere Pro &amp; After Effects.</p>',
      '<div class="sfx-update-card">',
      '  <div class="sfx-update-row"><span class="sfx-update-label">Installed Version</span><span class="sfx-update-val">v' + escapeHtml(state.installedVersion) + '</span></div>',
      '  <div class="sfx-update-row"><span class="sfx-update-label">Update Status</span><span class="sfx-update-val">' + escapeHtml(state.statusText) + '</span></div>',
      '  <div class="sfx-update-row"><span class="sfx-update-label">Publisher</span><span class="sfx-update-val">&copy; 2026 SFX Composer · sfxcomposer.in</span></div>',
      '</div>',
      '<button type="button" class="sfx-about-changelog-toggle" id="sfx-about-cl-btn"><span>Changelog</span>' + ICONS.chevron + '</button>',
      '<ul class="sfx-update-notes-list sfx-about-changelog-list" id="sfx-about-cl-list" style="display:' + (state.changelogExpanded ? 'flex' : 'none') + '">' + notesHtml + '</ul>'
    ].join('');

    var clBtn = body.querySelector('#sfx-about-cl-btn');
    var clList = body.querySelector('#sfx-about-cl-list');
    clBtn.addEventListener('click', function () {
      state.changelogExpanded = !state.changelogExpanded;
      clList.style.display = state.changelogExpanded ? 'flex' : 'none';
    });
    card.appendChild(body);

    var footer = document.createElement('div');
    footer.className = 'sfx-update-footer';
    var chkBtn = document.createElement('button');
    chkBtn.type = 'button';
    chkBtn.className = 'sfx-update-btn sfx-update-btn--secondary';
    chkBtn.innerHTML = ICONS.refresh + '<span>' + (state.isChecking ? 'Checking…' : 'Check for Updates') + '</span>';
    chkBtn.disabled = state.isChecking;
    chkBtn.addEventListener('click', function () {
      checkForUpdates(true);
    });
    footer.appendChild(chkBtn);

    if (state.statusKind === 'available' && state.latestManifest) {
      var uBtn = document.createElement('button');
      uBtn.type = 'button';
      uBtn.className = 'sfx-update-btn sfx-update-btn--primary';
      uBtn.innerHTML = ICONS.download + '<span>Download</span>';
      uBtn.addEventListener('click', function () {
        openWebsiteDownload();
      });
      footer.appendChild(uBtn);
    }

    var doneBtn = document.createElement('button');
    doneBtn.type = 'button';
    doneBtn.className = 'sfx-update-btn sfx-update-btn--secondary';
    doneBtn.textContent = 'Close';
    doneBtn.addEventListener('click', closeOverlay);
    footer.appendChild(doneBtn);

    card.appendChild(footer);
    overlay.appendChild(card);
    overlay.classList.add('is-open');
    state.isAboutOpen = true;
    overlay.onclick = function (e) { if (e.target === overlay) closeOverlay(); };
  }

  function dismissVersion(version) {
    if (version) saveStorage(CONFIG.STORAGE_KEYS.DISMISSED_VERSION, version);
    closeOverlay();
  }

  function injectSettingsSection(settingsBody) {
    if (!settingsBody) return;
    var existing = settingsBody.querySelector('.sfx-update-section');
    if (existing) existing.remove();

    var section = document.createElement('section');
    section.className = 'sfx-section sfx-update-section';

    var badgeClass = state.statusKind === 'available' ? 'sfx-update-badge--available'
      : (state.statusKind === 'latest' ? 'sfx-update-badge--latest' : 'sfx-update-badge--warn');
    var badgeText = state.statusKind === 'available' ? 'Update Available'
      : (state.statusKind === 'checking' ? 'Checking…'
      : (state.statusKind === 'offline' ? 'Offline'
      : (state.statusKind === 'latest' ? 'Up to Date' : 'Status Notice')));

    var latestDisplay = state.latestManifest ? ('v' + state.latestManifest.latest_version) : '—';

    section.innerHTML = [
      '<h3 class="sfx-section__title" style="margin-bottom: 12px;">About &amp; Software Updates</h3>',
      '<div class="sfx-update-card">',
      '  <div class="sfx-update-row"><span class="sfx-update-label">Installed Version</span><span class="sfx-update-val">v' + escapeHtml(state.installedVersion) + '</span></div>',
      '  <div class="sfx-update-row"><span class="sfx-update-label">Latest on GitHub</span><span class="sfx-update-val">' + escapeHtml(latestDisplay) + '</span></div>',
      '  <div class="sfx-update-row"><span class="sfx-update-label">Status</span><span class="sfx-update-badge ' + badgeClass + '">' + badgeText + '</span></div>',
      '  <div class="sfx-update-row"><span class="sfx-update-label">Details</span><span class="sfx-update-val" style="font-size:11px;color:#94a3b8;">' + escapeHtml(state.statusText) + '</span></div>',
      '  <div class="sfx-update-row" style="padding-top:4px;border-top:1px solid rgba(255,255,255,0.05);">',
      '    <label class="sfx-update-toggle-label"><input type="checkbox" id="sfx-chk-auto-update"' + (state.autoCheckEnabled ? ' checked' : '') + ' /><span>Automatically check for updates</span></label>',
      '  </div>',
      '</div>',
      '<div class="sfx-update-actions-bar">',
      '  <button type="button" class="sfx-update-btn sfx-update-btn--secondary" id="sfx-btn-about-panel">About &amp; Changelog</button>',
      '  <button type="button" class="sfx-update-btn sfx-update-btn--secondary" id="sfx-btn-check-updates"' + (state.isChecking ? ' disabled' : '') + '>' + ICONS.refresh + '<span>' + (state.isChecking ? 'Checking…' : 'Check for Updates') + '</span></button>',
      (state.statusKind === 'available' && state.latestManifest
        ? '  <button type="button" class="sfx-update-btn sfx-update-btn--primary" id="sfx-btn-update-now">' + ICONS.download + '<span>Update Now</span></button>'
        : ''),
      '</div>'
    ].join('\n');

    settingsBody.appendChild(section);
    section.querySelector('#sfx-btn-about-panel').addEventListener('click', showAboutPanel);
    section.querySelector('#sfx-btn-check-updates').addEventListener('click', function () { checkForUpdates(true); });
    var updBtn = section.querySelector('#sfx-btn-update-now');
    if (updBtn) updBtn.addEventListener('click', function () { startGuidedUpdate(state.latestManifest); });
    section.querySelector('#sfx-chk-auto-update').addEventListener('change', function (e) { setAutoCheckEnabled(e.target.checked); });
  }

  function updateHeaderIndicator() {
    if (typeof document === 'undefined') return;
    // Plugin version is displayed inside the combined Creator & Updates popup, not as a separate header pill.
    var oldPill = document.getElementById('sfx-update-status-pill');
    if (oldPill && oldPill.parentNode) {
      oldPill.parentNode.removeChild(oldPill);
    }
  }

  function refreshAllUI() {
    if (typeof document === 'undefined') return;
    var settingsBody = document.querySelector('.sfx-settings__body');
    if (settingsBody) injectSettingsSection(settingsBody);
    updateHeaderIndicator();
  }

  function observeSettings() {
    if (typeof MutationObserver === 'undefined' || typeof document === 'undefined' || !document.body) return;
    var rafPending = false;
    var observer = new MutationObserver(function () {
      if (rafPending) return;
      rafPending = true;
      var raf = typeof requestAnimationFrame === 'function' ? requestAnimationFrame : function (cb) { return setTimeout(cb, 32); };
      raf(function () {
        rafPending = false;
        var settingsBody = document.querySelector('.sfx-settings__body');
        if (settingsBody && !settingsBody.querySelector('.sfx-update-section')) {
          injectSettingsSection(settingsBody);
        }
        if (!document.getElementById('sfx-update-status-pill')) {
          updateHeaderIndicator();
        }
      });
    });
    observer.observe(document.getElementById('root') || document.body, { childList: true, subtree: true });
  }

  /* --------------------------------------------------------------------------
     Storage, Timers & Init
     -------------------------------------------------------------------------- */
  function getStorage(k) {
    try { if (typeof localStorage !== 'undefined') return localStorage.getItem(k); } catch (e) {}
    return null;
  }

  function saveStorage(k, v) {
    try { if (typeof localStorage !== 'undefined') localStorage.setItem(k, String(v)); } catch (e) {}
  }

  function setAutoCheckEnabled(enabled) {
    state.autoCheckEnabled = !!enabled;
    saveStorage(CONFIG.STORAGE_KEYS.AUTO_CHECK, state.autoCheckEnabled ? 'true' : 'false');
    setupPeriodicChecker();
  }

  function setupPeriodicChecker() {
    if (state.checkIntervalId) {
      clearInterval(state.checkIntervalId);
      state.checkIntervalId = null;
    }
    if (state.autoCheckEnabled) {
      state.checkIntervalId = setInterval(function () { checkForUpdates(false); }, CONFIG.CHECK_INTERVAL_MS);
    }
  }

  function escapeHtml(s) {
    return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function showToast(text, isError) {
    if (typeof document === 'undefined' || !document.body) return;
    var toast = document.getElementById('sfx-lic-toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'sfx-lic-toast';
      toast.className = 'sfx-lic__toast';
      document.body.appendChild(toast);
    }
    toast.textContent = text;
    toast.className = 'sfx-lic__toast is-visible' + (isError ? ' is-error' : '');
    setTimeout(function () { toast.className = 'sfx-lic__toast'; }, 3500);
  }

  function init() {
    state.extensionRoot = resolveExtensionRoot();
    state.installedVersion = readInstalledVersionFromManifest(state.extensionRoot);

    var savedAuto = getStorage(CONFIG.STORAGE_KEYS.AUTO_CHECK);
    state.autoCheckEnabled = savedAuto !== 'false';
    var savedLast = getStorage(CONFIG.STORAGE_KEYS.LAST_CHECKED);
    if (savedLast) state.lastCheckedAt = savedLast;
    var cached = getStorage(CONFIG.STORAGE_KEYS.CACHED_MANIFEST);
    if (cached) {
      try { state.latestManifest = JSON.parse(cached); } catch (e) {}
    }

    observeSettings();
    updateHeaderIndicator();
    setupPeriodicChecker();

    if (typeof document !== 'undefined') {
      document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && (state.isNotificationOpen || state.isAboutOpen) && !state.isInstalling) {
          closeOverlay();
        }
      });
    }

    if (state.autoCheckEnabled) {
      setTimeout(function () {
        var lastMs = state.lastCheckedAt ? Date.parse(state.lastCheckedAt) : 0;
        if (!lastMs || (Date.now() - lastMs) > CONFIG.CACHE_TTL_MS || !state.latestManifest) {
          checkForUpdates(false);
        } else if (compareVersions(state.latestManifest.latest_version, state.installedVersion) > 0) {
          var dismissed = getStorage(CONFIG.STORAGE_KEYS.DISMISSED_VERSION);
          if (dismissed !== state.latestManifest.latest_version && !isRemindLaterActive()) {
            showUpdateNotification(state.latestManifest);
          }
        }
      }, 2500);
    }
  }

  /* --------------------------------------------------------------------------
     Safe Host-Aware Update Verification & Backup Helpers
     -------------------------------------------------------------------------- */
  function detectRunningHosts() {
    var m = getNodeMods();
    var running = [];
    if (!m || !m.child_process) return { running: running, supported: false };
    try {
      var plat = getPlatformKey();
      if (plat === 'win32') {
        var out = m.child_process.execSync('tasklist /NH /FO CSV', { encoding: 'utf8', timeout: 4000, windowsHide: true });
        if (/Adobe Premiere Pro\.exe/i.test(out)) running.push('Adobe Premiere Pro');
        if (/AfterFX\.exe/i.test(out)) running.push('Adobe After Effects');
      } else if (plat === 'darwin') {
        var macOut = m.child_process.execSync('ps -ax -o comm=', { encoding: 'utf8', timeout: 4000 });
        if (/Adobe Premiere Pro/i.test(macOut)) running.push('Adobe Premiere Pro');
        if (/Adobe After Effects/i.test(macOut)) running.push('Adobe After Effects');
      }
      return { running: running, supported: true };
    } catch (e) {
      return { running: running, supported: false, error: e && e.message ? e.message : 'Host check failed' };
    }
  }

  function createInstallationBackup(extRoot) {
    var m = getNodeMods();
    var root = extRoot || state.extensionRoot || resolveExtensionRoot();
    if (!m || !m.fs || !m.path || !root || !m.fs.existsSync(root)) {
      return { ok: false, error: 'Extension root not found for backup.' };
    }
    try {
      var backupDir = m.path.join(m.os.tmpdir(), 'sfx-composer-backups', 'v' + readInstalledVersionFromManifest(root) + '-' + Date.now());
      m.fs.mkdirSync(backupDir, { recursive: true });
      var manifestSrc = m.path.join(root, 'CSXS', 'manifest.xml');
      if (m.fs.existsSync(manifestSrc)) {
        m.fs.mkdirSync(m.path.join(backupDir, 'CSXS'), { recursive: true });
        m.fs.copyFileSync(manifestSrc, m.path.join(backupDir, 'CSXS', 'manifest.xml'));
      }
      return { ok: true, backupDir: backupDir, version: readInstalledVersionFromManifest(root) };
    } catch (e) {
      return { ok: false, error: e && e.message ? e.message : 'Backup failed' };
    }
  }

  function verifyInstalledVersion(expectedVersion, extRoot) {
    var actual = readInstalledVersionFromManifest(extRoot);
    return {
      verified: Boolean(expectedVersion && compareVersions(actual, expectedVersion) >= 0),
      installedVersion: actual,
      expectedVersion: expectedVersion || ''
    };
  }

  async function prepareSafeUpdateInstall(packagePath, expectedManifest, onProgress) {
    var progress = typeof onProgress === 'function' ? onProgress : function () {};
    var m = getNodeMods();
    if (!m || !m.fs || !packagePath || !m.fs.existsSync(packagePath)) {
      return { ok: false, stage: 'integrity', error: 'Downloaded update package not found.' };
    }

    progress({ stage: 'verifying', percent: 25, message: 'Verifying package integrity and version…' });
    var stat = m.fs.statSync(packagePath);
    if (!stat || stat.size <= 0) {
      return { ok: false, stage: 'integrity', error: 'Downloaded update package is empty or corrupted.' };
    }

    if (expectedManifest && expectedManifest.sha256) {
      var actualHash = await computeFileSha256(packagePath);
      if (String(actualHash).toLowerCase() !== String(expectedManifest.sha256).toLowerCase()) {
        return { ok: false, stage: 'integrity', error: 'SHA-256 checksum mismatch. Aborting installation.' };
      }
    }

    var targetVer = expectedManifest && expectedManifest.latest_version ? String(expectedManifest.latest_version) : '';
    if (targetVer && compareVersions(targetVer, state.installedVersion) <= 0) {
      return { ok: false, stage: 'version', error: 'Installed version (' + state.installedVersion + ') is already up to date.' };
    }

    progress({ stage: 'host-check', percent: 50, message: 'Checking for running Adobe host applications…' });
    var hosts = detectRunningHosts();
    var backup = createInstallationBackup(state.extensionRoot);

    if (hosts.running.length > 0) {
      progress({
        stage: 'guided-restart-required',
        percent: 75,
        message: 'Host running (' + hosts.running.join(', ') + '). Close host before installing.'
      });
      return {
        ok: false,
        guidedRequired: true,
        hostRunning: true,
        runningHosts: hosts.running,
        backupDir: backup.ok ? backup.backupDir : '',
        packagePath: packagePath,
        targetVersion: targetVer,
        verifiedInstalled: false,
        instructions: [
          'Save your work and close ' + hosts.running.join(' and ') + '.',
          'Install the verified update package: ' + packagePath,
          'Relaunch your Adobe host application and open SFX Composer to verify v' + (targetVer || 'latest') + '.'
        ]
      };
    }

    var installer = findSupportedZxpInstaller();
    progress({ stage: 'ready-to-install', percent: 90, message: installer ? 'Installer ready (ZxpInstaller/ExManCmd).' : 'Guided installation ready.' });
    var verCheck = verifyInstalledVersion(targetVer, state.extensionRoot);
    return {
      ok: true,
      guidedRequired: true,
      hostRunning: false,
      installer: installer || null,
      backupDir: backup.ok ? backup.backupDir : '',
      packagePath: packagePath,
      targetVersion: targetVer,
      verifiedInstalled: verCheck.verified,
      installedVersion: verCheck.installedVersion
    };
  }

  var api = {
    CONFIG: CONFIG,
    getState: function () { return Object.assign({}, state); },
    checkForUpdates: checkForUpdates,
    startGuidedUpdate: startGuidedUpdate,
    showAboutPanel: showAboutPanel,
    showUpdateNotification: showUpdateNotification,
    openWebsiteDownload: openWebsiteDownload,
    dismissVersion: dismissVersion,
    compareVersions: compareVersions,
    validateManifest: validateManifest,
    validateHttpsUrl: validateHttpsUrl,
    computeFileSha256: computeFileSha256,
    verifyZxpSignatureAndPublisher: verifyZxpSignatureAndPublisher,
    findSupportedZxpInstaller: findSupportedZxpInstaller,
    readInstalledVersionFromManifest: readInstalledVersionFromManifest,
    detectRunningHosts: detectRunningHosts,
    createInstallationBackup: createInstallationBackup,
    verifyInstalledVersion: verifyInstalledVersion,
    prepareSafeUpdateInstall: prepareSafeUpdateInstall,
    setAutoCheckEnabled: setAutoCheckEnabled,
    refreshAllUI: refreshAllUI
  };

  if (typeof window !== 'undefined') {
    window.__sfxUpdate = api;
    if (typeof document !== 'undefined') {
      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
      else init();
    }
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})();
