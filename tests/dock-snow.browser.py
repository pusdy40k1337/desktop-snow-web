#!/usr/bin/env python3
"""Exercise the actual ?platform=macos entry point offline with Python Playwright.

    python tests/dock-snow.browser.py --browser /path/to/chromium --out /tmp/snow-qa

Default: 300 seconds of continuous simulated snowfall delivered via browser
animation callbacks (no tab reload or time jumps). Add --wall for a normal
unmodified animation clock. Install playwright and Chromium separately.
"""
import argparse
import contextlib
import functools
import http.server
import json
import math
import os
from pathlib import Path
import threading
from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--browser', default=os.environ.get('BROWSER_BINARY'))
parser.add_argument('--out', type=Path, default=Path('/tmp/desktop-snow-check'))
parser.add_argument('--project', type=Path, default=Path(__file__).resolve().parents[1])
parser.add_argument('--wall', action='store_true')
parser.add_argument('--dpr', type=float, default=2)
args = parser.parse_args()
args.out.mkdir(parents=True, exist_ok=True)


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def copyfile(self, src, dst):
        with contextlib.suppress(BrokenPipeError, ConnectionResetError):
            super().copyfile(src, dst)


server = http.server.ThreadingHTTPServer(
    ('127.0.0.1', 0), functools.partial(QuietHandler, directory=str(args.project.resolve()))
)
threading.Thread(target=server.serve_forever, daemon=True).start()
origin = f'http://127.0.0.1:{server.server_port}/'

# No internals are called or set. The test clock dispatches the callbacks that
# the live page registered, with consecutive frame timestamps. The existing
# read-only snow probe observes actual output; the browser renders every path.
PROBE = """
let seed=4628641;
Math.random=()=>(seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
window.__deskSnowProbe=sample=>{window.sample=sample;};
"""
CLOCK = """
let tick=1000, queue=new Map, sequence=0;
window.requestAnimationFrame=cb=>(queue.set(++sequence,cb),sequence);
window.cancelAnimationFrame=id=>queue.delete(id);
Object.defineProperty(performance,'now',{value:()=>tick});
window.framesToRun=n=>{while(n-->0){
  tick+=1000/60;const batch=queue;queue=new Map;
  for(const cb of batch.values())cb(tick);
}};
"""


def photograph(page, label, *, crop_edges=False):
    box = page.locator('.bar .task-center').bounding_box()
    x, y, w, h = (box[key] for key in ('x', 'y', 'width', 'height'))
    clips = {'dock': (x-14, y-35, w+28, h+43)}
    if crop_edges:
        clips.update(left=(x-6, y-28, 73, 58), right=(x+w-67, y-28, 73, 58))
    for subject, (left, top, width, height) in clips.items():
        page.screenshot(path=str(args.out / f'{label}-{subject}.png'), clip={
            'x': left, 'y': top, 'width': width, 'height': height
        })


def summary(sample):
    h = sample['floor']
    return dict(seconds=round(sample['sim'], 2), peak=round(max(h), 2),
                mean=round(sum(h)/len(h), 2), tips=[h[0], h[-1]],
                spills=sample['dock']['sheds'], frames=sample['frames'])


