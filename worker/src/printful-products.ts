// Produits créés dans Printful (« Ajouter un produit » dans ta boutique) : lecture seule.
// Printful reste la source des fiches : design, aperçus, couleurs, tailles, prix. Le site ne fait que les lire.
import { pf, PF_PRODUCT } from './printful';
import type { Env } from './env';
import { registerPieces, LINES, SUPPORTS } from '../../shared/catalog';
import { db } from './services';
import { loadCollections, adminCollections } from './collections';
import { sanitizeHtml } from '../../shared/richtext';
import { AdminError } from './admin';

interface SyncVariant {
  id: number; name?: string; color?: string; size?: string; sku?: string; retail_price?: string; currency?: string;
  product?: { product_id?: number; image?: string; name?: string };
  files?: { type?: string; preview_url?: string; thumbnail_url?: string }[];
}
interface SyncProduct { id: number; name: string; thumbnail_url?: string; variants?: number }

/** Collections reconnues dans le nom du produit : « Totem | Loup de Fenrir » → collection Totem, titre « Loup de Fenrir ». */
export const LINE_PREFIX: Record<string, string> = { totem: 'totem', clan: 'clan', north: 'north', heritage: 'heritage', 'héritage': 'heritage', humour: 'humour' };
export function splitName(raw: string): { line: string | null; title: string } {
  const m = /^\s*([^|·–—-]{2,12}?)\s*[|·–—]\s*(.+)$/.exec(raw);
  const line = m ? LINE_PREFIX[m[1].trim().toLowerCase()] ?? null : null;
  return line ? { line, title: m![2].trim() } : { line: null, title: raw.trim() };
}

const supportOfCatalog = (productId: number | undefined, names = '') => {
  const byId = Object.entries(PF_PRODUCT).find(([, id]) => id === productId)?.[0];
  if (byId) return byId;
  // Modèle absent de notre liste : on le reconnaît à son nom chez Printful.
  const n = names.toLowerCase();
  if (/hoodie|capuche/.test(n)) return 'hoodie';
  if (/sweatshirt|crewneck|crew neck|sweat/.test(n)) return 'sweat';
  if (/t-shirt|tee\b|shirt/.test(n)) return 'tshirt';
  if (/\bmug\b/.test(n)) return 'mug';
  if (/poster/.test(n)) return 'poster';
  if (/canvas|toile/.test(n)) return 'canvas';
  if (/tote/.test(n)) return 'tote';
  return null;
};

/** Vue lisible d'un produit : une fiche par produit Printful, avec ses variantes (couleur × taille) et leurs aperçus. */
export function shape(p: SyncProduct, variants: SyncVariant[]) {
  const { line, title } = splitName(p.name);
  const catalogId = variants.find((v) => v.product?.product_id)?.product?.product_id;
  const colors = new Map<string, { name: string; image: string | null }>();
  for (const v of variants) {
    const c = v.color || 'Standard';
    const img = v.files?.find((f) => f.type === 'preview')?.preview_url ?? v.files?.find((f) => f.preview_url)?.preview_url ?? v.product?.image ?? null;
    if (!colors.has(c) || (!colors.get(c)!.image && img)) colors.set(c, { name: c, image: img });
  }
  const prices = variants.map((v) => Math.round(Number(v.retail_price) * 100)).filter((n) => Number.isFinite(n) && n > 0);
  return {
    id: p.id, name: p.name, title, line, support: supportOfCatalog(catalogId, `${variants.find((v) => v.product?.name)?.product?.name ?? ''} ${p.name}`), catalogProductId: catalogId ?? null,
    thumbnail: p.thumbnail_url ?? null, variantCount: variants.length,
    colors: [...colors.values()], sizes: [...new Set(variants.map((v) => v.size).filter(Boolean))],
    priceMinCents: prices.length ? Math.min(...prices) : null, priceMaxCents: prices.length ? Math.max(...prices) : null,
    variants: variants.map((v) => ({ id: v.id, color: v.color ?? null, size: v.size ?? null, priceCents: Math.round(Number(v.retail_price) * 100) || null })),
  };
}

