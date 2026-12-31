const test = require('node:test');
const assert = require('node:assert/strict');
const { FORMATOS, mostrar, enTexto, sumar, interpretar } = require('../fechas.js');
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

test('sumar meses se queda en el último día si el mes es más corto', () => {
  const ver = (...x) => mostrar(sumar(...x), 'a-m-d');
  assert.equal(ver(new Date(2027, 0, 31), 1, 'mes'), '2027-02-28');
  assert.equal(ver(new Date(2028, 1, 29), 1, 'año'), '2029-02-28');
  assert.equal(ver(new Date(2026, 11, 26), 2, 'semana'), '2027-01-09');
  assert.equal(ver(new Date(2026, 0, 1), -1, 'dia'), '2025-12-31');
});

test('entiende fechas escritas a mano', () => {
  const hoy = new Date(2026, 11, 26, 18);
  const ver = (t, formato) => { const r = interpretar(t, hoy, formato); return r && mostrar(r, 'a-m-d'); };
  for (const [texto, espera] of Object.entries({
    '26/12': '2026-12-26', '25/12': '2027-12-25', '15-8': '2027-08-15', '15/8/27': '2027-08-15', '3.1.2020': '2020-01-03',
    '2027-08-05': '2027-08-05', '15 de agosto': '2027-08-15', '15 ago 2028': '2028-08-15', '1 setiembre': '2027-09-01',
    '29/2': '2028-02-29', 'en 10 días': '2027-01-05', 'en 2 meses': '2027-02-26', 'hace 1 año': '2025-12-26', 'en 1 mes': '2027-01-26',
    '31/2': null, '15/13': null, '0/5': null, hola: null, '15 perros': null, '': null,
  })) assert.equal(ver(texto), espera, texto);
  assert.equal(ver('8/15', 'm/d/a'), '2027-08-15');
  assert.equal(ver('8-15', 'a-m-d'), '2027-08-15');
});
