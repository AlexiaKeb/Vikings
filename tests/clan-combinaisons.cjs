// Test navigateur (Playwright) : lancer `npx astro preview --port 4399` puis `node tests/clan-combinaisons.cjs`.
const {chromium}=require('playwright');
const OUT='/tmp/';
(async()=>{const b=await chromium.launch();
const p=await b.newPage({viewport:{width:1440,height:1000}});
const bad=[];p.on('response',r=>{if(r.status()>=400)bad.push(r.status()+' '+r.url())});
const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.route('**/api/**',r=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({id:'00000000-0000-4000-8000-000000000001'})}));
await p.goto('http://localhost:4399/clan');await p.waitForTimeout(2500);
const results=[];
const animals=['corbeau','ours','cerf'], symbols=['','hache','bouclier','drakkar','arbre'], pals=['noir-argent','creme-bordeaux','noir-bronze','noir-ivoire'];
const names=['Ulfson','A','ÉRIC-ÉMILE DES MONTAGNES','Les Fils du Grand Nord !!','Ragnarsson Jörundsdóttir']; // 24 max (tronqué)
let i=0;
for(const a of animals)for(const s of symbols)for(const pl of pals){
  const name=names[i++%names.length];
  await p.evaluate(([name,a,s,pl,m])=>{const set=(id,v)=>{const e=document.getElementById(id);e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}))};set('clan',name);set('motto',m);
   for(const [n,v] of [['animal',a],['symbol',s],['palette',pl]]){const r=document.querySelector(`[name=${n}][value="${v}"]`);r.checked=true;r.dispatchEvent(new Event('change',{bubbles:true}))}},[name,a,s,pl,i%3===0?'Nous sommes le vent froid du nord qui ne plie pas':'Fort ensemble']);
  await p.waitForTimeout(700);
  const qc=await p.$$eval('#qc li',ls=>ls.map(l=>l.className+'|'+l.textContent));
  results.push({a,s,pl,name,qc});
}
const worstLevels={};
for(const r of results){for(const q of r.qc){const [lv,t]=q.split('|');const k=lv+' '+t.split(' : ')[0];worstLevels[k]=(worstLevels[k]||0)+1}}
console.log('combos',results.length,'\n',worstLevels);
const errCombos=results.filter(r=>r.qc.some(q=>q.startsWith('error')&&!q.includes('Résolution')));
console.log('erreurs hors résolution:',errCombos.length, errCombos.slice(0,2));
console.log('exemple résolution:',results[0].qc.find(q=>q.includes('Résolution')));
console.log('exemple devise longue:',results.find(r=>r.qc.some(q=>q.includes('Devise')&&q.startsWith('warn')))?.qc.filter(q=>q.includes('devise')));
console.log('404:',bad.slice(0,5),'pageerrors:',errs);
await b.close();})();
