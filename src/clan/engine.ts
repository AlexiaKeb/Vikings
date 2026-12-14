// Moteur de composition « Crée ton clan » : un seul code dessine l'aperçu, le fichier d'impression et le contrôle qualité.
// Aucune illustration n'est déformée : chaque image est mise à l'échelle uniformément (contain), jamais étirée.
import { ANIMALS, SYMBOLS, MOTTO_MAX, NAME_MAX, clamp, paletteById, type Asset, type ClanParams } from './library';
import { toRunes } from '../../shared/runes';
import { drawMedallion, drawRing, drawRule } from './ornaments';

export type Variant = 'light' | 'dark' | 'poster';
export interface QcItem { level: 'ok' | 'warn' | 'error'; label: string; detail: string }
export interface ClanRender { canvas: HTMLCanvasElement; qc: QcItem[] }

export const sizeFor = (variant: Variant) => ({ W: variant === 'poster' ? 1800 : 2400, H: 2400 });

const FONTS = ["100px 'Noto Sans Runic'", "400 100px 'Anton'", "700 100px 'Space Grotesk'", "600 100px 'Space Grotesk'"];
export async function fontsReady() { await Promise.all(FONTS.map((f) => document.fonts.load(f, 'AaÉᚠᚢᚦ'))).catch(() => undefined); }

interface Loaded { canvas: HTMLCanvasElement; box: [number, number, number, number]; natW: number; natH: number }
const cache = new Map<string, Promise<Loaded | null>>();
/** Charge une illustration, mesure son contour utile (pour la centrer sans la rogner) et la teinte si c'est un trait. */
function loadAsset(a: Asset, ink: string): Promise<Loaded | null> {
  const key = `${a.file}|${a.mode === 'ink' ? ink : ''}`;
  if (!cache.has(key)) cache.set(key, new Promise((ok) => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
      const x = c.getContext('2d', { willReadFrequently: true })!; x.drawImage(img, 0, 0);
      const d = x.getImageData(0, 0, c.width, c.height).data;
      let x0 = c.width, y0 = c.height, x1 = 0, y1 = 0;
      for (let yy = 0; yy < c.height; yy++) for (let xx = 0; xx < c.width; xx++) if (d[(yy * c.width + xx) * 4 + 3] > 24) { if (xx < x0) x0 = xx; if (xx > x1) x1 = xx; if (yy < y0) y0 = yy; if (yy > y1) y1 = yy; }
      if (x1 <= x0 || y1 <= y0) return ok(null);
      if (a.mode === 'ink') { x.globalCompositeOperation = 'source-in'; x.fillStyle = ink; x.fillRect(0, 0, c.width, c.height); }
      ok({ canvas: c, box: [x0, y0, x1 - x0 + 1, y1 - y0 + 1], natW: x1 - x0 + 1, natH: y1 - y0 + 1 });
    };
    img.onerror = () => ok(null);
    img.src = a.file;
  }));
  return cache.get(key)!;
}

/** Dessine l'image dans un cadre, à l'échelle uniforme. Renvoie le facteur d'agrandissement par rapport au fichier d'origine. */
function drawContain(ctx: CanvasRenderingContext2D, l: Loaded, cx: number, cy: number, boxW: number, boxH: number) {
  const [sx, sy, sw, sh] = l.box;
  const k = Math.min(boxW / sw, boxH / sh);
  ctx.drawImage(l.canvas, sx, sy, sw, sh, cx - (sw * k) / 2, cy - (sh * k) / 2, sw * k, sh * k);
  return k;
}

function fitText(ctx: CanvasRenderingContext2D, text: string, family: string, weight: string, max: number, maxW: number, spacing: string) {
  let size = max;
  (ctx as any).letterSpacing = spacing;
  do { ctx.font = `${weight} ${size}px ${family}`; if (ctx.measureText(text).width <= maxW) break; size -= 4; } while (size > 20);
  return size;
}

