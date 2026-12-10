import type { Env } from './env';
import type { PricedCart } from '../../shared/pricing';

/** Encode un objet imbriqué au format attendu par l'API Stripe (a[b][0][c]=…). */
function form(obj: Record<string, unknown>, prefix = '', out = new URLSearchParams()): URLSearchParams {
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}[${k}]` : k;
    if (v === undefined || v === null) continue;
    if (Array.isArray(v)) v.forEach((item, i) => (typeof item === 'object' ? form(item, `${key}[${i}]`, out) : out.append(`${key}[${i}]`, String(item))));
    else if (typeof v === 'object') form(v as Record<string, unknown>, key, out);
    else out.append(key, String(v));
  }
  return out;
}

export async function stripeRequest<T = unknown>(env: Env, path: string, body?: Record<string, unknown>): Promise<T> {
  const res = await fetch(`https://api.stripe.com/v1/${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { authorization: `Bearer ${env.STRIPE_SECRET_KEY}`, 'content-type': 'application/x-www-form-urlencoded' },
    body: body ? form(body) : undefined,
  });
  const data = (await res.json()) as T & { error?: { message: string } };
  if (!res.ok) throw new Error(`Stripe : ${data.error?.message ?? res.status}`);
  return data;
}

export function createCheckoutSession(env: Env, cart: PricedCart, orderId: string, customerEmail?: string, customerId?: string) {
  return stripeRequest<{ id: string; url: string }>(env, 'checkout/sessions', {
    mode: 'payment',
    locale: 'fr',
    success_url: `${env.SITE_URL}/merci?session={CHECKOUT_SESSION_ID}`,
    cancel_url: `${env.SITE_URL}/panier`,
    // Le client (email + téléphone) est connu avant le paiement : Stripe préremplit ses informations.
    customer: customerId,
    customer_update: customerId ? { shipping: 'auto', name: 'auto' } : undefined,
    customer_email: customerId ? undefined : customerEmail, // brouillon : l'email du client est prérempli
    allow_promotion_codes: true, // codes promo créés dans le tableau de bord Stripe
    shipping_address_collection: { allowed_countries: ['FR', 'BE', 'LU', 'CH', 'MC'] },
    phone_number_collection: { enabled: true },
    after_expiration: { recovery: { enabled: true, allow_promotion_codes: true } }, // paniers abandonnés
    metadata: { order_id: orderId },
    payment_intent_data: { metadata: { order_id: orderId } },
    line_items: cart.lines.map((l) => ({
      quantity: l.quantity,
      price_data: { currency: 'eur', unit_amount: l.unitCents, product_data: { name: l.label, description: `${l.color} · taille ${l.size}` } },
    })),
    shipping_options: [{
      shipping_rate_data: {
        type: 'fixed_amount',
        display_name: cart.shippingCents ? 'Livraison standard' : 'Livraison offerte',
        fixed_amount: { amount: cart.shippingCents, currency: 'eur' },
        delivery_estimate: { minimum: { unit: 'business_day', value: 4 }, maximum: { unit: 'business_day', value: 9 } },
      },
    }],
  });
}

const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

/** Vérifie l'en-tête Stripe-Signature (HMAC SHA-256, tolérance 5 minutes). */
export async function verifyStripeSignature(payload: string, header: string | null, secret: string): Promise<boolean> {
  if (!header) return false;
  const parts = Object.fromEntries(header.split(',').map((p) => p.split('=') as [string, string]));
  const t = Number(parts.t);
  const signatures = header.split(',').filter((p) => p.startsWith('v1=')).map((p) => p.slice(3));
  if (!t || !signatures.length || Math.abs(Date.now() / 1000 - t) > 300) return false;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const expected = hex(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${t}.${payload}`)));
  return signatures.some((s) => s.length === expected.length && timingSafeEqual(s, expected));
}

function timingSafeEqual(a: string, b: string) {
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
