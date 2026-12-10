// Synchronisation du statut des commandes depuis Printful (webhook + bouton du back-office).
import type { Env } from './env';
import { db, sendEmail } from './services';
import { pf } from './printful';

interface Row { id: string; email: string | null; status: string; gelato_order_id: string | null; tracking_url: string | null; printful_status: string | null }

/** Statut Printful → statut de la boutique. null = on ne change pas le statut de la boutique. */
function mapStatus(pfStatus: string, current: string): string | null {
  switch (pfStatus) {
    case 'inprocess': case 'pending': case 'partial': return ['paid', 'paid_manual', 'in_production'].includes(current) ? 'in_production' : null;
    case 'fulfilled': return current === 'refunded' || current === 'cancelled' ? null : 'shipped';
    case 'canceled': case 'cancelled': return ['refunded', 'shipped'].includes(current) ? null : 'cancelled';
    default: return null; // draft, onhold, failed… : on garde le statut, on affiche seulement celui de Printful
  }
}

async function trackingFor(env: Env, printfulId: string): Promise<string | null> {
  try {
    const r = await pf<{ data?: { tracking_url?: string }[] }>(env, `/v2/orders/${printfulId}/shipments`);
    return r.data?.find((s) => s.tracking_url)?.tracking_url ?? null;
  } catch { return null; }
}

/** Interroge Printful pour une commande, met à jour la base, prévient la cliente à l'expédition (une seule fois). */
export async function refreshOrder(env: Env, o: Row, hintTracking?: string | null): Promise<{ changed: boolean; status: string; printful: string }> {
  if (!o.gelato_order_id) return { changed: false, status: o.status, printful: o.printful_status ?? '' };
  const res = await pf<{ data?: { status?: string }; status?: string }>(env, `/v2/orders/${o.gelato_order_id}`);
  const pfStatus = String(res.data?.status ?? res.status ?? '').toLowerCase();
  const next = mapStatus(pfStatus, o.status);
  const patch: Record<string, unknown> = { printful_status: pfStatus || null, printful_synced_at: new Date().toISOString() };
  let tracking = o.tracking_url ?? hintTracking ?? null;
  if (next) patch.status = next;
  if ((next === 'shipped' || o.status === 'shipped') && !tracking) tracking = await trackingFor(env, o.gelato_order_id);
  if (tracking && tracking !== o.tracking_url) patch.tracking_url = tracking;
  await db(env, `orders?id=eq.${o.id}`, { method: 'PATCH', headers: { prefer: 'return=minimal' }, body: JSON.stringify(patch) });
  if (next === 'shipped' && o.status !== 'shipped' && o.email) {
    await sendEmail(env, o.email, 'Ta pièce est en route',
      `<p>Ta commande a quitté l’atelier.</p>${tracking ? `<p><a href="${tracking}">Suivre mon colis</a></p>` : ''}<p>Le Clan</p>`).catch(() => undefined);
  }
  return { changed: Boolean(next && next !== o.status) || pfStatus !== (o.printful_status ?? ''), status: next ?? o.status, printful: pfStatus };
}

const COLS = 'id,email,status,gelato_order_id,tracking_url,printful_status';
const BATCH = 10; // Printful + base + email : on reste sous la limite de sous-requêtes du Worker

/** Bouton « Synchroniser » : met à jour les commandes envoyées chez Printful qui ne sont pas terminées. */
export async function syncOrders(env: Env) {
  const rows = await db<Row[]>(env, `orders?gelato_order_id=not.is.null&status=in.(paid,paid_manual,in_production,shipped)&select=${COLS}&order=created_at.desc&limit=200`);
  // On traite d'abord les commandes en cours, puis celles dont le suivi manque.
  const todo = rows.filter((r) => r.status !== 'shipped' || !r.tracking_url).slice(0, BATCH);
  let changed = 0; const problems: string[] = [];
  for (const r of todo) {
    try { if ((await refreshOrder(env, r)).changed) changed++; } catch (e) { problems.push(e instanceof Error ? e.message.slice(0, 120) : 'erreur'); }
  }
  return { checked: todo.length, changed, remaining: Math.max(0, rows.filter((r) => r.status !== 'shipped' || !r.tracking_url).length - todo.length), problems };
}

/** Appelé par le webhook Printful : retrouve la commande par son external_id (= session Stripe) et la rafraîchit. */
export async function syncOrderByReference(env: Env, reference: string, hintTracking?: string | null) {
  const [o] = await db<Row[]>(env, `orders?stripe_session_id=eq.${encodeURIComponent(reference)}&select=${COLS}`);
  if (!o) return null;
  return refreshOrder(env, o, hintTracking);
}
