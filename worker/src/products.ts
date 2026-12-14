// Fiches produit : textes, statut, tags et ordre modifiables. Les prix et supports restent dans shared/catalog.ts.
import type { Env } from './env';
import { db } from './services';
import { AdminError } from './admin';
import { getDesign } from '../../shared/catalog';
import { publicColors } from './variants';
import { publicPrices } from './prices';
import { publicPieces } from './printful-products';

export interface Override { design_slug: string; title: string | null; description: string | null; status: 'active' | 'draft'; tags: string[]; sort_order: number }

const COLS = 'design_slug,title,description,status,tags,sort_order';

/** Public : sert au build du site. Ne révèle que les fiches actives et la liste des slugs en brouillon. */
export async function publicCatalog(env: Env) {
  const rows = await db<Override[]>(env, `product_overrides?select=${COLS}`);
  // Vues affichées, la principale d'abord.
  const mockups = await db<{ design_slug: string; support: string; color: string; url: string; is_primary: boolean }[]>(env, 'design_mockup_images?shown=eq.true&select=design_slug,support,color,url,is_primary&order=is_primary.desc,updated_at.asc').catch(() => []);
  const customDesigns = await db<{ slug: string; name: string; line: string; story: string; supports: string[] }[]>(env, 'custom_designs?visible=eq.true&select=slug,name,line,story,supports&order=created_at.desc').catch(() => []);
  return {
    customDesigns,
    mockups,
    pieces: await publicPieces(env).catch(() => []),
    supportColors: await publicColors(env),
    prices: await publicPrices(env),
    drafts: rows.filter((r) => r.status === 'draft').map((r) => r.design_slug),
    overrides: rows.filter((r) => r.status === 'active').map(({ design_slug, title, description, tags, sort_order }) => ({ design_slug, title, description, tags, sort_order })),
  };
}

export const listOverrides = (env: Env) => db<Override[]>(env, `product_overrides?select=${COLS}`);

export async function saveOverride(env: Env, slug: string, body: Record<string, unknown>) {
  if (!getDesign(slug)) throw new AdminError('Produit inconnu', 404);
  const title = String(body.title ?? '').trim();
  const description = String(body.description ?? '').trim();
  if (title.length > 80) throw new AdminError('Titre de 80 caractères maximum');
  if (description.length > 1500) throw new AdminError('Description de 1 500 caractères maximum');
  if (body.status !== 'active' && body.status !== 'draft') throw new AdminError('Statut inconnu');
  const tags = [...new Set((Array.isArray(body.tags) ? body.tags : []).map((t) => String(t).trim().toLowerCase()).filter(Boolean))];
  if (tags.length > 10 || tags.some((t) => t.length > 30)) throw new AdminError('10 tags maximum, 30 caractères chacun');
  const sort = Math.trunc(Number(body.sort_order ?? 0));
  if (!Number.isFinite(sort) || sort < -999 || sort > 999) throw new AdminError('Ordre entre -999 et 999');
  const row = { design_slug: slug, title: title || null, description: description || null, status: body.status, tags, sort_order: sort, updated_at: new Date().toISOString() };
  await db(env, 'product_overrides?on_conflict=design_slug', { method: 'POST', headers: { prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(row) });
  return row;
}

/** Déclenche la republication du site (hook de déploiement Cloudflare Pages). */
export async function publishSite(env: Env) {
  if (!env.PAGES_DEPLOY_HOOK) throw new AdminError('La republication n’est pas encore configurée (secret PAGES_DEPLOY_HOOK du Worker)', 503);
  const res = await fetch(env.PAGES_DEPLOY_HOOK, { method: 'POST' });
  if (!res.ok) throw new AdminError(`Cloudflare a refusé la republication (${res.status})`, 502);
  return { ok: true };
}
