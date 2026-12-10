// Brouillons de commande : l'admin compose une commande (vente par message, cadeau…), puis envoie un lien de paiement
// Stripe ou la marque comme payée hors ligne. Les prix sont TOUJOURS recalculés ici à partir du catalogue.
import type { Env } from './env';
import { db, sendEmail, type Address } from './services';
import { AdminError } from './admin';
import { createCheckoutSession } from './stripe';
import { priceCart, type CartLine } from '../../shared/pricing';

const COUNTRIES = ['FR', 'BE', 'LU', 'CH', 'MC'];
const UUID_RE = /^[0-9a-f-]{36}$/i;
const esc = (s: string) => s.replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]!);
const text = (v: unknown, max: number, label: string) => {
  const s = String(v ?? '').trim();
  if (s.length > max) throw new AdminError(`« ${label} » est trop long (${max} caractères maximum)`);
  return s;
};

interface Draft { id: string; status: string; email: string | null; lines: CartLine[]; shipping_address: Address | null; shipping_cents: number; total_cents: number }

async function loadDraft(env: Env, id: string) {
  if (!UUID_RE.test(id)) throw new AdminError('Brouillon invalide');
  const [d] = await db<Draft[]>(env, `orders?id=eq.${id}&select=id,status,email,lines,shipping_address,shipping_cents,total_cents`);
  if (!d) throw new AdminError('Brouillon introuvable', 404);
  if (d.status !== 'draft') throw new AdminError('Cette commande n’est plus un brouillon');
  return d;
}

export async function createDraft(env: Env, body: { lines?: CartLine[]; customer?: Record<string, unknown>; freeShipping?: boolean; note?: string }) {
  const cart = priceCart(body.lines ?? []);
  const c = body.customer ?? {};
  const name = text(c.name, 80, 'Nom');
  const email = text(c.email, 120, 'Email');
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) throw new AdminError('Email invalide');
  const line1 = text(c.line1, 120, 'Adresse');
  let shipping_address: Address | null = null;
  if (line1) {
    const country = text(c.country, 2, 'Pays').toUpperCase() || 'FR';
    if (!COUNTRIES.includes(country)) throw new AdminError('Pays de livraison non pris en charge');
    const city = text(c.city, 80, 'Ville'), postalCode = text(c.postalCode, 12, 'Code postal');
    if (!name || !city || !postalCode) throw new AdminError('Nom, ville et code postal sont nécessaires avec une adresse');
    shipping_address = { name, email, line1, line2: text(c.line2, 120, 'Complément') || null, city, postalCode, country, phone: text(c.phone, 30, 'Téléphone') || null };
  }
  const shipping = body.freeShipping ? 0 : cart.shippingCents;
  const [row] = await db<{ id: string }[]>(env, 'orders', {
    method: 'POST',
    body: JSON.stringify({
      status: 'draft', email: email || null, shipping_address, lines: cart.lines,
      subtotal_cents: cart.subtotalCents, shipping_cents: shipping, total_cents: cart.subtotalCents + shipping,
      note: text(body.note, 300, 'Note') || null,
    }),
  });
  return { id: row.id };
}

/** Crée la session de paiement Stripe du brouillon et envoie le lien au client par email. */
export async function sendDraftInvoice(env: Env, id: string) {
  const d = await loadDraft(env, id);
  if (!d.email) throw new AdminError('Ajoute l’email du client pour lui envoyer le lien');
  const cart = priceCart(d.lines);
  const session = await createCheckoutSession(env, { ...cart, shippingCents: d.shipping_cents, totalCents: cart.subtotalCents + d.shipping_cents }, d.id, d.email);
  await db(env, `orders?id=eq.${d.id}`, { method: 'PATCH', headers: { prefer: 'return=minimal' }, body: JSON.stringify({ stripe_session_id: session.id }) });
  const lines = cart.lines.map((l) => `<li>${l.quantity} × ${esc(l.label)}</li>`).join('');
  await sendEmail(env, d.email, 'Ta commande est prête à payer',
    `<p>Voici ta commande :</p><ul>${lines}</ul><p>Total : <strong>${(( cart.subtotalCents + d.shipping_cents) / 100).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' })}</strong></p>` +
    `<p><a href="${session.url}">Payer ma commande</a></p><p>Le lien est valable 24 heures.</p><p>Le Clan</p>`);
  return { sent: true };
}

/** Paiement reçu hors ligne (virement, espèces…) : la commande passe à « À préparer ». */
export async function markDraftPaid(env: Env, id: string) {
  const d = await loadDraft(env, id);
  if (!d.shipping_address) throw new AdminError('Ajoute l’adresse de livraison avant de marquer la commande payée');
  await db(env, `orders?id=eq.${d.id}`, { method: 'PATCH', headers: { prefer: 'return=minimal' }, body: JSON.stringify({ status: 'paid_manual', paid_total_cents: d.total_cents }) });
  return { status: 'paid_manual' };
}

export async function deleteDraft(env: Env, id: string) {
  const d = await loadDraft(env, id);
  await db(env, `orders?id=eq.${d.id}&status=eq.draft`, { method: 'DELETE', headers: { prefer: 'return=minimal' } });
  return { deleted: true };
}
