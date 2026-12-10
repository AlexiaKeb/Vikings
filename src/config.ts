// Réglages de la marque. Le nom est un choix provisoire : à confirmer (voir le risque de marque INPI).
// Adresse du Worker, nettoyée : https:// ajouté s'il manque, pas de « / » ni de chemin à la fin.
const rawApi = String(import.meta.env.PUBLIC_API_URL ?? '').trim();
const API_URL = rawApi
  ? new URL(/^https?:\/\//.test(rawApi) ? rawApi : `https://${rawApi}`).origin
  : 'https://boutique-clan-api.vikings-94c.workers.dev';

export const BRAND = {
  name: 'Viking Avenue',
  promise: 'Porte ton clan.',
  community: '160 000 membres dans le clan',
  // URL du Worker (paiement, liste d'attente, back-office). Pour un Worker local : PUBLIC_API_URL=http://localhost:8787
  apiUrl: API_URL,
  // Identifiant du pixel Meta (public, pas un secret).
  metaPixelId: import.meta.env.PUBLIC_META_PIXEL_ID ?? '',
  // Supabase côté navigateur (back-office) : URL et clé publique « anon », protégées par les règles RLS.
  supabaseUrl: import.meta.env.PUBLIC_SUPABASE_URL ?? '',
  supabaseAnonKey: import.meta.env.PUBLIC_SUPABASE_ANON_KEY ?? '',
};
