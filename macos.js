/* Mac shell. Shared window physics, release selection and language remain single-source. */
(() => {
  'use strict';
  const $ = (q, parent = document) => parent.querySelector(q);
  const all = (q, parent = document) => [...parent.querySelectorAll(q)];
  const mac = document.documentElement.dataset.platform === 'macos';
  for (const link of all('[data-platform-link]')) {
    const edition = link.dataset.platformLink;
    if (edition === document.documentElement.dataset.platform) link.setAttribute('aria-current', 'page');
    const url = new URL(location.href);
    url.searchParams.set('platform', edition); url.hash = ''; link.href = url.href;
  }
  if (!mac) {
    all('[data-mac-coming-soon]').forEach(el => el.remove());
    return;
  }
  const {t} = DesktopSnowI18n;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const parts = $('#mac-shell').content.cloneNode(true);
  const take = q => $(q, parts);
  const menu = take('.mac-menubar'), dock = $('.task-center'), scene = $('#demo');
  const win = $('#window'), finder = $('#task'), snow = $('#start');
  const settings = $('#task-personalization'), personal = $('#personalization');
  scene.prepend(menu); menu.append($('.tray')); $('.bar').append(personal);
  win.append(take('.finder-sidebar'), take('.finder-status')); personal.append(take('.wall-options'));
  // The shared search shortcut belongs only to the Windows taskbar.
  $('#search').remove();
  $('.gallery').replaceWith(take('.mac-guide')); $('#watch-demo').remove(); $('.story dl').remove();
  $('.story li:nth-child(1)').dataset.i18n = 'mac.feature.dock';
  $('.story li:nth-child(2)').dataset.i18n = 'mac.feature.windows';
  $('.story li:nth-child(3)').dataset.i18n = 'mac.feature.settings';
  // Availability is explicit throughout Finder, menus and FAQ. Do not leave
  // the Windows download controls or an old Mac prerelease in the active UI.
  all('[data-release-exe],[data-release-zip],[data-release-meta],[data-release-index]').forEach(el => el.remove());
  // Enable only after the exact arm64 asset is downloadable from the stable release.
  const macReleasePublished = true;
  const macAsset = 'https://github.com/pusdy40k1337/desktop-snow/releases/download/v1.4.0/DesktopSnow-1.4.0-macOS-arm64-r2.zip';
  const onMobile = document.documentElement.dataset.device === 'mobile';
  if (macReleasePublished) {
    for (const button of all('[data-mac-coming-soon]')) {
      const label = $('span', button) || button;
      if (onMobile) {
        label.dataset.i18n = 'mac.desktopOnly';
        continue;
      }
      const link = document.createElement('a');
      link.href = macAsset;
      link.className = button.className;
      link.setAttribute('data-mac-release', '');
      label.dataset.i18n = 'mac.downloadArm';
      if (label === button) link.dataset.i18n = label.dataset.i18n;
      else link.replaceChildren(...button.childNodes);
      button.replaceWith(link);
    }
  }
  const guide = document.createElement('a');
  guide.href = 'install-mac/en.html';
  guide.dataset.macInstallGuide = '';
  guide.dataset.i18n = 'mac.installGuide';
  $('.download').append(guide);
  $('#smartscreen a').remove();
  for (const link of all('[data-release-verify]')) {
    link.removeAttribute('data-release-verify');
    link.href = 'https://github.com/pusdy40k1337/desktop-snow';
    link.dataset.i18n = 'faq.source';
  }
  $('#grip span').textContent = 'Finder'; $('#grip').tabIndex = -1;
  $('#grip use').setAttribute('href','#folder');
  $('footer small').textContent = 'Desktop Snow · macOS';
  for(const icon of all('.faq-toggle')){
    const [line,stem]=icon.querySelectorAll('path');line.setAttribute('d','m9 5 7 7-7 7');stem?.remove();
  }
  const topSnow = document.createElement('button');
  topSnow.id = 'menu-snow'; topSnow.type = 'button'; topSnow.className='menu-status-app';
  topSnow.innerHTML = '<svg class="i" aria-hidden="true"><use href="#flake"/></svg><span>Desktop Snow</span>';
  topSnow.setAttribute('aria-controls','mac-snow-panel'); topSnow.setAttribute('aria-expanded','false');
  $('.tray').prepend(topSnow);
  $('#snow-tray').classList.add('unused-tray');
  const pop = document.createElement('section');
  pop.id='mac-snow-panel'; pop.hidden=true; pop.inert=true;
  pop.setAttribute('role','dialog'); pop.setAttribute('aria-labelledby','snow-panel-heading');
  pop.innerHTML='<div class="snow-panel-title"><img src="assets/dock/snow.svg" width="35" height="35" alt=""><div><h2 id="snow-panel-heading">Desktop Snow</h2><p data-i18n="mac.webControls">Desktop demo</p></div><button type="button" class="pop-close" data-i18n-aria-label="demo.close"><svg class="i" aria-hidden="true"><use href="#exit"/></svg></button></div>';
  pop.append($('#snow-toggle'), $('#intensity'));
  const shake=document.createElement('button'); shake.type='button'; shake.className='panel-shake';
  shake.innerHTML='<svg class="i" aria-hidden="true"><use href="#flake"/></svg><span data-i18n="demo.shake">Shake the window</span>';
  pop.append(shake); scene.append(pop);
  snow.setAttribute('aria-controls',pop.id); snow.setAttribute('aria-haspopup','dialog');

  // A click on the icon does not move or stretch the Dock's snow-bearing glass.
  dock.prepend(finder);
  const apps=[
    [finder,'finder','Finder'],[snow,'snow','Desktop Snow'],
    [$('.bar .more'),'safari','Safari'],[settings,'settings','mac.settings']
  ];
  const tooltip=document.createElement('span');
  tooltip.className='dock-tip'; tooltip.setAttribute('aria-hidden','true'); dock.append(tooltip);
  for(const [el,app,key] of apps){
    el.dataset.dockApp=app;
    const img=document.createElement('img');
    img.src='assets/dock/'+app+'.svg'; img.className='dock-art'; img.alt=''; img.draggable=false;
    img.width=img.height=64; el.replaceChildren(img);
    el.removeAttribute('data-i18n-title');el.removeAttribute('title');
    el.setAttribute('aria-label',t(key));
    if(app!=='finder')el.removeAttribute('data-i18n-aria-label');
  }
  const divider=document.createElement('i');divider.className='dock-divider';divider.setAttribute('aria-hidden','true');
  settings.before(divider);
  const beforeDivider=divider.previousElementSibling;
  let target=null,frame=0,last=0,centres=[],widths=[],sizes=apps.map(()=>1),box=null;
  let lastX=NaN,lastScale=1,tipIndex=-1;
  function measure(){
    box=dock.getBoundingClientRect();
    widths=apps.map(([el])=>el.offsetWidth);
    centres=apps.map(([el],i)=>box.left+dock.clientLeft+el.offsetLeft+widths[i]/2);
  }
  function hint(i){
    tipIndex=i;tooltip.toggleAttribute('data-visible',i>=0);
    if(i>=0)tooltip.textContent=t(apps[i][2]);
  }
  function render(now){
    frame=0;
    const dt=Math.min(50,Math.max(1,now-(last||now-16.67)));last=now;
    const k=reduced.matches?1:1-Math.exp(-dt/44);
    let moving=false;
    sizes=sizes.map((s,i)=>{
      const d=target===null?Infinity:target-centres[i];
      const want=1+(reduced.matches?0:.52*Math.exp(-d*d/(2*42*42)));
      let n=s+(want-s)*k;
      if(Math.abs(want-n)<.001)n=want;else moving=true;
      return n;
    });
    // Centre the gained widths as a set. The lower baseline and panel stay fixed.
    let dx=-sizes.reduce((sum,s,i)=>sum+widths[i]*(s-1),0)/2;
    for(let i=0;i<apps.length;i++){
      const extra=widths[i]*(sizes[i]-1),shift=dx+extra/2;
      apps[i][0].style.transform='translateX('+shift.toFixed(2)+'px) scale('+sizes[i].toFixed(4)+')';
      if(apps[i][0]===beforeDivider)divider.style.translate=(dx+extra).toFixed(2)+'px 0';
      if(i===tipIndex){
        tooltip.style.left=(centres[i]-box.left+shift)+'px';
        tooltip.style.bottom=(dock.clientHeight-5+extra)+'px';
      }
      dx+=extra;
    }
    const peak=Math.max(...sizes);
    if(target!==null&&!reduced.matches&&peak>1.03&&(!Number.isFinite(lastX)||Math.abs(target-lastX)>2||Math.abs(peak-lastScale)>.015)){
      const x=Math.min(centres.at(-1),Math.max(centres[0],target));
      window.dispatchEvent(new CustomEvent('desktop-snow:dock-motion',{detail:{x,scale:peak}}));lastX=target;lastScale=peak;
    }
    if(moving)frame=requestAnimationFrame(render);else last=0;
  }
  function aim(x){target=x;if(!frame&&!document.hidden)frame=requestAnimationFrame(render)}
  new ResizeObserver(()=>{measure();aim(null)}).observe(dock);
  addEventListener('resize',measure);
  dock.addEventListener('pointerenter',measure);
  dock.addEventListener('pointermove',e=>{
    if(e.pointerType!=='mouse')return;
    if(!box)measure();
    const item=e.target.closest('[data-dock-app]'),index=apps.findIndex(([el])=>el===item);
    hint(index);aim(e.clientX);
  });
  dock.addEventListener('pointerleave',()=>{hint(-1);aim(null)});
  dock.addEventListener('focusin',e=>{
    const i=apps.findIndex(([el])=>el===e.target);
    if(i>=0&&e.target.matches(':focus-visible')){measure();hint(i);aim(centres[i])}
  });
  dock.addEventListener('focusout',()=>{hint(-1);aim(null)});
  document.addEventListener('visibilitychange',()=>{if(document.hidden){cancelAnimationFrame(frame);frame=0;last=0;hint(-1);target=null}else aim(null)});
  reduced.addEventListener('change',()=>aim(null));
  for(const [el] of apps)el.addEventListener('click',()=>{
    hint(-1);
    if(reduced.matches)return;
    const art=$('.dock-art',el);art.getAnimations().forEach(a=>a.cancel());
    art.animate([{transform:'translateY(0)'},{transform:'translateY(-12px)',offset:.37},{transform:'translateY(0)',offset:.72},{transform:'translateY(-2px)',offset:.84},{transform:'translateY(0)'}],{duration:400,easing:'ease-in-out'});
    const b=el.getBoundingClientRect();window.dispatchEvent(new CustomEvent('desktop-snow:dock-motion',{detail:{x:b.x+b.width/2,scale:1.3}}));
  });

  // Settings supplies three native radio inputs; decode the replacement before
  // covering the current opaque frame. An interrupted crossfade is also covered.
  const wallpapers=all('input[name=wallpaper]',personal),wallIds=wallpapers.map(r=>r.value);
  const walls=document.createElement('div');walls.className='mac-walls';walls.setAttribute('aria-hidden','true');
  $('.win-wall').replaceWith(walls);
  let generation=0,visibleWall=null;
  function wallpaper(id,save=false){
    if(!wallIds.includes(id))id=wallIds[0];
    const version=++generation,img=new Image(),picture=document.createElement('picture');
    wallpapers.forEach(r=>r.checked=r.value===id);
    img.alt='';img.className='mac-wall';img.decoding='async';img.fetchPriority='high';
    const portrait=document.createElement('source');portrait.media='(max-width: 620px) and (orientation: portrait)';portrait.srcset='assets/wallpapers/'+id+'-portrait.webp';picture.append(portrait,img);
    img.sizes='100vw';
    img.srcset='assets/wallpapers/'+id+'-small.webp 1152w, assets/wallpapers/'+id+'.webp 1672w';
    img.src='assets/wallpapers/'+id+'.webp';
    const reveal=()=>{
      if(version!==generation||!img.naturalWidth)return;
      const old=visibleWall;visibleWall=picture;walls.append(picture);walls.dataset.wallpaper=id;
      personal.style.setProperty('--mac-wall-thumb','url(assets/wallpapers/'+id+'-thumb.webp)');
      if(save)try{localStorage.setItem('desktop_snow_mac_wall',id)}catch(_){}
      if(!old||reduced.matches){walls.replaceChildren(picture);return}
      const a=img.animate([{opacity:0},{opacity:1}],{duration:560,easing:'ease-in-out'});
      a.onfinish=()=>{if(picture===visibleWall){walls.replaceChildren(picture)}else if(!img.isConnected){a.cancel()}};
    };
    const fail=()=>{
      if(version!==generation)return;
      if(!visibleWall&&id!==wallIds[0]){wallpaper(wallIds[0]);return}
      const shown=walls.dataset.wallpaper||wallIds[0];wallpapers.forEach(r=>r.checked=r.value===shown);
    };
    if(img.decode)img.decode().then(reveal,fail);else{img.onload=reveal;img.onerror=fail}
  }
  let initialWall=wallIds[0];try{initialWall=localStorage.getItem('desktop_snow_mac_wall')||initialWall}catch(_){}
  wallpaper(initialWall);wallpapers.forEach(r=>r.addEventListener('change',()=>{if(r.checked)wallpaper(r.value,true)}));

  let snowOpener=snow,snowAnim=null,snowOpen=false;
  function showSnow(from,open=!snowOpen,restore=false){
    const prev=snowAnim?getComputedStyle(pop):null;
    const start=prev?{opacity:prev.opacity,transform:prev.transform}:null;
    snowAnim?.cancel();snowAnim=null;snowOpen=open;
    if(open){
      snowOpener=from;pop.hidden=false;pop.inert=false;
      pop.dataset.anchor=from===topSnow?'menu':'dock';
      pop.querySelector('#snow-toggle').focus({preventScroll:true});
    }else{pop.inert=true;if(restore)snowOpener.focus({preventScroll:true})}
    for(const el of [snow,topSnow])el.setAttribute('aria-expanded',String(open));
    const down=pop.dataset.anchor==='menu'?-7:9;
    const slight={opacity:0,transform:'translateY('+down+'px) scale(.974)'},end={opacity:1,transform:'none'};
    const settle=()=>{snowAnim=null;if(!open)pop.hidden=true};
    if(reduced.matches){settle();return}
    snowAnim=pop.animate(open?[start||slight,end]:[start||end,slight],{duration:open?205:145,easing:'cubic-bezier(.2,.74,.22,1)'});
    snowAnim.onfinish=settle;
  }
  snow.addEventListener('click',()=>showSnow(snow));
  topSnow.addEventListener('click',()=>showSnow(topSnow));
  $('.pop-close',pop).addEventListener('click',()=>showSnow(null,false,true));
  function showFinder(){if(finder.getAttribute('aria-expanded')==='false')finder.click();$('#grip').focus({preventScroll:true})}
  shake.addEventListener('click',()=>{showSnow(null,false,true);showFinder();$('#inline-shake').click()});
  $('.sidebar-current').addEventListener('click',e=>{e.preventDefault();showFinder()});
  $('#finder-open').addEventListener('click',showFinder);

  const mainAction=(id)=>{
    if(id==='finder'){scene.scrollIntoView({block:'start'});showFinder()}
    else if(id==='appearance')document.dispatchEvent(new CustomEvent('desktop-snow:personalize',{detail:settings}));
    else if(id==='snow')showSnow(snow,true);
  };
  const menus=all('details',menu).filter(m=>m.id!=='snow-tray');
  for(const m of menus){
    m.addEventListener('toggle',()=>{if(m.open)menus.filter(other=>m!==other).forEach(other=>other.open=false)});
    for(const target of all('.mac-menu a[href],.mac-menu button:not([disabled])',m))target.addEventListener('click',()=>{
      m.open=false;if(target.dataset.macAction)mainAction(target.dataset.macAction);
    });
    m.addEventListener('keydown',e=>{
      if(!['ArrowDown','ArrowUp'].includes(e.key))return;
      const commands=all('.mac-menu button:not([disabled]),.mac-menu a[href]',m);if(!commands.length)return;
      e.preventDefault();m.open=true;const cur=commands.indexOf(document.activeElement);
      commands[cur<0?(e.key==='ArrowDown'?0:commands.length-1):(cur+(e.key==='ArrowDown'?1:-1)+commands.length)%commands.length].focus();
    });
  }
  document.addEventListener('pointerdown',e=>{
    menus.forEach(m=>{if(m.open&&!m.contains(e.target))m.open=false});
    if(snowOpen&&![pop,snow,topSnow].some(el=>el.contains(e.target)))showSnow(null,false);
  });
  document.addEventListener('focusin',e=>{if(snowOpen&&![pop,snow,topSnow].some(el=>el.contains(e.target)))showSnow(null,false)});
  document.addEventListener('keydown',e=>{
    if(e.key!=='Escape')return;
    menus.forEach(m=>{if(m.open){m.open=false;$('summary',m).focus()}});
    if(snowOpen){e.preventDefault();showSnow(null,false,true)}
  });
  const localize=()=>{
    apps.forEach(([el,app,key])=>{if(app!=='finder')el.setAttribute('aria-label',t(key))});
    if(tipIndex>=0)hint(tipIndex);
  };
  new MutationObserver(localize).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
})();
