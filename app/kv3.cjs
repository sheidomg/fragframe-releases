'use strict';
// Чтение/запись ресурсов Source 2 (контейнер «blocks» + KeyValues3 binary v5) — собственная реализация
// по описанию формата из ValveResourceFormat (MIT). Используется только для неба: материал .vmat_c и текстура .vtex_c.
const MAGIC5=0x4B563305,END=0xFFEEDD00;
const GUID_GENERIC=Buffer.from('7c161274e9069846aff2e63eb59037e7','hex');
const T={NULL:1,BOOLEAN:2,INT64:3,UINT64:4,DOUBLE:5,STRING:6,BLOB:7,ARRAY:8,OBJECT:9,ARRAY_TYPED:10,INT32:11,UINT32:12,TRUE:13,FALSE:14,
  INT64_ZERO:15,INT64_ONE:16,DOUBLE_ZERO:17,DOUBLE_ONE:18,FLOAT:19,INT16:20,UINT16:21,INT8:22,UINT8:23,ARRAY_BYTE:24,ARRAY_AUX:25,UINT32_ZERO:26,UINT32_ONE:27};

// --- LZ4 block ---
function lz4Decode(src,size){const out=Buffer.alloc(size);let i=0,o=0;
  while(i<src.length){const tok=src[i++];let lit=tok>>4;if(lit===15){let b;do{b=src[i++];lit+=b;}while(b===255);}
    src.copy(out,o,i,i+lit);i+=lit;o+=lit;if(i>=src.length)break;
    const off=src[i]|(src[i+1]<<8);i+=2;let len=tok&15;if(len===15){let b;do{b=src[i++];len+=b;}while(b===255);}len+=4;
    for(let k=0;k<len;k++,o++)out[o]=out[o-off];}
  if(o!==size)throw Error('LZ4: размер не совпал');return out;}

// --- типизированные значения: числа без типа читаются как double; для записи используем обёртки ---
class Typed{constructor(type,value,flag=0){this.type=type;this.value=value;this.flag=flag;}}
// Ссылка на ресурс: без флага Resource (1) CS2 отказывается загружать материал
const resource=v=>new Typed(T.STRING,v,1);
const f32=v=>new Typed(T.FLOAT,v),i32=v=>new Typed(T.INT32,v),i64=v=>new Typed(T.INT64,BigInt(v)),u64=v=>new Typed(T.UINT64,BigInt(v));

