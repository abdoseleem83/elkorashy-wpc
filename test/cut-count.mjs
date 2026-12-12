// بند «خدمة قص» بيتحسب في الفلوس بس. لو اتعدّ كقطعة، عدّاد القطع اللي المصنع
// بيقطّع عليه بيزيد — وده رقم بيتبني عليه شغل ورشة فعلي.
// الاختبار بيشغّل كود السيرفر نفسه (recomputeOrderTotals_) على شيت وهمي.
import fs from 'fs';
import vm from 'node:vm';
import { ثوابت } from './_srv-consts.mjs';
let pass=0, fail=0;
const check=(n,ok,x='')=>{ console.log((ok?'✅':'❌')+' '+n+(x?'  — '+x:'')); ok?pass++:fail++; };
const gs = fs.readFileSync(new URL('../apps_script.gs', import.meta.url), 'utf8');
// v408: الدوال بقت ملفوفة في perfCall_ (سطر واحد بيرجّع للنسخة __orig_) —
// فبنسحب النسخة الأصلية ونسمّيها بالاسم اللي الكود بينده بيه.
// (اسم النسخة الأصلية = اسم الدالة من غير الشرطة اللي في الآخر + __orig_)
const grab = n => {
  const base = n.replace(/_$/, '');
  const w = new RegExp('function '+n+'\\(\\)\\{return perfCall_\\(').exec(gs);
  if(w){
    const o = new RegExp('function '+base+'__orig_\\([\\s\\S]*?\\n\\}').exec(gs);
    if(o) return o[0].replace('function '+base+'__orig_(', 'function '+n+'(');
  }
  const m = new RegExp('function '+n+'\\([\\s\\S]*?\\n\\}').exec(gs);
  if(!m) throw new Error('مالقيناش '+n);
  return m[0];
};

const NCOLS = 22;
// [id, date, name, type, item, code, size, ..., unit(9), qty(10), unitPrice(11), lineTotal(12)]
const سطر = (type, code, unit, qty, price) => {
  const r = new Array(NCOLS).fill('');
  r[0]='W1'; r[3]=type; r[5]=code; r[9]=unit; r[10]=qty; r[11]=price; r[12]=qty*price;
  return r;
};
const سطور = [
  سطر('Door','A02','door',4,5700),          // ٤ أبواب
  سطر('Frame','','set',2,900),              // طقم حلق = ٦ عيدان
  سطر('Accessory','CUT','باب',4,300),       // خدمة قص — مش قطعة
  سطر('Accessory','WOOD','باب',4,300),      // تدعيم خشب — مش قطعة كمان
  سطر('Accessory','gsk','متر',5,6)          // إكسسوار عادي = ٥ قطع
];

const مكتوب = {};
const ctx = {
  String, Number, Object, Array,
  SHEET_ITEMS:'Order_Items', SHEET_ORDERS:'Orders',
  HEAD_ITEMS:new Array(NCOLS).fill(''), HEAD_ORDERS:new Array(20).fill(''),
  CUT_SERVICE_CODE_:'CUT', WOOD_SERVICE_CODE_:'WOOD', PRINT_SERVICE_CODE_:'PRINT',
  sheet_: () => ({}),
  itemRowsFor_: () => ({ rows: سطور }),
  findRow_: () => 5
};
ctx.sheet_ = (name) => name==='Orders'
  ? { getRange: (r,c) => ({ setValue: v => { مكتوب[c]=v; } }) }
  : {};
vm.createContext(ctx);
vm.runInContext(ثوابت, ctx);
vm.runInContext(ثوابت, ctx);
vm.runInContext(grab('isServiceCode_') + '\n' + grab('recomputeOrderTotals_'), ctx);
ctx.recomputeOrderTotals_('W1');

// العمود ٨ = عدد القطع، ٩ = العيدان، ١٠ = الإجمالي
check('عدد القطع من غير بنود الخدمة', مكتوب[8] === 9, `${مكتوب[8]} (المفروض ٤ باب + ٥ إكسسوار)`);
check('العيدان زي ما هي', مكتوب[9] === 6, String(مكتوب[9]));
check('الإجمالي شامل فلوس الخدمات',
  مكتوب[10] === 4*5700 + 2*900 + 4*300 + 4*300 + 5*6, String(مكتوب[10]));

// وكمان في إنشاء الطلب نفسه (newOrder) — نفس القاعدة
const كود = /var items = o\.items \|\| \[\];[\s\S]*?\n  \}/.exec(gs)[0];
const ctx2 = { String, Number, isServiceCode_: c => c==='CUT' || c==='WOOD', o:{ items:[
  {kind:'door', qty:4}, {kind:'frame', isSet:true, qty:2},
  {kind:'acc', code:'CUT', qty:4}, {kind:'acc', code:'WOOD', qty:4}, {kind:'acc', code:'gsk', qty:5}
]}, CUT_SERVICE_CODE_:'CUT' };
vm.createContext(ctx2);
vm.runInContext(ثوابت, ctx2);
vm.runInContext(كود, ctx2);
check('نفس القاعدة وقت إنشاء الطلب', ctx2.qty === 9, `${ctx2.qty}`);
check('والعيدان', ctx2.rods === 6, String(ctx2.rods));


