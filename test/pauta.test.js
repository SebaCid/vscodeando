const test = require('node:test');
const assert = require('node:assert/strict');
const Pauta = require('../pauta.js');
const Markdown = require('../markdown.js');

const crudo = (p) => Buffer.from(JSON.stringify(p)).toString('base64url');
// Como lo arma Pautas: cada texto va una vez y las noches usan su posición.
function codificar(p) {
  if (!p?.noches) return crudo(p);
  const textos = [];
  const pos = (t) => (textos.includes(t) ? textos.indexOf(t) : textos.push(t) - 1);
  const noches = p.noches.map((n) => [n.dia, pos(n.nombre), n.puestos.flat().map(pos)]);
  return crudo({ ...p, textos, noches });
}
const noche = (dia, quien = 'Persona Ñ') => ({ dia, nombre: 'Pauta 1, noche 1', puestos: [['Puesto A', quien]] });
const envio = (desde, hasta, ...noches) => ({ version: 1, desde, hasta, noches });
const vacios = () => ({ notas: [], carpetas: [], bases: [], papelera: [] });

test('lee lo enviado, con tildes, y lo ordena por día', () => {
  const p = Pauta.leer(codificar(envio('2027-01-01', '2027-01-31', noche('2027-01-06'), noche('2027-01-05'))));
  assert.deepEqual(p.noches.map((n) => n.dia), ['2027-01-05', '2027-01-06']);
  assert.equal(p.noches[0].puestos[0][1], 'Persona Ñ');
});

test('rechaza lo cortado, lo dañado y lo de una versión más nueva', () => {
  const bueno = codificar(envio('2027-01-01', '2027-01-31', noche('2027-01-05')));
  assert.throws(() => Pauta.leer(bueno.slice(0, -9)), /incompletos/);
  assert.throws(() => Pauta.leer(''), /incompletos/);
  assert.throws(() => Pauta.leer(codificar({ version: 2 })), /más nueva/);
  for (const malo of [null, {}, envio('2027-02-30', '2027-03-31'), envio('2027-01-01', '2027-01-31', noche('2027-02-05')),
    envio('2027-01-01', '2027-01-31', noche('2027-01-05'), noche('2027-01-05')), envio('2027-01-01', '2027-01-31', { dia: '2027-01-05', nombre: 1, puestos: [] })]) {
    assert.throws(() => Pauta.leer(codificar(malo)), /No se pudieron leer/);
  }
});

test('solo acepta como origen una dirección de claude.ai', () => {
  const con = (origen) => Pauta.leer(codificar({ ...envio('2027-01-01', '2027-01-31'), origen })).origen;
  assert.equal(con('https://claude.ai/artifact/abc'), 'https://claude.ai/artifact/abc');
  assert.equal(con('javascript:alert(1)'), '');
  assert.equal(con('https://claude.ai.otro.com/x'), '');
});

test('un envío nuevo reemplaza su período y conserva los días anteriores', () => {
  const antes = envio('2027-01-01', '2027-02-28', noche('2027-01-05'), noche('2027-02-05', 'Anterior'));
  const p = Pauta.combinar(antes, envio('2027-02-01', '2027-03-31', noche('2027-02-06', 'Nueva')));
  assert.deepEqual([p.desde, p.hasta, p.noches.map((n) => n.dia)], ['2027-01-01', '2027-03-31', ['2027-01-05', '2027-02-06']]);
});

test('distingue turno, libre y sin datos', () => {
  const p = envio('2027-01-01', '2027-01-31', noche('2027-01-05'));
  assert.deepEqual(['2027-01-05', '2027-01-06', '2027-02-01'].map((d) => Pauta.estado(p, d)), ['turno', 'libre', 'desconocido']);
  assert.equal(Pauta.estado(null, '2027-01-05'), 'desconocido');
  assert.equal(Pauta.proxima(p, '2027-01-05'), undefined);
});

test('guarda una noche como nota una sola vez y respeta lo escrito', () => {
  const datos = vacios();
  const nota = Pauta.guardar(datos, noche('2027-01-05', 'A *B* [[C]]'));
  assert.equal(nota.titulo, 'Turno noche 2027-01-05');
  assert.match(Markdown.aHtml(nota.texto, () => false, (t) => t), /A \*B\* \[\[C\]\]/);
  nota.texto += '\nTodo tranquilo';
  assert.equal(Pauta.guardar(datos, noche('2027-01-05', 'Otra')), nota);
  assert.equal(datos.notas.length, 1);
  assert.match(nota.texto, /Todo tranquilo/);
});
