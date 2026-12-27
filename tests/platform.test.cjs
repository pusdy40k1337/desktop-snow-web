const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const src=require('node:fs').readFileSync(require('node:path').join(__dirname,'..','platform.js'),'utf8');
function resolve(nav,query='',store=new Map()){
  const document={documentElement:{dataset:{}}};
  vm.runInNewContext(src,{document,navigator:nav,location:{search:query},URLSearchParams,
    localStorage:{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)}});
  return document.documentElement.dataset;
}
const open=(...args)=>resolve(...args).platform;
for(const [name,nav,want] of [
  ['Windows', {platform:'Win32',userAgent:'Windows NT 10.0'}, 'windows'],
  ['Mac Intel UA', {platform:'MacIntel',userAgent:'Macintosh; Intel Mac OS X'}, 'macos'],
  ['Mac UA hints', {userAgentData:{platform:'macOS',mobile:false}}, 'macos'],
  ['iPad desktop UA',{platform:'MacIntel',userAgent:'Macintosh',maxTouchPoints:5},'windows'],
  ['iPhone',{platform:'iPhone',userAgent:'iPhone; CPU iPhone OS like Mac OS X'},'windows'],
  ['Android',{userAgent:'Linux; Android 16; Mobile'},'windows'],
  ['ChromeOS',{userAgent:'X11; CrOS x86_64'},'windows'],
  ['Linux',{platform:'Linux x86_64',userAgent:'X11; Linux x86_64'},'windows'],
  ['Unknown',{},'windows']]){
  test('fresh platform: '+name,()=>assert.equal(open(nav),want));
}
test('explicit Windows on Mac persists at root; explicit Mac on Linux overrides it',()=>{
  const store=new Map(),mac={platform:'MacIntel'};
  assert.equal(open(mac,'?platform=windows',store),'windows');
  assert.equal(open(mac,'',store),'windows');
  assert.equal(open({},'?platform=macos',store),'macos');
  assert.equal(open({},'',store),'macos');
  assert.equal(open({},'?platform=unknown',store),'macos');
});

for(const [name,nav,want] of [
  ['iPhone', {platform:'iPhone',userAgent:'iPhone; CPU iPhone OS like Mac OS X'},'mobile'],
  ['iPadOS desktop UA', {platform:'MacIntel',userAgent:'Macintosh',maxTouchPoints:5},'mobile'],
  ['Android phone', {userAgent:'Linux; Android 16; Mobile'},'mobile'],
  ['Android tablet, no Mobile token', {userAgent:'Linux; Android 15; Tablet'},'mobile'],
  ['Android tablet desktop UA/hints', {userAgent:'X11; Linux x86_64',userAgentData:{platform:'Android',mobile:false}},'mobile'],
  ['mobile client hints', {userAgentData:{platform:'Unknown',mobile:true}},'mobile'],
  ['touch-enabled Windows', {platform:'Win32',userAgent:'Windows NT 10.0',maxTouchPoints:10,userAgentData:{platform:'Windows',mobile:false}},'desktop'],
  ['Mac without touch', {platform:'MacIntel',userAgent:'Macintosh',maxTouchPoints:0},'desktop'],
  ['ChromeOS fallback', {userAgent:'X11; CrOS x86_64'},'desktop'],
  ['Linux', {platform:'Linux x86_64'},'desktop']
]){
  test('physical device: '+name,()=>assert.equal(resolve(nav).device,want));
}
test('manual Mac or Windows selection never changes the physical mobile device',()=>{
  const store=new Map(), ipad={platform:'MacIntel',userAgent:'Macintosh',maxTouchPoints:5};
  for(const [query,platform] of [['?platform=macos','macos'],['','macos'],['?platform=windows','windows'],['','windows']]){
    const state=resolve(ipad,query,store);
    assert.equal(state.platform,platform);
    assert.equal(state.device,'mobile');
  }
});
