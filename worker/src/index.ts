// Worker Cloudflare : le chef d'orchestre de la boutique.
//   POST /api/checkout          panier → prix recalculés → commande « pending » → session Stripe
//   POST /api/webhooks/stripe   paiement confirmé (signature vérifiée) → Printful → Meta → Brevo
//   POST /api/webhooks/printful expédition → email de suivi
//   POST /api/waitlist          liste d'attente et générateur de runes → Supabase + Brevo
//   POST /api/creations         enregistre une création des générateurs → son identifiant
import type { Env } from './env';
import { priceCart, CartError, type CartLine, type PricedLine } from '../../shared/pricing';
import { createCheckoutSession, stripeRequest, verifyStripeSignature } from './stripe';
import { db, sendMetaPurchase, addContact, sendEmail, type Address } from './services';
import { requireAdmin, AdminError, produceOrder, refundOrder, listPromoCodes, createPromoCode, relaunchCreations } from './admin';
import { getSettings, saveSettings } from './settings';
import { saveCustomerProfile } from './customers';
import { getIntegrations, searchPrintfulCatalog } from './integrations';
import { saveCreationArt, previewCreation } from './creations';
import { ensurePrices, listPrices, savePrices } from './prices';
import { syncCosts } from './costs';
import { ensureSupportColors, publicColors, listVariants, syncVariants, saveVariantSelection, variantImages, setVariantImage } from './variants';
import { syncOrders, syncOrderByReference } from './orders-sync';
import { generateMockup, listMockups, selectMockup, createPrintfulOrder, registerPrintfulWebhook } from './printful';
import type { SupportId } from '../../shared/catalog';
import { createDraft, sendDraftInvoice, markDraftPaid, deleteDraft } from './drafts';
import { relaunchAbandoned, runAutoRecovery } from './abandoned';
import { writePiece } from './ai-writer';
import { adminPolicies, savePolicy } from './policies';
import { adminCollections, saveCollection, removeCollection } from './collections';
import { loadPieces, adminPieces, savePiece, removePiece, uploadPieceImage } from './printful-products';
import { publicCatalog, listOverrides, saveOverride, publishSite } from './products';

const json = (data: unknown, status = 200, origin = '*') =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json', 'access-control-allow-origin': origin },
  });

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export default {
  async scheduled(_event: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(runAutoRecovery(env).catch((e) => console.error('Relance automatique :', e)));
  },
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    const origin = env.SITE_URL;

    if (request.method === 'OPTIONS') {
      return new Response(null, {
        headers: {
          'access-control-allow-origin': origin,
          'access-control-allow-methods': 'GET, POST, OPTIONS',
          'access-control-allow-headers': 'content-type, authorization',
        },
      });
    }
    try {
      await ensureSupportColors(env);
      await ensurePrices(env);
      if (url.pathname.startsWith('/api/admin/')) return await admin(request, env, url, origin);
      if (request.method === 'GET' && url.pathname === '/api/catalog') return json(await publicCatalog(env), 200, origin);
      if (request.method !== 'POST') return json({ error: 'Méthode non autorisée' }, 405, origin);
      switch (url.pathname) {
        case '/api/checkout': return await checkout(request, env, origin);
        case '/api/webhooks/stripe': return await stripeWebhook(request, env, ctx);
        case '/api/webhooks/printful': return await printfulWebhook(request, env, url);
        case '/api/waitlist': return await waitlist(request, env, origin);
        case '/api/creations': return await saveCreation(request, env, origin);
        case '/api/creations/art': return json(await saveCreationArt(env, (await request.json().catch(() => ({}))) as Record<string, unknown>), 200, origin);
        case '/api/creations/preview': return json(await previewCreation(env, (await request.json().catch(() => ({}))) as Record<string, unknown>), 200, origin);
        default: return json({ error: 'Introuvable' }, 404, origin);
      }
    } catch (e) {
      if (e instanceof CartError) return json({ error: e.message }, 400, origin);
      if (e instanceof AdminError) return json({ error: e.message }, e.status, origin);
      console.error(e);
      // Zone admin : le détail technique aide à corriger (la clé n'y figure jamais).
      if (url.pathname.startsWith('/api/admin/')) return json({ error: `Erreur technique : ${String(e instanceof Error ? e.message : e).slice(0, 300)}` }, 500, origin);
      return json({ error: 'Erreur serveur, réessaie dans un instant.' }, 500, origin);
    }
  },
};

