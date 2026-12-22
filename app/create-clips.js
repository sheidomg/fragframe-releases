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

class CreateClips extends React.Component{
  constructor(p){super(p);const d=p.demo,s=p.app.state.settings;
    this.state={players:p.player?[p.player]:[],type:'kill',rounds:roundsOf(d),pov:'player',pre:s.pre??2,post:s.post??2,weapons:null,replace:false};}
  // моменты по игрокам/типу/раундам — до фильтра оружия
  base(){const {players,type,rounds}=this.state,rs=new Set(rounds),ps=new Set(players);
    return (this.props.demo.events||[]).filter(e=>ps.has(type==='kill'?e.attacker:e.victim)&&e.attacker!==e.victim&&rs.has(e.round));}
  render(){const {demo,app,onClose}=this.props,st=this.state,players=demo.players||[],rounds=roundsOf(demo);
    const base=this.base(),weapons=[...new Set(base.map(e=>wkey(e.weapon)))].sort((a,b)=>wname(a).localeCompare(wname(b)));
    const wsel=st.weapons===null?weapons:st.weapons.filter(w=>weapons.includes(w));
    const picks=base.filter(e=>wsel.includes(wkey(e.weapon)));
    const chip=(on,label,fn,key)=>h('button',{key,className:'ccChip'+(on?' on':''),'aria-pressed':on,onClick:fn},label);
    const head=(title,all,none)=>h('div',{className:'ccHead'},h('label',null,title),h('div',{className:'spacer'}),all?h('button',{className:'ccMini',onClick:all},'Все'):null,none?h('button',{className:'ccMini',onClick:none},'Нет'):null);
    const num=(k,label)=>h('div',{className:'ccField'},h('label',null,label),h('input',{type:'number',min:k==='pre'?0:1,max:30,step:0.5,value:st[k],onChange:e=>this.setState({[k]:e.target.value===''?'':+e.target.value})}));
    const ok=picks.length>0&&Number.isFinite(st.pre)&&Number.isFinite(st.post)&&st.pre>=0&&st.pre<=30&&st.post>=1&&st.post<=30;
    const create=()=>app.action(async()=>{const options={...app.state.settings,pre:st.pre,post:st.post};
      const clips=await window.ff.planPicks({file:demo.path,picks:picks.map(e=>({tick:e.tick,victim:e.victim})),type:st.type,pov:st.pov,options});
      app.setState(s=>({settings:{...s.settings,pre:st.pre,post:st.post},picked:[],clips:st.replace?clips:[...s.clips.filter(c=>!clips.some(n=>n.start===c.start&&n.pov===c.pov))].concat(clips).sort((a,b)=>a.start-b.start),modal:false,tab:'generator',message:'Создано фрагментов: '+clips.length}));});
    return h('div',{className:'modalShade',onClick:e=>{if(e.target===e.currentTarget)onClose();}},
      h('div',{className:'ccModal'},
        h('div',{className:'ccTitle'},h('h2',null,'Создание фрагментов игрока'),h('div',{className:'spacer'}),h('button',{className:'ghost',onClick:onClose,title:'Закрыть'},'×')),
        h('div',{className:'ccBody'},
          head('Игроки',()=>this.setState({players:players.map(p=>p.id)}),()=>this.setState({players:[]})),
          h('div',{className:'ccChips'},...players.map(p=>chip(st.players.includes(p.id),h(React.Fragment,null,app.face(p,'chipAva'),p.name),()=>this.setState({players:toggle(st.players,p.id)}),p.id))),
          h('div',{className:'ccField'},h('label',null,'Тип события'),h('select',{value:st.type,onChange:e=>this.setState({type:e.target.value})},h('option',{value:'kill'},'Убийство'),h('option',{value:'death'},'Смерть'))),
          head('Раунды',()=>this.setState({rounds}),()=>this.setState({rounds:[]})),
          h('div',{className:'ccChips'},...rounds.map(n=>chip(st.rounds.includes(n),String(n),()=>this.setState({rounds:toggle(st.rounds,n)}),n))),
          h('div',{className:'ccField'},h('label',null,'POV'),h('select',{value:st.pov,onChange:e=>this.setState({pov:e.target.value})},h('option',{value:'player'},'Игрок'),h('option',{value:'enemy'},'Враг'))),
          num('pre','Секунд до момента'),num('post','Секунд после момента'),
          head('Оружие',()=>this.setState({weapons:null}),()=>this.setState({weapons:[]})),
          weapons.length?h('div',{className:'ccChips'},...weapons.map(w=>chip(wsel.includes(w),wname(w),()=>this.setState({weapons:toggle(wsel,w)}),w))):h('small',{className:'muted'},'Нет моментов по выбранным игрокам и раундам'),
          h('label',{className:'check ccCheck'},h('input',{type:'checkbox',checked:st.replace,onChange:e=>this.setState({replace:e.target.checked})}),'Удалить текущие фрагменты'+(app.state.clips?.length?' ('+app.state.clips.length+')':'')),
          st.pov==='enemy'?h('div',{className:'ccWarn'},'⚠ POV «Враг» — камера будет переключена на игрока, '+(st.type==='kill'?'которого вы убили.':'который вас убил.')):null),
        h('div',{className:'ccFoot'},h('small',{className:'muted'},'Моментов: '+picks.length),h('div',{className:'spacer'}),
          h('button',{className:'primary',disabled:!ok,onClick:create},'Создать фрагменты'),h('button',{onClick:onClose},'Отмена'))));}
}
window.FFCreateClips={CreateClips,roundsOf,wname,wkey};
})();
