// Styles communs à tous les créateurs : un cadre et une encre. Ils s'appliquent au fichier d'impression
// (même code que l'aperçu) et sont enregistrés dans les réglages de la création.
import type { Creation } from './creation';

export const FRAMES = [['simple', 'Épuré'], ['reperes', 'Repères'], ['fin', 'Filet'], ['etiquette', 'Étiquette']] as const;
export const TONES = [['ivoire', 'Os'], ['braise', 'Braise'], ['glace', 'Glace']] as const;
export const EMBLEMS = [['aucun', 'Aucun'], ['loup', 'Loup'], ['drakkar', 'Drakkar'], ['arbre', 'Arbre de vie']] as const;
export type Frame = (typeof FRAMES)[number][0];
export type Tone = 'ivoire' | 'braise' | 'glace' | 'or' | 'rouge';

// Encre selon la couleur de la pièce : « light » sur pièce foncée, « dark » sur pièce claire, « poster » sur fond de couleur.
// « or » et « rouge » restent reconnus pour les anciennes créations.
export const TONE_INK: Record<Tone, { light: string; dark: string; poster: string | null }> = {
  ivoire: { light: '#efe9dd', dark: '#111315', poster: null },
  braise: { light: '#ff5a2c', dark: '#c2370f', poster: '#ff5a2c' },
  glace: { light: '#8fd3ff', dark: '#1f6fa3', poster: '#8fd3ff' },
  or: { light: '#c9a24b', dark: '#7a5a14', poster: '#c9a24b' },
  rouge: { light: '#d9573f', dark: '#9b2d20', poster: '#d9573f' },
};
// Anciens styles (cadre, plaque, frise) : traduits en styles actuels.
const FRAME_ALIAS: Record<string, string> = { cadre: 'fin', plaque: 'reperes', frise: 'etiquette' };

const val = (name: string) => document.querySelector<HTMLInputElement>(`[name=${name}]:checked`)?.value;

/** Lit le style choisi sur la page et le range dans les réglages de la création. */
export function applyArtStyle(c: Creation): Creation {
  const frame = val('art-frame') as Frame | undefined, tone = val('art-tone') as Tone | undefined;
  const p = c.params as Record<string, unknown>;
  if (frame && frame !== 'simple') p.frame = frame; else delete p.frame;
  if (tone && tone !== 'ivoire') p.tone = tone; else delete p.tone;
  const emblem = val('art-emblem');
  if (emblem && emblem !== 'aucun') p.emblem = emblem; else delete p.emblem;
  return c;
}

/** Dessine le style autour du contenu : traits fins et géométriques, façon streetwear. */
export function drawFrame(ctx: CanvasRenderingContext2D, W: number, H: number, ink: string, frame: string) {
  frame = FRAME_ALIAS[frame] ?? frame;
  if (!frame || frame === 'simple') return;
  ctx.save(); ctx.strokeStyle = ink; ctx.fillStyle = ink; ctx.lineCap = 'butt';
  const m = Math.round(W * 0.06);
  if (frame === 'reperes') {
    // Quatre angles, comme des repères de coupe.
    const L = Math.round(W * 0.09); ctx.lineWidth = 9;
    for (const [x, y, dx, dy] of [[m, m, 1, 1], [W - m, m, -1, 1], [m, H - m, 1, -1], [W - m, H - m, -1, -1]] as const) {
      ctx.beginPath(); ctx.moveTo(x + dx * L, y); ctx.lineTo(x, y); ctx.lineTo(x, y + dy * L); ctx.stroke();
    }
  } else if (frame === 'fin') {
    ctx.lineWidth = 5; ctx.strokeRect(m, m, W - 2 * m, H - 2 * m);
  } else if (frame === 'etiquette') {
    // Filets en haut et en bas, avec une ligne de texte technique.
    ctx.lineWidth = 5;
    const top = m + 40, bot = H - m - 40;
    ctx.beginPath(); ctx.moveTo(m, top + 34); ctx.lineTo(W - m, top + 34); ctx.moveTo(m, bot - 34); ctx.lineTo(W - m, bot - 34); ctx.stroke();
    ctx.font = "500 44px 'JetBrains Mono', monospace"; ctx.textBaseline = 'middle';
    (ctx as any).letterSpacing = '0.14em';
    ctx.textAlign = 'left'; ctx.fillText('VIKING AVENUE', m, top); ctx.textAlign = 'right'; ctx.fillText('2026', W - m, top);
    ctx.textAlign = 'left'; ctx.fillText('FAIT POUR TOI', m, bot); ctx.textAlign = 'right'; ctx.fillText('1/1', W - m, bot);
  }
  ctx.restore();
}

const emblemCache = new Map<string, Promise<HTMLImageElement | null>>();
/** Emblème illustré (trait sombre, fond transparent), teinté à la couleur de l'encre. */
export async function emblemImage(name: string, ink: string): Promise<HTMLCanvasElement | null> {
  if (!/^[a-z-]{2,20}$/.test(name)) return null;
  if (!emblemCache.has(name)) emblemCache.set(name, new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = `/designs/emblemes/${name}.png`; }));
  const img = await emblemCache.get(name)!;
  if (!img) return null;
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
  const x = c.getContext('2d')!; x.drawImage(img, 0, 0); x.globalCompositeOperation = 'source-in'; x.fillStyle = ink; x.fillRect(0, 0, c.width, c.height);
  return c;
}
