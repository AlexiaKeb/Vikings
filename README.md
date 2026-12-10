# Boutique du Clan

Site e-commerce sur mesure (Astro + Cloudflare + Stripe + Printful + Supabase + Brevo), sans abonnement
mensuel. Instructions pour Claude Code : `CLAUDE.md`. Feuille de route : `ROADMAP.md`.

## Démarrer en local

```bash
npm install
npm test          # tests des runes et des prix
npm run dev       # site sur http://localhost:4321
```

Pages publiques : accueil, collections, fiches produit, panier, générateurs (`/runes`, `/bouclier`,
`/nom-viking`, `/arbre`) avec le bloc de suggestions et le Pack Création, `/liste-attente`, pages légales (à rédiger).

Back-office : `/admin` (tableau de bord), `/admin/commandes`, `/admin/produits` (marges),
`/admin/creations`, `/admin/clients`, `/admin/reductions`. Connexion par lien email (`/admin/connexion`).

## Brancher les services (une fois)

1. **Supabase** : créer un projet, coller `supabase/schema.sql` dans l'éditeur SQL. Récupérer l'URL du
   projet et la clé `service_role`.
2. **Stripe** : créer le compte, récupérer la clé secrète (commencer en mode test). Activer Apple Pay,
   Google Pay et le paiement en plusieurs fois dans le tableau de bord. Créer un webhook vers
   `https://<worker>/api/webhooks/stripe` sur les événements `checkout.session.completed` (commande payée) et `checkout.session.expired` (panier abandonné).
3. **Printful** : créer une clé API privée et une boutique « Manual order / API ». Secrets du Worker :
   `PRINTFUL_API_TOKEN`, `PRINTFUL_WEBHOOK_TOKEN` (chaîne aléatoire). Puis, dans le back-office,
   Applications → « Déclarer le suivi d'expédition ». Les commandes sont créées en brouillon chez Printful ;
   ajouter le secret `PRINTFUL_AUTO_CONFIRM` = `on` pour les confirmer (et les payer) automatiquement.
   Les numéros de modèles sont dans `worker/src/printful.ts`.
4. **Fichiers d'impression** (bucket Cloudflare R2 public) :
   - designs du catalogue : `<design>/<couleur>.png` (ex. `le-drakkar/noir.png`) ;
   - créations des générateurs : `creations/<id>.png` ;
   - prénoms saisis sur la fiche produit : `perso/<commande>-<ligne>.png`.
   Les commandes personnalisées attendent dans le back-office (« À préparer ») : dépose le fichier au chemin
   indiqué, puis clique « Envoyer en production ».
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
npx wrangler secret put PAGES_DEPLOY_HOOK   # URL du hook de déploiement Cloudflare Pages (bouton « Publier » du back-office)
# puis renseigner les [vars] de wrangler.toml (SITE_URL, SUPABASE_URL…)
npx wrangler deploy
```

## Ouvrir le back-office (une fois)

1. Supabase › Authentication › Users : créer ton utilisateur avec ton email.
2. Éditeur SQL : `insert into admins (user_id) select id from auth.users where email = 'TON_EMAIL';`
3. Supabase › Authentication › URL Configuration : ajouter `https://<ton-domaine>/admin` aux URL de redirection.
4. Va sur `/admin/connexion`, entre ton email, clique le lien reçu.

Sans ligne dans la table `admins`, personne ne lit les commandes, même connecté (règles RLS + vérification côté Worker).

## Déployer le site

Cloudflare (Workers & Pages) → connecter le dépôt → build `npm run build`, déploiement `npx wrangler deploy`
(le fichier `wrangler.jsonc` à la racine envoie le dossier `dist`). Variable de build : `NODE_VERSION` = `22`.
Variables d'environnement : `PUBLIC_API_URL` (URL du Worker), `PUBLIC_SUPABASE_URL` et
`PUBLIC_SUPABASE_ANON_KEY` (clé publique « anon », jamais la clé service), `PUBLIC_META_PIXEL_ID`.

## Avant la mise en ligne

- Relire la table des runes (`shared/runes.ts`) avec une source sérieuse.
- Faire rédiger et valider CGV, mentions légales, retours.
- 10 commandes en mode test Stripe, puis 2 vraies commandes livrées.


## Créations des clients : fichiers d'impression et aperçus Printful

- Quand un client ajoute une création au panier, le navigateur dessine 3 fichiers PNG (`src/scripts/printart.ts`) : `dark` (encre foncée, pièces claires, mug, tote), `light` (encre claire, pièces foncées) et `poster` (fond de couleur, affiche et toile). Ils sont déposés dans le bucket Supabase public `creations` (`{id}/dark.png`, `light.png`, `poster.png`) par `POST /api/creations/art`.
- La commande Printful utilise ces fichiers (`worker/src/creations.ts`, `artVariantFor`), plus de dossier R2 à remplir à la main pour les créations des générateurs.
- Le bouton « Voir sur la vraie pièce » appelle `POST /api/creations/preview` : le Worker fait fabriquer l'aperçu par Printful (20 à 30 s), le range dans `creations/previews/` et le garde dans `creation_previews`. Limites : 8 aperçus par création, 80 par heure au total.
- Reste hors de ce circuit : le prénom saisi directement sur la fiche d'un design du catalogue (`perso/…png`).
