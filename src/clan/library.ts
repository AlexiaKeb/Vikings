// Bibliothèque « Crée ton clan » : catalogue des éléments graphiques, palettes et limites.
// Les illustrations sont des fichiers PNG (public/clan/…) : ajouter un fichier l'active, sans toucher au code.

export const NAME_MAX = 24;
export const MOTTO_MAX = 40;

/** « color » : illustration peinte, dessinée telle quelle. « ink » : trait sombre sur transparent, teinté à la couleur de la palette. */
export interface Asset { id: string; label: string; meaning?: string; file: string; mode: 'color' | 'ink' }
export const ANIMALS: Asset[] = [
  { id: 'loup', label: 'Loup', meaning: 'Loyauté', file: '/clan/animaux/loup.png', mode: 'ink' },
  { id: 'corbeau', label: 'Corbeau', meaning: 'Sagesse', file: '/clan/animaux/corbeau.png', mode: 'color' },
  { id: 'ours', label: 'Ours', meaning: 'Force', file: '/clan/animaux/ours.png', mode: 'color' },
  { id: 'cerf', label: 'Cerf', meaning: 'Noblesse', file: '/clan/animaux/cerf.png', mode: 'color' },
];
export const SYMBOLS: Asset[] = [
  { id: 'hache', label: 'Hache', file: '/clan/symboles/hache.png', mode: 'color' },
  { id: 'bouclier', label: 'Bouclier', file: '/clan/symboles/bouclier.png', mode: 'color' },
  { id: 'drakkar', label: 'Drakkar', file: '/clan/symboles/drakkar.png', mode: 'ink' },
  { id: 'arbre', label: 'Arbre de vie', file: '/clan/symboles/arbre.png', mode: 'ink' },
];

export interface Palette {
  id: string; name: string;
  /** Couleur de la pièce pour laquelle la palette est pensée (aperçu). */
  garment: string; garmentLight: boolean;
  /** Encre sur pièce foncée (« light ») et sur pièce claire (« dark »), couleur principale et secondaire. */
  onDark: { ink: string; accent: string };
  onLight: { ink: string; accent: string };
}
export const PALETTES: Palette[] = [
  { id: 'noir-argent', name: 'Noir et argent', garment: '#17191a', garmentLight: false, onDark: { ink: '#d3d8dc', accent: '#8f979d' }, onLight: { ink: '#1b1d1f', accent: '#5d646a' } },
  { id: 'creme-bordeaux', name: 'Crème et bordeaux', garment: '#e9e0cc', garmentLight: true, onDark: { ink: '#efe4cf', accent: '#b8576a' }, onLight: { ink: '#6e1a2b', accent: '#2a2420' } },
  { id: 'noir-bronze', name: 'Noir et bronze', garment: '#17191a', garmentLight: false, onDark: { ink: '#cd8f52', accent: '#8d5c2e' }, onLight: { ink: '#7a4a1c', accent: '#3b2a18' } },
  { id: 'noir-ivoire', name: 'Noir et ivoire', garment: '#17191a', garmentLight: false, onDark: { ink: '#efe9dd', accent: '#a39c8c' }, onLight: { ink: '#111315', accent: '#555a5e' } },
];
export const paletteById = (id: unknown) => PALETTES.find((p) => p.id === id) ?? PALETTES[0];

/** Réglages d'une création « clan » (version 2). Enregistrés tels quels avec la commande. */
export interface ClanParams { v: 2; clan: string; animal: string; symbol: string; palette: string; motto: string }
export const clamp = (s: unknown, n: number) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
