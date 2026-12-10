// Appels aux services externes : Supabase, Meta (API de conversion), Brevo.
import type { Env } from './env';
import { SUPPORTS, getPack, type SupportId } from '../../shared/catalog';
import type { PricedLine } from '../../shared/pricing';

// ---------- Supabase (clé service : réservée au Worker) ----------
export async function db<T = unknown>(env: Env, path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${env.SUPABASE_URL}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: env.SUPABASE_SERVICE_KEY,
      authorization: `Bearer ${env.SUPABASE_SERVICE_KEY}`,
      'content-type': 'application/json',
      prefer: 'return=representation',
      ...init.headers,
    },
  });
  if (!res.ok) throw new Error(`Supabase ${path} : ${res.status} ${await res.text()}`);
  const text = res.status === 204 ? '' : await res.text();
  return (text ? JSON.parse(text) : null) as T;
}

// ---------- Fichiers d'impression ----------
/**
 * Chemin du fichier d'impression dans le bucket R2 :
 * - design du catalogue : <design>/<couleur>.png (ex. le-drakkar/noir.png)
 * - création d'un générateur : creations/<id>.png
 * - prénom saisi sur la fiche produit : perso/<commande>-<ligne>.png
 * Les fichiers personnalisés sont déposés avant de cliquer « Envoyer en production » dans le back-office.
 */
export function printFilePath(orderId: string, index: number, l: { design: string; creation?: string; personalization?: string }, colorSlug: string) {
  if (l.creation) return `creations/${l.creation}.png`;
  if (l.personalization) return `perso/${orderId}-${index}.png`;
  return `${l.design}/${colorSlug}.png`;
}
export interface Address {
  name: string; line1: string; line2?: string | null; city: string; postalCode: string; country: string;
  email: string; phone?: string | null;
}

// ---------- Meta, API de conversion ----------
const sha256 = async (v: string) =>
  [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(v.trim().toLowerCase())))]
    .map((b) => b.toString(16).padStart(2, '0')).join('');

export async function sendMetaPurchase(env: Env, eventId: string, valueCents: number, to: Address) {
  if (!env.META_PIXEL_ID || !env.META_CAPI_TOKEN) return;
  const [fn, ...ln] = to.name.split(/\s+/);
  const user_data: Record<string, string[]> = {
    em: [await sha256(to.email)],
    fn: [await sha256(fn)],
    ln: [await sha256(ln.join(' '))],
    ct: [await sha256(to.city.replace(/\s+/g, ''))],
    zp: [await sha256(to.postalCode)],
    country: [await sha256(to.country)],
  };
  if (to.phone) user_data.ph = [await sha256(to.phone.replace(/\D/g, ''))];
  // Même event_id que le pixel côté site : Meta dédoublonne les deux événements.
  await fetch(`https://graph.facebook.com/v21.0/${env.META_PIXEL_ID}/events?access_token=${env.META_CAPI_TOKEN}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      data: [{
        event_name: 'Purchase', event_time: Math.floor(Date.now() / 1000), event_id: eventId,
        action_source: 'website', event_source_url: `${env.SITE_URL}/merci`, user_data,
        custom_data: { currency: 'EUR', value: valueCents / 100 },
      }],
    }),
  });
}

// ---------- Brevo ----------
async function brevo(env: Env, path: string, body: unknown) {
  const res = await fetch(`https://api.brevo.com/v3/${path}`, {
    method: 'POST',
    headers: { 'api-key': env.BREVO_API_KEY, 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok && res.status !== 204) throw new Error(`Brevo ${path} : ${res.status} ${await res.text()}`);
}

export const addContact = (env: Env, email: string, firstName: string | undefined, source: string) =>
  brevo(env, 'contacts', {
    email, updateEnabled: true, listIds: [Number(env.BREVO_LIST_ID)],
    attributes: { PRENOM: firstName ?? '', SOURCE: source },
  });

export async function sendEmail(env: Env, to: string, subject: string, html: string) {
  // Nom d'expéditeur modifiable dans Paramètres ; en cas d'échec de lecture, valeur par défaut.
  const name = await db<{ data: { senderName?: string } }[]>(env, 'store_settings?id=eq.1&select=data')
    .then((r) => r[0]?.data?.senderName).catch(() => undefined);
  return brevo(env, 'smtp/email', {
    sender: { email: env.BREVO_SENDER_EMAIL, name: name || 'Le Clan' },
    to: [{ email: to }], subject, htmlContent: html,
  });
}
