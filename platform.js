/* Resolve the edition before paint. Rendering never redirects or rewrites a URL. */
(() => {
  'use strict';
  const key = 'desktop_snow_platform';
  const valid = value => value === 'windows' || value === 'macos';
  const explicit = new URLSearchParams(location.search).get('platform');
  let saved;
  try { saved = localStorage.getItem(key); } catch (_) {}
  const ua = navigator.userAgent || '';
  const platform = navigator.userAgentData?.platform || navigator.platform || '';
  const mobile = navigator.userAgentData?.mobile || /Android|iPhone|iPod|iPad|CrOS|Mobile/i.test(ua) ||
    (/(Mac|Darwin)/i.test(platform) && navigator.maxTouchPoints > 1);
  const mac = !mobile && (/macOS|MacIntel|MacPPC|Mac68K/i.test(platform) || /Macintosh/i.test(ua));
  document.documentElement.dataset.platform = valid(explicit) ? explicit : valid(saved) ? saved : mac ? 'macos' : 'windows';
  if (valid(explicit)) {
    try { localStorage.setItem(key, explicit); } catch (_) {}
  }
})();