# Feuille de route du site

## Lot 1 — la boutique qui vend (10 décembre → 10 janvier)

- [x] Squelette Astro, CLAUDE.md, catalogue partagé, règles de prix
- [x] Pages : accueil, collections, fiche produit, panier, liste d'attente, pages légales (à rédiger)
- [x] Générateur de prénom en runes (aimant à emails)
- [x] Worker : création de session Stripe Checkout avec prix recalculés et frais de port
- [x] Worker : webhook Stripe signé → commande Printful → événement Meta → email Brevo
- [x] Schéma Supabase (produits, commandes, clients, liste d'attente, avis) avec RLS
- [ ] Renseigner les numéros de modèles Printful et les URL des fichiers d'impression
- [ ] Photos réelles des échantillons
- [ ] Rédaction et validation juridique : CGV, mentions légales, retours, livraison
- [x] Paniers abandonnés : sessions Stripe expirées → page du back-office, relance par email (manuelle ou automatique, avec accord marketing)
- [x] Personnalisation en runes sur la fiche produit (aperçu)
- [x] Style nordique moderne (nuit, os, braise, or ; coins taillés ; bandeau de runes)
- [x] Supports mug, toile, affiche, tote bag ; Pack Création -15 % dès 2 pièces
- [x] Générateurs bouclier, nom viking, arbre du clan + bloc de suggestions + enregistrement des créations
- [x] Back-office : tableau de bord, commandes (production, remboursement), marges, créations (relance), clients, codes promo
- [ ] Génération automatique des fichiers d'impression personnalisés (aujourd'hui : dépôt manuel dans R2)
- [x] Crée ton clan (/clan) : parcours en 5 étapes, moteur de composition unique (aperçu = fichier d’impression), contrôle qualité ; illustrations à fournir en haute définition (voir src/clan/LISEZ-MOI.md)
- [x] Back-office : page Analyses (période libre, comparaison, par pièce, nouveaux/fidèles, pays, export CSV)
- [x] Back-office : habillage et menu façon Shopify, page Paramètres (lecture seule)
- [x] Réglages Général modifiables (table store_settings, route /api/admin/settings)
- [x] Produits façon Shopify : liste, fiche (titre, description, statut, tags, ordre), bouton Publier (hook Cloudflare Pages)
- [ ] Back-office façon Shopify : paniers abandonnés, brouillons, collections, cartes cadeaux, réglages livraison/taxes
- [x] Mode démo du back-office (/admin/demo) : données fictives, simulation de commandes en direct
- [x] Brouillons de commande : création à la main, lien de paiement Stripe, paiement hors ligne
- [ ] Brancher les dépenses Meta au tableau de bord (MER)
- [ ] Pixel Meta côté site + flux catalogue
- [ ] Recette : 10 commandes en mode test Stripe, 2 vraies commandes

## Lot 2 — 16 janvier → 28 février

Avis avec photos · comptes clients · cartes cadeaux · recherche et filtres · offre après achat.

## Lot 3 — à partir de mars

Fidélité · parrainage · international.
