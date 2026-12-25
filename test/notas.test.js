const test = require('node:test');
const assert = require('node:assert/strict');
const { CLAVE, crearAlmacen, buscarNotas } = require('../notas.js');

function storageFalso() {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) };
}

test('una nota guardada se encuentra sin importar tildes ni mayúsculas', () => {
  const storage = storageFalso();
  const [area] = crearAlmacen(storage).leer().carpetas;
  crearAlmacen(storage).guardarNota({ carpetaId: area.id, titulo: 'Reunión', texto: 'Llevar el café' });
  const datos = crearAlmacen(storage).leer(); // como al volver a abrir la app
  assert.equal(buscarNotas(datos, { consulta: 'CAFE reunion' }).length, 1);
  assert.equal(buscarNotas(datos, { consulta: 'reunión té' }).length, 0);
});

test('la búsqueda respeta la carpeta elegida', () => {
  const a = crearAlmacen(storageFalso());
  const [uno, dos] = a.leer().carpetas;
  a.guardarNota({ carpetaId: uno.id, titulo: 'Lista', texto: '' });
  assert.equal(buscarNotas(a.leer(), { consulta: 'lista', carpetaId: uno.id }).length, 1);
  assert.equal(buscarNotas(a.leer(), { consulta: 'lista', carpetaId: dos.id }).length, 0);
});

test('editar cambia la misma nota y borrar la quita', () => {
  const a = crearAlmacen(storageFalso());
  const [uno, dos] = a.leer().carpetas;
  const { id } = a.guardarNota({ carpetaId: uno.id, titulo: 'Antes', texto: '' });
  a.guardarNota({ id, carpetaId: dos.id, titulo: 'Después', texto: '' });
  assert.deepEqual(a.leer().notas.map((n) => [n.id, n.carpetaId, n.titulo]), [[id, dos.id, 'Después']]);
  a.borrarNota(id);
  assert.equal(a.leer().notas.length, 0);
});

test('una nota vacía recibe un título provisional que no se repite', () => {
  const a = crearAlmacen(storageFalso());
  const titulos = [1, 2].map(() => a.guardarNota({ titulo: ' ', texto: '' }).titulo);
  assert.deepEqual(titulos, ['Sin título', 'Sin título 2']);
  assert.throws(() => a.guardarNota({ carpetaId: 'otra', titulo: 'x', texto: '' }), /ya no existe/);
});

test('si los datos están dañados, no los sobrescribe', () => {
  const storage = storageFalso();
  storage.setItem(CLAVE, '{roto');
  assert.throws(() => crearAlmacen(storage).cambiar((d) => d.notas.push({})));
  assert.equal(storage.getItem(CLAVE), '{roto');
});
