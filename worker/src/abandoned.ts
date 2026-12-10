// Paniers abandonnés : relance par email des sessions Stripe expirées, avec le lien de récupération Stripe.
// RGPD : on ne relance que les clients qui ont accepté de recevoir des emails (case Stripe « promotions »).
import type { Env } from './env';
import { db, sendEmail } from './services';
import { getSettings } from './settings';
import type { PricedLine } from '../../shared/pricing';

interface Abandoned { id: string; email: string | null; lines: PricedLine[]; total_cents: number; recovery_url: string | null }

const esc = (s: string) => s.replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]!);
const euros = (c: number) => (c / 100).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' });
const DAY = 864e5;
// Le lien de récupération Stripe reste valable 30 jours : on s'arrête à 29.
const MAX_AGE_MS = 29 * DAY;

async function send(env: Env, o: Abandoned) {
  const url = o.recovery_url ?? '';
  if (!o.email || !url.startsWith('https://checkout.stripe.com/')) return false;
  const lines = o.lines.map((l) => `<li>${l.quantity} × ${esc(l.label)}</li>`).join('');
  await sendEmail(env, o.email, 'Ton panier t’attend',
    `<p>Tu as laissé des pièces dans ton panier :</p><ul>${lines}</ul>` +
    `<p>Total : <strong>${euros(o.total_cents)}</strong></p>` +
    `<p><a href="${url}">Finaliser ma commande</a></p><p>Le Clan</p>`);
  await db(env, `orders?id=eq.${o.id}`, { method: 'PATCH', headers: { prefer: 'return=minimal' }, body: JSON.stringify({ recovery_sent_at: new Date().toISOString() }) });
  return true;
}

const COLS = 'id,email,lines,total_cents,recovery_url';
const eligible = 'status=eq.abandoned&marketing_consent=is.true&recovery_sent_at=is.null&email=not.is.null&recovery_url=not.is.null';

/** Relance manuelle depuis le back-office. */
export async function relaunchAbandoned(env: Env, body: { ids?: string[] }) {
  const ids = (body.ids ?? []).filter((x) => /^[0-9a-f-]{36}$/i.test(x)).slice(0, 100);
  if (!ids.length) throw new Error('Aucun panier sélectionné');
  const since = new Date(Date.now() - MAX_AGE_MS).toISOString();
  const rows = await db<Abandoned[]>(env, `orders?id=in.(${ids.join(',')})&${eligible}&abandoned_at=gte.${since}&select=${COLS}`);
  let sent = 0;
  for (const o of rows) if (await send(env, o).catch((e) => (console.error('Relance :', e), false))) sent++;
  return { sent, skipped: ids.length - sent };
}

/** Tâche planifiée (toutes les heures) : relance automatique si elle est activée dans Paramètres > Général. */
export async function runAutoRecovery(env: Env) {
  if ((await getSettings(env)).autoRecovery !== 'on') return;
  const since = new Date(Date.now() - MAX_AGE_MS).toISOString();
  const rows = await db<Abandoned[]>(env, `orders?${eligible}&abandoned_at=gte.${since}&select=${COLS}&limit=50`);
  for (const o of rows) await send(env, o).catch((e) => console.error('Relance automatique :', e));
}
