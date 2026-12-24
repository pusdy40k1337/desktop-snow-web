/* Choose the initial palette before first paint, then bind native settings controls. */
(() => {
  'use strict';
  const root=document.documentElement, system=matchMedia('(prefers-color-scheme: dark)');
  const key='desktop_snow_theme';
  const mode=value=>['system','light','dark'].includes(value)?value:'system';
  let choice='system', inputs=[];
  try{choice=mode(localStorage.getItem(key))}catch(_){}
  function apply(){
    const dark=choice==='dark'||(choice==='system'&&system.matches);
    const tone=dark?'dark':'light';
    root.dataset.theme=tone;
    root.style.colorScheme=tone;
    root.style.backgroundColor=dark?'#1b1b1b':'#f8f9f7';
    const meta=document.querySelector('meta[name=theme-color]');
    if(meta)meta.content=dark?'#1f1f1f':'#1d3148';
    inputs.forEach(input=>{input.checked=input.value===choice});
  }
  apply();
  const systemChanged=()=>{if(choice==='system')apply()};
  if(system.addEventListener)system.addEventListener('change',systemChanged);
  else system.addListener(systemChanged);
  window.addEventListener('storage',event=>{
    if(event.key===key||event.key===null){choice=mode(event.newValue);apply()}
  });
  function bind(){
    const panel=document.querySelector('#personalization'), task=document.querySelector('#task-personalization');
    if(!panel||!task)return;
    const bar=task.closest('.bar');
    inputs=[...panel.querySelectorAll('input[name=appearance]')];
    inputs.forEach(input=>input.addEventListener('change',()=>{
      if(!input.checked)return;
      choice=mode(input.value);
      try{localStorage.setItem(key,choice)}catch(_){}
      apply();
    }));
    let opener=task, showing=false;
    // Don't leave a partially scrolled-away flyout focused or a detached panel on screen.
    const view='IntersectionObserver' in window?new IntersectionObserver(entries=>{
      if(entries.some(e=>e.intersectionRatio<(e.target===panel ? .92 : .12)))close();
    },{threshold:[.12,.92]}):null;
    // The bar is the containing block. Follow its real icon, even when the tray changes width.
    function position(){
      if(!showing)return;
      const icon=task.getBoundingClientRect(), rect=bar.getBoundingClientRect();
      const x=icon.left-rect.left+icon.width/2;
      panel.style.setProperty('--gear-x',x+'px');
      panel.style.setProperty('--origin-x',(x-panel.offsetLeft)+'px');
      const above=rect.top-16, below=innerHeight-rect.bottom-16;
      const flip=above<panel.scrollHeight+2 && below>above;
      panel.toggleAttribute('data-below',flip);
      panel.style.maxHeight=Math.max(60,flip?below:above)+'px';
    }
    function open(from){
      opener=from instanceof HTMLElement?from:task;
      showing=true;
      position();
      task.setAttribute('aria-expanded','true');
      panel.inert=false;
      panel.setAttribute('data-open','');
      panel.querySelector('input:checked').focus({preventScroll:true});
      view?.observe(task);view?.observe(panel);
    }
    function close(restore=false){
      if(!showing)return;
      showing=false;
      view?.disconnect();
      task.setAttribute('aria-expanded','false');
      if(restore)(opener.isConnected?opener:task).focus({preventScroll:true});
      panel.inert=true;
      panel.removeAttribute('data-open');
    }
    function outside(event){
      if(showing&&!panel.contains(event.target)&&!task.contains(event.target))close();
    }
    task.addEventListener('click',()=>showing?close(true):open(task));
    document.addEventListener('desktop-snow:personalize',event=>open(event.detail));
    panel.querySelector('#personalization-close').addEventListener('click',()=>close(true));
    document.addEventListener('pointerdown',outside);
    document.addEventListener('focusin',outside);
    document.addEventListener('keydown',event=>{
      if(showing&&event.key==='Escape'&&!event.defaultPrevented){event.preventDefault();close(true)}
    });
    window.addEventListener('resize',position);
    if('ResizeObserver' in window){
      const layout=new ResizeObserver(position);
      layout.observe(task.parentElement);
      layout.observe(document.querySelector('.tray'));
    }
    apply();task.hidden=false;panel.hidden=false;
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',bind,{once:true});
  else bind();
})();
