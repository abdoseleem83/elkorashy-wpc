// عقد التطبيق مع السيرفر: كل أكشن بيناديه التطبيق لازم يكون موجود في السيرفر،
// وكل باراميتر بيبعته لازم يكون السيرفر بيقراه بنفس الاسم.
// اختلاف حرف واحد في اسم باراميتر = فشل صامت: السيرفر بيرد ok والقيمة بتضيع.
// (ده بالظبط شكل الباجات اللي بتظهر بعد أسابيع ومحدش عارف منين).
import fs from 'fs';
let pass=0, fail=0;
const check=(n,ok,x='')=>{ console.log((ok?'✅':'❌')+' '+n+(x?'  — '+x:'')); ok?pass++:fail++; };
const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const gs   = fs.readFileSync(new URL('../apps_script.gs', import.meta.url), 'utf8');

// ═══ ١) كل أكشن بيناديه التطبيق موجود في السيرفر ═══
// أسماء الأكشنات فيها أرقام (createOrder294، factoryEditSnapshot294) وفيها
// مسافات أو لا (action === 'x' / action==='x' / body.action !== 'x')، فأي regex
// بيفترض حروف بس أو مسافات ثابتة بيبلّغ عن أكشنات موجودة إنها ناقصة.
const أكشنات_السيرفر = new Set(
  [...gs.matchAll(/action\s*[!=]==?\s*'([A-Za-z0-9_]+)'/g)].map(m=>m[1]));
const أكشنات_التطبيق = new Set([
  // روابط: ?action=x أو &action=x
  ...[...html.matchAll(/[?&]action=([A-Za-z0-9_]+)/g)].map(m=>m[1]),
  // أجسام JSON: { action:'x', ... } — منها الـPOST (uploadPrint، v408adminLogin)
  ...[...html.matchAll(/action\s*:\s*'([A-Za-z0-9_]+)'/g)].map(m=>m[1])
]);
const ناقصة = [...أكشنات_التطبيق].filter(a=>!أكشنات_السيرفر.has(a));
check('كل أكشن بيناديه التطبيق موجود في السيرفر',
  ناقصة.length===0, ناقصة.join(', ') || [...أكشنات_التطبيق].length+' أكشن');
