// Designs affichés sur le site : catalogue du code + fiches modifiées dans le back-office (textes, statut, ordre).
// Lu au build depuis le Worker. Si le Worker ne répond pas, le site se construit avec le catalogue du code.
import { DESIGNS, SUPPORTS, registerDesigns, registerSupportColors, registerPrices, type ColorRow, type Design, type SupportId } from '../../shared/catalog';
import { BRAND } from '../config';

export type StoreDesign = Design & { tags: string[] };
interface CatalogResponse {
  customDesigns?: { slug: string; name: string; line: Design['line']; story: string; supports: string[] }[];
  supportColors?: ColorRow[];
  prices?: { key: string; cents: number }[];
  mockups?: { design_slug: string; support: string; color: string; url: string }[];
  drafts: string[];
  overrides: { design_slug: string; title: string | null; description: string | null; tags: string[]; sort_order: number }[];
}

let cache: Promise<StoreDesign[]> | undefined;
let photoCache: Record<string, Record<string, string[]>> = {};

async function build(): Promise<StoreDesign[]> {
  let data: CatalogResponse = { drafts: [], overrides: [] };
  try {
    const res = await fetch(`${BRAND.apiUrl}/api/catalog`, { signal: AbortSignal.timeout(8000) });
    if (res.ok) data = (await res.json()) as CatalogResponse;
    else console.warn(`[catalogue] le Worker répond ${res.status} : catalogue du code utilisé`);
  } catch {
    console.warn('[catalogue] Worker injoignable : catalogue du code utilisé');
  }
  registerDesigns((data.customDesigns ?? []).map((d) => ({ slug: d.slug, name: d.name, line: d.line, story: d.story, supports: d.supports.filter((x): x is SupportId => x in SUPPORTS) })));
  registerSupportColors(data.supportColors ?? []);
  registerPrices(data.prices ?? []);
  photoCache = {};
  for (const m of data.mockups ?? []) ((photoCache[m.design_slug] ??= {})[`${m.support}|${m.color}`] ??= []).push(m.url);
  const order = new Map(data.overrides.map((o) => [o.design_slug, o.sort_order]));
  return DESIGNS.filter((d) => !data.drafts.includes(d.slug))
    .map((d, i) => {
      const o = data.overrides.find((x) => x.design_slug === d.slug);
      return { index: i, design: { ...d, name: o?.title || d.name, story: o?.description || d.story, tags: o?.tags ?? [] } };
    })
    .sort((a, b) => (order.get(a.design.slug) ?? 0) - (order.get(b.design.slug) ?? 0) || a.index - b.index)
    .map((x) => x.design);
}

export const storefrontDesigns = () => (cache ??= build());

/** Photos d'aperçu Printful d'un design : clé « support|couleur » → vues (la principale d'abord). Vide tant que rien n'est généré. */
export async function storefrontPhotos(slug: string): Promise<Record<string, string[]>> {
  await storefrontDesigns();
  return photoCache[slug] ?? {};
}
