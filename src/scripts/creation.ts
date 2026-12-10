// Création en cours sur un générateur : partagée entre la page du générateur et le bloc de suggestions.
import type { GeneratorId } from '../../shared/catalog';
import { applyArtStyle } from './artstyle';

export interface Creation {
  generator: GeneratorId;
  /** Texte affiché (prénom, nom de clan…), 30 caractères max. */
  label: string;
  runes: string;
  /** Réglages nécessaires pour produire le fichier d'impression. */
  params: Record<string, unknown>;
  /** Couleurs de l'aperçu sur les objets (toile, affiche). */
  bg: string;
  ink: string;
}

let current: Creation | null = null;
const saved = new Map<string, string>();

export function publishCreation(c: Creation) {
  applyArtStyle(c);
  current = c;
  window.dispatchEvent(new CustomEvent<Creation>('creation:update', { detail: c }));
}

export const currentCreation = () => current;

/** Enregistre la création côté serveur (une seule fois par réglage) et renvoie son identifiant. */
export async function saveCreation(api: string, email?: string): Promise<string | null> {
  if (!current) return null;
  const key = JSON.stringify([current.generator, current.params]);
  const cached = saved.get(key);
  if (cached) return cached;
  try {
    const res = await fetch(`${api}/api/creations`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ generator: current.generator, params: current.params, label: current.label, runes: current.runes, email }),
    });
    if (!res.ok) return null;
    const { id } = (await res.json()) as { id: string };
    saved.set(key, id);
    return id;
  } catch {
    return null;
  }
}

// Quand le client change de style, on republie la création avec les nouveaux réglages.
if (typeof window !== 'undefined') window.addEventListener('art:style', () => { if (current) publishCreation(current); });
