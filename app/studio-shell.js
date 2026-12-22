'use strict';
window.FFShell = (() => {
  const h = React.createElement;
  function Lights() {
    return h('div', {className:'lights', role:'group', 'aria-label':'Управление окном'},
      ...[
        ['close','Закрыть','M3 3l6 6M3 9l6-6'],
        ['minimize','Свернуть','M2 6h8'],
        ['zoom','Развернуть или восстановить','M2 7V2h5zM10 5v5H5z']
      ].map(([action,title,d])=>h('button',{key:action,type:'button',title,'aria-label':title,
          onClick:()=>window.ff.windowAction(action)},
        h('svg',{viewBox:'0 0 12 12','aria-hidden':true},h('path',{d})))));
  }
  function Dock({studio,icons}) {
    const {page,account,queue}=studio.state;
    const items=[
      ['demo','Демки'],['premier','Premier'],['faceit','FACEIT'],['queue','Очередь'],
      ['settings','Настройки'],['pro','FragFrame Pro','Pro'],['info','О программе','Справка']
    ];
    if(account?.user?.admin)items.push(['admin','Админ-панель','Админ']);
    const pending=queue.filter(j=>['waiting','running'].includes(j.status)).length;
    return h('nav',{className:'rail','aria-label':'Разделы'},
      h('span',{className:'lens','aria-hidden':true,
        style:{transform:'translateX('+Math.max(0,items.findIndex(i=>i[0]===page))*100+'%)'}}),
      ...items.map(([id,title,caption])=>h('button',{key:id,title,'aria-label':title,
          className:page===id?'active':'','aria-current':page===id?'page':undefined,
          onClick:()=>studio.setState({page:id,error:'',message:''})},
        h('svg',{viewBox:'0 0 24 24','aria-hidden':true},h('path',{d:icons[id]})),
        h('span',null,caption||title),
        id==='queue'&&pending?h('b',{className:'dockCount'},pending):null)));
  }
  function Start({studio}) {
    const {busy}=studio.state;
    return h('section',{className:'library welcome','aria-label':'Новый проект'},
      h('div',{className:'welcomeSheet'},
        h('img',{className:'appIcon',src:'brand/mark.png',alt:''}),
        h('h1',null,'FragFrame'),
        h('button',{className:'primary startAction',disabled:busy,onClick:studio.chooseDemo},
          h('svg',{viewBox:'0 0 24 24',width:18,height:18,fill:'none',stroke:'currentColor',strokeWidth:1.75,strokeLinejoin:'round'},
            h('path',{d:'M3 19V5h7l2 3h9v3M3 19l3-8h16l-3 8H3Z'})),
          busy?'Анализ матча…':'Открыть демку'),
        h('small',{title:'DEM, BZ2, ZST, GZ'},'или перетяни файл сюда')));
  }
  return {Lights,Dock,Start};
})();
