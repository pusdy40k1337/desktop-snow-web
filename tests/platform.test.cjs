const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const src=require('node:fs').readFileSync(require('node:path').join(__dirname,'..','platform.js'),'utf8');
function open(nav,query='',store=new Map()){
  const document={documentElement:{dataset:{}}};
  vm.runInNewContext(src,{document,navigator:nav,location:{search:query},URLSearchParams,
    localStorage:{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)}});
  return document.documentElement.dataset.platform;
}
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
