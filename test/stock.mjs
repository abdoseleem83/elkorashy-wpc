import fs from 'fs';
// الدالة بتتسحب من السكربت نفسه (كان بيقرا ملف مؤقت /tmp/fn.js مش موجود)
const gs = fs.readFileSync(new URL('../apps_script.gs', import.meta.url), 'utf8');
const fn = /function adjustStockForItems_\(items, dir\)\{[\s\S]*?\n\}/.exec(gs)[0];

function makeSheet(rows){                 // محاكاة بسيطة لـ Sheets
  const data = rows.map(r=>r.slice());
  return {
    getLastRow: ()=>data.length+1,
    getRange: (r,c,nr,nc)=>({
      getValues: ()=>data.slice(r-2, r-2+nr).map(x=>x.slice(c-1, c-1+nc)),
      setValues: (v)=>{ v.forEach((row,i)=>{ row.forEach((val,j)=>{ data[r-2+i][c-1+j]=val; }); }); },
      setValue: (v)=>{ data[r-2][c-1]=v; }
    }),
    _data: data
  };
}
let SH;
globalThis.sheet_ = ()=>SH;
// دوال/ثوابت السكربت اللي adjustStockForItems_ بتعتمد عليها (اتضافت بعد كتابة الاختبار)
globalThis.DOOR_CODE_ALIASES_ = { 'A015': 'A013' };
globalThis.doorCode_ = c => { const k = String(c == null ? '' : c).trim(); return globalThis.DOOR_CODE_ALIASES_[k] || k; };
globalThis.SHEET_STOCK=''; globalThis.HEAD_STOCK=[];
// v326: على اللايف الفلاج ده true — الجرد بيتعدّل بالإيد والتطبيق مابيلمسش المخزون.
// الاختبار بيشغّل المنطق نفسه (بـfalse) عشان لو رجع اشتغل ما يخصمش مرتين.
globalThis.STOCK_MANUAL_ONLY_294 = false;
const adjust = new Function('items','dir', fn.replace(/^function adjustStockForItems_\(items, dir\)\{/,'').replace(/\}$/,''));

const cases = [
  ['سطر واحد',            [['A01','70',10,'']], [{kind:'door',code:'A01',w:'70',qty:3}], -1, 7],
  ['سطرين نفس الكود والمقاس', [['A01','70',10,'']], [{kind:'door',code:'A01',w:'70',qty:3},{kind:'door',code:'A01',w:'70',qty:2}], -1, 5],
  ['تلات سطور نفس المفتاح',   [['A01','70',10,'']], [{kind:'door',code:'A01',w:'70',qty:1},{kind:'door',code:'A01',w:'70',qty:1},{kind:'door',code:'A01',w:'70',qty:1}], -1, 7],
  ['مقاسات مختلفة',        [['A01','70',10,''],['A01','80',5,'']], [{kind:'door',code:'A01',w:'70',qty:4},{kind:'door',code:'A01',w:'80',qty:2}], -1, null],
  ['رجوع الرصيد (+1)',      [['A01','70',5,'']], [{kind:'door',code:'A01',w:'70',qty:3},{kind:'door',code:'A01',w:'70',qty:2}], +1, 10],
  ['كود مش في المخزن',      [['A01','70',10,'']], [{kind:'door',code:'A99',w:'70',qty:3}], -1, 10],
  ['مقاس خاص (بدون w)',     [['A01','70',10,'']], [{kind:'door',code:'A01',w:'',qty:3}], -1, 10],
  ['أصناف مش أبواب',        [['A01','70',10,'']], [{kind:'frame',code:'A01',w:'70',qty:3}], -1, 10],
];
let pass=0;
for(const [name, rows, items, dir, expect] of cases){
  SH = makeSheet(rows);
  adjust(items, dir);
  if(expect===null){
    const ok = SH._data[0][2]===6 && SH._data[1][2]===3;
    console.log((ok?'✅':'❌'), name, '→', SH._data.map(r=>r[0]+'/'+r[1]+'='+r[2]).join(', '));
    if(ok) pass++;
  } else {
    const got=SH._data[0][2], ok=got===expect;
    console.log((ok?'✅':'❌'), name, '→ المتوقع', expect, '| الفعلي', got);
    if(ok) pass++;
  }
}
console.log(`\n${pass}/${cases.length} نجحت`);
