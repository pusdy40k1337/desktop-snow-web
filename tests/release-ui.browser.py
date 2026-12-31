#!/usr/bin/env python3
"""Local real Chromium release/availability QA; intercept API and media requests.
No binaries, production video or other external assets are downloaded."""
import argparse
import contextlib
import functools
import http.server
import json
import mimetypes
from pathlib import Path
import threading
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--browser', help='Chromium executable (defaults to Playwright Chromium)')
parser.add_argument('--out', type=Path, required=True)
args = parser.parse_args()
args.out.mkdir(parents=True, exist_ok=True)
checkout = Path(__file__).resolve().parents[1]
mac_live = 'const macReleasePublished = true;' in (checkout/'macos.js').read_text()
mac_asset = 'https://github.com/pusdy40k1337/desktop-snow/releases/download/v1.4.0/DesktopSnow-1.4.0-macOS-arm64.zip'
release_url = 'https://github.com/pusdy40k1337/desktop-snow/releases'
source_url = 'https://github.com/pusdy40k1337/desktop-snow'
video_url = 'https://desktop-snow.pages.dev/media/desktop-snow-showcase-v5.mp4'
tag = 'v1.4.0'
asset = lambda name: dict(name=name, state='uploaded', size=2*1024*1024,
                          browser_download_url=f'{release_url}/download/{tag}/{name}')
exe = asset('DesktopSnow-Setup-1.4.0.exe')
zip_file = asset('DesktopSnow-1.4.0-win64.zip')
release = dict(draft=False, prerelease=False, tag_name=tag, assets=[exe,zip_file])


