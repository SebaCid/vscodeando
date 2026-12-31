const test = require('node:test');
const assert = require('node:assert/strict');
const { alternar, MARCAS } = require('../formato.js');
const { aHtml, resumir } = require('../markdown.js');

// «‹» y «›» señalan la selección; «|» el cursor.
function dar(escrito, ...nombres) {
  let ini = escrito.search(/[‹|]/);
  let fin = escrito.includes('›') ? escrito.indexOf('›') - 1 : ini;
  let texto = escrito.replace(/[‹›|]/g, '');
  for (const n of nombres) ({ texto, ini, fin } = alternar(texto, ini, fin, n));
  return ini === fin ? `${texto.slice(0, ini)}|${texto.slice(ini)}` : `${texto.slice(0, ini)}‹${texto.slice(ini, fin)}›${texto.slice(fin)}`;
}

test('cada formato se pone y se quita sin perder la selección', () => {
  for (const [nombre, [a, c]] of Object.entries(MARCAS)) {
    assert.equal(dar('una ‹idea› más', nombre), `una ${a}‹idea›${c} más`);
    assert.equal(dar('una ‹idea› más', nombre, nombre), 'una ‹idea› más');
    assert.equal(dar(`una ‹${a}idea${c}› más`, nombre), 'una ‹idea› más');
    assert.equal(dar('una |', nombre), `una ${a}|${c}`);
    assert.equal(dar('una |', nombre, nombre), 'una |');
  }
});

test('los formatos se combinan y se quita solo el pedido', () => {
  assert.equal(dar('‹x›', 'negrita', 'cursiva'), '***‹x›***');
  assert.equal(dar('‹x›', 'negrita', 'cursiva', 'negrita'), '*‹x›*');
  assert.equal(dar('‹x›', 'negrita', 'cursiva', 'cursiva'), '**‹x›**');
  assert.equal(dar('‹x›', 'cursiva', 'subrayado', 'cursiva'), '<u>‹x›</u>');
  assert.equal(dar('‹**a** y **b**›', 'cursiva'), '*‹**a** y **b**›*');
});

test('respeta espacios, viñetas, líneas y la palabra del cursor', () => {
  assert.equal(dar('a‹ b ›c', 'cursiva'), 'a *‹b›* c');
  assert.equal(dar('ho|la', 'subrayado'), '<u>ho|la</u>');
  assert.equal(dar('‹- [ ] uno\n\n## dos›', 'tachado'), '- [ ] ~~‹uno~~\n\n## ~~dos›~~');
  assert.equal(dar('‹- [ ] uno\n\n## dos›', 'tachado', 'tachado'), '- [ ] ‹uno\n\n## dos›');
  assert.equal(dar('‹ ›', 'cursiva'), '‹ ›');
});

test('al leer se ven los formatos y el resto del HTML sigue sin ejecutarse', () => {
  const html = (t) => aHtml(t).trim();
  assert.equal(html('*a* ~~b~~ <u>c</u> H<sub>2</sub>O x<sup>2</sup>'),
    '<p><em>a</em> <s>b</s> <u>c</u> H<sub>2</sub>O x<sup>2</sup></p>');
  assert.equal(html('<u>**a** <sup>b</sup></u>'), '<p><u><strong>a</strong> <sup>b</sup></u></p>');
  assert.equal(html('***<u>x</u>***'), '<p><em><strong><u>x</u></strong></em></p>');
  assert.equal(html('<u>sin cerrar'), '<p>&lt;u&gt;sin cerrar</p>');
  assert.match(html('<u onclick="x">a</u> <u><script>b</script></u>'), /&lt;u onclick=.*<u>&lt;script&gt;/);
  assert.equal(html('`<u>a</u>`'), '<p><code>&lt;u&gt;a&lt;/u&gt;</code></p>');
  assert.equal(resumir('<u>a</u> H<sub>2</sub>O').texto, 'a H2O');
});
