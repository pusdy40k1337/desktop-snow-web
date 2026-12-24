const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { runInNewContext } = require('node:vm');
const assert = require('node:assert/strict');
const { test } = require('node:test');

const script = ['i18n.js', 'app.js'].map(file => readFileSync(join(__dirname, '..', file), 'utf8')).join('\n');
const api = 'https://api.github.com/repos/pusdy40k1337/desktop-snow/releases';
const releases = 'https://github.com/pusdy40k1337/desktop-snow/releases';
const asset = (name, tag = 'v1.3.3') => ({
  name, state:'uploaded', size: 2 * 1024 * 1024, browser_download_url: releases + '/download/' + tag + '/' + name
});
const legacy = asset('DesktopSnow.exe');
const installer = asset('DesktopSnow-Setup-1.3.3.exe');
const zip = asset('DesktopSnow-1.3.3-win64.zip');
const release = { draft:false, prerelease:false, tag_name: 'v1.3.3', assets: [legacy, zip, installer] };
const response = (status, data) => ({ status, ok: status === 200, json: async () => data });

async function openPage(fetch, storage = new Map(), prefs = new Map(), platform = 'windows') {
  const selectors = ['exe', 'zip', 'meta', 'index', 'verify', 'donate', 'donate-status'];
  const nodes = Object.fromEntries(selectors.map(id => [id, {
    attrs: {}, href: '#', hidden: false, label: {},
    querySelector() { return this.label; },
    removeAttribute(name) { delete this[name]; },
    setAttribute(name, value) { this.attrs[name] = value; }
  }]));
  const langButtons = Object.fromEntries(['en', 'ua', 'ru'].map(lang => [lang, {
    dataset: { setlang: lang }, attrs: {},
    setAttribute(name, value) { this.attrs[name] = value; },
    addEventListener(name, listener) { this[name] = listener; }
  }]));
  const doc = { lang: 'en', dataset: {platform} };
  const title = { dataset: { i18n: 'hero.lead' } };
  const image = { alt: '', getAttribute: () => 'features.alt', setAttribute(name, value) { this[name] = value; } };
  runInNewContext(script, {
    document: {
      readyState: 'complete',
      documentElement: doc,
      querySelector: () => null,
      querySelectorAll(selector) {
        const key = selector.match(/^\[data-(?:release-)?(.+)\]$/)?.[1];
        if (key === 'setlang') return Object.values(langButtons);
        if (key === 'i18n') return [title];
        if (key === 'i18n-alt') return [image];
        return nodes[key] ? [nodes[key]] : [];
      }
    },
    localStorage: { getItem: key => prefs.get(key) ?? null, setItem: (key, value) => prefs.set(key, value) },
    sessionStorage: { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) },
    fetch, AbortController, setTimeout, clearTimeout, URL
  });
  await new Promise(setImmediate);
  return { nodes, storage, prefs, doc, langButtons, title, image };
}

const macFile = asset('DesktopSnow-macOS-universal.zip','v1.2.0-mac-pre');
const macRelease = {tag_name:'v1.2.0-mac-pre', draft:false, prerelease:true, assets:[macFile,legacy]};
test('Windows uses uploaded Setup and portable from stable, verifies tag and revalidates cache', async () => {
  const requests=[],fetch=async (url,options)=>{requests.push(url);assert.equal(options.credentials,'omit');return response(200,release);};
  const {nodes,storage}=await openPage(fetch);
  assert.equal(nodes.exe.href,installer.browser_download_url);
  assert.equal(nodes.zip.href,zip.browser_download_url);
  assert.equal(nodes.meta.textContent,'v1.3.3 · 2.0\u00a0MB');
  assert.equal(nodes.verify.href,releases+'/tag/v1.3.3');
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
    assert.equal(nodes.exe.href,releases);assert.equal(nodes.zip.hidden,true);
  }
});
test('Mac looks past newer Windows tags, never offers their ZIP, and separates cache keys',async()=>{
  const storage=new Map();
  await openPage(async()=>response(200,release),storage);
  const fetch=async url=>{assert.equal(url,api+'?per_page=100');return response(200,[release,macRelease]);};
  const {nodes}=await openPage(fetch,storage,new Map(),'macos');
  assert.equal(nodes.exe.href,macFile.browser_download_url);
  assert.equal(nodes.exe.label.textContent,'Download macOS prerelease');
  assert.equal(nodes.zip.hidden,true);assert.equal(nodes.verify.href,releases+'/tag/'+macRelease.tag_name);
  assert.equal(storage.size,2);
  assert.equal((await openPage(()=>assert.fail('cache hit'),storage,new Map(),'macos')).nodes.exe.href,macFile.browser_download_url);
});
test('future published stable universal Mac release replaces prerelease and changes the label',async()=>{
  const newer=asset(macFile.name,'v2.0.0');
  const {nodes}=await openPage(async()=>response(200,[{...release,tag_name:'v2.0.0',assets:[newer]},macRelease]),new Map(),new Map(),'macos');
  assert.equal(nodes.exe.href,newer.browser_download_url);assert.equal(nodes.exe.label.textContent,'Download for macOS');
});
test('verified platform-specific snapshot works when rate-limited or offline',async()=>{
  for (const fetch of [async()=>{throw Error('offline')},async()=>response(429)]) {
    assert.equal((await openPage(fetch)).nodes.exe.href,releases+'/download/v1.3.4/DesktopSnow-Setup-1.3.4.exe');
    assert.equal((await openPage(fetch,new Map(),new Map(),'macos')).nodes.exe.href,macFile.browser_download_url);
  }
});
test('switching locale preserves the current platform, asset and prerelease disclosure',async()=>{
  const {nodes,prefs,doc,langButtons,title}=await openPage(async()=>response(200,[macRelease]),new Map(),new Map(),'macos');
  langButtons.ua.click();assert.equal(doc.lang,'uk');assert.match(nodes.exe.label.textContent,/передреліз/);
  assert.match(title.textContent,/Dock/);langButtons.ru.click();
  assert.match(nodes.exe.label.textContent,/предрелиз/);assert.equal(nodes.exe.href,macFile.browser_download_url);
  assert.equal(prefs.get('ds_lang'),'ru');
});

test('Mac can find its newest asset beyond the first page of Windows-only releases',async()=>{
  const calls=[];
  const {nodes}=await openPage(async url=>{
    calls.push(url);return response(200,url.endsWith('&page=2')?[macRelease]:Array(100).fill(release));
  },new Map(),new Map(),'macos');
  assert.equal(calls.length,2);assert.equal(nodes.exe.href,macFile.browser_download_url);
});
