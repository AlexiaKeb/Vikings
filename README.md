# Boutique du Clan

Site e-commerce sur mesure (Astro + Cloudflare + Stripe + Gelato + Supabase + Brevo), sans abonnement
mensuel. Instructions pour Claude Code : `CLAUDE.md`. Feuille de route : `ROADMAP.md`.

## Démarrer en local

```bash
npm install
npm test          # tests des runes et des prix
npm run dev       # site sur http://localhost:4321
```

Pages : accueil, collections, fiches produit, panier, `/runes` (générateur), `/liste-attente`,
pages légales (à rédiger).

## Brancher les services (une fois)

1. **Supabase** : créer un projet, coller `supabase/schema.sql` dans l'éditeur SQL. Récupérer l'URL du
   projet et la clé `service_role`.
2. **Stripe** : créer le compte, récupérer la clé secrète (commencer en mode test). Activer Apple Pay,
   Google Pay et le paiement en plusieurs fois dans le tableau de bord. Créer un webhook vers
   `https://<worker>/api/webhooks/stripe` sur l'événement `checkout.session.completed`.
3. **Gelato** : créer une clé API. Renseigner les vrais `productUid` dans `shared/catalog.ts`
   (fonction `gelatoUid`). Déclarer le webhook `https://<worker>/api/webhooks/gelato?token=<jeton>`.
   Vérifier le format exact des notifications d'expédition dans la documentation Gelato.
4. **Fichiers d'impression** : un PNG par design et par couleur, dans un bucket Cloudflare R2 public,
   au chemin `<design>/<couleur>.png` (ex. `le-drakkar/noir.png`).
5. **Brevo** : créer la liste « Clan », la clé API, et valider l'adresse d'envoi.
6. **Meta** : identifiant du pixel et jeton de l'API de conversion (Gestionnaire d'événements).

## Déployer le Worker

```bash
cd worker
npx wrangler login
npx wrangler secret put STRIPE_SECRET_KEY
npx wrangler secret put STRIPE_WEBHOOK_SECRET
npx wrangler secret put GELATO_API_KEY
npx wrangler secret put GELATO_WEBHOOK_TOKEN
npx wrangler secret put META_CAPI_TOKEN
npx wrangler secret put BREVO_API_KEY
npx wrangler secret put SUPABASE_SERVICE_KEY
# puis renseigner les [vars] de wrangler.toml (SITE_URL, SUPABASE_URL…)
npx wrangler deploy
```

## Déployer le site

Cloudflare Pages → connecter le dépôt → commande `npm run build`, dossier `dist`.
Variable d'environnement : `PUBLIC_API_URL` = URL du Worker.

## Avant la mise en ligne

- Relire la table des runes (`shared/runes.ts`) avec une source sérieuse.
- Faire rédiger et valider CGV, mentions légales, retours.
- 10 commandes en mode test Stripe, puis 2 vraies commandes livrées.