// ── بند القص لازم يمشي مع الباب لما المصنع يعدّل من شاشته ──────────────
// المصنع بيقدر يحذف باب أو ينقّص كميته. لو بند القص فضل بكميته القديمة،
// العميل بيدفع قص لأبواب مش موجودة — فلوس بتتحسب على حاجة ماتعملتش.
function شيتCut(سطور){
  const rows = سطور.map(r=>r.slice());
  const عمليات = [];
  return { rows, عمليات, sh: {
    getLastRow: () => rows.length + 1,
    deleteRow: (n) => { عمليات.push('حذف '+n); rows.splice(n-2,1); },
    getRange: (r,c,nr,nc) => ({
      getValues: () => rows.slice(r-2, r-2+(nr||1)).map(x=>x.slice(c-1, c-1+(nc||1))),
      setValues: (v) => { عمليات.push('كتابة '+r);
        v[0].forEach((val,k)=>{ rows[r-2][c-1+k] = val; }); }
    })
  }};
}
const بابC = (size, h, qty) => { const r=new Array(NCOLS).fill('');
  r[0]='W9'; r[3]='Door'; r[5]='A02'; r[6]=size; r[10]=qty; r[11]=5700; r[12]=qty*5700; r[19]=h; return r; };
const قصC = (size, h, qty) => { const r=new Array(NCOLS).fill('');
  r[0]='W9'; r[3]='Accessory'; r[5]='CUT'; r[6]=size; r[10]=qty; r[11]=300; r[12]=qty*300; r[19]=h; return r; };

function شغّل(سطور){
  const s = شيتCut(سطور);
  const c = { String, Number, Object, Array, RegExp,
    CUT_SERVICE_CODE_:'CUT', WOOD_SERVICE_CODE_:'WOOD', PRINT_SERVICE_CODE_:'PRINT', Math,
    DOOR_STD_HEIGHT_:215, HEAD_ITEMS:new Array(NCOLS).fill('') };
  vm.createContext(c);
  vm.runInContext(ثوابت, c);
  vm.runInContext(grab('itemRowsForMany_')+'\n'+grab('itemRowsFor_')+'\n'+grab('isServiceCode_')+'\n'
    +grab('doorRowNeedsCut_')+'\n'+grab('cutRowKey_')+'\n'+grab('syncCutRows_'), c)
  c.syncCutRows_(s.sh, 'W9');
  return s.rows;
}

// ١) الكمية نقصت من ٣ لـ ١ → بند القص ينقص لـ ١
let r = شغّل([ بابC('90x206 cm (custom)','',1), قصC('90x206 cm (custom)','',3) ]);
check('كمية البند مشيت مع الباب', r[1] && r[1][10]===1 && r[1][12]===300,
  r[1] ? `${r[1][10]} × ${r[1][11]} = ${r[1][12]}` : 'اتشال');

// ٢) الباب اتحذف خالص → البند يتشال
r = شغّل([ قصC('90x206 cm (custom)','',3) ]);
check('البند اتشال لما الباب اتشال', r.length===0, String(r.length));

// ٣) مقاسين مختلفين — كل بند يمشي مع مقاسه هو
r = شغّل([ بابC('90x206 cm (custom)','',2), بابC('90 cm',240,5),
           قصC('90x206 cm (custom)','',9), قصC('90 cm',240,9) ]);
check('كل بند مع مقاسه', r[2][10]===2 && r[3][10]===5, `${r[2][10]} و ${r[3][10]}`);

// ٤) باب عادي بارتفاع استاندر مالوش قص — والبند بتاعه يتشال
r = شغّل([ بابC('90 cm',215,4), قصC('90 cm',215,4) ]);
check('الارتفاع الاستاندر مالوش بند قص', r.length===1 && r[0][3]==='Door');

// ٥) مفيش تغيير مطلوب → مفيش أي كتابة على الشيت
{
  const s = شيتCut([ بابC('90x206 cm (custom)','',2), قصC('90x206 cm (custom)','',2) ]);
  const c = { String, Number, Object, Array, RegExp,
    CUT_SERVICE_CODE_:'CUT', WOOD_SERVICE_CODE_:'WOOD', PRINT_SERVICE_CODE_:'PRINT', Math,
    DOOR_STD_HEIGHT_:215, HEAD_ITEMS:new Array(NCOLS).fill('') };
  vm.createContext(c);
  vm.runInContext(ثوابت, c);
  vm.runInContext(grab('itemRowsForMany_')+'\n'+grab('itemRowsFor_')+'\n'+grab('isServiceCode_')+'\n'
    +grab('doorRowNeedsCut_')+'\n'+grab('cutRowKey_')+'\n'+grab('syncCutRows_'), c)
  c.syncCutRows_(s.sh, 'W9');
  check('مفيش كتابة من غير داعي', s.عمليات.length===0, s.عمليات.join('، '));
}


