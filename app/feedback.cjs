'use strict';
const {randomBytes}=require('node:crypto');
const {scrub}=require('./telemetry.cjs');

// One random ticket per completed render. Retries reuse it, even if a reply was lost.
function create({server,version,fetchImpl=fetch}){
  const sender=randomBytes(16).toString('hex');
  const pending=new Map();
  function offer(job){
    if(job.status!=='done'||!job.outputs?.length||job.failedClips) return;
    const id=randomBytes(16).toString('hex');
    if(pending.size>=32) pending.delete(pending.keys().next().value);
    pending.set(id,false);
    return id;
  }
  async function send({id,stars,comment}={}){
    if(pending.get(id)!==false || !Number.isInteger(stars)||stars<1||stars>5||
      typeof comment!=='string'||comment.length>300) return false;
    pending.set(id,true);
    try{
      if(!server?.startsWith('https://')) return false;
      const body=JSON.stringify({eid:id,sender,version,stars,comment:scrub(comment.trim(),300)});
      const r=await fetchImpl(server.replace(/\/$/,'')+'/feedback',{method:'POST',
        headers:{'content-type':'application/json'},redirect:'error',signal:AbortSignal.timeout(10000),body});
      if(!r.ok || (await r.json()).ok!==true) return false;
      pending.delete(id);
      return true;
    } catch { return false; }
    finally { if(pending.has(id)) pending.set(id,false); }
  }
  return {offer,send};
}

// Progress and logs can arrive many times per frame. Never postpone job boundaries.
function batch(publish,delay=150){
  let timer;
  function flush(){
    if(timer) clearTimeout(timer);
    timer=null;
    publish();
  }
  function schedule(){ if(!timer) timer=setTimeout(flush,delay); }
  return {flush,schedule};
}
module.exports={create,batch};
