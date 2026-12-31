const test = require('node:test');
const assert = require('node:assert/strict');
const { analizar, retroceso } = require('../vivo.js');
const { resumir } = require('../markdown.js');

// Lo que queda a la vista: sin los tramos ocultos. «^» es el cursor.
function ver(marcado, tecleado = false) {
  const cursor = marcado.indexOf('^');
  const texto = cursor < 0 ? marcado : marcado.slice(0, cursor) + marcado.slice(cursor + 1);
  const { ocultos } = analizar(texto, { cursor, recien: tecleado ? cursor : -1 });
  let r = '';
  let pos = 0;
  for (const o of ocultos) {
    r += texto.slice(pos, o.desde) + ({ punto: '• ', casilla: o.hecha ? '☑ ' : '☐ ', fecha: texto.slice(o.desde, o.hasta) }[o.tipo] ?? '');
    pos = o.hasta;
  }
  return r + texto.slice(pos);
}

test('la marca se ve hasta terminarla y se oculta al agregar un espacio', () => {
  for (const [a, b] of [['**hola**', 'hola'], ['*hola*', 'hola'], ['~~hola~~', 'hola'], ['==hola==', 'hola'], ['`hola`', 'hola'],
    ['<u>hola</u>', 'hola'], ['H<sub>2</sub>', 'H2'], ['[[Nota]]', 'Nota'], ['[[Nota#Uno|otra]]', 'otra'], ['[web](https://a.cl)', 'web']]) {
    assert.equal(ver(`${a}^`, true), a);
    assert.equal(ver(`${a} ^`, true), `${b} `);
    assert.equal(ver(`${a}^`), b);
  }
  assert.equal(ver('**hola^', true), '**hola');
  assert.equal(ver('#^', true), '#');
  assert.deepEqual(['# ^', '###### a^', '> ^', '- ^', '- [ ] ^', '- [x] a^'].map((t) => ver(t, true)), ['', 'a', '', '• ', '☐ ', '☑ a']);
});

test('lo que queda a la vista es lo mismo que al leer', () => {
  for (const t of ['**a** *b* ***c*** __d__ _e_ ~~f~~', 'snake_case_x 2 * 3 * 4 a*b*c', '**a *b* c** *a **b** c*', '*a **b*', '**a*', '\\*no\\* \\[x\\]',
    '`**a**` ``a`b``', '==a **b**== = == x', '<u>*a*</u> <b>x</b> <u>y', '[a **b**](https://x.cl/a_b_c) https://x.cl/a_b_c', '[x](javascript:alert(1))',
    '**[[Nota]]** [[Nota#Uno|dos]] #idea a#b #12', '**(a)**b **"a"** a**"b"**', '~~a ~b~~ ~c~', '* ** a', '**a **b', '***a** b*', '***a* b**',
    '# Uno *dos*', '- uno **a**', '- [ ] Pagar 📅 2027-01-05', '- [x] listo', '> cita *b*']) {
    assert.equal(ver(t).trim(), resumir(t).texto.replace(/ › /, '#').trim(), t);
  }
});

test('un espacio recién puesto no quita el formato', () => {
  assert.equal(ver('**hola ^**'), 'hola ');
  assert.equal(ver('**^**'), '');
  assert.equal(ver('**hola ** x^'), '**hola ** x');
});

test('el código, las tablas y las listas se reconocen por líneas', () => {
  const { lineas, tablas, ocultos } = analizar('```js\n**a**\n# b\n```\n\n| a | b |\n| - | - |\n| 1 | 2 |\n\n- a\n  - b\n    - c\n- d\n\n---\ntexto\n---');
  assert.equal(lineas.filter((l) => l.clase.includes('v-bloque-codigo')).length, 4);
  assert.deepEqual(tablas, [{ desde: 21, hasta: 50 }]);
  assert.deepEqual(lineas.filter((l) => l.clase === 'v-punto').map((l) => l.nivel), [0, 1, 2, 0]);
  assert.equal(ocultos.filter((o) => o.tipo === 'raya').length, 1);
});

test('retroceso borra lo que se ve, no las marcas', () => {
  const borrar = (marcado) => {
    const cursor = marcado.indexOf('^');
    const texto = marcado.replace('^', '');
    const tramos = retroceso(texto, analizar(texto, { cursor }), cursor);
    return tramos && tramos.reduceRight((t, [a, b]) => t.slice(0, a) + t.slice(b), texto);
  };
  assert.equal(borrar('**hola**^'), '**hol**');
  assert.equal(borrar('**h**^'), '');
  assert.equal(borrar('***h***^'), '');
  assert.equal(borrar('a **^**'), 'a ');
  assert.equal(borrar('a **^b**'), 'a**b**');
  assert.equal(borrar('**ho^la**'), '**hla**');
  assert.equal(borrar('## ^a'), 'a');
  assert.equal(borrar('  - [ ] ^a'), 'a');
  assert.equal(borrar('x 📅 2027-01-05^'), 'x ');
  assert.equal(borrar('a\n^b'), 'ab');
  assert.equal(borrar('a👍🏽^'), 'a');
  assert.equal(borrar('^a'), null);
});
