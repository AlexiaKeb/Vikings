// Aperçus produit : le design est posé sur un dessin du vêtement ou de l'objet, dans sa vraie zone d'impression.
// Illustrations générées par le code (aucune image à héberger). Elles seront remplacées par les photos
// réelles du fournisseur dès que les fichiers d'impression existeront (voir README, « Aperçus produit »).
import type { SupportId } from '../../shared/catalog';
import { toRunes } from '../../shared/runes';
import { COLOR_HEX, isLightColor } from '../../shared/catalog';

const GARMENT: Record<string, { fill: string; shade: string; ink: string }> = {
  'Noir': { fill: '#1f2123', shade: '#34383b', ink: '#efe4cf' },
  'Vert forêt': { fill: '#34472f', shade: '#4a6044', ink: '#f4efe6' },
  'Sable': { fill: '#d9c9aa', shade: '#bfae8d', ink: '#2a251c' },
};
const mix = (hex: string, to: number, amt: number) => {
  const n = parseInt(hex.replace('#', '').padEnd(6, '0').slice(0, 6), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.round(v + (to - v) * amt));
  return `#${ch.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
};
/** Couleurs d'une pièce : les trois d'origine, sinon calculées depuis la couleur choisie dans Variantes Printful. */
const garment = (c: string) => {
  if (GARMENT[c]) return GARMENT[c];
  const hex = COLOR_HEX[c];
  if (!hex) return GARMENT['Noir'];
  const light = isLightColor(c);
  return { fill: hex, shade: mix(hex, light ? 0 : 255, 0.14), ink: light ? '#2a251c' : '#f4efe6' };
};

// Zone d'impression (x, y, largeur, hauteur) dans un cadre de 400 × 500.
const AREA: Record<SupportId, [number, number, number, number]> = {
  tshirt: [140, 120, 120, 140], hoodie: [150, 160, 100, 110], sweat: [145, 120, 110, 140],
  mug: [122, 205, 136, 105], poster: [122, 125, 156, 200], canvas: [104, 112, 192, 256], tote: [128, 235, 144, 150],
};

/** Illustrations des designs, dessinées dans un carré de 100 × 100 avec `currentColor`. */
function tree(rootsAndCrown = true): string {
  const out: string[] = [];
  const branch = (x: number, y: number, len: number, ang: number, d: number) => {
    if (d === 0) return;
    const x2 = x + len * Math.sin(ang), y2 = y - len * Math.cos(ang);
    out.push(`<line x1="${x.toFixed(1)}" y1="${y.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke-width="${(d * 0.8 + 0.5).toFixed(1)}"/>`);
    branch(x2, y2, len * 0.74, ang - 0.55, d - 1);
    branch(x2, y2, len * 0.74, ang + 0.55, d - 1);
  };
  branch(50, 60, 17, 0, 6);
  if (rootsAndCrown) { branch(50, 60, 11, Math.PI - 0.5, 4); branch(50, 60, 11, Math.PI + 0.5, 4); branch(50, 60, 9, Math.PI, 3); }
  return `<g stroke="currentColor" stroke-linecap="round" fill="none">${out.join('')}</g>`;
}