function readKV3(buf){
  if(buf.readUInt32LE(0)!==MAGIC5)throw Error('KV3: нужна версия 5');let p=4;const r32=()=>{const v=buf.readInt32LE(p);p+=4;return v;},r16=()=>{const v=buf.readUInt16LE(p);p+=2;return v;};
  const guid=buf.subarray(p,p+16);p+=16;const method=r32(),dict=r16(),frame=r16();
  const h={c1:r32(),c4:r32(),c8:r32(),types:r32(),o:r16(),a:r16(),unc:r32(),comp:r32(),blocks:r32(),blobBytes:r32(),c2:r32(),blockSizes:r32(),
    u1:r32(),z1:r32(),u2:r32(),z2:r32(),b1:r32(),b2:r32(),b4:r32(),b8:r32(),nodes:r32(),objs:r32(),arrs:r32(),elems:r32()};
  if(h.blocks)throw Error('KV3: бинарные блобы не поддерживаются');
  const take=(z,u)=>{const s=buf.subarray(p,p+z);p+=z;return method===0?Buffer.from(s):method===1?lz4Decode(s,u):(()=>{throw Error('KV3: сжатие '+method);})();};
  const B1=take(h.z1,h.u1),B2=take(h.z2,h.u2);
  const lanes=(b,c1,c2,c4,c8,start)=>{let o=start;const L={b1:o};o+=c1;if(c2){o=(o+1)&~1;}L.b2=o;o+=c2*2;if(c4){o=(o+3)&~3;}L.b4=o;o+=c4*4;if(c8){o=(o+7)&~7;}L.b8=o;o+=c8*8;L.end=o;return L;};
  const A=lanes(B1,h.c1,h.c2,h.c4,h.c8,0),M=lanes(B2,h.b1,h.b2,h.b4,h.b8,h.objs*4);
  // строки: количество — первый int32 в b4 буфера 1, сами строки — в начале b1
  const nStr=B1.readInt32LE(A.b4);const strings=[];{let o=A.b1;for(let k=0;k<nStr;k++){const e=B1.indexOf(0,o);strings.push(B1.toString('utf8',o,e));o=e+1;}}
  const cur={ty:M.end,obj:0};
  // читатели «дорожек»: основной (буфер 2) и вспомогательный (буфер 1, для ARRAY_TYPE_AUXILIARY_BUFFER)
  const lane=(B,L)=>{const c={b1:L.b1,b2:L.b2,b4:L.b4,b8:L.b8};return {
    b1:()=>B[c.b1++],b1s:()=>B.readInt8(c.b1++),b2:()=>{const v=B.readUInt16LE(c.b2);c.b2+=2;return v;},b4:()=>{const v=B.readInt32LE(c.b4);c.b4+=4;return v;},
    b4u:()=>{const v=B.readUInt32LE(c.b4);c.b4+=4;return v;},f:()=>{const v=B.readFloatLE(c.b4);c.b4+=4;return v;},
    b8:k=>{const v=k==='d'?B.readDoubleLE(c.b8):k==='u'?B.readBigUInt64LE(c.b8):B.readBigInt64LE(c.b8);c.b8+=8;return v;}};};
  const main=lane(B2,M),aux=lane(B1,{b1:A.b1+strBytes(),b2:A.b2,b4:A.b4+4,b8:A.b8});
  function strBytes(){let o=A.b1;for(let k=0;k<nStr;k++)o=B1.indexOf(0,o)+1;return o-A.b1;}
  const types=()=>{let t=B2[cur.ty++];const flag=(t&0x80)?B2[cur.ty++]:0;if(t&0x40)cur.ty++;return {t:t&0x3f,flag};};
  const str=i=>i<0||i>=strings.length?'':strings[i];
  function value(t,rd=main){switch(t){
    case T.NULL:return null;case T.TRUE:return true;case T.FALSE:return false;case T.BOOLEAN:return !!rd.b1();
    case T.INT64_ZERO:return i64(0);case T.INT64_ONE:return i64(1);case T.DOUBLE_ZERO:return 0;case T.DOUBLE_ONE:return 1;case T.UINT32_ZERO:return new Typed(T.UINT32,0);case T.UINT32_ONE:return new Typed(T.UINT32,1);
    case T.INT8:return new Typed(T.INT8,rd.b1s());case T.UINT8:return new Typed(T.UINT8,rd.b1());case T.INT16:return new Typed(T.INT16,(rd.b2()<<16)>>16);case T.UINT16:return new Typed(T.UINT16,rd.b2());
    case T.INT32:return i32(rd.b4());case T.UINT32:return new Typed(T.UINT32,rd.b4u());case T.FLOAT:return f32(rd.f());
    case T.INT64:return new Typed(T.INT64,rd.b8('i'));case T.UINT64:return new Typed(T.UINT64,rd.b8('u'));case T.DOUBLE:return rd.b8('d');
    case T.STRING:return str(rd.b4());
    case T.ARRAY:{const n=main.b4(),out=[];for(let k=0;k<n;k++){out.push(value(types().t));}return out;}
    case T.ARRAY_TYPED:case T.ARRAY_BYTE:case T.ARRAY_AUX:{const n=t===T.ARRAY_TYPED?main.b4():main.b1();const et=types().t;const src=t===T.ARRAY_AUX?aux:main;const out=[];for(let k=0;k<n;k++)out.push(value(et,src));out.typed=et;out.kind=t;return out;}
    case T.OBJECT:{const n=B2.readInt32LE(cur.obj*4);cur.obj++;const o={};for(let k=0;k<n;k++){const {t:mt}=types();const key=str(main.b4());o[key]=value(mt);}return o;}
    default:throw Error('KV3: тип '+t+' не поддерживается');}}
  const root=value(types().t);if(B2.readUInt32LE(cur.ty)!==END)throw Error('KV3: нет маркера конца');
  return {guid:Buffer.from(guid),root};}

