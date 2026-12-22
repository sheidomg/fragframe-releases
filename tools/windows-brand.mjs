import fs from 'node:fs';
import path from 'node:path';
import * as PE from 'pe-library';
import {Resource,Data} from 'resedit';
const [source,dest,icon,version]=process.argv.slice(2);
if(path.basename(source)!=='electron.exe'||path.basename(dest)!=='FragFrame.exe'||!/^\d+\.\d+\.\d+$/.test(version))throw Error('Use the FragFrame release staging directory');
const exe=PE.NtExecutable.from(fs.readFileSync(source),{ignoreCert:true});
const res=PE.NtExecutableResource.from(exe);
const data=Data.IconFile.from(fs.readFileSync(icon)).icons.map(e=>e.data);
const groups=Resource.IconGroupEntry.fromEntries(res.entries);
if(!groups.length||data.length<7)throw Error('Missing Windows icon group');
for(const group of groups)Resource.IconGroupEntry.replaceIconsForResource(res.entries,group.id,group.lang,data);
const versions=Resource.VersionInfo.fromEntries(res.entries);
if(!versions.length)throw Error('Missing application version');
for(const vi of versions){
 const [a,b,c]=version.split('.').map(Number);
 vi.setFileVersion(a,b,c,0,1033);
 vi.setProductVersion(a,b,c,0,1033);
 for(const lang of vi.getAllLanguagesForStringValues())vi.setStringValues(lang,{
  CompanyName:'FragFrame',ProductName:'FragFrame',FileDescription:'FragFrame',
  InternalName:'FragFrame',OriginalFilename:'FragFrame.exe',ProductVersion:version,FileVersion:version
 });
 vi.outputToResourceEntries(res.entries);
}
res.outputResource(exe);
fs.writeFileSync(dest,Buffer.from(exe.generate()),{flag:'wx'});
console.log('FragFrame',version,'icon sizes:',data.length);