export function normalise(p: Partial<ClanParams>): ClanParams {
  return { v: 2, clan: clamp(p.clan, NAME_MAX), animal: String(p.animal ?? ''), symbol: String(p.symbol ?? ''), palette: String(p.palette ?? ''), motto: clamp(p.motto, MOTTO_MAX) };
}

export async function renderClan(input: Partial<ClanParams>, variant: Variant): Promise<ClanRender> {
  await fontsReady();
  const p = normalise(input);
  const { W, H } = sizeFor(variant);
  const pal = paletteById(p.palette);
  const colors = variant === 'dark' ? pal.onLight : pal.onDark;
  const { ink, accent } = colors;
  const qc: QcItem[] = [];

  const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  if (variant === 'poster') { ctx.fillStyle = pal.garment; ctx.fillRect(0, 0, W, H); }
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';

  const cx = W / 2, R = Math.min(W * 0.37, H * 0.28), cy = H * 0.37;
  drawRing(ctx, cx, cy, R, ink, accent);

  // Animal totem (obligatoire).
  const animal = ANIMALS.find((a) => a.id === p.animal);
  let worst = 0, worstName = '';
  const note = (name: string, k: number, l: Loaded) => { if (k > worst) { worst = k; worstName = `${name} : ${l.natW} px d’origine pour ${Math.round(l.natW * k)} px imprimés`; } };
  if (!animal) {
    // Version « runes » : ton nom écrit en runes au centre de l'anneau. Rien que du texte, donc net à toute taille.
    const runes = toRunes(p.clan, 'recent') || 'ᚴᛚᛅᚾ';
    const maxW = (R - 70) * 2 * 0.98;
    const words = runes.split(' ').length > 1 ? runes.split(' ') : [runes];
    const lines = words.length > 1 ? [words.slice(0, Math.ceil(words.length / 2)).join(' '), words.slice(Math.ceil(words.length / 2)).join(' ')] : runes.length > 7 ? [runes.slice(0, Math.ceil(runes.length / 2)), runes.slice(Math.ceil(runes.length / 2))] : [runes];
    ctx.fillStyle = ink; (ctx as any).letterSpacing = '0.12em';
    let size = lines.length > 1 ? 330 : 420;
    do { ctx.font = `${size}px 'Noto Sans Runic', serif`; size -= 8; } while (Math.max(...lines.map((l) => ctx.measureText(l).width)) > maxW && size > 60);
    lines.forEach((l, i) => ctx.fillText(l, cx, cy + (i - (lines.length - 1) / 2) * size * 1.25));
    (ctx as any).letterSpacing = '0px';
    qc.push({ level: 'ok', label: 'Composition', detail: 'Nom en runes : texte vectoriel, aucune illustration à agrandir.' });
  } else {
    const l = await loadAsset(animal, ink);
    if (!l) qc.push({ level: 'error', label: 'Animal totem', detail: `Illustration introuvable (${animal.file}).` });
    else { const k = drawContain(ctx, l, cx, cy, (R - 55) * 2, (R - 55) * 2); note(animal.label, k, l); }
  }
  // Symbole (facultatif), intégré dans un médaillon sur l'anneau.
  const symbol = SYMBOLS.find((s) => s.id === p.symbol);
  if (p.symbol && !symbol) qc.push({ level: 'error', label: 'Symbole', detail: 'Symbole inconnu.' });
  if (symbol) {
    const l = await loadAsset(symbol, ink);
    if (!l) qc.push({ level: 'error', label: 'Symbole', detail: `Illustration introuvable (${symbol.file}).` });
    else {
      const r = H * 0.062; drawMedallion(ctx, cx, cy + R, r, ink, accent);
      const k = drawContain(ctx, l, cx, cy + R, (r - 26) * 2, (r - 26) * 2); note(symbol.label, k, l);
    }
  }
  // Nom du clan.
  const name = p.clan.toUpperCase();
  let nameSize = 0, mottoSize = 0;
  ctx.fillStyle = ink;
  if (!name) qc.push({ level: 'error', label: 'Nom du clan', detail: 'Le nom est vide.' });
  else { nameSize = fitText(ctx, name, "'Anton', Impact, sans-serif", '400', 300, W * 0.86, '0.04em'); ctx.fillText(name, cx, H * 0.805); }
  drawRule(ctx, cx, H * 0.885, W * 0.3, accent);
  if (p.motto) { ctx.fillStyle = accent === pal.onDark.accent || variant !== 'dark' ? ink : ink; mottoSize = fitText(ctx, p.motto.toUpperCase(), "'Space Grotesk', sans-serif", '600', 92, W * 0.84, '0.16em'); ctx.fillText(p.motto.toUpperCase(), cx, H * 0.935); }
  (ctx as any).letterSpacing = '0px';

  // ---- Contrôle qualité ----
  qc.unshift({ level: 'ok', label: 'Dimensions', detail: `${W} × ${H} px (≈ 200 dpi sur ${Math.round((W / 200) * 2.54)} × ${Math.round((H / 200) * 2.54)} cm)` });
  if (worst > 0) {
    const level = worst > 2 ? 'error' : worst > 1.15 ? 'warn' : 'ok';
    qc.push({ level, label: 'Résolution des illustrations', detail: level === 'ok' ? 'Illustrations en résolution native.' : `${worstName} (×${worst.toFixed(1)}). Un agrandissement n’ajoute pas de détail : fournis une version plus grande.` });
  }
  if (name) qc.push({ level: nameSize < 110 ? 'warn' : 'ok', label: 'Lisibilité du nom', detail: nameSize < 110 ? `Nom très réduit (${nameSize} px) : raccourcis-le.` : `Nom en ${nameSize} px, lisible à l’impression.` });
  if (p.motto) qc.push({ level: mottoSize < 52 ? 'warn' : 'ok', label: 'Lisibilité de la devise', detail: mottoSize < 52 ? `Devise très réduite (${mottoSize} px).` : `Devise en ${mottoSize} px.` });

  // Transparence, fond parasite et zone d'impression : on mesure le résultat réel, pas l'intention.
  const probe = document.createElement('canvas'); const PW = 300, PH = Math.round((PW * H) / W); probe.width = PW; probe.height = PH;
  const px = probe.getContext('2d', { willReadFrequently: true })!; px.drawImage(canvas, 0, 0, PW, PH);
  const d = px.getImageData(0, 0, PW, PH).data;
  let minX = PW, minY = PH, maxX = 0, maxY = 0, edge = 0;
  for (let y = 0; y < PH; y++) for (let x = 0; x < PW; x++) {
    const a = d[(y * PW + x) * 4 + 3];
    if (a > 40) { if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y; }
    if ((x < 2 || y < 2 || x >= PW - 2 || y >= PH - 2) && a > 8) edge++;
  }
  if (variant === 'poster') qc.push({ level: 'ok', label: 'Fond', detail: 'Version affiche : fond de couleur voulu.' });
  else qc.push({ level: edge === 0 ? 'ok' : 'error', label: 'Transparence', detail: edge === 0 ? 'Fond transparent, aucun fond parasite aux bords.' : 'Des pixels opaques touchent le bord : fond parasite.' });
  const mx = (minX / PW) * 100, my = (minY / PH) * 100, mxr = ((PW - 1 - maxX) / PW) * 100, myb = ((PH - 1 - maxY) / PH) * 100;
  const safe = Math.min(mx, my, mxr, myb) >= 4;
  qc.push({ level: safe ? 'ok' : 'warn', label: 'Zone d’impression', detail: safe ? 'Composition entièrement dans la zone imprimable (marge ≥ 4 %).' : 'La composition touche le bord de la zone imprimable.' });
  qc.push({ level: 'ok', label: 'Déformation', detail: 'Aucune : les illustrations sont mises à l’échelle sans étirement.' });
  return { canvas, qc };
}

export const toBlob = (c: HTMLCanvasElement) => new Promise<Blob>((ok, ko) => c.toBlob((b) => (b ? ok(b) : ko(new Error('Image impossible'))), 'image/png'));
export const qcOk = (qc: QcItem[]) => !qc.some((q) => q.level === 'error');
