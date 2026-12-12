// «حذف» من شاشة المصنع — السلوك الحالي (v377+، والسيرفر v408).
//
// الحذف مش بيمسح السطور خلاص: بينقل الطلب لأرشيف المحذوف (Archived=Y،
// Archived At، Deleted At، والحالة القديمة في Deleted Prev) عشان يتسترجع
// بزرار «استرجاع» خلال ٣٠ يوم، وبعدها المسح التلقائي بيشيله نهائي.
//
// الاختبار بيشغّل فرع deleteOrder الحقيقي من apps_script.gs على شيت وهمي،
// وبيغطي الحالات اللي بتوجع في الشغل الحقيقي: الحذف مرتين، طلب ملخّصه راح
// وسطور أصنافه فاضلة، والمسلّم/الملغي اللي مالهمش رصيد يرجع.
import fs from 'fs';
import vm from 'node:vm';
let pass=0, fail=0;
const check=(n,ok,x='')=>{ console.log((ok?'✅':'❌')+' '+n+(x?'  — '+x:'')); ok?pass++:fail++; };
const gs = fs.readFileSync(new URL('../apps_script.gs', import.meta.url), 'utf8');
const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');

const delBlock = /if \(action === 'deleteOrder'\)[\s\S]*?\n    \}\n/.exec(gs);
check('لقينا فرع الحذف', !!delBlock);
const clearSrc = /function clearItemRows_\(sh, id\) \{[\s\S]*?\n\}/.exec(gs);
check('لقينا clearItemRows_', !!clearSrc);

// أرقام الأعمدة من الملف نفسه — لو الأعمدة اتزحزحت الاختبار يمشي معاها
const cols = {};
for(const m of gs.matchAll(/var (COL_[A-Z_]+)\s*=\s*(\d+);/g)) cols[m[1]] = Number(m[2]);
const عدد_الأعمدة = Math.max(...Object.values(cols), 20);

function شيت(rows){
  const data = rows.map(r => { const c = r.slice(); while(c.length < عدد_الأعمدة) c.push(''); return c; });
  const خلية = (r,c) => { while(data.length < r) data.push(new Array(عدد_الأعمدة).fill('')); return data[r-1]; };
  return {
    data,
    getLastRow: () => data.length,
    getRange: (r,c,nr,nc) => nr === undefined
      ? { getValue: () => خلية(r,c)[c-1],
          setValue: v => { خلية(r,c)[c-1] = v; } }
      : { getValues: () => Array.from({length:nr},(_,i)=>خلية(r+i,c).slice(c-1,c-1+nc)),
          setValues: vs => vs.forEach((row,i)=>row.forEach((v,j)=>{ خلية(r+i,c)[c-1+j] = v; })) },
    deleteRow: pos => data.splice(pos-1,1),
    deleteRows: (pos,n) => data.splice(pos-1,n),
    appendRow: row => data.push(row.slice())
  };
}

// أوامر: [id, phone, status] — بتتحوّل لصفوف بالأعمدة الصح
function بيئة(أوامر, أصناف, pwOk = true){
  const صفوف = [new Array(عدد_الأعمدة).fill('HEAD')];
  for(const [id, phone, status] of أوامر){
    const r = new Array(عدد_الأعمدة).fill('');
    r[0] = id; r[cols.COL_PHONE-1] = phone; r[cols.COL_STATUS-1] = status;
    صفوف.push(r);
  }
  const shO = شيت(صفوف);
  const shI = شيت([['HEAD'], ...أصناف.map(id => [id])]);
  const سجل = { رجوع_رصيد: [], حذف_مسجّل: [], أخطاء: [] };
  const ctx = {
    action:'deleteOrder', cb:'',
    e:{ parameter:{ id:'', pw:'x' } },
    String, Number, Object, Date, Array,
    ...cols,
    SHEET_ORDERS:'O', HEAD_ORDERS:[], SHEET_ITEMS:'I', HEAD_ITEMS:[],
    checkAdminPw_: () => pwOk, adminPwError_: () => 'pw',
    LockService: { getScriptLock: () => ({ waitLock(){}, releaseLock(){} }) },
    perfWait_: () => {},                      // v408: قياس الزمن — مش محتاجينه هنا
    sheet_: (name) => name === 'O' ? shO : shI,
    findRow_: (sh,id) => { for(let i=1;i<sh.data.length;i++) if(String(sh.data[i][0])===String(id)) return i+1; return -1; },
    restoreStockForOrderId_: (id) => { سجل.رجوع_رصيد.push(String(id)); },
    recordDeleted327_: (pairs) => { pairs.forEach(p => سجل.حذف_مسجّل.push(String(p[0]) + '|' + String(p[1]))); },
    reply: (o) => o
  };
  return { ctx, shO, shI, سجل };
}
function احذف(أوامر, أصناف, id, pwOk = true){
  const { ctx, shO, shI, سجل } = بيئة(أوامر, أصناف, pwOk);
  ctx.e.parameter.id = id;
  vm.createContext(ctx);
  const رد = vm.runInContext(clearSrc[0] + '\n(function(){ ' + delBlock[0] + '\nreturn null; })();', ctx);
  return { رد, أوامر: shO, أصناف: shI, سجل };
}
const خلية_طلب = (shO, id, col) => {
  const r = shO.data.findIndex((row,i) => i>0 && String(row[0]) === String(id));
  return r < 0 ? null : shO.data[r][col-1];
};

