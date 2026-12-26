const test = require('node:test');
const assert = require('node:assert/strict');
const { FORMATOS, mostrar, enTexto } = require('../fechas.js');
const { aHtml } = require('../markdown.js');

const f = new Date(2027, 0, 5);

test('cada formato ordena día, mes y año', () => {
  assert.deepEqual(Object.keys(FORMATOS).map((x) => mostrar(f, x)), ['5 ene 2027', '5 de enero de 2027',
    '05/01/2027', '05-01-2027', '05.01.2027', '01/05/2027', '2027-01-05', '2027/01/05']);
  assert.deepEqual(['corto', 'd/m/a', 'm/d/a', 'a-m-d'].map((x) => mostrar(f, x, false)), ['5 ene', '05/01', '01/05', '01-05']);
});

test('solo cambia las fechas marcadas que existen', () => {
  assert.equal(enTexto('a 📅 2027-01-05 y 2027-01-05', 'd/m/a'), 'a 📅 05/01/2027 y 2027-01-05');
  assert.equal(enTexto('📅 2027-02-30 📅 2027-13-01', 'd/m/a'), '📅 2027-02-30 📅 2027-13-01');
});

test('al leer una nota se ve la fecha en el formato elegido', () => {
  const html = aHtml('- [ ] Pagar 📅 2027-01-05', null, (t) => enTexto(t, 'd-m-a'));
  assert.match(html, /<span class="fecha-tarea">📅 05-01-2027<\/span>/);
  assert.match(aHtml('📅 2027-01-05'), /<span class="fecha-tarea">📅 2027-01-05<\/span>/);
});
