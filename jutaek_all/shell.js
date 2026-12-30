/* [1차 OX | 2차 주관식 카드] 통합 셸 — 원탭 전환 · #1cha/#2cha 해시 · 마지막 탭 기억 */
(function () {
  'use strict';
  var STORE_KEY = 'owl_unified_jutaek_all_tab_v1';
  var TABS = ['1cha', '2cha'];
  var DEFAULT = '1cha';
  var TITLES = {
    '1cha': '주택관리사보 1·2차 · 1차 OX 17,095',
    '2cha': '주택관리사보 1·2차 · 2차 주관식 카드 408'
  };
  var bar = document.getElementById('uniBar');
  var tabs = Array.prototype.slice.call(document.querySelectorAll('.uni-tab'));
  var frames = {};
  TABS.forEach(function (k) { frames[k] = document.getElementById('frame' + k); });

  function norm(t) { return TABS.indexOf(t) >= 0 ? t : DEFAULT; }
  function fromHash() {
    var h = String(location.hash || '').replace(/^#\/?/, '');
    try { h = decodeURIComponent(h); } catch (e) {}
    return TABS.indexOf(h) >= 0 ? h : '';
  }
  function fromQuery() {
    try {
      var m = /[?&]tab=([^&]+)/.exec(location.search || '');
      return m ? norm(decodeURIComponent(m[1])) : '';
    } catch (e) { return ''; }
  }
  function saved() {
    try { var s = localStorage.getItem(STORE_KEY); return TABS.indexOf(s) >= 0 ? s : ''; } catch (e) { return ''; }
  }
  function apply(tab, opts) {
    tab = norm(tab);
    var changed = document.body.getAttribute('data-tab') !== tab;
    tabs.forEach(function (b) {
      var on = b.getAttribute('data-tab') === tab;
      b.setAttribute('aria-selected', on ? 'true' : 'false');
      b.setAttribute('tabindex', on ? '0' : '-1');
    });
    TABS.forEach(function (k) {
      if (!frames[k]) return;
      if (k === tab) frames[k].removeAttribute('hidden'); else frames[k].setAttribute('hidden', '');
    });
    document.body.setAttribute('data-tab', tab);
    try { localStorage.setItem(STORE_KEY, tab); } catch (e) {}
    if (!opts || !opts.noHash) {
      try { history.replaceState(null, '', '#' + tab); } catch (e) { try { location.hash = tab; } catch (e2) {} }
    }
    try { document.title = TITLES[tab] || document.title; } catch (e) {}
    if (changed && window.dispatchEvent) {
      try { window.dispatchEvent(new CustomEvent('uni-tab-change', { detail: { tab: tab } })); } catch (e) {}
    }
    try { (window.__UNIFIED__ = window.__UNIFIED__ || {}).tab = tab; } catch (e) {}
    return tab;
  }
  function show(tab) { return apply(tab); }

  bar.addEventListener('click', function (ev) {
    var t = ev.target && ev.target.closest ? ev.target.closest('.uni-tab') : null;
    if (!t || !bar.contains(t)) return;
    apply(t.getAttribute('data-tab'));
  });
  bar.addEventListener('keydown', function (ev) {
    if (ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight') return;
    var cur = document.body.getAttribute('data-tab');
    var i = TABS.indexOf(cur);
    var n = TABS[(i + (ev.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length];
    ev.preventDefault();
    apply(n);
    var b = bar.querySelector('.uni-tab[data-tab="' + n + '"]');
    if (b) try { b.focus(); } catch (e) {}
  });
  window.addEventListener('hashchange', function () {
    var h = fromHash();
    if (h && document.body.getAttribute('data-tab') !== h) apply(h, { noHash: true });
  });

  // 첫 진입 우선순위: #해시 → ?tab= → 마지막으로 본 탭 → 1차
  apply(fromHash() || fromQuery() || saved() || DEFAULT, { noHash: !fromHash() });

  // 서비스워커(셸) 등록 — 자식 앱 sw.js 는 등록하지 않는다
  try {
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(function () {});
  } catch (e) {}
  window.showUnifiedTab = show;
})();
