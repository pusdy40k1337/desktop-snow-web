#!/usr/bin/env python3
"""Validate crawl discovery without making requests to production or media."""
from html.parser import HTMLParser
from pathlib import Path
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
from urllib.request import urlopen
from urllib.robotparser import RobotFileParser
import xml.etree.ElementTree as ET

root = Path(__file__).resolve().parents[1]
canonical = "https://desktop-snow.pages.dev/"
sitemap = canonical + "sitemap.xml"

class HomeMetadata(HTMLParser):
    def __init__(self):
        super().__init__()
        self.meta, self.canonical = {}, []
        self.title, self.h1 = [], []
        self.tag = None

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == 'meta' and a.get('name'):
            self.meta.setdefault(a['name'].lower(), []).append(a.get('content', ''))
        if tag == 'link' and a.get('rel') == 'canonical':
            self.canonical.append(a.get('href'))
        if tag in ('title', 'h1'):
            self.tag = tag

    def handle_data(self, data):
        if self.tag == 'title':
            self.title.append(data)
        elif self.tag == 'h1':
            self.h1.append(data)

    def handle_endtag(self, tag):
        if tag == self.tag:
            self.tag = None

page = HomeMetadata()
page.feed((root / "index.html").read_text(encoding="utf-8"))
assert page.canonical == [canonical], page.canonical
assert "Desktop Snow" in "".join(page.title) and "Windows" in "".join(page.title)
assert "Desktop Snow" in "".join(page.h1)
assert len(page.meta["description"]) == 1
assert "Windows 10 and 11" in page.meta["description"][0]
assert not any("noindex" in s.lower() or "nofollow" in s.lower()
               for key in ("robots", "googlebot") for s in page.meta.get(key, []))
robot = RobotFileParser(canonical + "robots.txt")
robot.parse((root / "robots.txt").read_text(encoding="utf-8").splitlines())
assert robot.site_maps() == [sitemap]
assert all(robot.can_fetch("Googlebot", canonical + path) for path in
           ("", "?platform=windows", "?platform=macos", "platform.js", "assets/evening.webp"))
urlset = ET.parse(root / "sitemap.xml").getroot()
ns = "{http://www.sitemaps.org/schemas/sitemap/0.9}"
assert urlset.tag == ns + "urlset"
assert [node.text for node in urlset.findall(f"{ns}url/{ns}loc")] == [canonical]
headers = (root / "_headers").read_text()
assert "/robots.txt\n  Content-Type: text/plain; charset=utf-8" in headers
assert "/sitemap.xml\n  Content-Type: application/xml; charset=utf-8" in headers
verification = list(root.glob("google*.html"))
assert len(verification) == 1, "Missing or duplicated Google ownership verification file."
assert verification[0].read_bytes().rstrip(b"\r\n") == (
    f"google-site-verification: {verification[0].name}".encode("ascii"))
print("PASS: canonical root, crawlable HTML title/H1/description, robots, one-URL XML sitemap and Google verification token.")

# Verify the files are actually present and served as files, not HTML fallback.
# Cloudflare explicitly sets these MIME types through the validated _headers;
# GitHub Pages and SimpleHTTPServer infer MIME by extension.
class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

server = ThreadingHTTPServer(('127.0.0.1', 0), partial(QuietHandler, directory=root))
worker = Thread(target=server.serve_forever, daemon=True)
worker.start()
try:
    origin = f"http://127.0.0.1:{server.server_port}/"
    for path, types in (("robots.txt", {"text/plain"}),
                        ("sitemap.xml", {"application/xml", "text/xml"}),
                        (verification[0].name, {"text/html"})):
        with urlopen(origin + path, timeout=5) as response:
            assert response.status == 200
            assert response.headers.get_content_type() in types
            assert response.read() == (root / path).read_bytes()
    print("PASS: local root robots.txt, sitemap.xml and verification file return exact bytes and correct MIME.")
finally:
    server.shutdown()
    server.server_close()
