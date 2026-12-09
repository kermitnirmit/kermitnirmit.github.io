/**
 * Backup encryption, done on the phone before anything is uploaded:
 *   passphrase --PBKDF2-SHA256 (600k rounds, random salt)--> AES-256-GCM key
 *   data = AES-GCM(gzip(JSON)), with a fresh random IV for every backup
 * The server only ever sees the envelope below; without the passphrase it is noise.
 */

export interface Envelope {
  v: 1;
  kdf: 'PBKDF2-SHA256';
  iter: number;
  /** base64 */
  salt: string;
  iv: string;
  data: string;
  /** Whether `data` was gzipped before encryption. */
  gz: boolean;
  at: number;
}

export const ITERATIONS = 600_000;

const enc = new TextEncoder();

export function toB64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

export function fromB64(s: string): Uint8Array<ArrayBuffer> {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function pipe(bytes: Uint8Array<ArrayBuffer>, stream: CompressionStream | DecompressionStream) {
  const out = await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer();
  return new Uint8Array(out);
}

const canGzip = () => typeof CompressionStream !== 'undefined' && typeof DecompressionStream !== 'undefined';

/** Derive the backup key. Non-extractable: it can encrypt and decrypt, but can't be read back out. */
export async function deriveKey(passphrase: string, salt: Uint8Array<ArrayBuffer>, iter = ITERATIONS): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', enc.encode(passphrase.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, base, { name: 'AES-GCM', length: 256 }, false, [
    'encrypt',
    'decrypt',
  ]);
}

export const newSalt = () => crypto.getRandomValues(new Uint8Array(16));

export async function seal(plain: string, key: CryptoKey, salt: Uint8Array, iter = ITERATIONS): Promise<Envelope> {
  const gz = canGzip();
  let bytes = enc.encode(plain);
  if (gz) bytes = await pipe(bytes, new CompressionStream('gzip'));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, bytes));
  return { v: 1, kdf: 'PBKDF2-SHA256', iter, salt: toB64(salt), iv: toB64(iv), data: toB64(ct), gz, at: Date.now() };
}

/** Decrypt with a key from deriveKey(passphrase, envelope salt). Throws on a wrong passphrase. */
export async function open(e: Envelope, key: CryptoKey): Promise<string> {
  let bytes: Uint8Array<ArrayBuffer>;
  try {
    bytes = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(e.iv) }, key, fromB64(e.data)));
  } catch {
    throw new Error('Wrong passphrase (or the backup is damaged).');
  }
  if (e.gz) bytes = await pipe(bytes, new DecompressionStream('gzip'));
  return new TextDecoder().decode(bytes);
}

export function isEnvelope(x: unknown): x is Envelope {
  const e = x as Envelope;
  return !!e && e.v === 1 && typeof e.salt === 'string' && typeof e.iv === 'string' && typeof e.data === 'string' && Number.isInteger(e.iter) && e.iter >= 100_000 && e.iter <= 10_000_000;
}
