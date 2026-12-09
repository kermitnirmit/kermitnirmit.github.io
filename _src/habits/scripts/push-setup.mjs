// Creates the reminder worker's secrets once, into worker/.dev.vars (git-ignored), and with
// --upload sends them to Cloudflare as Worker secrets. Secret values are never printed.
//
//   node scripts/push-setup.mjs            # create worker/.dev.vars if it doesn't exist
//   node scripts/push-setup.mjs --upload   # also upload VAPID keys + SETUP_KEY to the deployed worker
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const file = join(root, 'worker', '.dev.vars');
const b64url = (buf) => Buffer.from(buf).toString('base64url');

if (!existsSync(file)) {
  const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const pub = b64url(await crypto.subtle.exportKey('raw', kp.publicKey));
  const { d } = await crypto.subtle.exportKey('jwk', kp.privateKey);
  // 16 characters from an alphabet without look-alikes (0/O, 1/l/I), shown as xxxx-xxxx-xxxx-xxxx: 80 bits.
  const abc = 'abcdefghjkmnpqrstuvwxyz23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const raw = [...bytes].map((b) => abc[b % abc.length]).join('');
  const setup = raw.match(/.{4}/g).join('-');
  writeFileSync(
    file,
    [
      '# Reminder worker secrets. Git-ignored: never commit this file.',
      `VAPID_PUBLIC_KEY=${pub}`,
      `VAPID_PRIVATE_KEY=${d}`,
      `SETUP_KEY=${setup}`,
      '# Local testing only (not uploaded): accept push endpoints on localhost.',
      'ALLOW_LOCAL_PUSH=1',
      '',
    ].join('\n'),
    { mode: 0o600 },
  );
  console.log(`Created ${file}`);
} else {
  console.log(`${file} already exists; keeping it.`);
}

if (process.argv.includes('--upload')) {
  const vars = Object.fromEntries(
    readFileSync(file, 'utf8')
      .split('\n')
      .filter((l) => /^[A-Z_]+=/.test(l))
      .map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]),
  );
  const secrets = { VAPID_PUBLIC_KEY: vars.VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY: vars.VAPID_PRIVATE_KEY, SETUP_KEY: vars.SETUP_KEY };
  const r = spawnSync('npx', ['wrangler', 'secret', 'bulk', '-c', 'worker/wrangler.jsonc'], {
    cwd: root,
    input: JSON.stringify(secrets),
    stdio: ['pipe', 'inherit', 'inherit'],
  });
  process.exit(r.status ?? 1);
}
