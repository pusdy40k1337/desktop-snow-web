/* WindowDesk 11 · Canvas 2D. Classic Desktop Snow powder and rounded snow ledges. */
'use strict';
window.createDeskSnow=({desktop,panel,win,clock})=>{
 const cap=document.getElementById('window-snow'),scene=document.getElementById('scene-snow');
 const ledge=document.getElementById('taskbar-snow'),dust=document.getElementById('brush-snow');
 const ctx=scene.getContext('2d'),rim=cap.getContext('2d'),host=desktop.closest('.scene');
 const dock=document.documentElement.dataset.platform==='macos'?host.querySelector('.task-center'):null;
 // The Windows taskbar spans the desktop. The Mac Dock is a floating, finite ledge.
 let floorX=0,floorY=0,floorW=0;
 const overLedge=x=>x>=floorX&&x<floorX+floorW;
 const landingY=x=>dock&&overLedge(x)?floorY+dockSurface(x-floorX):H;
 const floorCtx=ledge.getContext('2d'),dustCtx=dust.getContext('2d');
 const translate=(x,y)=>'translate3d('+x.toFixed(3)+'px,'+y.toFixed(3)+'px,0)';
 const noEffect={shed(){},move(x,y){panel.style.transform=translate(x,y)},geometry(){},setEnabled(){},stopShake(){},setIntensity(){},drag(){},endDrag(){}};
 if(!ctx||!rim||!floorCtx||!dustCtx)return noEffect;
 const reduced=matchMedia('(prefers-reduced-motion: reduce)'),mobile=matchMedia('(max-width:740px)');
 const clamp=(n,a,b)=>Math.max(a,Math.min(b,n)),mix=(a,b,x)=>a+(b-a)*x;
 const rand=(a,b)=>mix(a,b,Math.random()), smooth=x=>x*x*(3-2*x);
 const N=72,F=dock?73:144,STEP=1/120, BEAT=1000/60, CAPTOP=37,CAPHEIGHT=52,BLEED=4,R=8;
 const m=new Float32Array(N),vis=new Float32Array(N),profile=new Float32Array(N),foot=new Float32Array(N);
 const floor=Float32Array.from({length:F},(_,i)=>1.85+Math.sin(i*.27)*.75+Math.cos(i*.12)*.55);
 const floorProfile=Float32Array.from(floor,h=>-h);
 const DOCK_TOP=38;
 let ledgeHeight=17,previousDpr=0,dockPaintAt=0,dockClock=0,dockShape=null,dockMaterial=null,dockGrain=null;
 const support=dock?new Float64Array(F):null,taper=dock?new Float64Array(F):null;
 const holding=dock?new Float64Array(F):null,exposure=dock?new Float64Array(F):null;
 const transit=dock?new Float64Array(F):null, tangent=dock?new Float64Array(F):null;
 let overflowL=0,overflowR=0,dockFalls=[0,0],dockSweeps=0,lastWakeX=NaN,lastWakeScale=1,wakeCredit=0;
 const nextPowder=[.13,.32];
 let catchmentClock=0,lee=0,resizeFrom=1,resizeAt=-1000,paintScale=1;
 // A seed determines broad *catchments*, not the drawn contour; flakes, wind and
 // erosion evolve the thickness stored in floor[]. Windows retains its original map.
 const pockets=dock?[[rand(.17,.28),rand(.105,.155),rand(.80,1.04)],
   [rand(.45,.57),rand(.055,.095),rand(.36,.68)],[rand(.70,.82),rand(.09,.16),rand(.72,1.03)]]:null;
 if(dock){
   dock.prepend(ledge);
   Object.assign(ledge.style,{position:'absolute',zIndex:'0',pointerEvents:'none',right:'auto',bottom:'auto',borderRadius:'0'});
 }
 let capX=0,capY=1;
 const intensitys=[.58,1,1.49,1.92];
 let intensity=1, vxDrag=0,vyDrag=0,dragFresh=-100,dragging=false,slidingDrag=false,dragMass=0,dragBursts=0;
 let floorSwept=0,cursorFloorMass=0;
 const peelBins=Array.from({length:8},()=>({m:0,x:0,y:0}));
 let peelPower=0,peelVx=0,peelVy=0,peelSide=0,peelPhase=0,peelPaint=0,peelPaintAt=0,dragEmitBudget=0;
 const layers=[.32,.50,.69,.82],stride=48;
 let W=0,H=0, ratio=1, capR=1,edgeR=1,shades,floorShade, count=0,level=0, contactBrush,granuleBrush;
 let X=0,Y=0,shownX=0,shownY=0,panRaf=0,originX=0,originY=0,width=0,height=0,hasWindow=true,pageX=0,pageY=0;
 let oldX=0,oldY=0,wx=0,wy=0,lag=0,next=0,last=0,sim=0,id=0,reflow=0;
 let kick=null,kickRaf=0,shakeIssued=0,gesture=null,lastShed=-100;
 const kickTimes=[0,54,126,204,270],kickPeaks=[0,1,-.32,.068,0];
 let settling=0,lastCap=-100,lastFloor=-100,capDirty=true,floorDirty=true,capShade=0;
 let observed=false,enabled=true,interactive=false,active=false,clockAt=0, wind=2,windTo=9,gust=0;
 let hits=0,frames=0,rebuilds=0,mean=0,jank=0,busy=0,good=0,leftWater=0,rightWater=0;
 let slides=0,slideMass=0,manualMass=0,spillClock=0,stage=0,drawCounter=0,lastSlide=0,slideSide=0;
 const limit=92, ambient=Array.from({length:242},()=>({x:0,y:0,ox:0,oy:0,z:0,s:0,v:0,dx:0,a:0,rate:0}));
 const loose=Array.from({length:limit},()=>({x:0,y:0,ox:0,oy:0,s:0,vx:0,vy:0,g:0,age:0,end:0,kind:0,tex:0,volume:0,lip:0,side:0,broke:false}));
 let nl=0;
 const flakesLayer=desktop.querySelector('#snow-crystals');
 // Pointer strokes are measured in CSS pixels, not events, simulation ticks or integer columns.
 const queueSize=48,brushInput=new Float32Array(queueSize*4);
 function band(size){
   return {weight:new Float32Array(size),
     lo:size,hi:-1,dir:0,travel:0,credit:0,lastSeen:-1000,dirty:[0,0,0,0]};
 }
 const rimBrush=band(N),barBrush=band(F);
 let qStart=0,qEnd=0,px=0,py=0,pt=-1000,brushRaf=0,dustWasPainted=false,swept=0,cursorMass=0,cursorShots=0,lastDragShed=-1000;
 let brushCapPaints=0,brushFloorPaints=0,brushDustPaints=0,brushInputs=0;
 const plume=Array.from({length:88},()=>({b:0,x:0,y:0,vx:0,vy:0,g:0,size:0,alpha:0,born:0,life:0,tex:0}));
 const plumeLive=new Uint8Array(4);
 const plumeBorn=new Uint32Array(4);
 let plumeCount=0,burstBudget=0;
 // Decorative variation must not alter accumulated snow, drag pockets or wind.
 let flurrySeed=217981;
 function fleck(a,b){
   flurrySeed=(Math.imul(flurrySeed,1664525)+1013904223)>>>0;
   return mix(a,b,flurrySeed/4294967296);
 }
 let slideStarted=0,detaches=0,tracks=false,traceX=0,traceY=0,traceV=0;

 const probe=typeof window.__deskSnowProbe==='function'?window.__deskSnowProbe:null;
 for(let i=0;i<N;i++){
   const u=i/(N-1);
   let h=2.6 + 2.8*Math.exp(-Math.pow((u-.19)/.12,2)) + 3.45*Math.exp(-Math.pow((u-.67)/.17,2))
     + .74*Math.sin(i*.47)+.49*Math.sin(i*.99)+.40*Math.cos(i*1.71);
   h*=mix(.23,1,smooth(clamp(Math.min(u,1-u)*22,0,1)));
   h+=2.5*Math.exp(-Math.pow((u-.042)/.037,2))+3.1*Math.exp(-Math.pow((u-.947)/.045,2));
   m[i]=vis[i]=h;
 }
 const atlas=document.createElement('canvas');atlas.width=stride*18;atlas.height=stride;
 const a=atlas.getContext('2d');
 // Different single flakes, not an outlined stamp. The second asymmetric lobe is
 // a gradient, not a glued sphere. All alpha is baked once for cheap rendering.
 function blob(c,cx,cy,r,opacity,variant=0){
   const seed=(variant*197+23)%43;
   const g=c.createRadialGradient(cx+Math.sin(variant*9.1)*r*.18,cy-r*(.11+(seed%4)*.029),r*.032,cx,cy,r);
   g.addColorStop(0,'rgba(255,255,255,'+opacity+')');
   g.addColorStop(.27+(seed%3)*.05,'rgba(255,255,255,'+(opacity*.92)+')');
   g.addColorStop(.58,'rgba(248,252,255,'+(opacity*(.44+(seed%5)*.045))+')');
   g.addColorStop(.82,'rgba(235,245,253,'+(opacity*.13)+')');
   g.addColorStop(1,'rgba(229,242,252,0)');
   c.save();c.translate(cx,cy);c.rotate((seed-21)*.067);c.scale(.83+(seed%7)*.046,.66+(seed%13)*.045);c.translate(-cx,-cy);
   c.fillStyle=g;c.fillRect(cx-r,cy-r,r*2,r*2);c.restore();
 }
 for(let i=0;i<18;i++){
   const x=i*stride+24,y=24;
   blob(a,x,y,17+(i%5),i===12?.45:i===13?.63:.95,i);
 }
 // Pre-rasterize native-size (up to 2.5x DPR on the local ledge) translucent snow grains.
 const grit=document.createElement('canvas');grit.width=304;grit.height=136;
 const gc=grit.getContext('2d');gc.scale(2,2);
 let seed=171423;
 function grainRand(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
 for(let i=0;i<1040;i++){
   const x=grainRand()*152,y=grainRand()*68,r=.17+grainRand()*.56;gc.beginPath();
   gc.fillStyle=i%3===0?'rgba(115,147,173,.22)':i%4===0?'rgba(163,182,201,.20)':'rgba(255,255,255,.67)';
   gc.ellipse(x,y,r,r*(.56+.38*grainRand()),grainRand()*6.283,0,6.283);gc.fill();
 }
 // Both ledges use the same cached Finder snow material and grain atlas.
 function snowShades(context,baseline){
   return Array.from({length:31},(_,k)=>{
     const g=context.createLinearGradient(0,baseline-Math.max(5,k),0,baseline+4);
     g.addColorStop(0,'#fffefa');g.addColorStop(.39,'#fdfdff');
     g.addColorStop(.66,'#eef4fa');g.addColorStop(.90,'#d4e1ee');g.addColorStop(1,'#c8d7e4');
     return g;
   });
 }
 function nearFlake(type){
   const img=document.createElement('canvas');img.width=img.height=128;
   const c=img.getContext('2d');
   // The native reference is mostly irregular optical flecks. Keep just a few
   // quiet crystal structures, without an outline, and softly illuminate them.
   if(type<8){
     const r=41+(type%4)*4;
     blob(c,64,64,r,.96,type+6);
     c.globalAlpha=.22;
     blob(c,64+Math.sin(type*.77)*r*.24,64+Math.cos(type*3.3)*r*.18,r*.52,.67,type+14);
     return img.toDataURL('image/png');
   }
   c.translate(64,64);c.lineJoin='round';c.lineCap='round';
   const add=(path,width,alpha)=>{c.strokeStyle='rgba(246,251,255,'+alpha+')';c.lineWidth=width;c.stroke(path);};
   const path=new Path2D(),tips=new Path2D(),rays=new Path2D(),point=(a,r)=>[Math.cos(a)*r,Math.sin(a)*r];
   const link=(p,ax,ay,bx,by)=>{p.moveTo(ax,ay);p.lineTo(bx,by);};
   for(let i=0;i<6;i++){
     const a=i*Math.PI/3+type*.137,L=39+(i*11+type*7)%15;
     const tip=point(a,L);link(path,0,0,...tip);
     for(const sign of [-1,1]){
       for(let k=0;k<2+(type%2);k++){
         if((i*3+k+type+sign)%6===0)continue;
         const mid=point(a,L*(.40+.18*k)),branch=point(a+sign*(.73+(i%3)*.086),L*(.27-k*.050));
         link(k===0?rays:tips,...mid,mid[0]+branch[0],mid[1]+branch[1]);
       }
     }
   }
   add(path,6.8,.12);add(path,2.9,.75);add(rays,2.6,.75);add(tips,2.0,.62);
   c.resetTransform();blob(c,64,64,18,.38,type+4);
   return img.toDataURL('image/png');
 }
 const crystals=[], crystalSet=flakesLayer?Array.from({length:12},(_,i)=>nearFlake(i)):[], crystalLimit=15;
 if(flakesLayer)for(let i=0;i<crystalLimit;i++){
   const el=document.createElement('img');el.alt='';el.draggable=false;el.decoding='sync';
   el.src=crystalSet[i%crystalSet.length];flakesLayer.append(el);
   crystals.push({el,x:0,y:0,ox:0,oy:0,s:0,p:0,op:0,spin:0,v:0,d:0,phase:0,variant:-1,z:0});
 }
 let crystalCount=0,crystalHits=0;
 function seedCrystal(p,start){
   p.x=p.ox=rand(9,W-9);p.y=p.oy=start?rand(5,Math.max(6,H-15)):rand(-150,-30);
   p.p=p.op=rand(0,6.283);p.spin=rand(-.73,.73);p.v=rand(28,67);p.d=rand(-15,18);p.phase=rand(0,6.283);
   const structured=Math.random()<.22, variant=structured?8+(Math.random()*4|0):(Math.random()*8|0);
   p.z=Math.random();
   p.s=structured?rand(mobile.matches?11.4:13.0,mobile.matches?18.7:22.7):rand(6.3,mobile.matches?17.1:22.0);
   if(p.variant!==variant){p.variant=variant;p.el.src=crystalSet[variant]}
   p.el.style.width=p.s.toFixed(1)+'px';p.el.style.opacity=(structured?rand(.45,.74):rand(.27,.94)).toFixed(2);
 }
 function fitCrystals(){
   const n=(mobile.matches?[3,4,5,6]:(W>1000?[6,9,12,15]:[5,7,10,12]))[intensity];
   if(crystalCount!==n){
     for(let i=0;i<crystals.length;i++){
       crystals[i].el.hidden=i>=n;
       if(i<n)seedCrystal(crystals[i],true);
     }
     crystalCount=n;
   }
 }
 function stepCrystals(dt,collide){
   for(let i=0;i<crystalCount;i++){
     const p=crystals[i];p.ox=p.x;p.oy=p.y;p.op=p.p;
     p.x+=(wind*.55+p.d+Math.sin(p.phase+sim*1.38)*10)*dt;
     p.y+=p.v*dt;p.p+=p.spin*dt;
     if(collide && p.x>=wx && p.x<=wx+width){
       const u=(p.x-wx)/width,b=wy+lipAt(foot,u)-lipAt(m,u)-p.s*.25;
       if(p.oy<b && p.y>=b){add(u,4.3);crystalHits++;seedCrystal(p,false);continue;}
     }
     const onDock=dock&&overLedge(p.x),shelf=landingY(p.x)+(onDock?0:19);
     if(p.y>shelf&&(!onDock||p.oy<=shelf+1.5)){land(p.x,.6);seedCrystal(p,false);}
     else if(dock&&p.y>H+20)seedCrystal(p,false);
     else if(p.x<-25)p.x=p.ox=W+20;else if(p.x>W+25)p.x=p.ox=-20;
   }
 }
 function paintCrystals(a,t){
   for(let i=0;i<crystalCount;i++){
     if(dragging&&intensity===3&&(i+frames)%2)continue;
     const p=crystals[i],x=mix(p.ox,p.x,a),y=mix(p.oy,p.y,a);
     p.el.style.transform='translate3d('+(x-p.s*.5).toFixed(2)+'px,'+(y-p.s*.5).toFixed(2)+'px,0) rotate('+mix(p.op,p.p,a).toFixed(3)+'rad)';
   }
 }
 const density=(z)=>z===0?rand(29,53):z===1?rand(47,82):z===2?rand(67,113):rand(83,132);
 function recycle(p,first=false){
   const k=Math.random(),z=p.z=k<.16?0:k<.59?1:k<.94?2:3;
   p.x=p.ox=rand(0,W); p.y=p.oy=first?rand(0,H):rand(-74,-5);
   p.s=z===0?rand(1.18,2.36):z===1?rand(1.62,3.65):z===2?rand(2.43,5.15):rand(3.3,8.25);
   p.alpha=rand(.52,1);p.tex=(Math.random()*4|0)+z*4;
   p.dx=rand(-14,17);p.v=density(z);p.a=rand(0,6.28);p.rate=rand(.53,1.12);
 }
 function fitBudget(){
   if(!W||!H)return;
   const n=clamp(Math.round(W*H/(mobile.matches?5800:8150)),mobile.matches?43:63,mobile.matches?76:155);
   const target=Math.min(mobile.matches?125:ambient.length,Math.round(n*intensitys[intensity]*(level===0?1:level===1?.85:.69)));
   if(target>count)for(let i=count;i<target;i++)recycle(ambient[i],true);
   count=target;fitCrystals();
 }
 function setIntensity(next){
   intensity=clamp(Number(next)|0,0,3);fitBudget();
   if(!active)report(performance.now(),0,0);
 }
 function sizeLayers(){
   if(!W||!H)return;
   const area=(mobile.matches?1050000:1640000)*(level===0?1:level===1?.77:.57);
   ratio=Math.min(devicePixelRatio||1,mobile.matches?1.65:1.65,Math.sqrt(area/(W*H)));
   const cw=Math.max(1,Math.round(W*ratio)),ch=Math.max(1,Math.round(H*ratio));
   if(scene.width!==cw||scene.height!==ch){scene.width=cw;scene.height=ch;rebuilds++}
   ctx.setTransform(cw/W,0,0,ch/H,0,0);ctx.imageSmoothingEnabled=true;
   fitBudget();
   const bw=Math.max(1,Math.round(W*Math.min(1.5,devicePixelRatio||1))),bh=Math.max(1,Math.round(H*Math.min(1.5,devicePixelRatio||1)));
   if(dust.width!==bw||dust.height!==bh){dust.width=bw;dust.height=bh;}
   dustCtx.setTransform(bw/W,0,0,bh/H,0,0);
   if(dock&&floorW<1)return;
   edgeR=Math.min(devicePixelRatio||1,dock?2.5:2);
   const fw=Math.max(1,Math.round(floorW*edgeR)),fh=Math.round(ledgeHeight*edgeR);
   if(ledge.width!==fw||ledge.height!==fh){ledge.width=fw;ledge.height=fh;}
   floorCtx.setTransform(fw/floorW,0,0,fh/ledgeHeight,0,0);
   if(dock){
     dockMaterial=snowShades(floorCtx,DOCK_TOP);
     dockGrain=floorCtx.createPattern(grit,'repeat');
     if(dockGrain?.setTransform)dockGrain.setTransform(new DOMMatrix().scale(.5));
   }
   floorShade=floorCtx.createLinearGradient(0,5,0,17);
   floorShade.addColorStop(0,'rgba(255,255,255,.85)');floorShade.addColorStop(.68,'rgba(249,251,253,.94)');floorShade.addColorStop(1,'rgba(219,232,242,.94)');
   floorDirty=true;
 }
 // Layout belongs exclusively to ResizeObserver, initialization, and explicit window layout changes.
 // The frame callback below, pointer motion and shake handler never request layout.
 function measure(){
   reflow=0;
   const dw=desktop.clientWidth,dh=desktop.clientHeight;
   if(dw<1||dh<1)return;
   const rect=desktop.getBoundingClientRect();pageX=rect.left+scrollX;pageY=rect.top+scrollY;
   const dockBox=dock?.getBoundingClientRect(), previous=floorW;
   floorX=dockBox?dockBox.left-rect.left:0;
   floorY=dockBox?dockBox.top-rect.top:dh;
   floorW=dockBox?Math.max(1,dockBox.width):dw;
   const dprChanged=previousDpr!==(devicePixelRatio||1);previousDpr=devicePixelRatio||1;
   let shapeChanged=false;
   if(dockBox){
     const css=getComputedStyle(dock), left=corner(css.borderTopLeftRadius,floorW,dockBox.height),right=corner(css.borderTopRightRadius,floorW,dockBox.height);
     const scale=Math.min(1,floorW/Math.max(1,left[0]+right[0]),dockBox.height/Math.max(1,left[1],right[1]));
     const shape=[...left,...right].map(v=>v*scale);
     shapeChanged=!dockShape||shape.some((v,i)=>Math.abs(v-dockShape[i])>.001);
     dockShape=shape;ledgeHeight=DOCK_TOP+Math.ceil(Math.max(left[1],right[1]))+3;
     ledge.style.left=-dock.clientLeft+'px';ledge.style.top=(-DOCK_TOP-dock.clientTop)+'px';ledge.style.width=floorW+'px';ledge.style.height=ledgeHeight+'px';
     if(shapeChanged||previous!==floorW)fitDock(previous);
   }
   if(dw!==W||dh!==H||previous!==floorW||shapeChanged||dprChanged){
     W=dw;H=dh;sizeLayers();
     // Changing a canvas backing store clears it; do not show an empty Dock
     // until the next throttled surface pass.
     if(dock)paintFloor(performance.now(),true);
   }
   hasWindow=!panel.hidden;
   if(!hasWindow)return;
   const old=width;
   const box=panel.getBoundingClientRect();
   originX=box.left-rect.left-shownX;originY=box.top-rect.top-shownY;
   if(!panel.dataset.transitioning){
     const c=cap.getBoundingClientRect();
     capX=c.left-box.left+BLEED;capY=c.top-box.top+CAPTOP;
   }
   width=box.width; height=box.height;
   if(width!==old||!shades||dprChanged){
     capR=Math.min(devicePixelRatio||1,2.5);
     cap.width=Math.max(1,Math.round((width+2*BLEED)*capR));cap.height=Math.ceil(CAPHEIGHT*capR);
     // Mirror rounded device-pixel backing dimensions in CSS to avoid fractional scaling drift.
     rim.setTransform(cap.width/(width+2*BLEED),0,0,cap.height/CAPHEIGHT,0,0);
     rim.imageSmoothingEnabled=true;
     contactBrush=rim.createLinearGradient(0,CAPTOP-.4,0,CAPTOP+7);
     contactBrush.addColorStop(0,'rgba(93,115,138,.34)');contactBrush.addColorStop(.45,'rgba(124,146,169,.21)');contactBrush.addColorStop(1,'rgba(148,165,186,0)');
     granuleBrush=rim.createPattern(grit,'repeat');
     if(granuleBrush?.setTransform)granuleBrush.setTransform(new DOMMatrix().scale(.5));

     // Native fill shades from the live peak to the rounded window corner.
     // Cache the gradients once per resize, not as new canvas state during a shake.
     shades=snowShades(rim,CAPTOP);
     const span=Math.max(1,width)/(N-1);
     for(let i=0;i<N;i++){
       const x=Math.min(i,N-1-i)*span;foot[i]=x<R?R-Math.sqrt(Math.max(0,R*R-(R-x)*(R-x))):0;
     }
     capDirty=true;
   }
   wx=oldX=originX+X;wy=oldY=originY+Y;
   if(!active&&observed){paintFloor(0,true);paintCap(0,true);paintStill()}
 }
 function geometry(){
   if(reflow)return;
   reflow=requestAnimationFrame(measure);
 }
 function lipAt(a,u){
   const q=clamp(u*(N-1),0,N-1),i=q|0;
   return mix(a[i],a[Math.min(N-1,i+1)],q-i);
 }
 function add(u,v){
   const i=Math.round(u*(N-1));
   // Locally deposit over five columns like the native height-map kernel.
   for(let k=-2;k<=2;k++){
     const j=i+k,weight=k===0?.40:Math.abs(k)===1?.20:.10;if(j<0){leftWater+=v*weight;continue}if(j>=N){rightWater+=v*weight;continue}
     m[j]+=v*weight;
   }capDirty=true;
 }
 // CSS top corner ellipses are the support, in CSS pixels. The map stores
 // depth, never screen-space elevation. Icon transforms cannot change either.
 function corner(value,w,h){
   const v=value.trim().split(/\s+/),px=(s,ref)=>Math.max(0,(parseFloat(s)||0)*(s.endsWith('%')?ref/100:1));
   return [px(v[0],w),px(v[1]||v[0],h)];
 }
 function dockFoot(x){
   if(!dockShape)return 0;
   const left=x<=floorW*.5,offset=left?0:2,dist=clamp(left?x:floorW-x,0,floorW);
   const rx=dockShape[offset],ry=dockShape[offset+1];
   if(rx===0||dist>=rx)return 0;
   const u=dist/rx;return ry*(1-Math.sqrt(u*(2-u)));
 }
 function driftAt(u){
   let drift=0;
   for(let k=0;k<pockets.length;k++){
     const [center,width,amount]=pockets[k],distance=u-(center+lee*(.014+.008*k));
     // Wind loads the leeward face differently, without repeating a wave.
     const sigma=width*(distance<0?1-.14*lee:1+.22*lee);
     drift+=amount*Math.exp(-(distance*distance)/(sigma*sigma));
   }
   return drift;
 }
 function resizeScale(now){
   return mix(resizeFrom,1,smooth(clamp((now-resizeAt)/240,0,1)));
 }
 function fitDock(previous){
   if(previous&&previous!==floorW){
     const now=performance.now();
     // The solver remaps immediately. Preserve screen-space thickness on the
     // first new frame, then visibly settle over 240ms, even across a live resize.
     resizeFrom=active?resizeScale(now)*floorW/previous:1;resizeAt=now;
   }
   for(let i=0;i<F;i++){
     const u=i/(F-1),x=u*floorW;
     const radius=u<.5?dockShape[0]:dockShape[2];
     const edge=smooth(clamp(Math.min(x,floorW-x)/Math.max(4,1.46*radius),0,1));
     const drift=driftAt(u);
     support[i]=dockFoot(x);taper[i]=edge;
     holding[i]=edge*(8.0+14.7*drift);
     exposure[i]=.48+.72*drift;
     if(previous){
       // The index is a material coordinate. Stretch the map, conserving its
       // cross-sectional area (sum of depth times cell width), without a reset.
       floor[i]*=previous/floorW;
       transit[i]*=previous/floorW;
     }else floor[i]=edge*(2.3+3.55*drift);
     floorProfile[i]=support[i]-floor[i];
   }
   floorDirty=true;
 }
 function dockSurface(x){
   const q=clamp(x/floorW*(F-1),0,F-1),i=q|0;
   return dockFoot(x)-mix(floor[i],floor[Math.min(F-1,i+1)],q-i);
 }
 function deposit(i,depth){
   // Loose powder that can't adhere to this inclination travels towards the
   // shoulder. At packed sites, compaction progressively reduces retention.
   const h=floor[i],room=holding[i],retained=depth*taper[i]*clamp(1-h/Math.max(.1,room),0,1);
   floor[i]+=retained;transit[i]+=depth-retained;
 }
 function rainDock(x,v){
   const dx=floorW/(F-1),u=(x-floorX)/dx,r=clamp(13+.5*v,12,18),cellArea=v*9.4;
   let a=Math.max(0,Math.floor(u-r/dx)),b=Math.min(F-1,Math.ceil(u+r/dx)),sum=0;
   for(let i=a;i<=b;i++)sum+=Math.max(0,1-((i-u)*dx/r)**2)**2;
   for(let i=a;i<=b;i++)deposit(i,cellArea/dx*Math.max(0,1-((i-u)*dx/r)**2)**2/Math.max(.001,sum));
   floorDirty=true;
 }
 function emitDock(side){
   const source=side<0?overflowL:overflowR;
   if(source<5||nl>limit-6)return;
   const x=side<0?0:floorW,vol=source,n=source>32?2:1;
   for(let i=0;i<n;i++){
     if(!spawn(floorX+x+side*rand(.25,1.4),floorY+dockFoot(x)-rand(.6,2),rand(1.15,2.6),
       side*rand(8,24),rand(7,18),0,vol/n))break;
     const f=loose[nl-1];f.noDeposit=true;f.g=rand(125,220);f.end=rand(.50,1.15);
   }
   dockFalls[side<0?0:1]+=n;
   if(side<0)overflowL-=vol;else overflowR-=vol;
 }
 function dockStep(dt){
   dockClock+=dt;if(dockClock<1/24||!dockShape)return;
   dt=dockClock;dockClock=0;
   const dx=floorW/(F-1),leftEnd=F-1,split=Math.round((.5+wind*.0014)*leftEnd);
   // Subpixel snowfall accounts for light powder between the resolved flakes:
   // the same density acts on each CSS pixel at every display refresh rate.
   catchmentClock+=dt;
   lee+=((clamp(wind/22,-1,1))-lee)*Math.min(1,dt/5.5);
   if(catchmentClock>=.6){
     catchmentClock=0;
     for(let i=0;i<F;i++){
       const drift=driftAt(i/(F-1));holding[i]=taper[i]*(8+14.7*drift);exposure[i]=.48+.72*drift;
     }
   }
   const dustFall=.70*intensitys[intensity]*dt;
   for(let i=0;i<F;i++)deposit(i,dustFall*exposure[i]);
   // Repose applies to absolute top elevation, not thickness. A steep bare
   // corner cannot supply material. Sweep both ways to avoid a preferred side.
   for(let pass=0;pass<2;pass++)for(let n=0;n<F-1;n++){
     const i=pass?F-2-n:n,delta=floor[i]-floor[i+1]+support[i+1]-support[i];
     const movable=Math.max(0,Math.abs(delta)-dx*.49)*Math.min(.38,dt*5);
     if(movable>.0001){
       const from=delta>0?i:i+1,to=delta>0?i+1:i,amount=Math.min(floor[from],movable);
       floor[from]-=amount;floor[to]+=amount;
     }
   }
   for(let i=0;i<F;i++){
     // Slow granular flow moves overflow through the cells; transfer outwards
     // in upwind order so material cannot teleport multiple cells in one step.
     const j=i<split?i:F-1-(i-split),side=j<split?-1:1;
     const shedding=Math.max(0,floor[j]-holding[j])*Math.min(1,dt*7);
     floor[j]-=shedding;transit[j]+=shedding;
     const slide=transit[j]*Math.min(1,dt*(13+36*(1-taper[j]))/dx);
     transit[j]-=slide;
     if(j===0)overflowL+=slide*dx;
     else if(j===F-1)overflowR+=slide*dx;
     else transit[j+side]+=slide;
   }
   // No adhesion at a vertical tangent; the last section always terminates at
   // the support, with all material actually moved to the outflow reservoir.
   overflowL+=floor[0]*dx;floor[0]=0;overflowR+=floor[F-1]*dx;floor[F-1]=0;
   for(let i=0;i<2;i++)if(sim>=nextPowder[i]){
     emitDock(i?1:-1);nextPowder[i]=sim+rand(.31,.68);
   }
   floorDirty=true;
 }
 function iconWake(e){
   if(!dockShape||!interactive)return;
   const x=e.detail?.x+scrollX-pageX-floorX,scale=e.detail?.scale;
   if(!Number.isFinite(x)||!Number.isFinite(scale)||x<0||x>floorW)return;
   const from=Number.isFinite(lastWakeX)?lastWakeX:x;
   const impulse=Math.min(.33,Math.max(0,scale-lastWakeScale)+Math.min(1,Math.abs(from-x)/26)*Math.max(0,scale-1)*.31);
   lastWakeX=x;lastWakeScale=scale;
   if(impulse<.008)return;
   const dx=floorW/(F-1);
   let take=0;
   for(let i=Math.max(1,Math.ceil((x-18)/dx));i<=Math.min(F-2,Math.floor((x+18)/dx));i++){
     const amount=floor[i]*(1-((i*dx-x)/18)**2)*impulse*.21;
     floor[i]-=amount;take+=amount;
   }
   if(take<.01)return;
   floorDirty=true;dockSweeps++;wakeCredit+=take;
   if(wakeCredit>.5){
     const y=floorY+dockSurface(x);
     spray(1,floorX+x,y,(Math.sign(x-from)||1)*fleck(10,26),fleck(-45,-21));
     if(!brushRaf)brushRaf=requestAnimationFrame(brushTick);
     wakeCredit=0;
   }
   if(!active)paintFloor(performance.now(),true);
 }
 if(dock){
   window.addEventListener('desktop-snow:dock-motion',iconWake);
   dock.addEventListener('pointerleave',()=>{lastWakeX=NaN;lastWakeScale=1;});
 }
 function land(x,v){
   if(!overLedge(x))return;
   if(dock){rainDock(x,v);return;}
   const i=Math.min(F-1,Math.round((x-floorX)/floorW*(F-1)));
   floor[i]=Math.min(15,floor[i]+v*.69);
   if(i)floor[i-1]=Math.min(15,floor[i-1]+v*.29);
   if(i+1<F)floor[i+1]=Math.min(15,floor[i+1]+v*.22);
   floorDirty=true;
 }
 function spawn(x,y,sz,vx,vy,kind,vol=0,side=0,lip=0){
   if(nl>=limit)return false;
   const f=loose[nl++];
   f.x=f.ox=x;f.y=f.oy=y;f.s=sz;f.vx=vx;f.vy=vy;f.kind=kind;f.age=0;f.noDeposit=false;f.broke=false;
   f.tex=kind===2?12:kind===1?(4+(Math.random()*8|0)):(Math.random()*4|0);f.alpha=kind===2?rand(.52,.86):rand(.48,1);
   f.g=kind===2?rand(92,155):kind===1?rand(190,323):rand(151,294);
   f.end=kind===2?rand(.35,.72):rand(1.3,2.72);f.volume=vol;f.lip=lip;f.side=side;
   return true;
 }
 function emitLip(positive,mass){
   const side=positive?1:-1,inset=clamp(width*.033,12,23),local=positive?width-inset:inset;
   const y=wy+lipAt(foot,local/width)-lipAt(m,local/width);
   if(spawn(wx+local,y,clamp(3.9+mass*.34,4.0,6.6),side*rand(29,48),rand(6,17),1,mass*.90,side,rand(.21,.36))){
     const p=loose[nl-1];p.local=local;p.hasDetached=false;p.slideId=slides+1;
     p.startY=y-wy;p.g=rand(250,410);
     slideStarted=sim;traceX=p.x;traceY=p.y;traceV=0;tracks=true;
   }
 }
 function queueBrush(e){
   const x=e.pageX-pageX,y=e.pageY-pageY,t=e.timeStamp;
   if(t<pt)return; // Coalesced samples must not send the stroke backwards in time.
   if(pt>=0&&t-pt<130){
     const dx=x-px,dy=y-py,l2=dx*dx+dy*dy;
     if(l2<.0016)return; // Discard duplicates, not successive subpixel movement.
     const min=Math.min(y,py),max=Math.max(y,py),left=Math.min(x,px),right=Math.max(x,px);
     const bx=originX+shownX+settling,by=originY+shownY;
     if((hasWindow&&!panel.dataset.transitioning&&min<=by+capY+R+.7&&max>=by+capY-37&&right>=bx+capX-.6&&left<=bx+capX+width+.6)||
        (min<=floorY+(dock?ledgeHeight-DOCK_TOP:.5)&&max>=floorY-(dock?DOCK_TOP:16)&&right>=floorX&&left<=floorX+floorW)){
       const k=qEnd*4;brushInput[k]=px;brushInput[k+1]=py;brushInput[k+2]=x;brushInput[k+3]=y;
       qEnd=(qEnd+1)%queueSize;if(qEnd===qStart)qStart=(qStart+1)%queueSize;
       brushInputs++;
       if(!brushRaf)brushRaf=requestAnimationFrame(brushTick);
     }
   }
   px=x;py=y;pt=t;
 }
 function enqueueBrush(e){
   if(!interactive||e.buttons||e.pointerType!=='mouse'||e.target.closest?.('#start-menu,.tray-pop')){pt=-1000;return;}
   const points=e.getCoalescedEvents?.();
   if(points?.length)for(const p of points)queueBrush(p);
   // Some platforms omit the outer sample and others repeat the last coalesced point.
   queueBrush(e);
 }
 host.addEventListener('pointermove',enqueueBrush,{passive:true});
 host.addEventListener('pointerleave',()=>{pt=-1000},{passive:true});
 host.addEventListener('pointerdown',()=>{pt=-1000;qStart=qEnd},{passive:true});
 // Match the quadratic contour painted by drawTop/paintLedge. Its x is
 // linear between successive midpoints; the first half-segment and last line
 // reduce to linear interpolation. This reads what the pointer actually sees,
 // not the upcoming simulation height or the height before a previous swipe.
 function drawnTop(curve,q){
   const last=curve.length-1;
   if(q<=.5)return mix(curve[0],curve[1],clamp(q,0,.5));
   if(q>=last-.5)return mix(curve[last-1],curve[last],clamp(q-last+1,.5,1));
   const i=Math.floor(q+.5),t=q-i+.5,one=1-t;
   const a=(curve[i-1]+curve[i])*.5,b=(curve[i]+curve[i+1])*.5;
   return one*one*a+2*one*t*curve[i]+t*t*b;
 }
 function rimBottom(x,w){
   const d=Math.min(x,w-x);if(d>=R)return .14;
   // Invert the corner's quadratic using its actual x offsets (0, .45, 8).
   const t=(Math.sqrt(.81+4*(R-.9)*Math.max(0,d))-.9)/(2*(R-.9)),u=1-t;
   return u*u*R+u*t*1.6+t*t*.17;
 }
 function brushStamp(b,curve,left,w,base,radius,x0,y0,x1,y1,windowed){
   const dx=x1-x0,dy=y1-y0,len=Math.hypot(dx,dy),n=curve.length-1,span=w/n;
   if(len<.04)return;
   const pad=.56, low=base-(windowed?37:dock?DOCK_TOP:15), high=base+(windowed?R:dock?ledgeHeight-DOCK_TOP:0)+pad;
   // Crop the path to the snow strip before subdividing, even for sparse
   // high-speed events. No hit test (or kernel) runs on the rest of the scene.
   let a=0,z=1;
   if(!dx){if(x0<left-pad||x0>left+w+pad)return;}
   else{
     const j=(left-pad-x0)/dx,k=(left+w+pad-x0)/dx;
     a=Math.max(a,Math.min(j,k));z=Math.min(z,Math.max(j,k));
   }
   if(!dy){if(y0<low||y0>high)return;}
   else{
     const j=(low-y0)/dy,k=(high-y0)/dy;
     a=Math.max(a,Math.min(j,k));z=Math.min(z,Math.max(j,k));
   }
   if(z<=a)return;
   const parts=Math.min(120,Math.ceil((z-a)*Math.max(Math.abs(dx)/1.4,Math.abs(dy)/.58))),travel=(z-a)*len/parts;
   let contactTravel=0;
   for(let k=0;k<parts;k++){
     const t=a+(z-a)*(k+.5)/parts,x=x0+t*dx-left,y=y0+t*dy-base;
     const pitch=clamp(x/span,0,n);
     const bottom=windowed?rimBottom(x,w):dock?dockFoot(x):0;
     const top=!windowed&&dock?bottom-drawnDepth(pitch):drawnTop(curve,pitch),depth=bottom-top;
     if(depth<.12)continue;
     // No body-sized cursor rectangle. Only the hotspot and a subpixel
     // feather at the antialiased boundary are allowed to start an erosion.
     const inside=Math.min(y-top,bottom-y,x,w-x);
     if(inside<=-pad)continue;
     const e=travel*smooth(clamp((inside+pad)/.91,0,1));
     if(e<.00012)continue;
     contactTravel+=e;
     const lo=Math.max(0,Math.ceil((x-radius)/span)),hi=Math.min(n,Math.floor((x+radius)/span));
     for(let i=lo;i<=hi;i++){
       const reach=1-Math.abs(i*span-x)/radius;
       const dose=e*smooth(clamp(reach,0,1));
       if(dose<.00015)continue;
       b.weight[i]+=dose;b.lo=Math.min(b.lo,i);b.hi=Math.max(b.hi,i);
     }
   }
   if(contactTravel){
     b.travel+=contactTravel;
     if(Math.abs(dx)>.10)b.dir=Math.sign(dx);
   }
 }
 function spray(kind,x,y,vx,vy,born=performance.now()){
   const brush=kind<2,low=mobile.matches||level>0;
   const cap=brush?(low?34:56):(low?30:44);
   if(plumeCount>=plume.length||
      (brush?plumeLive[0]+plumeLive[1]:plumeLive[2]+plumeLive[3])>=cap)return false;
   const f=plume[plumeCount++];
   f.b=kind;f.x=x;f.y=y;f.tex=fleck(0,12)|0;
   f.vx=vx;f.vy=vy;f.g=fleck(193,335);
   // A fine bright core, a soft edge and an occasional larger individual flake.
   const z=fleck(0,1);
   f.size=z<.26?fleck(1.20,2.05):z<.83?fleck(2.05,3.67):fleck(3.6,5.20);
   f.alpha=fleck(.54,.98);f.born=born;f.life=brush?fleck(.34,.61):fleck(.36,.66);
   plumeLive[kind]++;plumeBorn[kind]++;
   return true;
 }
 function shedPowder(kind,x,y,mass,vx,vy){
   let n=Math.min(burstBudget,Math.floor(.55+mass*(kind===2?.53:.47)),kind===2?4:5);
   for(let j=0;j<n;j++){
     const px=x+fleck(-6.8,6.8),py=y+fleck(-3.9,1.3);
     // Keep the screen-space drift after release, rather than dragging the plume along.
     if(!spray(kind,px,py,vx+fleck(-65,65),vy+fleck(-118,-38)))break;
     burstBudget--;
   }
   if(plumeCount&&!brushRaf)brushRaf=requestAnimationFrame(brushTick);
 }
 function applyBrush(b,arr,windowed,left,w,base,t){
   if(b.hi<b.lo)return;
   let amount=0,x=0,y=0,lo=arr.length,hi=-1;
   const span=w/(arr.length-1),residue=windowed?.32:.16;
   for(let i=b.lo;i<=b.hi;i++){
     const h=arr[i],vol=Math.max(0,h-residue)*(1-Math.exp(-(windowed?.303:.251)*b.weight[i]));
     b.weight[i]=0;if(vol<.00008)continue;
     arr[i]-=vol;amount+=vol;x+=i*vol;y+=(windowed?foot[i]-h*.83:(dock?support[i]:0)-h*.64)*vol;
     if(windowed)vis[i]=arr[i]; // No additional lerp behind the actual cursor.
     lo=Math.min(lo,i);hi=Math.max(hi,i);
   }
   b.lo=arr.length;b.hi=-1;
   const travel=b.travel;b.travel=0;
   if(!amount)return;
   if(windowed){
     swept++;cursorMass+=amount;
     paintRim(Math.max(0,lo-2),Math.min(N-1,hi+2));brushCapPaints++;
   }else{
     floorSwept++;cursorFloorMass+=amount;
     paintLedge(Math.max(0,lo-2),Math.min(F-1,hi+2));brushFloorPaints++;
   }
   const timeGap=t-b.lastSeen;
   const fresh=timeGap>=0&&timeGap<=72;
   if(!fresh)b.credit=0;
   const elapsed=fresh?clamp(timeGap,0,34):BEAT;
   const flick=clamp(travel/Math.max(8,elapsed),0,.85);
   b.lastSeen=t;
   // Keep fractional emission value between genuine contacts rather than
   // withholding the whole plume for a 15.4 ms gate (2 or 3 display frames).
   // One opening kick; subsequent light emission is time-, not refresh-, based.
   b.credit+=amount*(windowed?.60:1.18)*(1+flick*.28)+Math.min(elapsed/BEAT,amount*4.2);
   const earned=Math.floor(b.credit);
   b.credit-=earned; // No stored burst if the existing particle pool is busy.
   const n=Math.min(7,earned);
   if(!n)return;
   const sx=left+span*x/amount,sy=base+y/amount;
   const spread=Math.min(6,elapsed*.42);
   for(let j=0;j<n;j++){
     const x=sx+fleck(-6.4,6.4),y=sy+fleck(-4.7,1.3);
     const vx=b.dir*(fleck(24,95)+flick*60)+fleck(-44,44);
     const born=t-spread*(n-j-1)/n;
     if(!spray(windowed?0:1,x,y,vx,fleck(-103,-35)-flick*15,born))break;
     cursorShots++;
   }
 }
 function clearPlumes(){
   for(const b of plumeBands){
     const d=b.dirty;if(d[2]>0)dustCtx.clearRect(d[0],d[1],d[2],d[3]);
     d[2]=0;
   }
 }
 const plumeBands=[rimBrush,barBrush,{dirty:[0,0,0,0]}];
 function paintPlumes(t){
   clearPlumes();
   for(let i=plumeCount-1;i>=0;i--){
     const f=plume[i],age=Math.max(0,(t-f.born)*.001);
     // Presentation follows the actual age since emission. A new flake must
     // never be integrated over time before it existed. Analytic drag/gravity
     // also avoids slowing then jumping when an actual refresh is missed.
     const drift=age*(1-age*(.32-.068*age));
     const cx=f.x+f.vx*drift,cy=f.y+age*(f.vy+age*f.g*.5);
     if(age>=f.life||cy>=H+f.size||cx<-f.size||cx>W+f.size){
       plumeLive[f.b]--;plume[i]=plume[--plumeCount];plume[plumeCount]=f;continue;
     }
     const r=f.size,x=cx-r,y=cy-r,d=plumeBands[Math.min(2,f.b)].dirty;
     dustCtx.globalAlpha=f.alpha*Math.min(1,.36+age*16,(f.life-age)*6.8);
     dustCtx.drawImage(atlas,f.tex*stride,0,stride,stride,x,y,r*2,r*2);
     const a=Math.floor(x-2),b=Math.floor(y-2),right=Math.ceil(x+r*2+2),bottom=Math.ceil(y+r*2+2);
     if(!d[2]){d[0]=a;d[1]=b;d[2]=right-a;d[3]=bottom-b;}
     else{
       const l=Math.min(d[0],a),u=Math.min(d[1],b);
       d[2]=Math.max(d[0]+d[2],right)-l;d[3]=Math.max(d[1]+d[3],bottom)-u;d[0]=l;d[1]=u;
     }
   }
   dustCtx.globalAlpha=1;brushDustPaints++;
 }
 function brushTick(t){
   brushRaf=0;if(!interactive)return;
   const start=probe?performance.now():0;
   const bx=originX+shownX+settling+capX,by=originY+shownY+capY;
   const windowed=hasWindow&&!panel.dataset.transitioning;
   while(qStart!==qEnd){
     const k=qStart*4,x0=brushInput[k],y0=brushInput[k+1],x1=brushInput[k+2],y1=brushInput[k+3];
     qStart=(qStart+1)%queueSize;
     if(windowed&&width>1&&Math.min(y0,y1)<=by+R+.6&&Math.max(y0,y1)>=by-37){
       brushStamp(rimBrush,profile,bx,width,by,12,x0,y0,x1,y1,true);
     }
     if(floorW>1&&Math.min(y0,y1)<=floorY+(dock?ledgeHeight-DOCK_TOP:.56)&&Math.max(y0,y1)>=floorY-(dock?DOCK_TOP:16)){
       brushStamp(barBrush,floorProfile,floorX,floorW,floorY,13,x0,y0,x1,y1,false);
     }
   }
   applyBrush(rimBrush,m,true,bx,width,by,t);applyBrush(barBrush,floor,false,floorX,floorW,floorY,t);
   if(plumeCount||dustWasPainted)paintPlumes(t);
   dustWasPainted=plumeCount>0;
   if(probe)report(t,0,0,performance.now()-start);
   if(plumeCount||qStart!==qEnd)brushRaf=requestAnimationFrame(brushTick);
 }
 function drag(vx,vy){
   vxDrag=vx;vyDrag=vy;dragFresh=performance.now();if(!dragging){dragging=true;panel.dataset.dragging='true'}
   if(!active&&(slidingDrag||Math.hypot(vx,vy)>=420))startScene();
 }
 function endDrag(){
   if(dragging)delete panel.dataset.dragging;
   if(panRaf){cancelAnimationFrame(panRaf);panRaf=0}
   commitPan();dragging=false;slidingDrag=false;vxDrag=vyDrag=0;
 }
 function paintDraggedCap(t){
   peelPaint=0;
   if(!interactive||!hasWindow||panel.dataset.transitioning){peelPaintAt=0;return;}
   const dt=peelPaintAt?clamp((t-peelPaintAt)*.001,0,.050):BEAT*.001;
   peelPaintAt=t;
   const pending=paintCap(t,false,1-Math.exp(-dt/.025));
   if(probe)report(t,0,0);
   if(peelPower>0||pending)peelPaint=requestAnimationFrame(paintDraggedCap);
   else peelPaintAt=0;
 }
 function stopPeel(){
   peelPower=0;peelVx=peelVy=peelSide=0;
   if(peelPaint)cancelAnimationFrame(peelPaint);
   peelPaint=peelPaintAt=0;
   for(const b of peelBins)b.m=b.x=b.y=0;
 }
 function dragStep(dt){
   const moving=dragging&&performance.now()-dragFresh<=92;
   const speed=moving?Math.hypot(vxDrag,vyDrag):0;
   if(!slidingDrag&&speed>=420)slidingDrag=true;
   if(slidingDrag&&speed<250)slidingDrag=false;
   if(!slidingDrag&&peelPower===0)return;
   const target=slidingDrag?clamp((speed-220)/850,.10,1):0;
   peelPower+=(target-peelPower)*(1-Math.exp(-dt/(target>peelPower?.040:.057)));
   if(!target&&peelPower<.025){
     peelPower=0;
     for(const b of peelBins)b.m=b.x=b.y=0;
     return;
   }
   const stiffness=1-Math.exp(-dt/.054);
   peelVx+=((moving?vxDrag:0)-peelVx)*stiffness;
   peelVy+=((moving?vyDrag:0)-peelVy)*stiffness;
   peelSide+=(clamp(peelVx/520,-1,1)-peelSide)*stiffness;
   peelPhase=(peelPhase+dt*(2.5+peelPower*5.7))%6.2831853;
   const a=clamp(.45-peelSide*.25+.15*Math.sin(peelPhase),.07,.91);
   const b=clamp(.69-peelSide*.25+.12*Math.sin(peelPhase+1.15),.13,.94);
   // Carry a smooth pressure patch along the trailing lip. Infinitesimal
   // losses add up between frames instead of erasing random blocks at once.
   const follow=clamp(Math.hypot(peelVx,peelVy)/Math.max(420,speed),0,1);
   // A quick reversal has to redirect the moving top layer before it can shed
   // more. This prevents a left-right zigzag from eating the whole pile.
   const rate=dt*peelPower*(2.35+3.50*peelPower)*.83*mix(.42,1,follow);
   let removed=0;
   for(let i=0;i<N;i++){
     const u=i/(N-1),h=m[i];
     if(h<=.62)continue;
     const pressure=.075+.83*smooth(clamp(1-Math.abs(u-a)/.30,0,1))+
       .43*smooth(clamp(1-Math.abs(u-b)/.23,0,1));
     const vol=(h-.62)*Math.min(.17,rate*pressure);
     if(vol<.00025)continue;
     const band=peelBins[Math.min(peelBins.length-1,Math.floor(u*peelBins.length))];
     band.m+=vol;band.x+=u*vol;band.y+=(foot[i]-vis[i]*.87)*vol;
     m[i]-=vol;removed+=vol;
   }
   if(removed>.0001){
     dragMass+=removed;capDirty=true;lastDragShed=sim;
     if(!peelPaint)peelPaint=requestAnimationFrame(paintDraggedCap);
   }
   // Snow which actually detached supplies the nearby airborne flakes. A bin
   // carries only a little residue to the next frame, never a timed slab.
   let batches=Math.min(2,dragEmitBudget);
   while(batches-->0){
     let bin=null;
     for(const q of peelBins)if(q.m>=(bin?bin.m:1.38))bin=q;
     if(!bin)break;
     const mass=bin.m,x=wx+width*bin.x/mass,y=wy+bin.y/mass;
     const vx=clamp(-peelVx*.103,-135,135),vy=clamp(-peelVy*.056,-55,37);
     const n=mass>6?2:1;
     for(let i=0;i<n;i++)spawn(x+rand(-4,4),y+rand(-3,1.5),rand(1.8,5.0),vx+rand(-30,30),vy+rand(-86,-39),i%2,mass/n);
     if(burstBudget)shedPowder(3,x,y,mass,vx,vy);
     dragEmitBudget--;dragBursts++;bin.m=bin.x=bin.y=0;
   }
 }
 function relax(dt){
   let changed=false;
   // Slope relaxation in both directions, with open neighbors at each end.
   // Keep most mass; only excess supported over the final rounded shoulder is released.
   const span=width/(N-1),k=Math.min(.30,dt*8),slope=span*.40;
   for(let pass=0;pass<2;pass++){
     for(let n=0;n<N-1;n++){
       const i=pass?N-2-n:n, diff=m[i]-m[i+1]+foot[i+1]-foot[i];
       const ex=Math.abs(diff)-slope;
       if(ex>0){const shift=Math.sign(diff)*ex*k*.43;
         const moved=shift>0?Math.min(m[i],shift):Math.max(-m[i+1],shift);
         m[i]-=moved;m[i+1]+=moved;changed=true;
       }
     }
   }
   for(let side=0;side<2;side++){
     const i=side?N-1:0,j=side?N-2:1;
     const q0=Math.max(0,m[i]-(1.45+span*.14)),q1=Math.max(0,m[j]-(5.9+span*.09));
     if(q0+q1<=.035)continue;
     const d0=q0*Math.min(.47,dt*8),d1=q1*Math.min(.23,dt*3.7);
     m[i]-=d0; m[j]-=d1;
     if(side)rightWater+=d0+d1;else leftWater+=d0+d1;
     changed=true;
   }
   for(let i=1;i<N-1;i++){
     // Very high isolated mounds relax into neighbors, without creating a straight hard ceiling.
     const hi=25.7 + Math.sin(i*.29)*2.25;
     if(m[i]>hi){const q=(m[i]-hi)*Math.min(.18,dt*5.2);m[i]-=q;m[i-1]+=q*.5;m[i+1]+=q*.5;changed=true}
   }
   if(changed)capDirty=true;
   if(spillClock>0)spillClock-=dt;
   if(spillClock<=0 && Math.max(leftWater,rightWater)>2.3 && nl<limit-9){
     const side=rightWater>leftWater,i=side?N-2:1, j=side?N-3:2;
     const extra1=Math.min(1.2,m[i]*.28),extra2=Math.min(1.50,m[j]*.24);
     m[i]-=extra1;m[j]-=extra2;capDirty=true;
     const amount=(side?rightWater:leftWater)+extra1+extra2;
     if(side)rightWater=0;else leftWater=0;
     emitLip(side,amount);slides++;slideMass+=amount;lastSlide=sim;slideSide=side?1:-1;spillClock=rand(.90,1.85);
   }
 }
 function shakeStep(t){
   if(!gesture)return;
   const g=gesture;if(nl>limit-9){gesture=null;return;}
   const age=Math.max(0,t-g.issued);
   // Let the casing take the initial impulse first; release most of the
   // same pile around the first push and rebound rather than all on click.
   const goal=Math.floor(N*smooth(clamp((age-14)/132,0,1)));
   const slip=g.dynamics?clamp(-kickPose(g.dynamics,age,true)*.19,-62,62):g.dir*-16;
   const drift=Math.abs(slip)>7?Math.sign(slip):-g.dir;
   let budget=8;
   while(budget-- && g.iter<goal){
     const i=(g.iter++*23+g.seed)%N,h=m[i],u=i/(N-1);
     const force=g.power*(.37+.42*Math.exp(-Math.pow((u-g.patch)*3.4,2))+.05*Math.sin(i*.64));
     const take=Math.max(0,h-.37)*force;
     if(take<.012)continue;
     m[i]-=take;
     manualMass+=take;capDirty=true;
     if((i+g.seed)%3===0&&take>.37&&burstBudget){
       shedPowder(2,wx+u*width,wy+foot[i]-h*.78,take,slip*.72,0);
     }
     if((i+g.seed)%4===0 && take>.23){
       const px=wx+u*width,py=wy+foot[i]-h*.78;
       const lateral=slip+drift*rand(7,20)+rand(-35,35);
       spawn(px,py,clamp(2.5+take*.49,2.5,6.5),lateral,rand(-107,-43),1,take*.65);
       if((i+g.seed)%8===0){
         spawn(px+rand(-8,8),py-2,rand(1.35,3.75),lateral+rand(-40,40),rand(-112,-28),0,take*.12);
         if((i+g.seed)%16===0)spawn(px+rand(-7,7),py-2,rand(2.1,4.8),lateral*.64,rand(-66,-33),0,take*.10);
       }
     }
   }
   if(g.iter>=N)gesture=null;
 }
 // A resolved shape with zero velocity at each turning point. One dominant
 // push, one small rebound, then rest. No underlying drag transform changes.
 function kickPose(k,age,velocity=false){
   if(age<=0)return velocity?0:k.carry;
   const last=kickTimes.length-1;
   if(age>=kickTimes[last])return 0;
   let i=0;while(age>=kickTimes[i+1])i++;
   const from=i===0?k.carry:k.arm*kickPeaks[i],to=k.arm*kickPeaks[i+1];
   const span=kickTimes[i+1]-kickTimes[i],u=(age-kickTimes[i])/span;
   return velocity?(to-from)*6*u*(1-u)*1000/span:mix(from,to,smooth(u));
 }
 function motion(t){return kick?kickPose(kick,t-kick.issued):0;}
 function setKick(x){
   if(x===settling)return;
   settling=x;win.style.transform=x?'translateX('+x.toFixed(3)+'px)':'';
 }
 function sampleKick(t){
   kickRaf=0;if(!kick||!interactive)return;
   setKick(motion(t));
   if(t-kick.issued<kickTimes[kickTimes.length-1])kickRaf=requestAnimationFrame(sampleKick);
   else{kick=null;setKick(0);}
 }
 function stopShake(){
   const offset=settling;
   kick=null;gesture=null;
   if(kickRaf)cancelAnimationFrame(kickRaf);
   kickRaf=0;setKick(0);return offset;
 }
 function step(dt,t){
   if(active){
     sim+=dt;gust-=dt;
     if(gust<=0){windTo=rand(-27,36);gust=rand(2.2,5.2)}
     wind+=(windTo-wind)*dt*.53;
   }
   const collide=hasWindow&&!panel.dataset.transitioning;
   if(collide){shakeStep(t);dragStep(dt)}else if(peelPower>0||peelPaint)stopPeel();
   if(active)for(let i=0;i<count;i++){
     const f=ambient[i],z=f.z;
     f.ox=f.x;f.oy=f.y;
     const sway=Math.sin(f.a+sim*f.rate);
     f.x+=dt*(f.dx+wind*(.66+.17*z)+sway*11);
     f.y+=dt*(f.v+Math.sin(f.a+sim*.65)*7);
     if(collide && f.y>wy-40 && f.oy<oldY+9 && Math.abs(wx-oldX)<60){
       // Sweep the falling particle against the moving, sloped surface.
       const u=clamp((f.x-wx)/width,0,1), v0=clamp((f.ox-oldX)/width,0,1);
       const s0=f.oy-(oldY+lipAt(foot,v0)-lipAt(m,v0)),s1=f.y-(wy+lipAt(foot,u)-lipAt(m,u));
       if(s0<0&&s1>=0){
         const at=s0/(s0-s1),hit=mix(f.ox,f.x,at)-mix(oldX,wx,at);
         if(hit>=0&&hit<=width){
           add(hit/width,3.4+f.s*.73);hits++;recycle(f);continue;
         }
       }
     }
     const shelf=landingY(f.x);
     if(f.y>=shelf&&(!dock||!overLedge(f.x)||f.oy<=shelf+1.5)){land(f.x,.71+f.s*.065);recycle(f);}
     else if(dock&&f.y>H+8)recycle(f);
     else if(f.x<-11)f.x=f.ox=W+9;else if(f.x>W+11)f.x=f.ox=-9;
   }
   if(active){stepCrystals(dt,collide);if(collide)relax(dt);if(dock)dockStep(dt);}
   oldX=wx;oldY=wy;
   for(let i=nl-1;i>=0;i--){
     const f=loose[i];f.age+=dt;f.ox=f.x;f.oy=f.y;
     if(f.lip>0 && !f.hasDetached){
       const u=Math.min(1,f.age/f.lip),progress=u*(.47+.53*u);
       const lip=f.side<0?-2.8:width+2.8, local=mix(f.local,lip,progress);
       f.x=wx+local;
       const shoulder=lipAt(foot,clamp(local/width,0,1))-lipAt(m,clamp(local/width,0,1))*.7;
       f.y=wy+mix(f.startY,shoulder,u*.90)+u*u*3.4;
       if(f.slideId===slides){traceX=f.x;traceY=f.y;traceV=(f.y-f.oy)/dt;}
       if(u>=1){
         f.hasDetached=true;f.vx=clamp((f.x-f.ox)/dt,-137,137);
         f.vy=clamp((f.y-f.oy)/dt,6,75);detaches++;
         if(nl<limit-6){spawn(f.x+f.side*.75,f.y-1.3,rand(1.6,2.45),f.vx*.7,f.vy*rand(.53,.91),0,f.volume*.10);}
       }
     }else{
       f.x+=f.vx*dt;f.y+=f.vy*dt;
       f.vy+=f.g*dt;f.vx+=(wind*.28-f.vx)*(f.kind===2?.82:.27)*dt;
       if(f.lip>0 && f.kind===1 && f.slideId===slides){traceX=f.x;traceY=f.y;traceV=f.vy}
       if(f.kind===1&&f.lip>0&&f.hasDetached&&!f.broke&&f.age>f.lip+.16){
         f.broke=true;f.s*=.84;
         for(let j=0;j<3;j++)spawn(f.x,f.y,rand(1.4,2.85),f.vx+rand(-23,24),f.vy*rand(.60,.92),0,f.volume*.12);
         f.volume*=.65;
       }
     }
     const ledgeY=dock&&f.noDeposit?H+f.s:landingY(f.x);
     if(f.y>=ledgeY+f.s*.22||f.age>f.end||f.x<-32||f.x>W+32){
       if(active&&f.y>=ledgeY&&f.kind!==2&&!f.noDeposit)land(f.x,f.volume*.48+.14);
       const end=loose[--nl];loose[nl]=f;loose[i]=end;
     }
   }
 }
 function drawTop(g,arr,x,y,w,n){
   const dx=w/(n-1);g.beginPath();g.moveTo(x,y+arr[0]);
   for(let i=1;i<n;i++)g.quadraticCurveTo(x+(i-1)*dx,y+arr[i-1],x+(i-.5)*dx,y+(arr[i-1]+arr[i])*.5);
   g.lineTo(x+w,y+arr[n-1]);
 }
 function paintCap(t,force=false,peelBlend=0){
   if(!hasWindow||panel.dataset.transitioning||!width||!shades||
      (!force&&!peelBlend&&(peelPaint||t-lastCap<(dragging||gesture||sim-lastDragShed<.24?13:29))))return false;
   let dirty=capDirty,peak=0,pending=false;
   for(let i=0;i<N;i++){
     const delta=m[i]-vis[i],diff=Math.abs(delta);
     if(diff>(peelBlend?.003:.012)){
       const blend=force?1:peelBlend||(delta<0?.75:.66);
       vis[i]+=delta*blend;dirty=true;
       if(peelBlend&&diff*(1-blend)>.006)pending=true;
     }
     peak=Math.max(peak,vis[i]);
   }
   if(!force&&!dirty)return false;
   capDirty=false;lastCap=t;capShade=Math.min(30,peak);
   paintRim(0,N-1);return pending;
 }
 function paintRim(lo,hi){
   if(!shades||!width)return;
   const span=width/(N-1),left=lo===0?0:BLEED+span*(lo-.5),right=hi===N-1?width+2*BLEED:BLEED+span*(hi+.5);
   // Round only the damage rectangle outward in backing pixels. The contour
   // itself (including the leading edge) retains its floating-point positions.
   const sx=cap.width/(width+2*BLEED),x0=Math.floor(left*sx)/sx,x1=Math.ceil(right*sx)/sx;
   const partial=lo>0||hi<N-1;if(partial){rim.save();rim.beginPath();rim.rect(x0,0,x1-x0,CAPHEIGHT);rim.clip();}
   rim.clearRect(x0,0,x1-x0,CAPHEIGHT);
   for(let i=Math.max(0,lo-2);i<=Math.min(N-1,hi+2);i++){
     const grain=Math.min(1,vis[i]*.27)*(.27*Math.sin(i*2.17)+.20*Math.sin(i*.83+.68));
     profile[i]=foot[i]-vis[i]+grain;
   }
   // The pile casts a short, local shadow onto the pale titlebar. Its lower edge varies
   // with pressure and height: there is no horizontal highlight or colored outline.
   rim.fillStyle=contactBrush;rim.beginPath();rim.moveTo(BLEED,CAPTOP+R);
   rim.quadraticCurveTo(BLEED+3,CAPTOP+.6,BLEED+R,CAPTOP);
   rim.lineTo(BLEED+width-R,CAPTOP);
   rim.quadraticCurveTo(BLEED+width-3,CAPTOP+.6,BLEED+width,CAPTOP+R);
   for(let i=N-2;i>0;i--){
     const x=width*i/(N-1), h=Math.max(0,vis[i]-.7);
     rim.quadraticCurveTo(BLEED+x+width/(N-1)*.40,CAPTOP+foot[i]+.4+Math.min(5.1,h*.55),BLEED+x,CAPTOP+foot[i]+.4+Math.min(5.1,h*.55));
   }
   rim.closePath();rim.fill();
   drawTop(rim,profile,BLEED,CAPTOP,width,N);
   // Bottom hugs the actual Windows 11 corner instead of a flat rectangle/blue bar.
   rim.lineTo(BLEED+width,CAPTOP+R);
   rim.quadraticCurveTo(BLEED+width-.45,CAPTOP+.80,BLEED+width-R,CAPTOP+.17);
   rim.quadraticCurveTo(BLEED+width*.51,CAPTOP+.08,BLEED+R,CAPTOP+.17);
   rim.quadraticCurveTo(BLEED+.45,CAPTOP+.80,BLEED,CAPTOP+R);rim.closePath();rim.fillStyle=shades[Math.floor(capShade)];rim.fill();
   const bias=capShade-Math.floor(capShade);
   if(bias>.01){rim.fillStyle=shades[Math.ceil(capShade)];rim.globalAlpha=bias;rim.fill();rim.globalAlpha=1;}
   if(granuleBrush){rim.fillStyle=granuleBrush;rim.globalAlpha=.75;rim.fill();rim.globalAlpha=1;}
   // Subtle matte grains inside the snow body, not a stroked silhouette.
   for(let i=Math.max(1,lo-1);i<=Math.min(N-2,hi+1);i++){
     const z=vis[i]; if(z<2.4)continue;
     const r=.29+(i%5)*.058,x=BLEED+width*(i+.23*Math.sin(i*2.57))/(N-1),y=CAPTOP+foot[i]-z*(.36+.24*Math.cos(i*1.99));
     rim.fillStyle=i%4===0?'rgba(122,152,173,.15)':'rgba(255,255,255,.67)';
     rim.beginPath();rim.arc(x,y,r,0,6.283);rim.fill();
   }
   if(partial)rim.restore();
 }
 function paintFloor(t,force=false){
   if(!floorShade||(!force&&(!floorDirty||t-lastFloor<88)))return;
   floorDirty=false;lastFloor=t;paintLedge(0,F-1);
 }
 // Monotone piecewise-cubic Hermite slopes: no invented extrema, pointed
 // vertices, Catmull-Rom overshoots or curled tips next to an empty cell.
 function slopeAt(i){
   if(i===0||i===F-1)return 0;
   const a=floor[i]-floor[i-1],b=floor[i+1]-floor[i];
   return a*b>0?2*a*b/(a+b):0;
 }
 function drawnDepth(q){
   const i=Math.min(F-2,Math.floor(q)),t=q-i,a=1-t;
   return paintScale*(a*a*((1+2*t)*floor[i]+t*tangent[i])+t*t*((3-2*t)*floor[i+1]-a*tangent[i+1]));
 }
 function paintDock(){
   if(!dockShape||!dockMaterial)return;
   const g=floorCtx,base=DOCK_TOP,w=floorW;
   paintScale=resizeScale(performance.now());
   let peak=0;
   for(let i=0;i<F;i++){
     tangent[i]=slopeAt(i);floorProfile[i]=support[i]-floor[i]*paintScale;
     peak=Math.max(peak,floor[i]*paintScale);
   }
   g.clearRect(0,0,w,ledgeHeight);
   if(peak<.015)return;
   const n=Math.max(2,Math.ceil(w/1.65)),dx=w/n;
   // Use the *same* analytic support for top and bottom, including subpixel
   // samples next to each vertical tangent. Zero depth closes to a single point.
   const top=(x)=>base+dockFoot(x)-drawnDepth(clamp(x/w*(F-1),0,F-1));
   const path=new Path2D();path.moveTo(0,top(0));path.lineTo(.25,top(.25));
   for(let j=1;j<n;j++){const x=j*dx;path.lineTo(x,top(x));}
   path.lineTo(w-.25,top(w-.25));path.lineTo(w,top(w));
   path.lineTo(w-.25,base+dockFoot(w-.25));
   for(let j=n-1;j>0;j--){const x=j*dx;path.lineTo(x,base+dockFoot(x));}
   path.lineTo(.25,base+dockFoot(.25));path.closePath();
   // Low-angle light: match Finder's off-white highlights and cold, dense
   // underside. There is deliberately no outline or edge-to-edge highlight.
   g.fillStyle=dockMaterial[clamp(Math.round(peak*.78),0,30)];g.fill(path);
   if(dockGrain){g.fillStyle=dockGrain;g.globalAlpha=.62;g.fill(path);g.globalAlpha=1;}
   dockPaintAt=sim;
 }
 function paintLedge(lo,hi){
   if(dock){paintDock();return;}
   const step=floorW/(F-1),sx=ledge.width/floorW;
   const left=lo===0?0:Math.floor(step*(lo-.5)*sx)/sx;
   const right=hi===F-1?floorW:Math.ceil(step*(hi+.5)*sx)/sx;
   const partial=lo>0||hi<F-1;
   if(partial){floorCtx.save();floorCtx.beginPath();floorCtx.rect(left,0,right-left,17);floorCtx.clip();}
   floorCtx.clearRect(left,0,right-left,17);
   for(let i=Math.max(0,lo-2);i<=Math.min(F-1,hi+2);i++)floorProfile[i]=-floor[i];
   floorCtx.beginPath();floorCtx.moveTo(0,17+floorProfile[0]);
   for(let i=1;i<F;i++)floorCtx.quadraticCurveTo((i-1)*step,17+floorProfile[i-1],(i-.5)*step,17+(floorProfile[i-1]+floorProfile[i])*.5);
   floorCtx.lineTo(floorW,17+floorProfile[F-1]);floorCtx.lineTo(floorW,17);floorCtx.lineTo(0,17);floorCtx.closePath();
   floorCtx.fillStyle=floorShade;floorCtx.fill();if(partial)floorCtx.restore();
 }
 function stamp(tex,x,y,r){
   ctx.drawImage(atlas,tex*stride,0,stride,stride,x-r,y-r,r*2,r*2);
 }
 function paintStill(){
   if(!W||!H)return;
   ctx.clearRect(0,0,W,H);
 }
 function paint(a,t){
   ctx.clearRect(0,0,W,H);
   const rx=originX+X+motion(t),ry=originY+Y,occlude=hasWindow&&!panel.dataset.transitioning;
   if(active)for(let i=0;i<count;i++){
     const p=ambient[i],x=mix(p.ox,p.x,a),y=mix(p.oy,p.y,a);
     if(y<-5||y>H+4)continue;
     const behind=occlude&&x>rx+2&&x<rx+width-2&&y>ry+4&&y<ry+height-3;
     if(behind&&p.z<2)continue;
     ctx.globalAlpha=layers[p.z]*p.alpha*(behind?.38:1);
     stamp(p.tex,x,y,p.s);
   }
   ctx.globalAlpha=1;
   paintFloor(t);
   for(let i=0;i<nl;i++){
     const p=loose[i],x=mix(p.ox,p.x,a),y=mix(p.oy,p.y,a);
     const behind=occlude&&x>rx+3&&x<rx+width-3&&y>ry+10&&y<ry+height-3;
     const fade=Math.min(1,p.age*22)*Math.min(1,Math.max(0,(p.end-p.age)*4.2));
     ctx.globalAlpha=fade*p.alpha*(p.kind===2?.23:behind?.76:.93);
     stamp(p.tex,x,y,p.kind===2?p.s*(1+p.age*1.35):p.s);
   }
   ctx.globalAlpha=1;paintCap(t);if(active)paintCrystals(a,t);
 }
 function report(t,work,dt,brushWork=0){
   if(!probe)return;
   probe({t,work,dt,brushWork,brushCapPaints,brushFloorPaints,brushDustPaints,brushInputs,plumeCount,plumeLive:[...plumeLive],plumeBorn:[...plumeBorn],peelPower,active,interactive,frames,hits,slides,slideMass,manualMass,sim,lastSlide,slideSide,
      slideStarted,detaches,traceX,traceY,traceV,tracks,swept,cursorMass,cursorShots,crystalCount,crystalHits,
      loose:nl,particles:count,ambientParticles:active?count:0,rebuilds,level,scale:ratio,intensity,floor:[...floor],floorSwept,cursorFloorMass,dragMass,dragBursts,dragging,slidingDrag,
      cap:[...m],visibleCap:hasWindow?[...profile]:null,visibleBar:[...floorProfile],capX,capY,peak:Math.max(...m),window:hasWindow?{x:wx,y:wy,w:width,h:height}:null,
      dock:dock?{x:floorX,y:floorY,width:floorW,radii:dockShape,baseline:[...support],sheds:[...dockFalls],wakeEvents:dockSweeps,paintTime:dockPaintAt}:null,
      surface:[scene.width,scene.height], onShake:!!kick,shakeOffset:settling,shakes:stage});
 }
 // Dedicated, uncapped compositor path for the window and its attached cap.
 // Only the latest pointer target reaches CSS; unrelated canvas settings never
 // decide whether a monitor refresh receives a new window transform.
 function samplePan(){panRaf=0;commitPan();}
 function commitPan(){
   if(shownX===X&&shownY===Y)return;
   shownX=X;shownY=Y;panel.style.transform=translate(X,Y);
 }
 // Pausing snowfall and suspending an offscreen/reduced-motion demo are
 // different states. The sky can stop while interactive powder is in flight.
 function skyOrEffects(){
   return interactive&&(active||nl>0||!!kick||peelPower>0||
     (!panel.hidden&&(!!gesture||(dragging&&performance.now()-dragFresh<92&&Math.hypot(vxDrag,vyDrag)>=250))));
 }
 function startScene(){
   if(id||!skyOrEffects())return;
   last=0;next=0;lag=0;id=requestAnimationFrame(tick);
 }
 function tick(t){
   id=0;if(!skyOrEffects()){paintStill();return;}
   if(!last){last=t-16.667;next=t}
   if(t>=next-1.9){
     const start=performance.now(),dt=t-last;last=t;
     if(t-next>24)next=t+BEAT;else next+=BEAT;
     lag+=Math.min(.054,Math.max(.0005,dt*.001));
     const shakeX=motion(t);
     setKick(shakeX);
     wx=originX+X+shakeX;wy=originY+Y;
     burstBudget=mobile.matches||level>0?8:12;dragEmitBudget=mobile.matches?3:5;
     while(lag>=STEP){step(STEP,t-(lag-STEP)*1000);lag-=STEP;}
     paint(lag/STEP,t);frames++;drawCounter++;
     if(t>clockAt){clockAt=t+30000;clock()}
     const work=performance.now()-start;
     mean=mean*.968+work*.032;jank=jank*.97+(dt>24?1:0)*.03;
     if(active&&t-shakeIssued>3100&&!gesture&&!slidingDrag&&nl<5 && drawCounter%96===0){
       busy=(mean>6.7 || jank>.25)?busy+1:0;
       good=(mean<3.5 && jank<.09)?good+1:0;
       if(busy>=2&&level<2){busy=0;good=0;level++;sizeLayers()}
       if(good>=8&&level>0){busy=0;good=0;level--;sizeLayers()}
     }
     report(t,work,dt);
   }
   if(skyOrEffects())id=requestAnimationFrame(tick);else paintStill();
 }
 function sync(){
   const available=observed&&!document.hidden&&!reduced.matches;
   const on=available&&enabled;
   const changed=interactive!==available||active!==on;
   interactive=available;active=on;
   host.dataset.snow=on?'live':available?'paused':'still';
   if(flakesLayer)flakesLayer.hidden=!on;
   if(!changed){
     if(!interactive&&observed&&!document.hidden){paintFloor(0,true);paintCap(0,true);paintStill();}
     return;
   }
   if(available){
     if(on)clock();
     else{
       // Remove sky pixels immediately, not the independent brush layer.
       // An existing shaken flake can finish its flight without landing new snow.
       paintFloor(0,true);if(!peelPaint)paintCap(0,true);
       if(nl)paint(1,performance.now());else paintStill();
       if(!skyOrEffects()&&id){cancelAnimationFrame(id);id=0;}
     }
     startScene();
   }else{
     endDrag();commitPan();if(id)cancelAnimationFrame(id);id=0;nl=0;stopShake();stopPeel();pt=-1000;qStart=qEnd;
     if(brushRaf)cancelAnimationFrame(brushRaf);brushRaf=0;dustWasPainted=false;plumeCount=0;plumeLive.fill(0);clearPlumes();
     for(const b of [rimBrush,barBrush]){b.credit=0;b.lastSeen=-1000;b.travel=0;}
     win.style.transform='';if(observed&&!document.hidden){paintFloor(0,true);paintCap(0,true);paintStill()}
   }
   report(performance.now(),0,0);
 }
 function shed(power=1,dir=1,animate=true,carry=0){
   if(!hasWindow||!width)return;
   stage++;shakeIssued=performance.now();
   const strength=clamp(power,.32,1), sign=Math.sign(dir)||1;
   if(interactive){
     let chosen=sign;
     if(animate){
       const left=Math.max(0,originX+X-2),right=Math.max(0,W-originX-X-width-2);
       if((sign>0?right:left)<10&&(sign>0?left:right)>10)chosen=-sign;
       const arm=chosen*Math.min(chosen>0?right:left,clamp(W*.013,9,17.5));
       kick={issued:shakeIssued,arm,carry};
       setKick(carry);
       if(!kickRaf)kickRaf=requestAnimationFrame(sampleKick);
     }
     gesture={power:strength,dir:chosen,issued:shakeIssued,dynamics:kick,iter:0,seed:(Math.random()*N)|0,patch:rand(.25,.75)};
     startScene();
   }else{
     for(let i=0;i<N;i++){const amount=Math.max(0,m[i]-.45)*strength*.55;m[i]-=amount;manualMass+=amount}
     paintCap(0,true);report(shakeIssued,0,0);
   }
 }
 cap.hidden=scene.hidden=ledge.hidden=dust.hidden=false;host.querySelector('.ground').hidden=true;
 host.dataset.snow='still';
 measure();
 report(performance.now(),0,0);
 new IntersectionObserver(([e])=>{observed=e.isIntersecting;sync()},{threshold:0}).observe(desktop);
 new ResizeObserver(measure).observe(desktop);
 new ResizeObserver(geometry).observe(panel);
 if(dock){
   new ResizeObserver(geometry).observe(dock);
   // Moving across monitors changes devicePixelRatio without resizing a CSS box.
   let densityQuery;
   const onDensity=()=>{densityQuery?.removeEventListener('change',onDensity);densityQuery=matchMedia('(resolution: '+devicePixelRatio+'dppx)');densityQuery.addEventListener('change',onDensity);geometry();};
   onDensity();
 }
 document.addEventListener('visibilitychange',sync);reduced.addEventListener('change',sync);
 mobile.addEventListener('change',()=>{sizeLayers();geometry()});
 return {shed,move(x,y){X=x;Y=y;if(dragging){if(!panRaf)panRaf=requestAnimationFrame(samplePan)}else{if(panRaf){cancelAnimationFrame(panRaf);panRaf=0}commitPan()}if(!active){wx=originX+X;wy=originY+Y}},geometry,setIntensity,drag,endDrag,setEnabled(value){enabled=value;sync()},
    stopShake};
};
