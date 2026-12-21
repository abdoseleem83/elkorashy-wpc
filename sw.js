/* App assets only. Orders, accounts, artwork and server requests never enter this cache. */
const SHELL_CACHE='wpc-shell-v559';
const RES_CACHE='wpc-resources-v559';
const CORE=['./index.html','./offline.html','./manifest.json?v=20261214','./icon-192.png?v=20261214','./icon-512.png?v=20261214','./img/logo.png','./img/mark.png','./html2canvas.js','./jspdf.js','./exceljs.js','./data-images.js','./data-doors-full.js','./data-catalog-EK.js','./data-doorcat.js',...['A01','A02','A03','A04','A05','A06','A07','A08','A09','A010','A013'].map(c=>'./img/doors/'+c+'.jpg')];
/* v399: فحص سلامة index.html قبل التخزين أو العرض — بعد ما نسخة مكسورة اتخزّنت
   عند مستخدم وهنّجت التطبيق. الصفحة السليمة: HTML كامل بينتهي بـ </html>،
   فيه تعريف APP_BUILD مرة واحدة بالظبط، وحجمه أقل من سقف معقول. */
const HTML_MAX_BYTES=1600000;
async function saneHtml_(res){
  try{
    if(!res||!res.ok)return false;
    if(!((res.headers.get('content-type')||'').includes('text/html')))return false;
    const t=await res.clone().text();
    if(!t||t.length>HTML_MAX_BYTES)return false;
    if(!t.trimEnd().endsWith('</html>'))return false;
    const m=t.match(/APP_BUILD = '/g);
    return !!m&&m.length===1;
  }catch(e){return false;}
}
// no-cache: بدونه ممكن التثبيت يلتقط index قديم من كاش HTTP فيختلط القديم بالجديد (اتلاحظ في اختبار الترحيل v286→v287)
self.addEventListener('install',event=>{event.waitUntil((async()=>{const c=await caches.open(SHELL_CACHE);await c.addAll(CORE.map(u=>new Request(u,{cache:'no-cache'})));const idx=await c.match('./index.html');if(idx&&!(await saneHtml_(idx)))await c.delete('./index.html');})());});
self.addEventListener('message',e=>{if(e.data&&e.data.type==='SKIP_WAITING')self.skipWaiting();});
self.addEventListener('activate',event=>{event.waitUntil((async()=>{const keep=new Set([SHELL_CACHE,RES_CACHE]);const keys=await caches.keys();await Promise.all(keys.filter(k=>(k.startsWith('wpc-shell-')||k.startsWith('wpc-resources-'))&&!keep.has(k)).map(k=>caches.delete(k)));await self.clients.claim();})());});
self.addEventListener('fetch',event=>{const r=event.request,u=new URL(r.url);if(r.method!=='GET'||u.origin!==self.location.origin)return;
if(r.mode==='navigate'){event.respondWith((async()=>{const c=await caches.open(SHELL_CACHE);
  // v287: طلب المستخدم — قفل وفتح يجيب آخر نسخة على طول. بنجرب الشبكة الأول بسقف
  // 1.5 ثانية؛ لو النت فصل أو بطيء بنرجع للنسخة المحفوظة فورًا ونحدّثها في الخلفية.
  // v399: أي نسخة مش سليمة (مخزّنة أو من الشبكة) مبتتخزنش ومبتتعرضش.
  let cached=await c.match('./index.html');
  if(cached&&!(await saneHtml_(cached))){await c.delete('./index.html');cached=null;}
  const keep=async n=>{if(await saneHtml_(n))await c.put('./index.html',n.clone());};
  try{
    const n=await Promise.race([fetch(r),new Promise((_,rj)=>setTimeout(()=>rj(new Error('slow-net')),1500))]);
    if(await saneHtml_(n)){await keep(n);return n;}
  }catch(e){}
  if(cached){const bg=fetch(r).then(keep).catch(()=>{});event.waitUntil(bg);return cached;}
  // مفيش نسخة سليمة مخزّنة: فرصة أخيرة للشبكة من غير سقف الـ1.5 ثانية قبل صفحة offline
  try{const n2=await fetch(r);if(await saneHtml_(n2)){await keep(n2);return n2;}}catch(e){}
  return await c.match('./offline.html');})());return;}
if(!/\/img\//.test(u.pathname)&&!/(?:html2canvas|jspdf|exceljs|data-images|data-doors-full|data-catalog-EK|data-doorcat|data-designs-A\d+)\.js$/.test(u.pathname)&&!/(?:manifest\.json|icon-\d+\.png)$/.test(u.pathname))return;
event.respondWith((async()=>{const core=await caches.open(SHELL_CACHE),res=await caches.open(RES_CACHE),hit=await core.match(r,{ignoreSearch:true})||await res.match(r,{ignoreSearch:true});if(hit)return hit;const n=await fetch(r);if(n.ok)await res.put(r,n.clone());return n;})());});
