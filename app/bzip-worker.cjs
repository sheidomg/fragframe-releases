'use strict';
const fs = require('node:fs');
const {workerData, parentPort} = require('node:worker_threads');
const Stream = require('./lib/seek-bzip/lib/stream');
const bzip = require('./lib/seek-bzip/lib');
const {source, dest, max} = workerData;
const input = new Stream(), buf = Buffer.alloc(65536), chunk = Buffer.alloc(262144);
let src, out, cursor=0, len=0, end=0, size=0;
input.readByte=()=>{
  if(cursor===len) {
    cursor=0;
    len=fs.readSync(src,buf,0,buf.length,null);
    if(!len) throw Error('Архив BZ2 оборван');
  }
  return buf[cursor++];
};
function flush(){
  let at=0;
  while(at<end)at+=fs.writeSync(out,chunk,at,end-at);
  end=0;
}
try{
  src=fs.openSync(source,'r');
  out=fs.openSync(dest,'wx');
  bzip.decode(input,{writeByte(b){
    if(++size>max)throw Error('Размер демки превышает 3 ГБ');
    chunk[end++]=b;
    if(end===chunk.length)flush();
  }});
  flush();
  if(!size)throw Error('Архив пуст');
} catch(e){parentPort.postMessage(String(e.message));}
finally{if(src!==undefined)fs.closeSync(src);if(out!==undefined)fs.closeSync(out);}
