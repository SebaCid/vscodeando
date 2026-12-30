const test = require('node:test');
const assert = require('node:assert/strict');
const Bases = require('../bases.js');
const Carpetas = require('../carpetas.js');
const Copia = require('../copia.js');
const Obsidian = require('../obsidian.js');
const Papelera = require('../papelera.js');
const { crearAlmacen } = require('../notas.js');

// Carpeta en memoria con la misma forma que la del navegador. No distingue mayúsculas, como Android.
let reloj = 1000;
const error = (name) => Object.assign(new Error(name), { name });
function carpeta() {
  const hijos = new Map();
  const k = (n) => n.toLowerCase();
  const dir = {
    kind: 'directory', hijos,
    async* entries() { for (const [, [n, h]] of [...hijos]) yield [n, h]; },
    async getDirectoryHandle(n, { create } = {}) {
      if (!hijos.has(k(n))) { if (!create) throw error('NotFoundError'); hijos.set(k(n), [n, carpeta()]); }
      const h = hijos.get(k(n))[1];
      if (h.kind !== 'directory') throw error('TypeMismatchError');
      return h;
    },
    async getFileHandle(n, { create } = {}) {
      if (!hijos.has(k(n))) { if (!create) throw error('NotFoundError'); hijos.set(k(n), [n, archivo('')]); }
      return hijos.get(k(n))[1];
    },
    async removeEntry(n) {
      const h = hijos.get(k(n))?.[1];
      if (!h) throw error('NotFoundError');
      if (h.hijos?.size) throw error('InvalidModificationError');
      hijos.delete(k(n));
    },
  };
  return dir;
}
function archivo(texto) {
  const a = { kind: 'file', texto, mod: ++reloj, escrituras: 0 };
  a.getFile = async () => {
    if (a.roto) throw error('NotReadableError');
    const t = a.texto;
    return { lastModified: a.mod, size: Buffer.byteLength(t), text: async () => t };
  };
  a.createWritable = async () => {
    let t = '';
    return { write: async (x) => { t += x; }, close: async () => { a.texto = t; a.mod = ++reloj; a.escrituras++; } };
  };
  return a;
}

function mundo(archivos = {}) {
  const m = new Map();
  const w = {
    almacen: crearAlmacen({ getItem: (x) => m.get(x) ?? null, setItem: (x, v) => m.set(x, v) }),
    dir: carpeta(), estado: Obsidian.estadoNuevo(), preguntas: [], respuesta: true, ocupadas: new Set(),
    async poner(ruta, texto) {
      const partes = ruta.split('/');
      const nombre = partes.pop();
      let d = w.dir;
      for (const p of partes) d = await d.getDirectoryHandle(p, { create: true });
      if (texto === undefined) return d.getDirectoryHandle(nombre, { create: true });
      const h = await d.getFileHandle(nombre, { create: true });
      Object.assign(h, { texto, mod: ++reloj });
      return h;
    },
    async quitar(ruta) {
      const partes = ruta.split('/');
      const nombre = partes.pop();
      let d = w.dir;
      for (const p of partes) d = await d.getDirectoryHandle(p);
      const h = d.hijos.get(nombre.toLowerCase());
      d.hijos.delete(nombre.toLowerCase());
      return h[1];
    },
    async renombrar(de, a) { // un archivo o una carpeta entera
      const h = await w.quitar(de);
      const partes = a.split('/');
      const nombre = partes.pop();
      let d = w.dir;
      for (const p of partes) d = await d.getDirectoryHandle(p, { create: true });
      d.hijos.set(nombre.toLowerCase(), [nombre, h]);
    },
    ver() {
      const todo = {};
      const recorrer = (d, r) => { for (const [n, h] of d.hijos.values()) if (h.kind === 'file') todo[r + n] = h.texto; else recorrer(h, `${r}${n}/`); };
      recorrer(w.dir, '');
      return todo;
    },
    dirs() {
      const todo = [];
      const recorrer = (d, r) => { for (const [n, h] of d.hijos.values()) if (h.kind !== 'file') { todo.push(r + n); recorrer(h, `${r}${n}/`); } };
      recorrer(w.dir, '');
      return todo.sort();
    },
    datos: () => w.almacen.leer(),
    nota: (t) => w.datos().notas.find((n) => n.titulo === t),
    lugar: (t) => Carpetas.nombreRuta(w.datos(), w.nota(t).carpetaId),
    editar: (t, cambios) => { const n = w.nota(t); return w.almacen.guardarNota({ ...n, ...cambios }); },
    async sinc() {
      const r = await Obsidian.sincronizar({ dir: w.dir, almacen: w.almacen, estado: w.estado, ocupadas: () => w.ocupadas,
        confirmar: async (p) => { w.preguntas.push(p.motivo); return w.respuesta; } });
      if (r) assert.deepEqual(r.problemas, []);
      return r;
    },
    // Tras sincronizar, otra vuelta no debe encontrar nada que hacer.
    async quieto() {
      const [antes, archivos1] = [w.datos(), w.ver()];
      const r = await w.sinc();
      assert.equal(r.escritas, 0);
      assert.equal(r.cambioApp, false);
      assert.deepEqual([w.datos(), w.ver()], [antes, archivos1]);
    },
  };
  return Promise.all(Object.entries(archivos).map(([r, t]) => w.poner(r, t))).then(() => w);
}

