'use strict';
// Окно «Создание фрагментов» (референс 03-create-clips): игроки (несколько), тип события, раунды, POV, секунды до/после,
// оружие, удаление текущих фрагментов. Фильтры реальные: из них собирается список моментов, а backend (demo:planPicks)
// строит клипы с камерой на нужном игроке.
(function(){
const h=React.createElement;
const WEAPON={ak47:'AK-47',m4a1:'M4A4',m4a1_silencer:'M4A1-S',awp:'AWP',deagle:'Desert Eagle',usp_silencer:'USP-S',hkp2000:'P2000',glock:'Glock-18',
  p250:'P250',fiveseven:'Five-SeveN',tec9:'Tec-9',cz75a:'CZ75-Auto',elite:'Dual Berettas',revolver:'R8',famas:'FAMAS',galilar:'Galil AR',aug:'AUG',sg556:'SG 553',
  ssg08:'SSG 08',scar20:'SCAR-20',g3sg1:'G3SG1',mac10:'MAC-10',mp9:'MP9',mp7:'MP7',mp5sd:'MP5-SD',ump45:'UMP-45',p90:'P90',bizon:'PP-Bizon',
  nova:'Nova',xm1014:'XM1014',mag7:'MAG-7',sawedoff:'Sawed-Off',negev:'Negev',m249:'M249',taser:'Zeus',knife:'Нож',hegrenade:'HE',inferno:'Molotov',
  molotov:'Molotov',incgrenade:'Incendiary',flashbang:'Flash',smokegrenade:'Smoke',decoy:'Decoy',world:'Мир'};
const wkey=w=>{const k=String(w||'').replace(/^weapon_/,'').toLowerCase();return /^knife|^bayonet/.test(k)?'knife':k;};
const wname=w=>WEAPON[w]||w.toUpperCase();
// Раунды из событий нужны, когда разбор раундов не удался или запись демки началась посреди раунда.
const roundsOf=d=>[...new Set([...(d.roundList||[]).map(r=>r.n),...(d.events||[]).map(e=>e.round)])].filter(Number.isFinite).sort((a,b)=>a-b);
const toggle=(list,v)=>list.includes(v)?list.filter(x=>x!==v):[...list,v];
function appendClips(previous, clips) {
  const same = (a,b) => a.pov===b.pov && (a.victimView || b.victimView
    ? a.victimView===b.victimView && a.eventTicks?.[0]===b.eventTicks?.[0]
    : a.start===b.start);
  return previous.filter(c=>!clips.some(n=>same(c,n))).concat(clips).sort((a,b)=>a.start-b.start);
}
function victimClip(app, event) {
  if (!event) return app.setState({tab:'generator',modal:'victim'});
  const {selected,settings}=app.state;
  app.action(async()=>{
    const clips=await window.ff.planPicks({file:selected,type:'kill',pov:'enemy',options:settings,
      picks:[{tick:event.tick,victim:event.victim}]});
    app.setState(s=>s.selected!==selected || s.player!==event.attacker ? null :
      {clips:appendClips(s.clips,clips),tab:'generator',message:'Клип глазами жертвы · '+event.victimName});
  });
}

function cameraBar(app){
  const {clips,selected,player,cameraUndo}=app.state;
  const undo=cameraUndo?.result===clips;
  const kills=clips.some(c=>!c.full&&!c.victimView&&c.eventTicks?.length);
  const victims=clips.filter(c=>c.victimView).length;
  if(!kills&&!victims)return null;
  const convert=keep=>app.action(async()=>{
    const result=await window.ff.victims({file:selected,player,clips,keep});
    app.setState(s=>s.clips!==clips||s.selected!==selected?null:
      {clips:result,cameraUndo:{result,original:clips}});
  });
  return h('div',{className:'cameraBar'},
    h('strong',null,'Камера убийств',window.FFHint('Камера убийств')),
    victims>0&&h('span',{className:'victimCount'},'Глазами жертв · '+victims),
    h('div',{className:'spacer'}),
    kills&&h('button',{className:'onlyVictims',onClick:()=>convert(false)},'Заменить на POV жертв'),
    kills&&h('button',{className:'bothPovs',onClick:()=>convert(true)},'Добавить POV жертв'),
    undo&&h('button',{className:'undoPov',onClick:()=>app.setState({clips:cameraUndo.original,cameraUndo:null})},'Отменить смену камеры'));
}
class CreateClips extends React.Component{
  constructor(p){super(p);const d=p.demo,s=p.app.state.settings;
    this.state={players:p.player?[p.player]:[],type:'kill',rounds:roundsOf(d),pov:p.mode==='victim'?'enemy':'player',target:'',pre:s.pre??2,post:s.post??2,weapons:null,replace:false,
      grouping:s.merge===false?'off':s.mergeMode==='round'?'round':'timer',
      mode:p.mode==='full'||!(d.events||[]).length?'full':'moments',who:p.player||d.players?.[0]?.id||'',lead:5,off:[],voice:true,blur:240,
      ...p.app.workspace?.draft('creation'),full:null,fullError:''};}
  componentDidUpdate(_props,prev){
    if(prev===this.state)return;
    const {full,fullError,...form}=this.state;
    this.props.app.workspace?.edit('creation',form);
  }
  componentDidMount(){if(this.state.mode==='full')this.loadFull();}
  // Раунды считает основной процесс: он знает смерти, включая гибель от бомбы и падения
  async loadFull(){const {who,lead}=this.state,key=who+':'+lead;this.fullKey=key;if(!Number.isFinite(lead)||lead<0||lead>20){this.setState({full:null,fullError:'Секунд до старта: от 0 до 20'});return;}
    try{const full=await window.ff.fullRounds({file:this.props.demo.path,player:who,lead});if(this.fullKey===key)this.setState({full,fullError:full.length?'':'Раунды в этой демке не найдены'});}
    catch(e){if(this.fullKey===key)this.setState({full:null,fullError:e.message});}}
  setFull(o){this.setState(o,()=>this.loadFull());}
  setMode(mode){this.setState({mode},()=>{if(mode==='full'&&!this.state.full)this.loadFull();});}
  // моменты по игрокам/типу/раундам — до фильтра оружия
  base(){const {players,type,rounds}=this.state,rs=new Set(rounds),ps=new Set(players);
    return (this.props.demo.events||[]).filter(e=>ps.has(type==='kill'?e.attacker:e.victim)&&e.attacker!==e.victim&&rs.has(e.round));}
  render(){const {demo,app,onClose}=this.props,st=this.state,players=demo.players||[],rounds=roundsOf(demo);
    const base=this.base(),weapons=[...new Set(base.map(e=>wkey(e.weapon)))].sort((a,b)=>wname(a).localeCompare(wname(b)));
    const wsel=st.weapons===null?weapons:st.weapons.filter(w=>weapons.includes(w));
    const victimView=st.type==='kill'?st.pov==='enemy':st.pov==='player';
    const filterVictim=victimView && st.type==='kill';
    const targets=new Set(demo.events.filter(e=>st.players.includes(e.attacker)).map(e=>e.victim));
    const picks=base.filter(e=>wsel.includes(wkey(e.weapon)) && (!filterVictim||!st.target||e.victim===st.target));
    const counts=new Map();
    for (const e of demo.events) if (st.players.includes(e.attacker) &&
      (!filterVictim||!st.target||e.victim===st.target) && (!st.weapons||st.weapons.includes(wkey(e.weapon))))
      counts.set(e.round,(counts.get(e.round)||0)+1);
    const chip=(on,label,fn,key)=>h('button',{key,className:'ccChip'+(on?' on':''),'aria-pressed':on,onClick:fn},label);
    const head=(title,all,none)=>h('div',{className:'ccHead'},h('label',null,title,window.FFHint(title)),h('div',{className:'spacer'}),all?h('button',{className:'ccMini',onClick:all},'Все'):null,none?h('button',{className:'ccMini',onClick:none},'Нет'):null);
    const num=(k,label)=>h('div',{className:'ccField'},h('label',null,label,window.FFHint(label)),h('input',{type:'number',min:k==='pre'?0:1,max:30,step:0.5,value:st[k],onChange:e=>this.setState({[k]:e.target.value===''?'':+e.target.value})}));
    const post=victimView && !(Number.isFinite(st.post)&&st.post>=1&&st.post<=30)?2:st.post;
    const ok=picks.length>0&&Number.isFinite(st.pre)&&Number.isFinite(post)&&st.pre>=0&&st.pre<=30&&post>=1&&post<=30;
    const create=()=>app.action(async()=>{
      const prefs={pre:st.pre,post};
      if(!victimView&&st.type==='kill'){
        prefs.merge=st.grouping!=='off';
        if(prefs.merge)prefs.mergeMode=st.grouping;
      }
      const options={...app.state.settings,...prefs};
      const clips=await window.ff.planPicks({file:demo.path,picks:picks.map(e=>({tick:e.tick,victim:e.victim})),type:st.type,pov:st.pov,options});
      app.setState(s=>({settings:{...s.settings,...prefs},picked:[],clips:st.replace?clips:appendClips(s.clips,clips),modal:false,tab:'generator',message:'Создано фрагментов: '+clips.length}));});
    const mmss=t=>{const x=Math.round(t/64);return Math.floor(x/60)+':'+String(x%60).padStart(2,'0');};
    const isFull=st.mode==='full',full=st.full||[],sel=full.filter(c=>!st.off.includes(c.round));
    const createFull=()=>app.action(async()=>{
      const set={recordVoices:st.voice,povVoice:'team',captureFps:Math.max(st.blur,app.state.settings.fps)};
      const clips=sel.map(({survived,...c})=>({...c,overrides:{...set}}));
      app.setState(s=>({settings:{...s.settings,combine:true,recordAudio:s.settings.recordAudio||st.voice},picked:[],clips:st.replace?clips:[...s.clips.filter(c=>!clips.some(n=>n.start===c.start&&n.pov===c.pov))].concat(clips).sort((a,b)=>a.start-b.start),modal:false,tab:'generator',message:'Раундов: '+clips.length+' · '+mmss(clips.reduce((n,c)=>n+c.end-c.start,0))}));});
    const fullBody=[
      head('Игрок'),
      h('div',{className:'ccChips',key:'who'},...players.map(p=>chip(st.who===p.id,h(React.Fragment,null,app.face(p,'chipAva'),p.name),()=>this.setFull({who:p.id,off:[]}),p.id))),
      head('Раунды',()=>this.setState({off:[]}),()=>this.setState({off:full.map(c=>c.round)})),
      st.fullError?h('div',{className:'ccWarn'},st.fullError):h('div',{className:'ccChips ccRounds'},...full.map(c=>h('button',{key:c.round,className:'ccChip'+(st.off.includes(c.round)?'':' on'),'aria-pressed':!st.off.includes(c.round),
        title:(c.survived?'Выжил':'Погиб')+' · убийств: '+c.kills,onClick:()=>this.setState({off:toggle(st.off,c.round)})},h('b',null,c.round),h('small',null,mmss(c.end-c.start)+(c.kills?' · '+c.kills+' K':''))))),
      h('div',{className:'ccField'},h('label',null,'Секунд до старта раунда',window.FFHint('Секунд до старта раунда')),h('input',{type:'number',min:0,max:20,step:1,value:st.lead,onChange:e=>this.setFull({lead:e.target.value===''?'':+e.target.value})})),
      h('div',{className:'ccField'},h('label',null,'Размытие движения',window.FFHint('Размытие движения')),h('select',{value:st.blur,onChange:e=>this.setState({blur:+e.target.value})},h('option',{value:60},'Без размытия · быстрее всего'),h('option',{value:240},'Лёгкое · 240 FPS'),h('option',{value:480},'Ровное · 480 FPS, вдвое дольше'),h('option',{value:900},'Максимум · 900 FPS, очень долго'))),
      h('label',{className:'check ccCheck'},h('input',{type:'checkbox',checked:st.voice,onChange:e=>this.setState({voice:e.target.checked})}),'Голоса команды игрока',window.FFHint('Голоса команды игрока')),
      h('small',{className:'muted'},'Раунд идёт до смерти игрока и ещё 2 секунды. Если он выжил, до конца раунда и ещё 3 секунды. Получится общее видео и файл на каждый раунд.')];
    return h('div',{className:'modalShade',onClick:e=>{if(e.target===e.currentTarget)onClose();}},
      h('div',{className:'ccModal'},
        h('div',{className:'ccTitle'},h('h2',null,isFull?'Весь матч игрока':'Создание фрагментов игрока'),h('div',{className:'spacer'}),h('button',{className:'ghost',onClick:onClose,title:'Закрыть'},'×')),
        h('div',{className:'ccMode',role:'tablist'},...[['moments','Моменты'],['full','Весь матч']].map(([k,t])=>h('button',{key:k,role:'tab','aria-selected':st.mode===k,className:st.mode===k?'on':'',onClick:()=>this.setMode(k)},t))),
        h('div',{className:'ccBody'},...(isFull?fullBody:[
          head(filterVictim?'Кто убивает':'Игроки',()=>this.setState({players:players.map(p=>p.id),target:''}),()=>this.setState({players:[],target:''})),
          h('div',{className:'ccChips'},...players.map(p=>chip(st.players.includes(p.id),h(React.Fragment,null,app.face(p,'chipAva'),p.name),()=>this.setState({players:toggle(st.players,p.id),target:''}),p.id))),
          h('div',{className:'ccField'},h('label',null,'Тип события',window.FFHint('Тип события')),h('select',{value:st.type,onChange:e=>this.setState({type:e.target.value,target:'',pov:'player'})},h('option',{value:'kill'},'Убийство'),h('option',{value:'death'},'Смерть'))),
          h('div',{className:'ccField'},h('label',null,'Камера',window.FFHint('Камера')),
            h('div',{className:'ccChips ccCamera'},...[false,true].map(v=>chip(v===victimView,
              v?'Глазами жертвы':'Глазами убийцы',()=>this.setState({pov:v===(st.type==='kill')?'enemy':'player'}),String(v))))),
          filterVictim&&h('div',{className:'ccField'},h('label',{htmlFor:'victimPick'},'Кого убили',window.FFHint('Кого убили')),
            h('select',{id:'victimPick',value:st.target,onChange:e=>this.setState({target:e.target.value})},
              h('option',{value:''},'Все жертвы'),...players.filter(p=>targets.has(p.id)).map(p=>h('option',{key:p.id,value:p.id},p.name)))),
          head(st.type==='kill'?'Раунды · убийств за раунд':'Раунды',()=>this.setState({rounds}),()=>this.setState({rounds:[]})),
          h('div',{className:'ccChips ccKillRounds'},...rounds.map(n=>chip(st.rounds.includes(n),
            h(React.Fragment,null,String(n),st.type==='kill'&&h('small',{className:counts.get(n)>=3?'multi':''},(counts.get(n)||0)+'K')),
            ()=>this.setState({rounds:toggle(st.rounds,n)}),n))),
          num('pre','Секунд до момента'),victimView
            ? h('div',{className:'ccPovNote'},'На каждую смерть отдельный клип. Для падения и карточки убийцы оставляем до 2,5 с после смерти.')
            : num('post','Секунд после момента'),
          !victimView&&st.type==='kill'&&h('div',{className:'ccField'},
            h('label',{htmlFor:'ccGrouping'},'Объединение убийств',window.FFHint('Объединение убийств')),
            h('select',{id:'ccGrouping',value:st.grouping,onChange:e=>this.setState({grouping:e.target.value})},
              h('option',{value:'timer'},'По времени после убийства'),
              h('option',{value:'round'},'Три и больше за раунд или два с интервалом до 6 секунд'),
              h('option',{value:'off'},'Каждое убийство отдельно')),
            st.grouping==='timer'&&h('small',{className:'ccPovNote'},'Каждое убийство до конца записи запускает отсчёт заново.')),
          head('Оружие',()=>this.setState({weapons:null}),()=>this.setState({weapons:[]})),
          weapons.length?h('div',{className:'ccChips'},...weapons.map(w=>chip(wsel.includes(w),wname(w),()=>this.setState({weapons:toggle(wsel,w)}),w))):h('small',{className:'muted'},'Нет моментов по выбранным игрокам и раундам')]),
          h('label',{className:'check ccCheck'},h('input',{type:'checkbox',checked:st.replace,onChange:e=>this.setState({replace:e.target.checked})}),'Удалить текущие фрагменты'+(app.state.clips?.length?' ('+app.state.clips.length+')':''),window.FFHint('Удалить текущие фрагменты')),
          null),
        h('div',{className:'ccFoot'},h('small',{className:'muted'},isFull?'Раундов: '+sel.length+' · '+mmss(sel.reduce((n,c)=>n+c.end-c.start,0)):'Моментов: '+picks.length),h('div',{className:'spacer'}),
          h('button',{className:'primary',disabled:isFull?!sel.length:!ok,onClick:isFull?createFull:create},isFull?'Добавить раунды':'Создать фрагменты'),h('button',{onClick:onClose},'Отмена'))));}
}
window.FFCreateClips={CreateClips,roundsOf,wname,wkey,victimClip,cameraBar};
})();
