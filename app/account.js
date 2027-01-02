// Аккаунт Steam в шапке и админ-панель (видна только администратору — проверка на сервере)
(function(){const h=React.createElement;
class Account extends React.Component{constructor(p){super(p);this.state={a:null,busy:false,err:''};}
  componentDidMount(){this.load();}load(){window.ff.account.get().then(a=>{this.setState({a,err:a.error||''});this.props.onChange?.(a);}).catch(()=>{});}
  act(fn){this.setState({busy:true,err:''});fn().then(a=>{this.setState({a,busy:false});this.props.onChange?.(a);}).catch(e=>this.setState({busy:false,err:String(e.message||e).replace(/^Error invoking remote method '[^']+': (Error: )?/,'')}));}
  render(){const a=this.state.a;if(!a)return null;if(!a.configured)return h('small',{className:'accOff',title:'Сервер FragFrame ещё не подключён'},'Вход через Steam: не подключено');
    const u=a.user;if(!u)return h('span',{className:'accBox'},h('button',{className:'accLogin',disabled:this.state.busy,onClick:()=>this.act(()=>window.ff.account.login()),title:this.state.err||'Откроется официальная страница входа Steam'},this.state.busy?'Вход…':'Войти через Steam'),this.state.err?h('small',{className:'orange'},this.state.err):null);
    return h('span',{className:'accBox',title:'SteamID64: '+u.steamid},u.avatar?h('img',{className:'accAva',src:u.avatar,alt:''}):h('span',{className:'accAva accPh'},(u.name||'S')[0]),h('span',{className:'accName'},u.name||u.steamid),u.admin?h('span',{className:'tag'},'Админ'):null,
      h('button',{className:'ghost accCopy',onClick:()=>window.ff.copyId('steam').catch(e=>this.setState({err:e.message})),title:'Скопировать SteamID64'},'ID'),h('button',{className:'ghost',onClick:()=>this.act(()=>window.ff.account.logout())},'Выйти'));}}
function Comment({text}){return text;}
class Admin extends React.Component{constructor(p){super(p);this.state={d:null,e:null,days:3,err:'',busy:false,note:''};}componentDidMount(){this.load();}
  load(days=this.state.days){const request=this.request=Symbol();this.setState({busy:true,err:'',days});Promise.all([window.ff.account.adminStats(days),window.ff.account.adminErrors(days)]).then(([d,e])=>request===this.request&&this.setState({d,e,busy:false})).catch(e=>request===this.request&&this.setState({busy:false,err:String(e.message||e).replace(/^Error invoking remote method '[^']+': (Error: )?/,'')}));}
  fix(g){this.setState({err:''});window.ff.account.adminFixed(g.fp,g.status!=='fixed').then(()=>this.load()).catch(e=>this.setState({err:String(e.message||e)}));}
  report(){this.setState({err:'',note:''});window.ff.account.adminErrorsReport(this.state.days).then(f=>this.setState({note:f})).catch(e=>this.setState({err:String(e.message||e)}));}
  errors(){const list=this.state.e?.groups||[],KIND={render:'Запись',ui:'Окно программы',main:'Сбой программы',action:'Действие'};
    return h('div',{className:'admErrors'},h('div',{className:'admErrHead'},h('h3',null,'Ошибки у пользователей'),h('button',{className:'primary',onClick:()=>this.report()},'Сохранить отчёт'),this.state.note?h('small',null,'Сохранено в «Загрузки»: ',h('b',{'data-i18n-skip':''},this.state.note)):null),
      list.length?list.map(g=>h('details',{key:g.fp,className:'admErr '+g.status},h('summary',null,h('b',null,g.error||'—'),h('small',null,h('span',null,KIND[g.kind]||g.kind),h('span',null,'людей: '+g.users),h('span',null,'раз: '+g.n),h('span',null,'версии: '+g.versions.join(', ')),h('span',null,new Date(g.last).toLocaleString()),g.status==='fixed'?h('span',{className:'ok'},'исправлено после '+g.fixed):g.status==='back'?h('span',{className:'orange'},'вернулась после '+g.fixed):null)),
        h('div',{className:'admErrBody'},h('button',{onClick:()=>this.fix(g)},g.status==='fixed'?'Вернуть в список':'Отметить исправленной'),...g.samples.filter(s=>s.detail).map((s,i)=>h('pre',{key:i},s.detail)),g.samples.some(s=>s.detail)?null:h('small',null,'Журнала нет: ошибка пришла из старой версии')))):h('p',null,'За этот период ошибок нет'));}
  ratings(r){
    if(!r)return null;
    return h('section',{className:'admFeedback'},
      h('div',{className:'summaryLine'},h('h3',null,'Отзывы после записи'),
        h('strong',null,r.average==null?'—':r.average.toFixed(2)+' / 5'),h('small',null,'Всего оценок · '+r.count)),
      r.count>0&&h('div',{className:'rateLine'},...[5,4,3,2,1].map(n=>h('span',{key:n},n+' ★ × '+r.counts[n-1]))),
      r.comments.length?h('details',{open:true},h('summary',null,'Последние комментарии (до 100)'),
        ...r.comments.map((x,i)=>h('article',{key:i},h('span',null,'★'.repeat(x.stars)),
          h('small',null,new Date(x.ts).toLocaleString()+' · v'+x.version),
          h('p',{dir:'auto','data-i18n-skip':''},h(Comment,{text:x.comment}))))):h('small',null,'За этот период комментариев нет'));
  }
  render(){const d=this.state.d,t=d?.total||{};const kpi=[['users','Пользователей'],['starts','Запусков'],['renders','Рендеров'],['done','Успешно'],['partial','Частично'],['failed','С ошибкой'],['clipsOk','Клипов записано'],['clipsFailed','Клипов с ошибкой']];
    const table=(rows,cols)=>h('table',{className:'admTable'},h('thead',null,h('tr',null,...cols.map(c=>h('th',{key:c[0]},c[1])))),h('tbody',null,...(rows||[]).map((r,i)=>h('tr',{key:i},...cols.map(c=>h('td',{key:c[0]},String(r[c[0]]??'—')))))));
    return h('div',{className:'section'},h('div',{className:'sectionHead'},h('div',null,h('h1',null,'Админ-панель'),h('small',null,'Статистика всех установок FragFrame (анонимно)')),h('div',{className:'spacer'}),
        ...[1,3,7,30,90].map(n=>h('button',{key:n,className:this.state.days===n?'primary':'',onClick:()=>this.load(n)},n===1?'Сегодня':n+' дн.')),h('button',{disabled:this.state.busy,onClick:()=>this.load()},this.state.busy?'Загрузка…':'Обновить')),
      this.state.err?h('p',{className:'orange'},this.state.err):null,
      d?h('div',null,h('div',{className:'admKpis'},...kpi.map(([k,n])=>h('div',{key:k,className:'admKpi'},h('small',null,n),h('b',null,String(t[k]??0))))),
        this.ratings(d.ratings),this.errors(),h('h3',null,'По дням'),table(d.daily,[['day','День'],['users','Пользователи'],['renders','Рендеры'],['clipsOk','Клипы'],['clipsFailed','Ошибки клипов'],['failed','Упавшие рендеры']]),
        h('h3',null,'Частые ошибки'),table(d.errors,[['n','Раз'],['stage','Этап'],['error','Ошибка'],['version','Версия']]),
        h('h3',null,'Версии'),table(d.versions,[['version','Версия'],['users','Пользователи']])):null);}}
window.FFAccount={Account,Admin};})();
