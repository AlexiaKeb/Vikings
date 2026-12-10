// Styles communs à tous les créateurs : un cadre et une encre. Ils s'appliquent au fichier d'impression
// (même code que l'aperçu) et sont enregistrés dans les réglages de la création.
import type { Creation } from './creation';

export const FRAMES = [['simple', 'Simple'], ['cadre', 'Cadre'], ['plaque', 'Plaque'], ['frise', 'Frise']] as const;
export const TONES = [['ivoire', 'Ivoire'], ['or', 'Or'], ['rouge', 'Rouge']] as const;
export const EMBLEMS = [['aucun', 'Aucun'], ['loup', 'Loup'], ['drakkar', 'Drakkar'], ['arbre', 'Arbre de vie']] as const;
export type Frame = (typeof FRAMES)[number][0];
export type Tone = (typeof TONES)[number][0];

// Encre selon la couleur de la pièce : « light » sur pièce foncée, « dark » sur pièce claire, « poster » sur fond de couleur.
export const TONE_INK: Record<Tone, { light: string; dark: string; poster: string | null }> = {
  ivoire: { light: '#efe4cf', dark: '#1b1a17', poster: null },
  or: { light: '#c9a24b', dark: '#7a5a14', poster: '#c9a24b' },
  rouge: { light: '#d9573f', dark: '#9b2d20', poster: '#d9573f' },
};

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

/** Dessine le cadre autour du contenu (marges de 5 %, le contenu reste à l'intérieur). */
export function drawFrame(ctx: CanvasRenderingContext2D, W: number, H: number, ink: string, frame: string) {
  if (!frame || frame === 'simple') return;
  ctx.save(); ctx.strokeStyle = ink; ctx.fillStyle = ink; ctx.globalAlpha = 0.95; ctx.lineJoin = 'round';
  const m = Math.round(W * 0.045);
  if (frame === 'cadre') {
    ctx.lineWidth = 14; ctx.strokeRect(m, m, W - 2 * m, H - 2 * m);
    ctx.lineWidth = 5; ctx.strokeRect(m + 34, m + 34, W - 2 * m - 68, H - 2 * m - 68);
    for (const [x, y] of [[m, m], [W - m, m], [m, H - m], [W - m, H - m]]) {
      ctx.save(); ctx.translate(x, y); ctx.rotate(Math.PI / 4); ctx.fillRect(-30, -30, 60, 60); ctx.restore();
    }
  } else if (frame === 'plaque') {
    const r = 140, x = m, y = m, w = W - 2 * m, h = H - 2 * m;
    const path = (i: number) => { ctx.beginPath(); ctx.roundRect(x + i, y + i, w - 2 * i, h - 2 * i, r - i); };
    ctx.lineWidth = 18; path(0); ctx.stroke();
    ctx.lineWidth = 5; path(44); ctx.stroke();
    for (const yy of [y, y + h]) { ctx.save(); ctx.translate(W / 2, yy); ctx.rotate(Math.PI / 4); ctx.fillRect(-26, -26, 52, 52); ctx.restore(); }
  } else if (frame === 'frise') {
    // Deux bandes de losanges et de traits en haut et en bas, façon bordure de tissage.
    const band = (y: number) => {
      ctx.lineWidth = 8; ctx.beginPath(); ctx.moveTo(m, y - 34); ctx.lineTo(W - m, y - 34); ctx.moveTo(m, y + 34); ctx.lineTo(W - m, y + 34); ctx.stroke();
      const step = 92; const n = Math.floor((W - 2 * m) / step);
      const start = (W - n * step) / 2 + step / 2;
      for (let i = 0; i < n; i++) { ctx.save(); ctx.translate(start + i * step, y); ctx.rotate(Math.PI / 4); ctx.fillRect(-15, -15, 30, 30); ctx.restore(); }
    };
    band(m + 40); band(H - m - 40);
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
