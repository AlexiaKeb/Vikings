-- Prix avant réduction (prix barré, affichage seulement) et référence (SKU) des pièces.
alter table public.pieces
  add column if not exists compare_at_cents int check (compare_at_cents is null or compare_at_cents between 500 and 100000),
  add column if not exists sku text;
notify pgrst, 'reload schema';
