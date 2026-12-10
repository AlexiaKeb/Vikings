// Prix de revient Printful : récupérés automatiquement et enregistrés dans « Produits et marges ».
import type { Env } from './env';
import { db } from './services';
import { AdminError } from './admin';
import { pf, PF_PRODUCT, resolveVariant, placementFor } from './printful';
import { SUPPORTS, type SupportId } from '../../shared/catalog';

interface PriceTech { technique_key?: string; price?: string | number; discounted_price?: string | number }
interface PriceVariant { id: number; techniques?: PriceTech[] }

const cents = (v: unknown) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : 0; };

/** Récupère chez Printful le prix de chaque modèle (en euros, hors TVA) et le range dans les coûts. Le port reste à ta main. */
export async function syncCosts(env: Env) {
  const existing = await db<{ support_id: string; shipping_cents: number }[]>(env, 'product_costs?select=support_id,shipping_cents');
  const ship = new Map(existing.map((r) => [r.support_id, r.shipping_cents]));
  const rows: { support_id: string; cost_cents: number; shipping_cents: number; updated_at: string }[] = [];
  const report: { support: string; ok: boolean; detail: string }[] = [];

  for (const support of Object.keys(SUPPORTS) as SupportId[]) {
    const name = SUPPORTS[support].name;
    const productId = PF_PRODUCT[support];
    if (!productId) { report.push({ support: name, ok: false, detail: 'Modèle Printful pas encore choisi' }); continue; }
    try {
      const apparel = SUPPORTS[support].kind === 'apparel';
      const variantId = await resolveVariant(env, productId, support, apparel ? SUPPORTS[support].colors[0] : 'Standard', apparel ? 'M' : SUPPORTS[support].sizes[0]);
      const area = await placementFor(env, productId);
      const res = await pf<{ data?: { variants?: PriceVariant[] } }>(env, `/v2/catalog-products/${productId}/prices?currency=EUR`);
      const variant = res.data?.variants?.find((v) => v.id === variantId);
      const techs = variant?.techniques ?? [];
      const tech = techs.find((t) => t.technique_key === area.technique) ?? techs[0];
      const cost = cents(tech?.discounted_price) || cents(tech?.price);
      if (!cost) { report.push({ support: name, ok: false, detail: 'Prix introuvable dans la réponse de Printful' }); continue; }
      rows.push({ support_id: support, cost_cents: cost, shipping_cents: ship.get(support) ?? 0, updated_at: new Date().toISOString() });
      report.push({ support: name, ok: true, detail: `${(cost / 100).toFixed(2).replace('.', ',')} € (${tech?.technique_key ?? 'impression'})` });
    } catch (e) {
      report.push({ support: name, ok: false, detail: e instanceof Error ? e.message : 'Erreur' });
    }
  }
  if (!rows.length) throw new AdminError(`Aucun prix récupéré. ${report.map((r) => `${r.support} : ${r.detail}`).join(' · ')}`);
  await db(env, 'product_costs?on_conflict=support_id', { method: 'POST', headers: { prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(rows) });
  return { updated: rows.length, report };
}
