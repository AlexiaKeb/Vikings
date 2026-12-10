// Mode démo du back-office : données FICTIVES gardées dans le navigateur (sessionStorage).
// Aucun appel à Supabase, au Worker, à Stripe ni à Brevo : rien n'est envoyé ni enregistré ailleurs.
import { priceCart, type CartLine, type PricedLine } from '../../shared/pricing';
import { DESIGNS, SUPPORTS } from '../../shared/catalog';

const KEY = 'demoDb';
const FLAG = 'demo';
const DAY = 864e5;

export const isDemo = () => typeof sessionStorage !== 'undefined' && sessionStorage.getItem(FLAG) === '1';
export const startDemo = () => { sessionStorage.setItem(FLAG, '1'); sessionStorage.removeItem(KEY); sessionStorage.removeItem('storeName'); };
export const stopDemo = () => { sessionStorage.removeItem(FLAG); sessionStorage.removeItem(KEY); sessionStorage.removeItem('storeName'); };

type Row = Record<string, any>;
interface Db {
  orders: Row[]; creations: Row[]; product_costs: Row[];
  profiles?: Row[]; settings: Record<string, string>; overrides: Row[]; promos: Row[];
}

// ---------- Données fictives ----------
function rng(seed: number) { return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const FIRST = ['Léa', 'Hugo', 'Emma', 'Lucas', 'Chloé', 'Nathan', 'Inès', 'Louis', 'Camille', 'Jules', 'Manon', 'Arthur', 'Sarah', 'Théo', 'Julie', 'Maxime', 'Clara', 'Antoine', 'Zoé', 'Baptiste'];
const LAST = ['Martin', 'Bernard', 'Dubois', 'Thomas', 'Robert', 'Richard', 'Petit', 'Durand', 'Leroy', 'Moreau', 'Simon', 'Laurent', 'Lefebvre', 'Michel', 'Garcia'];
const CITIES: [string, string, string][] = [['Paris', '75011', 'FR'], ['Lyon', '69003', 'FR'], ['Lille', '59000', 'FR'], ['Nantes', '44000', 'FR'], ['Bordeaux', '33000', 'FR'], ['Rennes', '35000', 'FR'], ['Bruxelles', '1000', 'BE'], ['Genève', '1201', 'CH']];
const RUNES = ['ᛚᛖᚨ', 'ᚺᚢᚷᛟ', 'ᛖᛗᛗᚨ', 'ᛚᚢᚲᚨᛊ', 'ᚾᚨᚦᚨᚾ', 'ᛁᚾᛖᛊ', 'ᛚᛟᚢᛁᛊ', 'ᛃᚢᛚᛖᛊ'];
const UUID = (r: () => number) => 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => { const v = Math.floor(r() * 16); return (c === 'x' ? v : (v & 3) | 8).toString(16); });

