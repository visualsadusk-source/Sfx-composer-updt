/*!
 * SFX Composer — Proprietary Adobe CEP Plugin (hardware-identity.js)
 * Original Owner: SFX Composer | Official Domain: https://sfxcomposer.in/
 * Copyright (c) 2026 SFX Composer. All Rights Reserved.
 * Proprietary software. Preserve original ownership attribution.
 */
/* ==========================================================================
   SFX COMPOSER — CRYPTOGRAPHIC HARDWARE IDENTITY ENGINE
   Multi-signal hashed hardware fingerprint + machine-scoped ECDSA P-256 keypair.
   Never transmits raw hardware serial numbers; signs attestations with P-256.
   ========================================================================== */
(function () {
  'use strict';

  var SIGNAL_SALT = 'sfx-hw-v1:';
  var KEY_FILE_NAME = 'device.key.json';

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

  var nodeCrypto = getNodeModule('crypto');
  var nodeOs = getNodeModule('os');
  var nodeFs = getNodeModule('fs');
  var nodePath = getNodeModule('path');
  var nodeCp = getNodeModule('child_process');

  function hashSignal(raw) {
    var clean = String(raw || '').trim();
    if (!clean || /^(to be filled|default string|none|n\/a|00000000|ffffffff)/i.test(clean)) {
      return null;
    }
    if (nodeCrypto) {
      return nodeCrypto.createHash('sha256').update(SIGNAL_SALT + clean.toLowerCase(), 'utf8').digest('hex');
    }
    return null;
  }

  function execAsync(cmd, args, timeoutMs) {
    return new Promise(function (resolve) {
      if (!nodeCp || typeof nodeCp.execFile !== 'function') {
        resolve('');
        return;
      }
      try {
        nodeCp.execFile(cmd, args, { timeout: timeoutMs || 3500, windowsHide: true }, function (err, stdout) {
          if (err) resolve('');
          else resolve(String(stdout || '').trim());
        });
      } catch (e) {
        resolve('');
      }
    });
  }

  async function collectPlatformSignals() {
    var plat = nodeOs ? nodeOs.platform() : 'unknown';
    var signals = {
      tpm_key_hash: null,
      motherboard_uuid_hash: null,
      bios_uuid_hash: null,
      platform_id_hash: null
    };

    if (plat === 'win32') {
      // Collect supporting signals in a single lightweight PowerShell invocation (never storing raw values)
      var psScript = [
        "$ErrorActionPreference='SilentlyContinue';",
        "$mb=(Get-CimInstance Win32_BaseBoard | Select-Object -First 1 -ExpandProperty SerialNumber);",
        "$bios=(Get-CimInstance Win32_ComputerSystemProduct | Select-Object -First 1 -ExpandProperty UUID);",
        "$mg=(Get-ItemProperty 'HKLM:\\SOFTWARE\\Microsoft\\Cryptography' -Name MachineGuid).MachineGuid;",
        "$ek=(Get-TpmEndorsementKeyInfo -Hash Sha256).PublicKeyHash;",
        "Write-Output (@($mb,$bios,$mg,$ek) -join '|')"
      ].join(' ');
      var out = await execAsync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', psScript], 4500);
      if (out) {
        var parts = out.split('|');
        signals.motherboard_uuid_hash = hashSignal(parts[0]);
        signals.bios_uuid_hash = hashSignal(parts[1]);
        signals.platform_id_hash = hashSignal(parts[2]);
        signals.tpm_key_hash = hashSignal(parts[3]);
      }
    } else if (plat === 'darwin') {
      var macOut = await execAsync('ioreg', ['-rd1', '-c', 'IOPlatformExpertDevice'], 3500);
      if (macOut) {
        var uuidM = macOut.match(/"IOPlatformUUID"\s*=\s*"([^"]+)"/);
        var serM = macOut.match(/"IOPlatformSerialNumber"\s*=\s*"([^"]+)"/);
        if (uuidM) signals.motherboard_uuid_hash = hashSignal(uuidM[1]);
        if (serM) signals.bios_uuid_hash = hashSignal(serM[1]);
        signals.platform_id_hash = signals.motherboard_uuid_hash;
      }
    }

    // Fallback supporting signal if OS query returned nothing (e.g. sandboxed test env)
    if (!signals.motherboard_uuid_hash && !signals.bios_uuid_hash && !signals.platform_id_hash && nodeOs) {
      var cpu = '';
      try {
        var cpus = nodeOs.cpus();
        if (cpus && cpus[0]) cpu = cpus[0].model;
      } catch (e) {}
      signals.platform_id_hash = hashSignal([nodeOs.hostname(), plat, cpu].join('::'));
    }

    return signals;
  }

  function getMachineKeyPaths() {
    var paths = [];
    if (!nodeOs || !nodePath) return paths;
    var plat = nodeOs.platform();
    if (plat === 'win32') {
      var progData = (typeof process !== 'undefined' && process.env && process.env.ProgramData) ? process.env.ProgramData : 'C:\\ProgramData';
      paths.push(nodePath.join(progData, 'SFXComposer', KEY_FILE_NAME));
    } else if (plat === 'darwin') {
      paths.push(nodePath.join('/Users/Shared', '.sfxcomposer', KEY_FILE_NAME));
    }
    paths.push(nodePath.join(nodeOs.homedir(), '.sfxcomposer', KEY_FILE_NAME));
    return paths;
  }

  function protectKeyWindows(pem) {
    if (!nodeCp || typeof nodeCp.execFileSync !== 'function') return null;
    try {
      var b64In = Buffer.from(pem, 'utf8').toString('base64');
      var ps = "Add-Type -AssemblyName System.Security; $b=[Convert]::FromBase64String('" + b64In + "'); $p=[Security.Cryptography.ProtectedData]::Protect($b,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser); [Convert]::ToBase64String($p)";
      var out = nodeCp.execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { timeout: 3000, windowsHide: true });
      return String(out || '').trim() || null;
    } catch (e) {
      return null;
    }
  }

  function unprotectKeyWindows(encB64) {
    if (!nodeCp || typeof nodeCp.execFileSync !== 'function') return null;
    try {
      var ps = "Add-Type -AssemblyName System.Security; $b=[Convert]::FromBase64String('" + encB64 + "'); $u=[Security.Cryptography.ProtectedData]::Unprotect($b,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser); [Text.Encoding]::UTF8.GetString($u)";
      var out = nodeCp.execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { timeout: 3000, windowsHide: true });
      return String(out || '').trim() || null;
    } catch (e) {
      return null;
    }
  }

  function saveKeyMacKeychain(pem) {
    if (!nodeCp || typeof nodeCp.execFileSync !== 'function') return false;
    try {
      var b64 = Buffer.from(pem, 'utf8').toString('base64');
      nodeCp.execFileSync('security', ['add-generic-password', '-U', '-a', 'sfxcomposer', '-s', 'com.sfxcomposer.devicekey', '-w', b64], { timeout: 3000 });
      return true;
    } catch (e) { return false; }
  }

  function loadKeyMacKeychain() {
    if (!nodeCp || typeof nodeCp.execFileSync !== 'function') return null;
    try {
      var out = nodeCp.execFileSync('security', ['find-generic-password', '-a', 'sfxcomposer', '-s', 'com.sfxcomposer.devicekey', '-w'], { timeout: 3000 });
      var b64 = String(out || '').trim();
      return b64 ? Buffer.from(b64, 'base64').toString('utf8') : null;
    } catch (e) { return null; }
  }

  function restrictFilePermissions(filePath) {
    if (!nodeFs || !filePath) return;
    var plat = nodeOs ? nodeOs.platform() : '';
    if (plat !== 'win32') {
      try { if (typeof nodeFs.chmodSync === 'function') nodeFs.chmodSync(filePath, 384); } catch (e) {} // 0600
    } else if (nodeCp && typeof nodeCp.execFile === 'function') {
      try {
        var user = (nodeOs && nodeOs.userInfo) ? nodeOs.userInfo().username : '';
        if (user) {
          nodeCp.execFile('icacls', [filePath, '/inheritance:r', '/grant:r', user + ':(F)', '*S-1-5-18:(F)'], { timeout: 2500, windowsHide: true }, function () {});
        }
      } catch (e2) {}
    }
  }

  function loadOrCreateDeviceKeyPair() {
    if (!nodeCrypto || typeof nodeCrypto.generateKeyPairSync !== 'function') {
      return null;
    }
    var plat = nodeOs ? nodeOs.platform() : '';
    var candidates = getMachineKeyPaths();
    for (var i = 0; i < candidates.length; i++) {
      try {
        if (nodeFs && nodeFs.existsSync(candidates[i])) {
          var parsed = JSON.parse(nodeFs.readFileSync(candidates[i], 'utf8'));
          if (parsed && parsed.publicKeySpkiB64) {
            var pem = parsed.privateKeyPem || null;
            if (!pem && parsed.dpapiPrivateKey && plat === 'win32') {
              pem = unprotectKeyWindows(parsed.dpapiPrivateKey);
            } else if (!pem && parsed.keychainBacked && plat === 'darwin') {
              pem = loadKeyMacKeychain();
            }
            if (pem) {
              return { alg: parsed.alg || 'ECDSA-P256', publicKeySpkiB64: parsed.publicKeySpkiB64, privateKeyPem: pem };
            }
          }
        }
      } catch (e) {}
    }

    // Generate ECDSA P-256 keypair
    var pair = nodeCrypto.generateKeyPairSync('ec', {
      namedCurve: 'prime256v1',
      publicKeyEncoding: { type: 'spki', format: 'der' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' }
    });
    var pubB64 = Buffer.from(pair.publicKey).toString('base64');
    var diskObj = {
      alg: 'ECDSA-P256',
      publicKeySpkiB64: pubB64,
      createdAt: new Date().toISOString()
    };

    if (plat === 'win32') {
      var dpapiEnc = protectKeyWindows(pair.privateKey);
      if (dpapiEnc) diskObj.dpapiPrivateKey = dpapiEnc;
      else diskObj.privateKeyPem = pair.privateKey;
    } else if (plat === 'darwin' && saveKeyMacKeychain(pair.privateKey)) {
      diskObj.keychainBacked = true;
    } else {
      diskObj.privateKeyPem = pair.privateKey;
    }

    if (nodeFs && nodePath) {
      for (var j = 0; j < candidates.length; j++) {
        try {
          var dir = nodePath.dirname(candidates[j]);
          if (!nodeFs.existsSync(dir)) nodeFs.mkdirSync(dir, { recursive: true });
          nodeFs.writeFileSync(candidates[j], JSON.stringify(diskObj, null, 2), { encoding: 'utf8', mode: 384 });
          restrictFilePermissions(candidates[j]);
          break;
        } catch (eW) {}
      }
    }
    return { alg: 'ECDSA-P256', publicKeySpkiB64: pubB64, privateKeyPem: pair.privateKey };
  }

  function computeCompositeFingerprint(signals, publicKeySpkiB64) {
    var parts = [
      signals.tpm_key_hash || '',
      signals.motherboard_uuid_hash || '',
      signals.bios_uuid_hash || '',
      signals.platform_id_hash || ''
    ].filter(Boolean);

    if (parts.length === 0 && publicKeySpkiB64) {
      parts.push(publicKeySpkiB64);
    }
    var canonical = parts.join('|');
    if (nodeCrypto) {
      return nodeCrypto.createHash('sha256').update(SIGNAL_SALT + 'fp:' + canonical, 'utf8').digest('hex');
    }
    return '';
  }

  function exportPublicKeyJwk(publicKeySpkiB64) {
    if (!nodeCrypto || !publicKeySpkiB64 || typeof nodeCrypto.createPublicKey !== 'function') {
      return null;
    }
    try {
      var keyObj = nodeCrypto.createPublicKey({
        key: Buffer.from(publicKeySpkiB64, 'base64'),
        format: 'der',
        type: 'spki'
      });
      var jwk = keyObj.export({ format: 'jwk' });
      if (jwk && jwk.kty === 'EC' && jwk.crv === 'P-256' && jwk.x && jwk.y) {
        return { kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y };
      }
    } catch (e) {}
    return null;
  }

  function signAttestation(privateKeyPem, message) {
    if (!nodeCrypto || !privateKeyPem) return '';
    try {
      var sign = nodeCrypto.createSign('SHA256');
      sign.update(message, 'utf8');
      sign.end();
      // ieee-p1363 format (raw r||s 64 bytes) for WebCrypto subtle.verify compatibility
      return sign.sign({ key: privateKeyPem, dsaEncoding: 'ieee-p1363' }).toString('base64');
    } catch (e) {
      return '';
    }
  }

  var cachedIdentity = null;

  async function ensureIdentity() {
    if (!cachedIdentity) {
      var signals = await collectPlatformSignals();
      var keyPair = loadOrCreateDeviceKeyPair();
      var pubB64 = keyPair ? keyPair.publicKeySpkiB64 : '';
      var pubJwk = exportPublicKeyJwk(pubB64);
      var fpHash = computeCompositeFingerprint(signals, pubB64);
      cachedIdentity = {
        fingerprintHash: fpHash,
        publicKeySpkiB64: pubB64,
        publicKeyJwk: pubJwk,
        privateKeyPem: keyPair ? keyPair.privateKeyPem : '',
        signals: signals
      };
    }
    return cachedIdentity;
  }

  async function getAttestation() {
    var id = await ensureIdentity();
    var nonce = (nodeCrypto && nodeCrypto.randomBytes)
      ? nodeCrypto.randomBytes(16).toString('hex')
      : (Date.now().toString(36) + Math.random().toString(36).slice(2));
    var timestamp = Date.now();
    var msg = nonce + ':' + timestamp + ':' + id.fingerprintHash;
    var signature = signAttestation(id.privateKeyPem, msg);

    return {
      fingerprint_hash: id.fingerprintHash,
      device_public_key: id.publicKeySpkiB64,
      device_pub_key: id.publicKeyJwk,
      signal_hashes: id.signals,
      nonce: nonce,
      timestamp: timestamp,
      signature: signature
    };
  }

  async function getActivationProof(email, licenseKey, deviceId, nonce, timestamp) {
    var id = await ensureIdentity();
    var cleanEmail = String(email || '').trim().toLowerCase();
    var cleanKey = String(licenseKey || '').trim().toUpperCase();
    var cleanDeviceId = String(deviceId || id.fingerprintHash || '').trim();
    var cleanNonce = String(nonce || '').trim();
    var tsNum = Number(timestamp || Date.now());
    var canonicalMsg = cleanEmail + '|' + cleanKey + '|' + cleanDeviceId + '|' + cleanNonce + '|' + tsNum;
    var signature = signAttestation(id.privateKeyPem, canonicalMsg);

    return {
      fingerprint_hash: id.fingerprintHash,
      device_id: cleanDeviceId,
      device_pub_key: id.publicKeyJwk,
      device_public_key_spki: id.publicKeySpkiB64,
      signal_hashes: id.signals,
      nonce: cleanNonce,
      timestamp: tsNum,
      canonical_message: canonicalMsg,
      signature: signature
    };
  }

  if (typeof window !== 'undefined') {
    window.__sfxHardwareIdentity = {
      getAttestation: getAttestation,
      getActivationProof: getActivationProof,
      getCachedFingerprint: function () { return cachedIdentity ? cachedIdentity.fingerprintHash : ''; },
      hashSignal: hashSignal,
      computeCompositeFingerprint: computeCompositeFingerprint,
      exportPublicKeyJwk: exportPublicKeyJwk,
      clearCache: function () { cachedIdentity = null; }
    };
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
      getAttestation: getAttestation,
      getActivationProof: getActivationProof,
      getCachedFingerprint: function () { return cachedIdentity ? cachedIdentity.fingerprintHash : ''; },
      hashSignal: hashSignal,
      computeCompositeFingerprint: computeCompositeFingerprint,
      exportPublicKeyJwk: exportPublicKeyJwk,
      clearCache: function () { cachedIdentity = null; }
    };
  }
})();
