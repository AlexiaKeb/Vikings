// Actions du back-office. Chaque appel exige le jeton de connexion Supabase d'un compte listé dans la table admins.
import type { Env } from './env';
import { db, sendEmail, type Address } from './services';
import { createPrintfulOrder } from './printful';
import { stripeRequest } from './stripe';
import type { PricedLine } from '../../shared/pricing';

export class AdminError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

/** Vérifie le jeton de connexion et l'appartenance à la table admins. Renvoie l'identifiant de l'utilisatrice. */
export async function requireAdmin(request: Request, env: Env): Promise<string> {
  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
  if (!token) throw new AdminError('Connexion requise', 401);
  const res = await fetch(`${env.SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: env.SUPABASE_SERVICE_KEY, authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new AdminError('Session expirée, reconnecte-toi', 401);
  const user = (await res.json()) as { id: string };
  const rows = await db<{ user_id: string }[]>(env, `admins?user_id=eq.${user.id}&select=user_id`);
  if (!rows.length) throw new AdminError('Accès réservé à l’administration', 403);
  return user.id;
}

const MAX_DISCOUNT_PCT = 20; // règle du plan : jamais plus de 20 % de remise

interface OrderRow {
  id: string; status: string; stripe_session_id: string; payment_intent: string | null;
  lines: PricedLine[]; shipping_address: Address | null; email: string | null;
}

async function loadOrder(env: Env, id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new AdminError('Commande invalide');
  const [order] = await db<OrderRow[]>(env, `orders?id=eq.${id}&select=id,status,stripe_session_id,payment_intent,lines,shipping_address,email`);
  if (!order) throw new AdminError('Commande introuvable', 404);
  return order;
}

/** Envoie en production une commande en attente (personnalisée, ou bloquée chez Printful). */
export async function produceOrder(env: Env, id: string) {
  const order = await loadOrder(env, id);
  if (!['paid_manual', 'paid'].includes(order.status)) throw new AdminError('Cette commande n’est pas en attente de production');
  if (!order.shipping_address) throw new AdminError('Adresse de livraison manquante');
  const g = await createPrintfulOrder(env, order.stripe_session_id, order.id, order.lines, order.shipping_address);
  // Colonne gelato_order_id : conservée, elle contient l'identifiant de commande Printful.
  const status = g.confirmed ? 'in_production' : order.status;
  await db(env, `orders?id=eq.${id}`, { method: 'PATCH', body: JSON.stringify({ status, gelato_order_id: g.id }) });
  return { status, draft: !g.confirmed };
}

/** Rembourse intégralement une commande par Stripe. */
export async function refundOrder(env: Env, id: string) {
  const order = await loadOrder(env, id);
  if (order.status === 'refunded') throw new AdminError('Déjà remboursée');
  if (!order.payment_intent) throw new AdminError('Paiement introuvable pour cette commande');
  await stripeRequest(env, 'refunds', { payment_intent: order.payment_intent, metadata: { order_id: id } });
  await db(env, `orders?id=eq.${id}`, { method: 'PATCH', body: JSON.stringify({ status: 'refunded' }) });
  return { status: 'refunded' };
}

interface StripePromo { id: string; code: string; active: boolean; times_redeemed: number; max_redemptions: number | null; expires_at: number | null;
  coupon: { percent_off: number | null; amount_off: number | null } }

export async function listPromoCodes(env: Env) {
  const data = await stripeRequest<{ data: StripePromo[] }>(env, 'promotion_codes?limit=50&expand[]=data.coupon');
  return data.data.map((p) => ({
    id: p.id, code: p.code, active: p.active, used: p.times_redeemed, max: p.max_redemptions,
    endsAt: p.expires_at ? new Date(p.expires_at * 1000).toISOString() : null,
    value: p.coupon.percent_off ? `-${p.coupon.percent_off} %` : p.coupon.amount_off ? `-${(p.coupon.amount_off / 100).toFixed(2).replace('.', ',')} €` : '',
  }));
}

export async function createPromoCode(env: Env, body: { code?: string; type?: string; value?: number; max?: number; endsAt?: string }) {
  const code = String(body.code ?? '').toUpperCase().replace(/[^A-Z0-9-]/g, '');
  if (code.length < 3 || code.length > 30) throw new AdminError('Code de 3 à 30 caractères (lettres, chiffres, tirets)');
  const value = Number(body.value);
  if (body.type === 'pct') {
    if (!(value > 0 && value <= MAX_DISCOUNT_PCT)) throw new AdminError(`Remise entre 1 et ${MAX_DISCOUNT_PCT} % : au-delà, la marge disparaît`);
  } else if (body.type === 'eur') {
    if (!(value > 0 && value <= 15)) throw new AdminError('Remise fixe entre 1 et 15 €');
  } else throw new AdminError('Type de remise inconnu');
  const coupon = await stripeRequest<{ id: string }>(env, 'coupons', body.type === 'pct'
    ? { percent_off: value, duration: 'once', name: code }
    : { amount_off: Math.round(value * 100), currency: 'eur', duration: 'once', name: code });
  const expires = body.endsAt ? Math.floor(Date.parse(body.endsAt + 'T23:59:59+01:00') / 1000) : undefined;
  await stripeRequest(env, 'promotion_codes', {
    coupon: coupon.id, code,
    max_redemptions: body.max && body.max > 0 ? Math.floor(body.max) : undefined,
    expires_at: expires && expires > Date.now() / 1000 ? expires : undefined,
  });
  return { code };
}

const OFFERS: Record<string, string> = {
  ship: 'La livraison est offerte sur ta commande jusqu’à dimanche.',
  pack: 'Rappel : -15 % dès 2 pièces avec ta création (Pack Création).',
  none: '',
};

/** Relance par email les créations sans achat qui ont une adresse (consentement recueilli sur le site). */
export async function relaunchCreations(env: Env, body: { ids?: string[]; offer?: string }) {
  const ids = (body.ids ?? []).filter((x) => /^[0-9a-f-]{36}$/i.test(x)).slice(0, 200);
  if (!ids.length) throw new AdminError('Aucune création sélectionnée');
  const offer = OFFERS[String(body.offer)] ?? '';
  const rows = await db<{ id: string; email: string | null; label: string; runes: string; generator: string; bought: boolean }[]>(
    env, `creations?id=in.(${ids.join(',')})&select=id,email,label,runes,generator,bought`);
  const PAGES: Record<string, string> = { runes: '/runes', bouclier: '/bouclier', 'nom-viking': '/nom-viking', arbre: '/arbre', phrase: '/phrase', saga: '/saga', equipage: '/equipage', quiz: '/quiz' };
  let sent = 0;
  for (const c of rows) {
    if (!c.email || c.bought) continue;
    const esc = (s: string) => s.replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]!);
    await sendEmail(env, c.email, 'Ta création t’attend',
      `<p style="font-size:28px">${esc(c.runes)}</p><p><strong>${esc(c.label)}</strong></p>` +
      `<p>Tu as créé ce design sur notre site. Choisis ton support : sweat, mug, toile ou affiche.</p>` +
      (offer ? `<p>${offer}</p>` : '') +
      `<p><a href="${env.SITE_URL}${PAGES[c.generator] ?? '/'}">Retrouver ma création</a></p><p>Le Clan</p>`);
    sent++;
  }
  return { sent };
}
