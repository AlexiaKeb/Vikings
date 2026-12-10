// Réglages de la boutique, enregistrés dans Supabase (table store_settings, une seule ligne).
import type { Env } from './env';
import { db } from './services';
import { AdminError } from './admin';

// Liste blanche : [clé, longueur max]. Tout le reste est ignoré.
const FIELDS: [string, number][] = [
  ['storeName', 80], ['contactEmail', 120], ['senderName', 60], ['phone', 30],
  ['legalName', 120], ['address', 250], ['siret', 20], ['vatNumber', 20], ['instagram', 120], ['autoRecovery', 3],
];

export type Settings = Partial<Record<(typeof FIELDS)[number][0], string>>;

export async function getSettings(env: Env): Promise<Settings> {
  const [row] = await db<{ data: Settings }[]>(env, 'store_settings?id=eq.1&select=data');
  return row?.data ?? {};
}

export async function saveSettings(env: Env, body: Record<string, unknown>): Promise<Settings> {
  const data: Settings = {};
  for (const [key, max] of FIELDS) {
    if (!(key in body)) continue;
    const v = String(body[key] ?? '').trim();
    if (v.length > max) throw new AdminError(`« ${key} » est trop long (${max} caractères maximum)`);
    if (/[\u0000-\u001f]/.test(v.replace(/\n/g, ''))) throw new AdminError(`« ${key} » contient des caractères interdits`);
    data[key as keyof Settings] = v;
  }
  if (data.autoRecovery && !['on', 'off'].includes(data.autoRecovery)) throw new AdminError('Valeur de relance automatique inconnue');
  if (data.contactEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.contactEmail)) throw new AdminError('Email de contact invalide');
  const current = await getSettings(env);
  const merged = { ...current, ...data };
  await db(env, 'store_settings?id=eq.1', { method: 'PATCH', body: JSON.stringify({ data: merged, updated_at: new Date().toISOString() }) });
  return merged;
}