// Запись: без сжатия (method 0), всё в буфере 2, буфер 1 — только строки.
function writeKV3(root,guid=GUID_GENERIC){
  const strings=[],sidx=new Map();const S=s=>{if(s==='')return -1;if(!sidx.has(s)){sidx.set(s,strings.length);strings.push(s);}return sidx.get(s);};
  const b1=[],b2=[],b4=[],b8=[],objs=[],types=[];// b4: {i|u|f,v}
  function typeOf(v){if(v===null)return T.NULL;if(v instanceof Typed)return v.type;if(typeof v==='boolean')return v?T.TRUE:T.FALSE;if(typeof v==='number')return T.DOUBLE;if(typeof v==='string')return T.STRING;if(typeof v==='bigint')return T.INT64;if(Array.isArray(v))return v.typed?T.ARRAY_TYPED:T.ARRAY;if(typeof v==='object')return T.OBJECT;throw Error('KV3: значение '+typeof v);}
  const mark=(t,v)=>{if(v instanceof Typed&&v.flag)types.push(t|0x80,v.flag);else types.push(t);};
  function put(t,v){const x=v instanceof Typed?v.value:v;switch(t){
    case T.NULL:case T.TRUE:case T.FALSE:return;case T.BOOLEAN:b1.push(x?1:0);return;
    case T.INT8:b1.push(x&255);return;case T.UINT8:b1.push(x&255);return;case T.INT16:case T.UINT16:b2.push(x&0xffff);return;
    case T.INT32:b4.push(['i',x]);return;case T.UINT32:b4.push(['u',x]);return;case T.FLOAT:b4.push(['f',x]);return;
    case T.INT64:b8.push(['i',BigInt(x)]);return;case T.UINT64:b8.push(['u',BigInt(x)]);return;case T.DOUBLE:b8.push(['d',x]);return;
    case T.STRING:b4.push(['i',S(x)]);return;
    case T.ARRAY:b4.push(['i',x.length]);for(const e of x){const et=typeOf(e);mark(et,e);put(et,e);}return;
    case T.ARRAY_TYPED:{b4.push(['i',x.length]);types.push(x.typed);for(const e of x)put(x.typed,e);return;}
    case T.OBJECT:{const keys=Object.keys(x);objs.push(keys.length);for(const k of keys){const vt=typeOf(x[k]);mark(vt,x[k]);b4.push(['i',S(k)]);put(vt,x[k]);}return;}
    default:throw Error('KV3: запись типа '+t);}}
  const rt=typeOf(root);types.push(rt);put(rt,root);
  // буфер 1: строки + b4 [count]
  const sb=Buffer.concat(strings.map(s=>Buffer.concat([Buffer.from(s,'utf8'),Buffer.from([0])])));
  const off4=(sb.length+3)&~3;const B1=Buffer.alloc(off4+4);sb.copy(B1,0);B1.writeInt32LE(strings.length,off4);
  // буфер 2
  let o=objs.length*4;const s1=o;o+=b1.length;if(b2.length)o=(o+1)&~1;const s2=o;o+=b2.length*2;if(b4.length)o=(o+3)&~3;const s4=o;o+=b4.length*4;if(b8.length)o=(o+7)&~7;const s8=o;o+=b8.length*8;const st=o;o+=types.length;const total=o+4;
  const B2=Buffer.alloc(total);objs.forEach((n,k)=>B2.writeInt32LE(n,k*4));Buffer.from(b1).copy(B2,s1);b2.forEach((v,k)=>B2.writeUInt16LE(v,s2+k*2));
  b4.forEach(([k,v],j)=>k==='f'?B2.writeFloatLE(v,s4+j*4):k==='u'?B2.writeUInt32LE(v>>>0,s4+j*4):B2.writeInt32LE(v|0,s4+j*4));
  b8.forEach(([k,v],j)=>k==='d'?B2.writeDoubleLE(v,s8+j*8):k==='u'?B2.writeBigUInt64LE(v,s8+j*8):B2.writeBigInt64LE(v,s8+j*8));
  Buffer.from(types).copy(B2,st);B2.writeUInt32LE(END,st+types.length);
  const H=Buffer.alloc(120);let p=0;const w32=v=>{H.writeInt32LE(v,p);p+=4;},w16=v=>{H.writeUInt16LE(v,p);p+=2;};
  H.writeUInt32LE(MAGIC5,0);p=4;guid.copy(H,p);p+=16;w32(0);w16(0);w16(0);
  w32(sb.length);w32(1);w32(0);w32(types.length);w16(Math.min(objs.length,65535));w16(0);w32(B1.length+B2.length);w32(B1.length+B2.length);w32(0);w32(0);w32(0);w32(0);
  w32(B1.length);w32(B1.length);w32(B2.length);w32(B2.length);w32(b1.length);w32(b2.length);w32(b4.length);w32(b8.length);w32(types.length);w32(objs.length);w32(0);w32(0);
  return Buffer.concat([H,B1,B2]);}

