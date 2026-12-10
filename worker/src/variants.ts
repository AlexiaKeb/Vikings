// Variantes Printful : on récupère les vraies couleurs (et tailles) de chaque modèle, tu choisis celles que tu vends.
import type { Env } from './env';
import { db } from './services';
import { AdminError } from './admin';
import { pf, PF_PRODUCT, COLOR_RE } from './printful';
import { SUPPORTS, registerSupportColors, type SupportId, type ColorRow } from '../../shared/catalog';

interface Row { support: string; name: string; hex: string; pf_color: string; sizes: string[]; image: string | null; enabled: boolean; sort: number }

/** Noms français des couleurs courantes ; les autres gardent le nom Printful. */
const FR: Record<string, string> = {
  'Black': 'Noir', 'White': 'Blanc', 'Navy': 'Bleu marine', 'Forest Green': 'Vert forêt', 'Sand': 'Sable', 'Natural': 'Naturel',
  'Dark Heather': 'Gris anthracite chiné', 'Sport Grey': 'Gris chiné', 'Charcoal': 'Anthracite', 'Red': 'Rouge', 'Maroon': 'Bordeaux',
  'Military Green': 'Vert kaki', 'Dark Grey Heather': 'Gris foncé chiné', 'Asphalt': 'Asphalte', 'Heather Grey': 'Gris chiné',
  'Royal': 'Bleu roi', 'Brown': 'Marron', 'Olive': 'Olive', 'Light Blue': 'Bleu clair', 'Orange': 'Orange', 'Yellow': 'Jaune',
};
const SIZE_ORDER = ['XS', 'S', 'M', 'L', 'XL', '2XL', '3XL', '4XL', '5XL'];

let loadedAt = 0;
/** Applique tes couleurs choisies au catalogue du Worker (cache 60 secondes). */
export async function ensureSupportColors(env: Env) {
  if (Date.now() - loadedAt < 60_000) return;
  const rows = await db<ColorRow[]>(env, 'support_colors?enabled=eq.true&select=support,name,hex,pf_color,image&order=sort.asc,name.asc').catch(() => [] as ColorRow[]);
  registerSupportColors(rows);
  loadedAt = Date.now();
}

/** Public : couleurs choisies, pour le site. */
export const publicColors = (env: Env) =>
  db<ColorRow[]>(env, 'support_colors?enabled=eq.true&select=support,name,hex,pf_color,image&order=sort.asc,name.asc').catch(() => [] as ColorRow[]);

const apparelSupport = (v: unknown): SupportId => {
  const id = String(v ?? '') as SupportId;
  if (!SUPPORTS[id] || SUPPORTS[id].kind !== 'apparel') throw new AdminError('Les couleurs se choisissent pour les vêtements.');
  return id;
};

export async function listVariants(env: Env) {
  const rows = await db<Row[]>(env, 'support_colors?select=support,name,hex,pf_color,sizes,image,enabled,sort&order=sort.asc,name.asc');
  return Object.values(SUPPORTS).filter((s) => s.kind === 'apparel').map((s) => ({
    id: s.id, name: s.name, productId: PF_PRODUCT[s.id],
    colors: rows.filter((r) => r.support === s.id).map((r) => ({ name: r.name, hex: r.hex, pf: r.pf_color, sizes: r.sizes, image: r.image, enabled: r.enabled })),
  }));
}

