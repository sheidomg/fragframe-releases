'use strict';
// Input overlay в «Генераторе видео»: панель, окно настроек и экспорт.
// Нажатия берутся из демки (demoparser2), видео рендерит FFmpeg в main-процессе (overlay.cjs).
// При записи файл input_overlay.mov (ProRes 4444, прозрачный фон) кладётся рядом с каждым клипом.
(function(){
const h=React.createElement;
const PALETTE=['#ff0000','#22c55e','#3b82f6','#f59e0b','#f5f5f5'];
const BASE=[['W',190,10,60,60],['A',120,80,60,60],['S',190,80,60,60],['D',260,80,60,60]];
const EXTRA=[['SHIFT',0,10,110,60],['CTRL',0,80,110,60],['SPACE',120,150,200,45]];
// Демонстрация: какие клавиши «нажаты» в превью (только визуальный пример, не данные демки).
const DEMO={A:true,CTRL:true,LMB:true};
const cls=(...a)=>a.filter(Boolean).join(' ');

function preview(o,small){
  const key=([id,x,y,w,hh],extra)=>{const on=DEMO[id],hidden=extra&&o.overlayExtras==='pressed'&&!on;
    return h('div',{key:id,className:cls('ioKey',extra&&'extra',on&&'on',hidden&&'ghost'),style:{left:x,top:y,width:w,height:hh,'--io':o.overlayColor}},id);};
  return h('div',{className:cls('ioStage',small&&'small')},h('div',{className:'ioCanvas'},
    ...EXTRA.map(k=>key(k,true)),...BASE.map(k=>key(k,false)),
    h('div',{className:'ioMouse'},h('div',{className:cls('ioBtn l',DEMO.LMB&&'on'),style:{'--io':o.overlayColor}}),h('div',{className:'ioBtn r'}))));
}

function panel(st){
  const s=st.state.settings,on=!!s.inputOverlay;
  return h('div',{className:'panelBody'},
    h('div',{className:'row'},h('label',{className:'check'},h('input',{type:'checkbox',checked:on,onChange:e=>st.opt('inputOverlay',e.target.checked)}),'Использовать Input overlay'),
      h('div',{className:'spacer'}),h('button',{onClick:()=>st.setState({ioDraft:{inputOverlay:on,overlayExtras:s.overlayExtras,overlayColor:s.overlayColor,overlayScale:s.overlayScale}})},'Настроить')),
    preview(s,true),
    h('div',{className:'help'},on?'При записи рядом с каждым клипом появится input_overlay.mov с прозрачным фоном.':'Выключено. Нажатия игрока берутся из демки, CS2 для этого не нужен.'));
}

function modal(st){
  const s=st.state,o=s.ioDraft;if(!o)return null;
  const set=(k,v)=>st.setState(t=>({ioDraft:{...t.ioDraft,[k]:v}}));
  const close=()=>st.setState({ioDraft:null,ioBusy:false});
  const save=()=>{st.setState(t=>({settings:{...t.settings,...t.ioDraft},ioDraft:null}));};
  const exportNow=async()=>{try{const d=st.d(),p=st.p();
    if(!d||!p||!s.clips.length)throw Error('Сначала создай фрагменты');
    st.setState({ioBusy:true,message:'Рендер Input overlay…'});
    try{const r=await window.ff.exportOverlay({file:d.path,player:p.id,clips:s.clips.map(c=>({start:c.start,end:c.end,...(c.pov?{pov:c.pov}:{})})),options:{...s.settings,...o}});
      st.setState({message:'Input overlay сохранён: '+r.files.length+' файл(ов) в '+r.dir});}
    finally{st.setState({ioBusy:false});}}catch(e){st.setState({error:e.message||String(e)});}};
  return h('div',{className:'modalShade',onClick:e=>{if(e.target===e.currentTarget)close();},onKeyDown:e=>{if(e.key==='Escape')close();}},
    h('div',{className:'fragmentModal ioModal',role:'dialog','aria-label':'Настройки Input overlay'},
      h('div',{className:'modalHead'},h('h2',null,'Настройки Input overlay')),
      h('div',{className:'ffsBody'},
        h('label',{className:'check ffsCheck'},h('input',{type:'checkbox',checked:o.inputOverlay,onChange:e=>set('inputOverlay',e.target.checked)}),'Использовать Input overlay',window.FFHint('Input overlay')),
        h('p',{className:'ioLead'},'База — WASD + мышь. Дополнительные кнопки (Shift, Ctrl, Space) можно показывать всегда или только в момент нажатия.'),
        preview(o,false),
        h('div',{className:'ioRow'},h('span',null,'Дополнительные кнопки',window.FFHint('Дополнительные кнопки')),
          h('div',{className:'ioSeg'},...[['pressed','Только при нажатии'],['always','Показывать всегда']].map(([v,t])=>h('button',{key:v,className:o.overlayExtras===v?'active':'',onClick:()=>set('overlayExtras',v)},t)))),
        h('div',{className:'ioRow'},h('span',null,'Цвет подсветки',window.FFHint('Цвет подсветки')),
          h('div',{className:'ffsColorRow'},h('input',{type:'color',value:o.overlayColor,onChange:e=>set('overlayColor',e.target.value)}),
            h('input',{type:'text',maxLength:7,value:o.overlayColor,spellCheck:false,onChange:e=>set('overlayColor',e.target.value.trim())})),
          h('div',{className:'ioPalette'},...PALETTE.map(c=>h('button',{key:c,className:cls('ioDot',o.overlayColor.toLowerCase()===c&&'on'),style:{background:c},title:c,onClick:()=>set('overlayColor',c)})))),
        h('div',{className:'ioRow'},h('span',null,'Размер',window.FFHint('Размер')),
          h('div',{className:'ioSeg'},...[[1,'S · 420×204'],[1.5,'M · 630×306'],[2,'L · 840×410'],[3,'XL · 1260×614']].map(([v,t])=>h('button',{key:v,className:o.overlayScale===v?'active':'',onClick:()=>set('overlayScale',v)},t)))),
        h('div',{className:'help'},'Формат: MOV, ProRes 4444 с прозрачным фоном — открывается в Premiere Pro, DaVinci Resolve, After Effects, Vegas. Длительность и FPS совпадают с клипом. Shift (ходьба) в демках CS2 часто не записывается — тогда клавиша не подсвечивается.')),
      h('div',{className:'modalFoot'},
        h('button',{onClick:exportNow,disabled:s.ioBusy||!s.clips.length,title:'Сохранить overlay для текущих фрагментов без записи в CS2'},s.ioBusy?'Рендер…':'Экспортировать overlay для фрагментов'),
        h('div',{className:'spacer'}),h('button',{className:'primary',onClick:save},'Подтвердить'),h('button',{onClick:close},'Отмена'))));
}
window.FFInputOverlay={panel,modal};
})();
