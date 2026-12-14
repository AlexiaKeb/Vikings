// Catalogue unique, lu par le site (pages) ET par le Worker (recalcul des prix).
// Prix en centimes TTC. Production et envoi par Printful (numéros de modèles dans worker/src/printful.ts).

export type LineId = string; // identifiant (adresse) d'une collection : « totem », « clan », ou une collection créée dans le back-office
export type SupportId = 'tshirt' | 'hoodie' | 'sweat' | 'mug' | 'canvas' | 'poster' | 'tote';
export type GeneratorId = 'runes' | 'bouclier' | 'nom-viking' | 'arbre' | 'phrase' | 'saga' | 'equipage' | 'quiz';

export interface Line {
  id: LineId;
  name: string;
  tagline: string;
  /** Texte de la page de collection (HTML simple, nettoyé). */
  description?: string;
  image?: string;
  seoTitle?: string;
  seoDescription?: string;
  /** Collection en brouillon : pas de page, pas dans le menu. */
  hidden?: boolean;
  /** Collection créée dans le back-office (pas une des collections d'origine). */
  custom?: boolean;
}

export interface Support {
  id: SupportId;
  name: string;
  /** Vêtement (tailles, couleurs, supplément de personnalisation) ou objet. */
  kind: 'apparel' | 'object';
  priceCents: number;
  sizes: string[];
  colors: string[];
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
  /** Pièce créée dans Printful (Ajouter un produit) : variantes réelles couleur × taille. Le prix reste celui du support. */
  /** Prix de vente choisi pour cette pièce (centimes TTC). Sinon, prix du support. */
  priceCents?: number;
  /** Pièce de la boutique (Printful ou stock à toi) : sert à les retrouver et les remplacer à chaque chargement. */
  piece?: true;
  /** « printful » : fabriquée à la commande. « stock » : pièce physique que tu expédies toi-même. */
  source?: 'printful' | 'stock';
  /** Stock restant (pièces en stock). Absent = non suivi. */
  stockQty?: number;
  /** Photos ajoutées à la main sur la fiche. */
  images?: string[];
  tags?: string[];
  seoTitle?: string;
  seoDescription?: string;
  /** Prix avant réduction, affiché barré (affichage seulement, jamais utilisé pour facturer). */
  compareAtCents?: number;
  sku?: string;
  printful?: { productId: number; variants: { id: number; color: string; size: string }[]; colors: string[]; sizes: string[] };
}

export interface Pack {
  slug: string;
  name: string;
  priceCents: number;
  /** Supports inclus, dans l'ordre. */
  items: SupportId[];
}

export const LINES: Line[] = [
  { id: 'totem', name: 'Totem', tagline: 'Le loup, le corbeau, l’ours, le cerf : l’animal qui te ressemble.' },
  { id: 'clan', name: 'Clan', tagline: 'Ton nom, ta famille, ton arbre. Une pièce faite pour toi.' },
  { id: 'north', name: 'North', tagline: 'Drakkar, aurores, mers du Nord : le grand large.' },
  { id: 'heritage', name: 'Héritage', tagline: 'La fierté du Nord, en version quotidienne.' },
  { id: 'humour', name: 'Humour', tagline: 'Des vikings qui n’ont rien perdu de leur panache.' },
];

const SIZES = ['S', 'M', 'L', 'XL', '2XL', '3XL'];
const COLORS = ['Noir', 'Vert forêt', 'Sable'];

const object = (id: SupportId, name: string, priceCents: number, size: string): Support =>
  ({ id, name, kind: 'object', priceCents, sizes: [size], colors: ['Standard'] });

export const SUPPORTS: Record<SupportId, Support> = {
  hoodie: { id: 'hoodie', name: 'Sweat à capuche', kind: 'apparel', priceCents: 6990, sizes: SIZES, colors: COLORS },
  tshirt: { id: 'tshirt', name: 'T-shirt heavyweight', kind: 'apparel', priceCents: 3990, sizes: SIZES, colors: COLORS },
  sweat: { id: 'sweat', name: 'Sweat col rond', kind: 'apparel', priceCents: 5990, sizes: SIZES, colors: COLORS },
  // Prix de départ proposés : à valider avec les coûts Printful réels (écran Produits et marges).
  canvas: object('canvas', 'Tableau sur toile', 5990, '30×40'),
  poster: object('poster', 'Affiche encadrée', 2990, '30×40'),
  mug: object('mug', 'Mug céramique', 2490, 'Unique'),
  tote: object('tote', 'Tote bag', 2990, 'Unique'),
};