// الأكشنات اللي بتتبني بالمتغير (?'action=' + o.action) — لازم تبقى معروفة من مكان تاني
const ديناميكي = (html.match(/[?&]action='\s*\+/g) || []).length;

// ═══ ٢) الباراميترات: اللي التطبيق بيبعته لكل أكشن مقابل اللي السيرفر بيقراه ═══
// بنجمع مراجع الأكشن في السيرفر كلها (فرع doGet، توجيه doPost، والدوال اللي
// الأكشن بيسلّمها الشغل زي handlePrivateArt_ وhandleAtomicCreate294_ — ومعاها
// النسخة __orig_ اللي الشغل الحقيقي فيها). الاعتماد على «أول مكان فيه اسم الأكشن»
// كان بيقع على سطر توجيه قصير ويفوّت الدالة الحقيقية.
function مراجع_السيرفر(action){
  const out = new Set();
  const re = new RegExp("'"+action+"'", 'g');
  const نوافذ = [];
  let m, n = 0;
  // فرع الأكشن نفسه (من مقارنته لحد الأكشن اللي بعده)
  const ب = new RegExp("action\\s*[!=]==?\\s*'"+action+"'").exec(gs);
  if(ب){
    const بعده = new RegExp("action\\s*[!=]==?\\s*'", 'g');
    بعده.lastIndex = ب.index + 10;
    const nx = بعده.exec(gs);
    نوافذ.push(gs.slice(ب.index, nx ? nx.index : Math.min(gs.length, ب.index + 6000)));
  }
  // وكل ذكر لاسم الأكشن (توجيه doPost، جداول، تعليقات) — يغطي الأكشنات اللي
  // بتتسلّم لدالة تانية بدل ما يكون لها فرع طويل
  while((m = re.exec(gs)) && n < 6){ نوافذ.push(gs.slice(m.index, m.index + 500)); n++; }
  for(const w of نوافذ){
    for(const x of w.matchAll(/\.([a-zA-Z_][\w]*)/g)) out.add(x[1]);
    for(const x of w.matchAll(/\[\s*'([a-zA-Z_][\w]*)'\s*\]/g)) out.add(x[1]);
    for(const h of new Set([...w.matchAll(/handle[A-Za-z0-9_]+_\(/g)].map(x=>x[0].slice(0,-1)))){
      for(const nm of [h, h + '_orig_']){
        const i = gs.indexOf('function ' + nm + '(');
        if(i < 0) continue;
        const j = gs.indexOf('\n}', i);
        const جسم = gs.slice(i, j > 0 ? j + 2 : i + 8000);
        for(const x of جسم.matchAll(/\.([a-zA-Z_][\w]*)/g)) out.add(x[1]);
        for(const x of جسم.matchAll(/\[\s*'([a-zA-Z_][\w]*)'\s*\]/g)) out.add(x[1]);
      }
    }
  }
  return out;
}
// الباراميترات اللي التطبيق بيبعتها لأكشن معيّن (من كل النداءات في الملف)
function باراميترات_التطبيق(action){
  const out = new Set();
  const re = new RegExp("action=" + action + "[^;]{0,600}", 'g');
  for(const m of html.matchAll(re)){
    for(const p of m[0].matchAll(/[?&]([a-zA-Z]+)=/g)) out.add(p[1]);
  }
  const re2 = new RegExp("action:\\s*'" + action + "'[\\s\\S]{0,600}?\\n\\s*\\}\\)", 'g');
  for(const m of html.matchAll(re2)){
    for(const p of m[0].matchAll(/&([a-zA-Z]+)=/g)) out.add(p[1]);
  }
  out.delete('action'); out.delete('callback');
  return [...out];
}

const تجاهل = new Set(['callback','action','payload']);   // payload بيتقري بأسمه في كل مكان
const مشاكل = [];
for(const action of أكشنات_التطبيق){
  if(!أكشنات_السيرفر.has(action)) continue;
  const يقراهم = مراجع_السيرفر(action);
  // list و newOrder بيتقروا كمان في أماكن مشتركة (checkAdminPw_ بتاخد pw و dev)
  ['pw','dev'].forEach(p=>يقراهم.add(p));
  for(const p of باراميترات_التطبيق(action)){
    if(تجاهل.has(p)) continue;
    if(!يقراهم.has(p)) مشاكل.push(action + ' → ' + p);
  }
}
check('كل باراميتر بيتبعت، السيرفر بيقراه بنفس الاسم',
  مشاكل.length===0, مشاكل.join(' · '));

// ═══ ٣) الحقول اللي السيرفر بيرجّعها والتطبيق بيعتمد عليها ═══
{
  // saveOrder_ بترجّع displayNo و editCount — والتطبيق بيخزّنهم على الطلب
  check('السيرفر بيرجّع رقم الطلب وعدّاد التعديل بعد الحفظ',
    /displayNo: displayNo, editCount: editCount/.test(gs) &&
    /d\.displayNo/.test(html) && /d\.editCount/.test(html));
  // list بترجّع orders، وorderItems بترجّع items أو itemsById
  check('list بترجّع orders والتطبيق بيقراها',
    /reply\(\{ ok: true, orders:/.test(gs) && /d\.orders/.test(html));
  check('orderItems بترجّع items و itemsById والتطبيق بيقرا الاتنين',
    /items: itemsFromRows_/.test(gs) && /itemsById: byIdOM/.test(gs) &&
    /d\.items/.test(html) && /d\.itemsById/.test(html));
  check('stock بترجّع stock والتطبيق بيقراها',
    /reply\(\{ ok: true, stock: outST \}/.test(gs) && /d\.stock/.test(html));
}

// ═══ ٤) الحالات: التطبيق مايبعتش حالة السيرفر مايعرفهاش ═══
{
  const مسموحة = new Set(
    /var VALID_STATUSES = \[([^\]]+)\]/.exec(gs)[1].split(',').map(s=>s.trim().replace(/'/g,'')));
  const بتاعة_التطبيق = new Set([
    ...[...html.matchAll(/const FLOW = \[([^\]]+)\]/g)].flatMap(m=>m[1].split(',').map(s=>s.trim().replace(/'/g,''))),
    ...Object.keys({}), 'New','Cancelled'
  ]);
  const غريبة = [...بتاعة_التطبيق].filter(s=>s && !مسموحة.has(s));
  check('كل حالة بيستعملها التطبيق مقبولة عند السيرفر',
    غريبة.length===0, غريبة.join(', ') || [...بتاعة_التطبيق].join(' · '));
}

console.log(`\nالنتيجة: ${pass} نجحت، ${fail} فشلت`);
process.exit(fail?1:0);
