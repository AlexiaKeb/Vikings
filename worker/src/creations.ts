// Créations des clients : fichiers d'impression (envoyés par le navigateur) et aperçus fabriqués par Printful sur la vraie pièce.
import type { Env } from './env';
import { db } from './services';
import { CartError } from '../../shared/pricing';
import { AdminError } from './admin';
import { SUPPORTS, isLightColor, type SupportId } from '../../shared/catalog';
import { pf, PF_PRODUCT, findVariants, placementFor, layerFor } from './printful';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export type ArtVariant = 'light' | 'dark' | 'poster';

/** Quelle version du fichier pour quelle pièce : affiche et toile = fond de couleur ; mug et tote = encre foncée ; vêtements selon la couleur. */
export const artVariantFor = (support: SupportId, color: string): ArtVariant =>
  support === 'poster' || support === 'canvas' ? 'poster' : SUPPORTS[support].kind === 'object' ? 'dark' : isLightColor(color) ? 'dark' : 'light';

export const creationArtUrl = (env: Env, id: string, variant: ArtVariant) => `${env.SUPABASE_URL}/storage/v1/object/public/creations/${id}/${variant}.png`;

const store = (env: Env, path: string, body: ArrayBuffer, type: string) =>
  fetch(`${env.SUPABASE_URL}/storage/v1/object/creations/${path}`, {
    method: 'POST', headers: { apikey: env.SUPABASE_SERVICE_KEY, authorization: `Bearer ${env.SUPABASE_SERVICE_KEY}`, 'content-type': type, 'x-upsert': 'true' }, body,
  });

/** Public : le navigateur dépose le fichier d'impression d'une création déjà enregistrée. */
export async function saveCreationArt(env: Env, body: Record<string, unknown>) {
  const id = String(body.creation ?? '');
  const variant = String(body.variant ?? '') as ArtVariant;
  if (!UUID.test(id) || !['light', 'dark', 'poster'].includes(variant)) throw new CartError('Fichier invalide');
  const b64 = String(body.data ?? '');
  if (b64.length > 4_000_000) throw new CartError('Fichier trop lourd');
  const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const png = [0x89, 0x50, 0x4e, 0x47].every((v, i) => bin[i] === v);
  if (!png) throw new CartError('Le fichier doit être un PNG');
  const found = await db<{ id: string }[]>(env, `creations?id=eq.${id}&select=id`);
  if (!found.length) throw new CartError('Création inconnue');
  const up = await store(env, `${id}/${variant}.png`, bin.buffer, 'image/png');
  if (!up.ok) throw new Error(`Dépôt du fichier impossible (${up.status})`);
  return { ok: true };
}

/** Public : aperçu Printful d'une création sur une pièce et une couleur. Mis en mémoire pour ne pas le redemander. */
export async function previewCreation(env: Env, body: Record<string, unknown>) {
  const id = String(body.creation ?? '');
  const support = String(body.support ?? '') as SupportId;
  const color = String(body.color ?? '');
  if (!UUID.test(id) || !SUPPORTS[support]) throw new CartError('Demande invalide');
  const apparel = SUPPORTS[support].kind === 'apparel';
  if (apparel ? !SUPPORTS[support].colors.includes(color) : color !== 'Standard') throw new CartError('Couleur invalide');

  const cached = await db<{ urls: string[] }[]>(env, `creation_previews?creation_id=eq.${id}&support=eq.${support}&color=eq.${encodeURIComponent(color)}&select=urls`);
  if (cached[0]?.urls?.length) return { urls: cached[0].urls, cached: true };

  // Garde-fous : Printful limite les demandes, et cette route est publique.
  const since = new Date(Date.now() - 3600_000).toISOString();
  const [mine, all] = await Promise.all([
    db<{ support: string }[]>(env, `creation_previews?creation_id=eq.${id}&select=support`),
    db<{ support: string }[]>(env, `creation_previews?created_at=gte.${since}&select=support`),
  ]);
  if (mine.length >= 8 || all.length >= 80) throw new CartError('Trop d’aperçus demandés pour l’instant : réessaie dans quelques minutes.');

  const productId = PF_PRODUCT[support];
  if (!productId) throw new CartError('Aperçu indisponible pour cette pièce.');
  const variants = await findVariants(env, productId, support, [color]);
  const variantId = variants[color];
  if (!variantId) throw new CartError('Cette couleur n’est pas disponible chez Printful.');
  const area = await placementFor(env, productId);
  const styles = (area as { mockup_styles?: { id: number; category_name?: string; view_name?: string }[] }).mockup_styles ?? [];
  const seen = new Set<string>();
  const styleIds = styles.filter((m) => { const k = `${m.category_name}|${m.view_name}`; if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 2).map((m) => m.id);

  const url = creationArtUrl(env, id, artVariantFor(support, color));
  const created = await pf<{ data?: { id: number }[] | { id: number } }>(env, '/v2/mockup-tasks', {
    format: 'jpg',
    products: [{ source: 'catalog', catalog_product_id: productId, catalog_variant_ids: [variantId], ...(styleIds.length ? { mockup_style_ids: styleIds } : {}),
      placements: [{ placement: area.placement, technique: area.technique, layers: [layerFor(url, area, support === 'poster' || support === 'canvas')] }] }],
  });
  const taskId = Array.isArray(created.data) ? created.data[0]?.id : created.data?.id;
  if (!taskId) throw new AdminError('Printful n’a pas créé l’aperçu.', 502);

  let task: any;
  for (let i = 0; i < 14; i++) {
    await new Promise((r) => setTimeout(r, 2500));
    task = (await pf<{ data?: any[] }>(env, `/v2/mockup-tasks?id=${taskId}`)).data?.[0];
    if (task?.status === 'failed') throw new AdminError('Printful n’a pas pu fabriquer l’aperçu.', 502);
    if (task?.status === 'completed') break;
  }
  if (task?.status !== 'completed') throw new CartError('L’aperçu met trop de temps : réessaie dans une minute.');

  const mockups: { mockup_url?: string }[] = (task.catalog_variant_mockups ?? []).find((v: any) => v.catalog_variant_id === variantId)?.mockups ?? [];
  const urls: string[] = [];
  for (const [i, m] of mockups.slice(0, 2).entries()) {
    if (!m.mockup_url) continue;
    const img = await fetch(m.mockup_url);
    if (!img.ok) continue;
    const path = `previews/${id}/${support}-${i}-${Date.now()}.jpg`;
    const up = await store(env, path, await img.arrayBuffer(), 'image/jpeg');
    if (up.ok) urls.push(`${env.SUPABASE_URL}/storage/v1/object/public/creations/${path}`);
  }
  if (!urls.length) throw new CartError('Printful n’a pas renvoyé d’image.');
  await db(env, 'creation_previews?on_conflict=creation_id,support,color', { method: 'POST', headers: { prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ creation_id: id, support, color, urls }) });
  return { urls, cached: false };
}
