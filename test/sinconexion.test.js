const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const raiz = path.join(__dirname, '..');
const leer = (f) => fs.readFileSync(path.join(raiz, f), 'utf8');

test('todo lo que usa la página está en la lista de uso sin conexión, y existe', () => {
  const lista = [...leer('sw.js').match(/ARCHIVOS = \[([\s\S]*?)\]/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
  const usados = [...leer('index.html').matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => m[1]);
  const iconos = JSON.parse(leer('manifest.webmanifest')).icons.map((i) => i.src);
  assert.deepEqual([...usados, ...iconos].filter((f) => !lista.includes(f)), []);
  assert.deepEqual(lista.filter((f) => !fs.existsSync(path.join(raiz, f))), []);
});
