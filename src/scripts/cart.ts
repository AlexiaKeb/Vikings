// Panier côté navigateur. Il ne contient aucun prix : le Worker recalcule tout au paiement.
import type { CartLine } from '../../shared/pricing';

import { SUPPORTS, COLOR_HEX, type SupportId } from '../../shared/catalog';

// Couleurs vendues (choisies dans le back-office) : le navigateur les applique pour valider et chiffrer le panier.
try {
  const raw = document.getElementById('support-colors')?.textContent;
  if (raw) for (const [id, list] of Object.entries(JSON.parse(raw) as Record<string, [string, string][]>)) {
    if (SUPPORTS[id as SupportId]) { SUPPORTS[id as SupportId].colors = list.map(([n]) => n); for (const [n, h] of list) COLOR_HEX[n] = h; }
  }
} catch { /* couleurs par défaut */ }

const KEY = 'clan-cart-v1';

export function readCart(): CartLine[] {
  try {
    const raw = localStorage.getItem(KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function save(lines: CartLine[]) {
  try { localStorage.setItem(KEY, JSON.stringify(lines)); } catch { /* stockage indisponible */ }
  window.dispatchEvent(new Event('cart:change'));
}

const sameItem = (a: CartLine, b: CartLine) =>
  a.design === b.design && a.support === b.support && a.pack === b.pack &&
  a.color === b.color && a.size === b.size && (a.personalization ?? '') === (b.personalization ?? '');

export function addToCart(line: CartLine) {
  const lines = readCart();
  const existing = lines.find((l) => sameItem(l, line));
  if (existing) existing.quantity = Math.min(20, existing.quantity + line.quantity);
  else lines.push(line);
  save(lines);
}

export function setQuantity(index: number, quantity: number) {
  const lines = readCart();
  if (!lines[index]) return;
  if (quantity <= 0) lines.splice(index, 1);
  else lines[index].quantity = Math.min(20, quantity);
  save(lines);
}

export const clearCart = () => save([]);
export const cartCount = () => readCart().reduce((s, l) => s + l.quantity, 0);
