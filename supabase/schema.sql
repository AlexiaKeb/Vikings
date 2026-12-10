-- Schéma de la boutique. À coller dans l'éditeur SQL de Supabase.
-- RLS activé partout : le site public n'a AUCUN accès direct. Seul le Worker (clé service) écrit.

create extension if not exists pgcrypto;

create type order_status as enum ('pending', 'paid', 'paid_manual', 'in_production', 'shipped', 'refunded', 'cancelled');

create table orders (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  status order_status not null default 'pending',
  stripe_session_id text unique,
  payment_intent text,
  gelato_order_id text,
  email text,
  shipping_address jsonb,
  lines jsonb not null,                -- lignes avec prix recalculés côté serveur
  subtotal_cents int not null,
  shipping_cents int not null,
  total_cents int not null,
  paid_total_cents int,                -- montant réellement payé (codes promo inclus)
  tracking_url text
);
create index orders_email_idx on orders (email);
create index orders_status_idx on orders (status, created_at desc);

create table waitlist (
  email text primary key,
  first_name text,
  source text not null default 'site',
  created_at timestamptz not null default now()
);

-- Créations des générateurs (prénom en runes, bouclier, nom viking, arbre).
-- Les réglages (params) servent à produire le fichier d'impression ; les créations sans achat sont relancées.
create table creations (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  generator text not null check (generator in ('runes', 'bouclier', 'nom-viking', 'arbre', 'phrase', 'saga', 'equipage', 'quiz')),
  params jsonb not null default '{}',
  label text,
  runes text,
  email text,
  bought boolean not null default false,
  order_id uuid references orders (id)
);
create index creations_followup_idx on creations (bought, created_at desc);

-- Lot 2 : avis clients (photos dans R2), modérés depuis le back-office.
create table reviews (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  order_id uuid references orders (id),
  design_slug text not null,
  rating int not null check (rating between 1 and 5),
  body text,
  photo_url text,
  first_name text,
  approved boolean not null default false
);

-- Coûts de production par support (écran Produits et marges du back-office)
create table product_costs (
  support_id text primary key,
  cost_cents int not null,
  shipping_cents int not null default 0,
  updated_at timestamptz not null default now()
);

-- Lot 2 : cartes cadeaux
create table gift_cards (
  code text primary key,
  initial_cents int not null,
  balance_cents int not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz
);

-- Administratrices du back-office (lien avec Supabase Auth)
create table admins (user_id uuid primary key references auth.users (id));

alter table orders enable row level security;
alter table waitlist enable row level security;
alter table creations enable row level security;
alter table reviews enable row level security;
alter table gift_cards enable row level security;
alter table admins enable row level security;
alter table product_costs enable row level security;

-- Le back-office (connexion Supabase Auth) lit les commandes et modère les avis.
create policy "admin lit les commandes" on orders for select using (exists (select 1 from admins a where a.user_id = auth.uid()));
create policy "admin lit les créations" on creations for select using (exists (select 1 from admins a where a.user_id = auth.uid()));
create policy "admin lit la liste" on waitlist for select using (exists (select 1 from admins a where a.user_id = auth.uid()));
create policy "admin gère les coûts" on product_costs for all using (exists (select 1 from admins a where a.user_id = auth.uid())) with check (exists (select 1 from admins a where a.user_id = auth.uid()));
create policy "admin lit son rôle" on admins for select using (user_id = auth.uid());
create policy "admin gère les avis" on reviews for all using (exists (select 1 from admins a where a.user_id = auth.uid()));
-- Les avis approuvés sont publics (affichés sur les fiches produit).
create policy "avis approuvés publics" on reviews for select using (approved);

-- Réglages de la boutique (écran Paramètres du back-office). Une seule ligne.
-- Lecture réservée aux administratrices ; l'écriture passe uniquement par le Worker (clé service).
create table store_settings (
  id int primary key default 1 check (id = 1),
  data jsonb not null default '{}',
  updated_at timestamptz not null default now()
);
insert into store_settings (id) values (1) on conflict do nothing;
alter table store_settings enable row level security;
create policy "admin lit les réglages" on store_settings for select using (exists (select 1 from admins a where a.user_id = auth.uid()));

