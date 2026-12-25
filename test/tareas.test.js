const test = require('node:test');
const assert = require('node:assert/strict');
const Tareas = require('../tareas.js');
const Carpetas = require('../carpetas.js');
const { crearAlmacen } = require('../notas.js');

function almacen() {
  const m = new Map();
  return crearAlmacen({ getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) });
}
const ref = (t) => ({ notaId: t.nota.id, linea: t.linea, original: t.original });

test('reúne las tareas de las notas y las separa por fecha', () => {
  const a = almacen();
  a.guardarNota({ carpetaId: 'area-3', titulo: 'Cuentas', texto: [
    '- [ ] Pagar la **luz** 📅 2026-12-20', '- [x] Gas 📅 2026-12-20', '- [ ] Agua 📅 2026-12-25',
    '- [ ] Sin fecha', '  - [ ] Seguro 📅 2027-01-02', '', '```', '- [ ] código 📅 2026-12-25', '```'].join('\n') });
  a.guardarNota({ carpetaId: 'area-1', titulo: 'Archivada', texto: '- [ ] No aparece 📅 2026-12-25' });
  a.cambiar((d) => Carpetas.archivar(d, 'area-1', true));
  const tareas = Tareas.listar(a.leer());
  assert.equal(tareas.length, 5);
  const { atrasadas, hoy, proximas } = Tareas.agenda(tareas.filter((t) => !t.hecha), '2026-12-25');
  assert.deepEqual([atrasadas, hoy, proximas].map((l) => l.map((t) => t.texto)), [['Pagar la luz'], ['Agua'], ['Seguro']]);
  assert.equal(Tareas.listar(a.leer(), 'area-0').length, 0);
});

test('marcar y posponer editan solo su línea y avisan si la nota cambió', () => {
  const a = almacen();
  const { id } = a.guardarNota({ titulo: 'N', texto: '- [ ] A 📅 2026-12-20 y más\n- [ ] B' });
  const [x, y] = Tareas.listar(a.leer());
  a.cambiar((d) => Tareas.posponer(d, ref(x), '2026-12-26'));
  a.cambiar((d) => Tareas.posponer(d, ref(y), '2026-12-27'));
  assert.equal(a.leer().notas[0].texto, '- [ ] A 📅 2026-12-26 y más\n- [ ] B 📅 2026-12-27');
  assert.throws(() => a.cambiar((d) => Tareas.alternar(d, ref(x))), /La nota cambió/);
  a.cambiar((d) => Tareas.alternar(d, { notaId: id, linea: 1 }));
  a.cambiar((d) => Tareas.posponer(d, { notaId: id, linea: 0 }, ''));
  assert.equal(a.leer().notas[0].texto, '- [ ] A y más\n- [x] B 📅 2026-12-27');
});

test('las tareas rápidas se juntan en una nota por carpeta', () => {
  const a = almacen();
  const agregar = (t) => a.cambiar((d) => Tareas.agregar(d, t));
  agregar({ texto: ' Comprar  pan ', carpetaId: 'area-4', fecha: '2026-12-25' });
  agregar({ texto: 'Barrer', carpetaId: 'area-4' });
  agregar({ texto: 'Llamar' });
  assert.throws(() => agregar({ texto: ' ' }), /Escribe la tarea/);
  assert.deepEqual(a.leer().notas.map((n) => [n.titulo, n.carpetaId, n.texto]), [
    ['Tareas sueltas de Hogar', 'area-4', '- [ ] Comprar pan 📅 2026-12-25\n- [ ] Barrer'],
    ['Tareas sueltas', null, '- [ ] Llamar']]);
});
