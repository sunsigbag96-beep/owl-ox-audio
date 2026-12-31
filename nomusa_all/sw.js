/* 공인노무사 1·2차 — 통합 앱 셸 서비스워커
 * 1) 셸 + 1cha + 2cha 의 텍스트·데이터(questions·cards·audio index·icons)를 전부 이 캐시 하나로 관리한다.
 * 2) 자식 앱(1cha/2cha)의 자체 sw.js 는 등록하지 않는다 — 2cha sw.js 의 activate 가 같은 오리진의 모든 캐시를
 *    지우는 구조라 셸 캐시와 충돌한다. 셸이 두 자식의 오프라인까지 책임진다.
 * 3) 2차 카드 음성(.m4a)은 precache 하지 않고 SW 를 우회시킨다(Range 스트리밍 · 부분 206 응답 캐시 사고 방지).
 *    원격 호스팅(아나운서 음성 CDN) 요청도 origin 이 달라 그대로 통과한다.
 */
var CACHE = 'owl-frame-nomusa_all-c7adb566';
var CACHE_PREFIX = 'owl-frame-nomusa_all-';
var CORE = [
  './',
  './index.html',
  './shell.css',
  './shell.js',
  './manifest.webmanifest',
  './1cha/app.js',
  './1cha/build-info.json',
  './1cha/index.html',
  './1cha/manifest.webmanifest',
  './1cha/styles.css',
  './1cha/data/ach-index.json',
  './1cha/data/exam.json',
  './1cha/data/neighbors.json',
  './1cha/data/audio/index.json',
  './1cha/data/questions/s0.json',
  './1cha/data/questions/s1.json',
  './1cha/data/questions/s2.json',
  './1cha/data/questions/s3.json',
  './1cha/data/questions/s4.json',
  './1cha/data/questions/s5.json',
  './1cha/icons/favicon-64.png',
  './1cha/icons/icon-180.png',
  './1cha/icons/icon-192.png',
  './1cha/icons/icon-512.png',
  './1cha/icons/icon-maskable-512.png',
  './1cha/icons/welcome-banner.webp',
  './2cha/app.js',
  './2cha/build-info.json',
  './2cha/index.html',
  './2cha/manifest.webmanifest',
  './2cha/styles.css',
  './2cha/data/audio.json',
  './2cha/data/cards.json',
  './2cha/data/meta.json',
  './2cha/icons/favicon-64.png',
  './2cha/icons/icon-180.png',
  './2cha/icons/icon-192.png',
  './2cha/icons/icon-512.png',
  './2cha/icons/icon-maskable-512.png',
  './2cha/icons/welcome-banner.webp',
  './icons/favicon-64.png',
  './icons/icon-180.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/welcome-banner.webp'
];
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(CORE); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k.indexOf(CACHE_PREFIX) === 0 && k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return;          // 아나운서 음성 CDN 등 외부는 그대로 통과
  if (/\.m4a$/i.test(url.pathname)) return;                  // 2차 카드 음성 — 네트워크 스트리밍(Range)
  if (req.headers.get('range')) return;
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then(function (res) {
      if (res && res.ok) { var c = res.clone(); caches.open(CACHE).then(function (k) { k.put(req, c); }); }
      return res;
    }).catch(function () { return caches.match(req, { ignoreSearch: true }); }));
    return;
  }
  e.respondWith(fetch(req).then(function (res) {
    if (res && res.ok) { var copy = res.clone(); caches.open(CACHE).then(function (c) { c.put(req, copy); }); }
    return res;
  }).catch(function () { return caches.match(req, { ignoreSearch: true }); }));
});