// ═══ الحالة العادية: نقل لأرشيف المحذوف، مش مسح ═══
{
  const r = احذف([['A','01000000001','New'],['B','01000000002','In Progress']], ['A','B','B','B'], 'B');
  check('الرد ok ومعلّم إنه أرشيف', r.رد && r.رد.ok === true && r.رد.archived === true, JSON.stringify(r.رد));
  check('السطر لسه في الشيت (بيتمسح بعد ٣٠ يوم مش دلوقتي)', !!خلية_طلب(r.أوامر,'B',1));
  check('Archived = Y', خلية_طلب(r.أوامر,'B',cols.COL_ARCHIVED) === 'Y', String(خلية_طلب(r.أوامر,'B',cols.COL_ARCHIVED)));
  check('Archived At و Deleted At اتكتبوا', !!خلية_طلب(r.أوامر,'B',cols.COL_ARCHIVED_AT) && !!خلية_طلب(r.أوامر,'B',cols.COL_DELETED_AT));
  check('الحالة القديمة اتحفظت في Deleted Prev', خلية_طلب(r.أوامر,'B',cols.COL_DEL_PREV) === 'In Progress', String(خلية_طلب(r.أوامر,'B',cols.COL_DEL_PREV)));
  check('سطور الأصناف فضلت (بترجع مع الاسترجاع)', r.أصناف.data.slice(1).map(x=>x[0]).join('') === 'ABBB');
  check('الرصيد رجع مرة واحدة', r.سجل.رجوع_رصيد.join() === 'B', r.سجل.رجوع_رصيد.join());
  check('اتسجّل في سجل المحذوفات بتليفونه (عشان يختفي من «تابع طلبك»)',
    r.سجل.حذف_مسجّل.join() === 'B|01000000002', r.سجل.حذف_مسجّل.join());
  check('الطلب التاني ما اتلمسش', خلية_طلب(r.أوامر,'A',cols.COL_ARCHIVED) === '', String(خلية_طلب(r.أوامر,'A',cols.COL_ARCHIVED)));
}

// ═══ الحذف مرتين: رد آمن، ومن غير رجوع رصيد تاني ═══
{
  // نفس الشيت مرتين — النداء التاني بيلاقي Deleted At متكتوب
  const b = بيئة([['B','01000000002','In Progress']], ['B']);
  b.ctx.e.parameter.id = 'B';
  vm.createContext(b.ctx);
  const كود = clearSrc[0] + '\n(function(){ ' + delBlock[0] + '\nreturn null; })();';
  const first = vm.runInContext(كود, b.ctx);
  const second = vm.runInContext(كود, b.ctx);
  const rr = { first, second, سجل: b.سجل };
  check('الحذف الأول بيرجّع رصيد', rr.first.ok === true && rr.سجل.رجوع_رصيد.length === 1);
  check('الحذف التاني بيرد ok ومعلّم already', rr.second && rr.second.ok === true && rr.second.already === true, JSON.stringify(rr.second));
  check('ومابيرجّعش الرصيد تاني', rr.سجل.رجوع_رصيد.length === 1, rr.سجل.رجوع_رصيد.join());
  check('ومابيسجّلش حذف مكرر', rr.سجل.حذف_مسجّل.length === 1, rr.سجل.حذف_مسجّل.join());
}

