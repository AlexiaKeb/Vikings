// Variables du Worker. Les secrets se posent avec `npx wrangler secret put NOM`.
export interface Env {
  SITE_URL: string; // ex. https://exemple-boutique.fr (CORS + URLs de retour Stripe)
  PRINT_FILES_BASE_URL: string; // URL publique des fichiers d'impression (bucket R2)
  BREVO_LIST_ID: string; // liste « Clan » dans Brevo
  BREVO_SENDER_EMAIL: string;
  META_PIXEL_ID: string;
  SUPABASE_URL: string;
  // Secrets
  STRIPE_SECRET_KEY: string;
  STRIPE_WEBHOOK_SECRET: string;
  PRINTFUL_WEBHOOK_TOKEN?: string; // jeton aléatoire ajouté à l'URL du webhook Printful
  PRINTFUL_AUTO_CONFIRM?: string; // « on » : les commandes sont confirmées (et facturées) automatiquement chez Printful
  META_CAPI_TOKEN: string;
  BREVO_API_KEY: string;
  SUPABASE_SERVICE_KEY: string;
  PRINTFUL_STORE_ID?: string; // facultatif : sinon retrouvé automatiquement
  PRINTFUL_API_TOKEN?: string; // aperçus produit (générateur de mockups Printful), jamais la production
  ANTHROPIC_API_KEY?: string; // facultatif : rédaction des fiches produit par IA (bouton « Écrire avec l'IA »)
  PAGES_DEPLOY_HOOK?: string; // URL du hook de déploiement Cloudflare Pages (bouton « Publier »)
}
