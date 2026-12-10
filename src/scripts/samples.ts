// Exemples de vrais designs (dessinés par le même code que les fichiers d'impression) pour les vitrines.
import { toRunes } from '../../shared/runes';
import type { Creation } from './creation';
import { renderArt } from './printart';

const r = (t: string) => toRunes(t, 'recent');
const base = { bg: '#efe4cf', ink: '#1b1a17' };
export const SAMPLES: Record<string, Creation> = {
  runes: { generator: 'runes', label: 'Astrid', runes: r('Astrid'), params: { name: 'Astrid', futhark: 'recent', frame: 'cadre', emblem: 'loup' }, ...base },
  bouclier: { generator: 'bouclier', label: 'Clan Ragnar', runes: r('Ragnar'), params: { clan: 'Ragnar', frame: 'plaque' }, ...base },
  'nom-viking': { generator: 'nom-viking', label: 'Ragna Louve', runes: r('Ragna'), params: { name: 'Ragna', patronym: 'fille de Sven', nickname: 'la Louve', frame: 'cadre', emblem: 'loup' }, ...base },
  quiz: { generator: 'quiz', label: 'Skald', runes: r('Skald'), params: { title: 'Skald', first: 'Chroniqueur du clan', motto: 'Les mots survivent aux épées.', frame: 'plaque', emblem: 'loup' }, ...base },
  saga: { generator: 'saga', label: 'Claire & Thomas', runes: r('Notre mariage'), params: { names: 'Claire & Thomas', date: '15 juin 2019', place: 'Saint-Malo', occasionLabel: 'Mariage', frame: 'cadre' }, ...base },
  equipage: { generator: 'equipage', label: 'Les Corsaires', runes: r('Corsaires'), params: { team: 'Les Corsaires', members: ['Léa', 'Hugo', 'Emma', 'Noé'], frame: 'frise', emblem: 'drakkar' }, ...base },
  phrase: { generator: 'phrase', label: 'Ensemble', runes: r('Toujours ensemble'), params: { text: 'Toujours ensemble', frame: 'plaque' }, ...base },
  arbre: { generator: 'arbre', label: 'Clan Dubois', runes: r('Dubois'), params: { family: 'Dubois', year: '1987', parents: ['Marc', 'Sophie'], kids: ['Léa', 'Hugo'], frame: 'cadre', emblem: 'arbre' }, ...base },
  'g-naissance': { generator: 'saga', label: 'Léo', runes: r('Sa naissance'), params: { names: 'Léo', date: '3 mars 2025', place: 'Nantes', occasionLabel: 'Naissance', frame: 'plaque', tone: 'or' }, ...base },
  'g-mariage': { generator: 'saga', label: 'Claire & Thomas', runes: r('Notre mariage'), params: { names: 'Claire & Thomas', date: '15 juin 2019', place: 'Saint-Malo', occasionLabel: 'Mariage', frame: 'cadre', tone: 'or' }, ...base },
  'g-anniv': { generator: 'saga', label: 'Marie', runes: r('Anniversaire'), params: { names: 'Marie', date: '12 mai 1985', occasionLabel: 'Anniversaire', frame: 'frise', tone: 'rouge' }, ...base },
  'g-sport': { generator: 'equipage', label: 'Les Loups', runes: r('Loups'), params: { team: 'Les Loups', members: ['Hugo', 'Noé', 'Lucas', 'Jules', 'Tom', 'Léo', 'Max', 'Enzo'], frame: 'frise', tone: 'rouge' }, ...base },
  'g-famille': { generator: 'equipage', label: 'Les Dubois', runes: r('Dubois'), params: { team: 'Les Dubois', members: ['Marc', 'Sophie', 'Léa', 'Hugo', 'Emma'], frame: 'cadre' }, ...base },
  'g-mot': { generator: 'phrase', label: 'Toujours ensemble', runes: r('Toujours ensemble'), params: { text: 'Toujours ensemble', frame: 'plaque', tone: 'rouge' }, ...base },
  'g-devise': { generator: 'phrase', label: 'Force et honneur', runes: r('Force et honneur'), params: { text: 'Force et honneur', frame: 'cadre', tone: 'or' }, ...base },
};

/** Remplit chaque <img data-sample="…"> avec le vrai design. */
export async function fillSamples() {
  await document.fonts.load("100px 'Noto Sans Runic'", 'ᚠᚢᚦ').catch(() => undefined);
  for (const img of document.querySelectorAll<HTMLImageElement>('img[data-sample]')) {
    const c = SAMPLES[img.dataset.sample ?? ''];
    if (!c) continue;
    img.src = URL.createObjectURL(await renderArt(c, 'poster'));
    img.classList.add('art-sample');
  }
}
