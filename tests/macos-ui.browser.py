#!/usr/bin/env python3
"""Browser smoke test for the real Pages-style route; no production requests or downloads.

With Python Playwright installed: python tests/macos-ui.browser.py --browser /path/to/chromium
"""
import argparse
import contextlib
import functools
import http.server
import json
from pathlib import Path
import threading
from playwright.sync_api import sync_playwright

args = argparse.ArgumentParser(description=__doc__)
args.add_argument('--browser', help='Chromium executable (defaults to Playwright Chromium)')
args = args.parse_args()
checkout = Path(__file__).resolve().parents[1]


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


server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Pages, directory=checkout))
threading.Thread(target=server.serve_forever, daemon=True).start()
base = f'http://127.0.0.1:{server.server_port}/desktop-snow-web/'
tag, exe = 'v1.3.4', 'DesktopSnow-Setup-1.3.4.exe'
windows = {'tag_name': tag, 'draft': False, 'prerelease': False, 'assets': [{
    'name': exe, 'state': 'uploaded', 'size': 2630083,
    'browser_download_url': f'https://github.com/pusdy40k1337/desktop-snow/releases/download/{tag}/{exe}'
}]}

with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=args.browser, args=['--no-sandbox'])
    for width, height in [(1440, 900), (390, 844)]:
        context = browser.new_context(viewport={'width': width, 'height': height}, locale='en-US')
        page = context.new_page()
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.route('https://api.github.com/**', lambda route: route.fulfill(
            content_type='application/json', body=json.dumps([] if 'per_page' in route.request.url else windows)))
        page.goto(base+'?platform=macos', wait_until='domcontentloaded')
        page.wait_for_selector('body.enhanced')
        page.wait_for_selector('.mac-walls[data-wallpaper=winter-yosemite]')
        assert not page.locator('.edition-picker').is_visible()
        assert page.locator('.primary').get_attribute('href').endswith('DesktopSnow-macOS-universal.zip')

        dock = page.locator('.task-center')
        apps = dock.locator('[data-dock-app]')
        assert apps.evaluate_all('els => els.map(el => el.dataset.dockApp)') == [
            'finder', 'snow', 'safari', 'settings']
        assert page.locator('#search,#spotlight,[data-mac-action=search]').count() == 0
        dock_box = dock.bounding_box()
        assert abs(dock_box['x']+dock_box['width']/2-width/2) < 1
        assert dock.evaluate('el => getComputedStyle(el).borderTopLeftRadius') == '21px'
        # The divider must remain between Safari and Settings as icons translate.
        safari = dock.locator('[data-dock-app=safari]')
        divider, gear = dock.locator('.dock-divider'), page.locator('#task-personalization')
        for el in [apps.nth(0), safari, gear]:
            initial = el.bounding_box()
            el.hover()
            page.wait_for_timeout(450)
            grown = el.bounding_box()
            assert grown['width'] > initial['width']*1.3
            assert abs(grown['y']+grown['height']-initial['y']-initial['height']) < 1
            assert abs(dock.bounding_box()['width']-dock_box['width']) < 1
            prev, div, foll = safari.bounding_box(), divider.bounding_box(), gear.bounding_box()
            assert prev['x']+prev['width'] <= div['x'] < foll['x']
            page.mouse.move(width/2, height/2)
            page.wait_for_timeout(500)
            assert abs(el.bounding_box()['width']-initial['width']) < .1
        canvas = page.locator('#taskbar-snow').bounding_box()
        assert abs(canvas['x']-dock_box['x']) < 1
        assert abs(canvas['width']-dock_box['width']) < 1

        page.locator('#start').click()
        assert page.locator('#mac-snow-panel').is_visible()
        page.keyboard.press('Escape')
        gear.click()
        page.wait_for_selector('#personalization[data-open]')
        page.locator('input[name=appearance][value=dark]').check()
        page.locator('input[name=wallpaper][value=arctic-night]').check()
        page.wait_for_selector('.mac-walls[data-wallpaper=arctic-night]')
        page.keyboard.press('Escape')

        page.locator('#center').click()
        assert page.locator('#center').get_attribute('aria-pressed') == 'true'
        page.locator('#center').click()
        assert page.locator('#center').get_attribute('aria-pressed') == 'false'
        page.locator('#minimize').click()
        page.wait_for_selector('#float[hidden]', state='attached')
        page.locator('#task').click()
        page.wait_for_selector('#float:not([data-transitioning])')
        page.locator('#close').click()
        page.wait_for_selector('#float[hidden]', state='attached')
        page.locator('#task').click()
        page.wait_for_selector('#float:not([data-transitioning])')

        page.locator('#task-personalization').click()
        page.locator('[data-platform-link=windows]').click()
        page.wait_for_selector('html[data-platform=windows] body.enhanced')
        assert page.locator('html').get_attribute('data-theme') == 'dark'
        assert page.locator('.primary').get_attribute('href').endswith('.exe')
        assert not page.locator('.edition-picker').is_visible()
        page.locator('#task-personalization').click()
        page.locator('[data-platform-link=macos]').click()
        page.wait_for_selector('.mac-walls[data-wallpaper=arctic-night]')
        page.goto(base+'?platform=windows', wait_until='domcontentloaded')
        page.wait_for_selector('html[data-platform=windows] body.enhanced')
        # Windows retains its original taskbar search and filtering.
        page.locator('#search').click()
        page.wait_for_selector('#start-menu:not([hidden])')
        search = page.locator('#query')
        assert search.evaluate('el => el === document.activeElement')
        search.fill('GitHub')
        assert page.locator('#start-menu li:not([hidden])').count() == 1
        assert page.locator('#start-menu li:not([hidden])').inner_text() == 'GitHub'
        search.fill('no such setting 281')
        assert page.locator('#no-matches').is_visible()
        page.keyboard.press('Escape')
        page.wait_for_selector('#start-menu', state='hidden')
        assert not errors, errors
        print('PASS macOS UI, including platform round-trip:', width, '×', height, flush=True)
        context.close()
    browser.close()
