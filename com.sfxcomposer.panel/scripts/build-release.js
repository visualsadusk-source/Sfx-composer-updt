/*!
 * SFX Composer — Clean Release Packaging Script
 * Copyright (c) 2026 SFX Composer. All rights reserved.
 * Official Website: https://sfxcomposer.in/
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { signRelease } = require('./sign-release');
const { validateLocales } = require('./check-i18n');

const EXT_ROOT = path.resolve(__dirname, '..');

const EXCLUDED_DIRS = new Set([
  '.git',
  'scripts',
  'supabase',
  'node_modules',
  'tests',
  '__tests__',
  'release-build'
]);

const EXCLUDED_EXTENSIONS = new Set([
  '.map',
  '.pem',
  '.key',
  '.tmp',
  '.bak',
  '.log'
]);

const EXCLUDED_BASENAMES = new Set([
  '.DS_Store',
  'Thumbs.db',
  '.env',
  '.env.local'
]);

function shouldExclude(relPath, isDir) {
  const normalized = relPath.replace(/\\/g, '/');
  const parts = normalized.split('/');
  const base = parts[parts.length - 1];

  if (EXCLUDED_BASENAMES.has(base)) return true;
  if (isDir && EXCLUDED_DIRS.has(base)) return true;
  if (!isDir) {
    const ext = path.extname(base).toLowerCase();
    if (EXCLUDED_EXTENSIONS.has(ext)) return true;
    if (base.endsWith('.d.ts') || base.endsWith('.spec.js') || base.endsWith('.test.js')) {
      return true;
    }
  }
  return false;
}

function copyCleanTree(srcDir, destDir, relBase = '') {
  fs.mkdirSync(destDir, { recursive: true });
  const entries = fs.readdirSync(srcDir, { withFileTypes: true });
  let fileCount = 0;

  for (const entry of entries) {
    const relPath = relBase ? `${relBase}/${entry.name}` : entry.name;
    const isDir = entry.isDirectory();
    if (shouldExclude(relPath, isDir)) continue;

    const srcPath = path.join(srcDir, entry.name);
    const destPath = path.join(destDir, entry.name);

    if (isDir) {
      fileCount += copyCleanTree(srcPath, destPath, relPath);
    } else if (entry.isFile()) {
      fs.copyFileSync(srcPath, destPath);
      fileCount++;
    }
  }
  return fileCount;
}

function assertNoSecretsInRelease(stagingDir) {
  const SECRET_PATTERNS = [
    /-----BEGIN (?:EC |RSA )?PRIVATE KEY-----/,
    /SUPABASE_SERVICE_ROLE_KEY\s*[:=]\s*['"][^'"]{12,}/,
    /TRIAL_SIGNING_SECRET\s*[:=]\s*['"][^'"]{12,}/,
    /RAZORPAY_KEY_SECRET\s*[:=]\s*['"][^'"]{12,}/,
    /eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9\.[A-Za-z0-9_-]*c2VydmljZV9yb2xl/
  ];

  const violations = [];
  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      const rel = path.relative(stagingDir, full).replace(/\\/g, '/');
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile()) {
        if (/\.(pem|key|map|env)$/i.test(entry.name)) {
          violations.push(`Forbidden file in release: ${rel}`);
          continue;
        }
        if (/\.(js|jsx|json|html|xml|css|md|txt)$/i.test(entry.name)) {
          const content = fs.readFileSync(full, 'utf8');
          for (const pat of SECRET_PATTERNS) {
            if (pat.test(content)) {
              violations.push(`Secret pattern (${pat}) matched in ${rel}`);
            }
          }
        }
      }
    }
  }
  walk(stagingDir);
  if (violations.length > 0) {
    throw new Error('Release secret hygiene check failed:\n  - ' + violations.join('\n  - '));
  }
}

function buildRelease(options = {}) {
  const extRoot = options.extensionRoot || EXT_ROOT;
  const outRoot = options.outputDir || path.join(extRoot, 'release-build');
  const stagingDir = path.join(outRoot, 'com.sfxcomposer.panel');

  // Fail build immediately if any of the 18 locales has missing keys or broken placeholders
  validateLocales({ extensionRoot: extRoot });

  if (!options.skipSign) {
    signRelease({ extensionRoot: extRoot, privateKeyPath: options.privateKeyPath });
  }

  fs.rmSync(stagingDir, { recursive: true, force: true });
  const fileCount = copyCleanTree(extRoot, stagingDir);
  assertNoSecretsInRelease(stagingDir);

  let zipPath = null;
  if (options.createZip) {
    zipPath = path.join(outRoot, 'com.sfxcomposer.panel-release.zip');
    fs.rmSync(zipPath, { force: true });
    if (process.platform === 'win32') {
      execFileSync('powershell', [
        '-NoProfile',
        '-Command',
        `Compress-Archive -Path '${stagingDir}\\*' -DestinationPath '${zipPath}' -Force`
      ], { stdio: 'inherit' });
    } else {
      execFileSync('zip', ['-r', '-q', zipPath, '.'], { cwd: stagingDir, stdio: 'inherit' });
    }
  }

  return { stagingDir, zipPath, fileCount };
}

if (require.main === module) {
  try {
    const createZip = process.argv.includes('--zip');
    const result = buildRelease({ createZip });
    console.log(`[build-release] Staged ${result.fileCount} clean files -> ${result.stagingDir}`);
    if (result.zipPath) {
      console.log(`[build-release] Archive created -> ${result.zipPath}`);
    }
  } catch (err) {
    console.error('[build-release] ERROR:', err.message);
    process.exit(1);
  }
}

module.exports = { buildRelease, shouldExclude, assertNoSecretsInRelease };
