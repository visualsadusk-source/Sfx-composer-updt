/*!
 * SFX Composer — Proprietary Adobe CEP Plugin (license-manager.js)
 * Original Owner: SFX Composer | Official Domain: https://sfxcomposer.in/
 * Copyright (c) 2026 SFX Composer. All Rights Reserved.
 * Proprietary software. Preserve original ownership attribution.
 */
/*
  SFX Composer — License Manager (Direct License Authentication Engine)

  Supabase Project:
    URL: https://wyjazmiihwjlrkggeeez.supabase.co
    Publishable Key: sb_publishable_UaQZtILaSTJgDudLnAdQ_w_xIe0-xYh
    Project Reference: wyjazmiihwjlrkggeeez

  Handles:
  - Hardware fingerprinting (persistent device ID)
  - Direct server-side license authentication (email + license key)
  - Token-based activation & secure storage (never stores plaintext license keys)
  - Server-side verification via Supabase Edge Functions / RPCs
  - 7-day offline grace period policy
  - Atomic deactivation and device lock
*/
(function () {
  'use strict';

  var STORAGE_KEY_SESSION = 'sfx_activation_session';
  var STORAGE_KEY_DEVICE = 'sfx_installation_id';
  var OFFLINE_GRACE_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

  // Safe Node.js require resolver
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

  // SHA-256 helper
  async function sha256(text) {
    var normalized = String(text || '').trim();
    if (nodeCrypto) {
      return nodeCrypto.createHash('sha256').update(normalized, 'utf8').digest('hex');
    }
    if (typeof crypto !== 'undefined' && crypto.subtle && typeof TextEncoder !== 'undefined') {
      var buffer = new TextEncoder().encode(normalized);
      var hashBuffer = await crypto.subtle.digest('SHA-256', buffer);
      var hashArray = Array.from(new Uint8Array(hashBuffer));
      return hashArray.map(function (b) { return b.toString(16).padStart(2, '0'); }).join('');
    }
    return '';
  }

  // Generate stable hardware device ID
  function generateDeviceId() {
    try {
      var existing = localStorage.getItem(STORAGE_KEY_DEVICE);
      if (existing && existing.length >= 16) return existing;
    } catch (e) {}

    var id = '';
    if (nodeOs && nodeCrypto) {
      try {
        var host = nodeOs.hostname() || 'localhost';
        var platform = nodeOs.platform() || 'unknown';
        var username = '';
        try { username = nodeOs.userInfo().username; } catch (e) {}
        var cpuModel = '';
        try {
          var cpus = nodeOs.cpus();
          if (cpus && cpus.length > 0) cpuModel = cpus[0].model;
        } catch (e) {}
        var raw = [host, platform, username, cpuModel].join(':::');
        id = nodeCrypto.createHash('sha256').update(raw).digest('hex').substring(0, 32);
      } catch (e) {}
    }

    if (!id) {
      if (typeof crypto !== 'undefined' && crypto.randomUUID) {
        id = crypto.randomUUID().replace(/-/g, '');
      } else {
        id = 'inst_' + Date.now().toString(36) + Math.random().toString(36).substring(2, 12);
      }
    }

    try { localStorage.setItem(STORAGE_KEY_DEVICE, id); } catch (e) {}
    return id;
  }

  function getDeviceName() {
    if (nodeOs) {
      try {
        var h = nodeOs.hostname();
        var p = nodeOs.platform();
        var pName = p === 'win32' ? 'Windows' : p === 'darwin' ? 'macOS' : p;
        return (h ? h + ' (' + pName + ')' : pName);
      } catch (e) {}
    }
    if (typeof navigator !== 'undefined') {
      var ua = navigator.userAgent || '';
      if (ua.indexOf('Mac') !== -1) return 'Mac Workstation';
      if (ua.indexOf('Win') !== -1) return 'Windows Workstation';
    }
    return 'Workstation';
  }

  // Secure local credential storage for CEP
  function getBackupFilePath() {
    if (!nodeOs || !nodeFs || !nodePath) return null;
    try {
      var dir = nodePath.join(nodeOs.homedir(), '.sfxcomposer');
      if (!nodeFs.existsSync(dir)) nodeFs.mkdirSync(dir, { recursive: true });
      return nodePath.join(dir, 'activation.json');
    } catch (e) {
      return null;
    }
  }

  function saveCredentials(data) {
    try {
      localStorage.setItem(STORAGE_KEY_SESSION, JSON.stringify(data));
    } catch (e) {}
    var filePath = getBackupFilePath();
    if (!filePath || !nodeFs) return;
    try {
      nodeFs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8');
    } catch (e) {}
  }

  function readCredentials() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY_SESSION);
      if (raw) return JSON.parse(raw);
    } catch (e) {}
    var filePath = getBackupFilePath();
    if (!filePath || !nodeFs) return null;
    try {
      if (nodeFs.existsSync(filePath)) {
        return JSON.parse(nodeFs.readFileSync(filePath, 'utf8'));
      }
    } catch (e) {}
    return null;
  }

  function clearCredentials() {
    try { localStorage.removeItem(STORAGE_KEY_SESSION); } catch (e) {}
    var filePath = getBackupFilePath();
    if (filePath && nodeFs) {
      try { nodeFs.unlinkSync(filePath); } catch (e) {}
    }
  }

  var TRIAL_DURATION_MS = 72 * 60 * 60 * 1000; // 72 hours
  var TRIAL_RESTRICTED_FEATURES = {
    'master_sfx_library': 1,
    '6gb_master_library': 1,
    'premium_sfx_download': 1,
    'premium_assets': 1
  };
  var serverNowOffsetMs = 0;

  function getServerNowMs() {
    return Date.now() + serverNowOffsetMs;
  }

  function syncServerClock(serverNowIso) {
    if (!serverNowIso) return;
    var ms = new Date(serverNowIso).getTime();
    if (!isNaN(ms) && ms > 0) {
      serverNowOffsetMs = ms - Date.now();
    }
  }

  // LicenseManager Singleton
  var LicenseManager = {
    _status: 'checking', // 'checking' | 'active' | 'trial' | 'unactivated' | 'revoked' | 'expired' | 'grace'
    _session: null,
    _trialSession: null,
    _listeners: [],
    _initialized: false,
    _verifying: false,
    _trialInFlight: null,

    getDeviceId: function () {
      return generateDeviceId();
    },

    getDeviceName: function () {
      return getDeviceName();
    },

    isPaid: function () {
      return this._status === 'active' || this._status === 'grace';
    },

    isTrialActive: function () {
      if (this._status !== 'trial' || !this._trialSession || !this._trialSession.trialExpiresAt) {
        return false;
      }
      var expMs = new Date(this._trialSession.trialExpiresAt).getTime();
      return !isNaN(expMs) && getServerNowMs() < expMs;
    },

    isActivated: function () {
      return this.isPaid() || this.isTrialActive();
    },

    isFeatureLocked: function (featureName) {
      if (this.isPaid()) return false;
      if (this.isTrialActive()) {
        return !!(featureName && TRIAL_RESTRICTED_FEATURES[String(featureName)]);
      }
      return true;
    },

    getEntitlements: function () {
      if (this.isPaid()) {
        return { plan: 'pro', core_features: true, master_sfx_library: true, premium_sfx_download: true };
      }
      if (this.isTrialActive()) {
        return { plan: 'trial_72h', core_features: true, master_sfx_library: false, premium_sfx_download: false };
      }
      return { plan: 'none', core_features: false, master_sfx_library: false, premium_sfx_download: false };
    },

    getTrialRemainingMs: function () {
      if (!this._trialSession || !this._trialSession.trialExpiresAt) return 0;
      var expMs = new Date(this._trialSession.trialExpiresAt).getTime();
      return Math.max(0, expMs - getServerNowMs());
    },

    getStatus: function () {
      return {
        isActivated: this.isActivated(),
        isPaid: this.isPaid(),
        isTrial: this.isTrialActive(),
        status: this._status,
        email: this._session ? this._session.email : '',
        licenseType: this.isPaid()
          ? (this._session ? (this._session.licenseType || 'SFX Composer Pro') : 'SFX Composer Pro')
          : (this.isTrialActive() ? '72-Hour Free Trial' : ''),
        deviceId: this.getDeviceId(),
        deviceName: this.getDeviceName(),
        lastVerifiedAt: this._session ? this._session.lastVerifiedAt : (this._trialSession ? this._trialSession.lastVerifiedAt : null),
        trialExpiresAt: this._trialSession ? this._trialSession.trialExpiresAt : null,
        trialRemainingMs: this.getTrialRemainingMs(),
        entitlements: this.getEntitlements(),
        offlineGrace: this._status === 'grace',
        isVerifying: this._verifying
      };
    },

    // Hardware-bound One-Time 72-Hour Free Trial (No Email Required)
    startOrCheckTrial: async function () {
      if (this.isPaid()) {
        return { ok: true, status: this._status, message: 'Paid license already active.' };
      }
      if (this._trialInFlight) return this._trialInFlight;

      var self = this;
      this._trialInFlight = (async function () {
        self._verifying = true;
        self._emitChange();
        try {
          var hw = (typeof window !== 'undefined' && window.__sfxHardwareIdentity && typeof window.__sfxHardwareIdentity.getAttestation === 'function')
            ? await window.__sfxHardwareIdentity.getAttestation()
            : null;
          if (!hw || !hw.fingerprint_hash || !hw.device_public_key) {
            self._verifying = false;
            self._emitChange();
            return { ok: false, code: 'HARDWARE_ID_UNAVAILABLE', message: 'Unable to establish cryptographic hardware identity on this workstation.' };
          }

          var supabase = window.__sfxSupabase;
          if (!supabase) {
            self._verifying = false;
            self._emitChange();
            return { ok: false, code: 'SERVER_UNAVAILABLE', message: 'Activation service unavailable.' };
          }

          var payload = {
            fingerprint_hash: hw.fingerprint_hash,
            device_public_key: hw.device_public_key,
            signal_hashes: hw.signal_hashes,
            nonce: hw.nonce,
            timestamp: hw.timestamp,
            signature: hw.signature,
            device_name: self.getDeviceName(),
            platform: nodeOs ? nodeOs.platform() : 'unknown'
          };

          var res = null;
          try {
            res = await supabase.invokeFunction('device-trial', payload);
          } catch (edgeErr) {
            if (edgeErr && edgeErr.data && edgeErr.data.code) {
              res = edgeErr.data;
            } else {
              throw edgeErr;
            }
          }

          self._verifying = false;
          if (res && res.server_now) syncServerClock(res.server_now);

          if (res && res.ok) {
            self._trialSession = {
              deviceId: res.device_id || hw.fingerprint_hash,
              fingerprintHash: hw.fingerprint_hash,
              firstActivatedAt: res.first_activated_at,
              trialExpiresAt: res.trial_expires_at,
              trialToken: res.trial_token || '',
              lastVerifiedAt: new Date(getServerNowMs()).toISOString()
            };
            self._status = 'trial';
            self._emitChange();
            return {
              ok: true,
              status: 'trial',
              isNew: !!res.is_new,
              trialExpiresAt: res.trial_expires_at,
              message: res.is_new ? '72-hour free trial activated!' : 'Active 72-hour free trial verified.'
            };
          }

          var code = (res && res.code) || 'TRIAL_REJECTED';
          self._trialSession = null;
          if (code === 'TRIAL_EXPIRED') self._status = 'expired';
          else if (code === 'DEVICE_REVOKED') self._status = 'revoked';
          else self._status = 'unactivated';
          self._emitChange();
          return { ok: false, code: code, message: (res && res.message) || 'Trial not eligible on this computer.' };
        } catch (err) {
          self._verifying = false;
          self._emitChange();
          return { ok: false, code: 'SERVER_UNAVAILABLE', message: 'Unable to reach trial server. Please check your internet connection.' };
        } finally {
          self._trialInFlight = null;
        }
      })();
      return this._trialInFlight;
    },

    verifyTrialToken: async function () {
      if (this.isPaid()) return { ok: true, status: this._status };
      if (!this._trialSession || !this._trialSession.trialToken) {
        return this.startOrCheckTrial();
      }
      var supabase = window.__sfxSupabase;
      if (!supabase) return { ok: false, code: 'SERVER_UNAVAILABLE' };
      try {
        var res = await supabase.invokeFunction('device-trial', {
          action: 'verify',
          trial_token: this._trialSession.trialToken
        });
        if (res && res.server_now) syncServerClock(res.server_now);
        if (res && res.ok) {
          this._status = 'trial';
          this._trialSession.trialExpiresAt = res.trial_expires_at;
          this._emitChange();
          return { ok: true, status: 'trial' };
        }
        this._trialSession = null;
        this._status = (res && res.code === 'DEVICE_REVOKED') ? 'revoked' : ((res && res.code === 'TRIAL_EXPIRED') ? 'expired' : 'unactivated');
        this._emitChange();
        return res || { ok: false, code: 'INVALID_TRIAL_TOKEN' };
      } catch (e) {
        return { ok: false, code: 'SERVER_UNAVAILABLE' };
      }
    },

    _trialExpiryTimer: null,

    _clearTrialExpiryTimer: function () {
      if (this._trialExpiryTimer) {
        clearTimeout(this._trialExpiryTimer);
        this._trialExpiryTimer = null;
      }
    },

    _expireLocalTrialNow: function () {
      this._clearTrialExpiryTimer();
      // Remove ONLY temporary trial authorization & local session; never delete persistent hardware identity
      clearCredentials();
      this._trialSession = null;
      this._session = null;
      this._status = 'expired';
      this._emitChange();
    },

    _scheduleTrialExpiryTimer: function () {
      this._clearTrialExpiryTimer();
      if (!this._trialSession || !this._trialSession.trialExpiresAt) return;
      var expMs = new Date(this._trialSession.trialExpiresAt).getTime();
      if (isNaN(expMs)) return;
      var remaining = expMs - getServerNowMs();
      var self = this;
      if (remaining <= 0) {
        this._expireLocalTrialNow();
        return;
      }
      // Cap setTimeout to 24h chunks to avoid 32-bit signed int overflow, then re-verify with server
      var delay = Math.min(remaining + 250, 24 * 60 * 60 * 1000);
      this._trialExpiryTimer = setTimeout(function () {
        if (!self._trialSession) return;
        if (getServerNowMs() >= expMs) {
          self._expireLocalTrialNow();
        } else {
          self.verify().catch(function () {});
          self._scheduleTrialExpiryTimer();
        }
      }, delay);
      if (this._trialExpiryTimer && typeof this._trialExpiryTimer.unref === 'function') {
        this._trialExpiryTimer.unref();
      }
    },

    // Initialize session and verify on startup
    init: async function () {
      if (this._initialized) return this.getStatus();
      this._initialized = true;

      var cached = readCredentials();

      if (cached && cached.activationToken) {
        if (cached.isTrial || cached.licenseType === 'trial' || cached.licenseType === '72-Hour Free Trial') {
          var expMs = cached.trialExpiresAt ? new Date(cached.trialExpiresAt).getTime() : 0;
          if (expMs > 0 && getServerNowMs() < expMs) {
            this._trialSession = {
              isTrial: true,
              activationToken: cached.activationToken,
              email: cached.email || '',
              deviceId: cached.deviceId || this.getDeviceId(),
              fingerprintHash: cached.fingerprintHash || '',
              firstActivatedAt: cached.activatedAt || null,
              trialExpiresAt: cached.trialExpiresAt,
              lastVerifiedAt: cached.lastVerifiedAt || null
            };
            this._session = null;
            this._status = 'trial';
            this._scheduleTrialExpiryTimer();
            this._verifyBackground();
          } else {
            this._expireLocalTrialNow();
          }
        } else {
          this._session = cached;
          this._trialSession = null;
          var now = Date.now();
          var lastVer = cached.lastVerifiedAt ? new Date(cached.lastVerifiedAt).getTime() : 0;
          var diff = now - lastVer;

          if (diff < OFFLINE_GRACE_MS) {
            this._status = 'active';
          } else {
            this._status = 'grace';
          }

          // Background online verification
          this._verifyBackground();
        }
      } else {
        this._status = 'unactivated';
        this._session = null;
        this._trialSession = null;
      }

      this._emitChange();
      return this.getStatus();
    },

    // Direct Email + License Key Activation (requires BOTH registered email and license key + ECDSA device proof)
    activate: async function (email, licenseKey) {
      var cleanEmail = String(email || '').trim().toLowerCase();
      var cleanKey = String(licenseKey || '').trim().toUpperCase();

      if (!cleanEmail || cleanEmail.indexOf('@') === -1) {
        return { ok: false, code: 'INVALID_EMAIL', message: 'Please enter the valid registered Gmail or email address.' };
      }
      if (!cleanKey || cleanKey.length < 10) {
        return { ok: false, code: 'INVALID_KEY', message: 'Please enter a valid SFX Composer license key.' };
      }

      this._verifying = true;
      this._emitChange();

      var deviceId = this.getDeviceId();
      var deviceName = this.getDeviceName();
      var supabase = window.__sfxSupabase;

      if (!supabase || typeof supabase.invokeFunction !== 'function') {
        this._verifying = false;
        this._emitChange();
        return { ok: false, code: 'SERVER_UNAVAILABLE', message: 'Activation service unavailable.' };
      }

      try {
        // 1. Collect cryptographic hardware identity & sign fresh single-use nonce over email + key + device
        var hwProof = null;
        var hwFingerprint = deviceId;
        var hwMod = (typeof window !== 'undefined' && window.__sfxHardwareIdentity) ? window.__sfxHardwareIdentity : null;
        if (hwMod && typeof hwMod.getActivationProof === 'function') {
          try {
            var nonceResp = await supabase.invokeFunction('trial-nonce', { device_id: deviceId });
            if (nonceResp && nonceResp.ok && nonceResp.nonce) {
              var freshTs = Date.now();
              hwProof = await hwMod.getActivationProof(cleanEmail, cleanKey, deviceId, nonceResp.nonce, freshTs);
              if (hwProof && hwProof.fingerprint_hash) {
                hwFingerprint = hwProof.fingerprint_hash;
              }
            }
          } catch (nonceErr) {}
        }

        var res = null;
        try {
          var payload = {
            email: cleanEmail,
            license_key: cleanKey,
            device_id: deviceId,
            device_name: deviceName,
            hardware_fingerprint: hwFingerprint
          };
          if (hwProof && hwProof.signature && hwProof.nonce) {
            payload.device_pub_key = hwProof.device_pub_key || hwProof.device_public_key_spki;
            payload.device_public_key_spki = hwProof.device_public_key_spki;
            payload.nonce = hwProof.nonce;
            payload.timestamp = hwProof.timestamp;
            payload.signature = hwProof.signature;
          }

          res = await supabase.invokeFunction('activate-license', payload);
        } catch (edgeErr) {
          if (edgeErr && edgeErr.data && edgeErr.data.code) {
            this._verifying = false;
            this._emitChange();
            return { ok: false, code: edgeErr.data.code, message: edgeErr.data.message || 'Activation failed.' };
          }
          throw edgeErr;
        }

        this._verifying = false;

        if (res && res.ok && res.activation_token) {
          var resolvedEmail = String(res.email || cleanEmail).trim().toLowerCase();
          var isTrial = res.license_type === 'trial';

          if (isTrial) {
            if (res.server_now) syncServerClock(res.server_now);
            var trialData = {
              isTrial: true,
              email: resolvedEmail,
              activationToken: res.activation_token,
              licenseType: '72-Hour Free Trial',
              status: 'trial',
              deviceId: deviceId,
              deviceName: deviceName,
              fingerprintHash: hwFingerprint,
              activatedAt: res.activated_at || new Date(getServerNowMs()).toISOString(),
              trialExpiresAt: res.expires_at || new Date(getServerNowMs() + TRIAL_DURATION_MS).toISOString(),
              lastVerifiedAt: new Date(getServerNowMs()).toISOString()
            };

            this._trialSession = trialData;
            this._session = null;
            this._status = 'trial';

            saveCredentials(trialData);
            this._scheduleTrialExpiryTimer();
            this._emitChange();
            return {
              ok: true,
              status: 'trial',
              isTrial: true,
              email: resolvedEmail,
              trialExpiresAt: trialData.trialExpiresAt,
              message: res.message || '72-Hour Free Trial Activated! Welcome to SFX Composer.'
            };
          }

          // Paid license activation (strictly separate from trial)
          this._clearTrialExpiryTimer();
          var sessionData = {
            isTrial: false,
            email: resolvedEmail,
            activationToken: res.activation_token,
            licenseType: 'SFX Composer Pro',
            status: 'active',
            deviceId: deviceId,
            deviceName: deviceName,
            activatedAt: new Date().toISOString(),
            lastVerifiedAt: new Date().toISOString()
          };

          this._session = sessionData;
          this._trialSession = null;
          this._status = 'active';

          saveCredentials(sessionData);
          this._emitChange();
          return {
            ok: true,
            status: 'active',
            isTrial: false,
            email: resolvedEmail,
            message: res.message || 'Activation Successful! Welcome to SFX Composer.'
          };
        } else {
          var code = res ? (res.code || 'ACTIVATION_FAILED') : 'ACTIVATION_FAILED';
          var msg = res ? (res.message || 'Activation failed.') : 'Activation failed.';
          this._emitChange();
          return { ok: false, code: code, message: msg };
        }
      } catch (err) {
        this._verifying = false;
        this._emitChange();
        return {
          ok: false,
          code: 'SERVER_UNAVAILABLE',
          message: 'Unable to reach the activation server. Please check your internet connection.'
        };
      }
    },

    // Verify existing activation token (supports both paid sessions and trial sessions)
    verify: async function () {
      var activeSession = this._session || this._trialSession;
      var isTrialSession = !this._session && !!this._trialSession;

      if (!activeSession || !activeSession.activationToken) {
        this._status = 'unactivated';
        this._emitChange();
        return { ok: false, code: 'NOT_ACTIVATED', message: 'No active session found.' };
      }

      if (isTrialSession && activeSession.trialExpiresAt) {
        var localExpMs = new Date(activeSession.trialExpiresAt).getTime();
        if (!isNaN(localExpMs) && getServerNowMs() >= localExpMs) {
          clearCredentials();
          this._trialSession = null;
          this._status = 'expired';
          this._emitChange();
          return { ok: false, code: 'TRIAL_EXPIRED', message: 'Your 72-hour SFX Composer free trial has expired. Upgrade to a full license to continue.' };
        }
      }

      this._verifying = true;
      this._emitChange();

      var deviceId = this.getDeviceId();
      var token = activeSession.activationToken;

      try {
        var supabase = window.__sfxSupabase;
        var res = null;

        try {
          res = await supabase.invokeFunction('verify-license', {
            activation_token: token,
            device_id: deviceId
          });
        } catch (edgeErr) {
          if (edgeErr && edgeErr.data && edgeErr.data.code) {
            res = edgeErr.data;
          } else {
            throw edgeErr;
          }
        }

        this._verifying = false;

        if (res && res.ok) {
          var serverIsTrial = res.license_type === 'trial' || isTrialSession;
          if (serverIsTrial) {
            this._status = 'trial';
            this._trialSession = activeSession;
            this._trialSession.isTrial = true;
            if (res.expires_at) this._trialSession.trialExpiresAt = res.expires_at;
            this._trialSession.lastVerifiedAt = new Date().toISOString();
            this._session = null;
            saveCredentials(this._trialSession);
            this._emitChange();
            return { ok: true, status: 'trial', isTrial: true };
          }
          this._status = 'active';
          this._session = activeSession;
          this._session.isTrial = false;
          this._session.lastVerifiedAt = new Date().toISOString();
          saveCredentials(this._session);
          this._emitChange();
          return { ok: true, status: 'active', isTrial: false };
        } else {
          var code = res ? (res.code || 'VERIFICATION_FAILED') : 'VERIFICATION_FAILED';
          if (code === 'TRIAL_EXPIRED' || code === 'EXPIRED') {
            clearCredentials();
            this._trialSession = null;
            this._session = null;
            this._status = 'expired';
          } else if (code === 'REVOKED' || code === 'DEACTIVATED' || code === 'INVALID_SESSION' || code === 'DEVICE_MISMATCH') {
            clearCredentials();
            this._status = code === 'REVOKED' ? 'revoked' : 'unactivated';
            this._session = null;
            this._trialSession = null;
          }
          this._emitChange();
          return { ok: false, code: code, message: res ? res.message : 'Verification failed.' };
        }
      } catch (err) {
        this._verifying = false;
        if (isTrialSession) {
          // Trial has no 7-day offline grace extension past its 72h expiry
          var expMs = activeSession.trialExpiresAt ? new Date(activeSession.trialExpiresAt).getTime() : 0;
          if (expMs > 0 && getServerNowMs() < expMs) {
            this._status = 'trial';
            this._emitChange();
            return { ok: true, status: 'trial', offline: true };
          }
          clearCredentials();
          this._trialSession = null;
          this._status = 'expired';
          this._emitChange();
          return { ok: false, code: 'TRIAL_EXPIRED', message: 'Your 72-hour free trial has expired.' };
        }

        var lastVer = activeSession.lastVerifiedAt ? new Date(activeSession.lastVerifiedAt).getTime() : 0;
        var diff = Date.now() - lastVer;

        if (diff < OFFLINE_GRACE_MS) {
          this._status = 'grace';
          this._emitChange();
          return { ok: true, status: 'active', offline: true, message: 'Verified within offline grace period.' };
        } else {
          this._status = 'unactivated';
          this._emitChange();
          return {
            ok: false,
            code: 'GRACE_EXPIRED',
            message: 'Offline grace period (7 days) has expired. Please connect to the internet to verify your license.'
          };
        }
      }
    },

    _verifyBackground: function () {
      var self = this;
      setTimeout(function () {
        self.verify().catch(function (e) {
          console.warn('[SFX License] Background verify:', e);
        });
      }, 1200);
    },

    // Deactivate device
    deactivate: async function () {
      if (!this._session || !this._session.activationToken) {
        clearCredentials();
        this._status = 'unactivated';
        this._session = null;
        this._emitChange();
        return { ok: true };
      }

      this._verifying = true;
      this._emitChange();

      var deviceId = this.getDeviceId();
      var token = this._session.activationToken;

      try {
        var supabase = window.__sfxSupabase;
        try {
          await supabase.invokeFunction('deactivate-license', {
            activation_token: token,
            device_id: deviceId
          });
        } catch (e) {
          var tokenHash = await sha256(token);
          await supabase.rpc('sfx_deactivate_token_v2', {
            p_token_hash: tokenHash,
            p_device_id: deviceId
          });
        }
      } catch (e) {
        console.warn('[SFX License] Deactivation network error, clearing locally:', e);
      }

      this._verifying = false;
      clearCredentials();
      this._status = 'unactivated';
      this._session = null;
      this._emitChange();

      return { ok: true };
    },

    subscribe: function (fn) {
      if (typeof fn === 'function') {
        this._listeners.push(fn);
        fn(this.getStatus());
      }
      var self = this;
      return function () {
        self._listeners = self._listeners.filter(function (l) { return l !== fn; });
      };
    },

    _emitChange: function () {
      var status = this.getStatus();
      this._listeners.forEach(function (fn) {
        try { fn(status); } catch (e) {}
      });
      if (typeof window !== 'undefined' && window.dispatchEvent && typeof CustomEvent !== 'undefined') {
        window.dispatchEvent(new CustomEvent('sfx-license-changed', { detail: status }));
      }
    }
  };

  window.__sfxLicense = LicenseManager;

  // ── Unified Global Auto-Authentication Bridge (window.__sfxAuth) ──
  var TOKEN_REFRESH_THRESHOLD_MS = 12 * 60 * 60 * 1000; // 12 hours
  var refreshInFlight = null;

  function buildPublicSession() {
    var st = LicenseManager.getStatus();
    var sess = LicenseManager._session;
    return {
      authenticated: !!(st.isActivated || LicenseManager.isActivated()),
      status: st.status,
      email: st.email || '',
      licenseType: st.licenseType || 'SFX Composer Pro',
      deviceId: st.deviceId || '',
      lastVerifiedAt: st.lastVerifiedAt || null,
      expiresAt: sess && sess.lastVerifiedAt
        ? new Date(new Date(sess.lastVerifiedAt).getTime() + OFFLINE_GRACE_MS).toISOString()
        : null
    };
  }

  function emitAuthChange() {
    var pub = buildPublicSession();
    if (typeof window !== 'undefined' && window.dispatchEvent && typeof CustomEvent !== 'undefined') {
      try {
        window.dispatchEvent(new CustomEvent('sfx-auth-changed', { detail: pub }));
      } catch (e) {}
    }
    return pub;
  }

  var AuthBridge = {
    getSession: function () {
      if (!LicenseManager._initialized) LicenseManager.init();
      return buildPublicSession();
    },

    isAuthenticated: function () {
      if (!LicenseManager._initialized) LicenseManager.init();
      return !!LicenseManager.isActivated();
    },

    refreshSession: function () {
      if (!LicenseManager._initialized) LicenseManager.init();
      if (!LicenseManager._session) {
        return Promise.resolve({ ok: false, authenticated: false, status: 'unactivated' });
      }
      if (refreshInFlight) return refreshInFlight;
      refreshInFlight = Promise.resolve(LicenseManager.verify())
        .then(function () {
          refreshInFlight = null;
          var pub = emitAuthChange();
          return { ok: pub.authenticated, authenticated: pub.authenticated, session: pub };
        })
        .catch(function () {
          refreshInFlight = null;
          var pub = buildPublicSession();
          return { ok: pub.authenticated, authenticated: pub.authenticated, session: pub };
        });
      return refreshInFlight;
    },

    ensureAuthenticated: function (options) {
      options = options || {};
      if (!LicenseManager._initialized) LicenseManager.init();
      var pub = buildPublicSession();
      if (pub.authenticated) {
        var lastMs = pub.lastVerifiedAt ? new Date(pub.lastVerifiedAt).getTime() : 0;
        if (!lastMs || (Date.now() - lastMs) > TOKEN_REFRESH_THRESHOLD_MS) {
          AuthBridge.refreshSession();
        }
        return Promise.resolve({ ok: true, session: pub });
      }
      if (options.prompt !== false && typeof window !== 'undefined' && window.__sfxLicenseUI && typeof window.__sfxLicenseUI.openModal === 'function') {
        try { window.__sfxLicenseUI.openModal(); } catch (e) {}
      }
      return Promise.resolve({ ok: false, reason: 'auth-required', session: pub });
    },

    subscribe: function (fn) {
      if (typeof fn !== 'function') return function () {};
      return LicenseManager.subscribe(function () {
        fn(buildPublicSession());
      });
    },

    registerModule: function (moduleName) {
      if (!LicenseManager._initialized) LicenseManager.init();
      var pub = buildPublicSession();
      if (pub.authenticated) {
        var lastMs = pub.lastVerifiedAt ? new Date(pub.lastVerifiedAt).getTime() : 0;
        if (!lastMs || (Date.now() - lastMs) > TOKEN_REFRESH_THRESHOLD_MS) {
          AuthBridge.refreshSession();
        }
      }
      return pub;
    }
  };

  window.__sfxAuth = AuthBridge;

  // Cross-window / popup session synchronization via localStorage 'storage' event
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('storage', function (evt) {
      if (!evt || evt.key !== STORAGE_KEY_SESSION) return;
      var cached = readCredentials();
      if (cached && cached.activationToken && cached.email) {
        LicenseManager._session = cached;
        LicenseManager._status = 'active';
      } else {
        LicenseManager._session = null;
        LicenseManager._status = 'unactivated';
      }
      LicenseManager._emitChange();
      emitAuthChange();
    });
    window.addEventListener('sfx-license-changed', emitAuthChange);
  }

  // Run on startup
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () {
      LicenseManager.init();
    });
  } else {
    LicenseManager.init();
  }
})();
