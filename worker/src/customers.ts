// Notes et étiquettes sur les clients (table customer_profiles). Écriture uniquement via le Worker.
import type { Env } from './env';
import { db } from './services';
import { AdminError } from './admin';

export async function saveCustomerProfile(env: Env, body: Record<string, unknown>) {
  const email = String(body.email ?? '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 200) throw new AdminError('Email client invalide');
  const note = String(body.note ?? '').trim();
  if (note.length > 2000) throw new AdminError('La note est trop longue (2000 caractères maximum)');
  const rawTags = Array.isArray(body.tags) ? body.tags : [];
  const tags = [...new Set(rawTags.map((t) => String(t).trim().slice(0, 30)).filter(Boolean))].slice(0, 20);
  const row = { email, note, tags, updated_at: new Date().toISOString() };
  await db(env, 'customer_profiles?on_conflict=email', { method: 'POST', headers: { prefer: 'resolution=merge-duplicates,return=representation' }, body: JSON.stringify(row) });
  return row;
}
