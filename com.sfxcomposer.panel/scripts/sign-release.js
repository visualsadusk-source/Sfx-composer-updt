/*!
 * SFX Composer Pro — Release Integrity & Build Provenance Signing Script
 * Copyright (c) 2026 SFX Composer. All rights reserved.
 * Official Website: https://sfxcomposer.in/
 */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

const EXT_ROOT = path.resolve(__dirname, '..');
const DEFAULT_PRIVATE_KEY_PATH =
  process.env.SFX_RELEASE_PRIVATE_KEY ||
  'C:\\Users\\visua\\.sfxcomposer-keys\\release-private.pem';

const guard = require(path.join(EXT_ROOT, 'dist', 'integrity-guard.js'));
const identity = require(path.join(EXT_ROOT, 'dist', 'product-identity.js'));

function getGitCommitShort(cwd) {
  try {
    return execFileSync('git', ['rev-parse', '--short', 'HEAD'], {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore']
    }).trim();
  } catch (e) {
    return 'unknown';
  }
}

function listDistScripts(extRoot) {
  const distDir = path.join(extRoot, 'dist');
  if (!fs.existsSync(distDir)) return [];
  return fs
    .readdirSync(distDir)
    .filter((f) => /\.js$/i.test(f))
    .map((f) => 'dist/' + f)
    .sort();
}

function signRelease(options = {}) {
  const extRoot = options.extensionRoot || EXT_ROOT;
  const privKeyPath = options.privateKeyPath || DEFAULT_PRIVATE_KEY_PATH;
  const outPath = options.outputPath || path.join(extRoot, 'dist', 'integrity-manifest.json');

  if (!fs.existsSync(privKeyPath)) {
    throw new Error(
      `Private signing key not found at ${privKeyPath}. ` +
      'Store the release signing key outside the repository and set SFX_RELEASE_PRIVATE_KEY if needed.'
    );
  }

  const privateKeyPem = fs.readFileSync(privKeyPath, 'utf8');
  const files = {};

  for (const relPath of guard.PROTECTED_FILES) {
    const absPath = path.join(extRoot, relPath);
    if (!fs.existsSync(absPath)) {
      throw new Error(`Protected file missing: ${relPath}`);
    }
    const buf = fs.readFileSync(absPath);
    files[relPath] = crypto.createHash('sha256').update(buf).digest('hex');
  }

  const builtAt = new Date().toISOString();
  const version = identity.getVersion(extRoot);
  const gitCommit = getGitCommitShort(extRoot);
  const buildId = `sfx-pro-${version}-${builtAt.slice(0, 10).replace(/-/g, '')}-${gitCommit}`;

  const manifest = {
    product: 'SFX Composer',
    website: 'https://sfxcomposer.in/',
    algorithm: 'SHA-256',
    signatureAlgorithm: 'ECDSA-P256-SHA256',
    generatedAt: builtAt,
    provenance: {
      product: identity.PRODUCT_NAME,
      officialIdentity: identity.OFFICIAL_IDENTITY,
      owner: identity.OWNER,
      domain: identity.DOMAIN,
      copyright: identity.COPYRIGHT,
      version,
      buildId,
      builtAt,
      gitCommit,
      channel: 'official'
    },
    expectedDistScripts: listDistScripts(extRoot),
    files
  };

  const canonicalPayload = guard.canonicalizeManifestPayload(manifest);
  const signer = crypto.createSign('SHA256');
  signer.update(canonicalPayload, 'utf8');
  manifest.signature = signer.sign(privateKeyPem, 'base64');

  fs.writeFileSync(outPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  return { manifest, outPath };
}

if (require.main === module) {
  try {
    const { manifest, outPath } = signRelease();
    console.log(
      `[sign-release] Signed ${Object.keys(manifest.files).length} files (build ${manifest.provenance.buildId}) -> ${outPath}`
    );
  } catch (err) {
    console.error('[sign-release] ERROR:', err.message);
    process.exit(1);
  }
}

module.exports = { signRelease };