function makeOrder(r: () => number, at: number, status: string, email?: string): { order: Row; creation?: Row } {
  const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)];
  const first = pick(FIRST), last = pick(LAST);
  const mail = email ?? `${first.normalize('NFD').replace(/[^\w]/g, '').toLowerCase()}.${last.toLowerCase()}${Math.floor(r() * 90 + 10)}@example.com`;
  const personalized = r() < 0.35;
  const catalog = DESIGNS.filter((d) => !d.generator);
  const lines: CartLine[] = [];
  let creation: Row | undefined;
  if (personalized) {
    const gen = DESIGNS.filter((d) => d.generator === 'runes' || d.generator === 'bouclier')[Math.floor(r() * 2)];
    const id = UUID(r);
    const name = first.toUpperCase();
    creation = { id, created_at: new Date(at - 3600e3).toISOString(), generator: gen.generator, label: name, runes: pick(RUNES), email: mail, bought: true, order_id: null };
    const sup = pick(gen.supports.filter((s) => ['hoodie', 'tshirt', 'sweat', 'mug'].includes(s)));
    lines.push({ design: gen.slug, support: sup, color: SUPPORTS[sup].colors[0], size: SUPPORTS[sup].sizes[Math.min(1, SUPPORTS[sup].sizes.length - 1)], quantity: r() < 0.3 ? 2 : 1, personalization: name, creation: id });
  } else {
    const d = pick(catalog);
    const sup = pick(d.supports);
    lines.push({ design: d.slug, support: sup, color: pick(SUPPORTS[sup].colors), size: pick(SUPPORTS[sup].sizes), quantity: 1 });
    if (r() < 0.25) { const d2 = pick(catalog); const s2 = pick(d2.supports); lines.push({ design: d2.slug, support: s2, color: pick(SUPPORTS[s2].colors), size: pick(SUPPORTS[s2].sizes), quantity: 1 }); }
  }
  const cart = priceCart(lines);
  const [city, postalCode, country] = pick(CITIES);
  const paid = !['abandoned', 'pending'].includes(status);
  const order: Row = {
    id: UUID(r), created_at: new Date(at).toISOString(), status, email: mail,
    lines: cart.lines as PricedLine[], subtotal_cents: cart.subtotalCents, shipping_cents: cart.shippingCents, total_cents: cart.totalCents,
    paid_total_cents: paid ? cart.totalCents : null,
    shipping_address: { name: `${first} ${last}`, line1: `${Math.floor(r() * 80 + 1)} rue des Drakkars`, city, postalCode, country, email: mail },
    tracking_url: status === 'shipped' ? 'https://example.com/suivi/DEMO' : null, gelato_order_id: ['in_production', 'shipped'].includes(status) ? `demo-${Math.floor(r() * 1e6)}` : null,
    abandoned_at: status === 'abandoned' ? new Date(at + DAY).toISOString() : null,
    marketing_consent: status === 'abandoned' ? r() < 0.6 : false,
    recovery_url: status === 'abandoned' ? 'https://checkout.stripe.com/c/pay/demo' : null, recovery_sent_at: null,
  };
  if (creation) creation.order_id = order.id;
  return { order, creation };
}

function seed(): Db {
  const r = rng(2026);
  const now = Date.now();
  const orders: Row[] = [], creations: Row[] = [];
  // ~55 commandes payées sur 60 jours, plus nombreuses en fin de période.
  for (let i = 0; i < 55; i++) {
    const age = Math.pow(r(), 1.6) * 60 * DAY;
    const status = age > 14 * DAY ? (r() < 0.07 ? 'refunded' : 'shipped') : age > 4 * DAY ? (r() < 0.6 ? 'shipped' : 'in_production') : r() < 0.5 ? 'paid_manual' : 'in_production';
    const { order, creation } = makeOrder(r, now - age, status);
    orders.push(order); if (creation) creations.push(creation);
  }
  // Quelques clients fidèles : ils rachètent.
  for (let i = 0; i < 6; i++) { const base = orders[i * 3]; const { order } = makeOrder(r, now - r() * 20 * DAY, 'shipped', base.email); order.shipping_address = base.shipping_address; orders.push(order); }
  // Brouillons de commande.
  for (let i = 0; i < 2; i++) { const { order } = makeOrder(r, now - (i + 0.5) * DAY, 'draft'); order.paid_total_cents = null; order.note = i ? 'Cadeau pour un membre du clan' : 'Vente Instagram'; orders.push(order); }
  // Paniers abandonnés.
  for (let i = 0; i < 14; i++) { const { order } = makeOrder(r, now - (2 + r() * 20) * DAY, 'abandoned', r() < 0.85 ? undefined : '' ); if (!order.email) order.email = null; orders.push(order); }
  // Créations sans achat (à relancer).
  const gens = ['runes', 'bouclier', 'nom-viking', 'arbre', 'phrase', 'saga', 'equipage', 'quiz'];
  for (let i = 0; i < 24; i++) creations.push({ id: UUID(r), created_at: new Date(now - (0.5 + r() * 25) * DAY).toISOString(), generator: gens[i % 4], label: FIRST[i % FIRST.length].toUpperCase(), runes: RUNES[i % RUNES.length], email: r() < 0.6 ? `visiteur${i}@example.com` : null, bought: false, order_id: null });
  orders.sort((a, b) => b.created_at.localeCompare(a.created_at));
  return {
    orders, creations, product_costs: [],
    settings: { storeName: 'Terres de Vikings', contactEmail: 'contact@example.com' },
    overrides: [],
    promos: [{ code: 'BIENVENUE10', value: '-10 %', used: 7, max: 100, endsAt: null, active: true }, { code: 'YULE15', value: '-15 %', used: 18, max: 50, endsAt: new Date(now + 20 * DAY).toISOString(), active: true }],
  };
}

