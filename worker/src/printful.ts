// Printful : aperçus produit réalistes (mockups) ET production/envoi des commandes.
// Les photos d'aperçu sont copiées dans Supabase Storage.
import type { Env } from './env';
import { db, printFilePath, type Address } from './services';
import type { PricedLine } from '../../shared/pricing';
import { AdminError } from './admin';
/** Le Studio de créations a été supprimé : les pièces viennent de Printful (variantes synchronisées), plus de fichier déposé à la main. */
const designFileUrls = async (_env: Env, _slug: string): Promise<{ dark: string; light: string } | null> => null;
import { creationArtUrl, artVariantFor } from './creations';
import { getDesign, getPack, SUPPORTS, PF_COLOR, isLightColor, type SupportId } from '../../shared/catalog';

/** Numéros du catalogue Printful (écran Applications → Catalogue Printful). null = à renseigner. */
export const PF_PRODUCT: Record<SupportId, number | null> = {
  tshirt: 71, // Unisex Staple T-Shirt | Bella + Canvas 3001
  hoodie: 146, // Unisex Heavy Blend Hoodie | Gildan 18500
  sweat: 145, // Unisex Crew Neck Sweatshirt | Gildan 18000
  mug: 19, // White Glossy Mug
  poster: 304, // Enhanced Matte Paper Framed Poster (cm)
  canvas: 3, // Canvas (pouces) : 12″×16″ ≈ 30×40 cm
  tote: 367, // Eco Tote Bag | Econscious EC8000 (Oyster = clair, Black)
};
/** Objet : variante à taille 30×40 (cm) ou 12″×16″, et de préférence de couleur claire (le design foncé y ressort). */
const pickObject = <T extends { color?: string; size?: string }>(rows: T[]): T | undefined =>
  rows.find((v) => /30\s*[×x]\s*40|12″×16″/.test(v.size ?? '') && /^(white|oyster|natural)?$/i.test(v.color ?? ''))
  ?? rows.find((v) => /oyster|natural|white/i.test(v.color ?? '')) ?? rows.find((v) => /30\s*[×x]\s*40|12″×16″/.test(v.size ?? '')) ?? rows[0];
const NAME_CHECK: Partial<Record<SupportId, RegExp>> = { sweat: /sweatshirt/i };

export const COLOR_RE: Record<string, RegExp> = { 'Noir': /^black$/i, 'Vert forêt': /forest|military|dark green|olive|army/i, 'Sable': /sand|natural|tan|beige|oatmeal|cream/i };

/** Un seul envoi à Printful par support (toutes les couleurs ensemble) : leur limite de requêtes est stricte. */
export const mockupCombos = (slug: string): { support: SupportId; colors: string[] }[] => {
  const d = getDesign(slug);
  if (!d) return [];
  return d.supports.map((support) => ({ support, colors: SUPPORTS[support].kind === 'apparel' ? SUPPORTS[support].colors : ['Standard'] }));
};

/** Cette variante Printful correspond-elle à la couleur du site ? Nom exact choisi dans Variantes Printful, sinon l'ancienne règle. */
export const sameColor = (support: SupportId, color: string, pfColor: string | undefined) => {
  const exact = PF_COLOR[`${support}|${color}`];
  if (exact) return exact.toLowerCase() === (pfColor ?? '').toLowerCase();
  return Boolean(COLOR_RE[color]?.test(pfColor ?? ''));
};

let storeId: string | undefined;
/** Les clés Printful de compte exigent l'identifiant de la boutique (X-PF-Store-Id). On le retrouve tout seul.
 *  Une clé propre à une boutique n'en a pas besoin : si la liste des boutiques est refusée, on travaille sans. */
