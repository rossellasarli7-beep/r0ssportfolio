import type { Config, Context } from '@netlify/server';
import { getStore } from '@netlify/blobs';
import { getUser } from '@netlify/identity';
import { and, eq, gte, isNotNull } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { pageNotes, photos, portfolioSettings } from '../../db/schema.ts';
import { watermarkedPhoto } from '../../src/watermark.mjs';

const PER_PAGE = 6;
const DEFAULT_PAGES = 40;
const MAX_PAGES = 500;
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const MAX_CAPTION = 5000;
const MAX_FILM = 120;
const SETTINGS_ID = 'main';
// The portfolio owner can edit as soon as they sign in with this Google account,
// without needing a role assigned by hand. Users with the "admin" role can edit too.
const OWNER_EMAILS = ['rossellasarli7@gmail.com'];

const isOwner = (email: unknown, provider: unknown, roles: unknown) =>
  (Array.isArray(roles) && roles.includes('admin')) ||
  (provider === 'google' && typeof email === 'string' && OWNER_EMAILS.includes(email.trim().toLowerCase()));

const images = getStore('portfolio-images');

const json = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });

const WATERMARK_VERSION = 'watermark-v1';
const imageUrl = (key: string) => `/api/images/${WATERMARK_VERSION}/${encodeURIComponent(key)}`;

async function isEditor(req: Request): Promise<boolean> {
  const auth = req.headers.get('authorization') || '';
  if (!/^Bearer\s+\S+$/i.test(auth)) return false;
  // Netlify verifies the Identity token itself and exposes the user here. This keeps working
  // even when the site is behind Netlify's visitor protection.
  try {
    const user = await getUser();
    if (user) return isOwner(user.email, user.provider, user.roles);
  } catch {}
  try {
    const res = await fetch(new URL('/.netlify/identity/user', req.url), {
      headers: { authorization: auth },
    });
    if (!res.ok) return false;
    const user = await res.json();
    return isOwner(user?.email, user?.app_metadata?.provider, user?.app_metadata?.roles);
  } catch {
    return false;
  }
}

async function getPages(): Promise<number> {
  const [row] = await db.select().from(portfolioSettings).where(eq(portfolioSettings.id, SETTINGS_ID));
  return row?.pages ?? DEFAULT_PAGES;
}

async function setPages(pages: number) {
  await db
    .insert(portfolioSettings)
    .values({ id: SETTINGS_ID, pages })
    .onConflictDoUpdate({ target: portfolioSettings.id, set: { pages } });
}

const parseSlot = (value: string | undefined) => {
  const n = Number(value);
  return Number.isSafeInteger(n) && n >= 0 && n < MAX_PAGES * PER_PAGE ? n : null;
};

async function cleanupRow(slot: number) {
  const [row] = await db.select().from(photos).where(eq(photos.slot, slot));
  if (row && !row.imageKey && !(row.caption || '').trim()) await db.delete(photos).where(eq(photos.slot, slot));
}