/** Supplément par vêtement personnalisé. Les objets personnalisés n'ont pas de supplément. */
export const PERSONALIZATION_CENTS = 500;
let personalizationCents = PERSONALIZATION_CENTS;
/** Supplément actuel (celui du code, ou celui que tu as réglé dans Coûts et marges). */
export const getPersonalizationCents = () => personalizationCents;
let shippingCents = 490, freeShippingFromCents = 6900;
/** Frais de port et seuil de livraison offerte (réglables dans Paramètres › Expédition). */
export const getShippingCents = () => shippingCents;
export const getFreeShippingFromCents = () => freeShippingFromCents;

/** Applique tes prix de vente (TTC, en centimes). Clés : support:hoodie, pack:kit-du-clan, personalization. */
export function registerPrices(rows: { key: string; cents: number }[]) {
  for (const { key, cents } of rows) {
    if (!Number.isInteger(cents) || cents < 0) continue;
    const [kind, id] = key.split(':');
    if (key === 'personalization') personalizationCents = cents;
    else if (key === 'shipping') shippingCents = cents;
    else if (key === 'free-shipping' && cents >= 1000) freeShippingFromCents = cents;
    else if (kind === 'support' && SUPPORTS[id as SupportId]) SUPPORTS[id as SupportId].priceCents = cents;
    else if (kind === 'pack') { const p = PACKS.find((x) => x.slug === id); if (p) p.priceCents = cents; }
  }
}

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
  { slug: 'phrase-en-runes', name: 'Ta phrase en runes', line: 'clan', supports: ALL, personalizable: true, generator: 'phrase',
    story: 'Une devise, un mot doux, une promesse : ta phrase, transcrite en runes.' },
  { slug: 'notre-saga', name: 'Notre saga', line: 'clan', supports: ALL, personalizable: true, generator: 'saga',
    story: 'Une date, un lieu, deux noms : le jour où ta saga a commencé, gravé en runes.' },
  { slug: 'equipage-du-clan', name: 'L’équipage du clan', line: 'clan', supports: ALL, personalizable: true, generator: 'equipage',
    story: 'Ta famille, ton club, tes amis ou ton équipe : un nom d’équipage et tous les prénoms.' },
  { slug: 'quel-viking-es-tu', name: 'Quel viking es-tu ?', line: 'clan', supports: ALL, personalizable: true, generator: 'quiz',
    story: 'Cinq questions, un titre à porter : Jarl, Skald, Navigateur, Forgeron, Gardien ou Sage des runes.' },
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

// ---------- Couleurs des vêtements ----------
// Par défaut : 3 couleurs. Dès que tu choisis tes couleurs dans le back-office (Variantes Printful),
// elles remplacent celles-ci, sur le site comme dans le Worker.
export const COLOR_HEX: Record<string, string> = { 'Noir': '#1f2123', 'Vert forêt': '#34472f', 'Sable': '#d9c9aa', 'Standard': '#f4f1ea' };
/** Nom Printful exact d'une couleur choisie : clé « support|couleur ». */
export const PF_COLOR: Record<string, string> = {};
/** Photo vierge Printful d'une couleur : clé « support|couleur ». */
export const COLOR_IMAGE: Record<string, string> = {};

export interface ColorRow { support: string; name: string; hex: string; pf_color: string; image?: string | null }

/** Remplace les couleurs de chaque vêtement par celles que tu as activées. Sans ligne pour un support, ses couleurs par défaut restent. */
export function registerSupportColors(rows: ColorRow[]) {
  const bySupport = new Map<string, ColorRow[]>();
  for (const r of rows) { if (r.support in SUPPORTS && SUPPORTS[r.support as SupportId].kind === 'apparel') (bySupport.get(r.support) ?? bySupport.set(r.support, []).get(r.support)!).push(r); }
  for (const [support, list] of bySupport) {
    SUPPORTS[support as SupportId].colors = list.map((r) => r.name);
    for (const r of list) {
      COLOR_HEX[r.name] = r.hex;
      PF_COLOR[`${support}|${r.name}`] = r.pf_color;
      if (r.image) COLOR_IMAGE[`${support}|${r.name}`] = r.image;
    }
  }
}

