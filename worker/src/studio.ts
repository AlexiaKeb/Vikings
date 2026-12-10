// Studio de créations : designs ajoutés depuis le back-office (nom, ligne, histoire, formats) et leurs fichiers d'impression PNG.
import type { Env } from './env';
import { db } from './services';
import { AdminError } from './admin';
import { DESIGNS, SUPPORTS, registerDesigns, type Design, type LineId, type SupportId } from '../../shared/catalog';

interface Row { slug: string; name: string; line: LineId; story: string; supports: string[]; visible: boolean }

const toDesign = (r: Row): Design => ({ slug: r.slug, name: r.name, line: r.line, story: r.story, supports: r.supports.filter((s): s is SupportId => s in SUPPORTS) });

let loadedAt = 0;
/** Ajoute les designs du back-office au catalogue du Worker (mis en cache 60 secondes). */
export async function ensureCustomDesigns(env: Env) {
  if (Date.now() - loadedAt < 60_000) return;
  const rows = await db<Row[]>(env, 'custom_designs?visible=eq.true&select=slug,name,line,story,supports').catch(() => [] as Row[]);
  registerDesigns(rows.map(toDesign));
  loadedAt = Date.now();
}

export async function listStudioDesigns(env: Env) {
  const [custom, files, images] = await Promise.all([
    db<Row[]>(env, 'custom_designs?select=slug,name,line,story,supports,visible&order=created_at.desc'),
    db<{ slug: string; dark_url: string | null; light_url: string | null }[]>(env, 'design_files?select=slug,dark_url,light_url'),
    db<{ design_slug: string; shown: boolean }[]>(env, 'design_mockup_images?select=design_slug,shown'),
  ]);
  const count = (slug: string) => images.filter((i) => i.design_slug === slug).length;
  const file = (slug: string) => files.find((f) => f.slug === slug);
  const customSlugs = new Set(custom.map((r) => r.slug));
  const builtin = DESIGNS.filter((d) => !d.generator && !customSlugs.has(d.slug)).map((d) => ({ slug: d.slug, name: d.name, line: d.line, story: d.story, supports: d.supports, visible: true, custom: false }));
  return [...custom.map((r) => ({ ...r, custom: true })), ...builtin].map((d) => ({
    ...d, images: count(d.slug), files: file(d.slug) ?? (d.slug === 'valknut' ? { dark_url: '/designs/valknut-noir.png', light_url: '/designs/valknut-clair.png' } : null),
  }));
}

const slugify = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50);

export async function saveStudioDesign(env: Env, body: Record<string, unknown>) {
  const name = String(body.name ?? '').trim();
  if (name.length < 2 || name.length > 60) throw new AdminError('Le nom doit faire de 2 à 60 caractères');
  const slug = String(body.slug ?? '') || slugify(name);
  if (!/^[a-z0-9-]{2,50}$/.test(slug)) throw new AdminError('Nom invalide');
  if (DESIGNS.some((d) => d.slug === slug) && !(await db<unknown[]>(env, `custom_designs?slug=eq.${slug}&select=slug`)).length) throw new AdminError('Ce nom existe déjà dans le catalogue');
  const line = String(body.line ?? '') as LineId;
  if (!['clan', 'heritage', 'humour'].includes(line)) throw new AdminError('Ligne inconnue');
  const story = String(body.story ?? '').trim();
  if (story.length > 800) throw new AdminError('Histoire de 800 caractères maximum');
  const supports = (Array.isArray(body.supports) ? body.supports : []).map(String).filter((s) => s in SUPPORTS);
  if (!supports.length) throw new AdminError('Choisis au moins un format');
  const row = { slug, name, line, story, supports, visible: body.visible !== false };
  await db(env, 'custom_designs?on_conflict=slug', { method: 'POST', headers: { prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(row) });
  loadedAt = 0;
  return row;
}

export async function deleteStudioDesign(env: Env, slug: string) {
  if (!/^[a-z0-9-]{2,50}$/.test(slug)) throw new AdminError('Design invalide');
  await db(env, `custom_designs?slug=eq.${slug}`, { method: 'DELETE', headers: { prefer: 'return=minimal' } });
  loadedAt = 0;
  return { ok: true };
}

/** Enregistre un fichier d'impression PNG (variante « noir » pour fonds clairs, « clair » pour fonds sombres). */
export async function saveDesignFile(env: Env, body: Record<string, unknown>) {
  const slug = String(body.slug ?? '');
  const variant = body.variant === 'clair' ? 'clair' : 'noir';
  if (!/^[a-z0-9-]{2,50}$/.test(slug)) throw new AdminError('Design invalide');
  const b64 = String(body.data ?? '').replace(/^data:image\/png;base64,/, '');
  if (!b64 || b64.length > 16_000_000) throw new AdminError('Fichier absent ou trop lourd (12 Mo maximum)');
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  if (bytes[0] !== 0x89 || bytes[1] !== 0x50 || bytes[2] !== 0x4e || bytes[3] !== 0x47) throw new AdminError('Le fichier doit être un PNG');
  const path = `${slug}/${variant}.png`;
  const up = await fetch(`${env.SUPABASE_URL}/storage/v1/object/designs/${path}`, {
    method: 'POST',
    headers: { apikey: env.SUPABASE_SERVICE_KEY, authorization: `Bearer ${env.SUPABASE_SERVICE_KEY}`, 'content-type': 'image/png', 'x-upsert': 'true' },
    body: bytes,
  });
  if (!up.ok) throw new AdminError(`Enregistrement impossible (${up.status})`, 502);
  const url = `${env.SUPABASE_URL}/storage/v1/object/public/designs/${path}?v=${Date.now()}`;
  await db(env, 'design_files?on_conflict=slug', {
    method: 'POST', headers: { prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify({ slug, [variant === 'noir' ? 'dark_url' : 'light_url']: url, updated_at: new Date().toISOString() }),
  });
  return { url, variant };
}

/** URLs des fichiers d'un design : base de données d'abord, puis fichiers livrés avec le site. */
export async function designFileUrls(env: Env, slug: string): Promise<{ light: string; dark: string } | null> {
  const [row] = await db<{ dark_url: string | null; light_url: string | null }[]>(env, `design_files?slug=eq.${slug}&select=dark_url,light_url`).catch(() => []);
  if (row?.dark_url) return { dark: row.dark_url, light: row.light_url ?? row.dark_url };
  if (slug === 'valknut') return { dark: `${env.SITE_URL}/designs/valknut-noir.png`, light: `${env.SITE_URL}/designs/valknut-clair.png` };
  return null;
}
