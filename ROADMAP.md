# Feuille de route du site

## Lot 1 — la boutique qui vend (10 décembre → 10 janvier)

- [x] Squelette Astro, CLAUDE.md, catalogue partagé, règles de prix
- [x] Pages : accueil, collections, fiche produit, panier, liste d'attente, pages légales (à rédiger)
- [x] Générateur de prénom en runes (aimant à emails)
- [x] Worker : création de session Stripe Checkout avec prix recalculés et frais de port
- [x] Worker : webhook Stripe signé → commande Gelato → événement Meta → email Brevo
- [x] Schéma Supabase (produits, commandes, clients, liste d'attente, avis) avec RLS
- [ ] Renseigner les vrais `productUid` Gelato et les URL des fichiers d'impression
- [ ] Photos réelles des échantillons
- [ ] Rédaction et validation juridique : CGV, mentions légales, retours, livraison
- [ ] Relance des paniers abandonnés (sessions Stripe expirées → email)
- [ ] Personnalisation en runes sur la fiche produit (aperçu + fichier d'impression dans R2)
- [ ] Pixel Meta côté site + flux catalogue
- [ ] Back-office simple : liste des commandes et statuts
- [ ] Recette : 10 commandes en mode test Stripe, 2 vraies commandes

## Lot 2 — 16 janvier → 28 février

Avis avec photos · remboursements depuis le back-office · comptes clients · cartes cadeaux ·
recherche et filtres · offre après achat · statistiques.

## Lot 3 — à partir de mars

Fidélité · parrainage · international.
