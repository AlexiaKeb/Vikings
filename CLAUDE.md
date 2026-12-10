# Boutique du Clan — instructions pour Claude Code

Boutique de vêtements et produits viking en print-on-demand (Printful), construite sur mesure
pour remplacer Shopify sans abonnement mensuel. Lire ce fichier avant toute modification.

## Stack

| Brique | Outil | Dossier |
|---|---|---|
| Site (pages statiques, SEO) | Astro, déployé sur Cloudflare Pages | `src/` |
| Logique partagée site + serveur (catalogue, prix, runes) | TypeScript pur, sans dépendance | `shared/` |
| Fonctions serveur (paiement, commandes, emails, Meta) | Cloudflare Worker | `worker/` |
| Base de données et connexion admin | Supabase (Postgres + RLS) | `supabase/` |
| Paiement | Stripe Checkout (page hébergée) | appelé par le Worker |
| Production et envoi | API Printful (aperçus et production) | appelée par le Worker |
| Emails | Brevo | appelé par le Worker |

## Règles de prix (ne jamais changer sans validation d'Alexia)

- Prix TTC, TVA française 20 % incluse. Les marges se calculent sur le HT.
- T-shirt 39,90 € · Sweat à capuche 69,90 € · Sweat col rond 59,90 €
- Pack 2 t-shirts 69,90 € · Kit du Clan (sweat à capuche + t-shirt) 94,90 €
- Personnalisation : +5 € par vêtement (pas de supplément sur les objets)
- Mug 24,90 € · Affiche 29,90 € · Tote bag 29,90 € · Toile 59,90 € (prix de départ, à valider avec les coûts Printful)
- Pack Création : -15 % dès 2 pièces de la même création personnalisée (hors packs déjà remisés)
- Livraison : 4,90 € sous 69 € de panier, offerte à partir de 69 €.
- Pas de remise de plus de 20 % : le Worker refuse tout code promo au-delà.
- Source unique : `shared/catalog.ts` et `shared/pricing.ts`. Le Worker recalcule TOUJOURS les prix
  côté serveur à partir de ces fichiers ; il ne fait jamais confiance au prix envoyé par le navigateur.

## Charte d'iconographie (s'applique aux designs ET aux générateurs)

- Interdits : rune Othala avec ailes ou « pieds », Wolfsangel, soleil noir (Sonnenrad), tout chiffre
  ou slogan identitaire.
- Interdits : noms, visuels et personnages de séries, films, jeux vidéo, comics.
- Runes : la table de translittération de `shared/runes.ts` doit être relue par une source sérieuse
  avant la mise en ligne. Toute modification de la table passe par les tests (`npm test`).

## Back-office

- Pages `/admin/*`, mise en page `src/layouts/Admin.astro`, style clair (différent du site public).
- Lecture : Supabase côté navigateur, clé anon + RLS (table `admins`).
- Actions (production, remboursement, codes promo, relances) : routes `/api/admin/*` du Worker, qui vérifient
  le jeton de connexion ET la table `admins`. Jamais d'action sensible directement depuis le navigateur.
- Les données affichées passent par `el()` (texte uniquement) : jamais d'`innerHTML` avec des données clients.

## Ton et rédaction

- Tutoiement partout. Phrases courtes. Vocabulaire de marque : clan, guerrier, lignée, saga.
- Jamais « produit » ou « article » dans les textes visibles : on dit « pièce ».
- Aucune affirmation sans preuve (grammage, avis, photo).
- Langue du site : français.

## Sécurité (non négociable)

1. Les clés secrètes (Stripe, Printful, Meta, Brevo, Supabase service role) vivent uniquement dans les
   secrets du Worker (`wrangler secret put ...`). Jamais dans `src/`, jamais dans git.
2. Le webhook Stripe vérifie la signature (`Stripe-Signature`) avant toute action.
3. Les prix sont recalculés côté serveur (voir plus haut).
4. RLS activé sur toutes les tables Supabase. Le site public n'utilise que la clé `anon`.
5. Les commandes Printful sont idempotentes : `external_id` = identifiant de session Stripe.

## Méthode de travail

- Une fonctionnalité par session. Tester réellement avant de passer à la suivante.
- Feuille de route : voir `ROADMAP.md` (lots 1, 2, 3).
- Commandes utiles : `npm run dev` (site local), `npm run build`, `npm test` (tests runes et prix),
  `cd worker && npx wrangler dev` (Worker local).
