// Tests sans dépendance : `npm test`
import { toRunes, tokenize } from '../shared/runes';
import { priceCart, CartError } from '../shared/pricing';
import { registerPieces, registerPrices } from '../shared/catalog';
import { sanitizeHtml, plainText } from '../shared/richtext';
import { analyzeSeo, autoSeo, keywordTerms } from '../shared/seo';

let failed = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed++;
  console.log(`${ok ? '✓' : '✗'} ${name}${ok ? '' : `\n    attendu : ${JSON.stringify(want)}\n    obtenu  : ${JSON.stringify(got)}`}`);
};
const throws = (name: string, fn: () => unknown) => {
  try { fn(); failed++; console.log(`✗ ${name} (aucune erreur levée)`); }
  catch (e) { const ok = e instanceof CartError; if (!ok) failed++; console.log(`${ok ? '✓' : '✗'} ${name}`); }
};

// Runes
eq('Céline : c doux, accents', tokenize('Céline'), ['S', 'e', 'l', 'i', 'n', 'e']);
eq('Anne : pas de lettre doublée', tokenize('Anne'), ['a', 'n', 'e']);
eq('Hugo : h muet', tokenize('Hugo'), ['u', 'g', 'o']);
eq('Thor : th', toRunes('Thor', 'recent'), 'ᚦᚬᚱ');
eq('Louis : ou', tokenize('Louis'), ['l', 'U', 'i', 's']);
eq('Yann : y consonne', toRunes('Yann', 'ancien'), 'ᛃᚨᚾ');
eq('Ragnhild ancien', toRunes('Ragnhild', 'ancien'), 'ᚱᚨᚷᚾᛁᛚᛞ');
eq('Deux mots, séparateur', toRunes('Le Clan', 'recent'), 'ᛚᛁ᛫ᚴᛚᛅᚾ');
eq('Caractères ignorés', toRunes('  Max!! ', 'recent'), 'ᛘᛅᚴᛋ');

// Prix
const tee = { design: 'le-drakkar', support: 'tshirt' as const, color: 'Noir', size: 'M', quantity: 1 };
const c1 = priceCart([tee]);
eq('T-shirt seul : 39,90 € + 4,90 € de port', [c1.subtotalCents, c1.shippingCents, c1.totalCents], [3990, 490, 4480]);
const c2 = priceCart([{ design: 'le-drakkar', pack: 'kit-du-clan', color: 'Noir', size: 'L,M', quantity: 1 }]);
eq('Kit du Clan : 94,90 €, port offert', [c2.subtotalCents, c2.shippingCents], [9490, 0]);
const c3 = priceCart([{ design: 'ton-nom-en-runes', support: 'hoodie', color: 'Sable', size: 'XL', quantity: 1, personalization: 'Bjorn' }]);
eq('Sweat personnalisé : 69,90 + 5 €', c3.subtotalCents, 7490);
const mugRunes = { design: 'ton-nom-en-runes', support: 'mug' as const, color: 'Standard', size: 'Unique', quantity: 1, personalization: 'Bjorn' };
eq('Objet personnalisé : pas de supplément', priceCart([mugRunes]).subtotalCents, 2490);
const hoodieRunes = { design: 'ton-nom-en-runes', support: 'hoodie' as const, color: 'Noir', size: 'L', quantity: 1, personalization: 'Bjorn' };
const pc = priceCart([hoodieRunes, mugRunes]);
eq('Pack Création : -15 % sur sweat + mug du même prénom', [pc.packCreationActive, pc.subtotalCents, pc.discountCents], [true, 6367 + 2117, 7490 + 2490 - 6367 - 2117]);
eq('Pack Création : pas de remise entre deux prénoms différents', priceCart([hoodieRunes, { ...mugRunes, personalization: 'Leif' }]).discountCents, 0);
eq('Pack Création : 2 sweats identiques', priceCart([{ ...hoodieRunes, quantity: 2 }]).subtotalCents, 6367 * 2);
throws('Bouclier sans création enregistrée refusé', () => priceCart([{ design: 'bouclier-du-clan', support: 'canvas', color: 'Standard', size: '30×40', quantity: 1 }]));
eq('Bouclier avec création', priceCart([{ design: 'bouclier-du-clan', support: 'canvas', color: 'Standard', size: '30×40', quantity: 1, creation: '0b7c5a7e-1d2f-4c3b-9a8e-123456789abc', personalization: 'Clan Ulfson' }]).subtotalCents, 5990);
throws('Identifiant de création invalide refusé', () => priceCart([{ ...hoodieRunes, creation: 'abc' }]));
throws('Design inconnu refusé', () => priceCart([{ ...tee, design: 'pirate' }]));
throws('Taille inconnue refusée', () => priceCart([{ ...tee, size: 'XXXXL' }]));
throws('Personnalisation sur un design non personnalisable refusée', () => priceCart([{ ...tee, personalization: 'Leif' }]));
throws('Panier vide refusé', () => priceCart([]));

// Description riche : seules les balises de mise en forme passent.
eq('Description : script retiré', sanitizeHtml('<p>Salut</p><script>alert(1)</script>'), '<p>Salut</p>');
eq('Description : attribut onclick retiré', sanitizeHtml('<p onclick="x()">Hop</p>'), '<p>Hop</p>');
eq('Description : lien javascript refusé', sanitizeHtml('<a href="javascript:alert(1)">x</a>'), '<a>x</a>');
eq('Description : b → strong, h1 → h2', sanitizeHtml('<h1>T</h1><b>g</b>'), '<h2>T</h2><strong>g</strong>');
eq('Description : texte brut → paragraphes', sanitizeHtml('Un\n\nDeux'), '<p>Un</p><p>Deux</p>');
eq('Description : texte pour Google', plainText('<h2>Titre</h2><p>Un <strong>mot</strong></p>'), 'Titre Un mot');

