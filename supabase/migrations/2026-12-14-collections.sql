-- Collections gérées depuis le back-office (créer, renommer, décrire, photo, SEO).
create table if not exists public.collections (
  slug text primary key check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) between 2 and 40),
  name text not null check (char_length(name) between 1 and 60),
  tagline text not null default '',
  description text not null default '',
  image text,
  seo_title text not null default '',
  seo_description text not null default '',
  status text not null default 'active' check (status in ('active', 'draft')),
  sort_order int not null default 0,
  updated_at timestamptz not null default now()
);
alter table public.collections enable row level security;
-- Une pièce peut appartenir à n'importe quelle collection créée (plus de liste fermée).
alter table public.pieces drop constraint if exists pieces_line_check;
notify pgrst, 'reload schema';
