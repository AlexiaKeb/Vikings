// Ornements dessinés par le code (anneau, filets). Chaque fonction est indépendante : on peut en remplacer une
// sans toucher au moteur. Ce sont des filets et des losanges, jamais des illustrations.

/** Anneau gravé : trait épais, filet fin, losanges réguliers entre les deux. */
export function drawRing(ctx: CanvasRenderingContext2D, cx: number, cy: number, R: number, ink: string, accent: string) {
  ctx.save();
  ctx.strokeStyle = ink; ctx.lineWidth = 16; ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = accent; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(cx, cy, R - 40, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = accent;
  const n = 48, r = R - 20;
  for (let i = 0; i < n; i++) {
    const a = (i * Math.PI * 2) / n; const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
    ctx.save(); ctx.translate(x, y); ctx.rotate(a + Math.PI / 2);
    ctx.beginPath(); ctx.moveTo(0, -7); ctx.lineTo(4.5, 0); ctx.lineTo(0, 7); ctx.lineTo(-4.5, 0); ctx.closePath(); ctx.fill(); ctx.restore();
  }
  ctx.restore();
}

/** Médaillon du symbole : disque évidé sur l'anneau, entouré d'un double filet. Renvoie le rayon utile. */
export function drawMedallion(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, ink: string, accent: string) {
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out'; ctx.beginPath(); ctx.arc(cx, cy, r + 26, 0, Math.PI * 2); ctx.fill();
  ctx.globalCompositeOperation = 'source-over';
  ctx.strokeStyle = ink; ctx.lineWidth = 10; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = accent; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(cx, cy, r - 18, 0, Math.PI * 2); ctx.stroke();
  ctx.restore();
}

/** Filet avec losange central, sous le nom. */
export function drawRule(ctx: CanvasRenderingContext2D, cx: number, y: number, half: number, ink: string) {
  ctx.save(); ctx.strokeStyle = ink; ctx.fillStyle = ink; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(cx - half, y); ctx.lineTo(cx - 26, y); ctx.moveTo(cx + 26, y); ctx.lineTo(cx + half, y); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(cx, y - 14); ctx.lineTo(cx + 14, y); ctx.lineTo(cx, y + 14); ctx.lineTo(cx - 14, y); ctx.closePath(); ctx.fill();
  ctx.restore();
}
