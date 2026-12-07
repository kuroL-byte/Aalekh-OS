const crypto = require('node:crypto');
const fs = require('node:fs');
const { UPDATER_PUBLIC_KEY_PEM } = require('./updaterPublicKey.cjs');

function buildCanonicalManifestMessage(manifest) {
  return `${manifest.version}|${manifest.platform}|${manifest.sha256}|${manifest.url}|${manifest.releasedAt}`;
}

/**
 * Verifies a release manifest Ed25519 signature strictly against the embedded public key.
 */
function verifyManifestSignature(manifest, publicKeyPem = UPDATER_PUBLIC_KEY_PEM) {
  try {
    if (
      !manifest ||
      !manifest.version ||
      !manifest.platform ||
      !manifest.sha256 ||
      !manifest.url ||
      !manifest.releasedAt ||
      !manifest.signature
    ) {
      return false;
    }
    const message = buildCanonicalManifestMessage(manifest);
    return crypto.verify(
      null,
      Buffer.from(message, 'utf8'),
      publicKeyPem,
      Buffer.from(manifest.signature, 'base64')
    );
  } catch {
    return false;
  }
}

/**
 * Verifies a downloaded installer binary SHA-256 digest against a signed manifest.
 */
function verifyInstallerDigest(filePath, expectedSha256) {
  try {
    const hash = crypto.createHash('sha256');
    hash.update(fs.readFileSync(filePath));
    const actual = hash.digest('hex');
    const a = Buffer.from(actual, 'hex');
    const b = Buffer.from(String(expectedSha256).trim().toLowerCase(), 'hex');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

module.exports = {
  buildCanonicalManifestMessage,
  verifyManifestSignature,
  verifyInstallerDigest,
};