async function getStoreId(env: Env): Promise<string> {
  if (env.PRINTFUL_STORE_ID) return env.PRINTFUL_STORE_ID;
  if (storeId !== undefined) return storeId;
  const h = { authorization: `Bearer ${env.PRINTFUL_API_TOKEN}` };
  const res = await fetch('https://api.printful.com/v2/stores', { headers: h });
  if (res.status === 401) throw new AdminError('Printful refuse la clé (401) : elle est invalide ou expirée. Crée une nouvelle clé dans Printful et mets-la à jour dans les secrets du Worker.');
  const data = (await res.json().catch(() => ({}))) as { data?: { id: number }[] };
  let id: number | undefined = res.ok ? data.data?.[0]?.id : undefined;
  if (!id) { // ancienne API : liste des boutiques du compte
    const r1 = await fetch('https://api.printful.com/stores', { headers: h });
    const d1 = (await r1.json().catch(() => ({}))) as { result?: { id: number }[] };
    id = r1.ok ? d1.result?.[0]?.id : undefined;
  }
  if (id) return (storeId = String(id));
  return ''; // pas mis en cache : on réessaiera
}
const storeHeader = async (env: Env): Promise<Record<string, string>> => { const id = await getStoreId(env); return id ? { 'X-PF-Store-Id': id } : {}; };

