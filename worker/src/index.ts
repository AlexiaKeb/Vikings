// Worker Cloudflare : le chef d'orchestre de la boutique.
//   POST /api/checkout          panier → prix recalculés → commande « pending » → session Stripe
//   POST /api/webhooks/stripe   paiement confirmé (signature vérifiée) → Gelato → Meta → Brevo
//   POST /api/webhooks/gelato   expédition → email de suivi
//   POST /api/waitlist          liste d'attente et générateur de runes → Supabase + Brevo
import type { Env } from './env';
import { priceCart, CartError, type CartLine, type PricedLine } from '../../shared/pricing';
import { createCheckoutSession, verifyStripeSignature } from './stripe';
import { db, toGelatoItems, createGelatoOrder, sendMetaPurchase, addContact, sendEmail, type Address } from './services';

const json = (data: unknown, status = 200, origin = '*') =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json', 'access-control-allow-origin': origin },
  });

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    const origin = env.SITE_URL;

    if (request.method === 'OPTIONS') {
      return new Response(null, {
        headers: {
          'access-control-allow-origin': origin,
          'access-control-allow-methods': 'POST, OPTIONS',
          'access-control-allow-headers': 'content-type',
        },
      });
    }
    if (request.method !== 'POST') return json({ error: 'Méthode non autorisée' }, 405, origin);

    try {
      switch (url.pathname) {
        case '/api/checkout': return await checkout(request, env, origin);
        case '/api/webhooks/stripe': return await stripeWebhook(request, env, ctx);
        case '/api/webhooks/gelato': return await gelatoWebhook(request, env, url);
        case '/api/waitlist': return await waitlist(request, env, origin);
        default: return json({ error: 'Introuvable' }, 404, origin);
      }
    } catch (e) {
      if (e instanceof CartError) return json({ error: e.message }, 400, origin);
      console.error(e);
      return json({ error: 'Erreur serveur, réessaie dans un instant.' }, 500, origin);
    }
  },
};

async function checkout(request: Request, env: Env, origin: string) {
  const body = (await request.json()) as { lines?: CartLine[] };
  // Prix recalculés à partir du catalogue : le navigateur n'envoie aucun prix.
  const cart = priceCart(body.lines ?? []);
  const [order] = await db<{ id: string }[]>(env, 'orders', {
    method: 'POST',
    body: JSON.stringify({ status: 'pending', lines: cart.lines, subtotal_cents: cart.subtotalCents, shipping_cents: cart.shippingCents, total_cents: cart.totalCents }),
  });
  const session = await createCheckoutSession(env, cart, order.id);
  await db(env, `orders?id=eq.${order.id}`, { method: 'PATCH', body: JSON.stringify({ stripe_session_id: session.id }) });
  return json({ url: session.url }, 200, origin);
}

interface StripeSession {
  id: string;
  amount_total: number;
  metadata: { order_id?: string };
  customer_details?: { email: string; name: string; phone?: string | null };
  shipping_details?: { name: string; address: StripeAddress };
  collected_information?: { shipping_details?: { name: string; address: StripeAddress } };
}
interface StripeAddress { line1: string; line2: string | null; city: string; postal_code: string; country: string }

