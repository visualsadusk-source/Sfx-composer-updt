/*!
 * SFX Composer — Internationalization (i18n) Runtime Engine
 * Copyright (c) 2026 SFX Composer. All rights reserved.
 * Official Website: https://sfxcomposer.in/
 *
 * Lightweight, zero-dependency, Adobe CEP-compatible localization system
 * supporting 18 Adobe Marketplace languages with instant live switching,
 * variable interpolation, pluralization, locale-aware Intl formatting,
 * English fallback, and rAF-coalesced DOM translation.
 */
(function (root) {
  'use strict';

  var STORAGE_KEY = 'sfx_language.v1';
  var DEFAULT_LOCALE = 'en';

  // Exact 18 supported languages (Adobe Marketplace list)
  var SUPPORTED_LOCALES = [
    { code: 'en',    nativeName: 'English',       englishName: 'English' },
    { code: 'cs',    nativeName: 'Čeština',       englishName: 'Czech' },
    { code: 'nl',    nativeName: 'Nederlands',    englishName: 'Dutch' },
    { code: 'fi',    nativeName: 'Suomi',         englishName: 'Finnish' },
    { code: 'fr',    nativeName: 'Français',      englishName: 'French' },
    { code: 'de',    nativeName: 'Deutsch',       englishName: 'German' },
    { code: 'hi',    nativeName: 'हिन्दी',          englishName: 'Hindi' },
    { code: 'it',    nativeName: 'Italiano',      englishName: 'Italian' },
    { code: 'ja',    nativeName: '日本語',         englishName: 'Japanese' },
    { code: 'ko',    nativeName: '한국어',         englishName: 'Korean' },
    { code: 'nb',    nativeName: 'Norsk Bokmål',  englishName: 'Norwegian Bokmål' },
    { code: 'pl',    nativeName: 'Polski',        englishName: 'Polish' },
    { code: 'ro',    nativeName: 'Română',        englishName: 'Romanian' },
    { code: 'ru',    nativeName: 'Русский',       englishName: 'Russian' },
    { code: 'zh-CN', nativeName: '简体中文',       englishName: 'Simplified Chinese' },
    { code: 'es',    nativeName: 'Español',       englishName: 'Spanish' },
    { code: 'sv',    nativeName: 'Svenska',       englishName: 'Swedish' },
    { code: 'tr',    nativeName: 'Türkçe',        englishName: 'Turkish' }
  ];

  var LOCALE_SET = Object.create(null);
  SUPPORTED_LOCALES.forEach(function (item) {
    LOCALE_SET[item.code] = item;
  });

  var localeCache = Object.create(null);
  var enReverseMap = Object.create(null); // English string -> translation key
  var currentLocale = DEFAULT_LOCALE;
  var origTextMap = typeof WeakMap === 'function' ? new WeakMap() : null;
  var origAttrMap = typeof WeakMap === 'function' ? new WeakMap() : null;
  var changeListeners = [];
  var domObserver = null;
  var rafPending = false;
  var pendingRoots = [];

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

  function normalizeLocale(code) {
    if (!code || typeof code !== 'string') return DEFAULT_LOCALE;
    var trimmed = code.trim();
    if (LOCALE_SET[trimmed]) return trimmed;
    var lower = trimmed.toLowerCase();
    if (lower === 'zh' || lower === 'zh-cn' || lower === 'zh-hans' || lower === 'zh_cn') return 'zh-CN';
    if (lower === 'no' || lower === 'nb-no' || lower === 'nb_no') return 'nb';
    var base = lower.split(/[-_]/)[0];
    if (LOCALE_SET[base]) return base;
    return DEFAULT_LOCALE;
  }

  function resolveLocalesDir() {
    var req = getNodeRequire();
    if (!req) return null;
    try {
      var path = req('path');
      var fs = req('fs');
      if (typeof __dirname !== 'undefined') {
        var direct = path.join(__dirname, 'locales');
        if (fs.existsSync(direct)) return direct;
      }
      if (typeof window !== 'undefined' && window.location && window.location.pathname) {
        var locPath = decodeURIComponent(window.location.pathname);
        if (/^\/[A-Za-z]:/.test(locPath)) locPath = locPath.slice(1);
        var fromHtml = path.join(path.dirname(locPath), 'locales');
        if (fs.existsSync(fromHtml)) return fromHtml;
      }
    } catch (e) {}
    return null;
  }

  function loadLocaleSync(code) {
    var norm = normalizeLocale(code);
    if (localeCache[norm]) return localeCache[norm];

    var data = null;
    // 1. Primary path: synchronous Node fs read in Adobe CEP (fast, offline, zero flicker)
    var req = getNodeRequire();
    if (req) {
      try {
        var fs = req('fs');
        var path = req('path');
        var dir = resolveLocalesDir();
        if (dir) {
          var fp = path.join(dir, norm + '.json');
          if (fs.existsSync(fp)) {
            data = JSON.parse(fs.readFileSync(fp, 'utf8'));
          }
        }
      } catch (e) {}
    }

    // 2. Fallback path: synchronous XHR for browser preview environments
    if (!data && typeof XMLHttpRequest !== 'undefined') {
      try {
        var xhr = new XMLHttpRequest();
        xhr.open('GET', './locales/' + norm + '.json', false);
        xhr.send(null);
        if ((xhr.status === 200 || xhr.status === 0) && xhr.responseText) {
          data = JSON.parse(xhr.responseText);
        }
      } catch (e) {}
    }

    if (data && typeof data === 'object') {
      localeCache[norm] = data;
      if (norm === DEFAULT_LOCALE) {
        buildEnglishReverseMap(data);
      }
      return data;
    }

    return localeCache[DEFAULT_LOCALE] || {};
  }

  function buildEnglishReverseMap(enDict) {
    enReverseMap = Object.create(null);
    if (!enDict || typeof enDict !== 'object') return;
    Object.keys(enDict).forEach(function (key) {
      if (key === '_meta' || key.indexOf('greetings.') === 0 || key.indexOf('plural.') === 0) return;
      var val = enDict[key];
      if (typeof val !== 'string') return;
      var trimmed = val.trim();
      if (!trimmed || trimmed.indexOf('{') !== -1) return;
      if (!enReverseMap[trimmed]) {
        enReverseMap[trimmed] = key;
      }
    });
  }

  function getSettingsFilePath() {
    var req = getNodeRequire();
    if (!req) return null;
    try {
      var path = req('path');
      var os = req('os');
      var fs = req('fs');
      var base = null;
      if (typeof process !== 'undefined' && process.env && process.env.APPDATA) {
        base = path.join(process.env.APPDATA, 'SFX Composer');
      } else if (os.homedir) {
        base = path.join(os.homedir(), 'Library', 'Application Support', 'SFX Composer');
      }
      if (base && fs.existsSync(base)) {
        return path.join(base, 'settings.json');
      }
    } catch (e) {}
    return null;
  }

  function readPersistedLocale() {
    try {
      if (typeof localStorage !== 'undefined') {
        var ls = localStorage.getItem(STORAGE_KEY);
        if (ls && LOCALE_SET[normalizeLocale(ls)]) {
          return normalizeLocale(ls);
        }
      }
    } catch (e) {}

    // Secondary persistence: read from settings.json if present
    var req = getNodeRequire();
    if (req) {
      try {
        var fs = req('fs');
        var fp = getSettingsFilePath();
        if (fp && fs.existsSync(fp)) {
          var parsed = JSON.parse(fs.readFileSync(fp, 'utf8'));
          var lang = parsed && parsed.data ? parsed.data.language : (parsed && parsed.language);
          if (lang) return normalizeLocale(lang);
        }
      } catch (e) {}
    }

    return DEFAULT_LOCALE;
  }

  function persistLocale(code) {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(STORAGE_KEY, code);
      }
    } catch (e) {}

    // Non-destructively mirror into settings.json (never touches license/auth/other fields)
    var req = getNodeRequire();
    if (req) {
      try {
        var fs = req('fs');
        var fp = getSettingsFilePath();
        if (fp && fs.existsSync(fp)) {
          var raw = fs.readFileSync(fp, 'utf8');
          var parsed = JSON.parse(raw);
          if (parsed && typeof parsed === 'object') {
            if (parsed.data && typeof parsed.data === 'object') {
              parsed.data.language = code;
            } else {
              parsed.language = code;
            }
            fs.writeFileSync(fp, JSON.stringify(parsed, null, 2), 'utf8');
          }
        }
      } catch (e) {}
    }
  }

  function interpolate(template, vars) {
    if (typeof template !== 'string' || !vars || typeof vars !== 'object') return template;
    return template.replace(/\{([a-zA-Z0-9_]+)\}/g, function (full, name) {
      return Object.prototype.hasOwnProperty.call(vars, name) && vars[name] !== undefined && vars[name] !== null
        ? String(vars[name])
        : full;
    });
  }

  function t(key, vars, count) {
    if (!key || typeof key !== 'string') return '';
    var active = loadLocaleSync(currentLocale);
    var fallback = loadLocaleSync(DEFAULT_LOCALE);

    var resolvedKey = key;
    if (typeof count === 'number') {
      var pluralSuffix = count === 1 ? '_one' : '_other';
      if (active[key + pluralSuffix] !== undefined || fallback[key + pluralSuffix] !== undefined) {
        resolvedKey = key + pluralSuffix;
      }
      vars = Object.assign({ count: formatNumber(count) }, vars || {});
    }

    var str = active[resolvedKey];
    if (typeof str !== 'string' || !str.length) {
      str = fallback[resolvedKey];
    }
    if (typeof str !== 'string') {
      return key;
    }
    return interpolate(str, vars);
  }

  function formatNumber(value, options) {
    var num = Number(value);
    if (isNaN(num)) return String(value);
    try {
      return new Intl.NumberFormat(currentLocale, options || undefined).format(num);
    } catch (e) {
      return String(num);
    }
  }

  function formatDate(date, options) {
    try {
      var d = date instanceof Date ? date : new Date(date);
      if (isNaN(d.getTime())) return String(date);
      return new Intl.DateTimeFormat(currentLocale, options || { year: 'numeric', month: 'short', day: 'numeric' }).format(d);
    } catch (e) {
      return String(date);
    }
  }

  function formatTime(date, options) {
    try {
      var d = date instanceof Date ? date : new Date(date);
      if (isNaN(d.getTime())) return String(date);
      return new Intl.DateTimeFormat(currentLocale, options || { hour: '2-digit', minute: '2-digit' }).format(d);
    } catch (e) {
      return String(date);
    }
  }

  function formatDateTime(date, options) {
    try {
      var d = date instanceof Date ? date : new Date(date);
      if (isNaN(d.getTime())) return String(date);
      return new Intl.DateTimeFormat(currentLocale, options || {
        year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'
      }).format(d);
    } catch (e) {
      return String(date);
    }
  }

  function formatCurrency(amount, currencyCode) {
    var num = Number(amount);
    if (isNaN(num)) return String(amount);
    var curr = String(currencyCode || 'USD').toUpperCase();
    try {
      return new Intl.NumberFormat(currentLocale, { style: 'currency', currency: curr }).format(num);
    } catch (e) {
      return curr + ' ' + num;
    }
  }

  // Dynamic English UI patterns (plurals & counters) for compiled React components
  var DYNAMIC_PATTERNS = [
    { re: /^(\d+)\s+sounds?$/i, key: 'plural.sounds' },
    { re: /^(\d+)\s+files?$/i, key: 'plural.files' },
    { re: /^(\d+)\s+selected$/i, key: 'plural.selected' },
    { re: /^(\d+)\s+days?\s+remaining$/i, key: 'plural.days' },
    { re: /^(\d+)\s+hours?\s+remaining$/i, key: 'plural.hours' },
    { re: /^(\d+)\s+items?$/i, key: 'plural.items' }
  ];

  function shouldSkipString(s) {
    if (!s || s.length < 2 || s.length > 160) return true;
    // Skip file paths, URLs, emails, license keys, pure numbers/timecodes, audio filenames
    if (/^[A-Za-z]:\\|^\//i.test(s)) return true;
    if (/^https?:\/\//i.test(s)) return true;
    if (/^SFX-[A-Z0-9-]{4,}$/i.test(s)) return true;
    if (/^[\d:.,+\-%/ ]+$/.test(s)) return true;
    if (/\.(wav|mp3|aif|aiff|ogg|flac|m4a|aac|mp4|mov|zxp|json|js|css)$/i.test(s)) return true;
    return false;
  }

  function translateText(raw) {
    if (typeof raw !== 'string') return raw;
    var trimmed = raw.trim();
    if (shouldSkipString(trimmed)) return raw;

    // Ensure English reverse map is populated
    if (!localeCache[DEFAULT_LOCALE]) loadLocaleSync(DEFAULT_LOCALE);

    var key = enReverseMap[trimmed];
    if (key) {
      var translated = t(key);
      if (translated && translated !== key) {
        return raw.replace(trimmed, translated);
      }
      return raw;
    }

    for (var i = 0; i < DYNAMIC_PATTERNS.length; i++) {
      var p = DYNAMIC_PATTERNS[i];
      var m = trimmed.match(p.re);
      if (m) {
        var count = parseInt(m[1], 10);
        return raw.replace(trimmed, t(p.key, null, count));
      }
    }

    return raw;
  }

  function isSkippedElement(el) {
    if (!el || el.nodeType !== 1) return false;
    var tag = el.tagName;
    if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'CODE' || tag === 'PRE' || tag === 'NOSCRIPT' || tag === 'OPTION') {
      return true;
    }
    if (el.hasAttribute && el.hasAttribute('data-no-i18n')) return true;
    return false;
  }

  function translateAttributes(el) {
    if (!el || el.nodeType !== 1 || isSkippedElement(el)) return;

    // Explicit data-i18n attributes always take precedence
    if (el.getAttribute) {
      var dataKey = el.getAttribute('data-i18n');
      if (dataKey) {
        el.textContent = t(dataKey);
      }
      var phKey = el.getAttribute('data-i18n-placeholder');
      if (phKey && el.setAttribute) {
        el.setAttribute('placeholder', t(phKey));
      }
      var titleKey = el.getAttribute('data-i18n-title');
      if (titleKey && el.setAttribute) {
        el.setAttribute('title', t(titleKey));
      }
    }

    // Reverse-map translation for standard attributes on compiled React elements
    var attrs = ['placeholder', 'title', 'aria-label'];
    for (var i = 0; i < attrs.length; i++) {
      var attr = attrs[i];
      if (!el.hasAttribute || !el.hasAttribute(attr)) continue;
      var curVal = el.getAttribute(attr);
      if (!curVal) continue;

      var stored = origAttrMap ? origAttrMap.get(el) : null;
      if (!stored) {
        stored = {};
        if (origAttrMap) origAttrMap.set(el, stored);
      }
      if (stored[attr] === undefined) {
        stored[attr] = curVal;
      }
      var sourceVal = stored[attr];
      var nextVal = currentLocale === DEFAULT_LOCALE ? sourceVal : translateText(sourceVal);
      if (nextVal !== curVal) {
        el.setAttribute(attr, nextVal);
      }
    }
  }

  function translateTextNode(node) {
    if (!node || node.nodeType !== 3) return;
    var parent = node.parentNode;
    if (!parent || isSkippedElement(parent)) return;
    if (parent.hasAttribute && parent.hasAttribute('data-i18n')) return;

    var cur = node.nodeValue;
    if (!cur || !cur.trim()) return;

    var orig = origTextMap ? origTextMap.get(node) : undefined;
    if (orig === undefined) {
      orig = cur;
      if (origTextMap) origTextMap.set(node, orig);
    }

    var next = currentLocale === DEFAULT_LOCALE ? orig : translateText(orig);
    if (next !== cur) {
      node.nodeValue = next;
    }
  }

  function translateTree(rootNode) {
    if (typeof document === 'undefined') return;
    var target = rootNode || document.body;
    if (!target) return;

    if (target.nodeType === 3) {
      translateTextNode(target);
      return;
    }
    if (target.nodeType === 1) {
      if (isSkippedElement(target)) return;
      translateAttributes(target);
    }

    var children = target.childNodes;
    if (!children || !children.length) return;
    for (var i = 0; i < children.length; i++) {
      var child = children[i];
      if (child.nodeType === 3) {
        translateTextNode(child);
      } else if (child.nodeType === 1 && !isSkippedElement(child)) {
        translateTree(child);
      }
    }
  }

  function scheduleTreeTranslation(node) {
    if (currentLocale === DEFAULT_LOCALE) return;
    if (node && pendingRoots.indexOf(node) === -1) {
      pendingRoots.push(node);
    }
    if (rafPending) return;
    rafPending = true;
    var flush = function () {
      rafPending = false;
      var roots = pendingRoots.splice(0, pendingRoots.length);
      for (var i = 0; i < roots.length; i++) {
        translateTree(roots[i]);
      }
    };
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(flush);
    } else {
      setTimeout(flush, 16);
    }
  }

  function startObserver() {
    if (domObserver || typeof MutationObserver !== 'function' || typeof document === 'undefined' || !document.body) {
      return;
    }
    domObserver = new MutationObserver(function (mutations) {
      if (currentLocale === DEFAULT_LOCALE) return;
      for (var i = 0; i < mutations.length; i++) {
        var added = mutations[i].addedNodes;
        if (!added || !added.length) continue;
        for (var j = 0; j < added.length; j++) {
          var n = added[j];
          if (n.nodeType === 1 && !isSkippedElement(n)) {
            scheduleTreeTranslation(n);
          } else if (n.nodeType === 3) {
            scheduleTreeTranslation(n);
          }
        }
      }
    });
    domObserver.observe(document.body, { childList: true, subtree: true });
  }

  function applyDocumentLang(code) {
    if (typeof document !== 'undefined' && document.documentElement) {
      document.documentElement.setAttribute('lang', code);
      document.documentElement.setAttribute('dir', 'ltr');
    }
  }

  function setLocale(code, options) {
    var opts = options || {};
    var next = normalizeLocale(code);
    var prev = currentLocale;

    loadLocaleSync(DEFAULT_LOCALE);
    loadLocaleSync(next);
    currentLocale = next;
    applyDocumentLang(next);

    if (opts.persist !== false) {
      persistLocale(next);
    }

    if (typeof document !== 'undefined' && document.body) {
      translateTree(document.body);
    }

    if (prev !== next || opts.forceNotify) {
      changeListeners.slice(0).forEach(function (fn) {
        try { fn(next, prev); } catch (e) {}
      });
      if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
        try {
          window.dispatchEvent(new CustomEvent('sfx-locale-changed', {
            detail: { locale: next, prevLocale: prev }
          }));
        } catch (e) {}
      }
    }

    return next;
  }

  function onChange(fn) {
    if (typeof fn !== 'function') return function () {};
    changeListeners.push(fn);
    return function () {
      var idx = changeListeners.indexOf(fn);
      if (idx !== -1) changeListeners.splice(idx, 1);
    };
  }

  function init() {
    loadLocaleSync(DEFAULT_LOCALE);
    var saved = readPersistedLocale();
    currentLocale = saved;
    if (saved !== DEFAULT_LOCALE) {
      loadLocaleSync(saved);
    }
    applyDocumentLang(currentLocale);

    var onReady = function () {
      if (currentLocale !== DEFAULT_LOCALE) {
        translateTree(document.body);
      }
      startObserver();
    };

    if (typeof document !== 'undefined') {
      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', onReady);
      } else {
        onReady();
      }
    }
  }

  var api = {
    t: t,
    translateText: translateText,
    translateTree: translateTree,
    getLocale: function () { return currentLocale; },
    setLocale: setLocale,
    getSupportedLocales: function () { return SUPPORTED_LOCALES.slice(0); },
    isSupportedLocale: function (code) { return !!LOCALE_SET[normalizeLocale(code)]; },
    onChange: onChange,
    formatDate: formatDate,
    formatTime: formatTime,
    formatDateTime: formatDateTime,
    formatNumber: formatNumber,
    formatCurrency: formatCurrency,
    getLoadedLocales: function () { return Object.keys(localeCache); }
  };

  if (typeof window !== 'undefined') {
    window.__sfxI18n = api;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }

  init();
})(typeof window !== 'undefined' ? window : this);