const ART: Record<string, string> = {
  'le-drakkar': `<g fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
    <path d="M8 62 Q50 84 92 62 L88 60"/><path d="M8 62 Q2 46 12 36 Q10 44 17 48"/><path d="M50 14 V62"/>
    <path d="M50 17 L84 24 V52 L50 52 Z" fill="currentColor" fill-opacity=".18"/><path d="M50 30 H84 M50 41 H84"/>
    <path d="M12 90 q6 -6 12 0 t12 0 t12 0 t12 0 t12 0 t12 0" stroke-width="2"/></g>`,
  'yggdrasil': tree(),
  'bjorn-le-boulanger': `<g fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">
    <path d="M30 62 Q30 28 50 28 Q70 28 70 62 Z" fill="currentColor" fill-opacity=".18"/><path d="M30 54 H70"/>
    <path d="M30 48 Q12 46 14 26 Q22 38 32 40"/><path d="M70 48 Q88 46 86 26 Q78 38 68 40"/>
    <g transform="rotate(-28 50 80)"><rect x="14" y="72" width="72" height="15" rx="7.5" fill="currentColor" fill-opacity=".18"/><path d="M34 76 l5 7 M48 76 l5 7 M62 76 l5 7"/></g></g>`,
  'edition-fondateurs': `<g fill="none" stroke="currentColor" stroke-width="2.4"><circle cx="50" cy="50" r="40"/><circle cx="50" cy="50" r="33" stroke-width="1.2"/>
    <text x="50" y="59" text-anchor="middle" font-family="Noto Sans Runic" font-size="24" fill="currentColor" stroke="none" textLength="46" lengthAdjust="spacingAndGlyphs">ᚠᚢᚦ</text></g>`,
  'bouclier-du-clan': `<g fill="none" stroke="currentColor" stroke-width="2.4"><circle cx="50" cy="50" r="40" fill="currentColor" fill-opacity=".14"/><circle cx="50" cy="50" r="33" stroke-width="1.2"/>
    <path d="M50 17 V30 M50 70 V83 M17 50 H30 M70 50 H83 M26 26 L35 35 M74 26 L65 35 M26 74 L35 65 M74 74 L65 65" stroke-linecap="round"/><circle cx="50" cy="50" r="13" fill="currentColor"/></g>`,
  'nom-viking': `<g fill="none" stroke="currentColor" stroke-width="2"><path d="M18 14 H82 V78 L50 92 L18 78 Z" fill="currentColor" fill-opacity=".12"/><path d="M26 22 H74" />
    <text x="50" y="58" text-anchor="middle" font-family="Noto Sans Runic" font-size="26" fill="currentColor" stroke="none" textLength="48" lengthAdjust="spacingAndGlyphs">${toRunes('Ulf', 'recent')}</text></g>`,
  'arbre-du-clan': tree(),
  'phrase-en-runes': `<g fill="currentColor"><text x="50" y="42" text-anchor="middle" font-family="Noto Sans Runic" font-size="20" textLength="70" lengthAdjust="spacingAndGlyphs">ᚠᚢᚦᚬᚱᚴ</text><text x="50" y="66" text-anchor="middle" font-family="Noto Sans Runic" font-size="20" textLength="56" lengthAdjust="spacingAndGlyphs">ᚼᚾᛁᛅᛋ</text><rect x="30" y="76" width="40" height="2.4"/></g>`,
  'notre-saga': `<g fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="38" cy="50" r="18"/><circle cx="62" cy="50" r="18"/></g><text x="50" y="90" text-anchor="middle" font-family="Noto Sans Runic" font-size="12" fill="currentColor" textLength="50" lengthAdjust="spacingAndGlyphs">ᛋᚨᚴᚨ</text>`,
  'equipage-du-clan': `<g fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><circle cx="30" cy="44" r="9"/><circle cx="50" cy="38" r="10"/><circle cx="70" cy="44" r="9"/><path d="M14 74 Q30 56 46 74 M54 74 Q70 56 86 74 M30 80 Q50 62 70 80"/></g>`,
  'quel-viking-es-tu': `<g fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><circle cx="50" cy="50" r="36"/><path d="M38 40 Q38 28 50 28 Q62 28 62 40 Q62 48 50 54 V60"/></g><circle cx="50" cy="72" r="2.8" fill="currentColor"/>`,
  'ton-nom-en-runes': `<g fill="currentColor"><text x="50" y="56" text-anchor="middle" font-family="Noto Sans Runic" font-size="30" textLength="86" lengthAdjust="spacingAndGlyphs">${toRunes('Bjorn', 'recent')}</text>
    <rect x="12" y="68" width="76" height="2.4"/></g>`,
};
/** Design fourni sous forme de fichier : on pose le vrai PNG (version claire sur les pièces sombres). */
const FILE_ART: Record<string, (light: boolean) => string> = {
  valknut: (light) => `<image href="/designs/valknut-${light ? 'clair' : 'noir'}.png" x="0" y="0" width="100" height="100" preserveAspectRatio="xMidYMid meet"/>`,
};
const artFor = (slug: string, light = true) => FILE_ART[slug]?.(light) ?? ART[slug] ?? `<text x="50" y="62" text-anchor="middle" font-family="Noto Sans Runic" font-size="46" fill="currentColor">ᚱ</text>`;

