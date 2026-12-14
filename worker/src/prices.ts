// Prix de vente TTC réglables depuis « Coûts et marges ». Le Worker les relit à chaque paiement : le prix envoyé par le navigateur n'est jamais cru.
import type { Env } from './env';
import { db } from './services';
import { AdminError } from './admin';
import { SUPPORTS, PACKS, getPersonalizationCents, getShippingCents, getFreeShippingFromCents, registerPrices } from '../../shared/catalog';

type PriceRow = { key: string; cents: number };

let loadedAt = 0;
export async function ensurePrices(env: Env) {
  if (Date.now() - loadedAt < 60_000) return;
  registerPrices(await db<PriceRow[]>(env, 'price_settings?select=key,cents').catch(() => [] as PriceRow[]));
  loadedAt = Date.now();
}

export const publicPrices = (env: Env) => db<PriceRow[]>(env, 'price_settings?select=key,cents').catch(() => [] as PriceRow[]);

export async function listPrices(env: Env) {
  const rows = await db<PriceRow[]>(env, 'price_settings?select=key,cents');
  const saved = new Map(rows.map((r) => [r.key, r.cents]));
  // Valeurs du code si rien n'est enregistré (le Worker les a peut-être déjà remplacées en mémoire).
  return {
    saved: rows.length > 0,
    prices: [
      ...Object.values(SUPPORTS).map((s) => ({ key: `support:${s.id}`, cents: saved.get(`support:${s.id}`) ?? s.priceCents })),
      ...PACKS.map((p) => ({ key: `pack:${p.slug}`, cents: saved.get(`pack:${p.slug}`) ?? p.priceCents })),
      { key: 'personalization', cents: saved.get('personalization') ?? getPersonalizationCents() },
      { key: 'shipping', cents: saved.get('shipping') ?? getShippingCents() },
      { key: 'free-shipping', cents: saved.get('free-shipping') ?? getFreeShippingFromCents() },
    ],
  };
}

export async function savePrices(env: Env, body: Record<string, unknown>) {
  const input = (body.prices ?? {}) as Record<string, unknown>;
  const valid = new Set<string>([...Object.keys(SUPPORTS).map((s) => `support:${s}`), ...PACKS.map((p) => `pack:${p.slug}`), 'personalization', 'shipping', 'free-shipping']);
  const rows: { key: string; cents: number; updated_at: string }[] = [];
  for (const [key, v] of Object.entries(input)) {
    if (!valid.has(key)) throw new AdminError(`Prix inconnu : ${key}`);
    const cents = Math.round(Number(v));
    const [min, max] = key === 'personalization' ? [0, 5000] : key === 'shipping' ? [0, 3000] : key === 'free-shipping' ? [1000, 50000] : [500, 50000];
    if (!Number.isFinite(cents) || cents < min || cents > max) throw new AdminError(`Prix invalide pour ${key} : entre ${min / 100} € et ${max / 100} €.`);
    rows.push({ key, cents, updated_at: new Date().toISOString() });
  }
  if (!rows.length) throw new AdminError('Aucun prix à enregistrer');
  await db(env, 'price_settings?on_conflict=key', { method: 'POST', headers: { prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(rows) });
  registerPrices(rows);
  loadedAt = 0;
  return { ok: true, saved: rows.length };
}
