// Fichiers d'impression des créations clients, dessinés dans le navigateur (le Worker ne sait pas dessiner).
// Trois versions : « light » (encre claire, pour pièces foncées), « dark » (encre foncée, pour pièces claires),
// « poster » (fond de couleur, pour affiche et toile). Tous à fond transparent sauf « poster ».
import type { Creation } from './creation';
import { applyArtStyle, drawFrame, emblemImage, TONE_INK, type Tone } from './artstyle';
import { renderClan, toBlob } from '../clan/engine';

export type ArtVariant = 'light' | 'dark' | 'poster';
const INK = { light: '#efe4cf', dark: '#1b1a17' } as const;
const SIZE = 2400;

async function fontsReady() {
  await Promise.all([document.fonts.load("100px 'Noto Sans Runic'", 'ᚠᚢᚦ'), document.fonts.load("700 100px 'Space Grotesk'"), document.fonts.load("500 40px 'JetBrains Mono'"), document.fonts.load("800 100px 'Big Shoulders Display'")]).catch(() => undefined);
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
  // « Crée ton clan » (v2) : moteur de composition dédié, le même que l'aperçu de la page.
  if (c.generator === 'bouclier' && (c.params as { v?: number }).v === 2) return toBlob((await renderClan(c.params as never, variant)).canvas);
  const poster = variant === 'poster';
  const W = poster ? 1800 : SIZE, H = SIZE;
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  if (poster) { ctx.fillStyle = c.bg; ctx.fillRect(0, 0, W, H); }
  const p = c.params as Record<string, unknown>;
  const tone = TONE_INK[(p.tone as Tone) in TONE_INK ? (p.tone as Tone) : 'ivoire'];
  const lightBg = /^#(?:[c-f][0-9a-f]){3}$/i.test(c.bg);
  const ink = poster ? (p.tone ? (lightBg ? tone.dark : (tone.poster ?? c.ink)) : c.ink) : (p.tone ? tone[variant as 'light' | 'dark'] : INK[variant as 'light' | 'dark']);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const runic = "'Noto Sans Runic', serif";
  const cx = W / 2;
  const line = (text: string, y: number, family: string, max: number, widthRatio = 0.8, weight = '', alpha = 1) => {
    ctx.globalAlpha = alpha; ctx.fillStyle = ink; (ctx as any).letterSpacing = family.includes('Space Grotesk') ? '0.08em' : '0px'; fit(ctx, text, family, max, W * widthRatio, weight); ctx.fillText(text, cx, y); (ctx as any).letterSpacing = '0px'; ctx.globalAlpha = 1;
  };

  const emb = p.emblem && c.generator !== 'bouclier' ? await emblemImage(String(p.emblem), ink) : null;
  if (emb) {
    const es = Math.min(W * 0.72, H * 0.45);
    ctx.drawImage(emb, cx - es / 2, H * 0.07, es, es);
    const k = 0.58; ctx.save(); ctx.translate(W * (1 - k) / 2, H * 0.47); ctx.scale(k, k);
  }
  if (c.generator === 'bouclier') {
    const img = await shieldImage();
    const s = Math.min(W * 0.84, H * 0.62);
    if (img) ctx.drawImage(img, cx - s / 2, H * 0.08, s, s);
    else { // vitrine : bouclier simple
      const y = H * 0.08 + s / 2; ctx.strokeStyle = ink; ctx.fillStyle = ink;
      ctx.lineWidth = 26; ctx.beginPath(); ctx.arc(cx, y, s / 2 - 20, 0, Math.PI * 2); ctx.stroke();
      ctx.lineWidth = 8; ctx.beginPath(); ctx.arc(cx, y, s / 2 - 90, 0, Math.PI * 2); ctx.stroke();
      for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4; ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * 90, y + Math.sin(a) * 90); ctx.lineTo(cx + Math.cos(a) * (s / 2 - 90), y + Math.sin(a) * (s / 2 - 90)); ctx.stroke(); }
      ctx.beginPath(); ctx.arc(cx, y, 90, 0, Math.PI * 2); ctx.fill();
    }
    line(c.runes, H * 0.8, runic, 260, 0.8);
    line(c.label.toUpperCase(), H * 0.9, "'Space Grotesk', sans-serif", 150, 0.78, '700');
  } else if (c.generator === 'arbre') {
    const parents = (p.parents as string[] | undefined) ?? [];
    const kids = (p.kids as string[] | undefined) ?? [];
    line(c.runes, H * 0.26, runic, 420, 0.84);
    line(c.label.toUpperCase(), H * 0.4, "'Space Grotesk', sans-serif", 200, 0.8, '700');
    if (p.year) line(`FONDÉ EN ${String(p.year)}`, H * 0.48, "'Inter', sans-serif", 80, 0.6, '600', 0.8);
    if (parents.length) line(parents.join('  &  '), H * 0.6, "'Space Grotesk', sans-serif", 130, 0.8, '600');
    if (kids.length) line(kids.join('  ·  '), H * 0.72, "'Inter', sans-serif", 100, 0.86, '600', 0.9);
  } else if (c.generator === 'nom-viking') {
    const name = String(p.name ?? c.label);
    line(c.runes, H * 0.34, runic, 520, 0.84);
    line(name.toUpperCase(), H * 0.52, "'Big Shoulders Display', sans-serif", 360, 0.8, '800');
    line(`${String(p.patronym ?? '')}, ${String(p.nickname ?? '')}`, H * 0.65, "'Inter', sans-serif", 110, 0.84, '600', 0.9);
  } else if (c.generator === 'phrase') {
    // Phrase libre : les runes d'abord (sur plusieurs lignes), le texte lisible en dessous.
    const text = String(p.text ?? c.label);
    const words = c.runes.split('᛫').filter(Boolean);
    const rows: string[] = []; let cur = '';
    ctx.font = `200px ${runic}`;
    for (const w of words) { const t = cur ? `${cur}᛫${w}` : w; if (cur && ctx.measureText(t).width > W * 0.8) { rows.push(cur); cur = w; } else cur = t; }
    if (cur) rows.push(cur);
    const lines = rows.slice(0, 4);
    const top = H * (0.5 - 0.09 * lines.length);
    lines.forEach((r, i) => line(r, top + i * 260, runic, 200, 0.84));
    ctx.fillStyle = ink; ctx.fillRect(cx - 160, top + lines.length * 260 + 20, 320, 6);
    line(text.toUpperCase(), top + lines.length * 260 + 140, "'Space Grotesk', sans-serif", 110, 0.82, '600', 0.9);
  } else if (c.generator === 'saga') {
    line(c.runes, H * 0.24, runic, 340, 0.84);
    ctx.fillStyle = ink; ctx.fillRect(cx - 160, H * 0.34, 320, 6);
    if (p.names) line(String(p.names).toUpperCase(), H * 0.45, "'Space Grotesk', sans-serif", 190, 0.82, '700');
    line(String(p.date ?? ''), H * 0.6, "'Big Shoulders Display', sans-serif", 330, 0.8, '800');
    if (p.place) line(String(p.place).toUpperCase(), H * 0.74, "'Inter', sans-serif", 110, 0.8, '600', 0.9);
    if (p.occasionLabel) line(String(p.occasionLabel).toUpperCase(), H * 0.84, "'Inter', sans-serif", 80, 0.7, '600', 0.7);
  } else if (c.generator === 'equipage') {
    const members = (p.members as string[] | undefined) ?? [];
    line(c.runes, H * 0.24, runic, 400, 0.84);
    line(c.label.toUpperCase(), H * 0.38, "'Space Grotesk', sans-serif", 190, 0.82, '700');
    ctx.fillStyle = ink; ctx.fillRect(cx - 160, H * 0.46, 320, 6);
    const rows: string[] = []; let cur = '';
    ctx.font = `600 110px 'Inter', sans-serif`;
    for (const m of members) { const t = cur ? `${cur}  ·  ${m}` : m; if (cur && ctx.measureText(t).width > W * 0.82) { rows.push(cur); cur = m; } else cur = t; }
    if (cur) rows.push(cur);
    rows.slice(0, 5).forEach((r, i) => line(r, H * 0.56 + i * 190, "'Inter', sans-serif", 110, 0.86, '600', 0.95));
  } else if (c.generator === 'quiz') {
    line(c.runes, H * 0.3, runic, 480, 0.84);
    ctx.fillStyle = ink; ctx.fillRect(cx - 160, H * 0.42, 320, 6);
    line(String(p.title ?? c.label).toUpperCase(), H * 0.54, "'Big Shoulders Display', sans-serif", 400, 0.82, '800');
    if (p.first) line(String(p.first).toUpperCase(), H * 0.68, "'Space Grotesk', sans-serif", 170, 0.8, '600');
    if (p.motto) line(String(p.motto), H * 0.8, "'Inter', sans-serif", 90, 0.8, '600', 0.85);
  } else {
    line(c.runes, H * 0.42, runic, 560, 0.86);
    ctx.fillStyle = ink; ctx.fillRect(cx - 160, H * 0.54, 320, 6);
    line(String(p.name ?? c.label).toUpperCase(), H * 0.62, "'Space Grotesk', sans-serif", 230, 0.8, '600');
  }
  if (emb) ctx.restore();
  drawFrame(ctx, W, H, ink, String(p.frame ?? ''));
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

/** Aperçu de la création, dessiné par le même code que le fichier d'impression (ce que tu vois est ce qui est imprimé). */
let previewTimer: ReturnType<typeof setTimeout> | undefined;
let previewUrl = '';
let lastPreview: [HTMLImageElement, Creation, ArtVariant] | null = null;
if (typeof window !== 'undefined') window.addEventListener('art:style', () => { if (lastPreview) previewInto(...lastPreview); });
export function previewInto(img: HTMLImageElement, c: Creation, variant: ArtVariant = 'poster') {
  applyArtStyle(c);
  lastPreview = [img, c, variant];
  clearTimeout(previewTimer);
  previewTimer = setTimeout(async () => {
    const blob = await renderArt(c, variant);
    const url = URL.createObjectURL(blob);
    img.src = url;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = url;
  }, 150);
}