export async function pf<T = any>(env: Env, path: string, body?: unknown): Promise<T> {
  if (!env.PRINTFUL_API_TOKEN) throw new AdminError('Clé Printful absente');
  const res = await fetch(`https://api.printful.com${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { authorization: `Bearer ${env.PRINTFUL_API_TOKEN}`, 'content-type': 'application/json', ...(await storeHeader(env)) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as any;
  if (res.status === 429) {
    const wait = Number(/after (\d+) second/.exec(String(data?.error?.message ?? data?.message ?? ''))?.[1] ?? res.headers.get('retry-after') ?? 30);
    throw new AdminError(`Trop de demandes envoyées à Printful : nouvel essai dans ${wait + 2} secondes.`, 429);
  }
  if (!res.ok) throw new AdminError(`Printful (${res.status}) : ${data?.error?.message ?? data?.message ?? 'erreur inconnue'}`, 502);
  return data as T;
}

/** Une variante (taille M) par couleur voulue. Retourne couleur → identifiant de variante. */
export async function findVariants(env: Env, productId: number, support: SupportId, colors: string[]): Promise<Record<string, number>> {
  const found: Record<string, number> = {};
  for (let offset = 0; offset < 1000; offset += 100) {
    const page = await pf<{ data?: { id: number; color?: string; size?: string }[] }>(env, `/v2/catalog-products/${productId}/catalog-variants?limit=100&offset=${offset}`);
    const rows = page.data ?? [];
    if (SUPPORTS[support].kind === 'object') { const hit = pickObject(rows); if (hit) return { Standard: hit.id }; break; }
    for (const c of colors) {
      if (found[c]) continue;
      const hit = rows.find((v) => sameColor(support, c, v.color) && /^(m|medium)$/i.test(v.size ?? ''));
      if (hit) found[c] = hit.id;
    }
    if (colors.every((c) => found[c]) || rows.length < 100) break;
  }
  return found;
}

/** Couleurs traitées par appel : le Worker est limité en sous-requêtes (50 sur l'offre gratuite), le Studio relance pour la suite. */
const MOCKUP_CHUNK = 2;
export async function generateMockup(env: Env, slug: string, support: SupportId, from = 0) {
  if (!getDesign(slug)) throw new AdminError('Produit inconnu', 404);
  const files = await designFileUrls(env, slug);
  if (!files) throw new AdminError('Pas encore de fichier de design pour cette pièce : ajoute-le dans le Studio.');
  if (!getDesign(slug)!.supports.includes(support)) throw new AdminError('Ce format n’existe pas pour cette pièce.');
  const productId = PF_PRODUCT[support];
  if (!productId) throw new AdminError(`Modèle Printful non choisi pour « ${SUPPORTS[support].name} ». Cherche-le dans Applications → Catalogue Printful.`);
  const colors = mockupCombos(slug).find((c) => c.support === support)!.colors;

  let pname = '';
  if (NAME_CHECK[support]) {
    const product = await pf<{ data?: { name?: string }; name?: string }>(env, `/v2/catalog-products/${productId}`);
    pname = product.data?.name ?? product.name ?? '';
    if (!NAME_CHECK[support]!.test(pname)) throw new AdminError(`Le modèle Printful ${productId} (« ${pname} ») ne correspond pas : envoie-moi le bon numéro.`);
  }
  const variants = await findVariants(env, productId, support, colors);
  const missingColors = colors.filter((c) => !variants[c]);
  if (!Object.keys(variants).length) throw new AdminError(`Aucune couleur trouvée chez Printful pour ce modèle (${colors.join(', ')}).`);

  const styles = await pf<{ data?: { placement: string; technique?: string; print_area_width?: number; print_area_height?: number; mockup_styles?: { id: number; category_name?: string; view_name?: string }[] }[] }>(env, `/v2/catalog-products/${productId}/mockup-styles`);
  const list = styles.data ?? [];
  const area = list.find((s) => s.placement === 'front') ?? list.find((s) => s.placement === 'default') ?? list[0];
  if (!area) throw new AdminError('Printful ne propose aucun emplacement d’impression pour ce modèle.');

  // Plusieurs vues : à plat, sur mannequin, en situation… (4 au maximum par pièce, pour rester sous la limite de Printful).
  const seenViews = new Set<string>();
  const styleIds = (area.mockup_styles ?? []).filter((m) => { const k = `${m.category_name ?? ''}|${m.view_name ?? ''}`; if (seenViews.has(k)) return false; seenViews.add(k); return true; }).slice(0, 4).map((m) => m.id);
  const styleLabel = new Map((area.mockup_styles ?? []).map((m) => [String(m.id), [m.category_name, m.view_name].filter(Boolean).join(' · ')]));

  // Un seul fichier par envoi : clair pour les pièces sombres, sinon foncé. Sable et objets = foncé.
  const results: { support: string; color: string; url: string }[] = [];
  const usable = colors.filter((c) => variants[c]);
  const chunk = usable.slice(from, from + MOCKUP_CHUNK);
  const next = from + MOCKUP_CHUNK < usable.length ? from + MOCKUP_CHUNK : null;
  for (const group of [chunk.filter((c) => SUPPORTS[support].kind === 'apparel' && !isLightColor(c)), chunk.filter((c) => SUPPORTS[support].kind === 'object' || isLightColor(c))]) {
    if (!group.length) continue;
    const dark = group.some((c) => c === 'Standard' || isLightColor(c));
    const layer: Record<string, unknown> = { type: 'file', url: dark ? files.dark : files.light };
    if (area.print_area_width && area.print_area_height) {
      const size = Math.round(Math.min(area.print_area_width, area.print_area_height) * 0.8);
      layer.position = { width: size, height: size, top: Math.round((area.print_area_height - size) / 2), left: Math.round((area.print_area_width - size) / 2) };
    }
    const created = await pf<{ data?: { id: number }[] | { id: number } }>(env, '/v2/mockup-tasks', {
      format: 'jpg',
      products: [{ source: 'catalog', catalog_product_id: productId, catalog_variant_ids: group.map((c) => variants[c]), ...(styleIds.length ? { mockup_style_ids: styleIds } : {}), placements: [{ placement: area.placement, technique: area.technique, layers: [layer] }] }],
    });
    const taskId = Array.isArray(created.data) ? created.data[0]?.id : created.data?.id;
    if (!taskId) throw new AdminError('Printful n’a pas créé la tâche d’aperçu.', 502);

    let task: any;
    for (let i = 0; i < 12; i++) {
      await new Promise((r) => setTimeout(r, 3000));
      task = (await pf<{ data?: any[] }>(env, `/v2/mockup-tasks?id=${taskId}`)).data?.[0];
      if (task?.status === 'failed') throw new AdminError(`Printful n’a pas pu générer l’aperçu : ${JSON.stringify(task.failure_reasons ?? task.error ?? 'raison inconnue').slice(0, 300)}`, 502);
      if (task?.status === 'completed') break;
    }
    if (task?.status !== 'completed') throw new AdminError('L’aperçu met trop de temps : réessaie dans une minute.', 504);

    const rows: { design_slug: string; support: string; color: string; style_id: string; label: string; url: string; updated_at: string }[] = [];
    for (const c of group) {
      const vm = (task.catalog_variant_mockups ?? []).find((v: any) => v.catalog_variant_id === variants[c]);
      const mockups: any[] = vm?.mockups ?? [];
      if (!mockups.length) { missingColors.push(c); continue; }
      for (const m of mockups.slice(0, 3)) {
        if (!m.mockup_url) continue;
        const styleId = String(m.style_id ?? m.id ?? rows.length);
        const img = await fetch(m.mockup_url);
        if (!img.ok) throw new AdminError('Impossible de récupérer l’image chez Printful.', 502);
        const path = `${slug}/${support}-${slugColor(c)}-${styleId}.jpg`;
        const up = await fetch(`${env.SUPABASE_URL}/storage/v1/object/mockups/${path}`, {
          method: 'POST',
          headers: { apikey: env.SUPABASE_SERVICE_KEY, authorization: `Bearer ${env.SUPABASE_SERVICE_KEY}`, 'content-type': 'image/jpeg', 'x-upsert': 'true' },
          body: await img.arrayBuffer(),
        });
        if (!up.ok) throw new AdminError(`Enregistrement de l’image impossible (${up.status}).`, 502);
        rows.push({ design_slug: slug, support, color: c, style_id: styleId, label: (styleLabel.get(styleId) || m.display_name || m.view_name || 'Vue').slice(0, 80),
          url: `${env.SUPABASE_URL}/storage/v1/object/public/mockups/${path}?v=${Date.now()}`, updated_at: new Date().toISOString() });
      }
    }
    if (rows.length) {
      await db(env, 'design_mockup_images?on_conflict=design_slug,support,color,style_id', { method: 'POST', headers: { prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(rows) });
      // Première génération : la première vue devient la vue principale (une seule requête pour toutes les couleurs).
      const withPrimary = new Set((await db<{ color: string }[]>(env, `design_mockup_images?design_slug=eq.${encodeURIComponent(slug)}&support=eq.${support}&is_primary=eq.true&select=color`)).map((r) => r.color));
      for (const c of new Set(rows.map((r) => r.color))) {
        if (withPrimary.has(c)) continue;
        const first = rows.find((r) => r.color === c)!;
        await db(env, `design_mockup_images?design_slug=eq.${encodeURIComponent(slug)}&support=eq.${support}&color=eq.${encodeURIComponent(c)}&style_id=eq.${encodeURIComponent(first.style_id)}`, { method: 'PATCH', headers: { prefer: 'return=minimal' }, body: JSON.stringify({ is_primary: true }) });
      }
      results.push(...rows.map((r) => ({ support, color: r.color, url: r.url })));
    }
  }
  return { support, model: pname, results, missing: missingColors, next };
}

export async function listMockups(env: Env, slug: string) {
  const items = await db<{ id: string; support: string; color: string; style_id: string; label: string; url: string; shown: boolean; is_primary: boolean }[]>(
    env, `design_mockup_images?design_slug=eq.${encodeURIComponent(slug)}&select=id,support,color,style_id,label,url,shown,is_primary&order=support,color,is_primary.desc,updated_at.asc`);
  const hasFile = Boolean(await designFileUrls(env, slug));
  return { hasFile, combos: hasFile ? mockupCombos(slug) : [], items };
}

/** Choisir ce qui s'affiche : montrer/cacher une vue, ou la définir comme vue principale de sa pièce et couleur. */
export async function selectMockup(env: Env, body: Record<string, unknown>) {
  const id = String(body.id ?? '');
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new AdminError('Vue invalide');
  const [row] = await db<{ design_slug: string; support: string; color: string }[]>(env, `design_mockup_images?id=eq.${id}&select=design_slug,support,color`);
  if (!row) throw new AdminError('Vue introuvable', 404);
  const patch: Record<string, boolean> = {};
  if (typeof body.shown === 'boolean') patch.shown = body.shown;
  if (body.primary === true) {
    patch.is_primary = true; patch.shown = true;
    await db(env, `design_mockup_images?design_slug=eq.${encodeURIComponent(row.design_slug)}&support=eq.${row.support}&color=eq.${encodeURIComponent(row.color)}`, { method: 'PATCH', headers: { prefer: 'return=minimal' }, body: JSON.stringify({ is_primary: false }) });
  }
  if (!Object.keys(patch).length) throw new AdminError('Rien à modifier');
  await db(env, `design_mockup_images?id=eq.${id}`, { method: 'PATCH', headers: { prefer: 'return=minimal' }, body: JSON.stringify(patch) });
  return { ok: true };
}

// ---------- Production : commandes Printful ----------
const slugColor = (c: string) => c.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, '-');

/** Variante Printful d'une pièce : couleur + taille pour un vêtement, première variante (ou 30×40) pour un objet. */
export async function resolveVariant(env: Env, productId: number, support: SupportId, color: string, size: string): Promise<number> {
  const apparel = SUPPORTS[support].kind === 'apparel';
  for (let offset = 0; offset < 1000; offset += 100) {
    const page = await pf<{ data?: { id: number; color?: string; size?: string }[] }>(env, `/v2/catalog-products/${productId}/catalog-variants?limit=100&offset=${offset}`);
    const rows = page.data ?? [];
    const hit = apparel
      ? rows.find((v) => sameColor(support, color, v.color) && (v.size ?? '').toLowerCase() === size.toLowerCase())
      : pickObject(rows);
    if (hit) return hit.id;
    if (rows.length < 100) break;
  }
  throw new Error(`Variante Printful introuvable : ${SUPPORTS[support].name} ${color} ${size}`);
}

export async function placementFor(env: Env, productId: number) {
  const styles = await pf<{ data?: { placement: string; technique?: string; print_area_width?: number; print_area_height?: number; mockup_styles?: { id: number; category_name?: string; view_name?: string }[] }[] }>(env, `/v2/catalog-products/${productId}/mockup-styles`);
  const list = styles.data ?? [];
  const area = list.find((s) => s.placement === 'front') ?? list.find((s) => s.placement === 'default') ?? list[0];
  if (!area) throw new Error('Emplacement d’impression Printful introuvable');
  return area;
}

/** Calque du design dans la zone d'impression : carré centré à 80 % (pièces, mug, tote) ou zone entière (affiche, toile en 3:4). */
export function layerFor(url: string, area: { print_area_width?: number; print_area_height?: number }, fill = false) {
  const layer: Record<string, unknown> = { type: 'file', url };
  const w = area.print_area_width, h = area.print_area_height;
  if (w && h) {
    if (fill) {
      // Le fichier des créations est en 3:4 : Printful exige le même rapport (2 % près), on le centre dans la zone.
      const ratio = 0.75;
      const pw = Math.min(w, Math.round(h * ratio)), ph = Math.round(pw / ratio);
      layer.position = { width: pw, height: ph, top: Math.round((h - ph) / 2), left: Math.round((w - pw) / 2) };
    }
    else { const size = Math.round(Math.min(w, h) * 0.8); layer.position = { width: size, height: size, top: Math.round((h - size) / 2), left: Math.round((w - size) / 2) }; }
  }
  return layer;
}

/** Crée la commande chez Printful (brouillon), puis la confirme si PRINTFUL_AUTO_CONFIRM = on. Retourne l'identifiant Printful. */
export async function createPrintfulOrder(env: Env, reference: string, orderId: string, lines: PricedLine[], to: Address): Promise<{ id: string; confirmed: boolean }> {
  // Pièces créées dans Printful : le design, la couleur et la taille sont déjà dans la variante synchronisée.
  if (lines.some((l) => l.variant)) {
    if (!lines.every((l) => l.variant)) throw new Error('Commande mixte : pièces Printful et anciennes pièces. Sépare-les.');
    const created = await pf<{ result?: { id: number } }>(env, '/orders', {
      external_id: reference, // = identifiant de session Stripe
      shipping: 'STANDARD',
      recipient: { name: to.name, address1: to.line1, address2: to.line2 ?? undefined, city: to.city, country_code: to.country, zip: to.postalCode, email: to.email, phone: to.phone ?? undefined },
      items: lines.map((l, i) => ({ sync_variant_id: l.variant, quantity: l.quantity, external_id: `${orderId}-${i}` })),
    });
    const id = created.result?.id;
    if (!id) throw new Error('Printful n’a pas créé la commande');
    if (env.PRINTFUL_AUTO_CONFIRM === 'on') { await pf(env, `/orders/${id}/confirm`, {}); return { id: String(id), confirmed: true }; }
    return { id: String(id), confirmed: false };
  }
  const placements = new Map<number, Awaited<ReturnType<typeof placementFor>>>();
  const items: unknown[] = [];
  for (const [i, l] of lines.entries()) {
    const supports: SupportId[] = l.pack ? getPack(l.pack)!.items : [l.support!];
    const sizes = l.size.split(',');
    for (const [k, support] of supports.entries()) {
      const productId = PF_PRODUCT[support];
      if (!productId) throw new Error(`Modèle Printful non choisi pour « ${SUPPORTS[support].name} »`);
      const files = await designFileUrls(env, l.design);
      const dark = isLightColor(l.color) || SUPPORTS[support].kind === 'object';
      const url = l.creation ? creationArtUrl(env, l.creation, artVariantFor(support, l.color))
        : !l.personalization && files ? (dark ? files.dark : files.light) : `${env.PRINT_FILES_BASE_URL}/${printFilePath(orderId, i, l, slugColor(l.color))}`;
      if (!placements.has(productId)) placements.set(productId, await placementFor(env, productId));
      const area = placements.get(productId)!;
      items.push({
        source: 'catalog', external_id: `${orderId}-${i}-${k}`, quantity: l.quantity,
        catalog_variant_id: await resolveVariant(env, productId, support, l.color, sizes[k] ?? sizes[0]),
        placements: [{ placement: area.placement, technique: area.technique, layers: [layerFor(url, area, Boolean(l.creation) && (support === 'poster' || support === 'canvas'))] }],
      });
    }
  }
  const created = await pf<{ data?: { id: number } }>(env, '/v2/orders', {
    external_id: reference, // = identifiant de session Stripe
    shipping: 'STANDARD',
    recipient: { name: to.name, address1: to.line1, address2: to.line2 ?? undefined, city: to.city, country_code: to.country, zip: to.postalCode, email: to.email, phone: to.phone ?? undefined },
    order_items: items,
  });
  const id = created.data?.id;
  if (!id) throw new Error('Printful n’a pas créé la commande');
  if (env.PRINTFUL_AUTO_CONFIRM === 'on') {
    await pf(env, `/v2/orders/${id}/confirmation`, {});
    return { id: String(id), confirmed: true };
  }
  return { id: String(id), confirmed: false };
}

/** Déclare chez Printful l'adresse qui reçoit les notifications d'expédition. */
export async function registerPrintfulWebhook(env: Env, workerOrigin: string) {
  if (!env.PRINTFUL_WEBHOOK_TOKEN) throw new AdminError('Ajoute d’abord le secret PRINTFUL_WEBHOOK_TOKEN dans Cloudflare (une suite de lettres et chiffres au hasard).');
  const res = await fetch('https://api.printful.com/v2/webhooks', {
    method: 'POST',
    headers: { authorization: `Bearer ${env.PRINTFUL_API_TOKEN}`, 'content-type': 'application/json', ...(await storeHeader(env)) },
    body: JSON.stringify({ default_url: `${workerOrigin}/api/webhooks/printful?token=${env.PRINTFUL_WEBHOOK_TOKEN}`, events: ['package_shipped', 'package_returned', 'order_created', 'order_updated', 'order_failed', 'order_canceled', 'order_put_hold', 'order_remove_hold'].map((type) => ({ type })) }),
  });
  const data = (await res.json().catch(() => ({}))) as any;
  if (!res.ok) throw new AdminError(`Printful (${res.status}) : ${data?.error?.message ?? data?.message ?? 'erreur inconnue'}`, 502);
  return { ok: true };
}