async function handle(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const parts = url.pathname.replace(/^\/api\/?/, '').split('/').filter(Boolean);
  const [resource, id] = parts;
  const method = req.method;

  // Public reads
  if (resource === 'portfolio' && method === 'GET') {
    const [rows, pages, notes] = await Promise.all([db.select().from(photos), getPages(), db.select().from(pageNotes)]);
    const imgs: Record<number, string> = {};
    const desc: Record<number, string> = {};
    const capture: Record<number, { camera: NonNullable<typeof photos.$inferSelect.camera>; film: string | null }> = {};
    let maxSlot = -1;
    for (const r of rows) {
      if (r.imageKey) {
        imgs[r.slot] = imageUrl(r.imageKey);
        if (r.camera) capture[r.slot] = { camera: r.camera, film: r.film };
      }
      if ((r.caption || '').trim()) desc[r.slot] = r.caption!;
      if (r.imageKey || (r.caption || '').trim()) maxSlot = Math.max(maxSlot, r.slot);
    }
    const pageCount = Math.max(pages, Math.ceil((maxSlot + 1) / PER_PAGE), 1);
    const catalogue = Object.fromEntries(notes.filter(note => note.page <= pageCount)
      .map(({ page, ...note }) => [page, note]));
    return json({ pages: pageCount, imgs, desc, catalogue, capture });
  }

  if (resource === 'images' && method === 'GET' && id) {
    if (parts.length === 2 && id !== WATERMARK_VERSION) {
      return new Response(null, { status: 307, headers: { Location: `/api/images/${WATERMARK_VERSION}/${id}` } });
    }
    if (id !== WATERMARK_VERSION || parts.length !== 3) return new Response('Not found', { status: 404 });
    const key = decodeURIComponent(parts[2]);
    const original = await images.get(key, { type: 'arrayBuffer' });
    if (!original) return new Response('Not found', { status: 404 });
    const photo = await watermarkedPhoto(Buffer.from(original));
    return new Response(new Uint8Array(photo), {
      headers: {
        'Content-Type': 'image/webp',
        'Cache-Control': 'public, max-age=86400',
        'Netlify-CDN-Cache-Control': 'public, max-age=86400, durable',
      },
    });
  }

  if (resource === 'me' && method === 'GET') {
    return json({ editor: await isEditor(req) });
  }

  // Everything below requires the site owner
  if (!(await isEditor(req))) return json({ error: 'Not allowed' }, 403);

  if (resource === 'photos' && id) {
    const slot = parseSlot(id);
    if (slot === null) return json({ error: 'Invalid slot' }, 400);

    if (method === 'PUT') {
      const type = (req.headers.get('content-type') || '').split(';')[0].trim();
      if (!/^image\/(jpeg|png|webp)$/.test(type)) return json({ error: 'Unsupported image type' }, 415);
      const body = await req.arrayBuffer();
      if (!body.byteLength || body.byteLength > MAX_IMAGE_BYTES) return json({ error: 'Image too large' }, 413);
      const key = `${slot}-${crypto.randomUUID()}`;
      await images.set(key, body, { metadata: { contentType: type } });
      const [old] = await db.select().from(photos).where(eq(photos.slot, slot));
      await db
        .insert(photos)
        .values({ slot, imageKey: key })
        .onConflictDoUpdate({ target: photos.slot, set: { imageKey: key, camera: null, film: null, updatedAt: new Date() } });
      if (old?.imageKey) await images.delete(old.imageKey);
      const pages = await getPages();
      const needed = Math.ceil((slot + 1) / PER_PAGE);
      if (needed > pages) await setPages(needed);
      return json({ img: imageUrl(key) });
    }

    if (method === 'DELETE') {
      const [old] = await db.select().from(photos).where(eq(photos.slot, slot));
      if (old?.imageKey) {
        await db.update(photos).set({ imageKey: null, camera: null, film: null, updatedAt: new Date() }).where(eq(photos.slot, slot));
        await images.delete(old.imageKey);
        await cleanupRow(slot);
      }
      return json({ ok: true });
    }
  }

  if (resource === 'capture' && id && method === 'PUT') {
    const slot = parseSlot(id);
    if (slot === null) return json({ error: 'Invalid slot' }, 400);
    const data = await req.json().catch(() => null);
    const camera: unknown = data?.camera;
    if (camera !== null && camera !== 'kodak-ultra-f9' && camera !== 'iphone-15' && camera !== 'canon-eos-2000d') {
      return json({ error: 'Choose a supported camera' }, 400);
    }
    const film = camera === 'kodak-ultra-f9' && typeof data.film === 'string' ? data.film.trim() : null;
    if (camera === 'kodak-ultra-f9' && (!film || film.length > MAX_FILM)) {
      return json({ error: 'Enter the film stock (up to 120 characters)' }, 400);
    }
    const [updated] = await db.update(photos).set({ camera, film, updatedAt: new Date() })
      .where(and(eq(photos.slot, slot), isNotNull(photos.imageKey)))
      .returning({ slot: photos.slot });
    if (!updated) return json({ error: 'Photo not found' }, 404);
    return json({ capture: camera ? { camera, film } : null });
  }

  if (resource === 'captions' && id && method === 'PUT') {
    const slot = parseSlot(id);
    if (slot === null) return json({ error: 'Invalid slot' }, 400);
    const { caption } = await req.json().catch(() => ({}));
    const text = typeof caption === 'string' ? caption.slice(0, MAX_CAPTION) : '';
    const value = text.trim() ? text : null;
    await db
      .insert(photos)
      .values({ slot, caption: value })
      .onConflictDoUpdate({ target: photos.slot, set: { caption: value, updatedAt: new Date() } });
    await cleanupRow(slot);
    return json({ ok: true });
  }

  if (resource === 'page-notes' && id && method === 'PUT') {
    const page = Number(id);
    if (!Number.isSafeInteger(page) || page < 1 || page > MAX_PAGES || page > await getPages()) {
      return json({ error: 'Invalid page' }, 400);
    }
    const body = await req.json().catch(() => null);
    if (typeof body?.place !== 'string' || typeof body.date !== 'string' || typeof body.memory !== 'string') {
      return json({ error: 'Invalid catalogue note' }, 400);
    }
    const note = {
      place: body.place.trim().slice(0, 120),
      date: body.date.trim().slice(0, 80),
      memory: body.memory.trim().slice(0, 600),
    };
    if (!note.place && !note.date && !note.memory) {
      await db.delete(pageNotes).where(eq(pageNotes.page, page));
      return json({ note: null });
    }
    await db.insert(pageNotes).values({ page, ...note })
      .onConflictDoUpdate({ target: pageNotes.page, set: note });
    return json({ note });
  }

  if (resource === 'pages' && method === 'PUT') {
    const { pages } = await req.json().catch(() => ({}));
    if (!Number.isSafeInteger(pages) || pages < 1 || pages > MAX_PAGES) return json({ error: 'Invalid pages' }, 400);
    // Removing pages removes the photos and captions that were on them.
    const removed = await db
      .select()
      .from(photos)
      .where(gte(photos.slot, pages * PER_PAGE));
    if (removed.length) {
      await db.delete(photos).where(gte(photos.slot, pages * PER_PAGE));
      await Promise.all(removed.filter(r => r.imageKey).map(r => images.delete(r.imageKey!)));
    }
    await db.delete(pageNotes).where(gte(pageNotes.page, pages + 1));
    await setPages(pages);
    return json({ pages });
  }

  return json({ error: 'Not found' }, 404);
}

export default async (req: Request, _context: Context) => {
  try {
    return await handle(req);
  } catch (error) {
    console.error(error);
    return json({ error: 'Server error' }, 500);
  }
};

export const config: Config = { path: '/api/*' };
