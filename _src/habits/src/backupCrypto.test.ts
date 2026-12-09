import { describe, expect, it } from 'vitest';
import { deriveKey, fromB64, isEnvelope, newSalt, open, seal } from './backupCrypto';

// Fewer rounds than production so the suite stays fast; the code path is identical.
const ITER = 1000;

describe('backup encryption', () => {
  it('round-trips with the right passphrase and hides the content', async () => {
    const salt = newSalt();
    const key = await deriveKey('correct horse battery staple', salt, ITER);
    const plain = JSON.stringify({ habits: [{ name: 'Meditate' }], note: 'x'.repeat(5000) });
    const e = await seal(plain, key, salt, ITER);

    expect(e.gz).toBe(true);
    expect(fromB64(e.data).length).toBeLessThan(plain.length / 4); // gzipped before encrypting
    expect(atob(e.data)).not.toContain('Meditate');
    expect(isEnvelope({ ...e, iter: 600_000 })).toBe(true);

    const again = await deriveKey('correct horse battery staple', fromB64(e.salt), e.iter);
    expect(await open(e, again)).toBe(plain);
  });

  it('rejects a wrong passphrase or tampered data', async () => {
    const salt = newSalt();
    const e = await seal('{"a":1}', await deriveKey('right', salt, ITER), salt, ITER);
    await expect(open(e, await deriveKey('wrong', salt, ITER))).rejects.toThrow(/Wrong passphrase/);
    const bytes = fromB64(e.data);
    bytes[0] ^= 1;
    const tampered = { ...e, data: btoa(String.fromCharCode(...bytes)) };
    await expect(open(tampered, await deriveKey('right', salt, ITER))).rejects.toThrow(/Wrong passphrase/);
  });

  it('uses a fresh IV every time', async () => {
    const salt = newSalt();
    const key = await deriveKey('p', salt, ITER);
    const [a, b] = await Promise.all([seal('same', key, salt, ITER), seal('same', key, salt, ITER)]);
    expect(a.iv).not.toBe(b.iv);
    expect(a.data).not.toBe(b.data);
  });
});