async function checkout(request: Request, env: Env, origin: string) {
  const body = (await request.json()) as { lines?: CartLine[]; email?: string; phone?: string; marketingConsent?: boolean };
  // Étape « Informations » (comme Shopify) : email et téléphone sont demandés avant le paiement.
  const email = String(body.email ?? '').trim().toLowerCase();
  const phone = String(body.phone ?? '').trim();
  if (!EMAIL_RE.test(email) || email.length > 200) throw new CartError('Indique un email valide.');
  if (!/^\+?[0-9 .()-]{6,20}$/.test(phone) || phone.replace(/\D/g, '').length < 6) throw new CartError('Indique un numéro de téléphone valide.');
  // Prix recalculés à partir du catalogue : le navigateur n'envoie aucun prix.
  await loadPieces(env).catch(() => undefined);
  const cart = priceCart(body.lines ?? []);
  // Chaque création citée doit exister (elle porte les réglages du fichier d'impression).
  const ids = [...new Set(cart.lines.map((l) => l.creation).filter((x): x is string => Boolean(x)))];
  if (ids.length) {
    const found = await db<{ id: string }[]>(env, `creations?id=in.(${ids.join(',')})&select=id`);
    if (found.length !== ids.length) throw new CartError('Une création de ton panier est introuvable. Recrée-la, puis réessaie.');
  }
  const [order] = await db<{ id: string }[]>(env, 'orders', {
    method: 'POST',
    body: JSON.stringify({ status: 'pending', email, phone, marketing_consent: body.marketingConsent === true, lines: cart.lines, subtotal_cents: cart.subtotalCents, shipping_cents: cart.shippingCents, total_cents: cart.totalCents }),
  });
  const customer = await stripeRequest<{ id: string }>(env, 'customers', { email, phone, metadata: { order_id: order.id } });
  const session = await createCheckoutSession(env, cart, order.id, undefined, customer.id);
  await db(env, `orders?id=eq.${order.id}`, { method: 'PATCH', body: JSON.stringify({ stripe_session_id: session.id }) });
  return json({ url: session.url }, 200, origin);
}

interface StripeSession {
  id: string;
  amount_total: number;
  payment_intent?: string | null;
  metadata: { order_id?: string };
  customer_details?: { email: string | null; name: string; phone?: string | null };
  consent?: { promotions?: string | null } | null;
  after_expiration?: { recovery?: { url?: string | null } | null } | null;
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
  if (event.type === 'checkout.session.expired') return await sessionExpired(event.data.object, env);
  if (event.type !== 'checkout.session.completed') return json({ received: true });

  const session = event.data.object;
  const orderId = session.metadata.order_id;
  if (!orderId) return json({ error: 'Commande introuvable' }, 400);

  // Idempotence : Stripe peut renvoyer le même événement plusieurs fois.
  const [order] = await db<{ id: string; status: string; lines: PricedLine[]; phone: string | null }[]>(env, `orders?id=eq.${orderId}&select=id,status,lines,phone`);
  if (!order) return json({ error: 'Commande introuvable' }, 400);
  // « abandoned » : le client est revenu payer par le lien de relance Stripe.
  if (!['pending', 'abandoned', 'draft'].includes(order.status)) return json({ received: true, duplicate: true });

  const ship = session.collected_information?.shipping_details ?? session.shipping_details;
  const customer = session.customer_details!;
  const address: Address = {
    name: ship?.name ?? customer.name, email: customer.email!, phone: customer.phone ?? order.phone,
    line1: ship!.address.line1, line2: ship!.address.line2, city: ship!.address.city,
    postalCode: ship!.address.postal_code, country: ship!.address.country,
  };

  // Lot 1 : les pièces personnalisées partent en traitement manuel (fichier d'impression à générer).
  const personalized = order.lines.some((l) => l.personalization || l.creation);
  // Pièces en stock : jamais envoyées à Printful, tu les expédies toi-même (commande « à traiter à la main »).
  const stockLines = order.lines.filter((l) => l.stock);
  const printfulLines = order.lines.filter((l) => !l.stock);
  await db(env, `orders?id=eq.${orderId}`, {
    method: 'PATCH',
    body: JSON.stringify({ status: personalized || stockLines.length ? 'paid_manual' : 'paid', email: address.email, shipping_address: address, paid_total_cents: session.amount_total, payment_intent: session.payment_intent ?? null }),
  });

