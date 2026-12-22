'use strict';
// Цветокоррекция и яркость FRAGFRAME: один фильтр FFmpeg для предпросмотра и для финального экспорта (одинаковый результат).
const DEFAULTS={gradeEnabled:false,gradeExposure:0,gradeBrightness:0,gradeContrast:1,gradeSaturation:1,gradeGamma:1,gradeTemperature:6500,gradeVibrance:0};
const RANGES={gradeExposure:[-2,2],gradeBrightness:[-0.5,0.5],gradeContrast:[0.5,2],gradeSaturation:[0,3],gradeGamma:[0.5,2],gradeTemperature:[2000,12000],gradeVibrance:[-1,1]};
const PRESETS={
  neutral:{name:'Нейтрально',v:{gradeExposure:0,gradeBrightness:0,gradeContrast:1,gradeSaturation:1,gradeGamma:1,gradeTemperature:6500,gradeVibrance:0}},
  bright:{name:'Ярче',v:{gradeExposure:0.3,gradeBrightness:0.04,gradeContrast:1.05,gradeSaturation:1.05,gradeGamma:1.08,gradeTemperature:6500,gradeVibrance:0.1}},
  cinema:{name:'Кино',v:{gradeExposure:0,gradeBrightness:-0.02,gradeContrast:1.18,gradeSaturation:0.92,gradeGamma:0.95,gradeTemperature:6100,gradeVibrance:0.15}},
  vivid:{name:'Сочно',v:{gradeExposure:0.1,gradeBrightness:0,gradeContrast:1.12,gradeSaturation:1.35,gradeGamma:1,gradeTemperature:6500,gradeVibrance:0.35}},
  warm:{name:'Тёпло',v:{gradeExposure:0.05,gradeBrightness:0.01,gradeContrast:1.05,gradeSaturation:1.08,gradeGamma:1,gradeTemperature:5200,gradeVibrance:0.1}},
  cold:{name:'Холодно',v:{gradeExposure:0,gradeBrightness:0,gradeContrast:1.08,gradeSaturation:0.95,gradeGamma:1,gradeTemperature:8200,gradeVibrance:0.05}}};
function validate(o){for(const [k,[a,b]] of Object.entries(RANGES))if(k in o&&!(typeof o[k]==='number'&&Number.isFinite(o[k])&&o[k]>=a&&o[k]<=b))throw Error('Цветокоррекция: '+k+' вне диапазона '+a+'…'+b);
  if('gradeEnabled' in o&&typeof o.gradeEnabled!=='boolean')throw Error('Цветокоррекция: ожидается да/нет');}
const f=(x,n=3)=>Number(x).toFixed(n).replace(/\.?0+$/,'')||'0';
// Пустая строка, если коррекция выключена или все значения нейтральные.
function filter(o){if(!o||!o.gradeEnabled)return '';validate(o);const v={...DEFAULTS,...o},out=[];
  if(v.gradeExposure)out.push('exposure=exposure='+f(v.gradeExposure));
  if(v.gradeBrightness||v.gradeContrast!==1||v.gradeSaturation!==1||v.gradeGamma!==1)out.push('eq=brightness='+f(v.gradeBrightness)+':contrast='+f(v.gradeContrast)+':saturation='+f(v.gradeSaturation)+':gamma='+f(v.gradeGamma));
  if(v.gradeTemperature!==6500)out.push('colortemperature=temperature='+Math.round(v.gradeTemperature));
  if(v.gradeVibrance)out.push('vibrance=intensity='+f(v.gradeVibrance));
  return out.length?'format=gbrpf32le,'+out.join(',')+',format=yuv420p':'';}
module.exports={DEFAULTS,RANGES,PRESETS,validate,filter};