-- Fiches produit modifiables depuis le back-office (textes, statut, tags, ordre). Les prix restent dans shared/catalog.ts.
-- Aucun accès direct : lecture et écriture passent par le Worker (clé service).
create table product_overrides (
  design_slug text primary key,
  title text,
  description text,
  status text not null default 'active' check (status in ('active', 'draft')),
  tags text[] not null default '{}',
  sort_order int not null default 0,
  updated_at timestamptz not null default now()
);
alter table product_overrides enable row level security;

-- Paniers abandonnés : une session Stripe expirée devient une commande « abandoned » (relance par email avec accord marketing).
alter type order_status add value if not exists 'abandoned';
alter table orders add column if not exists abandoned_at timestamptz;
alter table orders add column if not exists recovery_url text;
alter table orders add column if not exists recovery_sent_at timestamptz;
alter table orders add column if not exists marketing_consent boolean not null default false;

-- Brouillons de commande (créés à la main depuis le back-office) : lien de paiement Stripe ou paiement reçu hors ligne.
alter type order_status add value if not exists 'draft';
alter table orders add column if not exists note text;

-- Notes et étiquettes sur les clients (fiche client du back-office).
-- Lecture réservée aux administratrices ; l'écriture passe uniquement par le Worker (clé service).
create table if not exists customer_profiles (
  email text primary key,
  note text not null default '',
  tags text[] not null default '{}',
  updated_at timestamptz not null default now()
);
alter table customer_profiles enable row level security;
drop policy if exists "admin lit les profils clients" on customer_profiles;
create policy "admin lit les profils clients" on customer_profiles for select using (exists (select 1 from admins a where a.user_id = auth.uid()));

-- Téléphone saisi à l'étape « Informations » du paiement (avant Stripe).
alter table orders add column if not exists phone text;

-- Aperçus produit générés par Printful (photos copiées dans le bucket public « mockups »).
-- Plusieurs vues par pièce et par couleur (à plat, sur mannequin…). Lecture publique via le Worker (/api/catalog).
insert into storage.buckets (id, name, public) values ('mockups', 'mockups', true) on conflict (id) do nothing;
create table if not exists design_mockup_images (
  id uuid primary key default gen_random_uuid(),
  design_slug text not null,
  support text not null,
  color text not null,
  style_id text not null,
  label text not null default '',
  url text not null,
  shown boolean not null default true,
  is_primary boolean not null default false,
  updated_at timestamptz not null default now(),
  unique (design_slug, support, color, style_id)
);
alter table design_mockup_images enable row level security;
drop policy if exists "admin lit les vues apercus" on design_mockup_images;
create policy "admin lit les vues apercus" on design_mockup_images for select using (exists (select 1 from admins a where a.user_id = auth.uid()));

-- Variantes Printful : couleurs réelles de chaque modèle, et celles que tu choisis de vendre.
create table if not exists public.support_colors (
  support text not null,
  name text not null,
  hex text not null default '#888888',
  pf_color text not null,
  sizes text[] not null default '{}',
  image text,
  enabled boolean not null default false,
  sort int not null default 0,
  updated_at timestamptz not null default now(),
  primary key (support, name)
);
alter table public.support_colors enable row level security;

-- Prix de vente modifiables depuis le back-office (Coûts et marges). Clés : support:hoodie, pack:kit-du-clan, personalization.
create table if not exists public.price_settings (
  key text primary key,
  cents int not null check (cents >= 0 and cents <= 100000),
  updated_at timestamptz not null default now()
);
alter table public.price_settings enable row level security;

-- Fichiers d'impression des créations clients (bucket public « creations » : {id}/dark.png, light.png, poster.png)
-- et aperçus Printful déjà fabriqués (évite de les redemander).
insert into storage.buckets (id, name, public) values ('creations', 'creations', true) on conflict (id) do update set public = true;
create table if not exists public.creation_previews (
  creation_id uuid not null,
  support text not null,
  color text not null,
  urls text[] not null default '{}',
  created_at timestamptz not null default now(),
  primary key (creation_id, support, color)
);
alter table public.creation_previews enable row level security;

-- Statut de la commande chez Printful (synchronisé par webhook ou par le bouton « Synchroniser »).
alter table orders add column if not exists printful_status text;
alter table orders add column if not exists printful_synced_at timestamptz;
