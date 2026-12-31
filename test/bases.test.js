const test = require('node:test');
const assert = require('node:assert/strict');
const Bases = require('../bases.js');
const { crearAlmacen, buscarNotas, enlacesDeVuelta } = require('../notas.js');

function preparar() {
  const m = new Map();
  const a = crearAlmacen({ getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) });
  const id = a.cambiar((d) => Bases.crearBase(d, { nombre: 'Libros', carpetaId: 'area-0' })).id;
  const prop = (nombre, tipo) => a.cambiar((d) => Bases.agregarPropiedad(d, id, { nombre, tipo }));
  const base = () => a.leer().bases.find((b) => b.id === id);
  const [estado, fecha] = base().propiedades;
  const nueva = (titulo, valores = {}) => a.guardarNota({ carpetaId: null, titulo, texto: '', baseId: id, valores });
  const ver = (cambios = {}) =>
    Bases.entradas(a.leer(), base(), { filtros: [], orden: null, ocultas: [], ...cambios }).map((n) => n.titulo);
  return { a, id, prop, base, estado, fecha, nueva, ver };
}

test('una entrada es una nota: toma la carpeta de la base y se busca por sus propiedades', () => {
  const { a, estado, nueva } = preparar();
  const n = nueva('Rayuela', { [estado.id]: estado.opciones[1].id });
  assert.equal(n.carpetaId, 'area-0');
  assert.deepEqual(buscarNotas(a.leer(), { consulta: 'libros en curso' }).map((x) => x.titulo), ['Rayuela']);
});

test('filtra y ordena, con las entradas sin valor al final', () => {
  const { prop, nueva, ver, estado } = preparar();
  const pag = prop('Páginas', 'numero');
  nueva('A', { [pag.id]: '300' });
  nueva('B');
  nueva('C', { [pag.id]: 90, [estado.id]: estado.opciones[0].id });
  assert.deepEqual(ver({ orden: { prop: pag.id } }), ['C', 'A', 'B']);
  assert.deepEqual(ver({ orden: { prop: pag.id, desc: true } }), ['A', 'C', 'B']);
  assert.deepEqual(ver({ filtros: [{ prop: pag.id, cond: 'desde', valor: '100' }] }), ['A']);
  assert.deepEqual(ver({ filtros: [{ prop: pag.id, cond: 'desde', valor: '' }] }), ['A', 'B', 'C']);
  assert.deepEqual(ver({ filtros: [{ prop: estado.id, cond: 'no_es', valor: estado.opciones[0].id }] }), ['A', 'B']);
  assert.deepEqual(ver({ filtros: [{ prop: 'titulo', cond: 'contiene', valor: 'b' }] }), ['B']);
});

test('el kanban agrupa por opción y no oculta las entradas sin valor', () => {
  const { a, base, nueva, estado } = preparar();
  nueva('A', { [estado.id]: estado.opciones[2].id });
  nueva('B');
  const grupos = Bases.agruparPor(base().propiedades[0], a.leer().notas);
  assert.deepEqual(grupos.map((g) => [g.opcion?.nombre, g.notas.length]),
    [['Pendiente', 0], ['En curso', 0], ['Listo', 1], [undefined, 1]]);
});

test('los gráficos cuentan, suman e incluyen los meses vacíos', () => {
  const { a, prop, nueva, fecha } = preparar();
  const monto = prop('Monto', 'numero');
  nueva('A', { [fecha.id]: '2026-11-03', [monto.id]: 10 });
  nueva('B', { [fecha.id]: '2027-01-20', [monto.id]: 5.5 });
  nueva('C', { [monto.id]: 1 });
  const { notas } = a.leer();
  assert.deepEqual(Bases.serie(notas, fecha).map((g) => [g.mes ?? g.nombre, g.valor]),
    [['2026-11', 1], ['2026-12', 0], ['2027-01', 1], ['Sin valor', 1]]);
  assert.deepEqual(Bases.serie(notas, fecha, monto).map((g) => g.valor), [10, 0, 5.5, 1]);
});

test('más de seis partes se reúnen en «Otras» sin perder el total', () => {
  const p = Bases.partes([1, 2, 3, 4, 5, 6, 7, 0].map((valor) => ({ nombre: `g${valor}`, valor })));
  assert.deepEqual(p.map((g) => [g.nombre, g.valor]), [['g3', 3], ['g4', 4], ['g5', 5], ['g6', 6], ['g7', 7], ['Otras', 3]]);
});

test('quitar una opción, una propiedad o la base no borra notas', () => {
  const { a, id, estado, fecha, nueva, base } = preparar();
  nueva('A', { [estado.id]: estado.opciones[0].id, [fecha.id]: '2026-12-25' });
  const vista = base().vistas[0].id;
  a.cambiar((d) => Bases.editarVista(d, id, vista, { filtros: [{ prop: fecha.id, cond: 'lleno' }], agrupar: fecha.id }));
  a.cambiar((d) => Bases.quitarOpcion(d, id, estado.id, estado.opciones[0].id));
  a.cambiar((d) => Bases.quitarPropiedad(d, id, fecha.id));
  assert.deepEqual(a.leer().notas[0].valores, {});
  assert.deepEqual([base().vistas[0].filtros, base().vistas[0].agrupar], [[], undefined]);
  a.cambiar((d) => Bases.borrarBase(d, id));
  assert.deepEqual([a.leer().notas[0].titulo, a.leer().notas[0].baseId], ['A', undefined]);
});

test('una propiedad de enlace cuenta como enlace de vuelta', () => {
  const { a, prop, nueva } = preparar();
  const autor = prop('Autor', 'enlace');
  const destino = a.guardarNota({ carpetaId: null, titulo: 'Cortázar', texto: '' });
  nueva('Rayuela', { [autor.id]: destino.id });
  assert.deepEqual(enlacesDeVuelta(a.leer(), destino.id).map((v) => [v.nota.titulo, v.linea]), [['Rayuela', 'En la propiedad Autor']]);
});

test('rechaza nombres repetidos y números inválidos', () => {
  const { a, prop, nueva } = preparar();
  const n = prop('Nota', 'numero');
  assert.throws(() => prop('título', 'texto'), /Ya existe/);
  assert.throws(() => a.cambiar((d) => Bases.crearBase(d, { nombre: 'libros', carpetaId: null })), /Ya existe/);
  assert.throws(() => nueva('X', { [n.id]: 'abc' }), /debe ser un número/);
  assert.equal(a.leer().notas.length, 0);
});
