// Collections gérées depuis le back-office. Les collections d'origine (Totem, Clan, North…) restent dans le code ;
// une ligne de la table « collections » les complète (texte, photo, SEO) ou en crée de nouvelles.
import type { Env } from './env';
import { db } from './services';
import { AdminError } from './admin';
import { registerCollections, LINES, type CollectionRow } from '../../shared/catalog';
import { sanitizeHtml } from '../../shared/richtext';

interface Db { slug: string; name: string; tagline: string; description: string; image: string | null; seo_title: string; seo_description: string; status: 'active' | 'draft'; sort_order: number }
const COLS = 'slug,name,tagline,description,image,seo_title,seo_description,status,sort_order';

/** Lit les collections et les enregistre dans le catalogue. Table absente : collections d'origine seulement. */
export async function loadCollections(env: Env): Promise<{ rows: Db[]; tableMissing: boolean }> {
  try {
    const rows = await db<Db[]>(env, `collections?select=${COLS}&order=sort_order.asc,updated_at.asc`);
    registerCollections(rows.map((r) => ({ slug: r.slug, name: r.name, tagline: r.tagline, description: r.description, image: r.image, seoTitle: r.seo_title, seoDescription: r.seo_description, status: r.status })));
    return { rows, tableMissing: false };
  } catch { registerCollections([]); return { rows: [], tableMissing: true }; }
}

export async function publicCollections(env: Env): Promise<CollectionRow[]> {
  const { rows } = await loadCollections(env);
  return rows.map((r) => ({ slug: r.slug, name: r.name, tagline: r.tagline, description: r.description, image: r.image, seoTitle: r.seo_title, seoDescription: r.seo_description, status: r.status }));
}

/** Pour l'admin : toutes les collections (d'origine + créées) avec le nombre de pièces. */
export async function adminCollections(env: Env) {
  const { rows, tableMissing } = await loadCollections(env);
  const counts = await db<{ line: string; status: string }[]>(env, 'pieces?select=line,status').catch(() => []);
  const byLine = new Map<string, { active: number; draft: number }>();
  for (const c of counts) { const v = byLine.get(c.line) ?? { active: 0, draft: 0 }; v[c.status === 'active' ? 'active' : 'draft']++; byLine.set(c.line, v); }
  return {
    tableMissing,
    collections: LINES.map((l) => { const row = rows.find((r) => r.slug === l.id); return { slug: l.id, name: l.name, tagline: l.tagline, description: l.description ?? '', image: l.image ?? null, seo_title: l.seoTitle ?? '', seo_description: l.seoDescription ?? '', status: l.hidden ? 'draft' : 'active', custom: Boolean(l.custom), saved: Boolean(row), pieces: byLine.get(l.id) ?? { active: 0, draft: 0 } }; }),
  };
}

const slugify = (t: string) => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);

export async function saveCollection(env: Env, body: Record<string, unknown>) {
  const name = String(body.name ?? '').trim();
  if (!name || name.length > 60) throw new AdminError('Nom obligatoire, 60 caractères maximum');
  const slug = String(body.slug ?? '').trim().toLowerCase() || slugify(name);
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) || slug.length < 2 || slug.length > 40) throw new AdminError('Adresse : lettres minuscules, chiffres et tirets, 2 à 40 caractères');
  if (['packs', 'index'].includes(slug)) throw new AdminError('Cette adresse est réservée');
  const tagline = String(body.tagline ?? '').trim().slice(0, 160);
  const description = sanitizeHtml(String(body.description ?? ''));
  if (description.length > 8000) throw new AdminError('Description trop longue');
  const image = String(body.image ?? '').trim() || null;
  if (image && !image.startsWith(`${env.SUPABASE_URL}/storage/v1/object/public/`)) throw new AdminError('Image invalide : ajoute-la avec le bouton « Ajouter une image ».');
  const seoTitle = String(body.seo_title ?? '').trim(), seoDescription = String(body.seo_description ?? '').trim();
  if (seoTitle.length > 70) throw new AdminError('Titre SEO : 70 caractères maximum');
  if (seoDescription.length > 170) throw new AdminError('Description SEO : 170 caractères maximum');
  if (body.status !== 'active' && body.status !== 'draft') throw new AdminError('Statut inconnu');
  const row = { slug, name, tagline, description, image, seo_title: seoTitle, seo_description: seoDescription, status: body.status, updated_at: new Date().toISOString() };
  await db(env, 'collections?on_conflict=slug', { method: 'POST', headers: { prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(row) });
  return row;
}

/** Supprime une collection créée (ou remet une collection d'origine à ses réglages de départ). Refusé si des pièces y sont rangées. */
export async function removeCollection(env: Env, body: Record<string, unknown>) {
  const slug = String(body.slug ?? '');
  if (!/^[a-z0-9-]{2,40}$/.test(slug)) throw new AdminError('Collection inconnue');
  const used = await db<{ printful_id: number }[]>(env, `pieces?line=eq.${encodeURIComponent(slug)}&select=printful_id&limit=1`).catch(() => []);
  if (used.length) throw new AdminError('Des pièces sont rangées dans cette collection : change leur collection d’abord.');
  await db(env, `collections?slug=eq.${slug}`, { method: 'DELETE', headers: { prefer: 'return=minimal' } });
  return { ok: true };
}
