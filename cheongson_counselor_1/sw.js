/* 청소년상담사 1차(cheongson_counselor_1) — 부엉이 학습 서비스 워커 (오프라인 앱 껍데기·문항 캐시. 아나운서 음성은 외부 호스팅 그대로 스트리밍)
 * build_exam.py 가 시험별 이름·캐시 이름·핵심 파일 목록으로 자동 생성한다.
 * 앱 껍데기(app.js)는 기본적으로 서비스 워커를 등록하지 않는다 — PWA/TWA 로 출시할 때
 * index.html 끝에 다음 한 줄을 넣거나 registerSw.js 를 추가한다:
 *   <script>if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js');</script>
 */
var CACHE = 'owl-frame-cheongson_counselor_1-a8c119e1';
// 이 시험 앱의 옛 캐시만 지운다 — 같은 오리진(GitHub Pages)의 다른 시험 앱 캐시(예: owl-frame-junggae-*)는 건드리지 않는다 (2026-12-26 크로스체크 P1)
var CACHE_PREFIX = CACHE.replace(/[^-]+$/, '');
var CORE = [
  "./",
  "./index.html",
  "./styles.css",
  "./app.js",
  "./manifest.webmanifest",
  "./data/exam.json",
  "./data/audio/index.json",
  "./data/neighbors.json",
  "./data/ach-index.json",
  "./data/questions/s0.json",
  "./data/questions/s1.json",
  "./data/questions/s2.json",
  "./data/questions/s3.json",
  "./data/questions/s4.json",
  "./data/questions/s5.json",
  "./data/questions/s6.json",
  "./data/questions/s7.json",
  "./data/questions/s8.json",
  "./data/questions/s9.json",
  "./data/questions/s10.json",
  "./data/questions/s11.json",
  "./data/questions/s12.json",
  "./data/questions/s13.json",
  "./data/questions/s14.json",
  "./data/questions/s15.json",
  "./data/questions/s16.json",
  "./data/questions/s17.json",
  "./data/questions/s18.json",
  "./data/questions/s19.json",
  "./data/questions/s20.json",
  "./data/questions/s21.json",
          "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-512.png",
  "./icons/icon-180.png",
  "./icons/favicon-64.png",
  "./icons/welcome-banner.webp"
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
  if (url.origin !== self.location.origin) return; // 아나운서 음성(GitHub) 등 외부 요청은 그대로 통과
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).catch(function () { return caches.match('./index.html', { ignoreSearch: true }); }));
    return;
  }
  e.respondWith(fetch(req).then(function (res) {
    var copy = res.clone();
    if (res.ok) caches.open(CACHE).then(function (c) { c.put(req, copy); });
    return res;
  }).catch(function () { return caches.match(req, { ignoreSearch: true }); })); // app.js?v=해시 같은 버전 쿼리가 붙은 요청도 CORE(./app.js) 캐시와 매칭
});