function load(): Db {
  const raw = sessionStorage.getItem(KEY);
  if (raw) { try { return JSON.parse(raw) as Db; } catch { /* données corrompues : on repart de zéro */ } }
  const db = seed(); save(db); return db;
}
const save = (db: Db) => sessionStorage.setItem(KEY, JSON.stringify(db));

// ---------- Faux client Supabase (lecture seule d'un sous-ensemble de requêtes) ----------
class Query implements PromiseLike<{ data: Row[] | null; error: null; count: number | null }> {
  private filters: ((r: Row) => boolean)[] = [];
  private sort?: [string, boolean];
  private max = Infinity;
  private head = false;
  private patch?: Row[];
  constructor(private table: keyof Pick<Db, 'orders' | 'creations' | 'product_costs' | 'profiles'>) {}
  select(_cols?: string, opts?: { head?: boolean }) { this.head = Boolean(opts?.head); return this; }
  eq(c: string, v: unknown) { this.filters.push((r) => r[c] === v); return this; }
  neq(c: string, v: unknown) { this.filters.push((r) => r[c] !== v); return this; }
  in(c: string, v: unknown[]) { this.filters.push((r) => v.includes(r[c])); return this; }
  gte(c: string, v: any) { this.filters.push((r) => r[c] != null && r[c] >= v); return this; }
  lte(c: string, v: any) { this.filters.push((r) => r[c] != null && r[c] <= v); return this; }
  not(c: string, op: string, v: unknown) {
    if (op === 'is') this.filters.push((r) => (v === null ? r[c] != null : r[c] !== v));
    else if (op === 'in') { const list = String(v).replace(/^\(|\)$/g, '').split(','); this.filters.push((r) => !list.includes(String(r[c]))); }
    return this;
  }
  order(c: string, o?: { ascending?: boolean }) { this.sort = [c, o?.ascending !== false]; return this; }
  limit(n: number) { this.max = n; return this; }
  upsert(rows: Row[]) {
    const db = load();
    for (const row of rows) { const i = db.product_costs.findIndex((x) => x.support_id === row.support_id); if (i >= 0) db.product_costs[i] = row; else db.product_costs.push(row); }
    save(db); this.patch = rows; return this;
  }
  then<T1 = any, T2 = never>(ok?: ((v: { data: Row[] | null; error: null; count: number | null }) => T1 | PromiseLike<T1>) | null, ko?: ((e: unknown) => T2 | PromiseLike<T2>) | null) {
    let rows = this.patch ? [] : (load()[this.table] ?? []).filter((r) => this.filters.every((f) => f(r)));
    if (this.sort) { const [c, asc] = this.sort; rows = [...rows].sort((a, b) => (a[c] === b[c] ? 0 : (a[c] > b[c] ? 1 : -1) * (asc ? 1 : -1))); }
    const out = { data: this.head ? null : rows.slice(0, this.max), error: null, count: rows.length };
    return Promise.resolve(out).then(ok, ko);
  }
}

export const fakeSupabase = {
  from: (table: string) => new Query((table === 'customer_profiles' ? 'profiles' : table) as 'orders'),
  auth: {
    getSession: async () => ({ data: { session: { access_token: 'demo', user: { id: 'demo' } } } }),
    signOut: async () => { stopDemo(); return { error: null }; },
  },
};

