// Fichiers d'impression des créations clients, dessinés dans le navigateur (le Worker ne sait pas dessiner).
// Trois versions : « light » (encre claire, pour pièces foncées), « dark » (encre foncée, pour pièces claires),
// « poster » (fond de couleur, pour affiche et toile). Tous à fond transparent sauf « poster ».
import type { Creation } from './creation';

export type ArtVariant = 'light' | 'dark' | 'poster';
const INK = { light: '#efe4cf', dark: '#1b1a17' } as const;
const SIZE = 2400;

async function fontsReady() {
  await Promise.all([document.fonts.load("100px 'Noto Sans Runic'", 'ᚠᚢᚦ'), document.fonts.load("100px 'Cinzel'"), document.fonts.load("800 100px 'Big Shoulders Display'")]).catch(() => undefined);
}

function fit(ctx: CanvasRenderingContext2D, text: string, family: string, max: number, maxWidth: number, weight = '') {
  let size = max;
  do { ctx.font = `${weight} ${size}px ${family}`.trim(); size -= 6; } while (ctx.measureText(text).width > maxWidth && size > 30);
}

async function shieldImage(): Promise<HTMLImageElement | null> {
  const svg = document.querySelector<SVGSVGElement>('#shield-app svg');
  if (!svg) return null;
  const clone = svg.cloneNode(true) as SVGSVGElement;
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.querySelectorAll<SVGGElement>('g[data-animal],#quarters,#bands').forEach((g) => { if (g.style.display === 'none') g.remove(); });
  clone.setAttribute('width', '1400'); clone.setAttribute('height', '1400');
  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(clone)], { type: 'image/svg+xml' }));
  const img = new Image();
  await new Promise<void>((ok, ko) => { img.onload = () => ok(); img.onerror = () => ko(new Error('Bouclier illisible')); img.src = url; });
  URL.revokeObjectURL(url);
  return img;
}

export async function renderArt(c: Creation, variant: ArtVariant): Promise<Blob> {
  await fontsReady();
  const poster = variant === 'poster';
  const W = poster ? 1800 : SIZE, H = SIZE;
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  if (poster) { ctx.fillStyle = c.bg; ctx.fillRect(0, 0, W, H); }
  const ink = poster ? c.ink : INK[variant];
  const p = c.params as Record<string, unknown>;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const runic = "'Noto Sans Runic', serif";
  const cx = W / 2;
  const line = (text: string, y: number, family: string, max: number, widthRatio = 0.8, weight = '', alpha = 1) => {
    ctx.globalAlpha = alpha; ctx.fillStyle = ink; fit(ctx, text, family, max, W * widthRatio, weight); ctx.fillText(text, cx, y); ctx.globalAlpha = 1;
  };

  if (c.generator === 'bouclier') {
    const img = await shieldImage();
    const s = Math.min(W * 0.84, H * 0.62);
    if (img) ctx.drawImage(img, cx - s / 2, H * 0.08, s, s);
    line(c.runes, H * 0.8, runic, 260, 0.8);
    line(c.label.toUpperCase(), H * 0.9, "'Cinzel', serif", 150, 0.78, '700');
  } else if (c.generator === 'arbre') {
    const parents = (p.parents as string[] | undefined) ?? [];
    const kids = (p.kids as string[] | undefined) ?? [];
    line(c.runes, H * 0.26, runic, 420, 0.84);
    line(c.label.toUpperCase(), H * 0.4, "'Cinzel', serif", 200, 0.8, '700');
    if (p.year) line(`FONDÉ EN ${String(p.year)}`, H * 0.48, "'Inter', sans-serif", 80, 0.6, '600', 0.8);
    if (parents.length) line(parents.join('  &  '), H * 0.6, "'Cinzel', serif", 130, 0.8, '600');
    if (kids.length) line(kids.join('  ·  '), H * 0.72, "'Inter', sans-serif", 100, 0.86, '600', 0.9);
  } else if (c.generator === 'nom-viking') {
    const name = String(p.name ?? c.label);
    line(c.runes, H * 0.34, runic, 520, 0.84);
    line(name.toUpperCase(), H * 0.52, "'Big Shoulders Display', sans-serif", 360, 0.8, '800');
    line(`${String(p.patronym ?? '')}, ${String(p.nickname ?? '')}`, H * 0.65, "'Inter', sans-serif", 110, 0.84, '600', 0.9);
  } else {
    line(c.runes, H * 0.42, runic, 560, 0.86);
    ctx.fillStyle = ink; ctx.fillRect(cx - 160, H * 0.54, 320, 6);
    line(String(p.name ?? c.label).toUpperCase(), H * 0.62, "'Cinzel', serif", 230, 0.8, '600');
  }
  return await new Promise<Blob>((ok, ko) => canvas.toBlob((b) => (b ? ok(b) : ko(new Error('Image impossible'))), 'image/png'));
}

const toBase64 = async (b: Blob) => {
  const bytes = new Uint8Array(await b.arrayBuffer());
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};

const uploaded = new Set<string>();
/** Envoie les trois fichiers d'impression d'une création (une seule fois par création et par réglage). */
export async function uploadArt(api: string, creationId: string, c: Creation): Promise<boolean> {
  const key = `${creationId}|${JSON.stringify(c.params)}`;
  if (uploaded.has(key)) return true;
  try {
    for (const variant of ['dark', 'light', 'poster'] as ArtVariant[]) {
      const res = await fetch(`${api}/api/creations/art`, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ creation: creationId, variant, data: await toBase64(await renderArt(c, variant)) }),
      });
      if (!res.ok) return false;
    }
    uploaded.add(key);
    return true;
  } catch { return false; }
}
