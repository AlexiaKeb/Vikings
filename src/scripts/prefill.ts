// Préremplit un créateur depuis l'adresse (modèles cadeaux) : ?occ=naissance&sg-names=…&frame=cadre
const q = new URLSearchParams(location.search);
const radio = (name: string, v: string) => { const r = document.querySelector<HTMLInputElement>(`input[type=radio][name="${name}"][value="${v}"]`); if (r) r.checked = true; return !!r; };
for (const [k, v] of q) {
  const value = v.slice(0, 80);
  if (k === 'frame') { radio('art-frame', value); continue; }
  if (k === 'emblem') { radio('art-emblem', value); continue; }
  if (k === 'tone') { radio('art-tone', value); continue; }
  if (k === 'members') {
    const boxes = document.querySelectorAll<HTMLInputElement>('.eq-m');
    const names = value.split(',');
    boxes.forEach((b, i) => { b.value = (names[i] ?? '').trim(); });
    continue;
  }
  if (radio(k, value)) continue;
  const el = document.getElementById(k) as HTMLInputElement | null;
  if (el && 'value' in el) el.value = value;
}