// --- контейнер ресурса ---
function readResource(b){const size=b.readUInt32LE(0),hv=b.readUInt16LE(4),ver=b.readUInt16LE(6);if(hv!==12)throw Error('Ресурс: заголовок '+hv);
  const boff=b.readUInt32LE(8)+8,n=b.readUInt32LE(12);const blocks=[];for(let k=0;k<n;k++){const e=boff+k*12;blocks.push({type:b.toString('ascii',e,e+4),data:b.subarray(e+4+b.readUInt32LE(e+4),e+4+b.readUInt32LE(e+4)+b.readUInt32LE(e+8))});}
  return {size,version:ver,blocks,tail:b.subarray(size)};}
function writeResource(blocks,version=1,tail=null){const n=blocks.length;let o=16+n*12;const parts=[];const table=Buffer.alloc(16+n*12);
  table.writeUInt16LE(12,4);table.writeUInt16LE(version,6);table.writeUInt32LE(8,8);table.writeUInt32LE(n,12);
  blocks.forEach((bl,k)=>{const pad=(16-(o%16))%16;if(pad){const z=Buffer.alloc(pad);if(pad>=5)z.write('S2V',0,'ascii');parts.push(z);o+=pad;}
    const e=16+k*12;table.write(bl.type,e,'ascii');table.writeUInt32LE(o-(e+4),e+4);table.writeUInt32LE(bl.data.length,e+8);parts.push(bl.data);o+=bl.data.length;});
  table.writeUInt32LE(o,0);return Buffer.concat([table,...parts,...(tail?[tail]:[])]);}

// RERL: список внешних ссылок {id(u64),name}
function readRERL(d){const off=d.readUInt32LE(0),n=d.readUInt32LE(4),out=[];for(let k=0;k<n;k++){const e=off+k*16;const id=d.readBigUInt64LE(e);const so=e+8+d.readUInt32LE(e+8);out.push({id,name:d.toString('utf8',so,d.indexOf(0,so))});}return out;}
function writeRERL(list){const hdr=8,ent=16*list.length;const names=list.map(x=>Buffer.concat([Buffer.from(x.name,'utf8'),Buffer.from([0])]));const out=Buffer.alloc(hdr+ent+names.reduce((a,b)=>a+b.length,0));
  out.writeUInt32LE(8,0);out.writeUInt32LE(list.length,4);let so=hdr+ent;list.forEach((x,k)=>{const e=hdr+k*16;out.writeBigUInt64LE(x.id,e);out.writeUInt32LE(so-(e+8),e+8);names[k].copy(out,so);so+=names[k].length;});return out;}

// MurmurHash64B (seed 0xEDABCDEF) — ID внешних ссылок Source 2 (проверено на файлах игры)
function murmur64(str,seed=0xEDABCDEF){const m=0x5bd1e995,r=24,mul=(a,b)=>Math.imul(a,b)>>>0;const d=Buffer.from(String(str).toLowerCase(),'utf8');let len=d.length,i=0;
  let h1=(seed^len)>>>0,h2=0;const mix=k=>{k=mul(k,m);k^=k>>>r;return mul(k,m);};
  while(len>=8){h1=(mul(h1,m)^mix(d.readUInt32LE(i)))>>>0;i+=4;h2=(mul(h2,m)^mix(d.readUInt32LE(i)))>>>0;i+=4;len-=8;}
  if(len>=4){h1=(mul(h1,m)^mix(d.readUInt32LE(i)))>>>0;i+=4;len-=4;}
  switch(len){case 3:h2^=d[i+2]<<16;case 2:h2^=d[i+1]<<8;case 1:h2^=d[i];h2=mul(h2>>>0,m);}
  h1^=h2>>>18;h1=mul(h1>>>0,m);h2^=h1>>>22;h2=mul(h2>>>0,m);h1^=h2>>>17;h1=mul(h1>>>0,m);h2^=h1>>>19;h2=mul(h2>>>0,m);
  return BigInt(h1>>>0)<<32n|BigInt(h2>>>0);}

module.exports={readKV3,writeKV3,readResource,writeResource,readRERL,writeRERL,murmur64,lz4Decode,Typed,T,resource,f32,i32,i64,u64,GUID_GENERIC};