// ---------- Fausses routes du Worker ----------
export async function demoApi<T>(path: string, body?: any): Promise<T> {
  const db = load();
  let m: RegExpMatchArray | null;
  const done = (v: unknown) => { save(db); return v as T; };
  if (path === '/settings') { if (body) Object.assign(db.settings, body); return done(db.settings); }
  if (path === '/customers/profile') {
    db.profiles = (db.profiles ?? []).filter((x) => x.email !== body.email).concat({ email: body.email, note: body.note ?? '', tags: body.tags ?? [] });
    return done(body);
  }
  if (path === '/studio/designs') {
    if (body) return done({ slug: body.slug || String(body.name).toLowerCase().replace(/[^a-z0-9]+/g, '-') });
    return done(DESIGNS.filter((d) => !d.generator).map((d) => ({ slug: d.slug, name: d.name, line: d.line, story: d.story, supports: d.supports, visible: true, custom: false, images: 0, files: null })));
  }
  if (path === '/printful/webhook') return done({ ok: true });
  if (path === '/variants') return done(['hoodie', 'tshirt', 'sweat'].map((id) => ({ id, name: SUPPORTS[id as 'hoodie'].name, productId: 146, colors: [
    { name: 'Noir', hex: '#1f2123', pf: 'Black', sizes: ['S', 'M', 'L', 'XL'], image: null, enabled: true },
    { name: 'Vert forêt', hex: '#34472f', pf: 'Forest Green', sizes: ['S', 'M', 'L', 'XL'], image: null, enabled: true },
    { name: 'Bleu marine', hex: '#1c2a4a', pf: 'Navy', sizes: ['S', 'M', 'L', 'XL'], image: null, enabled: false }] })));
  if (path === '/variants/sync') return done({ support: body.support, found: 3, enabled: 2 });
  if (path === '/variants/select') return done({ ok: true });
  if (path === '/prices') return done(body ? { ok: true } : { saved: false, prices: [] });
  if (path === '/orders/sync') return done({ checked: 0, changed: 0, remaining: 0, problems: [] });
  if (path === '/costs/sync') return done({ updated: 0, report: [{ support: 'Démo', ok: false, detail: 'Printful n’est pas joignable en démonstration' }] });
  if (path.startsWith('/mockups/')) return done({ hasFile: false, combos: [], items: [] });
  if (path.startsWith('/printful/catalog')) return done([{ id: 71, name: 'Unisex Staple T-Shirt (démo)' }, { id: 146, name: 'Unisex Heavy Blend Hoodie (démo)' }, { id: 19, name: 'White Glossy Mug (démo)' }]);
  if (path === '/integrations') return done([
    { id: 'stripe', name: 'Stripe', role: 'Paiement par carte', configured: false, missing: ['STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET'] },
    { id: 'printful', name: 'Printful', role: 'Production, envoi et aperçus produit', configured: true, missing: [], check: { ok: true, detail: 'Connexion à Printful réussie.' } },
    { id: 'printful-suivi', name: 'Suivi d’expédition', role: 'Email de suivi envoyé quand Printful expédie', configured: false, missing: ['PRINTFUL_WEBHOOK_TOKEN'] },
    { id: 'brevo', name: 'Brevo', role: 'Emails de commande et relances', configured: false, missing: ['BREVO_API_KEY'] },
    { id: 'meta', name: 'Meta', role: 'Pixel et API de conversions', configured: false, missing: ['META_CAPI_TOKEN'] },
    { id: 'supabase', name: 'Supabase', role: 'Base de données et connexion', configured: true, missing: [] },
    { id: 'deploy', name: 'Bouton « Publier »', role: 'Republier le site depuis le back-office', configured: false, missing: ['PAGES_DEPLOY_HOOK'] },
  ]);
  if (path === '/products') return done(db.overrides);
  if ((m = path.match(/^\/products\/([a-z0-9-]+)$/))) {
    const row = { design_slug: m[1], title: body.title || null, description: body.description || null, status: body.status, tags: body.tags ?? [], sort_order: body.sort_order ?? 0 };
    db.overrides = [...db.overrides.filter((o) => o.design_slug !== m![1]), row]; return done(row);
  }
  if (path === '/publish') return done({ ok: true });
  if (path === '/drafts') {
    const cart = priceCart(body.lines ?? []);
    const c = body.customer ?? {};
    const ship = body.freeShipping ? 0 : cart.shippingCents;
    const id = UUID(rng(Date.now()));
    db.orders.unshift({ id, created_at: new Date().toISOString(), status: 'draft', email: c.email || null, lines: cart.lines, subtotal_cents: cart.subtotalCents, shipping_cents: ship, total_cents: cart.subtotalCents + ship, paid_total_cents: null, note: body.note || null,
      shipping_address: c.line1 ? { name: c.name, line1: c.line1, city: c.city, postalCode: c.postalCode, country: c.country, email: c.email } : (c.name ? { name: c.name, line1: '', city: '', postalCode: '', country: 'FR', email: c.email } : null) });
    return done({ id });
  }
  if ((m = path.match(/^\/drafts\/([^/]+)\/(invoice|paid|delete)$/))) {
    const i = db.orders.findIndex((x) => x.id === m![1] && x.status === 'draft'); if (i < 0) throw new Error('Brouillon introuvable');
    const o = db.orders[i];
    if (m[2] === 'invoice') { if (!o.email) throw new Error('Ajoute l’email du client pour lui envoyer le lien'); return done({ sent: true }); }
    if (m[2] === 'paid') { if (!o.shipping_address?.line1) throw new Error('Ajoute l’adresse de livraison avant de marquer la commande payée'); o.status = 'paid_manual'; o.paid_total_cents = o.total_cents; return done({ status: o.status }); }
    db.orders.splice(i, 1); return done({ deleted: true });
  }
  if (path === '/promo-codes') {
    if (!body) return done(db.promos);
    const code = String(body.code ?? '').toUpperCase().replace(/[^A-Z0-9-]/g, '');
    if (code.length < 3) throw new Error('Code de 3 à 30 caractères (lettres, chiffres, tirets)');
    if (body.type === 'pct' && !(body.value > 0 && body.value <= 20)) throw new Error('Remise entre 1 et 20 % : au-delà, la marge disparaît');
    db.promos.unshift({ code, value: body.type === 'pct' ? `-${body.value} %` : `-${body.value} €`, used: 0, max: body.max || null, endsAt: body.endsAt || null, active: true }); return done({ code });
  }
  if ((m = path.match(/^\/orders\/([^/]+)\/(produce|refund)$/))) {
    const o = db.orders.find((x) => x.id === m![1]); if (!o) throw new Error('Commande introuvable');
    o.status = m[2] === 'produce' ? 'in_production' : 'refunded'; return done({ status: o.status });
  }
  if (path === '/creations/relaunch') { const ids: string[] = body.ids ?? []; return done({ sent: db.creations.filter((c) => ids.includes(c.id) && c.email && !c.bought).length }); }
  if (path === '/abandoned/relaunch') {
    const ids: string[] = body.ids ?? []; let sent = 0;
    for (const o of db.orders) if (ids.includes(o.id) && o.status === 'abandoned' && o.email && o.marketing_consent && !o.recovery_sent_at) { o.recovery_sent_at = new Date().toISOString(); sent++; }
    return done({ sent, skipped: ids.length - sent });
  }
  throw new Error('Cette action n’existe pas en démo');
}

// ---------- Simulations « en temps réel » ----------
export function simulateOrder() {
  const db = load(); const r = rng(Date.now());
  const { order, creation } = makeOrder(r, Date.now(), r() < 0.5 ? 'paid_manual' : 'in_production');
  db.orders.unshift(order); if (creation) db.creations.unshift(creation); save(db);
}
export function simulateAbandoned() {
  const db = load(); const r = rng(Date.now());
  const { order } = makeOrder(r, Date.now() - DAY - 60e3, 'abandoned'); order.marketing_consent = true; db.orders.unshift(order); save(db);
}
