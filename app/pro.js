// Экран FragFrame Pro: статус лицензии, лимиты Free, покупка через lava.top и активация ключа
(function(){const h=React.createElement;
const PLANS=[['day','1 день','Попробовать Pro на один вечер'],['week','7 дней','Неделя без ограничений'],['month','30 дней','Выгоднее всего для постоянной работы']];
const fmt=t=>new Date(t).toLocaleString(window.FFI18n.locale,{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'});
class Page extends React.Component{constructor(p){super(p);this.state={st:null,key:'',email:'',plan:'month',busy:'',msg:'',err:'',waiting:false};}
  componentDidMount(){this.load();}componentWillUnmount(){clearInterval(this.t);}
  async load(){try{const st=await window.ff.license.status();this.setState({st});if(st.pending&&!st.pro)this.startPoll();}catch(e){this.setState({err:e.message});}}
  run=async(label,fn)=>{this.setState({busy:label,err:'',msg:''});try{await fn();}catch(e){this.setState({err:e.message});}finally{this.setState({busy:''});}};
  activate=()=>this.run('activate',async()=>{await window.ff.license.activate(this.state.key);this.setState({key:'',msg:'Ключ активирован'});await this.load();});
  buy=()=>this.run('buy',async()=>{await window.ff.license.buy(this.state.plan,this.state.email);this.setState({msg:'Страница оплаты открыта в браузере. После оплаты ключ активируется здесь автоматически и придёт вам на почту.'});this.startPoll();});
  startPoll(){clearInterval(this.t);this.setState({waiting:true});let n=0;this.t=setInterval(async()=>{if(++n>180){clearInterval(this.t);this.setState({waiting:false});return;}
    try{const r=await window.ff.license.poll();if(r.status==='paid'){clearInterval(this.t);this.setState({waiting:false,msg:'Оплата получена — Pro активирован'});this.load();}else if(r.status==='none'){clearInterval(this.t);this.setState({waiting:false});}}catch{}},10000);}
  copy=async()=>{try{await window.ff.copyId('device');this.setState({msg:'ID компьютера скопирован'});}catch(e){this.setState({msg:e.message});}};
  render(){const {st,busy,err,msg}=this.state;if(!st)return h('div',{className:'proPage'},err?h('div',{className:'proErr'},err):'Загрузка…');const F=st.free;
    return h('div',{className:'proPage'},
      h('div',{className:'proHead'},h('h2',null,'FragFrame ',h('b',null,'Pro')),
        st.promo?h('div',{className:'proBadge on'},'✓ Бесплатный период — все функции Pro открыты'):st.pro?h('div',{className:'proBadge on'},'✓ '+st.planName+' · до '+fmt(st.exp)):h('div',{className:'proBadge'},st.expired?'Срок Pro истёк — работает Free':'Сейчас: Free')),
      h('div',{className:'proCompare'},
        h('div',{className:'proCol'},h('h4',null,'Free'),h('ul',null,h('li',null,'До '+F.maxW+'×'+F.maxH+', '+F.fps+' FPS'),h('li',null,'Водяной знак на видео'),h('li',null,F.rendersPerDay+' рендеров в день (сегодня: '+st.usage.renders+')'),h('li',null,'Фрагмент до '+F.maxClipSec+' секунд'),h('li',null,'Без Motion Blur, неба, ReShade-эффектов и скинов'),h('li',null,'Анализ демок, радар, просмотр, FACEIT — без ограничений'))),
        h('div',{className:'proCol pro'},h('h4',null,'Pro'),h('ul',null,h('li',null,'Все разрешения, включая 1920×1440, 60/120 FPS'),h('li',null,'Motion Blur (захват до 900 FPS)'),h('li',null,'Небо, погода, туман, DOF, скины, POV HUD'),h('li',null,'Без водяного знака'),h('li',null,'Без лимитов рендера и длины')))),
      h('h3',null,'Купить'),
      h('div',{className:'proPlans'},...PLANS.map(([k,t,d])=>h('button',{key:k,className:'proPlan'+(this.state.plan===k?' active':''),onClick:()=>this.setState({plan:k})},h('b',null,t),h('small',null,d)))),
      h('div',{className:'proRow'},h('input',{type:'email',placeholder:'Почта для чека и ключа',value:this.state.email,maxLength:254,onChange:e=>this.setState({email:e.target.value})}),
        h('button',{className:'primary',disabled:!st.serverReady||!!busy||!/^\S+@\S+\.\S+$/.test(this.state.email),title:st.serverReady?'':'Сервер ключей ещё не развёрнут',onClick:this.buy},busy==='buy'?'Создаём счёт…':'Оплатить через lava.top')),
      st.serverReady?null:h('div',{className:'proWait'},h('span',{className:'ffsTag'},'не подключено'),' Онлайн-оплата появится после развёртывания сервера ключей. Сейчас ключ выдаётся вручную по ID компьютера.'),
      this.state.waiting?h('div',{className:'proWait'},'Ждём подтверждения оплаты… (проверяем каждые 10 секунд)'):null,
      h('p',{className:'proNote'},'Если Pro уже активен, новый ключ продлевает срок. Оплата проходит на сайте lava.top; приложение не видит данные карты.'),
      h('h3',null,'У меня есть ключ'),
      h('div',{className:'proRow'},h('input',{placeholder:'FF1.…',value:this.state.key,onChange:e=>this.setState({key:e.target.value.trim()})}),h('button',{disabled:!!busy||!this.state.key,onClick:this.activate},'Активировать')),
      h('div',{className:'proDevice'},'ID компьютера: ',h('code',null,st.device),h('button',{className:'ghost',onClick:this.copy},'Копировать'),h('small',null,' — ключ работает только на этом ПК. Для переноса напиши в поддержку.')),
      st.pro&&!st.promo?h('button',{className:'ghost',onClick:()=>this.run('d',async()=>{await window.ff.license.deactivate();await this.load();})},'Удалить ключ с этого ПК'):null,
      err?h('div',{className:'proErr'},err):null,msg?h('div',{className:'proMsg'},msg):null);}}
window.FFPro={Page};})();
