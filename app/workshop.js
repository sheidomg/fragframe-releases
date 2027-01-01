'use strict';
// Выбор карты из Мастерской Steam для записи. Значение: '<карта демки>:<id>/<карта>'
(()=>{
const h=React.createElement;
const words=s=>String(s).toLowerCase().replace(/[^a-z0-9а-яё]+/g,'');
class Picker extends React.Component{constructor(p){super(p);this.state={maps:null,error:''};}
  componentDidMount(){this.load();}
  load=()=>window.ff.workshopMaps().then(maps=>this.setState({maps,error:''}),e=>this.setState({maps:[],error:e.message}));
  render(){const {map,value,onChange}=this.props,{maps,error}=this.state;
    const own=value.startsWith(map+':')?value.slice(map.length+1):'';
    const base=words(map.replace(/^[a-z]+_/,''));
    const near=m=>base&&(words(m.map)+words(m.title)).includes(base);
    const list=maps||[],option=m=>h('option',{key:m.key,value:m.key,disabled:m.empty},m.title.slice(0,70)+(m.empty?' · пустая, без карты':''));
    const like=list.filter(near),rest=list.filter(m=>!near(m));
    return h('div',{className:'field wsField'},h('label',{title:'Подпишись на переделку этой же карты в Мастерской Steam и дождись загрузки. Файлы игры и демка не меняются.'},'Карта из Мастерской',window.FFHint('Карта из Мастерской')),
      h('select',{value:own,onFocus:this.load,onChange:e=>onChange(e.target.value?map+':'+e.target.value:'')},
        h('option',{value:''},maps?'Обычная карта из демки':'Поиск карт…'),
        own&&maps&&!list.some(m=>m.key===own)?h('option',{value:own},'Не найдена: '+own.split('/')[1]):null,
        like.length?h('optgroup',{label:'Похожие на '+map},...like.map(option)):null,
        rest.length?h('optgroup',{label:'Другие карты'},...rest.map(option)):null),
      error?h('small',null,error):own&&!like.some(m=>m.key===own)&&maps?h('small',null,'Подойдёт только переделка '+map+': на другой карте игроки окажутся в стенах'):null);}}
window.FFWorkshop={Picker};
})();
