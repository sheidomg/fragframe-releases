'use strict';
// Анализ игрока (убийства / смерти / гранаты) и 2D-повтор раунда на радаре.
// Данные: demo.events (флаги убийств), demo.utility, demo.roundList — из parser.cjs;
// позиции игроков по раунду — window.ff.replay (replay-worker.cjs, шаг 4 тика).
(function(){
const h=React.createElement,F=React.Fragment;
const C={T:'#e8a33d',CT:'#5b9cf0','':'#c9c9c9'};
const GNAME={smoke:'Дым',flash:'Флешка',he:'HE',molotov:'Молотов',decoy:'Декой'};
const GICON={smoke:'smoke-grenade',flash:'flashbang',he:'he-grenade',molotov:'molotov',decoy:'decoy'};
const cls=(...a)=>a.filter(Boolean).join(' ');
const mmss=s=>{const neg=s<0;s=Math.abs(Math.floor(s));return (neg?'-':'')+String(Math.floor(s/60)).padStart(2,'0')+':'+String(s%60).padStart(2,'0');};
const roundOf=(d,tick)=>{let r=null;for(const x of d.roundList||[])if(tick>=x.start)r=x;return r;};
const rtime=(d,tick)=>{const r=roundOf(d,tick);return mmss(r?(tick-r.freeze)/64:tick/64);};
const roundLabel=(d,x)=>{const r=roundOf(d,x.tick);return r?'Раунд '+r.n:(d.roundList?.length?'Разминка':'Раунд '+x.round);};

// --- иконки (собственные, простые векторные) ---
const svg=(title,...kids)=>h('svg',{className:'kfIcon',viewBox:'0 0 16 16',role:'img','aria-label':title},h('title',null,title),...kids);
const stroke={fill:'none',stroke:'currentColor',strokeWidth:1.6,strokeLinecap:'round',strokeLinejoin:'round'};
const ICONS={
  hs:()=>svg('В голову',h('circle',{cx:8,cy:7,r:5,...stroke}),h('circle',{cx:8,cy:7,r:1.4,fill:'currentColor'}),h('path',{d:'M6 13.5h4',...stroke})),
  blind:()=>svg('Убийца ослеплён',h('path',{d:'M1.5 8s2.4-4 6.5-4 6.5 4 6.5 4-2.4 4-6.5 4-6.5-4-6.5-4z',...stroke}),h('path',{d:'M2.5 13.5l11-11',...stroke})),
  flashAssist:()=>svg('Ассист флешкой',h('path',{d:'M8 1.5l1.4 4.1 4.1 1.4-4.1 1.4L8 12.5 6.6 8.4 2.5 7l4.1-1.4z',fill:'currentColor'})),
  smoke:()=>svg('Через дым',h('path',{d:'M4.5 12.5a3 3 0 0 1 0-6 3.8 3.8 0 0 1 7.2-.8 2.9 2.9 0 0 1-.2 6.8z',...stroke})),
  wallbang:()=>svg('Прострел',h('rect',{x:6,y:2,width:4,height:12,rx:.5,...stroke}),h('path',{d:'M1 8h14M12.5 5.5 15 8l-2.5 2.5',...stroke})),
  noscope:()=>svg('Без прицела',h('circle',{cx:8,cy:8,r:5.5,...stroke}),h('path',{d:'M8 1v3M8 12v3M1 8h3M12 8h3M3 13 13 3',...stroke})),
  air:()=>svg('В прыжке',h('path',{d:'M8 13V3M4.5 6.5 8 3l3.5 3.5',...stroke}),h('path',{d:'M3 14.5h10',...stroke,strokeDasharray:'1.5 2'}))};
const icon=k=>h('span',{key:k,className:'kfi kfi-'+k},ICONS[k]());
const name=(n,team)=>h('b',{className:'side-'+team,style:{color:'var(--team-color,'+(C[team]||C[''])+')'}},n);

// --- списки анализа ---
const VIEWS=[['kills','Моменты убийств'],['deaths','Смерти'],['utility','Гранаты']];
function killRow(app,d,e,selected,onClick){
  return h('button',{key:e.tick+'-'+e.victim,className:cls('event kf',selected&&'selected'),onClick},
    h('span',{className:'tick'},rtime(d,e.tick)),
    e.blind?icon('blind'):null,
    name(e.attackerName,e.aTeam),
    e.assist?h(F,null,h('span',{className:'plus'},'+'),e.flashAssist?icon('flashAssist'):null,h('span',{className:'assist'},e.assist)):null,
    e.air?icon('air'):null,e.noscope?icon('noscope'):null,e.smoke?icon('smoke'):null,
    app.weapon(e.weapon),
    e.wallbang?icon('wallbang'):null,e.hs?icon('hs'):null,
    name(e.victimName,e.vTeam),h('div',{className:'spacer'}),h('span',{className:'muted'},'›'));
}
function utilRow(app,d,u,selected,onClick){
  const v=u.victims||[],shown=v.slice(0,2);
  return h('button',{key:eventKey(u,'utility'),className:cls('event kf',selected&&'selected'),onClick},
    h('span',{className:'tick'},rtime(d,u.tick)),name(u.name,u.team),
    h('img',{className:'weapon-icon gren',src:'weapons/'+GICON[u.type]+'.svg',alt:GNAME[u.type],title:GNAME[u.type]}),
    ...shown.map((x,i)=>h('span',{key:x.id,className:'victim'},name(x.name,x.team),x.dmg?h('small',{className:'dmg'},'-'+x.dmg):x.flash?h('small',{className:'fl'},x.flash+'с'):null,i<shown.length-1?',':'')),
    v.length>2?h('small',{className:'more'},'+'+(v.length-2)):null,
    !v.length&&u.type!=='smoke'&&u.type!=='decoy'?h('small',{className:'muted'},'мимо'):null,
    h('div',{className:'spacer'}),h('span',{className:'muted'},'›'));
}
function eventKey(x,kind){
  return [kind,x.tick,x.victim||x.player,...(kind==='utility'?[x.type,x.entity??x.throwTick]:[])].join(':');
}
function selectedEvents(app){
  const d=app.d(),{player,focus,anView:view='kills',selectedTick}=app.state;
  const items=view==='utility'?(d.utility||[]).filter(x=>x.player===player):
    d.events.filter(x=>x[view==='kills'?'attacker':'victim']===player);
  const selected=focus?.kind===view?items.find(x=>eventKey(x,view)===focus.key):
    view==='kills'&&!focus?items.find(x=>x.tick===selectedTick):null;
  return {view,items,selected};
}
function list(app){
  const d=app.d(),{view,items,selected}=selectedEvents(app);
  const switchView=k=>app.setState({anView:k,focus:null,selectedTick:null,replayOn:false});
  const vi=VIEWS.findIndex(v=>v[0]===view),go=dir=>switchView(VIEWS[(vi+dir+VIEWS.length)%VIEWS.length][0]);
  const focus=x=>app.setState({focus:{tick:view==='utility'?x.throwTick:x.tick,round:roundOf(d,x.tick)?.n??x.round,kind:view,key:eventKey(x,view)},selectedTick:view==='kills'?x.tick:null});
  const totals=new Map();
  if(view==='kills') for(const e of items){
    const label=roundLabel(d,e);
    totals.set(label,(totals.get(label)||0)+1);
  }
  let last=null,rows=[];
  for(const x of items){const r=roundLabel(d,x);if(r!==last){last=r;rows.push(h('div',{key:'r'+r,className:'round'},r,
    totals.has(r)&&h('span',{className:'roundKills'+(totals.get(r)>=3?' multi':'')},totals.get(r)+'K')));}
    rows.push((view==='utility'?utilRow:killRow)(app,d,x,x===selected,()=>focus(x)));}
  const stats=view==='utility'?Object.entries(items.reduce((a,u)=>(a[u.type]=(a[u.type]||0)+1,a),{})).map(([k,v])=>GNAME[k]+' '+v).join(' · '):view==='kills'?'HS '+items.filter(e=>e.hs).length+' · через дым '+items.filter(e=>e.smoke).length+' · прострелы '+items.filter(e=>e.wallbang).length:'';
  return h('div',{className:'panel anPanel'},
    h('div',{className:'panelHead'},h('h3',null,VIEWS[vi][1]+' · '+items.length),h('div',{className:'spacer'}),
      h('button',{className:'ghost',title:'Предыдущий список',onClick:()=>go(-1)},'‹'),h('button',{className:'ghost',title:'Следующий список',onClick:()=>go(1)},'›')),
    h('div',{className:'anTabs'},...VIEWS.map(([k,t])=>h('button',{key:k,className:view===k?'active':'',onClick:()=>switchView(k)},t))),
    stats?h('div',{className:'anStats'},stats):null,
    items.length?h('div',{className:'events'},...rows):h('div',{className:'empty'},h('b',null,'Пусто'),h('p',null,'У игрока нет записей этого типа.')),
    h('div',{className:'row'},
      ...[-1,1].map(delta=>h('button',{key:delta,className:'ghost',onClick:()=>{
        const i=items.indexOf(selected);
        focus(items[i<0?0:Math.min(items.length-1,Math.max(0,i+delta))]);
      },disabled:!items.length},delta<0?'‹':'›')),
      h('button',{onClick:()=>app.preview(),disabled:!selected||app.state.previewing,title:selected?'':'Выбери событие в списке'},'▶ Смотреть в CS2')));
}

// --- 2D-повтор ---
const SPEEDS=[0.25,0.5,1,2,4];
class Radar extends React.Component{
  constructor(p){super(p);this.state={data:null,round:null,loading:false,error:'',t:0,playing:false,speed:1,hover:null,whole:false,zoom:1,cx:210,cy:210};this.raf=0;this.last=0;this.loop=this.loop.bind(this);
    this.plotRef=el=>{if(this.plotEl)this.plotEl.removeEventListener('wheel',this.onWheel);this.plotEl=el;if(el)el.addEventListener('wheel',this.onWheel,{passive:false});};}
  // Зум колесиком вокруг курсора, перетаскивание мышью, двойной клик — сброс.
  view(){const S=420,z=this.state.zoom,w=S/z,cx=Math.max(w/2,Math.min(S-w/2,this.state.cx)),cy=Math.max(w/2,Math.min(S-w/2,this.state.cy));return {x:cx-w/2,y:cy-w/2,w,cx,cy};}
  onWheel=e=>{e.preventDefault();const svg=this.plotEl?.querySelector('svg');if(!svg)return;const b=svg.getBoundingClientRect(),v=this.view();
    const mx=v.x+(e.clientX-b.left)/b.width*v.w,my=v.y+(e.clientY-b.top)/b.height*v.w;
    const z=Math.max(1,Math.min(6,this.state.zoom*(e.deltaY<0?1.25:0.8)));const w=420/z;
    // точка под курсором остаётся на месте
    const nx=mx-(e.clientX-b.left)/b.width*w+w/2,ny=my-(e.clientY-b.top)/b.height*w+w/2;this.setState({zoom:z,cx:nx,cy:ny});};
  onDown=e=>{if(e.button!==0||this.state.zoom<=1)return;const svg=this.plotEl?.querySelector('svg');if(!svg)return;const b=svg.getBoundingClientRect(),v=this.view();
    this.drag={x:e.clientX,y:e.clientY,cx:v.cx,cy:v.cy,k:v.w/b.width};e.preventDefault();
    const move=ev=>{const d=this.drag;if(d)this.setState({cx:d.cx-(ev.clientX-d.x)*d.k,cy:d.cy-(ev.clientY-d.y)*d.k});};
    const up=()=>{this.drag=null;window.removeEventListener('mousemove',move);window.removeEventListener('mouseup',up);};
    window.addEventListener('mousemove',move);window.addEventListener('mouseup',up);};
  // Окно просмотра: выбранный момент (килл: −5…+3 с, граната: −1…+8 с) или весь раунд.
  range(){const d=this.state.data,f=this.props.focus;if(!d)return {from:0,to:0};if(this.state.whole||!f||f.round!==this.state.round)return {from:d.start,to:d.end};
    const pre=f.kind==='utility'?64:64*5,post=f.kind==='utility'?64*8:64*3;return {from:Math.max(d.start,f.tick-pre),to:Math.min(d.end,f.tick+post)};}
  componentDidMount(){this.sync();}
  componentDidUpdate(prev){if(prev.focusKey!==this.props.focusKey||prev.file!==this.props.file)this.sync();}
  componentWillUnmount(){cancelAnimationFrame(this.raf);if(this.plotEl)this.plotEl.removeEventListener('wheel',this.onWheel);}
  sync(){const {demo,focus}=this.props;const round=focus?.round??(demo.roundList?.[0]?.n);if(!round)return;
    const seek=focus?Math.max(0,focus.tick-(focus.kind==='utility'?64:64*5)):null;
    if(round!==this.state.round||!this.state.data)this.load(round,seek,!focus);else if(seek!==null&&this.state.data)this.setState({whole:false,t:Math.max(this.state.data.start,Math.min(this.state.data.end,seek))},()=>this.play(true));}
  async load(round,seek,whole){cancelAnimationFrame(this.raf);this.setState({loading:true,error:'',round,playing:false,whole:!!whole});
    try{const data=await window.ff.replay({file:this.props.demo.path,round});if(this.state.round!==round)return;
      const r=this.props.demo.roundList.find(x=>x.n===round);
      const t0=seek===null||seek<data.start||seek>data.end?(r?.freeze??data.start):seek;this.setState({data,loading:false,t:t0},()=>this.play(true));}
    catch(e){this.setState({loading:false,error:e.message||String(e)});}}
  play(on){cancelAnimationFrame(this.raf);const g=this.range();if(on&&(this.state.t>=g.to-1||this.state.t<g.from))this.setState({t:g.from});this.setState({playing:on});if(on){this.last=performance.now();this.raf=requestAnimationFrame(this.loop);}}
  loop(now){const dt=Math.min(0.1,(now-this.last)/1000);this.last=now;const d=this.state.data;if(!d)return;
    const t=this.state.t+dt*64*this.state.speed;
    const g=this.range();if(t>=g.to){this.setState({t:g.to,playing:false});return;}
    this.setState({t});this.raf=requestAnimationFrame(this.loop);}
  stepRound(dir){const list=this.props.demo.roundList||[],i=list.findIndex(r=>r.n===this.state.round),n=list[i+dir];if(n)this.load(n.n,null,true);}
  render(){
    const {demo,player,onClose}=this.props,{data,t,loading,error,round}=this.state;
    const map=window.FF_MAPS?.[demo.map],S=420;
    const px=x=>map?(x-map.x)/map.scale*S/map.size:0,py=y=>map?(map.y-y)/map.scale*S/map.size:0,unit=u=>map?u/map.scale*S/map.size:0;
    const r=(demo.roundList||[]).find(x=>x.n===round);
    const vb=this.view(),win=this.range(),zk=1/this.state.zoom,inv=(x,y)=>zk===1?undefined:`translate(${x} ${y}) scale(${zk}) translate(${-x} ${-y})`;
    const head=h('div',{className:'panelHead'},h('h3',null,'2D-повтор · раунд '+(round??'—')),h('div',{className:'spacer'}),
      r?h('small',{className:'muted'},(r.winner?'победа '+r.winner:'')):null,
      h('button',{className:'ghost',title:'Предыдущий раунд',onClick:()=>this.stepRound(-1)},'‹'),h('button',{className:'ghost',title:'Следующий раунд',onClick:()=>this.stepRound(1)},'›'),
      h('button',{className:'ghost',title:'Вернуться к координатам убийств',onClick:onClose},'×'));
    if(!map)return h('div',{className:'panel radar'},head,h('div',{className:'empty'},h('b',null,'Нет радара для '+demo.map),h('p',null,'Для 2D-повтора нужны координаты радара этой карты.')));
    if(error)return h('div',{className:'panel radar'},head,h('div',{className:'empty'},h('b',null,'Не удалось прочитать раунд'),h('p',null,error)));
    if(!data||loading)return h('div',{className:'panel radar'},head,h('div',{className:'plot rpLoading'},h('img',{src:'maps/'+demo.map+'.webp',alt:''}),h('span',null,'Читаю позиции игроков…')));
    const i0=Math.max(0,Math.min(data.count-1,Math.floor((t-data.start)/data.step))),i1=Math.min(data.count-1,i0+1),f=Math.max(0,Math.min(1,(t-data.start)/data.step-i0));
    const lerpYaw=(a,b)=>{let d=((b-a+540)%360)-180;return a+d*f;};
    const focus=this.state.whole?null:this.props.focus;
    const kills=demo.events.filter(e=>e.tick>=data.start&&e.tick<=data.end&&(!focus||eventKey(e,focus.kind)===focus.key));
    const visible=new Set([player,...kills.flatMap(e=>[e.attacker,e.victim])]);
    const util=(demo.utility||[]).filter(u=>u.throwTick<=t&&u.end>=t&&u.x!==null&&u.y!==null&&(!focus||eventKey(u,'utility')===focus.key));
    const players=data.players.map(p=>{const x0=p.pos[i0*2],y0=p.pos[i0*2+1],x1=p.pos[i1*2],y1=p.pos[i1*2+1];
      const alive=x0!==null&&y0!==null;const x=alive&&x1!==null?x0+(x1-x0)*f:x0,y=alive&&y1!==null?y0+(y1-y0)*f:y0;
      return {...p,alive,x,y,yaw:lerpYaw(p.yaw[i0],p.yaw[i1]),hp:p.hp[i0],flash:p.flash[i0],weapon:data.weapons[p.weapon[i0]]||''};});
    const feed=kills.filter(e=>e.tick<=t&&t-e.tick<64*6).slice(-5);
    const g=[];
    // гранаты
    for(const u of util){const cx=px(u.x),cy=py(u.y);
      if(t<u.tick){const k=(t-u.throwTick)/Math.max(1,u.tick-u.throwTick);if(u.tx===null)continue;
        g.push(h('g',{key:'fly'+u.tick+u.player},h('line',{x1:px(u.tx),y1:py(u.ty),x2:px(u.tx)+(cx-px(u.tx))*k,y2:py(u.ty)+(cy-py(u.ty))*k,className:'rpTrail'}),
          h('circle',{cx:px(u.tx)+(cx-px(u.tx))*k,cy:py(u.ty)+(cy-py(u.ty))*k,r:2.6,className:'rpNade '+u.type})));continue;}
      const age=(t-u.tick)/64,left=(u.end-t)/64;
      if(u.type==='smoke')g.push(h('circle',{key:'s'+u.tick+u.player,cx,cy,r:unit(144)*Math.min(1,age*2+.3),className:'rpSmoke',style:{stroke:C[u.team],opacity:Math.min(1,left*1.5)}}));
      else if(u.type==='molotov')g.push(h('circle',{key:'m'+u.tick+u.player,cx,cy,r:unit(120),className:'rpFire',style:{opacity:Math.min(.75,left)}}));
      else if(u.type==='flash')g.push(h('circle',{key:'f'+u.tick+u.player,cx,cy,r:4+age*40,className:'rpFlash',style:{opacity:Math.max(0,1-age*2)}}));
      else if(u.type==='he')g.push(h('circle',{key:'h'+u.tick+u.player,cx,cy,r:unit(350)*Math.min(1,age*3),className:'rpHe',style:{opacity:Math.max(0,1-age*2)}}));
      else g.push(h('circle',{key:'d'+u.tick+u.player,cx,cy,r:3,className:'rpDecoy'}));}
    // места смертей и линии выстрелов
    for(const e of kills){if(e.tick>t||e.vx===null)continue;const fresh=(t-e.tick)/64<1.5;
      if(fresh&&e.x!==null)g.push(h('line',{key:'kl'+e.tick+e.victim,x1:px(e.x),y1:py(e.y),x2:px(e.vx),y2:py(e.vy),className:'rpShot',style:{stroke:C[e.aTeam]}}));
      const x=px(e.vx),y=py(e.vy);g.push(h('path',{key:'kx'+e.tick+e.victim,transform:inv(x,y),d:`M${x-4} ${y-4}L${x+4} ${y+4}M${x+4} ${y-4}L${x-4} ${y+4}`,className:'rpDead',style:{stroke:C[e.vTeam],opacity:fresh?1:.55}}));}
    // бомба
    for(const b of focus?[]:demo.bomb||[]){if(b.type!=='planted'||b.tick>t||b.tick<data.start||b.tick>data.end)continue;
      const p=data.players.find(q=>q.id===b.player),i=Math.max(0,Math.min(data.count-1,Math.floor((b.tick-data.start)/data.step)));
      if(p&&p.pos[i*2]!==null)g.push(h('g',{key:'c4'+b.tick,transform:inv(px(p.pos[i*2]),py(p.pos[i*2+1]))},h('rect',{x:px(p.pos[i*2])-6,y:py(p.pos[i*2+1])-6,width:12,height:12,rx:2,className:'rpC4'}),h('text',{x:px(p.pos[i*2]),y:py(p.pos[i*2+1])+3,className:'rpC4t'},'C4')));}
    // игроки
    for(const p of players){if(!p.alive||focus&&!visible.has(p.id))continue;const x=px(p.x),y=py(p.y),a=-p.yaw*Math.PI/180,L=22,w=.42;
      const me=p.id===player;
      g.push(h('g',{key:p.id,className:cls('rpPlayer',me&&'me'),transform:inv(x,y)},
        h('path',{d:`M${x} ${y}L${x+Math.cos(a-w)*L} ${y+Math.sin(a-w)*L}A${L} ${L} 0 0 1 ${x+Math.cos(a+w)*L} ${y+Math.sin(a+w)*L}Z`,className:'rpCone',style:{fill:C[p.team]}}),
        h('circle',{cx:x,cy:y,r:me?6.5:5.5,style:{fill:C[p.team]},className:'rpDot'}),
        p.flash>0?h('circle',{cx:x,cy:y,r:7.5,className:'rpBlind',style:{opacity:Math.min(1,p.flash/2)}}):null,
        h('rect',{x:x-8,y:y+8,width:16,height:2.2,className:'rpHpBg'}),h('rect',{x:x-8,y:y+8,width:16*p.hp/100,height:2.2,className:'rpHp'}),
        h('text',{x,y:y-9,className:'rpName'},p.name),h('title',null,p.name+' · '+p.hp+' HP · '+p.weapon)));}
    const freeze=r?r.freeze:data.start,ticks=kills.filter(e=>e.tick>=win.from&&e.tick<=win.to).map(e=>({left:(e.tick-win.from)/Math.max(1,win.to-win.from)*100,team:e.aTeam,me:e.attacker===player||e.victim===player}));
    const teams=['T','CT'].map(tm=>players.filter(p=>p.team===tm));
    return h('div',{className:'panel radar rpPanel'},head,
      h('div',{className:cls('plot rpPlot',this.state.zoom>1&&'zoomed'),ref:this.plotRef,onMouseDown:this.onDown,onDoubleClick:()=>this.setState({zoom:1,cx:210,cy:210})},h('svg',{viewBox:`${vb.x} ${vb.y} ${vb.w} ${vb.w}`},h('image',{href:'maps/'+demo.map+'.webp',x:0,y:0,width:S,height:S}),...g),
        this.state.zoom>1?h('button',{className:'rpZoomReset',onClick:()=>this.setState({zoom:1,cx:210,cy:210}),title:'Сбросить масштаб (двойной клик по карте)'},Math.round(this.state.zoom*100)+'% ✕'):null,
        h('div',{className:'rpFeed'},...feed.map(e=>h('div',{key:e.tick+e.victim,className:cls('rpFeedRow',(e.attacker===player)&&'mine')},
          name(e.attackerName,e.aTeam),this.props.weapon(e.weapon),e.hs?icon('hs'):null,name(e.victimName,e.vTeam))))),
      h('div',{className:'rpControls'},
        h('button',{className:'primary rpPlay',onClick:()=>this.play(!this.state.playing),title:this.state.playing?'Пауза':'Смотреть'},this.state.playing?'❚❚':'▶'),
        h('span',{className:'rpTime'},mmss((t-freeze)/64)),
        h('div',{className:'rpScrub'},h('input',{type:'range',min:win.from,max:win.to,step:1,value:Math.round(Math.max(win.from,Math.min(win.to,t))),onChange:e=>this.setState({t:+e.target.value})}),
          ...ticks.map((k,n)=>h('span',{key:n,className:cls('rpTick',k.me&&'me'),style:{left:k.left+'%',background:C[k.team]}}))),
        h('span',{className:'rpTime muted'},mmss((win.to-freeze)/64)),
        this.props.focus&&this.props.focus.round===round?h('button',{className:cls('rpWhole',this.state.whole&&'active'),title:this.state.whole?'Показать только выбранный момент':'Показать весь раунд',onClick:()=>{const whole=!this.state.whole;this.setState({whole},()=>{if(!whole){this.setState({t:this.range().from});this.play(true);}});}},this.state.whole?'Только момент':'Весь раунд'):null,
        h('select',{value:this.state.speed,onChange:e=>this.setState({speed:+e.target.value}),title:'Скорость'},...SPEEDS.map(s=>h('option',{key:s,value:s},s+'×')))),
      h('div',{className:'rpTeams'},...teams.map((list,n)=>h('div',{key:n,className:'rpTeam'},...list.map(p=>h('div',{key:p.id,className:cls('rpRow',!p.alive&&'dead',p.id===player&&'me')},
        h('span',{className:'rpSw',style:{background:C[p.team]}}),h('b',null,p.name),h('small',null,p.alive?p.weapon:'мёртв'),
        h('div',{className:'rpBar'},h('i',{style:{width:p.hp+'%'}})),h('span',{className:'rpHpN'},p.alive?p.hp:'')))))));
  }
}
window.FFAnalysis={list,selectedEvents,rtime,icon};
window.FFReplay={Radar};
})();
