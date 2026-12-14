-- Pièces en stock (vendues et expédiées par toi), photos ajoutées, adresse de page (slug) et SEO.
alter table public.pieces
  add column if not exists source text not null default 'printful' check (source in ('printful', 'stock')),
  add column if not exists slug text,
  add column if not exists images text[] not null default '{}',
  add column if not exists seo_title text not null default '',
  add column if not exists seo_description text not null default '',
  add column if not exists support text,
  add column if not exists colors text[] not null default '{}',
  add column if not exists sizes text[] not null default '{}',
  add column if not exists stock int check (stock is null or stock >= 0);
create unique index if not exists pieces_slug_key on public.pieces (slug) where slug is not null;
notify pgrst, 'reload schema';
