const test = require('node:test');
const assert = require('node:assert/strict');
const { aHtml, resumir } = require('../markdown.js');

test('no ejecuta HTML ni enlaces javascript:', () => {
  const html = aHtml('<img src=x onerror=alert(1)>\n[a](javascript:alert(1)) [[" onclick="x|<b>]] <script>');
  assert.doesNotMatch(html, /<img|<script|<b>|href="javascript|" onclick="/);
});

test('distingue los enlaces a notas que no existen', () => {
  const html = aHtml('[[Una]] y [[Otra#Plan]] y `[[Código]]`', (d) => d === 'Una');
  assert.match(html, /class="enlace-nota" data-destino="Una"/);
  assert.match(html, /class="enlace-nota sin-crear" data-destino="Otra#Plan"[^>]*>Otra › Plan</);
  assert.match(html, /<code>\[\[Código\]\]<\/code>/);
});

test('las tareas recuerdan su línea, también anidadas y en citas', () => {
  const html = aHtml('# T\n\n- [ ] a\n  - [x] b\n- c\n\n> 1. [ ] d\n\n```\n- [ ] no\n```');
  assert.deepEqual([...html.matchAll(/data-linea="(\d+)"( checked)?/g)].map((m) => [m[1], !!m[2]]),
    [['2', false], ['3', true], ['6', false]]);
});

test('etiquetas, resaltado y fechas', () => {
  const html = aHtml('#idea #2026 a#no ==muy **bien**== - 📅 2026-12-31');
  assert.deepEqual([...html.matchAll(/data-etiqueta="([^"]+)"/g)].map((m) => m[1]), ['#idea']);
  assert.match(html, /<mark>muy <strong>bien<\/strong><\/mark>/);
  assert.match(html, /<span class="fecha-tarea">📅 2026-12-31<\/span>/);
});

test('el resumen quita las marcas y cuenta las tareas', () => {
  assert.deepEqual(resumir('## Plan\n- [x] ver [[Nota|esto]]\n- [ ] **dos**'),
    { texto: 'Plan\n☑ ver esto\n☐ dos', tareas: { total: 2, hechas: 1 } });
});

test('hay seis niveles de título y sin espacio es una etiqueta', () => {
  for (let n = 1; n <= 6; n++) assert.equal(aHtml(`${'#'.repeat(n)} T`).trim(), `<h${n}>T</h${n}>`);
  assert.doesNotMatch(aHtml('####### T'), /<h/);
  assert.match(aHtml('#idea'), /hashtag/);
});
