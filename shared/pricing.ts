// Calcul du panier : utilisé par le site pour l'affichage ET par le Worker pour facturer.
// Le Worker fait foi : il recalcule tout à partir du catalogue, jamais à partir du navigateur.
import { SUPPORTS, PACKS, priceOf, getPersonalizationCents, PACK_CREATION_RATE, getDesign, getPack, type SupportId } from './catalog';

export const FREE_SHIPPING_THRESHOLD_CENTS = 6900;
export const SHIPPING_CENTS = 490;
export const VAT_RATE = 0.2;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Une ligne de panier, telle que le navigateur l'envoie (aucun prix dedans). */
export interface CartLine {
  design: string; // slug du design
  support?: SupportId; // pour un article simple
  pack?: string; // slug du pack (le design s'applique à toutes les pièces)
  color: string;
  size: string; // pour un pack : tailles séparées par des virgules, une par pièce
  quantity: number;
  personalization?: string; // texte affiché : prénom, nom de clan…
  creation?: string; // identifiant de la création enregistrée (générateurs)
}

export interface PricedLine extends CartLine {
  label: string;
  /** Prix unitaire facturé, remise Pack Création déjà déduite. */
  unitCents: number;
  totalCents: number;
  /** Remise Pack Création sur la ligne (déjà déduite de totalCents). */
  discountCents: number;
  /** Variante Printful de la pièce (couleur × taille), pour les pièces créées dans Printful. */
  variant?: number;
  /** Pièce en stock : expédiée par toi, jamais envoyée à Printful. */
  stock?: boolean;
}

export interface PricedCart {
  lines: PricedLine[];
  subtotalCents: number;
  discountCents: number;
  shippingCents: number;
  totalCents: number;
  missingForFreeShippingCents: number;
  /** Vrai si la remise Pack Création s'applique à au moins une ligne. */
  packCreationActive: boolean;
}

export class CartError extends Error {}

const piecesOf = (line: CartLine) => (line.pack ? getPack(line.pack)?.items ?? [] : line.support ? [line.support] : []);

export function priceLine(line: CartLine): PricedLine {
  const design = getDesign(line.design);
  if (!design) throw new CartError(`Design inconnu : ${line.design}`);
  const qty = Math.floor(line.quantity);
  if (!(qty >= 1 && qty <= 20)) throw new CartError('Quantité invalide');

  let unitCents: number;
  let label: string;
  let items: SupportId[];
  if (line.pack) {
    const pack = getPack(line.pack);
    if (!pack) throw new CartError(`Pack inconnu : ${line.pack}`);
    items = pack.items;
    unitCents = pack.priceCents;
    label = `${pack.name} — ${design.name}`;
  } else {
    if (!line.support || !SUPPORTS[line.support]) throw new CartError('Support manquant');
    items = [line.support];
    unitCents = priceOf(design, line.support);
    label = `${design.name} — ${SUPPORTS[line.support].name}`;
  }
  let variant: number | undefined;
  for (const s of items) {
    if (!design.supports.includes(s)) throw new CartError(`${design.name} n’existe pas en ${SUPPORTS[s].name}`);
    if (!design.printful && !SUPPORTS[s].colors.includes(line.color)) throw new CartError('Couleur invalide');
  }
  if (design.printful) {
    // Pièce Printful : la variante (couleur × taille) doit exister chez Printful. Le prix reste celui du support.
    const v = design.printful.variants.find((x) => x.color === line.color && x.size === line.size);
    if (!v) throw new CartError('Cette couleur ou cette taille n’est pas disponible.');
    if (design.source !== 'stock') variant = v.id;
    else if (design.stockQty != null && qty > design.stockQty) throw new CartError(design.stockQty > 0 ? `Plus que ${design.stockQty} en stock pour ${design.name}.` : `${design.name} est épuisée.`);
  } else {
    const sizes = line.size.split(',');
    if (sizes.length !== items.length || sizes.some((sz, i) => !SUPPORTS[items[i]].sizes.includes(sz))) {
      throw new CartError('Taille invalide');
    }
  }
  if (design.limitedUntil && Date.now() > Date.parse(design.limitedUntil + 'T23:59:59+01:00')) {
    throw new CartError(`${design.name} n’est plus disponible`);
  }
  if (line.creation !== undefined && !UUID_RE.test(line.creation)) throw new CartError('Création invalide');
  if (design.generator && design.generator !== 'runes' && !line.creation) {
    throw new CartError(`Crée d’abord ton design « ${design.name} »`);
  }
  const personalized = Boolean(line.personalization || line.creation);
  if (personalized) {
    if (!design.personalizable) throw new CartError('Ce design n’est pas personnalisable');
    if ((line.personalization ?? '').length > 30) throw new CartError('Personnalisation trop longue (30 caractères max)');
    const apparel = items.filter((s) => SUPPORTS[s].kind === 'apparel').length;
    unitCents += getPersonalizationCents() * apparel;
    if (line.personalization) label += ` · « ${line.personalization} »`;
  }
  return { ...line, quantity: qty, label, unitCents, totalCents: unitCents * qty, discountCents: 0, ...(variant ? { variant } : {}), ...(design.source === 'stock' ? { stock: true } : {}) };
}

/** Clé qui regroupe les pièces d'une même création (même design, même personnalisation). */
const creationKey = (l: CartLine) => `${l.design}|${l.creation ?? ''}|${(l.personalization ?? '').trim().toLowerCase()}`;

export function priceCart(lines: CartLine[]): PricedCart {
  if (!Array.isArray(lines) || lines.length === 0) throw new CartError('Panier vide');
  if (lines.length > 30) throw new CartError('Panier trop grand');
  const priced = lines.map(priceLine);

  // Pack Création : pièces hors packs (déjà remisés), d'un design personnalisé, comptées par création.
  const eligible = (l: PricedLine) => !l.pack && Boolean(l.personalization || l.creation);
  const counts = new Map<string, number>();
  for (const l of priced) if (eligible(l)) counts.set(creationKey(l), (counts.get(creationKey(l)) ?? 0) + l.quantity * piecesOf(l).length);
  let packCreationActive = false;
  for (const l of priced) {
    if (eligible(l) && (counts.get(creationKey(l)) ?? 0) >= 2) {
      const discountedUnit = Math.round(l.unitCents * (1 - PACK_CREATION_RATE));
      l.discountCents = (l.unitCents - discountedUnit) * l.quantity;
      l.unitCents = discountedUnit;
      l.totalCents = discountedUnit * l.quantity;
      l.label += ' · Pack Création -15 %';
      packCreationActive = true;
    }
  }

  const subtotalCents = priced.reduce((s, l) => s + l.totalCents, 0);
  const discountCents = priced.reduce((s, l) => s + l.discountCents, 0);
  const free = subtotalCents >= FREE_SHIPPING_THRESHOLD_CENTS;
  const shippingCents = free ? 0 : SHIPPING_CENTS;
  return {
    lines: priced,
    subtotalCents,
    discountCents,
    shippingCents,
    totalCents: subtotalCents + shippingCents,
    missingForFreeShippingCents: free ? 0 : FREE_SHIPPING_THRESHOLD_CENTS - subtotalCents,
    packCreationActive,
  };
}

export const euros = (cents: number) =>
  (cents / 100).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' });

export const allPacks = PACKS;
