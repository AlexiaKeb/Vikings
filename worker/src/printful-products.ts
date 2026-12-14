// Produits créés dans Printful (« Ajouter un produit » dans ta boutique) : lecture seule.
// Printful reste la source des fiches : design, aperçus, couleurs, tailles, prix. Le site ne fait que les lire.
import { pf, PF_PRODUCT } from './printful';
import type { Env } from './env';
import { registerPieces, LINES } from '../../shared/catalog';
import { db } from './services';
import { AdminError } from './admin';

interface SyncVariant {
  id: number; name?: string; color?: string; size?: string; sku?: string; retail_price?: string; currency?: string;
  product?: { product_id?: number; image?: string };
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

const supportOfCatalog = (productId: number | undefined) => Object.entries(PF_PRODUCT).find(([, id]) => id === productId)?.[0] ?? null;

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
    id: p.id, name: p.name, title, line, support: supportOfCatalog(catalogId), catalogProductId: catalogId ?? null,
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
interface PieceDb { printful_id: number; title: string; description: string; line: string; tags: string[]; price_cents: number | null; status: 'active' | 'draft'; sort_order: number }
const COLS = 'printful_id,title,description,line,tags,price_cents,status,sort_order';

/** Produits Printful gardés 10 minutes en mémoire (le paiement n'attend pas Printful à chaque commande). */
let cache: { at: number; products: Shaped[] } | undefined;
async function printfulProducts(env: Env, refresh = false) {
  if (refresh || !cache || Date.now() - cache.at > 10 * 60_000) {
    try { cache = { at: Date.now(), products: (await listStoreProducts(env)).products }; }
    catch (e) { if (!cache) throw e; }
  }
  return cache!.products;
}

/** Pièces vendues : les produits Printful envoyés vers la boutique (statut « actif »), avec leurs réglages. */
export async function loadPieces(env: Env) {
  const [products, rows] = await Promise.all([printfulProducts(env), db<PieceDb[]>(env, `pieces?status=eq.active&select=${COLS}&order=sort_order.asc`)]);
  const sold = rows.flatMap((r) => { const p = products.find((x) => x.id === r.printful_id); return p ? [{ ...p, title: r.title, line: r.line, story: r.description, priceCents: r.price_cents }] : []; });
  registerPieces(sold);
  return sold;
}

/** Version publique pour le site : rien de sensible, seulement ce qu'il faut pour afficher et vendre. */
export async function publicPieces(env: Env) {
  return (await loadPieces(env)).map((p) => ({ id: p.id, title: p.title, line: p.line, support: p.support, story: p.story, priceCents: p.priceCents, variants: p.variants, colors: p.colors }));
}

/** Back-office : tous les produits Printful, avec leur fiche boutique s'ils y sont déjà. */
export async function adminPieces(env: Env, refresh: boolean) {
  const products = await printfulProducts(env, refresh);
  // Table « pieces » absente : on montre quand même les produits Printful, avec un avertissement clair.
  const rows = await db<PieceDb[]>(env, `pieces?select=${COLS}&order=sort_order.asc`).then((r) => ({ ok: true as const, r })).catch(() => ({ ok: false as const, r: [] as PieceDb[] }));
  return { products, rows: rows.r, tableMissing: !rows.ok };
}

export async function savePiece(env: Env, body: Record<string, unknown>) {
  const id = Number(body.printful_id);
  if (!Number.isInteger(id) || id <= 0) throw new AdminError('Produit Printful inconnu');
  const title = String(body.title ?? '').trim();
  if (!title || title.length > 80) throw new AdminError('Titre obligatoire, 80 caractères maximum');
  const description = String(body.description ?? '').trim();
  if (description.length > 1500) throw new AdminError('Description de 1 500 caractères maximum');
  const line = String(body.line ?? '');
  if (!LINES.some((l) => l.id === line)) throw new AdminError('Choisis une collection');
  const tags = [...new Set((Array.isArray(body.tags) ? body.tags : []).map((t) => String(t).trim().toLowerCase()).filter(Boolean))];
  if (tags.length > 10 || tags.some((t) => t.length > 30)) throw new AdminError('10 tags maximum, 30 caractères chacun');
  let price: number | null = null;
  if (body.price_cents !== null && body.price_cents !== undefined && body.price_cents !== '') {
    price = Math.round(Number(body.price_cents));
    if (!Number.isFinite(price) || price < 500 || price > 50000) throw new AdminError('Prix entre 5 € et 500 €');
  }
  if (body.status !== 'active' && body.status !== 'draft') throw new AdminError('Statut inconnu');
  const sort = Math.trunc(Number(body.sort_order ?? 0)) || 0;
  const row = { printful_id: id, title, description, line, tags, price_cents: price, status: body.status, sort_order: sort, updated_at: new Date().toISOString() };
  await db(env, 'pieces?on_conflict=printful_id', { method: 'POST', headers: { prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(row) });
  return row;
}

export async function removePiece(env: Env, body: Record<string, unknown>) {
  const id = Number(body.printful_id);
  if (!Number.isInteger(id) || id <= 0) throw new AdminError('Produit inconnu');
  await db(env, `pieces?printful_id=eq.${id}`, { method: 'DELETE', headers: { prefer: 'return=minimal' } });
  return { ok: true };
}
