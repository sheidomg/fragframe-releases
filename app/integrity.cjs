'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const PUBLIC='MCowBQYDK2VwAyEAAqijGsOL1/k4XKhGDmZgI4xHSpuTEYQmO5Dlk8b/474=';
function digest(file){
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}
function verify(root,home,key=PUBLIC) {
  const bundle=path.join(root,'resources');
  const {files,signature}=JSON.parse(fs.readFileSync(path.join(bundle,'integrity.json'),'utf8'));
  const pub=crypto.createPublicKey({key:Buffer.from(key,'base64'),type:'spki',format:'der'});
  if(!crypto.verify(null,Buffer.from(JSON.stringify(files)),pub,Buffer.from(signature,'base64')))throw Error('signature');
  for(const name of ['app/package.json','app/main.cjs','app/preload.cjs','app/account.cjs','app/license.cjs'])
    if(!Object.hasOwn(files,name))throw Error('incomplete package');
  for(const [name,hash] of Object.entries(files))
    if(digest(path.join(bundle,name))!==hash)throw Error('integrity');
  const id=fs.readFileSync(path.join(bundle,'install.id'),'utf8');
  if(!/^[a-f0-9]{32}$/.test(id))throw Error('invalid install');
  const registered=fs.readFileSync(path.join(home,'FragFrameStudio','installations',id),'utf8').trim();
  if(path.resolve(registered).toLowerCase()!==path.resolve(root).toLowerCase())throw Error('installation moved');
  return true;
}
module.exports={verify,digest};
