// Calcul du panier : utilisé par le site pour l'affichage ET par le Worker pour facturer.
// Le Worker fait foi : il recalcule tout à partir du catalogue, jamais à partir du navigateur.
import { SUPPORTS, PACKS, PERSONALIZATION_CENTS, getDesign, getPack, type SupportId } from './catalog';

export const FREE_SHIPPING_THRESHOLD_CENTS = 6900;
export const SHIPPING_CENTS = 490;
export const VAT_RATE = 0.2;

/** Une ligne de panier, telle que le navigateur l'envoie (aucun prix dedans). */
export interface CartLine {
  design: string; // slug du design
  support?: SupportId; // pour un article simple
  pack?: string; // slug du pack (le design s'applique à toutes les pièces)
  color: string;
  size: string; // pour un pack : tailles séparées par des virgules, une par pièce
  quantity: number;
  personalization?: string; // texte à transcrire en runes (ligne Clan)
}

export interface PricedLine extends CartLine {
  label: string;
  unitCents: number;
  totalCents: number;
}

export interface PricedCart {
  lines: PricedLine[];
  subtotalCents: number;
  shippingCents: number;
  totalCents: number;
  missingForFreeShippingCents: number;
}

export class CartError extends Error {}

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
    if (!line.support) throw new CartError('Support manquant');
    items = [line.support];
    unitCents = SUPPORTS[line.support].priceCents;
    label = `${design.name} — ${SUPPORTS[line.support].name}`;
  }
  for (const s of items) {
    if (!design.supports.includes(s)) throw new CartError(`${design.name} n’existe pas en ${SUPPORTS[s].name}`);
    if (!SUPPORTS[s].colors.includes(line.color)) throw new CartError('Couleur invalide');
  }
  const sizes = line.size.split(',');
  if (sizes.length !== items.length || sizes.some((sz, i) => !SUPPORTS[items[i]].sizes.includes(sz))) {
    throw new CartError('Taille invalide');
  }
  if (design.limitedUntil && Date.now() > Date.parse(design.limitedUntil + 'T23:59:59+01:00')) {
    throw new CartError(`${design.name} n’est plus disponible`);
  }
  if (line.personalization) {
    if (!design.personalizable) throw new CartError('Ce design n’est pas personnalisable');
    if (line.personalization.length > 20) throw new CartError('Personnalisation trop longue (20 caractères max)');
    unitCents += PERSONALIZATION_CENTS * items.length;
    label += ` · « ${line.personalization} »`;
  }
  return { ...line, quantity: qty, label, unitCents, totalCents: unitCents * qty };
}

export function priceCart(lines: CartLine[]): PricedCart {
  if (!Array.isArray(lines) || lines.length === 0) throw new CartError('Panier vide');
  if (lines.length > 30) throw new CartError('Panier trop grand');
  const priced = lines.map(priceLine);
  const subtotalCents = priced.reduce((s, l) => s + l.totalCents, 0);
  const free = subtotalCents >= FREE_SHIPPING_THRESHOLD_CENTS;
  const shippingCents = free ? 0 : SHIPPING_CENTS;
  return {
    lines: priced,
    subtotalCents,
    shippingCents,
    totalCents: subtotalCents + shippingCents,
    missingForFreeShippingCents: free ? 0 : FREE_SHIPPING_THRESHOLD_CENTS - subtotalCents,
  };
}

export const euros = (cents: number) =>
  (cents / 100).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' });

export const allPacks = PACKS;