class Pages(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def translate_path(self, path):
        if path.startswith('/desktop-snow-web/'):
            path = path[len('/desktop-snow-web'):]
        return super().translate_path(path)

    def copyfile(self, src, dst):
        with contextlib.suppress(BrokenPipeError, ConnectionResetError):
            super().copyfile(src, dst)


server = http.server.ThreadingHTTPServer(('127.0.0.1',0), functools.partial(Pages,directory=checkout))
threading.Thread(target=server.serve_forever,daemon=True).start()
base = f'http://127.0.0.1:{server.server_port}/desktop-snow-web/'
canonical = 'https://desktop-snow.pages.dev/'
csp = (checkout/'_headers').read_text().split('Content-Security-Policy: ',1)[1].splitlines()[0]
ua = {
    'windows': ('Win32','Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/145.0.0.0 Safari/537.36',0),
    'macos': ('MacIntel','Mozilla/5.0 (Macintosh; Intel Mac OS X 14_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/145.0.0.0 Safari/537.36',0),
    'linux': ('Linux x86_64','Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/145.0.0.0 Safari/537.36',0),
    'unknown': ('','UnknownBrowser/1.0',0),
    'iphone': ('iPhone','Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1',5),
    'ipad': ('MacIntel','Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15',5),
    'android': ('Linux armv8','Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/145.0.0.0 Mobile Safari/537.36',5),
    'android-tablet': ('Linux armv8','Mozilla/5.0 (Linux; Android 15; Pixel Tablet) AppleWebKit/537.36 Chrome/145.0.0.0 Safari/537.36',5),
    'android-hints': ('Linux x86_64','Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/145.0.0.0 Safari/537.36',5),
    'touch-windows': ('Win32','Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/145.0.0.0 Safari/537.36',10),
}
labels = {'en':('Coming soon','Download for Windows','Portable ZIP'),
          'ua':('Незабаром','Завантажити для Windows','Портативний ZIP'),
          'ru':('Скоро','Скачать для Windows','Портативный ZIP')}
results=[]


def context_for(browser,kind,width,height):
    plat, agent, touches=ua[kind]
    ctx=browser.new_context(viewport=dict(width=width,height=height),user_agent=agent,locale='en-US',
                            device_scale_factor=1, has_touch=touches>0)
    hints={'platform':'Android','mobile':False} if kind=='android-hints' else None
    hints_js=json.dumps(hints) if hints is not None else 'undefined'
    ctx.add_init_script(f"""
      Object.defineProperty(navigator,'platform',{{value:{json.dumps(plat)}}});
      Object.defineProperty(navigator,'userAgentData',{{value:{hints_js}}});
      Object.defineProperty(navigator,'maxTouchPoints',{{value:{touches}}});
      window.__deskSnowProbe = sample=>{{window.releaseSnowSample=sample}};
    """)
    return ctx


def serve_canonical(route,recordings):
    url=route.request.url
    path=urlparse(url).path
    if path.endswith('.mp4'):
        recordings.append(url)
        route.abort() # only prove source URL and on-demand behaviour
        return
    local=checkout/(path.lstrip('/') or 'index.html')
    if not local.is_file() or checkout not in local.resolve().parents:
        route.abort()
        return
    route.fulfill(path=str(local), content_type=mimetypes.guess_type(str(local))[0] or 'application/octet-stream',
                  headers={'Content-Security-Policy':csp,'Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'})


def verify(page,platform,language='en',mobile=False):
    page.wait_for_selector(f'html[data-platform={platform}] body.enhanced')
    soon, direct, portable=labels[language]
    assert page.locator('html').get_attribute('lang') == ('uk' if language=='ua' else language)
    assert page.locator('html').get_attribute('data-device') == ('mobile' if mobile else 'desktop')
    assert page.locator('link[rel=canonical]').count() == 1
    assert page.locator('link[rel=canonical]').get_attribute('href') == canonical
    title=page.title()
    description=page.locator('meta[name=description]').get_attribute('content')
    target='macOS' if platform=='macos' else 'Windows'
    assert 'Desktop Snow' in title and target in title
    assert 'Desktop Snow' in description and target in description
    if platform=='macos':
        assert page.locator('[data-mobile-pc]').count()==0
        guide = page.locator('.download [data-mac-install-guide]')
        assert guide.is_visible() and guide.get_attribute('href') == 'install-mac/'+{'ru':'index.html','ua':'uk.html','en':'en.html'}[language]
        if mac_live and not mobile:
            assert page.locator('a[data-mac-release]').count() == 2
            assert page.locator('.download [data-mac-release]').get_attribute('href') == mac_asset
        else:
            button = page.locator('.download [data-mac-coming-soon]')
            assert button.is_visible() and button.is_disabled() and button.get_attribute('href') is None
            assert button.inner_text()==({'en':'Available on Mac','ua':'Доступно на Mac','ru':'Доступно на Mac'}[language] if mac_live else soon)
        assert page.locator('[data-release-exe],[data-release-zip],[data-release-meta],[data-release-index],[data-release-verify]').count()==0
        hrefs=page.locator('a[href]').evaluate_all('els=>els.map(el=>el.getAttribute("href"))')
        assert all((mac_live and not mobile and h == mac_asset) or ('/releases' not in h and not h.endswith(('.exe','.zip'))) for h in hrefs),hrefs
        assert source_url in hrefs
        apps=page.locator('[data-dock-app]').evaluate_all('els=>els.map(el=>el.dataset.dockApp)')
        assert apps==['finder','snow','safari','settings'],apps
        assert page.locator('#spotlight,#search').count()==0
        assert page.locator('#watch-demo').count()==0
        assert page.locator('.answers details:first-child p').inner_text() != 'Setup installs for your account without admin rights. For Portable, extract the whole ZIP and open DesktopSnow.exe from that folder.'
    elif mobile:
        assert not page.locator('[data-mac-install-guide],[data-mac-release]').count()
        badge=page.locator('.download button[data-mobile-pc]')
        assert badge.count()==1 and badge.is_visible() and badge.is_disabled()
        assert badge.inner_text()==('Available on PC' if language=='en' else 'Доступно на ПК')
        assert badge.get_attribute('href') is None
        assert badge.evaluate('el=>{el.focus();return document.activeElement!==el}')
        assert page.locator('[data-release-exe],[data-release-zip],[data-release-index],[data-release-verify],[data-mac-coming-soon]').count()==0
        assert page.locator('[data-release-meta]').inner_text()==tag
        hrefs=page.locator('a[href]').evaluate_all('els=>els.map(el=>el.getAttribute("href"))')
        assert source_url in hrefs
        assert all('/releases' not in h and not h.endswith(('.exe','.zip')) for h in hrefs),hrefs
        assert not page.locator('[data-mac-install-guide],[data-mac-release]').count()
        assert page.locator('#search').is_visible()
        assert page.locator('#watch-demo').get_attribute('href')==video_url
    else:
        assert page.locator('[data-mobile-pc]').count()==0
        page.wait_for_function('(url)=>document.querySelector("[data-release-exe]").href===url',arg=exe['browser_download_url'])
        assert page.locator('[data-release-exe]').inner_text()==direct
        assert page.locator('[data-release-zip]').get_attribute('href')==zip_file['browser_download_url']
        assert page.locator('[data-release-zip]').inner_text()==portable
        assert page.locator('[data-release-meta]').inner_text().startswith(tag)
        assert page.locator('[data-release-verify]').get_attribute('href')==release_url+'/tag/'+tag
        assert page.locator('[data-mac-coming-soon]').count()==0
        assert page.locator('#search').is_visible()
        assert page.locator('#watch-demo').get_attribute('href')==video_url
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1')


with sync_playwright() as playwright:
    browser=playwright.chromium.launch(executable_path=args.browser,args=['--no-sandbox'])
    for origin_name,origin in [('pages-style',base),('cloudflare-style',canonical)]:
        for platform in ['windows','macos']:
            for width,height in [(1440,900),(390,844)]:
                context=context_for(browser,platform,width,height)
                page=context.new_page()
                api_calls=[]; recordings=[]; errors=[]
                page.on('pageerror',lambda e:errors.append(str(e)))
                def api(route):
                    api_calls.append(route.request.url)
                    if width<500: route.fulfill(status=429,body='{}',content_type='application/json')
                    else: route.fulfill(content_type='application/json',body=json.dumps(release))
                page.route('https://api.github.com/**',api)
                page.route('https://desktop-snow.pages.dev/**',lambda route:serve_canonical(route,recordings))
                page.goto(origin,wait_until='domcontentloaded')
                verify(page,platform)
                if platform=='macos':
                    assert api_calls==[]
                    page.wait_for_selector('.mac-walls[data-wallpaper=winter-yosemite]')
                else:
                    page.wait_for_function('window.releaseSnowSample!==undefined')
                    assert api_calls and all(url.endswith('/latest') for url in api_calls)
                shot=args.out/f'{origin_name}-{platform}-{width}.png'
                page.screenshot(path=str(shot),animations='disabled')
                assert recordings==[]
                # The availability controls and direct links localize without changing platform.
                for language in ['ua','ru','en']:
                    page.locator('#locale summary').click()
                    page.locator(f'[data-setlang={language}]').click()
                    verify(page,platform,language)
                    if page.locator('#locale').get_attribute('open') is not None:
                        page.locator('#locale summary').click()
                if platform=='macos':
                    file_menu=page.locator('.menu-commands details').filter(has=page.locator('summary[data-i18n="mac.file"]'))
                    file_menu.locator('summary').click()
                    if mac_live:
                        assert file_menu.locator('[data-mac-release]').get_attribute('href') == mac_asset
                    else:
                        assert file_menu.locator('[data-mac-coming-soon]').is_disabled()
                    assert file_menu.locator('a[data-i18n="faq.source"]').get_attribute('href')==source_url
                    file_menu.locator('summary').focus()
                    page.keyboard.press('ArrowDown')
                    assert page.evaluate('document.activeElement.matches("[data-mac-action=finder]")')
                    page.keyboard.press('ArrowDown')
                    assert page.evaluate('document.activeElement.matches(".mac-menu a")')
                    page.keyboard.press('Escape')
                    assert api_calls==[]
                elif origin_name=='cloudflare-style':
                    # The real player is opened only on the canonical host. We
                    # intentionally abort the original media request (not fetch music).
                    page.locator('#watch-demo').click()
                    page.wait_for_timeout(300)
                    assert page.locator('#viewer').evaluate('el=>el.open')
                    assert recordings and all(url==video_url for url in recordings)
                    page.keyboard.press('Escape')
                else:
                    assert page.locator('#watch-demo').get_attribute('target')=='_blank'
                # Manual selection wins even on this UA; it persists through a clean root reload.
                other='macos' if platform=='windows' else 'windows'
                page.locator('#task-personalization').click()
                page.locator(f'[data-platform-link={other}]').click()
                verify(page,other)
                page.goto(origin,wait_until='domcontentloaded')
                verify(page,other)
                assert not errors,errors
                results.append(dict(host=origin_name,platform=platform,viewport=[width,height],api_fixture='latest' if width>=500 else 'rate-limit',screenshot=str(shot),switch_persistence=True))
                print('PASS',origin_name,platform,width,height,flush=True)
                context.close()
        # Real device detection, independent of phone-sized desktop viewport.
        for kind in ['linux','unknown','touch-windows','iphone','ipad','android','android-tablet','android-hints']:
            mobile=kind in ['iphone','ipad','android','android-tablet','android-hints']
            width,height=(820,1180) if kind=='ipad' else (800,1280) if kind in ['android-tablet','android-hints'] else (390,844)
            context=context_for(browser,kind,width,height)
            page=context.new_page()
            api_calls=[]; recordings=[]; errors=[]
            page.on('pageerror',lambda e:errors.append(str(e)))
            def offline(route):
                api_calls.append(route.request.url)
                route.abort()
            page.route('https://api.github.com/**',offline)
            page.route('https://desktop-snow.pages.dev/**',lambda route:serve_canonical(route,recordings))
            page.goto(origin,wait_until='domcontentloaded')
            verify(page,'windows',mobile=mobile)
            if mobile:
                assert not api_calls
                shot=args.out/f'{origin_name}-{kind}-{width}.png'
                page.screenshot(path=str(shot),animations='disabled')
                for language in ['ua','ru','en']:
                    page.locator('#locale summary').click()
                    page.locator(f'[data-setlang={language}]').click()
                    verify(page,'windows',language,mobile=True)
                    if kind=='iphone' and language=='ru':
                        page.screenshot(path=str(args.out/f'{origin_name}-iphone-{width}-ru.png'),animations='disabled')
                    if page.locator('#locale').get_attribute('open') is not None:
                        page.locator('#locale summary').click()
                # The existing manual edition switch must never bypass the device
                # gate. Explicit Mac remains the Mac Soon preview on a phone.
                if kind=='ipad':
                    page.locator('#task-personalization').click()
                    page.locator('[data-platform-link=macos]').click()
                else:
                    page.goto(origin+'?platform=macos',wait_until='domcontentloaded')
                verify(page,'macos',mobile=True)
                page.goto(origin,wait_until='domcontentloaded')
                verify(page,'macos',mobile=True)
                page.goto(origin+'?platform=windows',wait_until='domcontentloaded')
                verify(page,'windows',mobile=True)
                assert not api_calls
            else:
                assert api_calls
            assert not recordings and not errors,errors
            results.append(dict(host=origin_name,platform=kind,detected='windows',device='mobile' if mobile else 'desktop',viewport=[width,height],api_fixture='not-requested' if mobile else 'offline'))
            print('PASS',origin_name,kind,'PC availability' if mobile else 'desktop fallback Windows',flush=True)
            context.close()
    browser.close()
server.shutdown()
(args.out/'release-ui-results.json').write_text(json.dumps(results,indent=2))
