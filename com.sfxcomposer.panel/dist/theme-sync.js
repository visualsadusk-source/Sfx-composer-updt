/* ==========================================================================
   SFX COMPOSER — SAFE DEFERRED THEME & ACCENT ATTRIBUTE SYNCHRONIZER
   Reads active --sfx-surface / --sfx-accent from React Settings and keeps
   html[data-sfx-theme] & html[data-sfx-accent] attributes in sync.
   ========================================================================== */
(function () {
  'use strict';

  var ACCENT_MAP = {
    '#0a84ff': 'blue',
    '#05488c': 'blue',
    '#bf5af2': 'purple',
    '#693285': 'purple',
    '#ff375f': 'pink',
    '#8c1e34': 'pink',
    '#ff9f0a': 'orange',
    '#8c5705': 'orange',
    '#30d158': 'green',
    '#1a7330': 'green',
    '#b0b0b8': 'graphite',
    '#616165': 'graphite'
  };

  function parseRgbLuminance(str) {
    if (!str) return 0;
    var s = String(str).trim().toLowerCase();
    var r = 0, g = 0, b = 0;
    if (s.charAt(0) === '#' && s.length === 7) {
      r = parseInt(s.slice(1, 3), 16);
      g = parseInt(s.slice(3, 5), 16);
      b = parseInt(s.slice(5, 7), 16);
    } else {
      var m = s.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
      if (!m) return 0;
      r = parseInt(m[1], 10);
      g = parseInt(m[2], 10);
      b = parseInt(m[3], 10);
    }
    return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  }

  function syncAttributes() {
    try {
      if (typeof document === 'undefined' || !document.documentElement) return;
      var root = document.documentElement;
      var st = root.style;
      var surf = (st.getPropertyValue('--sfx-surface') || '').trim().toLowerCase();
      var raised = (st.getPropertyValue('--sfx-surface-raised') || '').trim().toLowerCase();
      var acc = (st.getPropertyValue('--sfx-accent') || '').trim().toLowerCase();

      var themeId = 'default';
      if (surf && parseRgbLuminance(surf) > 0.5) {
        themeId = 'light';
      } else if (raised === '#070708' || raised === 'rgb(7, 7, 8)') {
        themeId = 'ultra-dark';
      }

      var accentId = ACCENT_MAP[acc] || 'blue';
      if (root.getAttribute('data-sfx-theme') !== themeId) {
        root.setAttribute('data-sfx-theme', themeId);
      }
      if (root.getAttribute('data-sfx-accent') !== accentId) {
        root.setAttribute('data-sfx-accent', accentId);
      }
    } catch (e) {}
  }

  function init() {
    syncAttributes();
    try {
      if (typeof MutationObserver !== 'undefined' && document.documentElement) {
        var obs = new MutationObserver(syncAttributes);
        obs.observe(document.documentElement, { attributes: true, attributeFilter: ['style'] });
      }
    } catch (e) {}
    // Periodic fallback during initial React mount
    setTimeout(syncAttributes, 150);
    setTimeout(syncAttributes, 600);
    setTimeout(syncAttributes, 1500);
  }

  if (typeof window !== 'undefined') {
    window.__sfxTheme = {
      sync: syncAttributes,
      getToken: function (name) {
        try {
          if (typeof document === 'undefined' || !document.documentElement) return '';
          var v = document.documentElement.style.getPropertyValue(name).trim();
          if (v) return v;
          if (typeof getComputedStyle === 'function') {
            return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
          }
        } catch (e) {}
        return '';
      }
    };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
