// État des services branchés à la boutique. On ne renvoie JAMAIS une clé : seulement « présente » ou « absente ».
import type { Env } from './env';

export interface Integration { id: string; name: string; role: string; configured: boolean; missing: string[]; check?: { ok: boolean; detail: string } }

const present = (v: unknown) => typeof v === 'string' && v.trim().length > 0 && !v.startsWith('TODO');

async function checkPrintful(env: Env): Promise<{ ok: boolean; detail: string }> {
  try {
    const res = await fetch('https://api.printful.com/v2/catalog-products?limit=1', { headers: { authorization: `Bearer ${env.PRINTFUL_API_TOKEN}` } });
    if (res.ok) return { ok: true, detail: 'Connexion à Printful réussie.' };
    if (res.status === 401 || res.status === 403) return { ok: false, detail: `Printful refuse la clé (erreur ${res.status}). Vérifie qu’elle est complète et qu’elle a bien les accès au catalogue.` };
    return { ok: false, detail: `Printful a répondu avec l’erreur ${res.status}.` };
  } catch {
    return { ok: false, detail: 'Impossible de joindre Printful pour le moment.' };
  }
}

export async function getIntegrations(env: Env): Promise<Integration[]> {
  const def = (id: string, name: string, role: string, vars: Record<string, unknown>) => {
    const missing = Object.entries(vars).filter(([, v]) => !present(v)).map(([k]) => k);
    return { id, name, role, configured: missing.length === 0, missing } as Integration;
  };
  const list: Integration[] = [
    def('stripe', 'Stripe', 'Paiement par carte', { STRIPE_SECRET_KEY: env.STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET: env.STRIPE_WEBHOOK_SECRET }),
    def('printful', 'Printful', 'Production, envoi et aperçus produit', { PRINTFUL_API_TOKEN: env.PRINTFUL_API_TOKEN }),
    def('printful-suivi', 'Suivi d’expédition', 'Email de suivi envoyé quand Printful expédie', { PRINTFUL_WEBHOOK_TOKEN: env.PRINTFUL_WEBHOOK_TOKEN }),
    def('brevo', 'Brevo', 'Emails de commande et relances', { BREVO_API_KEY: env.BREVO_API_KEY }),
    def('meta', 'Meta', 'Pixel et API de conversions', { META_CAPI_TOKEN: env.META_CAPI_TOKEN, META_PIXEL_ID: env.META_PIXEL_ID }),
    def('supabase', 'Supabase', 'Base de données et connexion', { SUPABASE_SERVICE_KEY: env.SUPABASE_SERVICE_KEY }),
    def('deploy', 'Bouton « Publier »', 'Republier le site depuis le back-office', { PAGES_DEPLOY_HOOK: env.PAGES_DEPLOY_HOOK }),
  ];
  const printful = list.find((i) => i.id === 'printful')!;
  if (printful.configured) printful.check = await checkPrintful(env);
  return list;
}

/** Recherche dans le catalogue Printful (identifiants des modèles), pour brancher les aperçus sans deviner. */
export async function searchPrintfulCatalog(env: Env, query: string) {
  if (!present(env.PRINTFUL_API_TOKEN)) throw new Error('Clé Printful absente');
  const q = query.trim().toLowerCase().slice(0, 40);
  const found: { id: number; name: string; type?: string }[] = [];
  for (let offset = 0; offset < 600 && found.length < 30; offset += 100) {
    const res = await fetch(`https://api.printful.com/v2/catalog-products?limit=100&offset=${offset}`, { headers: { authorization: `Bearer ${env.PRINTFUL_API_TOKEN}` } });
    if (!res.ok) throw new Error(`Printful : erreur ${res.status}`);
    const page = (await res.json()) as { data?: { id: number; name: string; type?: string }[] };
    const items = page.data ?? [];
    for (const p of items) if (!q || p.name.toLowerCase().includes(q)) found.push({ id: p.id, name: p.name, type: p.type });
    if (items.length < 100) break;
  }
  return found.slice(0, 30);
}
