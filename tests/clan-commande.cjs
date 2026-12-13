// Test navigateur (Playwright), API simulée : `npx astro preview --port 4399` puis `node tests/clan-commande.cjs`.
const {chromium}=require('playwright');const fs=require('fs');
const OUT='/tmp/';
(async()=>{const b=await chromium.launch();
const ctx=await b.newContext({viewport:{width:1440,height:900},acceptDownloads:true});const p=await ctx.newPage();
const posted={creation:null,art:[]};
await p.route('**/api/creations/art',async r=>{const j=JSON.parse(r.request().postData());posted.art.push(j);await r.fulfill({status:200,contentType:'application/json',body:'{"ok":true}'})});
await p.route('**/api/creations/preview',r=>r.fulfill({status:500,contentType:'application/json',body:'{}'}));
await p.route('**/api/creations',async r=>{posted.creation=JSON.parse(r.request().postData());await r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({id:'11111111-1111-4111-8111-111111111111'})})});
await p.goto('http://localhost:4399/clan');await p.waitForTimeout(2000);
await p.evaluate(()=>{const set=(id,v)=>{const e=document.getElementById(id);e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}))};set('clan','Ragnarsson');set('motto','Fort ensemble');
  for(const [k,v] of [['animal','cerf'],['symbol','bouclier'],['palette','noir-bronze']]){const r=document.querySelector(`[name=${k}][value="${v}"]`);r.checked=true;r.dispatchEvent(new Event('change',{bubbles:true}))}});
await p.waitForTimeout(1500);
// téléchargement
const [dl]=await Promise.all([p.waitForEvent('download'),p.click('#dl')]);
await dl.saveAs(OUT+'dl.png');
// panier
await p.locator('.sugg-card [data-add]').first().scrollIntoViewIfNeeded();
await p.locator('.sugg-card [data-add]').first().click();
await p.waitForTimeout(8000);
const cart=await p.evaluate(()=>localStorage.getItem('clan-cart-v1'));
fs.writeFileSync(OUT+'posted.json',JSON.stringify({creation:posted.creation,art:posted.art.map(a=>({creation:a.creation,variant:a.variant,len:a.data.length}))},null,1));
for(const a of posted.art)fs.writeFileSync(OUT+`up-${a.variant}.png`,Buffer.from(a.data,'base64'));
console.log('creation POST',JSON.stringify(posted.creation));console.log('art',posted.art.map(a=>a.variant));console.log('cart',cart);
await b.close();})();
