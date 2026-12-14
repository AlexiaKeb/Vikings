// Analyse SEO d'une fiche, en direct : un score et une liste de points. Aucune dépendance, testée avec `npm test`.
import { plainText } from './richtext';

const STOP = new Set(['de', 'du', 'des', 'la', 'le', 'les', 'un', 'une', 'et', 'en', 'a', 'au', 'aux', 'pour', 'ton', 'ta', 'tes', 'sur', 'avec', 'd', 'l']);
const norm = (t: string) => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const words = (t: string) => norm(t).split(' ').filter(Boolean);

export interface SeoInput { title: string; seoTitle: string; seoDescription: string; descriptionHtml: string; slug: string; tags: string[]; photos: number; printful: boolean }
export interface SeoCheck { ok: boolean; label: string; tip: string }

/** Mot-clé principal : les mots utiles du titre de la pièce. */
export const keywordTerms = (title: string) => [...new Set(words(title).filter((w) => !STOP.has(w) && w.length > 1))].slice(0, 5);
const share = (terms: string[], text: string) => { if (!terms.length) return 0; const n = norm(text); return terms.filter((t) => n.includes(t)).length / terms.length; };

/** Titre et description Google « effectifs » : ce que tu as écrit, sinon ce qui sera rempli automatiquement. */
export function autoSeo(i: Pick<SeoInput, 'title' | 'seoTitle' | 'seoDescription' | 'descriptionHtml'>) {
  const cut = (t: string, max: number) => (t.length <= max ? t : t.slice(0, max).replace(/\s+\S*$/, '').replace(/[,;:\-–]\s*$/, ''));
  return { seoTitle: i.seoTitle.trim() || cut(i.title.trim(), 60), seoDescription: i.seoDescription.trim() || cut(plainText(i.descriptionHtml), 155) };
}

export function analyzeSeo(i: SeoInput): { score: number; checks: SeoCheck[] } {
  const terms = keywordTerms(i.title);
  const eff = autoSeo(i);
  const text = plainText(i.descriptionHtml);
  const nWords = text ? text.split(/\s+/).length : 0;
  const intro = text.slice(0, 200);
  const slugWords = i.slug.split('-').filter(Boolean);
  const checks: SeoCheck[] = [
    { ok: i.title.length >= 20 && i.title.length <= 60, label: 'Titre de la pièce : 20 à 60 caractères', tip: `Il fait ${i.title.length} caractères. Ex. « Sweat à capuche Loup de Fenrir ».` },
    { ok: eff.seoTitle.length >= 40 && eff.seoTitle.length <= 60, label: 'Titre Google : 40 à 60 caractères', tip: `Il fait ${eff.seoTitle.length} caractères : au-delà de 60, Google le coupe.` },
    { ok: share(terms, eff.seoTitle) >= 0.6, label: 'Le mot-clé principal est dans le titre Google', tip: `Reprends les mots clés du titre : ${terms.join(', ') || '…'}.` },
    { ok: eff.seoDescription.length >= 120 && eff.seoDescription.length <= 155, label: 'Description Google : 120 à 155 caractères', tip: `Elle fait ${eff.seoDescription.length} caractères.` },
    { ok: nWords >= 120, label: 'Description de la pièce : 120 mots ou plus', tip: `Elle fait ${nWords} mots. Raconte l’univers, l’ambiance, ce que la pièce dit de toi.` },
    { ok: terms.length > 0 && share(terms, intro) >= 0.6, label: 'Le mot-clé apparaît dès le début de la description', tip: 'Cite le sujet de la pièce dans la première phrase.' },
    { ok: /<h[23]>/.test(i.descriptionHtml), label: 'Au moins un intertitre (Titre 1 ou 2)', tip: 'Découpe le texte avec un intertitre : Google comprend mieux la page.' },
    { ok: /<ul>|<ol>/.test(i.descriptionHtml), label: 'Une liste à puces', tip: 'Ajoute 3 à 5 points concrets : matière, coloris, tailles…' },
    { ok: i.slug.length >= 3 && i.slug.length <= 60 && slugWords.length <= 6 && share(terms, i.slug.replace(/-/g, ' ')) >= 0.5, label: 'Adresse de la page courte et parlante', tip: 'Entre 2 et 6 mots, avec le mot-clé. Ex. sweat-capuche-loup-fenrir.' },
    { ok: i.tags.length >= 3, label: '3 tags ou plus', tip: 'Ajoute des tags : animal, univers, type de pièce.' },
    { ok: i.printful ? i.photos >= 1 : i.photos >= 2, label: i.printful ? 'Une photo en plus de celles de Printful' : 'Au moins 2 photos', tip: 'Les photos portées rassurent et améliorent le référencement images.' },
  ];
  return { score: Math.round((checks.filter((c) => c.ok).length / checks.length) * 100), checks };
}
