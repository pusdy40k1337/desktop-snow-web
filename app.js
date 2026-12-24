/* Desktop Snow: release links and support. No client dependencies. */
const DONATE_URL = 'https://ko-fi.com/yourname';

(function () {
  'use strict';

  const REPO = 'pusdy40k1337/desktop-snow';
  const RELEASES = 'https://github.com/' + REPO + '/releases';
  const mac = document.documentElement.dataset?.platform === 'macos';
  const API = 'https://api.github.com/repos/' + REPO + '/releases' + (mac ? '?per_page=100' : '/latest');
  const CACHE_KEY = 'desktop-snow-release-v4-' + (mac ? 'macos' : 'windows');
  const MAC_FILE = 'DesktopSnow-macOS-universal.zip';
  const MAC_TAG = 'v1.2.0-mac-pre';
  const CACHE_TTL = 15 * 60 * 1000;

  function each(selector, action) {
    document.querySelectorAll(selector).forEach(action);
  }

  function validateAsset(asset, tag, expectedName) {
    const url = RELEASES + '/download/' + tag + '/' + expectedName;
    if (!asset || asset.name !== expectedName || asset.state !== 'uploaded' ||
        !Number.isSafeInteger(asset.size) || asset.size <= 0 || asset.browser_download_url !== url) return null;
    return { name: expectedName, size: asset.size, state: 'uploaded', browser_download_url: url };
  }

  function selectRelease(release) {
    if (!release || release.draft !== false || typeof release.prerelease !== 'boolean' ||
        !Array.isArray(release.assets)) return null;
    const tag = release.tag_name;
    if (typeof tag !== 'string' || tag.length > 64 || !/^v\d+\.\d+\.\d+(?:-[a-zA-Z0-9.-]+)?$/.test(tag)) return null;
    const pick = name => release.assets.map(a => validateAsset(a, tag, name)).find(Boolean);
    if (mac) {
      const primary = pick(MAC_FILE);
      return primary ? { tag, primary, prerelease: release.prerelease } : null;
    }
    if (release.prerelease || !/^v\d+\.\d+\.\d+$/.test(tag)) return null;
    const version = tag.slice(1), exe = pick('DesktopSnow-Setup-' + version + '.exe');
    const zip = pick('DesktopSnow-' + version + '-win64.zip');
    return exe || zip ? { tag, primary: exe || zip, zip: exe && zip, prerelease: false } : null;
  }

  // Verified public binaries stay usable offline or when the unauthenticated API is limited.
  // Never use Windows binaries bundled with a Mac prerelease.
  function shippedRelease() {
    const tag = mac ? MAC_TAG : 'v1.3.4';
    const asset = (name,size) => ({name, size, state:'uploaded', browser_download_url:RELEASES+'/download/'+tag+'/'+name});
    return selectRelease({tag_name:tag, draft:false, prerelease:mac, assets:mac ? [asset(MAC_FILE,673511)] :
      [asset('DesktopSnow-Setup-1.3.4.exe',2630083), asset('DesktopSnow-1.3.4-win64.zip',769566)]});
  }

  function readCache() {
    try {
      const cached = JSON.parse(sessionStorage.getItem(CACHE_KEY));
      if (cached && Number.isFinite(cached.at) && cached.at <= Date.now() && Date.now() - cached.at < CACHE_TTL) {
        return selectRelease({tag_name:cached.tag, draft:false, prerelease:cached.prerelease, assets:[cached.primary,cached.zip]});
      }
    } catch (_) {
      // A private browsing profile may disallow storage; use the API instead.
    }
    return null;
  }

  async function fetchRelease() {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 6000);
    try {
      const options = {
        signal: controller.signal,
        credentials: 'omit',
        redirect: 'error',
        referrerPolicy: 'no-referrer'
      };
      const latest = await fetch(API, options);
      // Do not automatically downgrade when the current release cannot be validated.
      if (!latest.ok) return shippedRelease();
      const data = await latest.json();
      if (!mac) return selectRelease(data);
      // GitHub's list is newest first. Skip drafts and Windows-only releases.
      if (!Array.isArray(data)) return null;
      let page = data, number = 1;
      while (true) {
        for (const record of page) {
          const release = selectRelease(record);
          if (release) return release;
        }
        if (page.length < 100) return shippedRelease();
        const next = await fetch(API + '&page=' + ++number, options);
        if (!next.ok) return shippedRelease();
        page = await next.json();
        if (!Array.isArray(page)) return null;
      }
    } catch (_) {
      // Use the verified platform-specific snapshot when GitHub is unreachable.
      return shippedRelease();
    } finally {
      clearTimeout(timeout);
    }
  }

  const { t, locale } = DesktopSnowI18n;
  let currentRelease = shippedRelease();

  function formatSize(bytes) {
    const number = (value, digits = 0) => new Intl.NumberFormat(locale(), {
      minimumFractionDigits: digits, maximumFractionDigits: digits
    }).format(value);
    const unit = (value, digits, key) => number(value, digits) + '\u00a0' + t(key);
    if (bytes < 1024) return unit(bytes, 0, 'units.b');
    if (bytes < 1024 * 1024) return unit(Math.round(bytes / 1024), 0, 'units.kb');
    return unit(bytes / (1024 * 1024), 1, 'units.mb');
  }

  function renderRelease() {
    const release = currentRelease;
    const primary = release?.primary;
    const zip = release?.zip;
    each('[data-release-exe]', link => {
      link.href = primary ? primary.browser_download_url : (mac ? RELEASES + '/tag/' + MAC_TAG : RELEASES);
      const label = link.querySelector('[data-release-exe-label]');
      const key = mac ? (primary ? (release.prerelease ? 'mac.getPre' : 'mac.getStable') : 'mac.fallback')
                      : (primary ? 'downloads.direct' : 'downloads.fallback');
      if (label) label.textContent = t(key);
    });
    each('[data-release-zip]', link => {
      link.hidden = !zip;
      if (zip) link.href = zip.browser_download_url;
      else link.removeAttribute('href');
    });
    each('[data-release-meta]', el => {
      el.textContent = primary ? release.tag + ' · ' + (mac ? 'ZIP · ' : '') + formatSize(primary.size) : '';
      el.hidden = !release;
    });
    each('[data-release-index]', link => { link.href = RELEASES; });
    each('[data-release-verify]', link => { link.href = release ? RELEASES + '/tag/' + release.tag : (mac ? RELEASES + '/tag/' + MAC_TAG : RELEASES); });
  }

  async function initRelease() {
    const cached = readCache();
    if (cached) {
      currentRelease = cached;
      renderRelease();
      return;
    }
    const release = await fetchRelease();
    if (release) {
      try { sessionStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), ...release })); } catch (_) {}
    }
    currentRelease = release;
    renderRelease();
  }

  function init() {
    DesktopSnowI18n.init(renderRelease);
    renderRelease();
    const donateUrl = new URL(DONATE_URL);
    const donateReady = donateUrl.origin === 'https://ko-fi.com' &&
      donateUrl.pathname.length > 1 && donateUrl.pathname.replace(/\/$/, '') !== '/yourname';
    each('[data-donate]', link => {
      if (donateReady) {
        link.href = DONATE_URL;
        link.removeAttribute('aria-disabled');
        link.removeAttribute('tabindex');
      } else {
        link.removeAttribute('href');
        link.setAttribute('role', 'link');
        link.setAttribute('aria-disabled', 'true');
        link.setAttribute('tabindex', '-1');
      }
    });
    each('[data-donate-status]', el => { el.hidden = donateReady; });

    initRelease();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
