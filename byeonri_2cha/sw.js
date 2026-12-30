/* 변리사 2차 필수 3과목 핵심 쟁점 기출카드 — service worker (cache-first, 오프라인 지원)
   음성 오디오(audio 아래 female·male 폴더의 m4a)는 절대 precache하지 않는다.
       .m4a 요청은 서비스 워커가 가로채지 않고 브라우저가 Range 요청으로 네트워크 스트리밍한다. */
var VER = 'byeonri_2cha-b618c4ab';
var CORE = [
  './',
  'index.html',
  'styles.css',
  'app.js',
  'manifest.webmanifest',
  'data/cards.json',
  'data/meta.json',
  'data/audio.json',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/favicon-64.png'
];

self.addEventListener('install', function (ev) {
  ev.waitUntil(
    caches.open(VER).then(function (c) { return c.addAll(CORE); }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (ev) {
  ev.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== VER; }).map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (ev) {
  var req = ev.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // 🎧 음성 오디오(.m4a) — SW 우회: 네트워크 스트리밍만(캐시 저장·precache 없음, Range 요청 그대로 통과)
  if (/\.m4a$/i.test(url.pathname) || url.pathname.indexOf('/audio/') >= 0) return;
  if (req.mode === 'navigate') {
    ev.respondWith(
      caches.match('index.html').then(function (hit) { return hit || fetch(req); })
    );
    return;
  }
  ev.respondWith(
    caches.match(req).then(function (hit) {
      if (hit) return hit;
      return fetch(req).then(function (res) {
        if (res && res.ok && res.status === 200 && res.type === 'basic') {
          var copy = res.clone();
          caches.open(VER).then(function (c) { c.put(req, copy); });
        }
        return res;
      });
    })
  );
});
