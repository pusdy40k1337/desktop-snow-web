const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { runInNewContext } = require('node:vm');
const assert = require('node:assert/strict');
const { test } = require('node:test');

const script = ['i18n.js', 'app.js'].map(file => readFileSync(join(__dirname, '..', file), 'utf8')).join('\n');
const api = 'https://api.github.com/repos/pusdy40k1337/desktop-snow/releases';
const releases = 'https://github.com/pusdy40k1337/desktop-snow/releases';
const asset = (name, tag = 'v1.4.0') => ({
  name, state:'uploaded', size: 2 * 1024 * 1024, browser_download_url: releases + '/download/' + tag + '/' + name
});
const legacy = asset('DesktopSnow.exe');
const installer = asset('DesktopSnow-Setup-1.4.0.exe');
const zip = asset('DesktopSnow-1.4.0-win64.zip');
const release = { draft:false, prerelease:false, tag_name: 'v1.4.0', assets: [legacy, zip, installer] };
const response = (status, data) => ({ status, ok: status === 200, json: async () => data });

async function openPage(fetch, storage = new Map(), prefs = new Map(), platform = 'windows', device = 'desktop') {
  const selectors = ['exe', 'zip', 'meta', 'index', 'verify', 'donate', 'donate-status'];
  const nodes = Object.fromEntries(selectors.map(id => [id, {
    attrs: {}, href: '#', hidden: false, label: {},
    querySelector() { return this.label; },
    removeAttribute(name) { delete this[name]; },
    setAttribute(name, value) { this.attrs[name] = value; },
    remove() { this.removed=true; delete this.href; }
  }]));
  const langButtons = Object.fromEntries(['en', 'ua', 'ru'].map(lang => [lang, {
    dataset: { setlang: lang }, attrs: {},
    setAttribute(name, value) { this.attrs[name] = value; },
    addEventListener(name, listener) { this[name] = listener; }
  }]));
  const doc = { lang: 'en', dataset: {platform,device} };
  const title = { dataset: { i18n: 'hero.lead' } };
  const status = { dataset: { i18n: 'mac.comingSoon' } };
  const pcStatus = { dataset: { i18n: 'downloads.pcOnly' }, remove() { this.removed=true; } };
  const image = { alt: '', getAttribute: () => 'features.alt', setAttribute(name, value) { this[name] = value; } };
  runInNewContext(script, {
    document: {
      readyState: 'complete',
      documentElement: doc,
      querySelector: () => null,
      querySelectorAll(selector) {
        const key = selector.match(/^\[data-(?:release-)?(.+)\]$/)?.[1];
        if (key === 'setlang') return Object.values(langButtons);
        if (key === 'i18n') return pcStatus.removed ? [title,status] : [title,status,pcStatus];
        if (key === 'mobile-pc') return pcStatus.removed ? [] : [pcStatus];
        if (key === 'i18n-alt') return [image];
        return nodes[key] && !nodes[key].removed ? [nodes[key]] : [];
      }
    },
    localStorage: { getItem: key => prefs.get(key) ?? null, setItem: (key, value) => prefs.set(key, value) },
    sessionStorage: { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) },
    fetch, AbortController, setTimeout, clearTimeout, URL
  });
  await new Promise(setImmediate);
  return { nodes, storage, prefs, doc, langButtons, title, status, pcStatus, image };
}

