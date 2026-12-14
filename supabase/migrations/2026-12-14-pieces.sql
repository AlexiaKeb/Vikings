-- Pièces de la boutique : un produit Printful envoyé vers la boutique, avec ses réglages (titre, texte, collection, prix, tags).
create table if not exists public.pieces (
  printful_id bigint primary key,
  title text not null,
  description text not null default '',
  line text not null check (line in ('totem', 'clan', 'north', 'heritage', 'humour')),
  tags text[] not null default '{}',
  price_cents int check (price_cents is null or (price_cents between 500 and 50000)),
  status text not null default 'active' check (status in ('active', 'draft')),
  sort_order int not null default 0,
  updated_at timestamptz not null default now()
);
-- Aucun accès direct depuis le navigateur : tout passe par le Worker (clé service).
alter table public.pieces enable row level security;