const BOVEDA = {
  '.obsidian/app.json': '{}', 'Inicio.md': '\nHola [[Viajes/Ideas]]\n\n', 'Viajes/Ideas.md': '---\ntags:\n  - sur\naliases: [plan]\n---\n# Sur\r\n- [ ] Pasajes 📅 2027-01-05\r\n',
  'Viajes/foto.png': 'x', 'Trabajo/Ideas.md': 'otra', 'Vacía.md': '', 'Trabajo/Clientes/Ana.md': 'Ana  ',
};

test('la primera conexión trae las notas sin tocar ningún archivo existente', async () => {
  const w = await mundo(BOVEDA);
  w.almacen.guardarNota({ titulo: 'De la app', texto: 'hola', carpetaId: 'area-0' });
  const r = await w.sinc();
  assert.deepEqual(w.preguntas, ['primera']);
  assert.equal(r.resumen.nuevas, 5);
  assert.equal(r.esBoveda, true);
  assert.deepEqual(w.ver(), { ...BOVEDA, 'Personal/De la app.md': 'hola\n' });
  assert.equal(w.lugar('Ana'), 'Trabajo › Clientes');
  const ideas = w.datos().notas.filter((n) => n.titulo.startsWith('Ideas'));
  assert.deepEqual(ideas.map((n) => n.titulo).sort(), ['Ideas', 'Ideas 2']);
  assert(!w.dirs().includes('Salud')); // no crea carpetas vacías
  await w.quieto();
});

test('si se responde que no, nada cambia', async () => {
  const w = await mundo(BOVEDA);
  w.respuesta = false;
  const antes = w.datos();
  assert.equal(await w.sinc(), null);
  assert.deepEqual([w.datos(), w.ver(), w.estado], [antes, BOVEDA, Obsidian.estadoNuevo()]);
});

test('los cambios pasan en los dos sentidos y conservan las propiedades de Obsidian', async () => {
  const w = await mundo({ 'A.md': '---\ntags: [x]\ncssclasses:\n  - ancho\n---\nuno', 'B.md': 'dos' });
  await w.sinc();
  w.editar('A', { texto: 'uno más' });
  await w.poner('B.md', 'dos más');
  await w.poner('Nueva/C.md', 'tres');
  await w.sinc();
  assert.equal(w.ver()['A.md'], '---\ntags: [x]\ncssclasses:\n  - ancho\n---\nuno más\n');
  assert.equal(w.nota('B').texto, 'dos más');
  assert.equal(w.lugar('C'), 'Nueva');
  await w.quieto();
});

