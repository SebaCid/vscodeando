const test = require('node:test');
const assert = require('node:assert/strict');
const { esColor, contraste, legible, encima } = require('../colores.js');

test('contraste entre extremos y validación', () => {
  assert.equal(Math.round(contraste('#000000', '#ffffff')), 21);
  assert.equal(contraste('#123456', '#123456'), 1);
  assert.deepEqual(['#39ff14', '#fff', 'red;x', null].map(esColor), [true, false, false, false]);
});

test('un color fluorescente se ajusta hasta poder leerse en claro y en oscuro', () => {
  for (const c of ['#39ff14', '#f4ff1f', '#ff2bd6', '#ff6a00', '#00f0ff', '#b026ff', '#ff1744']) {
    for (const fondo of ['#eef2f3', '#1a262b']) assert.ok(contraste(legible(c, fondo), fondo) >= 4.5, `${c} ${fondo}`);
    assert.ok(contraste(encima(c), c) >= 4.5, `texto sobre ${c}`);
  }
  assert.equal(legible('#39ff14', '#1a262b'), '#39ff14');
});
