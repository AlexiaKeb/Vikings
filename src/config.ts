// Réglages de la marque. Le nom est un choix provisoire : à confirmer (voir le risque de marque INPI).
export const BRAND = {
  name: 'Viking Avenue',
  promise: 'Porte ton clan.',
  community: '160 000 membres dans le clan',
  // URL du Worker (paiement, liste d'attente). En local : http://localhost:8787
  apiUrl: import.meta.env.PUBLIC_API_URL ?? 'http://localhost:8787',
  // Identifiant du pixel Meta (public, pas un secret).
  metaPixelId: import.meta.env.PUBLIC_META_PIXEL_ID ?? '',
};