export async function listStoreProducts(env: Env) {
  const list = await pf<{ result?: SyncProduct[] }>(env, '/store/products?limit=100');
  const out = [];
  for (const p of (list.result ?? []).slice(0, 60)) {
    const one = await pf<{ result?: { sync_variants?: SyncVariant[] } }>(env, `/store/products/${p.id}`);
    out.push(shape(p, one.result?.sync_variants ?? []));
  }
  return { products: out };
}

type Shaped = ReturnType<typeof shape>;
interface PieceDb {
  printful_id: number; title: string; description: string; line: string; tags: string[]; price_cents: number | null; status: 'active' | 'draft'; sort_order: number;
  source: 'printful' | 'stock'; slug: string | null; images: string[]; seo_title: string; seo_description: string;
  support: string | null; colors: string[]; sizes: string[]; stock: number | null;
  compare_at_cents: number | null; sku: string | null;
}
const OLD_COLS = 'printful_id,title,description,line,tags,price_cents,status,sort_order';
const COLS = 'printful_id,title,description,line,tags,price_cents,status,sort_order,source,slug,images,seo_title,seo_description,support,colors,sizes,stock,compare_at_cents,sku';

/** Produits Printful gardés 10 minutes en mémoire (le paiement n'attend pas Printful à chaque commande). */
let cache: { at: number; products: Shaped[] } | undefined;
async function printfulProducts(env: Env, refresh = false) {
  if (refresh || !cache || Date.now() - cache.at > 10 * 60_000) {
    try { cache = { at: Date.now(), products: (await listStoreProducts(env)).products }; }
    catch (e) { if (!cache) throw e; }
  }
  return cache!.products;
}

/** Lit les pièces. Si le script SQL des nouvelles colonnes n'est pas encore lancé, on relit les anciennes colonnes : rien ne disparaît. */
async function readRows(env: Env, filter: string): Promise<{ rows: PieceDb[]; newCols: boolean }> {
  try { return { rows: await db<PieceDb[]>(env, `pieces?${filter}select=${COLS}&order=sort_order.asc`), newCols: true }; }
  catch (e) {
    const old = await db<Partial<PieceDb>[]>(env, `pieces?${filter}select=${OLD_COLS}&order=sort_order.asc`).catch(() => { throw e; });
    return { rows: old.map((r) => ({ source: 'printful', slug: null, images: [], seo_title: '', seo_description: '', support: null, colors: [], sizes: [], stock: null, compare_at_cents: null, sku: null, ...r }) as PieceDb), newCols: false };
  }
}

/** Pièce en stock : variantes fabriquées à partir des couleurs et tailles saisies (aucun lien avec Printful). */
function stockPiece(r: PieceDb) {
  const colors = r.colors.length ? r.colors : ['Standard'], sizes = r.sizes.length ? r.sizes : ['Unique'];
  const variants = colors.flatMap((c) => sizes.map((z) => ({ id: 0, color: c, size: z, priceCents: r.price_cents })));
  return { id: r.printful_id, name: r.title, title: r.title, line: r.line as string | null, support: r.support, catalogProductId: null, thumbnail: r.images[0] ?? null, variantCount: variants.length,
    colors: colors.map((name) => ({ name, image: null as string | null })), sizes, priceMinCents: r.price_cents, priceMaxCents: r.price_cents, variants };
}

/** Pièces vendues : produits Printful envoyés vers la boutique + pièces en stock (statut « actif »), avec leurs réglages. */
export async function loadPieces(env: Env) {
  await loadCollections(env);
  const { rows } = await readRows(env, 'status=eq.active&');
  const products = rows.some((r) => r.source !== 'stock') ? await printfulProducts(env) : [];
  const sold = rows.flatMap((r) => {
    const base = r.source === 'stock' ? stockPiece(r) : products.find((x) => x.id === r.printful_id);
    if (!base) return [];
    return [{ ...base, support: r.support || base.support, title: r.title, line: r.line, story: r.description, priceCents: r.price_cents, source: r.source ?? 'printful', slug: r.slug ?? undefined, images: r.images ?? [], tags: r.tags ?? [], seoTitle: r.seo_title || undefined, seoDescription: r.seo_description || undefined, stock: r.source === 'stock' ? r.stock : null, compareAtCents: r.compare_at_cents, sku: r.sku }];
  });
  registerPieces(sold);
  return sold;
}