// ═══ المسلَّم والملغي: مالهمش رصيد يرجع ═══
{
  const مسلّم = احذف([['D','01000000003','Delivered']], ['D'], 'D');
  check('المسلَّم: مفيش رجوع رصيد', مسلّم.سجل.رجوع_رصيد.length === 0, مسلّم.سجل.رجوع_رصيد.join());
  check('والمسلَّم بيتأرشف عادي', مسلّم.رد.ok === true && خلية_طلب(مسلّم.أوامر,'D',cols.COL_ARCHIVED) === 'Y');
  const ملغي = احذف([['C','01000000004','Cancelled']], ['C'], 'C');
  check('الملغي: مفيش رجوع رصيد مزدوج', ملغي.سجل.رجوع_رصيد.length === 0, ملغي.سجل.رجوع_رصيد.join());
}

// ═══ طلب ملخّصه راح من حذف قديم قطع في نصه: نكمّل تنظيف الأصناف ═══
{
  const r = احذف([['A','01000000001','New']], ['A','B','B','B'], 'B');
  check('الرد ok ومعلّم alreadyGone', r.رد && r.رد.ok === true && r.رد.alreadyGone === true, JSON.stringify(r.رد));
  check('سطور الأصناف اليتيمة اتمسحت', r.أصناف.data.slice(1).map(x=>x[0]).join('') === 'A', r.أصناف.data.slice(1).map(x=>x[0]).join(''));
  check('مفيش رجوع رصيد (اترجّع في النداء اللي قطع)', r.سجل.رجوع_رصيد.length === 0);
  check('مفيش تسجيل حذف جديد (مفيش سطر ملخّص)', r.سجل.حذف_مسجّل.length === 0);
}

// ═══ طلب مش موجود خالص ═══
{
  const r = احذف([['A','01000000001','New']], ['A'], 'ZZ');
  check('طلب مش موجود خالص = خطأ واضح', r.رد && r.رد.ok === false && r.رد.error === 'الطلب مش موجود', JSON.stringify(r.رد));
}

// ═══ الصلاحية ═══
{
  const r = احذف([['A','01000000001','New']], ['A'], 'A', false);
  check('من غير كلمة سر المصنع مفيش حذف', r.رد && r.رد.ok === false && r.سجل.حذف_مسجّل.length === 0 && r.سجل.رجوع_رصيد.length === 0);
}

// ═══ ناحية التطبيق ═══
check('مهلة الحذف أطول من المهلة العادية',
  /const DELETE_TIMEOUT_MS = (\d+)/.test(html) &&
  Number(/const DELETE_TIMEOUT_MS = (\d+)/.exec(html)[1]) > Number(/const JSONP_TIMEOUT_MS = (\d+)/.exec(html)[1]));
check('الحذف بيستعمل المهلة الطويلة دي',
  /action=deleteOrder[\s\S]{0,200}DELETE_TIMEOUT_MS/.test(html));
check('«الطلب مش موجود» = اتمسح خلاص، مش فشل',
  /مش موجود\/\.test\(msg\)\)\s*return \{ gone:true, already:true \}/.test(html));
check('فيه محاولة تانية أوتوماتيك لو الاتصال قطع',
  /catch\(err1\)\{[\s\S]{0,400}await deleteOrderCall_\(id\)/.test(html));
check('الطلب بيتشال من النشط والأرشيف والأصناف مع بعض',
  /function forgetOrderLocally_\(id, *softDeleted\)\{[\s\S]*?archRows[\s\S]*?delete state\.admin\.items\[id\]/.test(html));
check('والنسخة المحفوظة بتتحدّث كمان (ما يرجعش تاني بعد إعادة الفتح)',
  /function forgetOrderLocally_\(id, *softDeleted\)\{[\s\S]*?saveAdminCache_/.test(html));
check('زرار الحذف بيرجع شغّال مهما حصل', /delBusy = null; render\(\);\n\}/.test(html));

console.log(`\nالنتيجة: ${pass} نجحت، ${fail} فشلت`);
process.exit(fail?1:0);
