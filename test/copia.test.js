const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const Bases = require('../bases.js');
const Carpetas = require('../carpetas.js');
const Copia = require('../copia.js');
const Papelera = require('../papelera.js');
const { crearAlmacen } = require('../notas.js');

function almacen() {
  const m = new Map();
  return crearAlmacen({ getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) });
}

function conDatos() {
  const a = almacen();
  const sub = a.cambiar((d) => Carpetas.crear(d, { nombre: 'Viajes', padreId: 'area-0' })).id;
  const base = a.cambiar((d) => Bases.crearBase(d, { nombre: 'Gastos', carpetaId: 'area-3' }));
  a.cambiar((d) => Bases.agregarPropiedad(d, base.id, { nombre: 'Monto', tipo: 'numero' }));
  const [estado, fecha, monto] = a.leer().bases[0].propiedades;
  a.cambiar((d) => Bases.editarVista(d, base.id, base.vistas[0].id,
    { filtros: [{ prop: monto.id, cond: 'desde', valor: '10' }], orden: { prop: 'titulo', desc: true } }));
  a.guardarNota({ titulo: 'Qué ver', texto: '- [ ] Castro 📅 2027-01-16\n\n[[Luz]] 🏝️', carpetaId: sub });
  a.guardarNota({ titulo: 'Luz', texto: 'Boleta', baseId: base.id,
    valores: { [estado.id]: estado.opciones[2].id, [fecha.id]: '2026-12-25', [monto.id]: '25000' } });
  a.guardarNota({ titulo: '¿Qué? <1>', texto: '' });
  const { id } = a.guardarNota({ titulo: 'Borrada', texto: 'x' });
  a.cambiar((d) => Papelera.tirarNota(d, id));
  return a;
}

test('exportar y restaurar conserva notas, carpetas, bases, vistas y papelera', async () => {
  const datos = conDatos().leer();
  const { datos: vuelta, fecha } = await Copia.importar(Copia.exportar(datos, new Date(2026, 11, 25)));
  assert.deepEqual(vuelta, datos);
  assert.equal(fecha.getFullYear(), 2026);
  const otro = almacen();
  otro.guardarNota({ titulo: 'Anterior', texto: '' });
  const anteriores = otro.reemplazar(vuelta);
  assert.deepEqual(otro.leer(), datos);
  otro.reemplazar(anteriores);
  assert.equal(otro.leer().notas[0].titulo, 'Anterior');
});

test('el ZIP lo abren otros programas, con una nota .md por archivo', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'copia-'));
  t.after(() => fs.rmSync(dir, { recursive: true }));
  const zip = path.join(dir, 'copia.zip');
  fs.writeFileSync(zip, Copia.exportar(conDatos().leer()));
  try {
    execFileSync('python3', ['-m', 'zipfile', '-e', zip, dir]);
  } catch (e) {
    if (e.code === 'ENOENT') return t.skip('necesita python3');
    throw e;
  }
  assert.match(fs.readFileSync(path.join(dir, 'Personal/Viajes/Qué ver.md'), 'utf8'), /\[\[Luz\]\] 🏝️\n$/);
  assert.equal(fs.readFileSync(path.join(dir, 'Finanzas/Luz.md'), 'utf8'),
    '---\nbase: "Gastos"\n"Estado": "Listo"\n"Fecha": 2026-12-25\n"Monto": 25000\n---\n\nBoleta\n');
  assert.ok(fs.existsSync(path.join(dir, '¿Qué- -1-.md')));
});

// Un ZIP con compresión, como el que haría otro programa.
function conJson(datos) {
  const texto = Buffer.from(JSON.stringify({ app: 'segundo-cerebro', version: 1, fecha: '2026-12-25T00:00:00Z', datos }));
  const comprimido = zlib.deflateRawSync(texto);
  const nombre = Buffer.from('copia/segundo-cerebro.json');
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50);
  local.writeUInt16LE(nombre.length, 26);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50);
  central.writeUInt16LE(8, 10);
  central.writeUInt32LE(zlib.crc32(texto), 16);
  central.writeUInt32LE(comprimido.length, 20);
  central.writeUInt16LE(nombre.length, 28);
  const fin = Buffer.alloc(22);
  fin.writeUInt32LE(0x06054b50);
  fin.writeUInt16LE(1, 10);
  fin.writeUInt32LE(local.length + nombre.length + comprimido.length, 16);
  return new Uint8Array(Buffer.concat([local, nombre, comprimido, central, nombre, fin]));
}

test('acepta una copia que otro programa volvió a comprimir', async () => {
  const datos = conDatos().leer();
  assert.deepEqual((await Copia.importar(conJson(datos))).datos, datos);
});

test('rechaza archivos que no son una copia o están dañados', async () => {
  const datos = conDatos().leer();
  await assert.rejects(Copia.importar(new TextEncoder().encode('hola')), /No se pudo leer/);
  const zip = Copia.exportar(datos);
  const roto = zip.slice();
  roto[Buffer.from(zip).lastIndexOf('Boleta')] ^= 1;
  await assert.rejects(Copia.importar(roto), /No se pudo leer/);
  for (const romper of [
    (d) => { d.notas[0].carpetaId = 'nada'; },
    (d) => { d.notas[0].texto = 5; },
    (d) => { d.carpetas[0].padreId = d.carpetas.at(-1).id; },
    (d) => { d.bases[0].vistas = []; },
    (d) => { d.bases[0].vistas[0].filtros[0].prop = 'nada'; },
    (d) => { delete d.papelera; },
  ]) {
    const malos = structuredClone(datos);
    romper(malos);
    await assert.rejects(Copia.importar(conJson(malos)), /dañada/, String(romper));
  }
});
