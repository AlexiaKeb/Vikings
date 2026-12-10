// Catalogue unique, lu par le site (pages) ET par le Worker (recalcul des prix).
// Prix en centimes TTC. Les productUid Gelato sont à renseigner depuis le catalogue Gelato.

export type LineId = 'clan' | 'heritage' | 'humour';
export type SupportId = 'tshirt' | 'hoodie' | 'sweat' | 'mug' | 'canvas' | 'poster' | 'tote';
export type GeneratorId = 'runes' | 'bouclier' | 'nom-viking' | 'arbre';

export interface Line {
  id: LineId;
  name: string;
  tagline: string;
}

export interface Support {
  id: SupportId;
  name: string;
  /** Vêtement (tailles, couleurs, supplément de personnalisation) ou objet. */
  kind: 'apparel' | 'object';
  priceCents: number;
  sizes: string[];
  colors: string[];
  /** productUid Gelato par couleur et taille : à compléter (voir README). */
  gelatoUid: (color: string, size: string) => string;
}

export interface Design {
  slug: string;
  name: string;
  line: LineId;
  story: string;
  supports: SupportId[];
  /** Le client y ajoute son texte (prénom, nom de clan). */
  personalizable?: boolean;
  /** Design produit par un générateur : la commande doit référencer une création enregistrée. */
  generator?: GeneratorId;
  limitedUntil?: string; // date ISO de retrait (éditions limitées)
}

export interface Pack {
  slug: string;
  name: string;
  priceCents: number;
  /** Supports inclus, dans l'ordre. */
  items: SupportId[];
}

export const LINES: Line[] = [
  { id: 'clan', name: 'Clan', tagline: 'Ton nom, ta lignée, gravés en runes.' },
  { id: 'heritage', name: 'Héritage', tagline: 'La fierté du Nord, en version quotidienne.' },
  { id: 'humour', name: 'Humour', tagline: 'Des vikings qui n’ont rien perdu de leur panache.' },
];

const SIZES = ['S', 'M', 'L', 'XL', '2XL', '3XL'];
const COLORS = ['Noir', 'Vert forêt', 'Sable'];

// À REMPLACER par les vrais productUid Gelato (format : apparel_product_gca_t-shirt_..._gsi_m_gco_black...)
const todoUid = (support: string) => (color: string, size: string) =>
  `TODO_GELATO_UID_${support}_${color}_${size}`.replace(/\s+/g, '-');

const object = (id: SupportId, name: string, priceCents: number, size: string): Support =>
  ({ id, name, kind: 'object', priceCents, sizes: [size], colors: ['Standard'], gelatoUid: todoUid(id) });

export const SUPPORTS: Record<SupportId, Support> = {
  hoodie: { id: 'hoodie', name: 'Sweat à capuche', kind: 'apparel', priceCents: 6990, sizes: SIZES, colors: COLORS, gelatoUid: todoUid('hoodie') },
  tshirt: { id: 'tshirt', name: 'T-shirt heavyweight', kind: 'apparel', priceCents: 3990, sizes: SIZES, colors: COLORS, gelatoUid: todoUid('tshirt') },
  sweat: { id: 'sweat', name: 'Sweat col rond', kind: 'apparel', priceCents: 5990, sizes: SIZES, colors: COLORS, gelatoUid: todoUid('sweat') },
  // Prix de départ proposés : à valider avec les coûts Gelato réels (écran Produits et marges).
  canvas: object('canvas', 'Tableau sur toile', 5990, '30×40'),
  poster: object('poster', 'Affiche encadrée', 2990, '30×40'),
  mug: object('mug', 'Mug céramique', 2490, 'Unique'),
  tote: object('tote', 'Tote bag', 2990, 'Unique'),
};

/** Supplément par vêtement personnalisé. Les objets personnalisés n'ont pas de supplément. */
export const PERSONALIZATION_CENTS = 500;

/** Pack Création : -15 % dès 2 pièces du même design personnalisé (règle du plan : jamais plus de 20 %). */
export const PACK_CREATION_RATE = 0.15;

export const PACKS: Pack[] = [
  { slug: 'kit-du-clan', name: 'Le Kit du Clan', priceCents: 9490, items: ['hoodie', 'tshirt'] },
  { slug: 'pack-2-tshirts', name: 'Pack 2 t-shirts', priceCents: 6990, items: ['tshirt', 'tshirt'] },
];

const ALL: SupportId[] = ['hoodie', 'tshirt', 'sweat', 'canvas', 'poster', 'mug', 'tote'];

// Designs de démonstration : à remplacer par les 12 designs retenus après les votes de la page.
export const DESIGNS: Design[] = [
  { slug: 'ton-nom-en-runes', name: 'Ton nom en runes', line: 'clan', supports: ALL, personalizable: true, generator: 'runes',
    story: 'Ton prénom, ou celui de ton clan, transcrit en runes comme il l’aurait été il y a mille ans.' },
  { slug: 'bouclier-du-clan', name: 'Le bouclier du clan', line: 'clan', supports: ALL, personalizable: true, generator: 'bouclier',
    story: 'Ton animal totem, tes couleurs, le nom de ton clan en runes : un blason qui n’appartient qu’à toi.' },
  { slug: 'nom-viking', name: 'Ton nom viking', line: 'clan', supports: ALL, personalizable: true, generator: 'nom-viking',
    story: 'Le nom que la saga t’aurait donné, avec le nom de ton père et le surnom de tes exploits.' },
  { slug: 'arbre-du-clan', name: 'L’arbre du clan', line: 'clan', supports: ['canvas', 'poster', 'mug', 'tote', 'hoodie', 'tshirt'], personalizable: true, generator: 'arbre',
    story: 'Toute ta famille, en runes et en lettres, réunie sous l’arbre du monde.' },
  { slug: 'le-drakkar', name: 'Le Drakkar', line: 'heritage', supports: ['hoodie', 'tshirt', 'sweat', 'canvas', 'poster'],
    story: 'Ils traversaient des mers que personne n’osait affronter. Ce sweat porte leur proue dans ton dos, pour les jours où il faut avancer contre le vent.' },
  { slug: 'yggdrasil', name: 'Yggdrasil', line: 'heritage', supports: ['hoodie', 'tshirt', 'canvas', 'poster'],
    story: 'L’arbre qui relie les neuf mondes. Des racines profondes, des branches qui montent haut.' },
  { slug: 'bjorn-le-boulanger', name: 'Bjørn le Boulanger', line: 'humour', supports: ['tshirt', 'hoodie', 'mug'],
    story: 'Bjørn a conquis trois royaumes. Aujourd’hui, il fait la queue à la boulangerie.' },
  { slug: 'valknut', name: 'Le Valknut', line: 'heritage', supports: ALL,
    story: 'Trois triangles entrelacés, un symbole nordique que l’on retrouve gravé sur des pierres de Scandinavie.' },
  { slug: 'edition-fondateurs', name: 'Édition Fondateurs', line: 'heritage', supports: ['hoodie', 'tshirt'], limitedUntil: '2027-01-25',
    story: 'Le design des premiers membres du clan. Disponible 10 jours, puis retiré pour toujours.' },
];

export const getDesign = (slug: string) => DESIGNS.find((d) => d.slug === slug);
export const getPack = (slug: string) => PACKS.find((p) => p.slug === slug);
export const designForGenerator = (g: GeneratorId) => DESIGNS.find((d) => d.generator === g)!;
