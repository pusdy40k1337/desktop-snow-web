/* Assemble the Mac shell around the shared window and its single snow engine. */
(() => {
  'use strict';
  const $ = selector => document.querySelector(selector);
  const platform = document.documentElement.dataset.platform;
  for (const link of document.querySelectorAll('[data-platform-link]')) {
    if (link.dataset.platformLink === platform) link.setAttribute('aria-current', 'page');
    const url = new URL(location.href);
    url.searchParams.set('platform', link.dataset.platformLink);
    url.hash = '';
    link.href = url.href;
  }
  if (platform !== 'macos') return;

  const template = $('#mac-shell').content.cloneNode(true);
  const take = selector => template.querySelector(selector);
  const menu = take('.mac-menubar'), dock = $('.task-center');
  const side = take('.finder-sidebar'), notes = take('.finder-status');
  $('#demo').prepend(menu);
  menu.append($('.edition-picker'), $('.tray'));
  $('#mac-wall').media = 'all';
  $('#desktop').append(take('.mac-horizon'));
  $('#intro').prepend(take('.finder-label'));
  $('#window').append(side, notes);
  $('.gallery').prepend(take('.gallery-caption'));
  $('.bar').append($('#personalization'));
  $('#grip span').textContent = 'Finder';
  $('#grip use').setAttribute('href', '#folder');
  $('.primary use').setAttribute('href', '#down');
  $('footer small').textContent = 'Desktop Snow · macOS';
  // The checked-in screenshots and film are captures of the Windows build.
  // Keep the original media available, and identify it as such in this edition.
  const keys = $('.story dl');
  for (const div of keys.children) {
    const [cmd, opt] = div.querySelectorAll('kbd');
    cmd.textContent = '⌘'; opt.textContent = '⌥';
  }
  const alert = $('#smartscreen a');
  alert.setAttribute('data-release-verify', '');
  alert.href = 'https://github.com/pusdy40k1337/desktop-snow/releases/tag/v1.2.0-mac-pre';

  dock.prepend($('#task'));
  $('#task use').setAttribute('href', '#finder');
  $('#start use').setAttribute('href', '#flake');
  $('#search use').setAttribute('href', '#seek');
  $('.more use').setAttribute('href', '#compass');
  $('.tray-more use').setAttribute('href', '#flake');
  $('.finder-sidebar a[href="#product"]').addEventListener('click', e => {
    e.preventDefault(); $('#grip').focus({ preventScroll:true });
  });
  $('#grip').tabIndex = -1;
  $('#finder-open').addEventListener('click', () => {
    if ($('#task').getAttribute('aria-expanded') !== 'true') $('#task').click();
    else $('#grip').focus({preventScroll:true});
  });
  for (const action of menu.querySelectorAll('[data-mac-action]')) {
    action.addEventListener('click', () => {
      action.closest('details').open = false;
      $(action.dataset.macAction === 'appearance' ? '#task-personalization' : '#start').click();
    });
  }
  const menus = [...menu.querySelectorAll('details')];
  menu.addEventListener('toggle', e => {
    if (e.target.open) menus.forEach(m => { if (m !== e.target) m.open = false; });
  }, true);
  document.addEventListener('pointerdown', e => {
    menus.forEach(m => { if (m.open && !m.contains(e.target)) m.open = false; });
  });
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    menus.forEach(m => { if (m.open) { m.open = false; m.querySelector('summary').focus(); } });
  });
  // Read hit areas when layout changes; pointer movement only updates transforms.
  const icons = [...dock.children].filter(el => el.matches('a, button'));
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let points = [], frame = 0, pointer = null;
  function measure() {
    const box = dock.getBoundingClientRect();
    points = icons.map(el => box.left + dock.clientLeft + el.offsetLeft + el.offsetWidth / 2);
  }
  function update() {
    frame = 0;
    icons.forEach((el,i) => {
      const near = pointer === null || reduced.matches ? 0 :
        Math.max(0, 1 - Math.abs(pointer - points[i]) / 88);
      el.style.setProperty('--magnify', (1 + .33 * near * near).toFixed(3));
      el.style.setProperty('--lift', (-6 * near * near).toFixed(2) + 'px');
    });
  }
  function schedule(value) {
    pointer = value;
    if (!frame) frame = requestAnimationFrame(update);
  }
  new ResizeObserver(measure).observe(dock);
  addEventListener('resize', measure);
  dock.addEventListener('pointerenter', measure);
  dock.addEventListener('pointermove', e => { if (e.pointerType === 'mouse') schedule(e.clientX); });
  dock.addEventListener('pointerleave', () => schedule(null));
  dock.addEventListener('focusin', e => schedule(points[icons.indexOf(e.target)] ?? null));
  dock.addEventListener('focusout', () => schedule(null));
  reduced.addEventListener('change', () => schedule(null));
})();