/** Récupère chez Printful toutes les couleurs et tailles d'un modèle. Garde ton choix pour les couleurs déjà connues. */
export async function syncVariants(env: Env, body: Record<string, unknown>) {
  const support = apparelSupport(body.support);
  const productId = PF_PRODUCT[support];
  if (!productId) throw new AdminError(`Modèle Printful non choisi pour « ${SUPPORTS[support].name} ».`);

  const found = new Map<string, { hex: string; sizes: Set<string>; image: string | null }>();
  for (let offset = 0; offset < 1000; offset += 100) {
    const page = await pf<{ data?: { color?: string; color_code?: string; size?: string; image?: string }[] }>(env, `/v2/catalog-products/${productId}/catalog-variants?limit=100&offset=${offset}`);
    const rows = page.data ?? [];
    for (const v of rows) {
      if (!v.color) continue;
      const f = found.get(v.color) ?? found.set(v.color, { hex: v.color_code || '#888888', sizes: new Set(), image: null }).get(v.color)!;
      if (v.size) f.sizes.add(v.size);
      if (!f.image && v.image) f.image = v.image;
    }
    if (rows.length < 100) break;
  }
  if (!found.size) throw new AdminError('Printful ne renvoie aucune couleur pour ce modèle.');

  const existing = await db<Row[]>(env, `support_colors?support=eq.${support}&select=support,name,hex,pf_color,sizes,image,enabled,sort`);
  const byPf = new Map(existing.map((r) => [r.pf_color, r]));
  const taken = new Set(existing.map((r) => r.name));
  // Première synchronisation : Noir, Vert forêt et Sable restent actifs si Printful les propose, pour ne rien casser sur le site.
  const legacy = new Map<string, string>();
  if (!existing.length) for (const [legacyName, re] of Object.entries(COLOR_RE)) { const hit = [...found.keys()].find((c) => re.test(c)); if (hit) legacy.set(hit, legacyName); }

  const now = new Date().toISOString();
  let sort = 0;
  const out = [...found.entries()].map(([pfColor, f]) => {
    const old = byPf.get(pfColor);
    let name = old?.name ?? legacy.get(pfColor) ?? FR[pfColor] ?? pfColor;
    if (!old) { if (taken.has(name)) name = pfColor; taken.add(name); }
    return {
      support, name, hex: f.hex.startsWith('#') ? f.hex : `#${f.hex}`, pf_color: pfColor,
      sizes: [...f.sizes].sort((a, b) => (SIZE_ORDER.indexOf(a) + 100) % 100 - (SIZE_ORDER.indexOf(b) + 100) % 100),
      image: old?.image ?? f.image, enabled: old?.enabled ?? legacy.has(pfColor), sort: old?.sort ?? sort++ + 1000, updated_at: now,
    };
  });
  await db(env, 'support_colors?on_conflict=support,name', { method: 'POST', headers: { prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(out) });
  loadedAt = 0;
  return { support, found: out.length, enabled: out.filter((r) => r.enabled).length };
}

/** Enregistre les couleurs que tu veux vendre pour un vêtement. */
export async function saveVariantSelection(env: Env, body: Record<string, unknown>) {
  const support = apparelSupport(body.support);
  const names = Array.isArray(body.enabled) ? body.enabled.map(String) : [];
  if (!names.length) throw new AdminError('Garde au moins une couleur active.');
  const known = await db<{ name: string }[]>(env, `support_colors?support=eq.${support}&select=name`);
  const ok = new Set(known.map((k) => k.name));
  if (names.some((n) => !ok.has(n))) throw new AdminError('Couleur inconnue : récupère d’abord les variantes.');
  const enc = (n: string[]) => `(${n.map((x) => `"${x.replace(/"/g, '')}"`).join(',')})`;
  await db(env, `support_colors?support=eq.${support}&name=not.in.${enc(names)}`, { method: 'PATCH', headers: { prefer: 'return=minimal' }, body: JSON.stringify({ enabled: false }) });
  await db(env, `support_colors?support=eq.${support}&name=in.${enc(names)}`, { method: 'PATCH', headers: { prefer: 'return=minimal' }, body: JSON.stringify({ enabled: true }) });
  loadedAt = 0;
  return { ok: true };
}

/** Photos Printful d'une couleur (mannequins, vue à plat…), pour choisir celle qu'affiche le site. */
export async function variantImages(env: Env, support: string, color: string) {
  const sup = apparelSupport(support);
  const productId = PF_PRODUCT[sup];
  if (!productId) throw new AdminError('Modèle Printful non choisi.');
  const [row] = await db<Row[]>(env, `support_colors?support=eq.${sup}&name=eq.${encodeURIComponent(color)}&select=support,name,hex,pf_color,sizes,image,enabled,sort`);
  if (!row) throw new AdminError('Couleur inconnue : récupère d’abord les variantes.', 404);

  let variantId = 0;
  for (let offset = 0; offset < 1000 && !variantId; offset += 100) {
    const page = await pf<{ data?: { id: number; color?: string; size?: string }[] }>(env, `/v2/catalog-products/${productId}/catalog-variants?limit=100&offset=${offset}`);
    const rows = page.data ?? [];
    variantId = rows.find((v) => v.color === row.pf_color && /^(m|medium)$/i.test(v.size ?? ''))?.id ?? rows.find((v) => v.color === row.pf_color)?.id ?? 0;
    if (rows.length < 100) break;
  }
  if (!variantId) throw new AdminError('Variante Printful introuvable pour cette couleur.');

  const found: { url: string; label: string }[] = [];
  const add = (url: unknown, label: string) => { if (typeof url === 'string' && /^https:\/\//.test(url) && !found.some((f) => f.url === url)) found.push({ url, label }); };
  if (row.image) add(row.image, 'Photo actuelle');
  const res = await pf<{ data?: { images?: { placement?: string; image_url?: string; background_color?: string }[] }[] }>(env, `/v2/catalog-products/${productId}/images?catalog_variant_ids=${variantId}`).catch(() => ({ data: [] as never[] }));
  for (const item of res.data ?? []) for (const im of item.images ?? []) add(im.image_url, im.placement ?? 'Vue');
  return { images: found.slice(0, 24) };
}

/** Choisit la photo Printful affichée pour une couleur. */
export async function setVariantImage(env: Env, body: Record<string, unknown>) {
  const sup = apparelSupport(body.support);
  const color = String(body.color ?? '');
  let host = '';
  try { const u = new URL(String(body.image ?? '')); if (u.protocol === 'https:') host = u.hostname; } catch { /* invalide */ }
  if (!host.endsWith('printful.com')) throw new AdminError('Cette photo ne vient pas de Printful.');
  await db(env, `support_colors?support=eq.${sup}&name=eq.${encodeURIComponent(color)}`, { method: 'PATCH', headers: { prefer: 'return=minimal' }, body: JSON.stringify({ image: String(body.image), updated_at: new Date().toISOString() }) });
  loadedAt = 0;
  return { ok: true };
}