/** Vrai si la couleur est claire (le design foncé ressort alors mieux). */
export function isLightColor(name: string): boolean {
  const hex = (COLOR_HEX[name] ?? '#000000').replace('#', '');
  const n = parseInt(hex.length === 3 ? hex.replace(/./g, '$&$&') : hex.padEnd(6, '0').slice(0, 6), 16);
  const lum = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return lum > 0.6;
}

const DEFAULT_LINES: Line[] = LINES.map((l) => ({ ...l }));
export interface CollectionRow { slug: string; name: string; tagline?: string; description?: string; image?: string | null; seoTitle?: string; seoDescription?: string; status?: 'active' | 'draft' }
/** Collections réglées dans le back-office : elles complètent ou remplacent les collections d'origine. */
export function registerCollections(rows: CollectionRow[]) {
  LINES.splice(0, LINES.length, ...DEFAULT_LINES.map((l) => ({ ...l })));
  for (const r of rows) {
    const patch: Partial<Line> = { name: r.name, tagline: r.tagline ?? '', description: r.description ?? '', ...(r.image ? { image: r.image } : {}), ...(r.seoTitle ? { seoTitle: r.seoTitle } : {}), ...(r.seoDescription ? { seoDescription: r.seoDescription } : {}), hidden: r.status === 'draft' };
    const hit = LINES.find((l) => l.id === r.slug);
    if (hit) Object.assign(hit, patch); else LINES.push({ id: r.slug, custom: true, ...patch } as Line);
  }
}

/** Ajoute des designs créés dans le back-office (Studio) au catalogue, sans doublon. */
export function registerDesigns(extra: Design[]) {
  for (const d of extra) { if (!DESIGNS.some((x) => x.slug === d.slug)) DESIGNS.push(d); }
}

/** Pièce Printful transmise par le Worker (build du site, panier). */
export interface PieceRow { id: number; title: string; line: string | null; support: string | null; story?: string; priceCents?: number | null; source?: 'printful' | 'stock'; slug?: string; images?: string[]; tags?: string[]; seoTitle?: string; seoDescription?: string; stock?: number | null; compareAtCents?: number | null; sku?: string | null; variants: { id: number; color: string | null; size: string | null }[] }
/** Remplace les pièces Printful du catalogue. Une pièce sans collection reconnue ou sans catégorie reconnue n'est pas vendue. */
export function registerPieces(rows: PieceRow[]) {
  for (let i = DESIGNS.length - 1; i >= 0; i--) if (DESIGNS[i].piece) DESIGNS.splice(i, 1);
  for (const r of rows) {
    if (!r.line || !r.support || !(r.support in SUPPORTS)) continue;
    const apparel = SUPPORTS[r.support as SupportId].kind === 'apparel';
    const variants = r.variants.map((v) => ({ id: v.id, color: apparel ? v.color || 'Standard' : 'Standard', size: v.size || 'Unique' }));
    if (!variants.length) continue;
    DESIGNS.push({
      slug: r.slug || `${r.source === 'stock' ? 'st' : 'pf'}-${r.id}`, piece: true, source: r.source ?? 'printful', images: r.images ?? [], tags: r.tags ?? [],
      ...(r.seoTitle ? { seoTitle: r.seoTitle } : {}), ...(r.seoDescription ? { seoDescription: r.seoDescription } : {}), ...(r.stock != null ? { stockQty: r.stock } : {}), ...(r.compareAtCents ? { compareAtCents: r.compareAtCents } : {}), ...(r.sku ? { sku: r.sku } : {}),
      name: r.title, line: r.line as LineId, story: r.story ?? '', supports: [r.support as SupportId], ...(r.priceCents ? { priceCents: r.priceCents } : {}),
      printful: { productId: r.id, variants, colors: [...new Set(variants.map((v) => v.color))], sizes: [...new Set(variants.map((v) => v.size))] },
    });
  }
}

/** Prix de vente d'un design sur un support : le prix choisi pour la pièce, sinon celui du support. */
export const priceOf = (d: Design, s: SupportId) => d.priceCents ?? SUPPORTS[s].priceCents;

export const getDesign = (slug: string) => DESIGNS.find((d) => d.slug === slug);
export const getPack = (slug: string) => PACKS.find((p) => p.slug === slug);
export const designForGenerator = (g: GeneratorId) => DESIGNS.find((d) => d.generator === g)!;
