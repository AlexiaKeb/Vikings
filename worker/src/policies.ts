// Pages de politiques éditables (CGV, mentions légales, retours, livraison, guide des tailles).
import type { Env } from './env';
import { db } from './services';
import { AdminError } from './admin';
import { sanitizeHtml } from '../../shared/richtext';

export const POLICIES: Record<string, string> = {
  cgv: 'Conditions générales de vente', 'mentions-legales': 'Mentions légales', retours: 'Retours et remboursements', livraison: 'Livraison', 'guide-des-tailles': 'Guide des tailles',
};
interface Row { slug: string; title: string; body: string }

/** Pour le site : seules les pages déjà rédigées (corps non vide). */
export const publicPolicies = (env: Env) => db<Row[]>(env, 'policies?select=slug,title,body').then((r) => r.filter((x) => x.body.trim())).catch(() => [] as Row[]);

export async function adminPolicies(env: Env) {
  const rows = await db<Row[]>(env, 'policies?select=slug,title,body').catch(() => null);
  return { tableMissing: rows === null, policies: Object.entries(POLICIES).map(([slug, title]) => ({ slug, title, body: rows?.find((r) => r.slug === slug)?.body ?? '' })) };
}

export async function savePolicy(env: Env, body: Record<string, unknown>) {
  const slug = String(body.slug ?? '');
  if (!(slug in POLICIES)) throw new AdminError('Page inconnue');
  const html = sanitizeHtml(String(body.body ?? ''));
  if (html.length > 40000) throw new AdminError('Texte trop long');
  await db(env, 'policies?on_conflict=slug', { method: 'POST', headers: { prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ slug, title: POLICIES[slug], body: html, updated_at: new Date().toISOString() }) });
  return { ok: true };
}
