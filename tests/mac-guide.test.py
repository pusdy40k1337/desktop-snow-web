#!/usr/bin/env python3
"""Cross-check local guide routes and CSP compatibility. No internet requests."""
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlsplit
import unittest

ROOT = Path(__file__).resolve().parents[1]

class Guide(HTMLParser):
    def __init__(self):
        super().__init__()
        self.tags = []
    def handle_starttag(self, tag, attrs):
        self.tags.append((tag, dict(attrs)))

class GuideTest(unittest.TestCase):
    def test_three_guides(self):
        for filename, lang in [('index.html','ru'),('uk.html','uk'),('en.html','en')]:
            with self.subTest(filename=filename):
                p = ROOT/'install-mac'/filename
                src = p.read_text()
                doc = Guide(); doc.feed(src)
                tags = doc.tags
                self.assertTrue(('html',{'lang':lang}) in tags)
                self.assertFalse(any(t in ('script','style','iframe') or 'style' in a for t,a in tags))
                self.assertTrue(any(t=='link' and a.get('href')=='guide.css' and a.get('rel')=='stylesheet' for t,a in tags))
                self.assertEqual([a['href'] for t,a in tags if t=='a' and a.get('aria-current')=='page'],[filename])
                self.assertTrue(any(t=='a' and a.get('href')=='../?platform=macos' for t,a in tags))
                for t,a in tags:
                    ref = a.get('src') or a.get('href')
                    if not ref or ref.startswith('#'): continue
                    url = urlsplit(ref)
                    if url.scheme:
                        self.assertEqual((url.scheme,url.netloc),('https','support.apple.com'))
                    else:
                        self.assertFalse(url.path.startswith('/'))
                        self.assertTrue((p.parent/url.path).exists(), ref)
                self.assertIn('Developer ID',src)
                self.assertIn('M1',src)
    def test_shared_styles(self):
        css = (ROOT/'install-mac'/'guide.css').read_text()
        self.assertIn('@media',css)
        self.assertNotIn('@import',css)
        self.assertNotIn('url(',css)
        self.assertIn("style-src 'self'",(ROOT/'_headers').read_text())

if __name__ == '__main__':
    unittest.main()
