'use strict';
// Галерея «Кастомные skybox»: каталог 146 небес (названия и порядок — как в CS.CHRONO), категории, поиск, избранное,
// панорамный просмотр, установка оригинала с GameBanana (личное использование), импорт готовых материалов CS.CHRONO
// и массовый импорт файлов/папок. Значение — путь материала для mirv_sky (materials/... .vmat_c).
(function(){
const h=React.createElement;
const prev=new Map(),queue=[];let active=0;
function loadPrev(id,cb){const v=prev.get(id);if(typeof v==='string'){cb(v);return;}if(v){v.push(cb);return;}prev.set(id,[cb]);queue.push(id);pump();}
// Превью GameBanana часто — развёртка куба «крестом» (4×3, пустые углы): показываем средний ряд как панораму горизонта
async function unfold(url){if(!url)return url;try{const im=new Image();im.src=url;await im.decode();const W=im.naturalWidth,H=im.naturalHeight;if(Math.abs(W/H-4/3)>0.08)return url;
  const c=document.createElement('canvas');c.width=W;c.height=H;const x=c.getContext('2d',{willReadFrequently:true});x.drawImage(im,0,0);
  // клетка сетки 4×3 «пустая», если почти однотонная
  const empty=(cx,cy)=>{const d=x.getImageData(Math.floor(cx*W/4)+2,Math.floor(cy*H/3)+2,Math.floor(W/4)-4,Math.floor(H/3)-4).data;let mn=[255,255,255],mx=[0,0,0];for(let i=0;i<d.length;i+=4*17)for(let k=0;k<3;k++){mn[k]=Math.min(mn[k],d[i+k]);mx[k]=Math.max(mx[k],d[i+k]);}return mx[0]-mn[0]+mx[1]-mn[1]+mx[2]-mn[2]<30;};
  let emptyCnt=0;for(const cy of [0,2])for(let cx=0;cx<4;cx++)if(empty(cx,cy))emptyCnt++;
  if(emptyCnt<5||[0,1,2,3].filter(cx=>empty(cx,1)).length>2)return url;
  const o=document.createElement('canvas');o.width=W;o.height=Math.round(H/3);o.getContext('2d').drawImage(im,0,Math.round(H/3),W,Math.round(H/3),0,0,W,o.height);return o.toDataURL('image/jpeg',0.88);}catch{return url;}}
function pump(){while(active<4&&queue.length){const id=queue.shift();active++;
  window.ff.sky.preview(id).then(unfold).then(url=>{const cbs=prev.get(id);prev.set(id,url||'');(Array.isArray(cbs)?cbs:[]).forEach(f=>f(url||''));},()=>prev.delete(id)).finally(()=>{active--;pump();});}}
const mb=n=>n?(n/1048576).toFixed(n<10485760?1:0)+' МБ':'';
const HUE={mood:200,space:265,nebula:300,neuronet:160,mr:25,sky:215,user:90};

class Img extends React.Component{
  constructor(p){super(p);const v=prev.get(p.id);this.state={url:typeof v==='string'?v:''};this.ref=el=>{this.el=el;};}
  componentDidMount(){this.watch();}
  componentDidUpdate(pp){if(pp.stamp!==this.props.stamp&&this.props.has){prev.delete(this.props.id);this.setState({url:''},()=>this.watch());}}
  watch(){if(this.state.url||!this.props.has||!this.el)return;this.io?.disconnect();this.io=new IntersectionObserver(es=>{if(es.some(e=>e.isIntersecting)){this.io.disconnect();loadPrev(this.props.id,url=>{if(!this.gone)this.setState({url});});}},{rootMargin:'300px'});this.io.observe(this.el);}
  componentWillUnmount(){this.gone=true;this.io?.disconnect();}
  render(){const {cat,name}=this.props;const hue=HUE[cat]??210;
    return h('div',{ref:this.ref,className:'sgImg'+(this.state.url?'':' sgPh'),style:this.state.url?{backgroundImage:'url('+this.state.url+')'}:{background:'linear-gradient(180deg,hsl('+hue+' 45% 32%) 0%,hsl('+hue+' 35% 18%) 55%,#101214 100%)'}},
      this.state.url?null:h('span',{className:'sgPhName'},name));}
}

class SkyGallery extends React.Component{
  constructor(p){super(p);this.state={data:null,error:'',msg:'',tab:'all',cat:'',q:'',prog:{},batch:null,busy:'',big:null,pan:0,cache:0,stamp:{}};}
  componentDidMount(){this.load();this.off=window.ff.sky.progress(p=>{if(p.stage==='batch')this.setState({batch:p});else if(p.stage==='batchDone')this.setState({batch:null});
      else if(p.stage==='import'||p.stage==='extract'&&!p.id)this.setState({busy:'Импорт '+(p.n?p.n+'/'+p.total+' · ':'')+(p.name||'')});
      else if(p.id)this.setState(s=>({prog:{...s.prog,[p.id]:p.stage==='done'?undefined:p}}));});}
  componentWillUnmount(){this.off?.();}
  load(){window.ff.sky.list().then(data=>this.setState({data,error:''})).catch(e=>this.setState({error:e.message||String(e)}));
    window.ff.sky.cacheSize().then(cache=>this.setState({cache})).catch(()=>{});}
  err(e){this.setState({error:e?.message||String(e)});}
  bump(ids){this.setState(s=>{const stamp={...s.stamp};for(const id of ids)stamp[id]=(stamp[id]||0)+1;return {stamp};});}
  async get(x){if(this.state.prog[x.id]||this.state.batch)return;this.setState(s=>({prog:{...s.prog,[x.id]:{stage:'download',got:0,total:x.size}},error:''}));
    try{const r=await window.ff.sky.get(x.id);this.bump([x.id]);this.load();if(r?.material)this.props.set(r.material);}catch(e){this.err(e);}
    finally{this.setState(s=>{const prog={...s.prog};delete prog[x.id];return {prog};});}}
  async getAll(list){const ids=list.filter(x=>x.catalog&&!x.installed).map(x=>x.id);if(!ids.length)return;
    const total=list.filter(x=>x.catalog&&!x.installed).reduce((a,x)=>a+x.size,0);
    if(!confirm('Скачать и собрать '+ids.length+' небес? Архивы GameBanana: до '+mb(total)+' (паки качаются один раз). Это может занять долгое время.'))return;
    this.setState({error:'',msg:''});try{const r=await window.ff.sky.getAll(ids);this.bump(r.added);this.setState({msg:'Готово: '+r.added.length+(r.errors.length?' · ошибок: '+r.errors.length+' — '+r.errors.slice(0,3).join('; '):'')});}catch(e){this.err(e);}finally{this.setState({batch:null});this.load();}}
  async imp(fn){this.setState({busy:'Импорт…',error:'',msg:''});try{const r=await fn();if(r){this.bump(r.added);
      this.setState({msg:'Импортировано: '+r.added.length+(r.skipped.length?' · пропущено: '+r.skipped.length:'')+(r.errors.length?' · ошибок: '+r.errors.length+' — '+r.errors.slice(0,3).join('; '):'')+(r.warnings?.length?' · '+r.warnings[0]:'')});}}
    catch(e){this.err(e);}finally{this.setState({busy:''});this.load();}}
  async remove(x){if(!confirm('Удалить «'+x.name+'» из библиотеки и папки HLAE?'))return;try{await window.ff.sky.remove(x.id);prev.delete(x.id);if(this.props.value===x.material)this.props.set('');this.load();}catch(e){this.err(e);}}
  async fav(x){try{await window.ff.sky.fav(x.id,!x.fav);this.load();}catch(e){this.err(e);}}
  render(){const {value,set,stock}=this.props,st=this.state,data=st.data,all=data?.skies||[];
    const q=st.q.trim().toLowerCase(),match=x=>!q||x.name.toLowerCase().includes(q)||x.id.includes(q)||(x.author||'').toLowerCase().includes(q);
    const inst=all.filter(x=>x.installed),favs=all.filter(x=>x.fav);
    const base=st.tab==='inst'?inst:st.tab==='fav'?favs:all;const shown=base.filter(x=>(!st.cat||x.cat===st.cat)&&match(x));
    const tab=(k,label,n)=>h('button',{key:k,className:'sgTab'+(st.tab===k?' on':''),onClick:()=>this.setState({tab:k})},label,n!==undefined?h('span',{className:'sgCount'},n):null);
    const cats=(data?.categories||[]).map(c=>({...c,n:base.filter(x=>x.cat===c.id).length})).filter(c=>c.n);
    const chip=(id,name,n)=>h('button',{key:id||'all',className:'sgChip'+(st.cat===id?' on':''),onClick:()=>this.setState({cat:id})},name,h('span',null,n));
    const none=h('button',{key:'none',className:'sgCard none'+(!value?' on':''),onClick:()=>set('')},!value?h('span',{className:'sgCheck'},'✓'):null,h('span',{className:'skyDash'},'—'),h('b',null,'Не выбрано'));
    const card=x=>{const p=st.prog[x.id],on=!!x.material&&value===x.material,pct=p?.total?Math.round(p.got/p.total*100):null;
      const stage=p?({download:pct!==null?pct+'%':'Загрузка…',retry:'Повтор…',extract:'Распаковка…',build:'Сборка BC6H…'}[p.stage]||'…'):'';
      return h('div',{key:x.id,className:'sgCard'+(on?' on':'')+(x.installed?'':' off'),title:x.name+(x.author?' · '+x.author:'')+(x.license?' · '+x.license:'')+(x.pack?' · пак: '+x.pack:''),
          onClick:()=>{if(p)return;if(x.installed)set(x.material);else if(x.catalog)this.get(x);}},
        h(Img,{id:x.id,has:x.preview,cat:x.cat,name:x.name,stamp:st.stamp[x.id]||0}),on?h('span',{className:'sgCheck'},'✓'):null,
        h('button',{className:'sgFav'+(x.fav?' on':''),title:x.fav?'Убрать из избранного':'В избранное',onClick:e=>{e.stopPropagation();this.fav(x);}},x.fav?'★':'☆'),
        p?h('span',{className:'sgBadge busy'},stage):x.installed?h('span',{className:'sgBadge done',title:x.dist?'Можно распространять':'Личное: только для этого ПК, не входит в релиз'},x.dist?'✓ Свободное':'✓ Личное'):
          x.catalog?h('span',{className:'sgBadge'},'⤓ '+(x.pack?'Пак ':'')+mb(x.size)):h('span',{className:'sgBadge warn'},'Нет файлов'),
        p?h('div',{className:'sgBar'},h('i',{style:{width:(pct??(p.stage==='build'?90:p.stage==='extract'?60:5))+'%'}})):null,
        h('div',{className:'sgFoot'},h('b',null,x.name),h('div',{className:'spacer'}),
          x.page?h('button',{className:'sgIcon',title:'Страница оригинала (GameBanana)',onClick:e=>{e.stopPropagation();window.ff.sky.open(x.id).catch(er=>this.err(er));}},'↗'):null,
          x.installed?h('button',{className:'sgIcon',title:'Удалить',onClick:e=>{e.stopPropagation();this.remove(x);}},'🗑'):null,
          x.preview?h('button',{className:'sgIcon',title:'Панорама',onClick:e=>{e.stopPropagation();this.setState({big:x,pan:0});}},'⤢'):null));};
    const stockCards=()=>stock.map(x=>h('button',{key:x.path,className:'sgCard stock'+(value===x.path?' on':''),onClick:()=>set(x.path),title:x.path,
      style:{background:'linear-gradient(180deg,'+x.b+' 0%,'+x.a+' 78%,#1b1b1b 79%,#0e0e0e 100%)'}},value===x.path?h('span',{className:'sgCheck'},'✓'):null,h('div',{className:'sgFoot'},h('b',null,x.name))));
    const left=shown.filter(x=>x.catalog&&!x.installed).length,busy=!!st.busy||!!st.batch;
    return h('div',{className:'sg'},
      h('div',{className:'sgTop'},h('div',{className:'sgTabs'},tab('all','Все',data?all.length:undefined),tab('inst','Установленные',inst.length),tab('fav','★ Избранное',favs.length),tab('game','Из игры',stock.length)),
        h('div',{className:'spacer'}),st.tab!=='game'?h('input',{className:'sgSearch',placeholder:'Поиск skybox',value:st.q,onChange:e=>this.setState({q:e.target.value})}):null),
      st.tab!=='game'?h('div',{className:'sgCats'},chip('','Все категории',base.length),...cats.map(c=>chip(c.id,c.name,c.n))):null,
      st.tab!=='game'?h('div',{className:'sgTools'},
        data?.cschrono?h('button',{disabled:busy,onClick:()=>this.imp(()=>window.ff.sky.importChrono()),title:'Скопировать уже установленные небеса из %APPDATA%\\CS.CHRONO\\skyboxes без перекодирования'},'Импорт из CS.CHRONO'):null,
        h('button',{disabled:busy,onClick:()=>this.imp(()=>window.ff.sky.importPick('folder')),title:'Папки: готовые .vmat_c/.vtex_c, архивы GameBanana (.7z/.zip/.rar), грани *ft/bk/lf/rt/up/dn, панорамы 2:1'},'Импорт папки…'),
        h('button',{disabled:busy,onClick:()=>this.imp(()=>window.ff.sky.importPick('files'))},'Импорт файлов…'),
        st.batch?h('button',{className:'danger',onClick:()=>window.ff.sky.cancel()},'Стоп ('+st.batch.n+'/'+st.batch.total+')'):
          h('button',{disabled:busy||!left,onClick:()=>this.getAll(shown)},'⤓ Скачать все в списке ('+left+')'),
        h('div',{className:'spacer'}),
        st.cache?h('button',{className:'ghost',disabled:busy,title:'Скачанные архивы GameBanana (нужны только для повторной сборки)',onClick:()=>window.ff.sky.clearCache().then(()=>this.load()).catch(e=>this.err(e))},'Кэш '+mb(st.cache)+' ✕'):null):null,
      st.busy?h('div',{className:'notice sgErr'},st.busy):null,st.msg?h('div',{className:'notice sgErr'},st.msg):null,st.error?h('div',{className:'error sgErr'},st.error):null,
      h('div',{className:'sgGrid'},none,...(st.tab==='game'?stockCards():!data&&!st.error?[h('div',{key:'l',className:'muted sgLoading'},'Загрузка каталога…')]:shown.map(card))),
      h('div',{className:'help'},st.tab==='game'?'Небеса, встроенные в CS2. Цвет карточки условный.':
        'Каталог из 146 небес в составе CS.CHRONO. Оригиналы — авторы GameBanana (в основном Mr.Who, туманности — sn0wsh00), лицензия CC BY-NC-ND 4.0: можно скачать и поставить себе, нельзя распространять. Поэтому изображения не входят в приложение: по нажатию скачивается оригинальный архив и локально собирается кубмапа BC6H 1024×1024 (1 mip, ~6 МБ). Такие небеса помечены «Личное». Применяется через mirv_sky material — в игре пока не проверено.'),
      st.big?h('div',{className:'sgBig',onClick:()=>this.setState({big:null})},
        h('div',{className:'sgBigImg sgPan',onClick:e=>e.stopPropagation(),onMouseMove:e=>{if(e.buttons&1)this.setState(s=>({pan:s.pan+e.movementX}));},onWheel:e=>this.setState(s=>({pan:s.pan-e.deltaY})),
          style:{backgroundImage:'url('+(prev.get(st.big.id)||'')+')',backgroundPositionX:st.pan+'px'}}),
        h('b',null,st.big.name+(st.big.author?' · '+st.big.author:'')+' — тяни мышью или крути колесо, чтобы повернуть')):null);}
}
window.FFSkyGallery=SkyGallery;
})();
