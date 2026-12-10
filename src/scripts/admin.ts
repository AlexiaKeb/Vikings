// Outils du back-office : session Supabase, appels au Worker, mise en forme.
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { isDemo, fakeSupabase, demoApi } from './demo';

const cfg = document.getElementById('admin-config')?.dataset ?? {};
export const API = cfg.api ?? '';
let client: SupabaseClient | null = null;

export function supabase() {
  if (isDemo()) return fakeSupabase as unknown as SupabaseClient; // mode démo : données fictives, aucun appel réseau
  if (!client) {
    if (!cfg.supabaseUrl || !cfg.supabaseKey) throw new Error('Supabase n’est pas configuré (PUBLIC_SUPABASE_URL et PUBLIC_SUPABASE_ANON_KEY).');
    client = createClient(cfg.supabaseUrl, cfg.supabaseKey);
  }
  return client;
}

async function realSession() {
  const { data } = await supabase().auth.getSession();
  return data.session!;
}

/** Renvoie la session ou redirige vers la page de connexion. */
export async function requireSession() {
  if (isDemo()) return { access_token: 'demo' } as Awaited<ReturnType<typeof realSession>>;
  const { data } = await supabase().auth.getSession();
  if (!data.session) {
    location.href = '/admin/connexion';
    throw new Error('Non connecté');
  }
  return data.session;
}

/** Appel à une action d'administration du Worker, avec le jeton de connexion. */
export async function adminApi<T>(path: string, body?: unknown): Promise<T> {
  if (isDemo()) return demoApi<T>(path, body);
  const session = await requireSession();
  const res = await fetch(`${API}/api/admin${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { authorization: `Bearer ${session.access_token}`, 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error ?? `Erreur ${res.status}`);
  return data as T;
}

export const euros = (cents: number) => (cents / 100).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' });
export const shortDate = (iso: string) => new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** Crée un élément avec du texte (jamais d'HTML venant des données). */
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> & { style?: string } = {}, ...children: (Node | string)[]) {
  const node = document.createElement(tag);
  const { style, ...rest } = props as { style?: string };
  Object.assign(node, rest);
  if (style) node.style.cssText = style;
  node.append(...children);
  return node;
}

export const STATUS: Record<string, [string, string]> = {
  pending: ['Paiement en cours', 'grey'],
  abandoned: ['Panier abandonné', 'amber'],
  draft: ['Brouillon', 'grey'],
  paid: ['Payée', 'blue'],
  paid_manual: ['À préparer', 'amber'],
  in_production: ['En production', 'blue'],
  shipped: ['Expédiée', 'green'],
  refunded: ['Remboursée', 'grey'],
  cancelled: ['Annulée', 'grey'],
};

export function pill(status: string) {
  const [label, tone] = STATUS[status] ?? [status, 'grey'];
  return el('span', { className: `pill ${tone}`, textContent: label });
}

export function showError(container: HTMLElement, e: unknown) {
  container.replaceChildren(el('p', { className: 'alert red', textContent: e instanceof Error ? e.message : 'Erreur inattendue' }));
}