/** Version publique pour le site : rien de sensible, seulement ce qu'il faut pour afficher et vendre. */
export async function publicPieces(env: Env) {
  return (await loadPieces(env)).map((p) => ({ id: p.id, title: p.title, line: p.line, support: p.support, story: p.story, priceCents: p.priceCents, variants: p.variants, colors: p.colors, source: p.source, slug: p.slug, images: p.images, tags: p.tags, seoTitle: p.seoTitle, seoDescription: p.seoDescription, stock: p.stock, compareAtCents: p.compareAtCents, sku: p.sku }));
}

/** Back-office : tous les produits Printful, avec leur fiche boutique s'ils y sont déjà. */
export async function adminPieces(env: Env, refresh: boolean) {
  let printfulError: string | null = null;
  const products = await printfulProducts(env, refresh).catch((e) => { printfulError = e instanceof Error ? e.message : 'Printful injoignable'; return [] as Shaped[]; });
  // Table « pieces » absente : on montre quand même les produits Printful, avec un avertissement clair.
  const rows = await readRows(env, '').then((r) => ({ ok: true as const, ...r })).catch(() => ({ ok: false as const, rows: [] as PieceDb[], newCols: false }));
  return { products, collections: (await adminCollections(env)).collections.map((c) => ({ id: c.slug, name: c.name })), rows: rows.rows, tableMissing: !rows.ok, newColsMissing: rows.ok && !rows.newCols, printfulError };
}

const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const slugify = (t: string) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
const list = (v: unknown, max: number, len: number, what: string) => {
  const out = [...new Set((Array.isArray(v) ? v : []).map((t) => String(t).trim()).filter(Boolean))];
  if (out.length > max || out.some((t) => t.length > len)) throw new AdminError(`${what} : ${max} maximum, ${len} caractères chacun`);
  return out;
};