test('una nota cambiada en ambos lados conserva las dos versiones', async () => {
  const w = await mundo({ 'A.md': 'uno' });
  await w.sinc();
  w.editar('A', { texto: 'de la app' });
  await w.poner('A.md', 'de Obsidian');
  const r = await w.sinc();
  assert.equal(r.resumen.conflictos, 1);
  assert.equal(w.nota('A').texto, 'de Obsidian');
  const copia = w.datos().notas.find((n) => n.titulo.startsWith('A (conflicto'));
  assert.equal(copia.texto, 'de la app');
  assert.equal(w.ver()['A.md'], 'de Obsidian');
  assert.equal(w.ver()[`${copia.titulo}.md`], 'de la app\n');
  await w.quieto();
  // El mismo cambio en ambos lados no es un conflicto.
  w.editar('A', { texto: 'igual' });
  await w.poner('A.md', 'igual');
  assert.equal((await w.sinc()).resumen.conflictos, 0);
  await w.quieto();
});

test('al conectar, una nota distinta en el mismo lugar conserva las dos versiones', async () => {
  const w = await mundo({ 'Personal/A.md': 'de Obsidian', 'Personal/B.md': 'igual' });
  w.almacen.guardarNota({ titulo: 'A', texto: 'de la app', carpetaId: 'area-0' });
  w.almacen.guardarNota({ titulo: 'B', texto: 'igual', carpetaId: 'area-0' });
  await w.sinc();
  assert.equal(w.datos().notas.length, 3);
  assert.equal(w.ver()['Personal/A.md'], 'de Obsidian');
  assert(Object.values(w.ver()).includes('de la app\n'));
  await w.quieto();
});

test('lo borrado se puede recuperar en ambos lados', async () => {
  const w = await mundo({ 'A.md': 'uno', 'B.md': 'dos', 'C.md': 'tres', 'D.md': 'cuatro' });
  await w.sinc();
  await w.quitar('A.md');
  w.almacen.cambiar((d) => Papelera.tirarNota(d, d.notas.find((n) => n.titulo === 'B').id));
  // Borradas en un lado y cambiadas en el otro: vuelven.
  await w.quitar('C.md');
  w.editar('C', { texto: 'tres más' });
  w.almacen.cambiar((d) => Papelera.tirarNota(d, d.notas.find((n) => n.titulo === 'D').id));
  await w.poner('D.md', 'cuatro más');
  await w.sinc();
  assert(!w.nota('A') && !w.nota('B'));
  assert.deepEqual(w.datos().papelera.map((l) => l.nombre).sort(), ['A', 'B', 'D']);
  assert.deepEqual(w.ver(), { '.trash/B.md': 'dos', 'C.md': 'tres más\n', 'D.md': 'cuatro más' });
  assert.equal(w.nota('D').texto, 'cuatro más');
  await w.quieto();
  w.almacen.cambiar((d) => Papelera.recuperar(d, d.papelera.find((l) => l.nombre === 'A').id));
  await w.sinc();
  assert.equal(w.ver()['A.md'], 'uno\n');
});

test('pregunta antes si desaparecen muchas notas, y no lo hace si se responde que no', async () => {
  const w = await mundo(Object.fromEntries([...Array(10)].map((_, i) => [`N${i}.md`, `n${i}`])));
  await w.sinc();
  for (let i = 0; i < 8; i++) await w.quitar(`N${i}.md`);
  w.respuesta = false;
  assert.equal(await w.sinc(), null);
  assert.equal(w.datos().notas.length, 10);
  assert.equal(w.preguntas.at(-1), 'borradas-obsidian');
});

test('un archivo que no se puede leer no se toma por borrado', async () => {
  const w = await mundo({ 'A.md': 'uno' });
  await w.sinc();
  const h = await w.poner('A.md', 'dos');
  h.roto = true;
  const r = await Obsidian.sincronizar({ dir: w.dir, almacen: w.almacen, estado: w.estado });
  assert.equal(r.problemas.length, 1);
  assert.equal(w.nota('A').texto, 'uno');
  h.roto = false;
  await w.sinc();
  assert.equal(w.nota('A').texto, 'dos');
});

