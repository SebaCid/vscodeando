const test = require('node:test');
const assert = require('node:assert/strict');
const Carpetas = require('../carpetas.js');
const Bases = require('../bases.js');
const { CLAVE, crearAlmacen, buscarNotas } = require('../notas.js');

function almacen(guardado) {
  const m = new Map(guardado ? [[CLAVE, JSON.stringify(guardado)]] : []);
  return crearAlmacen({ getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) });
}
const crear = (a, nombre, padreId = null) => a.cambiar((d) => Carpetas.crear(d, { nombre, padreId })).id;

test('las áreas guardadas antes pasan a ser carpetas sin perder notas', () => {
  const a = almacen({
    areas: [{ id: 'x', nombre: 'Casa', color: 3 }],
    notas: [{ id: 'n1', areaId: 'x', titulo: 'A', texto: '' }, { id: 'n2', areaId: '', titulo: 'B', texto: '' }],
    bases: [{ id: 'b', areaId: 'x', nombre: 'Base', propiedades: [], vistas: [] }],
  });
  const d = a.leer();
  assert.deepEqual(d.carpetas, [{ id: 'x', nombre: 'Casa', padreId: null, color: 3 }]);
  assert.deepEqual(d.notas.map((n) => [n.titulo, n.carpetaId]), [['A', 'x'], ['B', null]]);
  assert.equal(d.bases[0].carpetaId, 'x');
  a.guardarNota({ titulo: 'C', texto: '' });
  assert.equal(a.leer().notas.length, 3);
});

test('una carpeta incluye las notas de sus subcarpetas', () => {
  const a = almacen();
  const viajes = crear(a, 'Viajes', 'area-0');
  const chiloe = crear(a, 'Chiloé', viajes);
  a.guardarNota({ carpetaId: chiloe, titulo: 'Palafitos', texto: '' });
  a.guardarNota({ titulo: 'Suelta', texto: '' });
  assert.equal(Carpetas.nombreRuta(a.leer(), chiloe), 'Personal › Viajes › Chiloé');
  assert.deepEqual(buscarNotas(a.leer(), { carpetaId: 'area-0' }).map((n) => n.titulo), ['Palafitos']);
  assert.equal(buscarNotas(a.leer(), { consulta: 'viajes' }).length, 1);
  assert.equal(buscarNotas(a.leer()).length, 2);
});

test('no se repiten nombres entre hermanas ni se mete una carpeta en sí misma', () => {
  const a = almacen();
  const uno = crear(a, 'Uno');
  const dos = crear(a, 'Dos', uno);
  crear(a, 'Uno', dos); // en otro lugar sí se puede
  assert.throws(() => crear(a, 'uno'), /Ya hay una carpeta/);
  assert.throws(() => crear(a, 'a/b'), /no puede llevar/);
  assert.throws(() => a.cambiar((d) => Carpetas.editar(d, uno, { nombre: 'Uno', padreId: dos })), /dentro de sí misma/);
  a.cambiar((d) => Carpetas.editar(d, dos, { nombre: 'Dos', padreId: null }));
  assert.equal(typeof Carpetas.color(a.leer(), dos), 'number');
});

test('se ordenan las hermanas y se archivan solo las áreas', () => {
  const a = almacen();
  const nombres = () => Carpetas.enOrden(a.leer()).map((c) => c.nombre);
  a.cambiar((d) => Carpetas.desplazar(d, 'area-0', -1)); // ya es la primera
  a.cambiar((d) => Carpetas.desplazar(d, 'area-0', 1));
  assert.deepEqual(nombres().slice(0, 2), ['Trabajo o estudio', 'Personal']);
  const sub = crear(a, 'Viajes', 'area-0');
  a.guardarNota({ carpetaId: sub, titulo: 'Oculta', texto: '' });
  assert.throws(() => a.cambiar((d) => Carpetas.archivar(d, sub, true)), /primer nivel/);
  a.cambiar((d) => Carpetas.archivar(d, 'area-0', true));
  assert.equal(nombres().includes('Viajes'), false);
  assert.equal(Carpetas.enOrden(a.leer(), sub).some((c) => c.id === sub), true);
  assert.equal(buscarNotas(a.leer()).length, 0);
  assert.equal(buscarNotas(a.leer(), { consulta: 'oculta' }).length, 1);
});

test('mover una base lleva sus entradas, que no se mueven por separado', () => {
  const a = almacen();
  const { id } = a.cambiar((d) => Bases.crearBase(d, { nombre: 'Gastos', carpetaId: null }));
  const n = a.guardarNota({ titulo: 'Luz', texto: '', baseId: id });
  a.cambiar((d) => Carpetas.moverBase(d, id, 'area-3'));
  assert.equal(a.leer().notas[0].carpetaId, 'area-3');
  assert.throws(() => a.cambiar((d) => Carpetas.moverNota(d, n.id, null)), /No se pudo mover/);
});