// ٦) الدالة لازم تقول إنها غيّرت حاجة — التطبيق بيعتمد على ده عشان يرمي نسخته
//    المحفوظة من الأصناف. من غيره أرقام الأصناف عنده بتزحلق عن الشيت.
function عدد_التغييرات(سطور){
  const s = شيتCut(سطور);
  const c = { String, Number, Object, Array, RegExp,
    CUT_SERVICE_CODE_:'CUT', WOOD_SERVICE_CODE_:'WOOD', PRINT_SERVICE_CODE_:'PRINT', Math,
    DOOR_STD_HEIGHT_:215, HEAD_ITEMS:new Array(NCOLS).fill('') };
  vm.createContext(c);
  vm.runInContext(ثوابت, c);
  vm.runInContext(grab('itemRowsForMany_')+'\n'+grab('itemRowsFor_')+'\n'+grab('isServiceCode_')+'\n'
    +grab('doorRowNeedsCut_')+'\n'+grab('cutRowKey_')+'\n'+grab('syncCutRows_'), c)
  return c.syncCutRows_(s.sh, 'W9');
}
check('بترجّع ١ لما بند اتعدّل',
  عدد_التغييرات([ بابC('90x206 cm (custom)','',1), قصC('90x206 cm (custom)','',3) ]) === 1);
check('بترجّع صفر لما مفيش تغيير',
  عدد_التغييرات([ بابC('90x206 cm (custom)','',2), قصC('90x206 cm (custom)','',2) ]) === 0);
check('بترجّع صفر لما الطلب مالوش بنود قص',
  عدد_التغييرات([ بابC('90x206 cm (custom)','',2) ]) === 0);


// ── بند «تدعيم خشب» على السيرفر ────────────────────────────────────────
// الفرق عن القص: التدعيم اختيار من الموزّع ومش متسجّل على سطر الباب، فالسيرفر
// مايعرفش أنهي أبواب اتختارلها. أقصى اللي يقدر عليه — ومطلوب منه — إنه
// مايحاسبش على أبواب اتشالت: البند مايزيدش عن أبواب مقاسه، ويتشال لو المقاس
// فضي. الاتجاه ده آمن: مابيزوّدش على العميل أبدًا.
const خشبC = (size, h, qty) => { const r=new Array(NCOLS).fill('');
  r[0]='W9'; r[3]='Accessory'; r[5]='WOOD'; r[6]=size; r[10]=qty; r[11]=300; r[12]=qty*300; r[19]=h; return r; };

// الباب نقص من ٥ لـ ٢ → بند التدعيم ينقص لـ ٢ (مايزيدش عن الأبواب الموجودة)
let rw = شغّل([ بابC('70 cm','',2), خشبC('70 cm','',5) ]);
check('التدعيم مايزيدش عن أبواب مقاسه', rw[1] && rw[1][10]===2 && rw[1][12]===600,
  rw[1] ? `${rw[1][10]} × ${rw[1][11]} = ${rw[1][12]}` : 'اتشال');

// الباب اتحذف → البند يتشال
rw = شغّل([ خشبC('70 cm','',3) ]);
check('التدعيم اتشال لما الباب اتشال', rw.length===0, String(rw.length));

// الأبواب أكتر من البند (باب من غير تدعيم) → البند زي ما هو، مايزيدش
rw = شغّل([ بابC('70 cm','',9), خشبC('70 cm','',2) ]);
check('التدعيم مابيزيدش لوحده لما الأبواب تزيد', rw[1] && rw[1][10]===2, rw[1] ? String(rw[1][10]) : 'اتشال');

// القص والتدعيم مع بعض في نفس الطلب — كل واحد بقاعدته
rw = شغّل([ بابC('90x206 cm (custom)','',2),
            قصC('90x206 cm (custom)','',7), خشبC('90x206 cm (custom)','',7) ]);
check('القص بيتظبط بالضبط والتدعيم بالسقف',
  rw[1] && rw[1][10]===2 && rw[2] && rw[2][10]===2,
  `قص=${rw[1]&&rw[1][10]} تدعيم=${rw[2]&&rw[2][10]}`);

console.log(`\nالنتيجة النهائية: ${pass} نجحت، ${fail} فشلت`);
process.exit(fail?1:0);
