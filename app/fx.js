'use strict';
// Волна от точки нажатия на основных кнопках (как .lm-ripple на сайте LootyMart). Только визуальный эффект.
document.addEventListener('pointerdown',e=>{
  const b=e.target.closest&&e.target.closest('button.primary');
  if(!b||b.disabled||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  const r=b.getBoundingClientRect(),s=document.createElement('span');
  s.className='ripple';s.style.left=(e.clientX-r.left)+'px';s.style.top=(e.clientY-r.top)+'px';
  b.appendChild(s);s.addEventListener('animationend',()=>s.remove(),{once:true});
});
