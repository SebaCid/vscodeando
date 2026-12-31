// Permite abrir la app sin conexión. Con conexión usa siempre la versión
// publicada; si la red falla o tarda, usa la última guardada. Aquí no pasan las
// notas: esas quedan en localStorage.
'use strict';

const CACHE = 'segundo-cerebro';
const ESPERA = 3000;
const ARCHIVOS = [
  './', 'index.html', 'estilos.css', 'manifest.webmanifest', 'vendor/markdown-it.min.js', 'vendor/codemirror.min.js',
  'colores.js', 'apariencia.js', 'markdown.js', 'fechas.js', 'carpetas.js', 'bases.js', 'papelera.js', 'notas.js', 'tareas.js', 'pauta.js', 'copia.js', 'obsidian.js',
  'formato.js', 'vivo.js', 'editor.js', 'app.js', 'ubicar.js', 'vistas.js', 'menu.js', 'arrastrar.js', 'opciones.js', 'deslizar.js', 'hoy.js', 'turnos.js', 'calendario.js', 'barra.js', 'ajustes.js', 'vinculo.js', 'historial.js',
  'img/favicon.svg', 'img/favicon-32.png', 'img/apple-touch-icon.png',
  'img/icono-192.png', 'img/icono-512.png', 'img/icono-maskable-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ARCHIVOS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
  const red = fetch(request).then(async (r) => {
    if (r.ok) await (await caches.open(CACHE)).put(request, r.clone());
    return r;
  });
  e.waitUntil(red.catch(() => {}));
  e.respondWith((async () => {
    const lenta = new Promise((resolver) => { setTimeout(resolver, ESPERA); });
    const respuesta = await Promise.race([red.catch(() => null), lenta]);
    return respuesta || await caches.match(request, { ignoreSearch: true }) || red;
  })());
});