  ctx.waitUntil((async () => {
    const creationIds = [...new Set(order.lines.map((l) => l.creation).filter(Boolean))];
    const tasks: Promise<unknown>[] = [
      creationIds.length
        ? db(env, `creations?id=in.(${creationIds.join(',')})`, { method: 'PATCH', headers: { prefer: 'return=minimal' }, body: JSON.stringify({ bought: true, order_id: orderId }) })
        : Promise.resolve(),
      sendMetaPurchase(env, session.id, session.amount_total, address),
      addContact(env, address.email, address.name.split(' ')[0], 'achat'),
    ];
    for (const l of stockLines) tasks.push(decrementStock(env, l));
    if (!personalized && printfulLines.length) {
      tasks.push(
        createPrintfulOrder(env, session.id, orderId, printfulLines, address)
          .then((g) => db(env, `orders?id=eq.${orderId}`, { method: 'PATCH', body: JSON.stringify({ gelato_order_id: g.id, ...(g.confirmed ? { status: 'in_production' } : {}) }) })),
      );
    }
    const results = await Promise.allSettled(tasks);
    results.forEach((r) => r.status === 'rejected' && console.error('Après paiement :', r.reason));
  })());

  return json({ received: true });
}

/** Stock d'une pièce vendue : on retire la quantité achetée (jamais sous zéro). */
async function decrementStock(env: Env, l: PricedLine) {
  const [row] = await db<{ printful_id: number; stock: number | null }[]>(env, `pieces?slug=eq.${encodeURIComponent(l.design)}&select=printful_id,stock`);
  if (!row || row.stock == null) return;
  await db(env, `pieces?printful_id=eq.${row.printful_id}`, { method: 'PATCH', headers: { prefer: 'return=minimal' }, body: JSON.stringify({ stock: Math.max(0, row.stock - l.quantity) }) });
}

/** Session Stripe expirée sans paiement : la commande devient un panier abandonné (avec le lien de récupération). */
async function sessionExpired(session: StripeSession, env: Env) {
  const orderId = session.metadata?.order_id;
  if (!orderId || !/^[0-9a-f-]{36}$/i.test(orderId)) return json({ received: true });
  await db(env, `orders?id=eq.${orderId}&status=eq.pending`, {
    method: 'PATCH', headers: { prefer: 'return=minimal' },
    body: JSON.stringify({
      status: 'abandoned', abandoned_at: new Date().toISOString(),
      ...(session.customer_details?.email ? { email: session.customer_details.email } : {}),
      recovery_url: session.after_expiration?.recovery?.url ?? null,
    }),
  });
  return json({ received: true });
}

