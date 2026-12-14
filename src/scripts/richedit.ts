// Éditeur de texte simple pour le back-office (titres, gras, listes, liens) et envoi d'images.
// Le HTML passe par sanitizeHtml (liste blanche de balises) : jamais de données clients, jamais de script.
import { sanitizeHtml } from '../../shared/richtext';
import { adminApi, el } from './admin';

export function richEditor(initial: string, onInput?: () => void) {
  const area = el('div', { contentEditable: 'true', style: 'min-height:150px;padding:10px 12px;border:1px solid #c9c9c9;border-radius:0 0 8px 8px;background:#fff;font-size:14px;line-height:1.6;outline:none' }) as HTMLDivElement;
  area.innerHTML = sanitizeHtml(initial);
  const tool = (label: string, title: string, run: () => void) => {
    const b = el('button', { type: 'button', title, textContent: label, style: 'padding:4px 9px;border:1px solid #d5d5d5;border-radius:6px;background:#fff;cursor:pointer;font:600 13px Inter,sans-serif' });
    b.addEventListener('mousedown', (e) => e.preventDefault());
    b.addEventListener('click', () => { area.focus(); run(); onInput?.(); });
    return b;
  };
  const cmd = (c: string, v?: string) => () => { document.execCommand(c, false, v); };
  const bar = el('div', { style: 'display:flex;gap:6px;flex-wrap:wrap;padding:8px;border:1px solid #c9c9c9;border-bottom:0;border-radius:8px 8px 0 0;background:#f6f6f6' },
    tool('Paragraphe', 'Texte normal', cmd('formatBlock', 'p')), tool('Titre 1', 'Grand titre', cmd('formatBlock', 'h2')), tool('Titre 2', 'Titre moyen', cmd('formatBlock', 'h3')), tool('Titre 3', 'Petit titre', cmd('formatBlock', 'h4')),
    tool('G', 'Gras', cmd('bold')), tool('I', 'Italique', cmd('italic')), tool('• Liste', 'Liste à puces', cmd('insertUnorderedList')), tool('1. Liste', 'Liste numérotée', cmd('insertOrderedList')), tool('Citation', 'Citation', cmd('formatBlock', 'blockquote')),
    tool('Lien', 'Ajouter un lien', () => { const u = prompt('Adresse du lien (https://… ou /page)'); if (u) document.execCommand('createLink', false, u); }), tool('Effacer', 'Retirer la mise en forme', cmd('removeFormat')));
  area.addEventListener('input', () => onInput?.());
  return { box: el('div', {}, bar, area), area, html: () => sanitizeHtml(area.innerHTML), set: (h: string) => { area.innerHTML = sanitizeHtml(h); } };
}

/** Réduit la photo (1 600 px, JPEG) puis l'envoie dans le stockage du site. Retourne son adresse. */
export async function uploadImage(file: File): Promise<string> {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const cv = document.createElement('canvas'); cv.width = Math.round(bmp.width * k); cv.height = Math.round(bmp.height * k);
  cv.getContext('2d')!.drawImage(bmp, 0, 0, cv.width, cv.height);
  const blob = await new Promise<Blob | null>((ok) => cv.toBlob(ok, 'image/jpeg', 0.85));
  if (!blob) throw new Error('Image illisible');
  const data = await new Promise<string>((ok) => { const fr = new FileReader(); fr.onload = () => ok(String(fr.result).split(',')[1]); fr.readAsDataURL(blob); });
  return (await adminApi<{ url: string }>('/pieces/image', { type: 'image/jpeg', data })).url;
}
