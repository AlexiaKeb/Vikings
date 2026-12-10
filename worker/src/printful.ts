// Aperçus produit réalistes : Printful pose le design sur de vraies pièces (générateur de mockups).
// Printful ne fabrique rien ici : la production reste chez Gelato. Les photos sont copiées dans Supabase Storage.
import type { Env } from './env';
import { db } from './services';
import { AdminError } from './admin';
import { getDesign, SUPPORTS, type SupportId } from '../../shared/catalog';

/** Fichiers d'impression disponibles (servis par le site). Clair = pour les pièces sombres. */
const DESIGN_FILES: Record<string, { light: string; dark: string }> = {
  valknut: { light: '/designs/valknut-clair.png', dark: '/designs/valknut-noir.png' },
};

/** Numéros du catalogue Printful (écran Applications → Catalogue Printful). null = à renseigner. */
const PF_PRODUCT: Record<SupportId, number | null> = {
  tshirt: 71, // Unisex Staple T-Shirt | Bella + Canvas 3001
  hoodie: 146, // Unisex Heavy Blend Hoodie | Gildan 18500
  sweat: 145, // Unisex Heavy Blend Crewneck Sweatshirt | Gildan 18000 (vérifié par le nom avant usage)
  mug: 19, // White Glossy Mug
  poster: 2, // Enhanced Matte Paper Framed Poster (in)
  canvas: null,
  tote: null,
};
const NAME_CHECK: Partial<Record<SupportId, RegExp>> = { sweat: /sweatshirt/i };

const COLOR_RE: Record<string, RegExp> = { 'Noir': /^black$/i, 'Vert forêt': /forest|military|dark green|olive|army/i, 'Sable': /sand|natural|tan|beige|oatmeal|cream/i };

export const designHasFile = (slug: string) => slug in DESIGN_FILES;
export const mockupCombos = (slug: string): { support: SupportId; color: string }[] => {
  const d = getDesign(slug);
  if (!d) return [];
  return d.supports.flatMap((support) =>
    SUPPORTS[support].kind === 'apparel' ? Object.keys(COLOR_RE).map((color) => ({ support, color })) : [{ support, color: 'Standard' }]);
};

