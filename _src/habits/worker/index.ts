/**
 * Habit reminder service (Cloudflare Worker).
 *
 *   GET    /vapid                 public key the app subscribes with
 *   PUT    /devices/:id           save a phone's push subscription, reminders and today's done list
 *   DELETE /devices/:id           forget a phone
 *   POST   /devices/:id/test      send a test notification
 *   GET    /backups               list saved backups (newest first)
 *   GET    /backups/:name         one backup: "latest" or a date (YYYY-MM-DD)
 *   PUT    /backups/:date         save today's backup (also becomes "latest")
 *   DELETE /backups               delete every backup
 *   cron   every 5 minutes        send reminders that are due and not done yet
 *
 * Everything but /vapid needs `Authorization: Bearer <SETUP_KEY>`. For reminders, only habit
 * names, reminder times and "done today" flags are stored. Backups arrive already encrypted
 * on the phone with a passphrase this service never sees, so they are opaque here.
 */
import { dueReminders, parseTime, type Device, type Reminder } from './schedule';
import { sendPush, type PushSubscriptionJSON, type VapidKeys } from './webpush';

export interface Env {
  PUSH: KVNamespace;
  VAPID_PUBLIC_KEY: string;
  VAPID_PRIVATE_KEY: string;
  SETUP_KEY: string;
  VAPID_SUBJECT: string;
  ALLOWED_ORIGINS: string;
  /** "1" only in local testing: accept push endpoints on localhost. */
  ALLOW_LOCAL_PUSH?: string;
}

const MAX_DEVICES = 20;
const MAX_BODY = 64 * 1024;
const MAX_BACKUP = 5 * 1024 * 1024;
/** Dated backups expire after this; "latest" never does. */
const BACKUP_TTL = 35 * 24 * 3600;
const PUSH_HOSTS = [/\.push\.apple\.com$/, /^fcm\.googleapis\.com$/, /\.push\.services\.mozilla\.com$/, /\.notify\.windows\.com$/];

const vapid = (env: Env): VapidKeys => ({ publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY, subject: env.VAPID_SUBJECT });

function corsHeaders(req: Request, env: Env): Record<string, string> {
  const origin = req.headers.get('Origin') ?? '';
  const allowed = env.ALLOWED_ORIGINS.split(',').map((s) => s.trim());
  if (!allowed.includes(origin)) return {};
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, PUT, POST, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

/** Constant-time string comparison, so the key can't be guessed one character at a time. */
async function sameKey(a: string, b: string) {
  if (!a || !b) return false;
  const enc = new TextEncoder();
  const [x, y] = await Promise.all([crypto.subtle.digest('SHA-256', enc.encode(a)), crypto.subtle.digest('SHA-256', enc.encode(b))]);
  const u = new Uint8Array(x);
  const v = new Uint8Array(y);
  let diff = 0;
  for (let i = 0; i < u.length; i++) diff |= u[i] ^ v[i];
  return diff === 0;
}

const str = (x: unknown, max: number) => (typeof x === 'string' ? x.slice(0, max) : '');

function validSubscription(x: unknown, env: Env): PushSubscriptionJSON | null {
  if (typeof x !== 'object' || x === null) return null;
  const s = x as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } };
  if (typeof s.endpoint !== 'string' || typeof s.keys?.p256dh !== 'string' || typeof s.keys?.auth !== 'string') return null;
  let url: URL;
  try {
    url = new URL(s.endpoint);
  } catch {
    return null;
  }
  const local = env.ALLOW_LOCAL_PUSH === '1' && (url.hostname === 'localhost' || url.hostname === '127.0.0.1');
  if (!local && (url.protocol !== 'https:' || !PUSH_HOSTS.some((re) => re.test(url.hostname)))) return null;
  return { endpoint: s.endpoint, keys: { p256dh: s.keys.p256dh, auth: s.keys.auth } };
}

/** Only links back into the app itself: "./#/" followed by a plain route. */
function appUrl(x: unknown): string | undefined {
  return typeof x === 'string' && x.length <= 120 && /^\.\/#\/[A-Za-z0-9/_%.-]*$/.test(x) ? x : undefined;
}

function validReminders(x: unknown): Reminder[] {
  if (!Array.isArray(x)) return [];
  return x
    .slice(0, 100)
    .map((r) => ({
      id: str(r?.id, 64),
      name: str(r?.name, 120),
      body: str(r?.body, 200),
      time: str(r?.time, 5),
      days: typeof r?.days === 'number' ? r.days & 127 : 127,
      url: appUrl(r?.url),
    }))
    .filter((r) => r.id && parseTime(r.time) !== null && r.days);
}

function validDone(x: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (typeof x !== 'object' || x === null) return out;
  for (const [k, v] of Object.entries(x).slice(0, 200)) if (typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v)) out[k.slice(0, 64)] = v;
  return out;
}