export async function savePiece(env: Env, body: Record<string, unknown>) {
  const source = body.source === 'stock' ? 'stock' : 'printful';
  let id = Number(body.printful_id);
  if (source === 'stock' && !id) id = Date.now(); // pièce en stock : identifiant à nous, très loin des numéros Printful
  if (!Number.isInteger(id) || id <= 0) throw new AdminError('Produit inconnu');
  const title = String(body.title ?? '').trim();
  if (!title || title.length > 80) throw new AdminError('Titre obligatoire, 80 caractères maximum');
  const description = sanitizeHtml(String(body.description ?? ''));
  if (description.length > 8000) throw new AdminError('Description trop longue');
  const line = String(body.line ?? '');
  await loadCollections(env);
  if (!LINES.some((l) => l.id === line)) throw new AdminError('Choisis une collection');
  const tags = list((Array.isArray(body.tags) ? body.tags : []).map((t) => String(t).toLowerCase()), 10, 30, 'Tags');
  let price: number | null = null;
  if (body.price_cents !== null && body.price_cents !== undefined && body.price_cents !== '') {
    price = Math.round(Number(body.price_cents));
    if (!Number.isFinite(price) || price < 500 || price > 50000) throw new AdminError('Prix entre 5 € et 500 €');
  }
  if (source === 'stock' && price === null) throw new AdminError('Le prix est obligatoire pour une pièce en stock');
  if (body.status !== 'active' && body.status !== 'draft') throw new AdminError('Statut inconnu');
  const images = list(body.images, 12, 400, 'Photos');
  const base = `${env.SUPABASE_URL}/storage/v1/object/public/`;
  if (images.some((u) => !u.startsWith(base))) throw new AdminError('Photo invalide : ajoute-la avec le bouton « Ajouter des photos ».');
  const seoTitle = String(body.seo_title ?? '').trim(), seoDescription = String(body.seo_description ?? '').trim();
  if (seoTitle.length > 70) throw new AdminError('Titre SEO : 70 caractères maximum');
  if (seoDescription.length > 170) throw new AdminError('Description SEO : 170 caractères maximum');
  let support: string | null = source === 'printful' && body.support && String(body.support) in SUPPORTS ? String(body.support) : null, colors: string[] = [], sizes: string[] = [], stock: number | null = null;
  if (source === 'stock') {
    support = String(body.support ?? '');
    if (!(support in SUPPORTS)) throw new AdminError('Choisis une catégorie');
    colors = list(body.colors, 20, 30, 'Couleurs'); sizes = list(body.sizes, 20, 12, 'Tailles');
    if (body.stock !== null && body.stock !== undefined && body.stock !== '') {
      stock = Math.trunc(Number(body.stock));
      if (!Number.isFinite(stock) || stock < 0 || stock > 100000) throw new AdminError('Stock : nombre entre 0 et 100 000');
    }
  }
  let compareAt: number | null = null;
  if (body.compare_at_cents !== null && body.compare_at_cents !== undefined && body.compare_at_cents !== '') {
    compareAt = Math.round(Number(body.compare_at_cents));
    if (!Number.isFinite(compareAt) || compareAt < 500 || compareAt > 100000) throw new AdminError('Prix avant réduction entre 5 € et 1 000 €');
    const ref = price ?? (source === 'printful' ? null : 0);
    if (ref !== null && compareAt <= ref) throw new AdminError('Le prix avant réduction doit être plus élevé que le prix de vente');
  }
  const sku = String(body.sku ?? '').trim().slice(0, 40) || null;
  // Adresse de la page : /produits/<slug>. Vide = tirée du titre. Unique.
  const typed = String(body.slug ?? '').trim().toLowerCase();
  if (typed && (!SLUG_RE.test(typed) || typed.length < 3 || typed.length > 60)) throw new AdminError('Adresse (slug) : lettres minuscules, chiffres et tirets, 3 à 60 caractères');
  let slug = typed || slugify(title) || `${source === 'stock' ? 'st' : 'pf'}-${id}`;
  const taken = await db<{ printful_id: number }[]>(env, `pieces?slug=eq.${encodeURIComponent(slug)}&select=printful_id`);
  if (taken.some((t) => t.printful_id !== id)) {
    if (typed) throw new AdminError('Cette adresse est déjà utilisée par une autre pièce.');
    slug = `${slug}-${id}`.slice(0, 70);
  }
  const row = { printful_id: id, source, title, description, line, tags, price_cents: price, status: body.status, sort_order: Math.trunc(Number(body.sort_order ?? 0)) || 0,
    slug, images, seo_title: seoTitle, seo_description: seoDescription, support, colors, sizes, stock, compare_at_cents: compareAt, sku, updated_at: new Date().toISOString() };
  await db(env, 'pieces?on_conflict=printful_id', { method: 'POST', headers: { prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(row) });
  return row;
}

/** Photo ajoutée à la main : envoyée dans le stockage Supabase (dossier public « mockups »), l'adresse est renvoyée. */
export async function uploadPieceImage(env: Env, body: Record<string, unknown>) {
  const type = String(body.type ?? '');
  const ext = ({ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' } as Record<string, string>)[type];
  if (!ext) throw new AdminError('Image JPEG, PNG ou WebP uniquement');
  const b64 = String(body.data ?? '');
  if (!b64 || b64.length > 7_000_000) throw new AdminError('Image trop lourde (5 Mo maximum)');
  let bytes: Uint8Array;
  try { bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)); } catch { throw new AdminError('Image illisible'); }
  const path = `pieces/${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${ext}`;
  const up = await fetch(`${env.SUPABASE_URL}/storage/v1/object/mockups/${path}`, {
    method: 'POST', headers: { apikey: env.SUPABASE_SERVICE_KEY, authorization: `Bearer ${env.SUPABASE_SERVICE_KEY}`, 'content-type': type }, body: bytes,
  });
  if (!up.ok) throw new AdminError(`Enregistrement de l’image impossible (${up.status}).`, 502);
  return { url: `${env.SUPABASE_URL}/storage/v1/object/public/mockups/${path}` };
}

export async function removePiece(env: Env, body: Record<string, unknown>) {
  const id = Number(body.printful_id);
  if (!Number.isInteger(id) || id <= 0) throw new AdminError('Produit inconnu');
  await db(env, `pieces?printful_id=eq.${id}`, { method: 'DELETE', headers: { prefer: 'return=minimal' } });
  return { ok: true };
}
