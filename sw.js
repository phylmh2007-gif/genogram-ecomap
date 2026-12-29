/* 한눈에 가족도 — 오프라인 캐시 서비스 워커 (네트워크 우선 · v1.2.2)
 * 화면(HTML/CSS/JS/아이콘/글꼴/도표 엔진)만 이 기기의 캐시에 보관합니다.
 * 외부 요청·분석 도구는 쓰지 않습니다.
 * 캐시 우선이 아니라 항상 네트워크를 먼저 받아 새 버전이 바로 반영되게 하고,
 * 오프라인일 때만 캐시로 대신합니다.
 */
const VERSION = 'genogram-ecomap-v1.2.3';
const CACHE = VERSION;
const ASSETS = [
  './',
  './index.html',
  './styles.css?v=1.2.3',
  './parser.js?v=1.2.3',
  './speech.js?v=1.2.3',
  './renderer.js?v=1.2.3',
  './app.js?v=1.2.3',
  './manifest.json',
  './privacy.html',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './fonts/PretendardVariable.woff2',
  './fonts/OFL.txt',
  './vendor/schematex.genogram.min.js',
  './vendor/schematex.ecomap.min.js'
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => Promise.all(ASSETS.map((url) =>
        fetch(new Request(url, { cache: 'reload' })).then((res) => {
          if (!res || res.status !== 200) throw new Error('cache add failed: ' + url);
          return c.put(url, res);
        })
      )))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((ks) => Promise.all(ks.filter((k) => k !== CACHE && k.indexOf('genogram-ecomap-') === 0).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  let url;
  try { url = new URL(req.url); } catch (err) { return; }
  if (url.origin !== self.location.origin) return;
  e.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req).then((r) => r || caches.match('./index.html')))
  );
});
