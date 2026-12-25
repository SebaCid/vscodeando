const test = require('node:test');
const assert = require('node:assert/strict');
const { CLAVE, crearAlmacen, buscarNotas } = require('../notas.js');

function storageFalso() {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) };
}

test('una nota guardada se encuentra sin importar tildes ni mayúsculas', () => {
  const storage = storageFalso();
  const [area] = crearAlmacen(storage).leer().areas;
  crearAlmacen(storage).guardarNota({ areaId: area.id, titulo: 'Reunión', texto: 'Llevar el café' });
  const datos = crearAlmacen(storage).leer(); // como al volver a abrir la app
  assert.equal(buscarNotas(datos, { consulta: 'CAFE reunion' }).length, 1);
  assert.equal(buscarNotas(datos, { consulta: 'reunión té' }).length, 0);
});

test('la búsqueda respeta el área elegida', () => {
  const a = crearAlmacen(storageFalso());
  const [uno, dos] = a.leer().areas;
  a.guardarNota({ areaId: uno.id, titulo: 'Lista', texto: '' });
  assert.equal(buscarNotas(a.leer(), { consulta: 'lista', areaId: uno.id }).length, 1);
  assert.equal(buscarNotas(a.leer(), { consulta: 'lista', areaId: dos.id }).length, 0);
});

test('editar cambia la misma nota y borrar la quita', () => {
  const a = crearAlmacen(storageFalso());
  const [uno, dos] = a.leer().areas;
  const { id } = a.guardarNota({ areaId: uno.id, titulo: 'Antes', texto: '' });
  a.guardarNota({ id, areaId: dos.id, titulo: 'Después', texto: '' });
  assert.deepEqual(a.leer().notas.map((n) => [n.id, n.areaId, n.titulo]), [[id, dos.id, 'Después']]);
  a.borrarNota(id);
  assert.equal(a.leer().notas.length, 0);
});

test('rechaza notas vacías o con un área que no existe', () => {
  const a = crearAlmacen(storageFalso());
  assert.throws(() => a.guardarNota({ areaId: a.leer().areas[0].id, titulo: ' ', texto: '' }), /título o un texto/);
  assert.throws(() => a.guardarNota({ areaId: 'otra', titulo: 'x', texto: '' }), /ya no existe/);
});

test('una nota sin área queda en «Sin clasificar»', () => {
  const a = crearAlmacen(storageFalso());
  a.guardarNota({ areaId: '', titulo: 'Idea', texto: '' });
  assert.equal(buscarNotas(a.leer(), { areaId: '' }).length, 1);
  assert.equal(buscarNotas(a.leer(), { consulta: 'sin clasificar' }).length, 1);
});

test('no se repiten áreas ni se quitan las que tienen notas', () => {
  const a = crearAlmacen(storageFalso());
  const area = a.agregarArea('Música');
  assert.throws(() => a.agregarArea('musica'), /Ya tienes/);
  a.guardarNota({ areaId: area.id, titulo: 'Acordes', texto: '' });
  assert.throws(() => a.quitarArea(area.id), /tiene notas/);
});

test('si los datos están dañados, no los sobrescribe', () => {
  const storage = storageFalso();
  storage.setItem(CLAVE, '{roto');
  assert.throws(() => crearAlmacen(storage).agregarArea('Nueva'));
  assert.equal(storage.getItem(CLAVE), '{roto');
});
