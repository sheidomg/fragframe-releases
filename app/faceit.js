'use strict';

// Раздел «FACEIT»: ключ Data API (хранится зашифрованным в main), поиск игрока, последние матчи, скачивание демок.
// Демки скачиваются только при доступе «Downloads API» у ключа; иначе — открыть матч на faceit.com и импортировать .dem.zst.
(function(){
const fc={ui:null,app:null,hooked:false}; // глобальный слушатель: демка импортируется, даже если ушли со страницы FACEIT
const h=React.createElement,F=React.Fragment;
const LEVEL=['#eee','#eee','#1ce400','#1ce400','#ffc800','#ffc800','#ffc800','#ffc800','#ff6309','#ff6309','#fe1f00'];
const cls=(...a)=>a.filter(Boolean).join(' ');
const api=()=>window.ff.faceit;
const date=s=>s?new Date(s*1000).toLocaleString(window.FFI18n.locale,{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}):'';
const mb=n=>n?(n/1048576).toFixed(0)+' МБ':'';

class Page extends React.Component{
  constructor(p){super(p);this.state={room:'',status:null,key:'',token:'',showToken:false,nick:localStorage.getItem('ff.faceitNick')||'',player:null,matches:[],busy:'',error:'',offset:0,dl:{},editKey:false};}
  componentDidMount(){this.refresh();this.off=api().progress(p=>this.setState(s=>({dl:{...s.dl,[p.matchId]:p}})));fc.ui=this;fc.app=this.props.app;if(!fc.hooked){fc.hooked=true;api().ready(r=>{if(r.file&&fc.app)fc.app.action(()=>fc.app.import([r.file]));fc.ui?.ready(r);});}if(this.state.nick)this.search();}
  componentWillUnmount(){this.off?.();if(fc.ui===this)fc.ui=null;}
  async run(label,fn){this.setState({busy:label,error:''});try{await fn();}catch(e){this.setState({error:e.message||String(e)});}finally{this.setState({busy:''});}}
  refresh(){return api().status().then(status=>this.setState({status}));}
  saveKey(){return this.run('key',async()=>{const o={key:this.state.key};if(this.state.token)o.token=this.state.token;
    const status=await api().setKey(o);this.setState({status,key:'',token:'',editKey:false});if(this.state.nick)await this.search();});}
  removeKey(){return this.run('key',async()=>{const status=await api().setKey({key:'',token:''});this.setState({status,player:null,matches:[]});});}
  search(){const nick=this.state.nick.trim();if(!nick)return;return this.run('search',async()=>{const player=await api().player(nick);localStorage.setItem('ff.faceitNick',player.nickname);
    this.setState({player,matches:[],offset:0});const matches=await api().matches({id:player.id,offset:0});this.setState({matches,offset:matches.length});});}
  more(){return this.run('more',async()=>{const m=await api().matches({id:this.state.player.id,offset:this.state.offset});this.setState(s=>({matches:[...s.matches,...m],offset:s.offset+m.length}));});}
  ready(r){const set=v=>this.setState(s=>({dl:{...s.dl,[r.matchId]:v}}));
    if(r.file)set({done:true});else {set(null);this.setState({error:r.error||'Не дождались файла. Нажми «Выбрать файл».'});}}
  cancel(m){api().cancelWatch(m.id);this.setState(s=>({dl:{...s.dl,[m.id]:null}}));}
  download(m){return this.run('dl:'+m.id,async()=>{this.setState(s=>({dl:{...s.dl,[m.id]:{got:0}}}));
    try{const r=await api().download(m.id);if(r.browser){this.setState(s=>({dl:{...s.dl,[m.id]:{stage:'browser'}}}));return;}this.setState(s=>({dl:{...s.dl,[m.id]:{done:true}}}));await this.props.app.import([r.file]);}
    catch(e){this.setState(s=>({dl:{...s.dl,[m.id]:{failed:e.message}}}));throw e;}});}
  keyForm(){const s=this.state;
    return h('div',{className:'panel fcSetup'},h('div',{className:'panelHead'},h('h3',null,'Поиск матчей по нику',window.FFHint('Поиск матчей по нику')),h('div',{className:'spacer'}),h('small',{className:'muted'},'Дополнительно · Data API')),
      h('div',{className:'panelBody'},
        h('ol',{className:'fcSteps'},
          h('li',null,'Открой ',h('button',{className:'linkBtn',onClick:()=>api().open('https://developers.faceit.com/')},'developers.faceit.com'),' и войди своим аккаунтом FACEIT.'),
          h('li',null,'App Studio → создай приложение → API Keys → «Server side».'),
          h('li',null,'Скопируй ключ и вставь сюда. Ключ хранится зашифрованным (Windows) только на этом компьютере.')),
        h('div',{className:'fcKeyRow'},h('input',{type:'password',autoComplete:'off',spellCheck:false,placeholder:'xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx',value:s.key,onChange:e=>this.setState({key:e.target.value}),onKeyDown:e=>e.key==='Enter'&&this.saveKey()}),
          h('button',{className:'primary',disabled:!s.key||s.busy==='key',onClick:()=>this.saveKey()},'Сохранить'),
          s.status?.hasKey?h('button',{onClick:()=>this.setState({editKey:false,key:''})},'Отмена'):null),
        h('label',{className:'check fcTokenToggle'},h('input',{type:'checkbox',checked:s.showToken,onChange:e=>this.setState({showToken:e.target.checked})}),'У меня есть отдельный токен Downloads API',window.FFHint('У меня есть отдельный токен Downloads API')),
        s.showToken?h('input',{type:'password',autoComplete:'off',spellCheck:false,placeholder:'Токен Downloads API',value:s.token,onChange:e=>this.setState({token:e.target.value})}):null,
        h('div',{className:'help'},'Для прямой загрузки нужен доступ к Downloads API от FACEIT.'),
        s.status&&!s.status.encryption?h('div',{className:'ffsError'},'Шифрование Windows недоступно — ключ не будет сохранён.'):null));}
  matchRow(m){const d=this.state.dl[m.id],busy=this.state.busy==='dl:'+m.id,pct=d?.total?Math.round(d.got/d.total*100):null;
    return h('div',{key:m.id,className:cls('fcMatch',m.result)},
      h('div',{className:'fcMap',style:{backgroundImage:window.FF_MAPS?.[m.map]?'url(maps/'+m.map+'.webp)':'none'}},h('span',null,m.map.replace(/^de_/,'')||'—')),
      h('div',{className:'fcRes'},h('b',null,m.result==='win'?'Победа':m.result==='loss'?'Поражение':'—'),h('small',null,m.score||'')),
      h('div',{className:'fcStat'},h('b',null,[m.k,m.d,m.a].every(x=>x!==null)?m.k+' / '+m.d+' / '+m.a:'—'),h('small',null,'K / D / A')),
      h('div',{className:'fcStat'},h('b',null,m.adr??'—'),h('small',null,'ADR')),
      h('div',{className:'fcStat'},h('b',null,m.hs!==null?m.hs+'%':'—'),h('small',null,'HS')),
      h('div',{className:'fcWhen'},h('small',null,date(m.finished)),h('small',{className:'muted'},m.enemy?'vs '+m.enemy:'')),
      h('div',{className:'spacer'}),
      d&&!d.done&&!d.failed&&(busy||d.stage)?h('div',{className:'fcProg'},h('div',{className:'rpBar'},h('i',{style:{width:(pct??10)+'%'}})),h('small',null,d.stage==='browser'?'Скачай демку в браузере — она откроется здесь сама':d.stage==='unpack'?'Распаковка…':pct!==null?pct+'% · '+mb(d.got)+' / '+mb(d.total):mb(d.got)||'Запрос ссылки…')):null,
      d?.failed?h('small',{className:'ffsError fcFail',title:d.failed},'не скачано'):null,
      d?.done?h('span',{className:'tag'},'✓ в библиотеке'):null,
      d?.stage==='browser'?h('button',{className:'ghost',title:'Не ждать файл из «Загрузок»',onClick:()=>this.cancel(m)},'Отмена'):null,
      h('button',{className:'primary',disabled:!m.hasDemo||!!this.state.busy,title:m.hasDemo?'Скачать демку и открыть в FRAGFRAME':'FACEIT не хранит демку этого матча',onClick:()=>this.download(m)},'Скачать демку'),
      h('button',{title:'Открыть комнату матча на faceit.com',onClick:()=>api().open(m.url)},'FACEIT ↗'));}
  openRoom(){return this.run('room',async()=>{
    const r=await api().room(this.state.room);
    this.setState(s=>({room:'',dl:{...s.dl,[r.matchId]:{stage:'browser',manual:true}}}));
  });}
  render(){const s=this.state,st=s.status;
    return h('div',{className:'section fcPage'},
      h('div',{className:'fcHead'},h('div',null,h('h1',null,'FACEIT'),null),h('div',{className:'spacer'}),
        st?.hasKey&&!s.editKey?h(F,null,h('span',{className:'tag'},'Ключ подключён'+(st.hasDownloadToken?' · Downloads API':'')),h('button',{onClick:()=>this.setState({editKey:true})},'Изменить ключ'),h('button',{className:'danger',onClick:()=>this.removeKey()},'Удалить ключ')):null,
        h('button',{onClick:()=>api().folder()},'Папка демок')),
      h('div',{className:'panel matchBox'},
        h('h3',null,'Импорт по ссылке на матч',window.FFHint('Импорт по ссылке на матч')),
        h('div',{className:'fcSearch'},
          h('input',{placeholder:'https://www.faceit.com/ru/cs2/room/…',value:s.room,onChange:e=>this.setState({room:e.target.value}),onKeyDown:e=>{if(e.key==='Enter'&&s.room.trim())this.openRoom();}}),
          h('button',{className:'primary',disabled:!s.room.trim()||!!s.busy,onClick:()=>this.openRoom()},'Открыть матч'),
          h('button',{onClick:this.props.app.chooseDemo},'Выбрать файл')),
        h('small',null,'Сохрани демку в «Загрузки» с исходным именем.'),
        ...Object.entries(s.dl).filter(([,v])=>v?.manual).map(([id])=>h('p',{key:id},'Ожидаем файл · '+id.slice(0,10)+'… ',h('button',{onClick:()=>this.cancel({id})},'Отмена')))),
      s.error?h('div',{className:'error fcErr'},s.error,h('button',{className:'ghost',onClick:()=>this.setState({error:''})},'×')):null,
      !st?h('p',null,'Загрузка…'):(!(st.hasKey||st.builtIn)||s.editKey)?h('details',{className:'optionalApi',open:s.editKey||undefined},h('summary',null,'Поиск по нику · Data API'),this.keyForm()):h(F,null,
        h('div',{className:'fcSearch'},h('input',{placeholder:'Ник FACEIT',value:s.nick,maxLength:32,spellCheck:false,onChange:e=>this.setState({nick:e.target.value}),onKeyDown:e=>e.key==='Enter'&&this.search()}),
          h('button',{className:'primary',disabled:!s.nick.trim()||!!s.busy,onClick:()=>this.search()},s.busy==='search'?'Поиск…':'Найти')),
        s.player?h('div',{className:'panel fcPlayer'},
          h('div',{className:'fcAvatar'},s.player.nickname.slice(0,2).toUpperCase()),
          h('div',null,h('h2',null,s.player.nickname),h('small',{className:'muted'},(s.player.country||'').toUpperCase()+(s.player.steam?' · SteamID '+s.player.steam:''))),
          h('div',{className:'spacer'}),
          s.player.level?h('div',{className:'fcLevel',style:{borderColor:LEVEL[s.player.level],color:LEVEL[s.player.level]}},s.player.level):null,
          h('div',{className:'fcStat'},h('b',null,s.player.elo??'—'),h('small',null,'ELO')),
          h('button',{onClick:()=>api().open(s.player.url)},'Профиль ↗')):null,
        s.player?h('div',{className:'fcList'},
          ...s.matches.map(m=>m.error?h('div',{key:Math.random(),className:'fcMatch'},h('small',{className:'ffsError'},m.error)):this.matchRow(m)),
          !s.matches.length&&s.busy!=='search'?h('div',{className:'empty'},h('b',null,'Нет матчей CS2'),h('p',null,'FACEIT не вернул матчи этого игрока.')):null,
          s.matches.length&&s.matches.length%10===0?h('button',{className:'fcMore',disabled:!!s.busy,onClick:()=>this.more()},s.busy==='more'?'Загрузка…':'Ещё 10 матчей'):null):null));}
}
window.FFFaceit={Page};
})();
