// Produits créés dans Printful (« Ajouter un produit » dans ta boutique) : lecture seule.
// Printful reste la source des fiches : design, aperçus, couleurs, tailles, prix. Le site ne fait que les lire.
import { pf, PF_PRODUCT } from './printful';
import type { Env } from './env';
import { registerPieces } from '../../shared/catalog';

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

/** Pièces lues chez Printful, gardées 10 minutes (le paiement n'attend pas Printful à chaque commande). */
let piecesCache: { at: number; products: ReturnType<typeof shape>[] } | undefined;
export async function loadPieces(env: Env) {
  if (!piecesCache || Date.now() - piecesCache.at > 10 * 60_000) {
    try { piecesCache = { at: Date.now(), products: (await listStoreProducts(env)).products }; }
    catch (e) { if (!piecesCache) throw e; }
  }
  registerPieces(piecesCache!.products);
  return piecesCache!.products;
}

/** Version publique pour le site : rien de sensible, seulement ce qu'il faut pour afficher et vendre. */
export async function publicPieces(env: Env) {
  const products = await loadPieces(env);
  return products.map((p) => ({ id: p.id, title: p.title, line: p.line, support: p.support, variants: p.variants, colors: p.colors }));
}