const macFile = asset('DesktopSnow-macOS-universal.zip','v1.2.0-mac-pre');
const macRelease = {tag_name:'v1.2.0-mac-pre', draft:false, prerelease:true, assets:[macFile,legacy]};
test('Windows uses uploaded Setup and portable from stable, verifies tag and revalidates cache', async () => {
  const requests=[],fetch=async (url,options)=>{requests.push(url);assert.equal(options.credentials,'omit');return response(200,release);};
  const {nodes,storage}=await openPage(fetch);
  assert.equal(nodes.exe.href,installer.browser_download_url);
  assert.equal(nodes.zip.href,zip.browser_download_url);
  assert.equal(nodes.meta.textContent,'v1.4.0 · 2.0\u00a0MB');
  assert.equal(nodes.verify.href,releases+'/tag/v1.4.0');
  assert.equal(nodes.index.href,releases);
  assert.equal(nodes.donate.attrs['aria-disabled'],'true');
  await openPage(fetch,storage);
  assert.deepEqual(requests,[api+'/latest']);
  const [key]=storage.keys(),old=JSON.parse(storage.get(key));
  old.at-=15*60*1000;storage.set(key,JSON.stringify(old));
  await openPage(fetch,storage);
  assert.equal(requests.length,2);
});
test('rejects invalid URLs, draft/preview Windows binaries and mismatched names',async()=>{
  for(const bad of [
    {...release,prerelease:true},{...release,draft:true},
    {...release,assets:[{...installer,browser_download_url:'https://example.org/file.exe'}]},
    {...release,assets:[{...installer,size:0}]},{...release,assets:[{...installer,state:'processing'}]},
    macRelease,{...release,assets:[legacy]}
  ]){
    const {nodes}=await openPage(async()=>response(200,bad));
    assert.equal(nodes.exe.href,installer.browser_download_url);assert.equal(nodes.zip.href,zip.browser_download_url);
  }
});
test('Mac does not query, cache or expose any release, regardless of API or cached data',async()=>{
  const storage=new Map(), prefs=new Map();
  await openPage(async()=>response(200,release),storage,prefs);
  const before=Array.from(storage.entries());
  for(const reply of [macRelease, release,
      {...release,tag_name:'v2.0.0',assets:[asset(macFile.name,'v2.0.0')]}]){
    let calls=0;
    const {nodes,status}=await openPage(async()=>{calls++;return response(200,reply);},storage,prefs,'macos');
    assert.equal(calls,0);assert.equal(nodes.exe.href,'#');assert.equal(status.textContent,'Coming soon');
    assert.deepEqual(Array.from(storage.entries()),before);
  }
});
test('verified Windows snapshot works when rate-limited or offline, without publishing inaccurate sizes',async()=>{
  for (const fetch of [async()=>{throw Error('offline')},async()=>response(429)]) {
    const {nodes}=await openPage(fetch);
    assert.equal(nodes.exe.href,installer.browser_download_url);
    assert.equal(nodes.zip.href,zip.browser_download_url);
    assert.equal(nodes.meta.textContent,'v1.4.0');
    assert.equal(nodes.verify.href,releases+'/tag/v1.4.0');
  }
});
test('switching locale preserves platform and localizes the Mac availability',async()=>{
  const {nodes,prefs,doc,langButtons,title,status}=await openPage(
    ()=>assert.fail('Mac must not request releases'),new Map(),new Map(),'macos');
  assert.equal(status.textContent,'Coming soon');
  langButtons.ua.click();assert.equal(doc.lang,'uk');assert.equal(status.textContent,'Незабаром');
  assert.match(title.textContent,/Dock/);langButtons.ru.click();
  assert.equal(status.textContent,'Скоро');assert.equal(nodes.exe.href,'#');
  assert.equal(prefs.get('ds_lang'),'ru');
});
test('stale API/cache and Mac-only latest never downgrade the published Windows link',async()=>{
  const oldTag='v1.3.4', oldAssets=[asset('DesktopSnow-Setup-1.3.4.exe',oldTag),asset('DesktopSnow-1.3.4-win64.zip',oldTag)];
  const old={...release,tag_name:oldTag,assets:oldAssets};
  const storage=new Map([['desktop-snow-release-v5-windows',JSON.stringify({
    at: Date.now(), tag:oldTag, prerelease:false, primary:oldAssets[0], zip:oldAssets[1]
  })]]);
  let calls=0;
  const {nodes}=await openPage(async()=>{calls++;return response(200,old);},storage);
  assert.equal(calls,1);assert.equal(nodes.exe.href,installer.browser_download_url);
  const macLatest={...release,tag_name:'v2.0.0',assets:[asset(macFile.name,'v2.0.0')]};
  assert.equal((await openPage(async()=>response(200,macLatest))).nodes.exe.href,installer.browser_download_url);
});
test('a newer valid stable Windows release still supersedes the shipped snapshot',async()=>{
  const tag='v1.5.0',newExe=asset('DesktopSnow-Setup-1.5.0.exe',tag),newZip=asset('DesktopSnow-1.5.0-win64.zip',tag);
  const {nodes}=await openPage(async()=>response(200,{...release,tag_name:tag,assets:[newExe,newZip]}));
  assert.equal(nodes.exe.href,newExe.browser_download_url);
  assert.equal(nodes.zip.href,newZip.browser_download_url);
  assert.equal(nodes.verify.href,releases+'/tag/'+tag);
});

test('offline snapshot cache never trusts stored download URLs',async()=>{
  const storage=new Map();
  await openPage(async()=>response(429),storage);
  const [key]=storage.keys(),record=JSON.parse(storage.get(key));
  record.primary.browser_download_url='https://example.org/file.exe';
  storage.set(key,JSON.stringify(record));
  const {nodes}=await openPage(()=>assert.fail('fresh fallback cache'),storage);
  assert.equal(nodes.exe.href,installer.browser_download_url);
  assert.equal(nodes.meta.textContent,'v1.4.0');
});

test('mobile Windows removes all release actions, keeps v1.4.0, localizes PC-only status and never reads API/cache',async()=>{
  const storage=new Map();
  await openPage(async()=>response(200,release),storage);
  const before=Array.from(storage.entries());
  const {nodes,pcStatus,langButtons,doc}=await openPage(
    ()=>assert.fail('mobile must not query releases'),storage,new Map(),'windows','mobile');
  assert.equal(pcStatus.textContent,'Available on PC');
  assert.equal(nodes.meta.textContent,'v1.4.0');
  for(const key of ['exe','zip','index','verify']){
    assert.equal(nodes[key].removed,true);assert.equal(nodes[key].href,undefined);
  }
  langButtons.ua.click();assert.equal(doc.lang,'uk');assert.equal(pcStatus.textContent,'Доступно на ПК');
  langButtons.ru.click();assert.equal(pcStatus.textContent,'Доступно на ПК');
  assert.deepEqual(Array.from(storage.entries()),before);
});
test('forced Mac on mobile remains Coming soon, desktop Windows does not retain a mobile CTA',async()=>{
  const macPage=await openPage(()=>assert.fail('Mac must not query releases'),new Map(),new Map(),'macos','mobile');
  assert.equal(macPage.status.textContent,'Coming soon');assert.equal(macPage.pcStatus.removed,true);
  const desktop=await openPage(async()=>response(200,release));
  assert.equal(desktop.pcStatus.removed,true);
  assert.equal(desktop.nodes.exe.href,installer.browser_download_url);
});