async function handle(req: Request, env: Env): Promise<Response> {
  const url = new URL(req.url);
  const json = (body: unknown, status = 200) => Response.json(body, { status });

  if (req.method === 'GET' && url.pathname === '/vapid') return json({ publicKey: env.VAPID_PUBLIC_KEY });

  const b = /^\/backups(?:\/(latest|\d{4}-\d\d-\d\d))?$/.exec(url.pathname);
  const m = /^\/devices\/([A-Za-z0-9-]{8,64})(\/test)?$/.exec(url.pathname);
  if (!m && !b) return json({ error: 'not found' }, 404);
  const auth = req.headers.get('Authorization') ?? '';
  if (!(await sameKey(auth.replace(/^Bearer\s+/i, ''), env.SETUP_KEY))) return json({ error: 'wrong setup key' }, 401);
  if (b) return backups(req, env, b[1]);
  if (!m) return json({ error: 'not found' }, 404);
  const key = `dev:${m[1]}`;

  if (m[2]) {
    if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405);
    const dev = await env.PUSH.get<Device>(key, 'json');
    if (!dev) return json({ error: 'device not registered' }, 404);
    const r = await sendPush(dev.sub, { title: 'Reminders are on', body: 'You will get a notification at each habit’s reminder time.', tag: 'test', url: './' }, vapid(env));
    if (!r.ok && r.gone) await env.PUSH.delete(key);
    return r.ok ? json({ ok: true }) : json({ error: `push service said ${r.status}`, detail: r.body.slice(0, 300) }, 502);
  }

  if (req.method === 'DELETE') {
    await env.PUSH.delete(key);
    return json({ ok: true });
  }

  if (req.method === 'PUT') {
    const text = await req.text();
    if (text.length > MAX_BODY) return json({ error: 'too large' }, 413);
    let body: Record<string, unknown>;
    try {
      body = JSON.parse(text);
    } catch {
      return json({ error: 'bad json' }, 400);
    }
    const sub = validSubscription(body.subscription, env);
    if (!sub) return json({ error: 'bad subscription' }, 400);
    const prev = await env.PUSH.get<Device>(key, 'json');
    if (!prev) {
      const { keys } = await env.PUSH.list({ prefix: 'dev:', limit: MAX_DEVICES + 1 });
      if (keys.length >= MAX_DEVICES) return json({ error: 'too many devices' }, 409);
    }
    const dev: Device = {
      sub,
      tz: str(body.tz, 64) || 'UTC',
      reminders: validReminders(body.reminders),
      done: validDone(body.done),
      sent: prev?.sent ?? {},
      updated: Date.now(),
    };
    await env.PUSH.put(key, JSON.stringify(dev));
    return json({ ok: true, reminders: dev.reminders.length });
  }

  return json({ error: 'method not allowed' }, 405);
}

interface BackupMeta {
  size: number;
  at: number;
}

/** Encrypted backups: stored as-is, checked only for shape and size. */
async function backups(req: Request, env: Env, name: string | undefined): Promise<Response> {
  const json = (body: unknown, status = 200) => Response.json(body, { status });
  if (req.method === 'GET' && !name) {
    const out: { name: string; size: number; at: number }[] = [];
    let cursor: string | undefined;
    do {
      const page = await env.PUSH.list<BackupMeta>({ prefix: 'bak:', cursor });
      for (const k of page.keys) out.push({ name: k.name.slice(4), size: k.metadata?.size ?? 0, at: k.metadata?.at ?? 0 });
      cursor = page.list_complete ? undefined : page.cursor;
    } while (cursor);
    out.sort((a, b) => (a.name === 'latest' ? -1 : b.name === 'latest' ? 1 : b.name.localeCompare(a.name)));
    return json({ backups: out });
  }
  if (req.method === 'GET' && name) {
    const v = await env.PUSH.get(`bak:${name}`);
    return v === null ? json({ error: 'no such backup' }, 404) : new Response(v, { headers: { 'Content-Type': 'application/json' } });
  }
  if (req.method === 'PUT' && name && name !== 'latest') {
    const text = await req.text();
    if (text.length > MAX_BACKUP) return json({ error: 'backup too large' }, 413);
    let e: Record<string, unknown>;
    try {
      e = JSON.parse(text);
    } catch {
      return json({ error: 'bad json' }, 400);
    }
    if (e.v !== 1 || typeof e.salt !== 'string' || typeof e.iv !== 'string' || typeof e.data !== 'string') return json({ error: 'not an encrypted backup' }, 400);
    const metadata: BackupMeta = { size: text.length, at: Date.now() };
    await Promise.all([
      env.PUSH.put(`bak:${name}`, text, { metadata, expirationTtl: BACKUP_TTL }),
      env.PUSH.put('bak:latest', text, { metadata }),
    ]);
    return json({ ok: true });
  }
  if (req.method === 'DELETE' && !name) {
    const { keys } = await env.PUSH.list({ prefix: 'bak:' });
    await Promise.all(keys.map((k) => env.PUSH.delete(k.name)));
    return json({ ok: true, deleted: keys.length });
  }
  return json({ error: 'method not allowed' }, 405);
}

export async function runReminders(env: Env, now = new Date()) {
  let cursor: string | undefined;
  do {
    const page = await env.PUSH.list({ prefix: 'dev:', cursor });
    for (const { name } of page.keys) {
      const dev = await env.PUSH.get<Device>(name, 'json');
      if (!dev) continue;
      const { local, due } = dueReminders(dev, now);
      if (!due.length) continue;
      let gone = false;
      for (const r of due) {
        const res = await sendPush(dev.sub, { title: r.name, body: r.body, tag: `habit-${r.id}`, url: r.url ?? `./#/habit/${encodeURIComponent(r.id)}` }, vapid(env));
        if (res.ok) dev.sent[r.id] = local.date;
        else if (res.gone) gone = true;
        else console.warn(`push to ${name} failed: ${res.status} ${res.body.slice(0, 200)}`);
        if (gone) break;
      }
      if (gone) await env.PUSH.delete(name);
      else await env.PUSH.put(name, JSON.stringify(dev));
    }
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor);
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const cors = corsHeaders(req, env);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    let res: Response;
    try {
      res = await handle(req, env);
    } catch (e) {
      console.error(e);
      res = Response.json({ error: 'server error' }, { status: 500 });
    }
    for (const [k, v] of Object.entries(cors)) res.headers.set(k, v);
    return res;
  },

  async scheduled(_event: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(runReminders(env));
  },
} satisfies ExportedHandler<Env>;
