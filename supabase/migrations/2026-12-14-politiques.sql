-- Pages de politiques (CGV, mentions légales, retours, livraison, guide des tailles) rédigées depuis le back-office.
create table if not exists public.policies (
  slug text primary key check (slug in ('cgv', 'mentions-legales', 'retours', 'livraison', 'guide-des-tailles')),
  title text not null,
  body text not null default '',
  updated_at timestamptz not null default now()
);
alter table public.policies enable row level security;
notify pgrst, 'reload schema';
