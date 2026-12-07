/*!
 * SFX Composer — Automated 18-Language i18n Coverage & Integrity Validator
 * Copyright (c) 2026 SFX Composer. All rights reserved.
 *
 * Compares every supported locale JSON in dist/locales/ against en.json:
 * - Verifies exact 18 Adobe Marketplace locales exist (no missing, no unsupported).
 * - Verifies valid UTF-8 JSON without BOM.
 * - Verifies 100% key parity (0 missing keys, 0 extra keys, 0 empty strings).
 * - Verifies interpolation placeholder parity ({name}, {count}, etc.).
 * - Verifies native Unicode integrity (no replacement characters U+FFFD).
 * Fails with exit code 1 if any check fails.
 */
'use strict';

const fs = require('fs');
const path = require('path');

const EXPECTED_LOCALES = [
  'en', 'cs', 'nl', 'fi', 'fr', 'de', 'hi', 'it', 'ja',
  'ko', 'nb', 'pl', 'ro', 'ru', 'zh-CN', 'es', 'sv', 'tr'
];

function extractPlaceholders(str) {
  if (typeof str !== 'string') return [];
  const found = [];
  const re = /\{([a-zA-Z0-9_]+)\}/g;
  let m;
  while ((m = re.exec(str)) !== null) {
    found.push(m[1]);
  }
  return found.sort();
}

function validateLocales(options = {}) {
  const extRoot = options.extensionRoot || path.resolve(__dirname, '..');
  const localesDir = path.join(extRoot, 'dist', 'locales');

  if (!fs.existsSync(localesDir)) {
    throw new Error(`Locales directory not found: ${localesDir}`);
  }

  const diskFiles = fs.readdirSync(localesDir)
    .filter(f => f.endsWith('.json'))
    .map(f => f.replace(/\.json$/, ''))
    .sort();

  const expectedSorted = EXPECTED_LOCALES.slice().sort();
  const missingFiles = expectedSorted.filter(c => !diskFiles.includes(c));
  const extraFiles = diskFiles.filter(c => !expectedSorted.includes(c));

  const errors = [];
  if (missingFiles.length) errors.push(`Missing locale files: ${missingFiles.join(', ')}`);
  if (extraFiles.length) errors.push(`Unsupported extra locale files: ${extraFiles.join(', ')}`);

  const enPath = path.join(localesDir, 'en.json');
  if (!fs.existsSync(enPath)) {
    throw new Error('Base locale en.json is missing.');
  }

  const enRaw = fs.readFileSync(enPath);
  if (enRaw[0] === 0xEF && enRaw[1] === 0xBB && enRaw[2] === 0xBF) {
    errors.push('en.json contains UTF-8 BOM');
  }
  const enObj = JSON.parse(enRaw.toString('utf8'));
  const enKeys = Object.keys(enObj).filter(k => k !== '_meta').sort();

  const report = [];

  for (const code of EXPECTED_LOCALES) {
    const fp = path.join(localesDir, `${code}.json`);
    if (!fs.existsSync(fp)) continue;

    const rawBuf = fs.readFileSync(fp);
    if (rawBuf[0] === 0xEF && rawBuf[1] === 0xBB && rawBuf[2] === 0xBF) {
      errors.push(`${code}.json contains UTF-8 BOM`);
    }

    let obj;
    try {
      obj = JSON.parse(rawBuf.toString('utf8'));
    } catch (e) {
      errors.push(`${code}.json invalid JSON: ${e.message}`);
      continue;
    }

    if (!obj._meta || obj._meta.code !== code || !obj._meta.nativeName) {
      errors.push(`${code}.json missing valid _meta.code / _meta.nativeName`);
    }

    const keys = Object.keys(obj).filter(k => k !== '_meta').sort();
    const missing = enKeys.filter(k => !Object.prototype.hasOwnProperty.call(obj, k));
    const extra = keys.filter(k => !Object.prototype.hasOwnProperty.call(enObj, k));
    const empty = [];
    const placeholderMismatch = [];
    const brokenUnicode = [];

    for (const k of enKeys) {
      if (!Object.prototype.hasOwnProperty.call(obj, k)) continue;
      const val = obj[k];
      if (typeof val !== 'string' || !val.trim()) {
        empty.push(k);
        continue;
      }
      if (val.includes('\uFFFD')) {
        brokenUnicode.push(k);
      }
      const enPh = extractPlaceholders(enObj[k]).join(',');
      const locPh = extractPlaceholders(val).join(',');
      if (enPh !== locPh) {
        placeholderMismatch.push(`${k} (expected {${enPh}}, got {${locPh}})`);
      }
    }

    if (missing.length) errors.push(`${code}.json missing ${missing.length} key(s): ${missing.slice(0, 10).join(', ')}`);
    if (extra.length) errors.push(`${code}.json has ${extra.length} extra key(s): ${extra.slice(0, 10).join(', ')}`);
    if (empty.length) errors.push(`${code}.json has ${empty.length} empty value(s): ${empty.slice(0, 10).join(', ')}`);
    if (placeholderMismatch.length) errors.push(`${code}.json placeholder mismatch: ${placeholderMismatch.slice(0, 5).join('; ')}`);
    if (brokenUnicode.length) errors.push(`${code}.json broken Unicode U+FFFD in: ${brokenUnicode.slice(0, 5).join(', ')}`);

    const translatedCount = enKeys.length - missing.length - empty.length;
    const coveragePct = enKeys.length ? Math.round((translatedCount / enKeys.length) * 1000) / 10 : 0;

    report.push({
      code,
      nativeName: obj._meta ? obj._meta.nativeName : code,
      keys: translatedCount,
      total: enKeys.length,
      coveragePct,
      missing: missing.length,
      extra: extra.length
    });
  }

  if (errors.length > 0) {
    throw new Error('i18n validation failed:\n  - ' + errors.join('\n  - '));
  }

  return {
    ok: true,
    localeCount: EXPECTED_LOCALES.length,
    totalKeys: enKeys.length,
    report
  };
}

if (require.main === module) {
  try {
    const res = validateLocales();
    console.log(`[check-i18n] PASS: ${res.localeCount}/18 locales verified (${res.totalKeys} keys each, 100% coverage)`);
    for (const r of res.report) {
      console.log(`  - ${r.code.padEnd(6)} ${r.nativeName.padEnd(16)} ${r.keys}/${r.total} (${r.coveragePct}%)`);
    }
  } catch (err) {
    console.error('[check-i18n] ERROR:', err.message);
    process.exit(1);
  }
}

module.exports = { validateLocales, EXPECTED_LOCALES };
