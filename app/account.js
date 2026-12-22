// Аккаунт Steam в шапке и админ-панель (видна только администратору — проверка на сервере)
(function(){const h=React.createElement;
class Account extends React.Component{constructor(p){super(p);this.state={a:null,busy:false,err:''};}
  componentDidMount(){this.load();}load(){window.ff.account.get().then(a=>{this.setState({a,err:a.error||''});this.props.onChange?.(a);}).catch(()=>{});}
  act(fn){this.setState({busy:true,err:''});fn().then(a=>{this.setState({a,busy:false});this.props.onChange?.(a);}).catch(e=>this.setState({busy:false,err:String(e.message||e).replace(/^Error invoking remote method '[^']+': (Error: )?/,'')}));}
  render(){const a=this.state.a;if(!a)return null;if(!a.configured)return h('small',{className:'accOff',title:'Сервер FragFrame ещё не подключён'},'Вход через Steam: не подключено');
    const u=a.user;if(!u)return h('span',{className:'accBox'},h('button',{className:'accLogin',disabled:this.state.busy,onClick:()=>this.act(()=>window.ff.account.login()),title:this.state.err||'Откроется официальная страница входа Steam'},this.state.busy?'Вход…':'Войти через Steam'),this.state.err?h('small',{className:'orange'},this.state.err):null);
    return h('span',{className:'accBox',title:'SteamID64: '+u.steamid},u.avatar?h('img',{className:'accAva',src:u.avatar,alt:''}):h('span',{className:'accAva accPh'},(u.name||'S')[0]),h('span',{className:'accName'},u.name||u.steamid),u.admin?h('span',{className:'tag'},'Админ'):null,
      h('button',{className:'ghost accCopy',onClick:()=>navigator.clipboard?.writeText(u.steamid),title:'Скопировать SteamID64'},'ID'),h('button',{className:'ghost',onClick:()=>this.act(()=>window.ff.account.logout())},'Выйти'));}}
class Admin extends React.Component{constructor(p){super(p);this.state={d:null,days:30,err:'',busy:false};}componentDidMount(){this.load();}
  load(days=this.state.days){this.setState({busy:true,err:'',days});window.ff.account.adminStats(days).then(d=>this.setState({d,busy:false})).catch(e=>this.setState({busy:false,err:String(e.message||e).replace(/^Error invoking remote method '[^']+': (Error: )?/,'')}));}
  render(){const d=this.state.d,t=d?.total||{};const kpi=[['users','Пользователей'],['starts','Запусков'],['renders','Рендеров'],['done','Успешно'],['partial','Частично'],['failed','С ошибкой'],['clipsOk','Клипов записано'],['clipsFailed','Клипов с ошибкой']];
    const table=(rows,cols)=>h('table',{className:'admTable'},h('thead',null,h('tr',null,...cols.map(c=>h('th',{key:c[0]},c[1])))),h('tbody',null,...(rows||[]).map((r,i)=>h('tr',{key:i},...cols.map(c=>h('td',{key:c[0]},String(r[c[0]]??'—')))))));
    return h('div',{className:'section'},h('div',{className:'sectionHead'},h('div',null,h('h1',null,'Админ-панель'),h('small',null,'Статистика всех установок FragFrame (анонимно)')),h('div',{className:'spacer'}),
        ...[1,7,30,90].map(n=>h('button',{key:n,className:this.state.days===n?'primary':'',onClick:()=>this.load(n)},n===1?'Сегодня':n+' дн.')),h('button',{disabled:this.state.busy,onClick:()=>this.load()},this.state.busy?'Загрузка…':'Обновить')),
      this.state.err?h('p',{className:'orange'},this.state.err):null,
      d?h('div',null,h('div',{className:'admKpis'},...kpi.map(([k,n])=>h('div',{key:k,className:'admKpi'},h('small',null,n),h('b',null,String(t[k]??0))))),
        h('h3',null,'По дням'),table(d.daily,[['day','День'],['users','Пользователи'],['renders','Рендеры'],['clipsOk','Клипы'],['clipsFailed','Ошибки клипов'],['failed','Упавшие рендеры']]),
        h('h3',null,'Частые ошибки'),table(d.errors,[['n','Раз'],['stage','Этап'],['error','Ошибка'],['version','Версия']]),
        h('h3',null,'Версии'),table(d.versions,[['version','Версия'],['users','Пользователи']])):null);}}
window.FFAccount={Account,Admin};})();