/** Silhouette de la pièce. Retourne le SVG (fond, ombre, forme) sans le design. */
function body(support: SupportId, c: string): string {
  const g = garment(c);
  const S = `fill="${g.fill}" stroke="${g.shade}" stroke-width="2" stroke-linejoin="round"`;
  switch (support) {
    case 'tshirt': return `<path d="M128 70 L170 54 Q200 86 230 54 L272 70 L356 118 L326 176 L296 160 L296 420 L104 420 L104 160 L74 176 L44 118 Z" ${S}/>
      <path d="M170 54 Q200 90 230 54" fill="none" stroke="${g.shade}" stroke-width="5"/><path d="M104 160 V420 M296 160 V420" stroke="${g.shade}" stroke-width="1.5" opacity=".6"/>`;
    case 'sweat': return `<path d="M165 56 Q200 90 235 56 L272 68 L350 112 L372 330 L326 338 L298 200 L298 410 L102 410 L102 200 L74 338 L28 330 L50 112 L128 68 Z" ${S}/>
      <path d="M165 56 Q200 94 235 56" fill="none" stroke="${g.shade}" stroke-width="6"/><path d="M102 398 H298 M28 330 L74 338 M372 330 L326 338" stroke="${g.shade}" stroke-width="8"/>`;
    case 'hoodie': return `<path d="M142 50 Q200 18 258 50 L268 94 Q200 128 132 94 Z" ${S}/>
      <path d="M132 94 L98 106 L30 320 L76 336 L104 206 L104 420 L296 420 L296 206 L324 336 L370 320 L302 106 L268 94 Q200 128 132 94 Z" ${S}/>
      <path d="M140 330 H260 L274 392 H126 Z" fill="none" stroke="${g.shade}" stroke-width="2.5"/><path d="M186 112 V170 M214 112 V170" stroke="${g.shade}" stroke-width="3" stroke-linecap="round"/>
      <path d="M104 408 H296" stroke="${g.shade}" stroke-width="8"/>`;
    case 'mug': return `<path d="M270 205 q74 -2 70 55 q-4 56 -70 52" fill="none" stroke="#f6f3ec" stroke-width="22" stroke-linecap="round"/><path d="M270 205 q74 -2 70 55 q-4 56 -70 52" fill="none" stroke="#d8d2c4" stroke-width="2"/>
      <path d="M110 180 H270 V340 Q270 372 190 372 Q110 372 110 340 Z" fill="#f6f3ec" stroke="#d8d2c4" stroke-width="2"/><ellipse cx="190" cy="180" rx="80" ry="14" fill="#e7e1d3" stroke="#d8d2c4" stroke-width="2"/>`;
    case 'poster': return `<rect x="96" y="92" width="208" height="272" fill="#2b2622" stroke="#1a1612" stroke-width="2"/><rect x="108" y="104" width="184" height="248" fill="#f7f4ec"/>`;
    case 'canvas': return `<path d="M88 96 L312 96 L322 108 L322 392 L98 392 L88 380 Z" fill="#cfc7b4"/><rect x="88" y="96" width="224" height="284" fill="#f2ede2" stroke="#c8bfa9" stroke-width="2"/>`;
    case 'tote': return `<path d="M148 190 C148 70 252 70 252 190" fill="none" stroke="#c9b98f" stroke-width="12" stroke-linecap="round"/><path d="M100 180 H300 L312 446 H88 Z" fill="#e9dfc6" stroke="#cdbf9b" stroke-width="2"/>`;
  }
}

const OBJECT_INK = '#2a251c';

/** SVG complet d'un aperçu : fond de studio, pièce, design à sa place. */
export function mockupSvg(support: SupportId, color: string, slug: string): string {
  const isApparel = support === 'tshirt' || support === 'hoodie' || support === 'sweat';
  const ink = isApparel ? garment(color).ink : OBJECT_INK;
  const [x, y, w, h] = AREA[support];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 500" role="img" aria-label="Aperçu : ${slug} en ${support}" style="display:block;width:100%;height:auto">
    <defs><radialGradient id="bg-${support}" cx="50%" cy="40%" r="75%"><stop offset="0" stop-color="#5a615b"/><stop offset="1" stop-color="#2c302d"/></radialGradient></defs>
    <rect width="400" height="500" fill="url(#bg-${support})"/><ellipse cx="200" cy="470" rx="130" ry="10" fill="#000" opacity=".35"/>
    ${body(support, color)}
    <svg x="${x}" y="${y}" width="${w}" height="${h}" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid meet" style="color:${ink}">${artFor(slug, isApparel && !isLightColor(color))}</svg></svg>`;
}

/** Aperçu à afficher : la vraie photo Printful (vue n° `view`) si elle existe pour ce support et cette couleur, sinon l'illustration. */
export function mockupHtml(support: SupportId, color: string, slug: string, photos: Record<string, string[]> = {}, view = 0, alt?: string, eager = false): string {
  const isApparel = support === 'tshirt' || support === 'hoodie' || support === 'sweat';
  const list = photos[`${support}|${isApparel ? color : 'Standard'}`] ?? [];
  const url = list[view] ?? list[0];
  return url
    ? `<img src="${url}" alt="${(alt ?? `Aperçu ${slug} en ${support}`).replace(/"/g, '&quot;')}" loading="${eager ? 'eager' : 'lazy'}" decoding="async" style="display:block;width:100%;aspect-ratio:4/5;object-fit:cover;background:#fff">`
    : mockupSvg(support, color, slug);
}

/** Toutes les vues disponibles (photos) pour ce support et cette couleur. */
export function mockupViews(support: SupportId, color: string, photos: Record<string, string[]> = {}): string[] {
  const isApparel = support === 'tshirt' || support === 'hoodie' || support === 'sweat';
  return photos[`${support}|${isApparel ? color : 'Standard'}`] ?? [];
}
