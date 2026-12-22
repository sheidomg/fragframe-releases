'use strict';
const fs=require('node:fs'),path=require('node:path');
const {createCanvas,loadImage}=require('@napi-rs/canvas');
const root=path.join(__dirname,'..'),brand=path.join(root,'brand');
const save=(name,data)=>fs.writeFileSync(path.join(brand,name),data);
(async()=>{
 const svg=fs.readFileSync(path.join(brand,'FragFrame.svg'));
 const image=await loadImage(svg);
 const sizes=[16,20,24,32,40,48,64,96,128,256];
 const head=Buffer.alloc(6+16*sizes.length);
 head.writeUInt16LE(1,2);head.writeUInt16LE(sizes.length,4);
 const parts=[head];let offset=head.length;
 for(const [i,n] of [...sizes,512,1024].entries()){
   const canvas=createCanvas(n,n),ctx=canvas.getContext('2d');
   ctx.imageSmoothingQuality='high';ctx.drawImage(image,0,0,n,n);
   const png=canvas.toBuffer('image/png');
   if(n===512)save('FragFrame.png',png);
   if(n===1024){save('FragFrame-1024.png',png);continue;}
   if(n>256)continue;
   if(n===256)fs.writeFileSync(path.join(root,'app/brand/mark.png'),png);
   const p=6+i*16;head[p]=head[p+1]=n%256;
   head.writeUInt16LE(1,p+4);head.writeUInt16LE(32,p+6);
   head.writeUInt32LE(png.length,p+8);head.writeUInt32LE(offset,p+12);
   offset+=png.length;parts.push(png);
 }
 const ico=Buffer.concat(parts);
 save('FragFrame.ico',ico);
 fs.writeFileSync(path.join(root,'app/brand/FragFrame.ico'),ico);
})().catch(err=>{console.error(err);process.exit(1)});
