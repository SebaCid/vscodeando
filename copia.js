// Copia de seguridad: un ZIP con cada nota como archivo .md en su carpeta, para
// abrirlas en Obsidian u otro editor, y un archivo con todos los datos. Al
// restaurar se usa ese archivo, así que no se pierden bases, vistas ni papelera.
(function (raiz) {
  'use strict';

  const Bases = typeof module !== 'undefined' ? require('./bases.js') : raiz.Bases;
  const Carpetas = typeof module !== 'undefined' ? require('./carpetas.js') : raiz.Carpetas;

  const ARCHIVO = 'segundo-cerebro.json';
  const VERSION = 1;
  const utf8 = new TextEncoder();

  // --- ZIP ---

  const TABLA = Uint32Array.from({ length: 256 }, (_, n) => {
    for (let i = 0; i < 8; i++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
    return n;
  });
  function crc32(bytes) {
    let c = 0xffffffff;
    for (const b of bytes) c = TABLA[(c ^ b) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }

  // Campos en orden: [tamaño, valor], con el byte menor primero.
  function campos(...lista) {
    const v = new DataView(new ArrayBuffer(lista.reduce((s, [t]) => s + t, 0)));
    let i = 0;
    for (const [t, valor] of lista) {
      if (t === 2) v.setUint16(i, valor, true); else v.setUint32(i, valor, true);
      i += t;
    }
    return new Uint8Array(v.buffer);
  }

  // Sin comprimir: son textos cortos y así no hace falta otra biblioteca.
  function comprimir(archivos, fecha) {
    const hora = (fecha.getHours() << 11) | (fecha.getMinutes() << 5) | (fecha.getSeconds() >> 1);
    const dia = ((fecha.getFullYear() - 1980) << 9) | ((fecha.getMonth() + 1) << 5) | fecha.getDate();
    const partes = [];
    const indice = [];
    let posicion = 0;
    for (const [nombre, texto] of archivos) {
      const n = utf8.encode(nombre);
      const contenido = utf8.encode(texto);
      // versión, nombres en UTF-8, sin compresión, hora, día, suma, tamaños, largo del nombre, extra
      const comun = [[2, 20], [2, 0x800], [2, 0], [2, hora], [2, dia], [4, crc32(contenido)],
        [4, contenido.length], [4, contenido.length], [2, n.length], [2, 0]];
      partes.push(campos([4, 0x04034b50], ...comun), n, contenido);
      indice.push(campos([4, 0x02014b50], [2, 20], ...comun, [2, 0], [2, 0], [2, 0], [4, 0], [4, posicion]), n);
      posicion += 30 + n.length + contenido.length;
    }
    const largo = indice.reduce((s, p) => s + p.length, 0);
    const fin = campos([4, 0x06054b50], [2, 0], [2, 0], [2, archivos.length], [2, archivos.length], [4, largo], [4, posicion], [2, 0]);
    const zip = new Uint8Array(posicion + largo + fin.length);
    let i = 0;
    for (const p of [...partes, ...indice, fin]) {
      zip.set(p, i);
      i += p.length;
    }
    return zip;
  }

  // Lee un archivo del ZIP. Acepta también los que otro programa volvió a comprimir.
  async function extraer(zip, buscado) {
    const v = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
    let fin = zip.length - 22;
    while (fin >= 0 && v.getUint32(fin, true) !== 0x06054b50) fin--;
    if (fin < 0) throw new Error('no es un ZIP');
    let i = v.getUint32(fin + 16, true);
    for (let quedan = v.getUint16(fin + 10, true); quedan > 0; quedan--) {
      if (v.getUint32(i, true) !== 0x02014b50) throw new Error('índice dañado');
      const largoNombre = v.getUint16(i + 28, true);
      const nombre = new TextDecoder().decode(zip.subarray(i + 46, i + 46 + largoNombre));
      if (nombre === buscado || nombre.endsWith(`/${buscado}`)) {
        const local = v.getUint32(i + 42, true);
        const desde = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
        let contenido = zip.subarray(desde, desde + v.getUint32(i + 20, true));
        if (v.getUint16(i + 10, true) === 8) {
          const flujo = new Blob([contenido]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
          contenido = new Uint8Array(await new Response(flujo).arrayBuffer());
        }
        if (crc32(contenido) !== v.getUint32(i + 16, true)) throw new Error('contenido dañado');
        return new TextDecoder().decode(contenido);
      }
      i += 46 + largoNombre + v.getUint16(i + 30, true) + v.getUint16(i + 32, true);
    }
    return null;
  }

  // --- Notas como archivos .md ---

  // Quita lo que Windows, Android u Obsidian no aceptan en un nombre y lo acorta.
  function nombreSeguro(nombre) {
    let s = nombre.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-').replace(/^\.+|[. ]+$/g, '').trim() || 'Sin título';
    if (/^(con|prn|aux|nul|com\d|lpt\d)$/i.test(s)) s += '-';
    while (utf8.encode(s).length > 180) s = [...s].slice(0, -1).join('');
    return s;
  }

  const yaml = (v) => (typeof v === 'number' || typeof v === 'boolean' || (typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v)) ? String(v)
    : Array.isArray(v) ? `[${v.map(yaml).join(', ')}]` : JSON.stringify(v));

  // «base» es el nombre de la base: una propiedad que se llame igual no puede repetirlo.
  const nombrePropiedad = (p) => (p.nombre.toLowerCase() === 'base' ? `${p.nombre} (propiedad)` : p.nombre);

  // Propiedades al comienzo de la nota, en el formato de Obsidian: las de su base
  // y las que se escribieron en Obsidian y la app no usa (nota.frontal).
  function propiedades(datos, nota) {
    const base = datos.bases.find((b) => b.id === nota.baseId);
    if (!base) return nota.frontal ? `---\n${nota.frontal}\n---\n` : '';
    const lineas = [`base: ${yaml(base.nombre)}`];
    const puestas = new Set(['base']);
    for (const p of base.propiedades) {
      let v = Bases.valorDe(nota, p);
      if (v === undefined) continue;
      if (p.tipo === 'multiple') v = p.opciones.filter((o) => v.includes(o.id)).map((o) => o.nombre);
      else if (p.tipo === 'enlace') v = `[[${Bases.textoDe(datos, nota, p)}]]`;
      else if (p.tipo === 'seleccion') v = Bases.textoDe(datos, nota, p);
      lineas.push(`${yaml(nombrePropiedad(p))}: ${yaml(v)}`);
      puestas.add(nombrePropiedad(p));
    }
    for (const { nombre, crudo } of leerYaml(nota.frontal ?? '')) if (!puestas.has(nombre)) lineas.push(crudo);
    return `---\n${lineas.join('\n')}\n---\n\n`;
  }

  const comoArchivo = (datos, nota) => `${propiedades(datos, nota)}${nota.texto}\n`;

  // Separa las propiedades del texto de un archivo .md.
  function separar(archivo) {
    const todo = archivo.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
    const m = /^---[ \t]*\n([\s\S]*?\n)?---[ \t]*(?:\n|$)/.exec(todo);
    return { frontal: (m?.[1] ?? '').trimEnd(), texto: todo.slice(m ? m[0].length : 0).trim() };
  }

  // Valor simple de YAML. Devuelve undefined si es algo más complejo.
  function valorYaml(t) {
    t = t.trim();
    if (t === '' || t === '~' || t === 'null') return null;
    if (t[0] === '"') {
      try { return JSON.parse(t); } catch { return undefined; }
    }
    if (t[0] === "'") return /^'(?:[^']|'')*'$/.test(t) ? t.slice(1, -1).replace(/''/g, "'") : undefined;
    if (t[0] === '[' && !t.startsWith('[[')) {
      if (!t.endsWith(']')) return undefined;
      const partes = t.slice(1, -1).match(/"(?:[^"\\]|\\.)*"|'(?:[^']|'')*'|[^,]+/g) ?? [];
      const valores = partes.filter((x) => x.trim()).map(valorYaml);
      return valores.some((v) => v === undefined || Array.isArray(v)) ? undefined : valores;
    }
    if (/^[|>{&*!%@`]/.test(t) || / #/.test(t)) return undefined;
    if (t === 'true' || t === 'false') return t === 'true';
    return t;
  }

  // Propiedades del primer nivel, cada una con su texto original (crudo).
  function leerYaml(frontal) {
    const partes = [];
    for (const linea of frontal ? frontal.split('\n') : []) {
      const m = /^("(?:[^"\\]|\\.)*"|'(?:[^']|'')*'|[^\s#\-"'][^:]*|-[^\s:][^:]*)\s*:(?:\s+(.*))?$/.exec(linea);
      if (m || !partes.length) partes.push({ nombre: m ? String(valorYaml(m[1]) ?? m[1]).trim() : '', lineas: [linea], inicio: m?.[2] ?? '' });
      else partes.at(-1).lineas.push(linea);
    }
    return partes.map(({ nombre, lineas, inicio }) => {
      const resto = lineas.slice(1).filter((l) => l.trim());
      let valor = resto.length ? undefined : valorYaml(inicio);
      if (resto.length && !inicio.trim() && resto.every((l) => /^\s*- /.test(l))) {
        valor = resto.map((l) => valorYaml(l.replace(/^\s*- /, '')));
        if (valor.includes(undefined)) valor = undefined;
      }
      return { nombre, valor, crudo: lineas.join('\n') };
    });
  }

  function exportar(datos, fecha = new Date()) {
    const usados = new Set();
    const archivos = datos.notas.map((n) => {
      const carpeta = Carpetas.ruta(datos, n.carpetaId).map((c) => `${nombreSeguro(c.nombre)}/`).join('');
      const nombre = nombreSeguro(n.titulo || n.texto.split('\n')[0].slice(0, 60));
      let ruta = `${carpeta}${nombre}.md`;
      for (let i = 2; usados.has(ruta.toLowerCase()); i++) ruta = `${carpeta}${nombre} ${i}.md`;
      usados.add(ruta.toLowerCase());
      return [ruta, comoArchivo(datos, n)];
    });
    const todo = JSON.stringify({ app: 'segundo-cerebro', version: VERSION, fecha: fecha.toISOString(), datos }, null, 1);
    return comprimir([...archivos, [ARCHIVO, todo]], fecha);
  }

  // --- Restaurar ---

  // Comprueba los datos antes de reemplazar los actuales. Todo debe tener la forma esperada.
  function revisar(datos) {
    const exigir = (bien) => { if (!bien) throw new Error('datos incompletos'); };
    const texto = (...vs) => exigir(vs.every((v) => typeof v === 'string'));
    const objeto = (x) => exigir(x && typeof x === 'object' && !Array.isArray(x));
    const lista = (l, fn) => {
      exigir(Array.isArray(l));
      const ids = new Set();
      for (const x of l) {
        objeto(x);
        texto(x.id);
        exigir(!ids.has(x.id));
        ids.add(x.id);
        fn(x);
      }
      return ids;
    };
    const carpetas = (l) => lista(l, (c) => { texto(c.nombre); exigir(c.padreId === null || typeof c.padreId === 'string'); });
    const bases = (l) => lista(l, (b) => {
      texto(b.nombre);
      const props = lista(b.propiedades, (p) => {
        texto(p.nombre);
        exigir(Object.hasOwn(Bases.TIPOS, p.tipo));
        if (p.tipo === 'seleccion' || p.tipo === 'multiple') lista(p.opciones, (o) => texto(o.nombre));
      }).add(Bases.TITULO.id);
      exigir(b.vistas?.length);
      lista(b.vistas, (v) => {
        exigir(Object.hasOwn(Bases.VISTAS, v.tipo) && Array.isArray(v.ocultas) && Array.isArray(v.filtros));
        exigir(v.filtros.every((f) => props.has(f?.prop)) && (!v.orden || props.has(v.orden.prop)));
      });
    });
    const notas = (l, conocidas) => lista(l, (n) => {
      texto(n.titulo, n.texto);
      exigir(Number.isFinite(n.creada) && Number.isFinite(n.editada));
      if (n.baseId !== undefined) texto(n.baseId);
      if (n.frontal !== undefined) texto(n.frontal);
      if (conocidas) exigir(!n.baseId || conocidas.has(n.baseId));
      if (n.valores !== undefined) objeto(n.valores);
    });

    objeto(datos);
    const ids = carpetas(datos.carpetas);
    for (const c of datos.carpetas) {
      const vistas = new Set();
      for (let x = c; x; x = Carpetas.buscar(datos, x.padreId)) { // sin vueltas en círculo
        exigir(!vistas.has(x.id) && (x.padreId === null || ids.has(x.padreId)));
        vistas.add(x.id);
      }
    }
    const enCarpeta = (x) => exigir(x.carpetaId === null || ids.has(x.carpetaId));
    notas(datos.notas, bases(datos.bases));
    datos.notas.forEach(enCarpeta);
    datos.bases.forEach(enCarpeta);
    lista(datos.papelera, (l) => {
      texto(l.nombre, l.tipo);
      exigir(Number.isFinite(l.borrado));
      objeto(l.valores);
      carpetas(l.carpetas);
      bases(l.bases);
      notas(l.notas);
    });
    return datos;
  }

  // Devuelve { fecha, datos } o explica por qué no sirve el archivo.
  async function importar(bytes) {
    let copia;
    try {
      const todo = await extraer(bytes, ARCHIVO);
      if (todo !== null) copia = JSON.parse(todo);
    } catch {
      throw new Error('No se pudo leer el archivo. Elige el ZIP que descargaste con «Descargar copia».');
    }
    if (copia?.app !== 'segundo-cerebro') throw new Error('Este ZIP no es una copia de Segundo cerebro.');
    if (copia.version > VERSION) throw new Error('Esta copia se hizo con una versión más nueva de la app. Actualízala y vuelve a intentarlo.');
    try {
      return { fecha: new Date(copia.fecha), datos: revisar(copia.datos) };
    } catch {
      throw new Error('La copia está dañada y no se puede restaurar. Tus notas actuales siguen igual.');
    }
  }

  const api = { exportar, importar, nombreSeguro, nombrePropiedad, comoArchivo, separar, leerYaml };
  if (typeof module !== 'undefined') module.exports = api;
  else raiz.Copia = api;
})(globalThis);
