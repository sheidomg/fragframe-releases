'use strict';
// Каждый русский текст, который может попасть на экран, должен иметь перевод на английский.
const test=require('node:test'),assert=require('node:assert'),fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process');
const {en,t,byLocale,EN}=require('./i18n.js');
const CYR=/[а-яё]/i;
// Разбор кода встроенным в Node парсером: собирает строки, склейки и шаблоны; на место значений ставит 7
const SCAN=`
const acorn=require('internal/deps/acorn/acorn/dist/acorn'),fs=require('fs'),path=require('path'),dir=process.argv[1],out=[];
const parts=n=>n.type==='BinaryExpression'&&n.operator==='+'?[...parts(n.left),...parts(n.right)]:n.type==='Literal'&&typeof n.value==='string'?[n.value]:n.type==='TemplateLiteral'?n.quasis.flatMap((q,i)=>i<n.expressions.length?[q.value.cooked,null]:[q.value.cooked]):[null];
const isStr=n=>(n.type==='Literal'&&typeof n.value==='string')||n.type==='TemplateLiteral'||(n.type==='BinaryExpression'&&n.operator==='+');
const walk=(n,up,f)=>{if(!n||typeof n!=='object')return;if(Array.isArray(n))return n.forEach(x=>walk(x,up,f));if(n.type){
 if(isStr(n)&&!(up&&up.type==='BinaryExpression'&&up.operator==='+'&&parts(up).some(x=>x!==null))){let s='';for(const p of parts(n))s+=p===null?(s.endsWith('7')?'':'7'):p;if(/[а-яё]/i.test(s))out.push([f,s]);}
 up=n;}for(const k in n)if(k!=='type'&&typeof n[k]==='object')walk(n[k],up,f);};
for(const f of fs.readdirSync(dir))if(/\\.(js|cjs)$/.test(f)&&!/\\.test\\.|^i18n|^fragframe_spec/.test(f))walk(acorn.parse(fs.readFileSync(path.join(dir,f),'utf8'),{ecmaVersion:'latest',sourceType:'script',allowReturnOutsideFunction:true}),null,f);
console.log(JSON.stringify(out));`;
test('у каждого русского текста есть английский перевод',()=>{
  const all=JSON.parse(execFileSync(process.execPath,['--expose-internals','-e',SCAN,__dirname],{encoding:'utf8',maxBuffer:1<<26}));
  assert.ok(all.length>1000,'нашлось строк: '+all.length);
  const skip=/^handler_name=/;
  const missing=all.filter(([,s])=>!skip.test(s)&&s!=='Русский'&&CYR.test(en(s))).map(x=>x.join(': '));
  assert.deepEqual(missing,[]);
});
test('в словаре совпадает число подставляемых значений, в переводе нет русских букв',()=>{
  const n=s=>s.split('{}').length;
  for(const [ru,e] of Object.entries(EN)){assert.equal(n(ru),n(e),ru);assert.ok(!CYR.test(e),ru);}
});
test('составные строки, журнал и имена',()=>{
  assert.equal(en('Раунд 5 · 3 K12'),'Round 5 · 3 K12');
  assert.equal(en('12:01:05  [+12.5 с] Клип 3: ошибка (попытка 1): CS2 отключился'),'12:01:05  [+12.5 s] Clip 3: error (attempt 1): CS2 disconnected');
  assert.equal(en('Запуск\nКлип 2: повторная попытка'),'Starting\nClip 2: second attempt');
  assert.equal(en('18 · стандарт'),'18 · standard');
  assert.equal(en('Компас'),'Компас','ник не трогаем');
  assert.equal(en('Василий Петров'),'Василий Петров');
  assert.equal(t('ru','Запуск'),'Запуск');
});
test('язык по умолчанию',()=>{for(const l of ['ru','ru-RU','uk-UA','be','kk-KZ'])assert.equal(byLocale(l),'ru');for(const l of ['en-US','de','pl-PL','run',''])assert.equal(byLocale(l),'en');});