// Analyse SEO
eq('SEO : mot-clé tiré du titre', keywordTerms('Sweat à capuche Loup de Fenrir'), ['sweat', 'capuche', 'loup', 'fenrir']);
eq('SEO : titre Google vide → titre de la pièce', autoSeo({ title: 'Loup de Fenrir', seoTitle: '', seoDescription: '', descriptionHtml: '<p>Un loup.</p>' }), { seoTitle: 'Loup de Fenrir', seoDescription: 'Un loup.' });
const weak = analyzeSeo({ title: 'Hoodie', seoTitle: '', seoDescription: '', descriptionHtml: '', slug: '', tags: [], photos: 0, printful: true });
const good = analyzeSeo({ title: 'Sweat à capuche Loup de Fenrir', seoTitle: 'Sweat à capuche Loup de Fenrir – Collection Totem', seoDescription: 'Sweat à capuche Loup de Fenrir de la collection Totem : une pièce viking à porter fièrement, en coloris noir, du XS au 3XL.', descriptionHtml: '<p>Ce sweat à capuche Loup de Fenrir t’accompagne. ' + 'mot '.repeat(130) + '</p><h2>Le loup</h2><ul><li>a</li></ul>', slug: 'sweat-capuche-loup-fenrir', tags: ['loup', 'viking', 'hiver'], photos: 1, printful: true });
eq('SEO : fiche vide = score faible', weak.score < 30, true);
eq('SEO : fiche soignée = 100', good.score, 100);

// Pièces créées dans Printful : prix du site, variante réelle, aucune confiance dans le navigateur.
registerPieces([{ id: 101, title: 'Loup de Fenrir', line: 'totem', support: 'hoodie', variants: [{ id: 900, color: 'Black', size: 'M' }, { id: 901, color: 'Black', size: 'XL' }] }, { id: 102, title: 'Sans collection', line: null, support: 'hoodie', variants: [{ id: 1, color: 'Black', size: 'M' }] }]);
registerPieces([{ id: 101, title: 'Loup de Fenrir', line: 'totem', support: 'hoodie', variants: [{ id: 900, color: 'Black', size: 'M' }, { id: 901, color: 'Black', size: 'XL' }] }, { id: 102, title: 'Sans collection', line: null, support: 'hoodie', variants: [{ id: 1, color: 'Black', size: 'M' }] },
  { id: 5001, title: 'Corne en stock', line: 'north', support: 'mug', source: 'stock', slug: 'corne-en-stock', priceCents: 3500, stock: 2, variants: [{ id: 0, color: 'Standard', size: 'Unique' }] }]);
const st = priceCart([{ design: 'corne-en-stock', support: 'mug', color: 'Standard', size: 'Unique', quantity: 2 }]);
eq('Pièce en stock : prix choisi, marquée stock, jamais de variante Printful', [st.lines[0].unitCents, st.lines[0].stock, st.lines[0].variant], [3500, true, undefined]);
throws('Pièce en stock : quantité au-delà du stock refusée', () => priceCart([{ design: 'corne-en-stock', support: 'mug', color: 'Standard', size: 'Unique', quantity: 3 }]));
// Frais de port réglables (Paramètres › Expédition)
registerPrices([{ key: 'shipping', cents: 690 }, { key: 'free-shipping', cents: 5000 }]);
const small = priceCart([{ design: 'corne-en-stock', support: 'mug', color: 'Standard', size: 'Unique', quantity: 1 }]);
eq('Port réglé à 6,90 € sous le seuil', small.shippingCents, 690);
eq('Livraison offerte dès le seuil réglé (50 €)', priceCart([{ design: 'corne-en-stock', support: 'mug', color: 'Standard', size: 'Unique', quantity: 2 }]).shippingCents, 0);
registerPrices([{ key: 'shipping', cents: 490 }, { key: 'free-shipping', cents: 6900 }]);

const pf1 = priceCart([{ design: 'pf-101', support: 'hoodie', color: 'Black', size: 'XL', quantity: 1 }]);
eq('Pièce Printful : prix du site (69,90 €) et variante Printful', [pf1.subtotalCents, pf1.lines[0].variant], [6990, 901]);
throws('Pièce Printful : taille inexistante refusée', () => priceCart([{ design: 'pf-101', support: 'hoodie', color: 'Black', size: 'S', quantity: 1 }]));
throws('Pièce Printful : couleur inexistante refusée', () => priceCart([{ design: 'pf-101', support: 'hoodie', color: 'Noir', size: 'M', quantity: 1 }]));
throws('Pièce Printful : support non proposé refusé', () => priceCart([{ design: 'pf-101', support: 'tshirt', color: 'Black', size: 'M', quantity: 1 }]));
throws('Pièce sans collection reconnue : non vendue', () => priceCart([{ design: 'pf-102', support: 'hoodie', color: 'Black', size: 'M', quantity: 1 }]));

console.log(failed ? `\n${failed} test(s) en échec` : '\nTous les tests passent');
process.exit(failed ? 1 : 0);