test('renombrar y mover en Obsidian conserva la nota y sus enlaces', async () => {
  const w = await mundo({ 'Viajes/Sur/A.md': 'uno', 'Viajes/Sur/B.md': 'va a [[A]]', 'Viajes/Norte/C.md': 'c' });
  await w.sinc();
  const [a, sur] = [w.nota('A').id, w.nota('A').carpetaId];
  await w.renombrar('Viajes/Sur/A.md', 'Viajes/Sur/Alfa.md');
  await w.sinc();
  assert.equal(w.nota('Alfa').id, a);
  assert.equal(w.nota('B').texto, 'va a [[Alfa]]');
  await w.quieto();
  assert.equal(w.ver()['Viajes/Sur/B.md'], 'va a [[Alfa]]\n');
  // La carpeta entera: sigue siendo la misma.
  await w.renombrar('Viajes', 'Paseos');
  await w.sinc();
  assert.equal(w.nota('Alfa').carpetaId, sur);
  assert.equal(w.lugar('Alfa'), 'Paseos › Sur');
  assert(!w.datos().carpetas.some((c) => c.nombre === 'Viajes'));
  assert.equal(w.datos().papelera.length, 0);
  await w.quieto();
  // Movida y editada a la vez.
  await w.quitar('Paseos/Norte/C.md');
  await w.poner('C.md', 'c más');
  await w.sinc();
  assert.equal(w.lugar('C'), 'Sin carpeta');
  assert.equal(w.nota('C').texto, 'c más');
  await w.quieto();
});

test('renombrar y mover en la app mueve los archivos', async () => {
  const w = await mundo({ 'Viajes/A.md': 'uno', 'Viajes/B.md': 'va a [[A]]', 'Viajes/foto.png': 'x', 'Solo/C.md': 'c' });
  await w.sinc();
  w.editar('A', { titulo: 'Alfa' });
  w.almacen.cambiar((d) => Carpetas.editar(d, d.carpetas.find((c) => c.nombre === 'Solo').id, { nombre: 'Sola', padreId: null }));
  await w.sinc();
  assert.deepEqual(w.ver(), { 'Viajes/B.md': 'va a [[Alfa]]\n', 'Viajes/foto.png': 'x', 'Viajes/Alfa.md': 'uno\n', 'Sola/C.md': 'c\n' });
  assert.deepEqual(w.dirs(), ['Sola', 'Viajes']);
  await w.quieto();
  // Cambiar solo mayúsculas no mueve el archivo ni lo pierde.
  w.editar('Alfa', { titulo: 'ALFA' });
  await w.sinc();
  assert.equal(w.ver()['Viajes/Alfa.md'], 'uno\n');
});

test('las carpetas vacías se crean y se quitan', async () => {
  const w = await mundo({ 'A.md': 'uno' });
  await w.poner('Ideas/Sueltas');
  await w.sinc();
  assert(w.datos().carpetas.some((c) => c.nombre === 'Sueltas'));
  await w.quieto();
  w.almacen.cambiar((d) => Carpetas.editar(d, d.carpetas.find((c) => c.nombre === 'Sueltas').id, { nombre: 'Otras', padreId: d.carpetas.find((c) => c.nombre === 'Ideas').id }));
  await w.sinc();
  assert.deepEqual(w.dirs(), ['Ideas', 'Ideas/Otras']);
  await w.quitar('Ideas');
  await w.sinc();
  assert(!w.datos().carpetas.some((c) => ['Ideas', 'Otras'].includes(c.nombre)));
  assert.equal(w.datos().carpetas.length, 5);
  await w.quieto();
});