async function printfulWebhook(request: Request, env: Env, url: URL) {
  // Printful ne signe pas ses notifications : l'URL déclarée chez Printful contient un jeton secret.
  if (!env.PRINTFUL_WEBHOOK_TOKEN || url.searchParams.get('token') !== env.PRINTFUL_WEBHOOK_TOKEN) return json({ error: 'Interdit' }, 403);
  const event = (await request.json()) as { type?: string; data?: { order?: { external_id?: string }; external_id?: string; shipment?: { tracking_url?: string }; tracking_url?: string } };
  const reference = event.data?.order?.external_id ?? event.data?.external_id;
  if (!reference) return json({ received: true });
  // Quel que soit l'événement (expédition, mise à jour, annulation, blocage…), on relit l'état réel de la commande chez Printful.
  await syncOrderByReference(env, reference, event.data?.shipment?.tracking_url ?? event.data?.tracking_url).catch(() => undefined);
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

const GENERATORS = ['runes', 'bouclier', 'nom-viking', 'arbre', 'phrase', 'saga', 'equipage', 'quiz'];

async function saveCreation(request: Request, env: Env, origin: string) {
  const body = (await request.json()) as { generator?: string; params?: unknown; label?: string; runes?: string; email?: string };
  if (!GENERATORS.includes(String(body.generator))) return json({ error: 'Générateur inconnu' }, 400, origin);
  const params = JSON.stringify(body.params ?? {});
  if (params.length > 4000) return json({ error: 'Création trop volumineuse' }, 400, origin);
  const email = String(body.email ?? '').trim().toLowerCase();
  const [row] = await db<{ id: string }[]>(env, 'creations', {
    method: 'POST',
    body: JSON.stringify({
      generator: body.generator,
      params: JSON.parse(params),
      label: String(body.label ?? '').slice(0, 30),
      runes: String(body.runes ?? '').slice(0, 60),
      email: EMAIL_RE.test(email) ? email : null,
    }),
  });
  return json({ id: row.id }, 200, origin);
}

async function admin(request: Request, env: Env, url: URL, origin: string) {
  await requireAdmin(request, env);
  const path = url.pathname.replace('/api/admin', '');
  const body = request.method === 'POST' ? ((await request.json().catch(() => ({}))) as Record<string, unknown>) : {};
  let m: RegExpMatchArray | null;
  if (request.method === 'POST' && (m = path.match(/^\/orders\/([^/]+)\/produce$/))) return json(await produceOrder(env, m[1]), 200, origin);
  if (request.method === 'POST' && (m = path.match(/^\/orders\/([^/]+)\/refund$/))) return json(await refundOrder(env, m[1]), 200, origin);
  if (request.method === 'GET' && path === '/promo-codes') return json(await listPromoCodes(env), 200, origin);
  if (request.method === 'POST' && path === '/promo-codes') return json(await createPromoCode(env, body), 200, origin);
  if (request.method === 'POST' && path === '/creations/relaunch') return json(await relaunchCreations(env, body), 200, origin);
  if (request.method === 'POST' && path === '/customers/profile') return json(await saveCustomerProfile(env, body), 200, origin);
  if (request.method === 'GET' && (m = path.match(/^\/mockups\/([a-z0-9-]+)$/))) return json(await listMockups(env, m[1]), 200, origin);
  if (request.method === 'POST' && path === '/orders/sync') return json(await syncOrders(env), 200, origin);
  if (request.method === 'GET' && path === '/prices') return json(await listPrices(env), 200, origin);
  if (request.method === 'POST' && path === '/prices') return json(await savePrices(env, body), 200, origin);
  if (request.method === 'POST' && path === '/costs/sync') return json(await syncCosts(env), 200, origin);
  if (request.method === 'GET' && path === '/variants/images') return json(await variantImages(env, url.searchParams.get('support') ?? '', url.searchParams.get('color') ?? ''), 200, origin);
  if (request.method === 'POST' && path === '/variants/image') return json(await setVariantImage(env, body), 200, origin);
  if (request.method === 'GET' && path === '/variants') return json(await listVariants(env), 200, origin);
  if (request.method === 'POST' && path === '/variants/sync') return json(await syncVariants(env, body), 200, origin);
  if (request.method === 'POST' && path === '/variants/select') return json(await saveVariantSelection(env, body), 200, origin);
  if (request.method === 'POST' && path === '/mockups/select') return json(await selectMockup(env, body), 200, origin);
  if (request.method === 'POST' && path === '/mockups/generate') return json(await generateMockup(env, String(body.slug ?? ''), String(body.support ?? '') as SupportId, Math.max(0, Number(body.from) || 0)), 200, origin);
  if (request.method === 'POST' && path === '/printful/webhook') return json(await registerPrintfulWebhook(env, url.origin), 200, origin);
  if (request.method === 'GET' && path === '/printful/catalog') return json(await searchPrintfulCatalog(env, url.searchParams.get('q') ?? ''), 200, origin);
  if (request.method === 'GET' && path === '/pieces') return json(await adminPieces(env, url.searchParams.get('refresh') === '1'), 200, origin);
  if (request.method === 'POST' && path === '/pieces') return json(await savePiece(env, body), 200, origin);
  if (request.method === 'GET' && path === '/policies') return json(await adminPolicies(env), 200, origin);
  if (request.method === 'POST' && path === '/policies') return json(await savePolicy(env, body), 200, origin);
  if (request.method === 'GET' && path === '/collections') return json(await adminCollections(env), 200, origin);
  if (request.method === 'POST' && path === '/collections') return json(await saveCollection(env, body), 200, origin);
  if (request.method === 'POST' && path === '/collections/remove') return json(await removeCollection(env, body), 200, origin);
  if (request.method === 'POST' && path === '/pieces/write') return json(await writePiece(env, body), 200, origin);
  if (request.method === 'POST' && path === '/pieces/image') return json(await uploadPieceImage(env, body), 200, origin);
  if (request.method === 'POST' && path === '/pieces/remove') return json(await removePiece(env, body), 200, origin);
  if (request.method === 'GET' && path === '/integrations') return json(await getIntegrations(env), 200, origin);
  if (request.method === 'GET' && path === '/settings') return json(await getSettings(env), 200, origin);
  if (request.method === 'POST' && path === '/settings') return json(await saveSettings(env, body), 200, origin);
  if (request.method === 'GET' && path === '/products') return json(await listOverrides(env), 200, origin);
  if (request.method === 'POST' && (m = path.match(/^\/products\/([a-z0-9-]+)$/))) return json(await saveOverride(env, m[1], body), 200, origin);
  if (request.method === 'POST' && path === '/abandoned/relaunch') return json(await relaunchAbandoned(env, body), 200, origin);
  if (request.method === 'POST' && path === '/drafts') return json(await createDraft(env, body), 200, origin);
  if (request.method === 'POST' && (m = path.match(/^\/drafts\/([^/]+)\/(invoice|paid|delete)$/))) {
    const act = { invoice: sendDraftInvoice, paid: markDraftPaid, delete: deleteDraft }[m[2] as 'invoice' | 'paid' | 'delete'];
    return json(await act(env, m[1]), 200, origin);
  }
  if (request.method === 'POST' && path === '/publish') return json(await publishSite(env), 200, origin);
  return json({ error: 'Introuvable' }, 404, origin);
}
