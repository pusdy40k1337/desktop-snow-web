/* Desktop Snow: release links and support. No client dependencies. */
const DONATE_URL = 'https://ko-fi.com/yourname';

(function () {
  'use strict';

  const REPO = 'pusdy40k1337/desktop-snow';
  const RELEASES = 'https://github.com/' + REPO + '/releases';
  const mac = document.documentElement.dataset?.platform === 'macos';
  const mobilePC = !mac && document.documentElement.dataset?.device === 'mobile';
  const API = 'https://api.github.com/repos/' + REPO + '/releases/latest';
  const CACHE_KEY = 'desktop-snow-release-v5-windows';
  const SHIPPED_TAG = 'v1.4.0';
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
    if (release.prerelease || !/^v\d+\.\d+\.\d+$/.test(tag)) return null;
    const version = tag.slice(1), exe = pick('DesktopSnow-Setup-' + version + '.exe');
    const zip = pick('DesktopSnow-' + version + '-win64.zip');
    return exe || zip ? { tag, primary: exe || zip, zip: exe && zip, prerelease: false } : null;
  }

  function isCurrentOrNewer(tag) {
    const version = s => s.slice(1).split('.').map(Number);
    const a = version(tag), b = version(SHIPPED_TAG);
    for (let i = 0; i < b.length; i++) {
      if (a[i] !== b[i]) return a[i] > b[i];
    }
    return true;
  }

  // This verified public snapshot remains usable if the unauthenticated API
  // is limited, temporarily stale or returns a Mac-only release as latest.
  // It must be kept in sync with the published Windows release.
  function shippedRelease() {
    const tag = SHIPPED_TAG, version = tag.slice(1);
    // Sizes are displayed only from validated API metadata. The fallback
    // deliberately invents no file size and is reconstructed from local URLs.
    const asset = name => ({name, state: 'uploaded',
      browser_download_url: RELEASES + '/download/' + tag + '/' + name});
    return { tag, primary: asset('DesktopSnow-Setup-' + version + '.exe'),
      zip: asset('DesktopSnow-' + version + '-win64.zip'), prerelease: false, snapshot: true };
  }

  function readCache() {
    try {
      const cached = JSON.parse(sessionStorage.getItem(CACHE_KEY));
      if (cached && Number.isFinite(cached.at) && cached.at <= Date.now() && Date.now() - cached.at < CACHE_TTL) {
        if (cached.snapshot === true && cached.tag === SHIPPED_TAG) return shippedRelease();
        const release = selectRelease({tag_name:cached.tag, draft:false, prerelease:cached.prerelease, assets:[cached.primary,cached.zip]});
        return release && isCurrentOrNewer(release.tag) ? release : null;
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
      const release = selectRelease(await latest.json());
      // A stale cached response must never send the visitor back to an older
      // Windows build, and a Mac-only global latest cannot advertise Windows.
      return release && isCurrentOrNewer(release.tag) ? release : shippedRelease();
    } catch (_) {
      // Use the verified platform-specific snapshot when GitHub is unreachable.
      return shippedRelease();
    } finally {
      clearTimeout(timeout);
    }
  }

  const { t, locale } = DesktopSnowI18n;
  let currentRelease = mac ? null : shippedRelease();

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
    if (mac) return; // the Mac preview has no native download or release query
    const release = currentRelease;
    const primary = release?.primary;
    const zip = release?.zip;
    if (!mobilePC) {
      each('[data-release-exe]', link => {
        link.href = primary ? primary.browser_download_url : RELEASES;
        const label = link.querySelector('[data-release-exe-label]');
        const key = primary ? 'downloads.direct' : 'downloads.fallback';
        if (label) label.textContent = t(key);
      });
      each('[data-release-zip]', link => {
        link.hidden = !zip;
        if (zip) link.href = zip.browser_download_url;
        else link.removeAttribute('href');
      });
      each('[data-release-index]', link => { link.href = RELEASES; });
      each('[data-release-verify]', link => { link.href = release ? RELEASES + '/tag/' + release.tag : RELEASES; });
    }
    each('[data-release-meta]', el => {
      el.textContent = primary ? release.tag + (Number.isSafeInteger(primary.size) && primary.size > 0 ?
        ' · ' + formatSize(primary.size) : '') : '';
      el.hidden = !release;
    });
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
    if (mobilePC) {
      for (const kind of ['exe', 'zip', 'index', 'verify']) {
        each('[data-release-' + kind + ']', link => link.remove());
      }
    } else {
      each('[data-mobile-pc]', status => status.remove());
    }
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

    if (!mac && !mobilePC) initRelease();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