test('las propiedades de una base se editan en ambos lados', async () => {
  const w = await mundo();
  const base = w.almacen.cambiar((d) => Bases.crearBase(d, { nombre: 'Libros', carpetaId: 'area-0' }));
  for (const [nombre, tipo] of [['Páginas', 'numero'], ['Temas', 'multiple'], ['Leído', 'casilla'], ['Autor', 'enlace']]) w.almacen.cambiar((d) => Bases.agregarPropiedad(d, base.id, { nombre, tipo }));
  const autor = w.almacen.guardarNota({ titulo: 'Rulfo', texto: '' });
  const [estado, , paginas, , leido, porAutor] = w.datos().bases[0].propiedades;
  w.almacen.guardarNota({ titulo: 'Pedro Páramo', texto: 'Comala', baseId: base.id,
    valores: { [estado.id]: estado.opciones[0].id, [paginas.id]: '120', [leido.id]: true, [porAutor.id]: autor.id } });
  await w.sinc();
  assert.equal(w.ver()['Personal/Pedro Páramo.md'], '---\nbase: "Libros"\n"Estado": "Pendiente"\n"Páginas": 120\n"Leído": true\n"Autor": "[[Rulfo]]"\n---\n\nComala\n');
  await w.poner('Personal/Pedro Páramo.md', '---\nbase: Libros\nEstado: Releer\nPáginas: muchas\nTemas:\n  - México\n  - "Muerte, vida"\nLeído: false\nAutor: "[[Rulfo]]"\ntags:\n  - novela\n---\nComala');
  await w.sinc();
  const texto = (p) => Bases.textoDe(w.datos(), w.nota('Pedro Páramo'), w.datos().bases[0].propiedades.find((x) => x.nombre === p));
  assert.deepEqual(['Estado', 'Páginas', 'Temas', 'Leído', 'Autor'].map(texto), ['Releer', '', 'México, Muerte, vida', '', 'Rulfo']);
  await w.quieto();
  w.editar('Pedro Páramo', { texto: 'Comala.' });
  await w.sinc();
  assert.equal(w.ver()['Personal/Pedro Páramo.md'],
    '---\nbase: "Libros"\n"Estado": "Releer"\n"Temas": ["México", "Muerte, vida"]\n"Autor": "[[Rulfo]]"\nPáginas: muchas\ntags:\n  - novela\n---\n\nComala.\n');
  await w.poner('Personal/Ficciones.md', '---\nbase: Libros\nPáginas: 200\n---\nBorges');
  await w.sinc();
  assert.equal(w.nota('Ficciones').baseId, base.id);
  assert.equal(w.nota('Ficciones').valores[paginas.id], 200);
  await w.quieto();
});

test('la nota que se está editando no cambia por debajo', async () => {
  const w = await mundo({ 'A.md': 'uno', 'B.md': 'x' });
  await w.sinc();
  w.ocupadas.add(w.nota('A').id);
  await w.poner('A.md', 'de Obsidian');
  await w.renombrar('B.md', 'Be.md');
  w.editar('A', { texto: 'escribiendo' });
  await w.sinc();
  assert.equal(w.nota('A').texto, 'escribiendo');
  assert.equal(w.ver()['A.md'], 'de Obsidian');
  assert.equal(w.datos().notas.length, 2);
  w.ocupadas.clear();
  assert.equal((await w.sinc()).resumen.conflictos, 1);
  assert(w.nota('Be'));
  await w.quieto();
});

test('si se corta a la mitad o se pierde el estado, no duplica ni pierde notas', async () => {
  const w = await mundo(BOVEDA);
  w.almacen.guardarNota({ titulo: 'De la app', texto: 'hola' });
  await w.sinc();
  const [notas, archivos] = [w.datos().notas.length, w.ver()];
  w.estado = Obsidian.estadoNuevo();
  await w.sinc();
  assert.deepEqual(w.ver(), archivos);
  assert.equal(w.datos().papelera.length, 0);
  assert.equal(w.datos().notas.length, notas);
});

test('leer propiedades de YAML conserva lo que no se entiende', () => {
  const y = 'a: 1\n"b c": \'d\'\'e\'\nlista:\n- x\n- "y, z"\nobjeto:\n  k: v\ntexto: |\n  uno\n  dos\nurl: https://x.cl/a\nvacio:';
  const l = Copia.leerYaml(y);
  assert.deepEqual(l.map((x) => [x.nombre, x.valor]), [['a', '1'], ['b c', "d'e"], ['lista', ['x', 'y, z']], ['objeto', undefined], ['texto', undefined], ['url', 'https://x.cl/a'], ['vacio', null]]);
  assert.equal(l.map((x) => x.crudo).join('\n'), y);
});
