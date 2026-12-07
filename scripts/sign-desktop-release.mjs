import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg.startsWith('--') && i + 1 < argv.length) {
      out[arg.slice(2)] = argv[i + 1];
      i += 1;
    }
  }
  return out;
}

function sha256File(filePath) {
  const hash = crypto.createHash('sha256');
  hash.update(fs.readFileSync(filePath));
  return hash.digest('hex');
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const version = args.version || '1.0.0';
  const platform = args.platform || 'win32';
  const url = args.url || '';
  const filePath = args.file;
  const outPath = args.out || path.join(process.cwd(), 'desktop', 'dist', `manifest-${platform}.json`);

  const privKeyPem =
    process.env.DESKTOP_UPDATER_PRIVATE_KEY ||
    (fs.existsSync(path.join(process.cwd(), '.keys', 'updater-private.pem'))
      ? fs.readFileSync(path.join(process.cwd(), '.keys', 'updater-private.pem'), 'utf8')
      : '');

  if (!privKeyPem) {
    console.error('[desktop:sign] Missing Ed25519 private key (.keys/updater-private.pem or DESKTOP_UPDATER_PRIVATE_KEY).');
    process.exit(1);
  }
  if (!filePath || !fs.existsSync(filePath)) {
    console.error(`[desktop:sign] Installer artifact not found: ${filePath || '(missing --file)'}`);
    process.exit(1);
  }
  if (!url) {
    console.error('[desktop:sign] Missing --url <https://...> download location.');
    process.exit(1);
  }

  const sha256 = sha256File(filePath);
  const releasedAt = new Date().toISOString();
  const canonicalMessage = `${version}|${platform}|${sha256}|${url}|${releasedAt}`;
  const signature = crypto
    .sign(null, Buffer.from(canonicalMessage, 'utf8'), privKeyPem)
    .toString('base64');

  const manifest = {
    version,
    platform,
    sha256,
    url,
    releasedAt,
    signature,
  };

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  console.log(`[desktop:sign] Signed ${platform} v${version} manifest -> ${outPath}`);
}

main();
