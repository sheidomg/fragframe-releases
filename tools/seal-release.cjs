'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {digest}=require('../app/integrity.cjs');
const root=path.resolve(process.argv[2]);
const keyfile=path.resolve(__dirname,'../server/secrets/sign-private.b64');
const app=path.join(root,'app');
const official=fs.existsSync(keyfile);
const key=official?crypto.createPrivateKey({key:Buffer.from(fs.readFileSync(keyfile,'utf8').trim(),'base64'),type:'pkcs8',format:'der'}):crypto.generateKeyPairSync('ed25519').privateKey;
const pub=crypto.createPublicKey(key).export({format:'der',type:'spki'}).toString('base64');
const guard=path.join(app,'integrity.cjs');
const src=fs.readFileSync(guard,'utf8');
if(official){
  if(!src.includes("const PUBLIC='"+pub+"'"))throw Error('Release signing key mismatch');
}else{
  console.warn('Local build only. No official release key configured.');
  fs.writeFileSync(guard,src.replace(/const PUBLIC='[^']+';/,"const PUBLIC='"+pub+"';"));
}
const files={};
function scan(dir){
  for(const e of fs.readdirSync(dir,{withFileTypes:true})){
    const p=path.join(dir,e.name);
    if(e.isDirectory())scan(p);
    else if(e.isFile()&&/\.(c?js|mjs|json|html|css|node|b64|wasm)$/i.test(e.name))
      files[path.relative(root,p).replace(/\\/g,'/')]=digest(p);
  }
}
scan(app);
for(const f of ['mirv-pov/AfxHookSource2.dll','demotools2/DemoTools2.dll','reshade/ReShade64.dll','cs2-demo-upgrade/cs2-demo-upgrade.exe'])
  files[f]=digest(path.join(root,f));
const signature=crypto.sign(null,Buffer.from(JSON.stringify(files)),key).toString('base64');
fs.writeFileSync(path.join(root,'integrity.json'),JSON.stringify({files,signature}));
console.log('Verified build inputs and signed '+Object.keys(files).length+' files');
