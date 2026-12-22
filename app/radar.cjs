'use strict';
const fs = require('node:fs'), path = require('node:path');
const allowed = {
  cl_radar_scale:[.25,1], cl_radar_icon_scale_min:[.4,1], cl_hud_radar_scale:[.8,1.3],
  cl_hud_radar_background_alpha:[0,1], cl_radar_rotate:null, cl_radar_always_centered:null,
  cl_radar_scale_dynamic:null, cl_radar_square_always:null, cl_hud_radar_blur_background:null,
  cl_hud_radar_map_additive:null,
};
function parse(text) {
  const values = {};
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*"(\w+)"\s+"(true|false|\d+(?:\.\d+)?)"\s*$/.exec(line);
    if (!m || !Object.hasOwn(allowed,m[1])) continue;
    const [,k,v]=m, bounds=allowed[k];
    if (bounds ? Number(v)>=bounds[0] && Number(v)<=bounds[1] : /^(true|false|1|0)$/.test(v))
      values[k] = bounds ? Number(v) : Number(v==='1'||v==='true');
  }
  return values;
}
function account(id) {
  if(!/^\d{17}$/.test(id))return;
  const n=BigInt(id)-76561197960265728n;
  if(n>0n && n<=4294967295n)return String(n);
}
function profile(id) {
  if(!account(id))throw Error('Выберите игрока со SteamID64');
  return path.join(process.env.LOCALAPPDATA || require('node:os').homedir(),'FragFrameStudio','radar',id+'.vcfg');
}
function read(file) {
  if(fs.statSync(file).size>2*1024*1024)throw Error('Файл радара слишком большой');
  return parse(fs.readFileSync(file,'utf8'));
}
function save(id,file) {
  const dest=profile(id), data=read(file);
  if(!Object.keys(data).length) throw Error('Нет настроек радара. Выберите cs2_machine_convars.vcfg');
  fs.mkdirSync(path.dirname(dest),{recursive:true});
  fs.writeFileSync(dest,Object.entries(data).map(([k,v])=>'"'+k+'" "'+v+'"').join('\n'));
  return Object.keys(data).length;
}
function resolve(o) {
  const id=String(o.player), n=account(id);
  if(o.radarMode!=='player'||!n)return {};
  const roots=[path.resolve(path.dirname(o.game||'.'),'../../../../../..'),require('./steam.cjs').root()];
  for(const file of [profile(id),...roots.map(r=>path.join(r,'userdata',n,'730/local/cfg/cs2_machine_convars.vcfg'))]){
    try {
      const data=read(file);
      if(Object.keys(data).length)return data;
    } catch {}
  }
  return {};
}
function commands(o) {
  const data=resolve(o), mode=o.radarMode;
  // Настроек радара игроков в демке нет. Свой профиль (импорт или userdata) важнее, остальное — из настроек FragFrame.
  const view=o.radarScale===undefined?{}:{cl_radar_scale:o.radarScale,cl_hud_radar_scale:o.radarHudScale??1,cl_radar_rotate:Number(o.radarRotate!==false),
    cl_radar_always_centered:Number(!!o.radarCentered),cl_radar_scale_dynamic:0};
  const out=['cl_drawhud_force_radar '+(mode==='off'?-1:0)];
  if(mode==='player'){
    for(const [k,v] of Object.entries({...view,...data})) out.push(k+' '+v);
    if('cl_radar_square_always' in data)out.push('cl_radar_square_when_spectating '+data.cl_radar_square_always);
  }else{
    if(mode!=='off')for(const [k,v] of Object.entries(view)) out.push(k+' '+v);
    const square=Number(mode==='square');
    out.push('cl_radar_square_always '+square,'cl_radar_square_when_spectating '+square,'cl_radar_square_with_scoreboard 0');
  }
  return out;
}
module.exports={commands,parse,save,resolve,account};
