const test = require('node:test');
const assert = require('node:assert/strict');
const { crearAlmacen, enlacesDeVuelta, resolverEnlace, sugerirTitulos } = require('../notas.js');
const Tareas = require('../tareas.js');

function almacenCon(...notas) {
  const m = new Map();
  const a = crearAlmacen({ getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) });
  return [a, ...notas.map(([titulo, texto = '']) => a.guardarNota({ carpetaId: null, titulo, texto }).id)];
}
const texto = (a, id) => a.leer().notas.find((n) => n.id === id).texto;

test('los enlaces llegan a su nota sin importar mayúsculas, texto alternativo ni sección', () => {
  const [a, destino, origen] = almacenCon(['Café'], ['Origen', 'uno\nver [[café#Tueste|cómo tostar]] hoy']);
  const { nota, seccion } = resolverEnlace(a.leer(), 'café#Tueste');
  assert.deepEqual([nota.id, seccion], [destino, 'Tueste']);
  assert.equal(resolverEnlace(a.leer(), 'No existe').nota, undefined);
  assert.equal(resolverEnlace(a.leer(), '#Aquí', origen).nota.id, origen);
  assert.deepEqual(enlacesDeVuelta(a.leer(), destino).map((v) => [v.nota.id, v.linea]),
    [[origen, 'ver [[café#Tueste|cómo tostar]] hoy']]);
});

test('un enlace dentro de código no cuenta', () => {
  const [a, destino] = almacenCon(['Meta'], ['Uno', 'usa `[[Meta]]`'], ['Dos', '```\n[[Meta]]\n```'], ['Tres', '```\nx\n```\n[[Meta]]']);
  assert.deepEqual(enlacesDeVuelta(a.leer(), destino).map((v) => v.nota.titulo), ['Tres']);
});

test('renombrar una nota actualiza sus enlaces y conserva sección y texto', () => {
  const [a, destino, origen] = almacenCon(['Meta'],
    ['Origen', '[[Meta]] [[meta|la meta]] [[Meta#Plan|p]] [[Metas]] `[[Meta]]`']);
  a.guardarNota({ id: destino, carpetaId: null, titulo: 'Objetivo $1', texto: 'yo: [[Meta]]' });
  assert.equal(texto(a, origen), '[[Objetivo $1]] [[Objetivo $1|la meta]] [[Objetivo $1#Plan|p]] [[Metas]] `[[Meta]]`');
  assert.equal(texto(a, destino), 'yo: [[Objetivo $1]]');
});

test('rechaza títulos repetidos o que no se pueden enlazar', () => {
  const [a] = almacenCon(['Meta']);
  assert.throws(() => a.guardarNota({ carpetaId: null, titulo: 'META', texto: '' }), /Ya tienes/);
  assert.throws(() => a.guardarNota({ carpetaId: null, titulo: 'a [[b]]', texto: '' }), /no puede llevar/);
});

test('sugiere primero los títulos que empiezan igual', () => {
  const [a] = almacenCon(['Plan de café'], ['Café'], ['Otra']);
  assert.deepEqual(sugerirTitulos(a.leer(), 'cafe'), ['Café', 'Plan de café']);
});

test('marcar una tarea cambia solo su línea', () => {
  const [a, id] = almacenCon(['Lista', '- [ ] uno\n- [x] dos [ ]\ntexto']);
  const alternar = (notaId, linea) => a.cambiar((d) => Tareas.alternar(d, { notaId, linea }));
  alternar(id, 0);
  alternar(id, 1);
  assert.equal(texto(a, id), '- [x] uno\n- [ ] dos [ ]\ntexto');
  assert.throws(() => alternar(id, 2), /no se pudo actualizar/);
});