def check_geometry(page, sample):
    dock = sample['dock']
    depths, support = sample['floor'], dock['baseline']
    assert depths[0] == depths[-1] == 0 and min(depths) >= 0
    assert max(depths) < 30
    dx = dock['width']/(len(depths)-1)
    # No curled ends: the top must rise towards the interior over both corners.
    for source, radius in ((range(len(depths)), dock['radii'][0]),
                           (reversed(range(len(depths))), dock['radii'][2])):
        outer = [support[i]-depths[i] for i in list(source)[:1+int(radius/dx)]]
        assert all(a >= b-.12 for a, b in zip(outer, outer[1:])), outer
    # Verify backing pixels against CSS geometry, not only the reported model.
    errors = page.evaluate("""() => {
      const s=window.sample, c=document.querySelector('#taskbar-snow');
      const dock=document.querySelector('.bar .task-center').getBoundingClientRect();
      const box=c.getBoundingClientRect(),g=c.getContext('2d');
      const rgba=g.getImageData(0,0,c.width,c.height).data;
      const sx=c.width/box.width,sy=c.height/box.height,origin=dock.y-box.y;
      let unsupported=0,missing=0;
      for(let i=3;i<s.floor.length-3;i++){
        const x=Math.min(c.width-1,Math.round(i*box.width/(s.floor.length-1)*sx-.5));
        const base=origin+s.dock.baseline[i],h=s.floor[i];
        // Allow one physical pixel of antialiasing plus slope across that pixel.
        if(rgba[4*(x+Math.min(c.height-1,Math.ceil((base+1.6)*sy))*c.width)+3]>3)unsupported++;
        if(h>3&&rgba[4*(x+Math.floor((base-h*.40)*sy)*c.width)+3]<110)missing++;
      }
      return {unsupported,missing,widthError:Math.abs(box.width-dock.width),
        xError:Math.abs(box.left-dock.left)};
    }""")
    assert errors['unsupported'] == errors['missing'] == 0, errors
    assert errors['widthError'] < .3 and errors['xError'] < .3, errors


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=args.browser,
                                 args=['--no-sandbox', '--disable-dev-shm-usage'])
    page = browser.new_page(viewport={'width': 1366, 'height': 830},
                            device_scale_factor=args.dpr, reduced_motion='no-preference')
    page.route('**/*', lambda r: r.continue_() if r.request.url.startswith(origin) else r.abort())
    errors = []
    page.on('pageerror', lambda exc: errors.append(str(exc)))
    page.add_init_script(PROBE + ('' if args.wall else CLOCK))
    page.goto(origin+'?platform=macos', wait_until='domcontentloaded')
    page.wait_for_function("document.querySelector('#demo').dataset.snow==='live'", polling=50)
    records = []
    previous = 0
    for seconds in (10, 30, 60, 300):
        if args.wall:
            page.wait_for_function('s=>window.sample?.sim>=s', arg=seconds, polling=350,
                                   timeout=15*60*1000)
        else:
            for offset in range(previous, seconds, 3):
                page.evaluate('framesToRun', min(3, seconds-offset)*60)
        sample = page.evaluate('window.sample')
        check_geometry(page, sample)
        records.append(summary(sample))
        print(records[-1], flush=True)
        photograph(page, f'{seconds}s', crop_edges=seconds == 60)
        previous = seconds
    assert records[1]['mean'] > records[0]['mean'] + 1
    assert records[2]['peak'] > 13
    assert min(records[-1]['spills']) > 0
    (args.out / 'observations.json').write_text(json.dumps(records, indent=2)+'\n')
    if not args.wall:
        def step(n=1):
            page.evaluate('framesToRun', n)

        box = page.locator('.bar .task-center').bounding_box()
        x, y, width = box['x'], box['y'], box['width']
        # Move a real browser cursor across the actual snow body.
        old = page.evaluate('window.sample')
        for dx in range(-33, 34, 3):
            page.mouse.move(x+width/2+dx, y-2.5)
            step()
        brushed = page.evaluate('window.sample')
        assert brushed['cursorFloorMass'] > old['cursorFloorMass']
        assert brushed['plumeBorn'][1] > old['plumeBorn'][1]
        # Browser input timestamps are real even when the simulation is accelerated.
        # Under CI load, a coalesced stroke need not cross the exact center bin;
        # check the most-eroded bin INSIDE the actual stroke, then that same bin's refill.
        n = len(brushed['floor'])
        contacted = [i for i in range(n) if abs((i/(n-1)-.5)*width) <= 33]
        center = max(contacted, key=lambda i: old['floor'][i]-brushed['floor'][i])
        assert brushed['floor'][center] < old['floor'][center]-.5
        photograph(page, 'brushed')
        for _ in range(15):
            step(60)
        assert page.evaluate('window.sample.floor')[center] > brushed['floor'][center]+1

        # Magnification response should be LOCAL. In standalone pre-UI builds
        # dispatch the documented animation event; combined builds use hover.
        old = page.evaluate('window.sample')
        icon = page.locator('[data-dock-app="snow"]')
        if icon.count():
            element = icon.bounding_box()
            page.mouse.move(element['x']+element['width']/2, element['y']+element['height']/2)
        else:
            page.evaluate("x=>dispatchEvent(new CustomEvent('desktop-snow:dock-motion',"
                          "{detail:{x,scale:1.5}}))", x+width*.32)
        step(28)
        wake = page.evaluate('window.sample')
        assert wake['dock']['wakeEvents'] > old['dock']['wakeEvents']
        assert abs(wake['dock']['y']-old['dock']['y']) < .01
        # Input-reflow test: force an actual border-box size change and observe
        # the new area immediately, before new accumulation can mask a reset.
        def surface_area(s):
            return sum(s['floor'])*s['dock']['width']/(len(s['floor'])-1)

        page.locator('.bar .task-center').evaluate(
            "e=>e.style.width=(e.getBoundingClientRect().width+56)+'px'")
        page.wait_for_timeout(90)
        step(3)
        resized = page.evaluate('window.sample')
        assert resized['dock']['width'] > wake['dock']['width']+25
        assert math.isclose(surface_area(wake), surface_area(resized), rel_tol=.025)
        page.emulate_media(reduced_motion='reduce')
        # Wait for the browser's media-change listener, not a wall-clock delay.
        page.locator('#demo[data-snow=still]').wait_for()
        frozen = page.evaluate('window.sample.frames')
        step(120)
        assert page.evaluate('window.sample.frames') == frozen
        assert page.locator('#demo').get_attribute('data-snow') == 'still'
    assert not errors, errors
    browser.close()
print('PASS: no detached painted pixels, monotone edges, bounded growth and gravity-driven spill.')
