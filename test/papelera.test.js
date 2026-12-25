const test = require('node:test');
const assert = require('node:assert/strict');
const Bases = require('../bases.js');
const Carpetas = require('../carpetas.js');
const Papelera = require('../papelera.js');
const { crearAlmacen, enlacesDeVuelta } = require('../notas.js');

function almacen() {
  const m = new Map();
  return crearAlmacen({ getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) });
}
const ultimo = (a) => a.leer().papelera.at(-1).id;
const recuperar = (a, id = ultimo(a)) => a.cambiar((d) => Papelera.recuperar(d, id));

test('una nota borrada se recupera en su carpeta y con sus enlaces', () => {
  const a = almacen();
  const { id } = a.guardarNota({ carpetaId: 'area-1', titulo: 'Plan', texto: 'ver [[Destino]]' });
  const destino = a.guardarNota({ titulo: 'Destino', texto: '' }).id;
  a.cambiar((d) => Papelera.tirarNota(d, id));
  assert.equal(a.leer().notas.length, 1);
  a.guardarNota({ id: destino, titulo: 'Meta', texto: '' }); // cambia de nombre mientras tanto
  a.guardarNota({ titulo: 'plan', texto: 'otra' });
  recuperar(a);
  const d = a.leer();
  const nota = d.notas.find((n) => n.id === id);
  assert.deepEqual([nota.titulo, nota.carpetaId, nota.texto], ['Plan 2', 'area-1', 'ver [[Meta]]']);
  assert.equal(enlacesDeVuelta(d, destino).length, 1);
  assert.equal(d.papelera.length, 0);
});

test('una carpeta vuelve con todo lo que tenía, aunque ya no exista la de afuera', () => {
  const a = almacen();
  const viajes = a.cambiar((d) => Carpetas.crear(d, { nombre: 'Viajes', padreId: 'area-0' })).id;
  const sur = a.cambiar((d) => Carpetas.crear(d, { nombre: 'Sur', padreId: viajes })).id;
  const base = a.cambiar((d) => Bases.crearBase(d, { nombre: 'Gastos', carpetaId: sur }));
  const [estado] = base.propiedades;
  a.guardarNota({ titulo: 'Bus', texto: '', baseId: base.id, valores: { [estado.id]: estado.opciones[0].id } });
  a.guardarNota({ titulo: 'Ruta', texto: '', carpetaId: viajes });
  const antes = a.leer();
  a.cambiar((d) => Papelera.tirarCarpeta(d, viajes));
  assert.deepEqual([a.leer().notas.length, a.leer().bases.length, a.leer().carpetas.length], [0, 0, 5]);
  const lote = ultimo(a);
  a.cambiar((d) => Papelera.tirarCarpeta(d, 'area-0'));
  recuperar(a, lote);
  const d = a.leer();
  assert.deepEqual(d.notas, antes.notas);
  assert.deepEqual(d.bases, antes.bases);
  assert.equal(Carpetas.nombreRuta(d, sur), 'Viajes › Sur');
  assert.equal(typeof Carpetas.color(d, sur), 'number');
});

test('una base recupera los valores de sus notas', () => {
  const a = almacen();
  const base = a.cambiar((d) => Bases.crearBase(d, { nombre: 'Libros', carpetaId: null }));
  const fecha = base.propiedades[1].id;
  const queda = a.guardarNota({ titulo: 'Queda', texto: '', baseId: base.id, valores: { [fecha]: '2026-12-25' } }).id;
  const borrada = a.guardarNota({ titulo: 'Borrada', texto: '', baseId: base.id }).id;
  a.cambiar((d) => Papelera.tirarNota(d, borrada));
  const loteNota = ultimo(a);
  a.cambiar((d) => Papelera.tirarBase(d, base.id));
  assert.equal(a.leer().notas[0].baseId, undefined);
  assert.throws(() => recuperar(a, loteNota), /Recupérala antes/);
  recuperar(a);
  recuperar(a, loteNota);
  assert.deepEqual(a.leer().notas.map((n) => [n.id, n.baseId, n.valores?.[fecha]]),
    [[queda, base.id, '2026-12-25'], [borrada, base.id, undefined]]);
});

test('lo borrado hace más de 30 días se elimina', () => {
  const a = almacen();
  for (const titulo of ['Vieja', 'Nueva']) {
    const { id } = a.guardarNota({ titulo, texto: '' });
    a.cambiar((d) => Papelera.tirarNota(d, id));
  }
  a.cambiar((d) => { d.papelera[0].borrado -= 31 * 86400000; });
  assert.deepEqual(a.leer().papelera.map((l) => l.nombre), ['Nueva']);
  assert.equal(Papelera.diasRestantes(a.leer().papelera[0]), 30);
});
