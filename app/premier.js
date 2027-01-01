'use strict';
window.FFPremier=class Premier extends React.Component {
  state={files:null,error:''};
  componentDidMount(){
    this.refresh();
    this.timer=setInterval(()=>this.refresh(),5000);
  }
  componentWillUnmount(){clearInterval(this.timer);this.closed=true;}
  refresh=async()=>{
    try{const files=await window.ff.premier.list();if(!this.closed)this.setState({files,error:''});}
    catch(e){if(!this.closed)this.setState({error:e.message});}
  };
  render(){
    const h=React.createElement,{app}=this.props,{files,error}=this.state;
    const history=external=>app.action(()=>window.ff.premier.history(external));
    return h('div',{className:'section fcPage premierPage'},
      h('div',{className:'fcHead'},h('div',null,h('h1',null,'Premier')),
        h('div',{className:'spacer'}),h('button',{onClick:app.chooseDemo},'Выбрать файл')),
      h('div',{className:'panel matchBox'},
        h('h3',null,'История матчей Steam',window.FFHint('История матчей Steam')),
        h('p',null,'Выбери матч и нажми Download GOTV Replay.'),
        h('div',{className:'fcSearch'},h('button',{className:'primary',onClick:()=>history(false)},'История Premier'),
          h('button',{onClick:()=>history(true)},'В браузере ↗')),
        h('small',null,'Файлы из «Загрузок» появятся ниже.')),
      h('div',{className:'panel'},
        h('div',{className:'panelHead'},h('h3',null,'Повторы на компьютере',window.FFHint('Повторы на компьютере')),h('div',{className:'spacer'}),h('button',{onClick:this.refresh},'Обновить')),
        error?h('p',{className:'error'},error):null,
        !files?.length?h('div',{className:'empty'},h('h2',null,files?'Здесь появятся повторы':'Поиск файлов…'),
          h('p',null,'Проверяем папку replays в CS2 и «Загрузки» Windows.')):null,
        ...(files||[]).map(row=>h('div',{className:'matchRow',key:row.file},
          h('span',{className:'tag'},row.label),
          h('b',{title:row.name},row.name),
          h('small',null,new Date(row.time).toLocaleDateString(window.FFI18n.locale)+' · '+(row.bytes/1048576).toFixed(1)+' МБ'),
          h('button',{disabled:app.state.busy,onClick:()=>app.action(()=>app.import([row.file]))},'Импортировать')))));
  }
};