async function pf<T = any>(env: Env, path: string, body?: unknown): Promise<T> {
  if (!env.PRINTFUL_API_TOKEN) throw new AdminError('Clé Printful absente');
  const res = await fetch(`https://api.printful.com${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { authorization: `Bearer ${env.PRINTFUL_API_TOKEN}`, 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as any;
  if (!res.ok) throw new AdminError(`Printful (${res.status}) : ${data?.error?.message ?? data?.message ?? 'erreur inconnue'}`, 502);
  return data as T;
}

async function findVariant(env: Env, productId: number, support: SupportId, color: string): Promise<number> {
  const wanted = COLOR_RE[color];
  let first: number | undefined;
  for (let offset = 0; offset < 1000; offset += 100) {
    const page = await pf<{ data?: { id: number; color?: string; size?: string }[] }>(env, `/v2/catalog-products/${productId}/catalog-variants?limit=100&offset=${offset}`);
    const rows = page.data ?? [];
    first ??= rows[0]?.id;
    if (SUPPORTS[support].kind === 'object') return rows[0]?.id ?? (() => { throw new AdminError('Aucune variante Printful pour ce modèle'); })();
    const hit = rows.find((v) => wanted.test(v.color ?? '') && /^(m|medium)$/i.test(v.size ?? ''));
    if (hit) return hit.id;
    if (rows.length < 100) break;
  }
  throw new AdminError(`Couleur « ${color} » introuvable chez Printful pour ce modèle. Dis-le-moi : j’ajusterai la correspondance.`);
}

export async function generateMockup(env: Env, slug: string, support: SupportId, color: string) {
  if (!getDesign(slug)) throw new AdminError('Produit inconnu', 404);
  const files = DESIGN_FILES[slug];
  if (!files) throw new AdminError('Pas encore de fichier de design pour cette pièce.');
  if (!getDesign(slug)!.supports.includes(support)) throw new AdminError('Ce format n’existe pas pour cette pièce.');
  const productId = PF_PRODUCT[support];
  if (!productId) throw new AdminError(`Modèle Printful non choisi pour « ${SUPPORTS[support].name} ». Cherche-le dans Applications → Catalogue Printful.`);

  const product = await pf<{ data?: { name?: string }; name?: string }>(env, `/v2/catalog-products/${productId}`);
  const pname = product.data?.name ?? product.name ?? '';
  if (NAME_CHECK[support] && !NAME_CHECK[support]!.test(pname)) throw new AdminError(`Le modèle Printful ${productId} (« ${pname} ») ne correspond pas : envoie-moi le bon numéro.`);

  const variantId = await findVariant(env, productId, support, color);
  const styles = await pf<{ data?: { placement: string; technique?: string; print_area_width?: number; print_area_height?: number }[] }>(env, `/v2/catalog-products/${productId}/mockup-styles`);
  const list = styles.data ?? [];
  const area = list.find((s) => s.placement === 'front') ?? list.find((s) => s.placement === 'default') ?? list[0];
  if (!area) throw new AdminError('Printful ne propose aucun emplacement d’impression pour ce modèle.');

  const dark = color === 'Sable' || SUPPORTS[support].kind === 'object';
  const url = `${env.SITE_URL}${dark ? files.dark : files.light}`;
  const layer: Record<string, unknown> = { type: 'file', url };
  if (area.print_area_width && area.print_area_height) {
    const size = Math.round(Math.min(area.print_area_width * 0.8, area.print_area_height * 0.8));
    layer.position = { width: size, height: size, top: Math.round((area.print_area_height - size) / 2), left: Math.round((area.print_area_width - size) / 2) };
  }
  const created = await pf<{ data?: { id: number }[] | { id: number } }>(env, '/v2/mockup-tasks', {
    format: 'jpg',
    products: [{ source: 'catalog', catalog_product_id: productId, catalog_variant_ids: [variantId], placements: [{ placement: area.placement, technique: area.technique, layers: [layer] }] }],
  });
  const taskId = Array.isArray(created.data) ? created.data[0]?.id : created.data?.id;
  if (!taskId) throw new AdminError('Printful n’a pas créé la tâche d’aperçu.', 502);

  let imageUrl: string | undefined;
  for (let i = 0; i < 25 && !imageUrl; i++) {
    await new Promise((r) => setTimeout(r, 2000));
    const t = await pf<{ data?: any[] }>(env, `/v2/mockup-tasks?id=${taskId}`);
    const task = t.data?.[0];
    if (task?.status === 'failed') throw new AdminError(`Printful n’a pas pu générer l’aperçu : ${JSON.stringify(task.failure_reasons ?? task.error ?? 'raison inconnue').slice(0, 300)}`, 502);
    if (task?.status === 'completed') imageUrl = task.catalog_variant_mockups?.[0]?.mockups?.[0]?.mockup_url;
  }
  if (!imageUrl) throw new AdminError('L’aperçu met trop de temps. Réessaie dans une minute.', 504);

  const img = await fetch(imageUrl);
  if (!img.ok) throw new AdminError('Impossible de récupérer l’image chez Printful.', 502);
  const path = `${slug}/${support}-${color.toLowerCase().replace(/[^a-z]+/g, '-')}.jpg`;
  const up = await fetch(`${env.SUPABASE_URL}/storage/v1/object/mockups/${path}`, {
    method: 'POST',
    headers: { apikey: env.SUPABASE_SERVICE_KEY, authorization: `Bearer ${env.SUPABASE_SERVICE_KEY}`, 'content-type': 'image/jpeg', 'x-upsert': 'true' },
    body: await img.arrayBuffer(),
  });
  if (!up.ok) throw new AdminError(`Enregistrement de l’image impossible (${up.status}).`, 502);
  const publicUrl = `${env.SUPABASE_URL}/storage/v1/object/public/mockups/${path}?v=${Date.now()}`;
  await db(env, 'design_mockups?on_conflict=design_slug,support,color', {
    method: 'POST', headers: { prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify({ design_slug: slug, support, color, url: publicUrl, updated_at: new Date().toISOString() }),
  });
  return { support, color, url: publicUrl, model: pname };
}

export async function listMockups(env: Env, slug: string) {
  const items = await db<{ support: string; color: string; url: string }[]>(env, `design_mockups?design_slug=eq.${encodeURIComponent(slug)}&select=support,color,url`);
  return { hasFile: designHasFile(slug), combos: designHasFile(slug) ? mockupCombos(slug) : [], items };
}
