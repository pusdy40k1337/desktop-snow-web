/* WindowDesk 11: window controls and hitless drag handoff. */
(() => {
 'use strict';
 const $ = q => document.querySelector(q);
 const { t } = DesktopSnowI18n;
 const scene=$('#demo'), desktop=$('#desktop'), panel=$('#float'), win=$('#window');
 const grip=$('#grip'), shake=$('#shake-demo'), status=$('#demo-status');
 const task=$('#task'), minimize=$('#minimize'), center=$('#center'), intro=$('#intro');
 const mac=document.documentElement.dataset.platform==='macos';
 const dockGap=mac?100:36;
 const reduced=matchMedia('(prefers-reduced-motion: reduce)');
 const controls=['.controls','#shake-demo','.demo-actions','.locale','#task','.clock','.switch','#expand','#start','#search','#snow-tray'];
 const clamp=(n,min,max)=>Math.max(min,Math.min(n,max));
 let x=0,y=0,gesture=null,gestureTimer=0,previousMinute=-1;
 const snow=createDeskSnow({desktop,panel,win,clock});
 function label(node,key) {
   node.dataset.i18n=key; node.textContent=t(key);
 }
 function accessible(node,key) {
   for(const a of (mac&&node===task?['aria-label']:['aria-label','title'])) {
     node.setAttribute('data-i18n-'+a,key);node.setAttribute(a,t(key));
   }
 }
 function phase(n) {
   scene.dataset.phase=n;label(status,'demo.phase'+n);
 }
 function reset() {
   clearTimeout(gestureTimer);
   const offset=snow.stopShake()||0;snow.endDrag();
   phase(0);return offset;
 }
 function flurry(power=1,dir=1,manual=false) {
   const offset=reset();
   snow.shed(power,dir,!manual,offset);
   phase(reduced.matches?2:1);
   gestureTimer=setTimeout(()=>phase(2),1000);
 }
 function position(dx,dy){
   x=dx;y=dy;snow.move(dx,dy);
 }
 function keepVisible(){
   if(panel.hidden||panel.dataset.transitioning)return;
   const a=panel.getBoundingClientRect(), d=desktop.getBoundingClientRect();
   const safe=Math.max(0,Math.min(12,(d.width-a.width)/2));
   const top=Math.min(Math.max(116,Math.round(a.width*.24)),Math.max(0,d.height-a.height-dockGap));
   position(x+clamp(a.left-d.left,safe,d.width-a.width-safe)-(a.left-d.left),y+clamp(a.top-d.top,top,d.height-a.height-dockGap)-(a.top-d.top));
 }
 function compact(state){
   panel.classList.toggle('compact',state);intro.hidden=state;
   accessible(minimize,state?'demo.restore':'demo.min');
   minimize.querySelector('path').setAttribute('d',state?'M5 5h14v14H5z':'M5 12h14');
   keepVisible();
 }
 let savedPlacement=null;
 function macTraffic(){
   if(!mac)return;
   // Two opposing diagonals instead of a Windows maximize square.
   center.querySelector('path').setAttribute('d',panel.classList.contains('centered')?'M4 4l6.8 6.8H4zM20 20l-6.8-6.8H20z':'M3.2 4h7.4l-7.4 7.4zM20.8 20h-7.4l7.4-7.4z');
   center.querySelector('path').setAttribute('fill','currentColor');
   center.querySelector('path').setAttribute('stroke','none');
 }
 function resizeWindow(state) {
   const before=mac?win.getBoundingClientRect():null;
   if(mac&&state&&!panel.classList.contains('centered'))savedPlacement={x,y};
   if(mac){stopMotion(win);delete panel.dataset.transitioning}
   reset();compact(false);panel.classList.toggle('centered',state);
   center.setAttribute('aria-pressed',String(state));accessible(center,state?'demo.restore':'demo.max');
   center.querySelector('path').setAttribute('d',state?'M5 8h11v11H5zM8 8V5h11v11h-3':'M5 5h14v14H5z');
   position(0,0);
   if(state){
     const d=desktop.getBoundingClientRect(),b=panel.getBoundingClientRect();
     position((d.width-b.width)/2-b.left+d.left,(d.height-b.height)/2-b.top+d.top+36);
   }
   if(mac&&!state&&savedPlacement){position(savedPlacement.x,savedPlacement.y);savedPlacement=null}
   keepVisible();snow.geometry();
   if(mac){
     macTraffic();
     const after=win.getBoundingClientRect();
     if(after.width&&after.height&&!reduced.matches){
       const dx=(before.left+before.width/2)-(after.left+after.width/2);
       const dy=(before.top+before.height/2)-(after.top+after.height/2);
       panel.dataset.transitioning='true';
       motion(win,[{translate:dx+'px '+dy+'px',scale:(before.width/after.width)+' '+(before.height/after.height)},{translate:'0 0',scale:'1 1'}],250,()=>{
         delete panel.dataset.transitioning;snow.geometry();
       });
     }
   }
 }
 macTraffic();
 const motions=new Map();
 function stopMotion(el){const old=motions.get(el);if(old){motions.delete(el);old.cancel()}}
 function motion(el,frames,duration,settle=()=>{},easing='cubic-bezier(.18,.8,.28,1)'){
   stopMotion(el);
   if(reduced.matches||!el.animate){settle();return;}
   const anim=el.animate(frames,{duration,easing,fill:'both'});
   motions.set(el,anim);
   anim.onfinish=()=>{if(motions.get(el)!==anim)return;stopMotion(el);settle()};
 }
 const seek=()=>({translate:getComputedStyle(win).translate,scale:getComputedStyle(win).scale,opacity:getComputedStyle(win).opacity});
 let windowOpen=true, parked=false;
 function toggle(open,minimized=false) {
   if(open===windowOpen)return;
   const reversing=motions.has(win),current=reversing?seek():null;
   const dockMotion=open?parked:minimized;
   if(!open)parked=minimized;
   stopMotion(win);const shakingOffset=reset();windowOpen=open;
   task.setAttribute('aria-expanded',String(open));accessible(task,open?'demo.taskMin':'demo.open');
   if(open){
     const wasHidden=panel.hidden;
     panel.hidden=false;panel.inert=false;intro.hidden=false;
     if(wasHidden&&!minimized){compact(false);snow.geometry()}
     $('#inline-shake').focus({preventScroll:true});
   }else{task.focus({preventScroll:true});panel.inert=true}
   const w=win.getBoundingClientRect(),icon=task.getBoundingClientRect();
   const dock={translate:(icon.left+icon.width/2-w.left-w.width/2)+'px '+(icon.top+icon.height/2-w.top-w.height/2)+'px',scale:dockMotion?String(clamp(Math.min(icon.width/w.width,icon.height/w.height),.07,.17)):'.20',opacity:0};
   const dismiss={translate:'0 11px',scale:'.965',opacity:0};
   const natural={translate:'0 0',scale:'1',opacity:1};
   const end=open?natural:minimized?dock:dismiss;
   panel.dataset.transitioning='true';
   const begin=current||(open?dock:{...natural,translate:shakingOffset+'px 0'});
   // Keep the window readable on its flight. Fade only near the dock, not throughout.
   const along=(a,b,k)=>a+(b-a)*k;
   const pose=(from,to,k,opacity)=>{
     const [ax,ay]=from.translate.split(' ').map(parseFloat),[bx,by]=to.translate.split(' ').map(parseFloat);
     return {translate:along(ax||0,bx||0,k)+'px '+along(ay||0,by||0,k)+'px',
       scale:along(from.scale==='none'?1:parseFloat(from.scale),parseFloat(to.scale),k),opacity};
   };
   const frames=dockMotion?[begin,open?{...pose(begin,end,.24,Math.max(.83,+begin.opacity)),offset:.24}:
     {...pose(begin,end,.85,Math.min(.95,+begin.opacity)),offset:.85},end]:[begin,end];
   motion(win,frames,mac?(dockMotion?(reversing?245:open?310:400):open?285:155):dockMotion?(reversing?255:315):open?220:150,()=>{
     delete panel.dataset.transitioning;panel.hidden=!open;
     if(!open)intro.hidden=true;
     snow.geometry();
   },dockMotion?'cubic-bezier(.38,.10,.52,.95)':undefined);
 }
 for(const el of [shake,$('#inline-shake'),$('.perch')])el.addEventListener('click',()=>flurry());
 grip.addEventListener('pointerdown',e=>{
   if(!e.isPrimary||e.button!==0||panel.dataset.transitioning)return;
   // Transfer the visible position to the pointer's layer when grabbed mid-kick.
   const shakingOffset=snow.stopShake()||0;
   if(shakingOffset)position(x+shakingOffset,y);
   const d=desktop.getBoundingClientRect(),b=panel.getBoundingClientRect();
   gesture={id:e.pointerId,sx:e.clientX,sy:e.clientY,ox:x,oy:y,px:x,py:y,pt:e.timeStamp,vx:0,vy:0,moved:false,
    xMin:x+d.left+8-b.left,xMax:x+d.right-8-b.right,
    yMin:y+d.top+Math.max(100,b.width*.205)-b.top,yMax:y+d.bottom-(dockGap===100?100:22)-b.bottom};
   grip.setPointerCapture(e.pointerId);
 });
 grip.addEventListener('pointermove',e=>{
   const g=gesture;if(!g||e.pointerId!==g.id)return;
   const batch=e.getCoalescedEvents?.();
   const sample=batch?.length?batch[batch.length-1]:e;
   const dx=sample.clientX-g.sx,dy=sample.clientY-g.sy;
   if(Math.hypot(dx,dy)>6)g.moved=true;
   if(g.moved&&(mac||!reduced.matches)){
     const nx=clamp(g.ox+dx,g.xMin,g.xMax),ny=clamp(g.oy+dy,g.yMin,g.yMax);
     const elapsed=sample.timeStamp-g.pt,dt=clamp(elapsed,6,92),k=1-Math.exp(-dt/38);
     const vx=1000*(nx-g.px)/dt,vy=1000*(ny-g.py)/dt;
     if(elapsed>120){g.vx=0;g.vy=0}
     g.vx+=k*(vx-g.vx);g.vy+=k*(vy-g.vy);
     if(!reduced.matches)snow.drag(g.vx,g.vy);position(nx,ny);
     g.px=nx;g.py=ny;g.pt=sample.timeStamp;
   }
 });
 grip.addEventListener('pointerup',e=>{
   const g=gesture;if(!g||g.id!==e.pointerId)return;
   gesture=null;snow.endDrag();
   if(!g.moved)flurry();
 });
 for(const event of ['pointercancel','lostpointercapture'])grip.addEventListener(event,()=>{gesture=null;snow.endDrag()});
 task.addEventListener('click',()=>toggle(!windowOpen,true));
 $('#close').addEventListener('click',()=>toggle(false));
 minimize.addEventListener('click',()=>toggle(false,true));
 center.addEventListener('click',()=>resizeWindow(!panel.classList.contains('centered')));
 $('.back').addEventListener('click',()=>toggle(true));
 document.addEventListener('visibilitychange',()=>{if(document.hidden)reset();else clock()});
 reduced.addEventListener('change',()=>{reset();if(reduced.matches)for(const anim of motions.values())anim.finish()});
 window.addEventListener('resize',()=>{
   if(!panel.hidden&&!panel.dataset.transitioning){
     if(panel.classList.contains('centered'))resizeWindow(false);
     else {position(0,0);keepVisible()}
   }
   snow.geometry();
 });
 new ResizeObserver(()=>{keepVisible();snow.geometry()}).observe(win);
 function clock(){
   const minute=Math.floor(Date.now()/60000);
   if(previousMinute===minute)return;previousMinute=minute;
   const now=new Date(),time=$('.clock');
   time.dateTime=now.toISOString();
   if (document.documentElement.dataset.platform === 'macos') {
     time.textContent=now.toLocaleTimeString(DesktopSnowI18n.locale(),{hour:'2-digit',minute:'2-digit',hour12:false});
     return;
   }
   time.textContent=now.toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'})+'\n'+now.toLocaleDateString('de-DE',{day:'2-digit',month:'2-digit',year:'numeric'});
 }
 clock();
 const start=$('#start'), search=$('#search'), menu=$('#start-menu'), query=$('#query'), locale=$('#locale'), snowTray=$('#snow-tray');
 let returnFocus=start;
 function menuFilter(){
   const term=query.value.trim().toLowerCase();
   const items=[...menu.querySelectorAll('li')];
   for(const el of items)el.hidden=!el.textContent.toLowerCase().includes(term);
   $('#no-matches').hidden=items.some(el=>!el.hidden);
 }
 let menuOpen=false;
 function showMenu(from) {
   if(menuOpen&&from===returnFocus){closeMenu(true);return;}
   const already=menuOpen;
   returnFocus=from;menuOpen=true;menu.hidden=false;menu.inert=false;
   start.setAttribute('aria-expanded',String(from===start));
   search.setAttribute('aria-expanded',String(from===search));
   locale.open=snowTray.open=false;query.value='';menuFilter();
   (from===search?query:$('#menu-open')).focus({preventScroll:true});
   if(!already)motion(menu,[{translate:'0 16px',scale:'.975',opacity:0},{translate:'0 0',scale:'1',opacity:1}],175);
 }
 function closeMenu(restore=false){
   if(!menuOpen)return;
   const current=getComputedStyle(menu);
   const from={translate:current.translate,scale:current.scale,opacity:current.opacity};
   menuOpen=false;start.setAttribute('aria-expanded','false');search.setAttribute('aria-expanded','false');
   if(restore||menu.contains(document.activeElement))returnFocus.focus({preventScroll:true});
   menu.inert=true;
   motion(menu,[from,{translate:'0 12px',scale:'.985',opacity:0}],125,()=>{menu.hidden=true});
 }
 if(!mac){start.addEventListener('click',()=>showMenu(start));search.addEventListener('click',()=>showMenu(search))}
 query.addEventListener('input',menuFilter);
 $('#menu-open').addEventListener('click',()=>{closeMenu();toggle(true)});
 // Tabbing to the gear doesn't fire the pointerdown outside handler.
 $('#task-personalization').addEventListener('focus',()=>{closeMenu();locale.open=snowTray.open=false});
 $('#menu-personalization').addEventListener('click',()=>{
   const opener=returnFocus;
   closeMenu();
   document.dispatchEvent(new CustomEvent('desktop-snow:personalize',{detail:opener}));
 });
 menu.querySelectorAll('a').forEach(link=>link.addEventListener('click',()=>closeMenu()));
 document.addEventListener('pointerdown',e=>{
   if(menuOpen&&!e.target.closest('#start-menu,#start,#search'))closeMenu();
   if(locale.open&&!locale.contains(e.target))locale.open=false;
   if(snowTray.open&&!snowTray.contains(e.target))snowTray.open=false;
 });
 let bareMeta=false;
 window.addEventListener('blur',()=>{bareMeta=false});
 document.addEventListener('keyup',e=>{
   if(document.documentElement.dataset.platform!=='macos'&&e.key==='Meta'&&bareMeta){bareMeta=false;if(document.hasFocus())showMenu(start)}
 });
 document.addEventListener('keydown',e=>{
   bareMeta=e.key==='Meta'&&!e.altKey&&!e.ctrlKey&&!e.shiftKey&&!e.repeat;
   if(!mac&&e.ctrlKey&&!e.altKey&&!e.metaKey&&!e.shiftKey&&!e.repeat&&e.key==='Escape'&&scene.contains(document.activeElement)){showMenu(start);e.preventDefault();return}
   if(e.key==='Escape'){
   if(menuOpen){closeMenu(true);e.preventDefault()}
   for(const pop of [locale,snowTray])if(pop.open){pop.open=false;pop.querySelector('summary').focus();e.preventDefault()}
 }});
 function localeState(){
   $('#current-language').textContent=({en:'ENG',ru:'РУС',uk:'УКР'})[document.documentElement.lang]||'ENG';
 }
 new MutationObserver(localeState).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
 localeState();locale.querySelectorAll('button').forEach(btn=>btn.addEventListener('click',()=>{locale.open=false;locale.querySelector('summary').focus({preventScroll:true})}));
 let snowfall=true;
 try{snowfall=localStorage.getItem('desktop_snow_preview_snow')!=='off'}catch(_){}
 const switcher=$('#snow-toggle');switcher.setAttribute('aria-pressed',String(snowfall));snow.setEnabled(snowfall);
 switcher.addEventListener('click',()=>{snowfall=!snowfall;switcher.setAttribute('aria-pressed',String(snowfall));snow.setEnabled(snowfall);try{localStorage.setItem('desktop_snow_preview_snow',snowfall?'on':'off')}catch(_){}});
 const intensityInput=$('#snow-intensity'),intensityOutput=$('#intensity-value'),intensityNames=['tray.light','tray.normal','tray.heavy','tray.storm'];
 function updateIntensity(change=false){
   const value=clamp(intensityInput.valueAsNumber||0,0,3),key=intensityNames[value],name=t(key);
   label(intensityOutput,key);intensityInput.setAttribute('aria-valuetext',name);
   document.querySelector('#intensity').style.setProperty('--amount',(value/3*100)+'%');
   if(change){
     snow.setIntensity(value);
     try{localStorage.setItem('desktop_snow_preview_intensity',String(value))}catch(_){}
   }
 }
 try {
   const saved=localStorage.getItem('desktop_snow_preview_intensity');
   if(saved!==null&&/^[0-3]$/.test(saved))intensityInput.value=saved;
 }catch(_){}
 intensityInput.addEventListener('input',()=>updateIntensity(true));
 new MutationObserver(()=>updateIntensity()).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
 updateIntensity(true);
 if(!mac){
 const buttons=[...document.querySelectorAll('[data-shot]')];
 const shots=[...document.querySelectorAll('.shot')];
 const tabs=$('.switch'),gallery=$('#shots'),indicator=document.createElement('span');
 tabs.setAttribute('role','tablist');
 indicator.className='shot-indicator';indicator.setAttribute('aria-hidden','true');tabs.append(indicator);
 let selected=null,stable=null,prepared=null,fading=false,galleryRequest=0;
 function underline(){
   const btn=buttons.find(b=>b.dataset.shot===selected);
   indicator.style.translate=btn.offsetLeft+'px 0';
   indicator.style.width=btn.offsetWidth+'px';
 }
 function presentShot(){
   if(fading||!prepared||prepared.id!=='shot-'+selected)return;
   const incoming=prepared;
   if(incoming===stable){gallery.removeAttribute('aria-busy');return;}
   if(!stable){
     stable=incoming;incoming.hidden=false;
     shots.forEach(el=>{if(el!==incoming)el.hidden=true});
     gallery.removeAttribute('aria-busy');return;
   }
   const outgoing=stable;fading=true;
   // Keep the previous settings page 100% opaque under the decoded next one.
   // Only the top layer fades; two simultaneously transparent layers flash white.
   incoming.hidden=false;incoming.dataset.front='';
   motion(incoming,[{opacity:0},{opacity:1}],145,()=>{
     outgoing.hidden=true;delete incoming.dataset.front;
     stable=incoming;fading=false;presentShot();
   });
 }
 function select(name){
   if(name===selected)return;
   const prev=selected;selected=name;
   const next=$('#shot-'+name);
   for(const el of shots){
     const active=el===next;
     el.inert=!active;el.setAttribute('aria-hidden',String(!active));
   }
   buttons.forEach(btn=>{
     const active=btn.dataset.shot===name;
     btn.setAttribute('aria-selected',String(active));btn.tabIndex=active?0:-1;
   });
   underline();
   if(!prev){
     prepared=next;presentShot();return;
   }
   prepareSelected();
 }
 function prepareSelected(){
   const next=$('#shot-'+selected),image=next.querySelector('img'),request=++galleryRequest;
   image.loading='eager';
   gallery.setAttribute('aria-busy','true');
   // Rapid retargets leave the current fully covered transition intact and
   // supersede the pending request. There is never more than one fading layer.
   const ready=()=>{if(galleryRequest===request){prepared=next;presentShot();}};
   const fail=()=>{if(galleryRequest===request&&stable){const fallback=stable.id.slice(5);if(fallback!==selected)select(fallback);else gallery.removeAttribute('aria-busy');}};
   if(image.decode)image.decode().then(ready,fail);
   else if(image.complete&&image.naturalWidth)ready();
   else{image.addEventListener('load',ready,{once:true});image.addEventListener('error',fail,{once:true});}
 }
 buttons.forEach(btn=>{
   const name=btn.dataset.shot,id='tab-'+name;btn.id=id;
   btn.setAttribute('role','tab');btn.setAttribute('aria-controls','shot-'+name);
   const shot=$('#shot-'+name);shot.setAttribute('role','tabpanel');shot.setAttribute('aria-labelledby',id);
   btn.addEventListener('click',()=>select(name));
   btn.addEventListener('keydown',e=>{
     const step=e.key==='ArrowRight'?1:e.key==='ArrowLeft'?-1:0;
     const index=e.key==='Home'?0:e.key==='End'?buttons.length-1:step?(buttons.indexOf(btn)+step+buttons.length)%buttons.length:-1;
     if(index<0)return;e.preventDefault();buttons[index].focus();select(buttons[index].dataset.shot);
   });
 });
 select('snow');new ResizeObserver(underline).observe(tabs);
 const viewer=$('#viewer'),media=$('.media'),caption=$('#viewer-name');
 // Localization swaps the actual captures. Restart an interrupted tab decode,
 // keeping the selected settings page and the dialog caption in sync.
 new MutationObserver(()=>{
   if(gallery.hasAttribute('aria-busy'))prepareSelected();
   const shot=media.querySelector('img[data-settings-shot]');
   if(shot)caption.textContent=shot.alt;
 }).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
 function openShot(){
   const shot=prepared?.id==='shot-'+selected?prepared:stable;
   const img=shot?.querySelector('img');
   if(!img)return;
   const enlarged=img.cloneNode();enlarged.loading='eager';
   caption.textContent=img.alt;media.replaceChildren(enlarged);viewer.showModal();
 }
 $('#shots').addEventListener('click',e=>{if(e.target.closest('img'))openShot()});
 $('#expand').addEventListener('click',openShot);
 $('#dismiss').addEventListener('click',()=>viewer.close());
 viewer.addEventListener('click',e=>{if(e.target===viewer)viewer.close()});
 viewer.addEventListener('close',()=>{
   const video=media.querySelector('video');
   if(video){video.pause();video.removeAttribute('src');video.load()}
   media.replaceChildren();
 });
 const watch=$('#watch-demo');
 // GitHub Pages and local handoffs do not redistribute the hosted film. The player
 // remains same-origin and lazy on the canonical host. Mirrors link to that film.
 const hostedRecording=location.origin==='https://desktop-snow.pages.dev';
 if(watch&&!hostedRecording){
   watch.href=new URL(scene.dataset.recordingSrc,'https://desktop-snow.pages.dev/').href;
   watch.target='_blank';watch.rel='noopener noreferrer';
 }
 if(hostedRecording&&watch&&scene.dataset.recordingSrc&&typeof viewer.showModal==='function'){
   watch.setAttribute('aria-haspopup','dialog');
   watch.setAttribute('aria-controls','viewer');
   watch.addEventListener('click',e=>{
     if(e.button||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;
     e.preventDefault();
     if(viewer.open)return;
     const v=document.createElement('video');
     v.controls=true;v.playsInline=true;v.preload='none';v.tabIndex=0;
     v.setAttribute('aria-label',t('demo.videoStatus'));
     if(scene.dataset.recordingPoster)v.poster=scene.dataset.recordingPoster;
     v.addEventListener('error',()=>{
       if(!viewer.open||!media.contains(v))return;
       const msg=document.createElement('p');msg.textContent=t('demo.videoError')+' ';
       const link=document.createElement('a');link.href=watch.href;link.textContent=t('demo.videoDirect');
       msg.append(link);media.replaceChildren(msg);
     });
     caption.textContent=t('demo.videoStatus');media.replaceChildren(v);
     viewer.showModal();
     // Attach the media only now, in response to the user's activation.
     v.src=scene.dataset.recordingSrc;v.play().catch(()=>{});
   });
 }
 } // Windows-only media; no native Mac captures are bundled.
 controls.forEach(q=>{const node=$(q);if(node)node.hidden=false}); accessible(task,'demo.taskMin');
 if(mac){
   task.removeAttribute('title');task.removeAttribute('data-i18n-title');
   const group=$('.controls');group.prepend($('#close'),minimize,center);
   document.addEventListener('focusin',e=>{
     if(win.contains(e.target))panel.removeAttribute('data-inactive');
     else if(e.target.closest('dialog,#mac-snow-panel,#personalization,.mac-menubar'))panel.setAttribute('data-inactive','');
   });
   win.addEventListener('pointerdown',()=>panel.removeAttribute('data-inactive'));
 }
 document.body.classList.add('enhanced');
})();