async function stripeWebhook(request: Request, env: Env, ctx: ExecutionContext) {
  const payload = await request.text();
  if (!(await verifyStripeSignature(payload, request.headers.get('stripe-signature'), env.STRIPE_WEBHOOK_SECRET))) {
    return json({ error: 'Signature invalide' }, 400);
  }
  const event = JSON.parse(payload) as { type: string; data: { object: StripeSession } };
  if (event.type !== 'checkout.session.completed') return json({ received: true });

  const session = event.data.object;
  const orderId = session.metadata.order_id;
  if (!orderId) return json({ error: 'Commande introuvable' }, 400);

  // Idempotence : Stripe peut renvoyer le même événement plusieurs fois.
  const [order] = await db<{ id: string; status: string; lines: PricedLine[] }[]>(env, `orders?id=eq.${orderId}&select=id,status,lines`);
  if (!order) return json({ error: 'Commande introuvable' }, 400);
  if (order.status !== 'pending') return json({ received: true, duplicate: true });

  const ship = session.collected_information?.shipping_details ?? session.shipping_details;
  const customer = session.customer_details!;
  const address: Address = {
    name: ship?.name ?? customer.name, email: customer.email, phone: customer.phone,
    line1: ship!.address.line1, line2: ship!.address.line2, city: ship!.address.city,
    postalCode: ship!.address.postal_code, country: ship!.address.country,
  };

  // Lot 1 : les pièces personnalisées partent en traitement manuel (fichier d'impression à générer).
  const personalized = order.lines.some((l) => l.personalization);
  await db(env, `orders?id=eq.${orderId}`, {
    method: 'PATCH',
    body: JSON.stringify({ status: personalized ? 'paid_manual' : 'paid', email: address.email, shipping_address: address, paid_total_cents: session.amount_total }),
  });

  ctx.waitUntil((async () => {
    const tasks: Promise<unknown>[] = [
      sendMetaPurchase(env, session.id, session.amount_total, address),
      addContact(env, address.email, address.name.split(' ')[0], 'achat'),
    ];
    if (!personalized) {
      tasks.push(
        createGelatoOrder(env, session.id, toGelatoItems(env, orderId, order.lines), address)
          .then((g) => db(env, `orders?id=eq.${orderId}`, { method: 'PATCH', body: JSON.stringify({ gelato_order_id: g.id, status: 'in_production' }) })),
      );
    }
    const results = await Promise.allSettled(tasks);
    results.forEach((r) => r.status === 'rejected' && console.error('Après paiement :', r.reason));
  })());

  return json({ received: true });
}

async function gelatoWebhook(request: Request, env: Env, url: URL) {
  // Gelato ne signe pas ses notifications : l'URL déclarée chez Gelato contient un jeton secret.
  if (url.searchParams.get('token') !== env.GELATO_WEBHOOK_TOKEN) return json({ error: 'Interdit' }, 403);
  const event = (await request.json()) as {
    event?: string; orderReferenceId?: string; fulfillmentStatus?: string;
    items?: { fulfillments?: { trackingUrl?: string; trackingCode?: string }[] }[];
  };
  if (event.event !== 'order_status_updated' || event.fulfillmentStatus !== 'shipped' || !event.orderReferenceId) {
    return json({ received: true });
  }
  const [order] = await db<{ id: string; email: string; status: string }[]>(env, `orders?stripe_session_id=eq.${encodeURIComponent(event.orderReferenceId)}&select=id,email,status`);
  if (!order || order.status === 'shipped') return json({ received: true });
  const tracking = event.items?.flatMap((i) => i.fulfillments ?? []).find((f) => f.trackingUrl);
  await db(env, `orders?id=eq.${order.id}`, { method: 'PATCH', body: JSON.stringify({ status: 'shipped', tracking_url: tracking?.trackingUrl ?? null }) });
  await sendEmail(env, order.email, 'Ta pièce est en route',
    `<p>Ta commande a quitté l’atelier.</p>${tracking?.trackingUrl ? `<p><a href="${tracking.trackingUrl}">Suivre mon colis</a></p>` : ''}<p>Le Clan</p>`);
  return json({ received: true });
}

async function waitlist(request: Request, env: Env, origin: string) {
  const body = (await request.json()) as { email?: string; firstName?: string; source?: string };
  const email = String(body.email ?? '').trim().toLowerCase();
  if (!EMAIL_RE.test(email) || email.length > 200) return json({ error: 'Email invalide' }, 400, origin);
  const firstName = String(body.firstName ?? '').slice(0, 60);
  const source = ['liste-attente', 'generateur-runes'].includes(String(body.source)) ? String(body.source) : 'site';
  await db(env, 'waitlist?on_conflict=email', {
    method: 'POST',
    headers: { prefer: 'resolution=ignore-duplicates,return=minimal' },
    body: JSON.stringify({ email, first_name: firstName, source }),
  });
  await addContact(env, email, firstName, source);
  return json({ ok: true }, 200, origin);
}
