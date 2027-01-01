#!/usr/bin/env python3
"""Exercise the local Mac release gate and guides, without fetching release files."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
from threading import Thread
from playwright.sync_api import sync_playwright
args=argparse.ArgumentParser()
args.add_argument('--browser')
args=args.parse_args()
checkout = Path(__file__).resolve().parents[1]
api = 'https://api.github.com/repos/pusdy40k1337/desktop-snow-mac/releases/latest'
name = 'DesktopSnow-1.4.2-macOS-arm64.zip'
asset = 'https://github.com/pusdy40k1337/desktop-snow-mac/releases/download/v1.4.2/' + name
release = {'tag_name':'v1.4.2','draft':False,'prerelease':False,'assets':[{
    'name':name,'browser_download_url':asset,'state':'uploaded','size':100}]}
csp = (checkout/'_headers').read_text().split('Content-Security-Policy: ',1)[1].splitlines()[0]
class Pages(SimpleHTTPRequestHandler):
    def log_message(self,*args): pass
    def translate_path(self,path):
        return super().translate_path(path.removeprefix('/desktop-snow-web'))
    def end_headers(self):
        self.send_header('Content-Security-Policy',csp)
        super().end_headers()
server=ThreadingHTTPServer(('127.0.0.1',0),partial(Pages,directory=checkout))
Thread(target=server.serve_forever,daemon=True).start()
try:
    with sync_playwright() as pw:
        b=pw.chromium.launch(executable_path=args.browser,args=['--no-sandbox'])
        for sub in ['/','/desktop-snow-web/']:
            for mobile in [False,True]:
                for lang,filename in [('en','en.html'),('uk','uk.html'),('ru','index.html')]:
                    opts=dict(locale=lang,viewport=dict(width=390 if mobile else 1280,height=840))
                    if mobile: opts.update(user_agent='Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile/15E148 Safari/604.1',has_touch=True)
                    ctx=b.new_context(**opts)
                    ctx.route(api,lambda route:route.fulfill(json=release))
                    p=ctx.new_page(); errors=[]
                    p.on('pageerror',lambda e:errors.append(str(e)))
                    p.on('console',lambda m:errors.append(m.text) if m.type=='error' else None)
                    url=f'http://127.0.0.1:{server.server_port}{sub}'
                    p.goto(url+'?platform=macos')
                    assert p.locator('html').get_attribute('data-device')==('mobile' if mobile else 'desktop')
                    assert p.locator('html').get_attribute('lang').split('-')[0]==lang
                    guide=p.locator('.download [data-mac-install-guide]')
                    assert guide.is_visible() and guide.get_attribute('href')=='install-mac/'+filename
                    if not mobile:
                        p.locator('.download [data-mac-release]').wait_for()
                        assert p.locator('[data-mac-release]').count()==2
                        assert '1.4.2' in p.locator('.download [data-mac-release]').inner_text()
                        assert all(x==asset for x in p.locator('[data-mac-release]').evaluate_all('links=>links.map(a=>a.href)'))
                    else:
                        assert not p.locator('[data-mac-release]').count()
                        assert p.locator('.download button[data-mac-coming-soon]').is_disabled()
                        assert p.locator('.download button[data-mac-coming-soon]').get_attribute('href') is None
                    assert p.locator('#watch-demo,[data-release-exe],[data-release-zip]').count()==0
                    assert p.evaluate('document.documentElement.scrollWidth <= innerWidth + 1')
                    guide.click()
                    p.wait_for_url(url+'install-mac/'+filename,wait_until='load')
                    p.wait_for_function('document.images.length>0 && Array.from(document.images).every(i=>i.complete&&i.naturalWidth>0)')
                    assert p.url==url+'install-mac/'+filename
                    assert p.evaluate('Array.from(document.images).every(i=>i.complete&&i.naturalWidth>0)')
                    assert p.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
                    assert p.evaluate('Array.from(document.styleSheets).some(s=>s.cssRules.length>10)')
                    assert not errors, errors
                    ctx.close()
        b.close()
finally: server.shutdown()
print("PASS: stable Mac fixture; 2 URL roots, desktop/mobile, 3 locales, Apple Silicon link gating and guides under production CSP.")
