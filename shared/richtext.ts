// Description des pièces : un peu de mise en forme (titres, gras, listes, liens), rien d'autre.
// Le même nettoyage tourne à l'enregistrement (Worker) et à l'affichage (site) : aucun script ne peut passer.
const ALLOWED = new Set(['p', 'h2', 'h3', 'h4', 'strong', 'em', 'ul', 'ol', 'li', 'br', 'a', 'blockquote']);
const RENAME: Record<string, string> = { b: 'strong', i: 'em', div: 'p', h1: 'h2', h5: 'h4', h6: 'h4' };
const esc = (t: string) => t.replace(/&(?!(?:amp|lt|gt|quot|#39|nbsp);)/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Texte brut (ancienne description sans balise) → paragraphes. */
const fromPlain = (t: string) => t.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean).map((p) => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('');

export function sanitizeHtml(input: string): string {
  const src = String(input ?? '').trim();
  if (!src) return '';
  if (!/<[a-z!/]/i.test(src)) return fromPlain(src);
  let s = src.replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style|iframe|object|embed)\b[\s\S]*?<\/\1\s*>/gi, '');
  let out = '', last = 0;
  const re = /<(\/?)([a-z][a-z0-9]*)\b([^>]*)>/gi;
  for (let m = re.exec(s); m; m = re.exec(s)) {
    out += esc(s.slice(last, m.index).replace(/&nbsp;/g, ' '));
    last = m.index + m[0].length;
    const name = RENAME[m[2].toLowerCase()] ?? m[2].toLowerCase();
    if (!ALLOWED.has(name)) continue;
    if (m[1]) { out += `</${name}>`; continue; }
    if (name === 'a') {
      const href = /href\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(m[3]);
      const url = (href?.[1] ?? href?.[2] ?? '').trim().replace(/&amp;/g, '&');
      out += /^(https?:\/\/|mailto:|\/(?!\/))/i.test(url) ? `<a href="${esc(url).replace(/"/g, '&quot;')}"${/^https?:/i.test(url) ? ' target="_blank" rel="noopener nofollow"' : ''}>` : '<a>';
    } else out += `<${name}>`;
  }
  out += esc(s.slice(last).replace(/&nbsp;/g, ' '));
  return out.replace(/<(p|h2|h3|h4|li|strong|em)>\s*<\/\1>/g, '').trim();
}

/** Texte sans balise (pour Google et le balisage produit). */
export const plainText = (html: string) => sanitizeHtml(html).replace(/<\/(p|h2|h3|h4|li|blockquote)>/g, ' ').replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
