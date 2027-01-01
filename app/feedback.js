'use strict';
(()=>{
  const h=React.createElement;
  const empty=()=>({id:'',stars:0,hover:0,comment:'',busy:false,error:false,thanks:false});
  class Feedback extends React.Component {
    constructor(p){super(p);this.state=empty();}
    componentDidMount(){
      this.off=window.ff?.feedback?.on(id=>{
        if(this.state.id&&!this.state.thanks){
          // Keep the draft in progress. Coalesce waiting offers from a long queue.
          if(this.state.id!==id)this.next=id;
          return;
        }
        clearTimeout(this.timer);
        this.setState({...empty(),id});
      });
    }
    componentWillUnmount(){this.off?.();clearTimeout(this.timer);this.disposed=true;}
    close=()=>{
      if(this.state.busy)return;
      clearTimeout(this.timer);
      const id=this.next||'';
      this.next='';
      this.setState({...empty(),id});
    };
    submit=async e=>{
      e.preventDefault();
      const {id,stars,comment,busy}=this.state;
      if(!stars||busy)return;
      this.setState({busy:true,error:false});
      let ok=false;
      try{ok=await window.ff.feedback.send({id,stars,comment});}catch{}
      if(this.disposed||this.state.id!==id)return;
      this.setState({busy:false,error:!ok,thanks:ok});
      if(ok)this.timer=setTimeout(this.close,2200);
    };
    render(){
      const {id,stars,hover,comment,busy,thanks,error}=this.state;
      if(!id)return null;
      const score=hover||stars;
      const labels=['Выбери оценку','Очень плохо','Плохо','Нормально','Хорошо','Отлично'];
      return h('form',{className:'ffRating',onSubmit:this.submit,'aria-label':'Оценка записи',
        onKeyDown:e=>{e.stopPropagation();if(e.key==='Escape')this.close();}},
        h('button',{className:'ffDismiss',type:'button',disabled:busy,'aria-label':'Закрыть',onClick:this.close},'×'),
        thanks?h('strong',{role:'status'},'Спасибо за отзыв!'):h(React.Fragment,null,
          h('small',{className:'ffReady',role:'status'},'✓  Запись готова'),
          h('strong',null,'Как справился FragFrame?'),
          h('div',{className:'ffStars',role:'group','aria-label':'Оценка записи',onMouseLeave:()=>this.setState({hover:0})},
            ...[1,2,3,4,5].map(n=>h('button',{key:n,className:score>=n?'lit':'',type:'button',disabled:busy,
              'aria-label':n+' / 5 · '+window.FFI18n.t(labels[n]),'aria-pressed':stars===n,
              onMouseEnter:()=>this.setState({hover:n}),onClick:()=>this.setState({stars:n,hover:0})},'★')),
            h('small',null,labels[score])),
          h('input',{type:'text',maxLength:300,value:comment,disabled:busy,autoComplete:'off',
            placeholder:'Что улучшить? Необязательно','aria-label':'Что улучшить?',onChange:e=>this.setState({comment:e.target.value})}),
          error&&h('small',{role:'alert'},'Не удалось отправить. Проверь интернет и повтори.'),
          h('div',{className:'ffSubmit'},h('small',null,'Без имени и видео'),h('button',{className:'primary',disabled:busy||!stars,type:'submit'},busy?'Отправляем…':'Отправить'))));
    }
  }
  const host=document.createElement('div');
  host.id='ffReviews';
  document.body.appendChild(host);
  ReactDOM.render(h(Feedback),host);
})();
