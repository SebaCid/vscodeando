// Conexión con una bóveda de Obsidian: las notas de la app y los archivos .md de
// la carpeta son los mismos. Compara ambos lados con lo que había la última vez
// (estado) y lleva cada cambio al otro. No toca la pantalla.
//
// Reglas para no perder nada:
// - Si una nota cambió en los dos lados, se conservan ambas versiones.
// - Lo borrado en Obsidian va a la papelera de la app, y lo borrado en la app va
//   a la carpeta .trash de la bóveda. Si el otro lado la había cambiado, vuelve.
// - Un archivo que no se pudo leer no cuenta como borrado.
(function (raiz) {
  'use strict';

  const enNode = typeof module !== 'undefined';
  const Bases = enNode ? require('./bases.js') : raiz.Bases;
  const Carpetas = enNode ? require('./carpetas.js') : raiz.Carpetas;
  const Copia = enNode ? require('./copia.js') : raiz.Copia;
  const Notas = enNode ? require('./notas.js') : raiz.Notas;
  const Papelera = enNode ? require('./papelera.js') : raiz.Papelera;

  const nuevoId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  // Android, Windows y Mac no distinguen mayúsculas en los nombres de archivo.
  const clave = (ruta) => ruta.normalize('NFC').toLowerCase();
  const carpetaDe = (ruta) => ruta.slice(0, Math.max(0, ruta.lastIndexOf('/')));
  const ultimo = (ruta) => ruta.slice(ruta.lastIndexOf('/') + 1);
  const unir = (carpeta, nombre) => (carpeta ? `${carpeta}/${nombre}` : nombre);
  const sinMd = (ruta) => ruta.replace(/\.md$/i, '');
  const estadoNuevo = () => ({ notas: {}, carpetas: {} });

  // Huella de 53 bits (cyrb53) para saber si un texto cambió.
  function huella(t) {
    let a = 0xdeadbeef;
    let b = 0x41c6ce57;
    for (let i = 0; i < t.length; i++) {
      const c = t.charCodeAt(i);
      a = Math.imul(a ^ c, 2654435761);
      b = Math.imul(b ^ c, 1597334677);
    }
    a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
    b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
    return `${t.length}-${(4294967296 * (2097151 & b) + (a >>> 0)).toString(36)}`;
  }

  // --- Del archivo a la nota ---

  // El contenido de un archivo pasa a la nota. Las propiedades que la app no usa se conservan tal cual.
  function leerEnNota(datos, nota, archivo) {
    const { frontal, texto } = Copia.separar(archivo);
    const base = datos.bases.find((b) => b.id === nota.baseId);
    nota.texto = texto;
    const resto = base ? leerPropiedades(datos, base, nota, frontal) : frontal;
    if (resto) nota.frontal = resto; else delete nota.frontal;
  }

  function leerPropiedades(datos, base, nota, frontal) {
    const resto = [];
    const porNombre = new Map(base.propiedades.map((p) => [Copia.nombrePropiedad(p), p]));
    nota.valores = {};
    for (const { nombre, valor, crudo } of Copia.leerYaml(frontal)) {
      const p = porNombre.get(nombre);
      if (nombre === 'base' && valor === base.nombre) continue;
      if (!p || !ponerLeido(datos, nota, p, valor)) resto.push(crudo);
    }
    return resto.join('\n');
  }

  // Devuelve false si el valor no corresponde al tipo de la propiedad.
  function ponerLeido(datos, nota, p, valor) {
    if (valor === undefined) return false;
    if (valor === null || valor === '') return true;
    const opcion = (nombre) => {
      const buscar = () => p.opciones.find((o) => Notas.normalizar(o.nombre) === Notas.normalizar(String(nombre).trim()));
      if (!buscar()) Bases.agregarOpcion(datos, nota.baseId, p.id, String(nombre));
      return buscar().id;
    };
    const uno = !Array.isArray(valor);
    let v;
    if (p.tipo === 'multiple') v = [...new Set([valor].flat().filter((x) => String(x ?? '').trim()).map(opcion))];
    else if (!uno) return false;
    else if (p.tipo === 'seleccion') v = opcion(valor);
    else if (p.tipo === 'casilla') {
      if (typeof valor !== 'boolean') return false;
      v = valor;
    } else if (p.tipo === 'numero') {
      v = Number(valor);
      if (typeof valor === 'boolean' || !Number.isFinite(v)) return false;
    } else if (p.tipo === 'fecha') {
      if (!/^\d{4}-\d\d-\d\d$/.test(valor)) return false;
      v = valor;
    } else if (p.tipo === 'enlace') {
      const destino = /^\[\[([^\]|]*)(?:\|[^\]]*)?\]\]$/.exec(valor)?.[1];
      if (destino === '') return true;
      v = destino && Notas.resolverEnlace(datos, destino, nota.id).nota?.id;
      if (!v) return false;
    } else v = String(valor);
    Bases.ponerValor(nota, p, v);
    return true;
  }

  // --- Comparar y combinar ---

  // boveda: { archivos: [{ ruta, huella, texto, mod, tam, error }], carpetas: [ruta], vacias: [ruta] }
  // El texto puede faltar si el archivo no cambió. Modifica datos y estado, y
  // devuelve lo que hay que hacer en la bóveda. ocupadas: notas que se están editando.
  function combinar(datos, boveda, estado, { ocupadas = new Set(), hoy = new Date() } = {}) {
    const resumen = { nuevas: 0, cambiadas: 0, movidas: 0, borradas: 0, conflictos: 0, carpetas: 0 };
    const tareas = [];
    const notas = new Map(datos.notas.map((n) => [n.id, n]));
    const enBoveda = new Map(boveda.archivos.map((f) => [clave(f.ruta), f]));
    const dirs = new Map(boveda.carpetas.map((r) => [clave(r), r]));
    const titulos = new Set(datos.notas.map((n) => clave(n.titulo.trim())));
    const usados = new Set();
    const quietas = new Set(); // se dejan para la próxima vez
    const { notas: vinculos } = estado;
    const vinculo = (f) => ({ ruta: f.ruta, archivo: f.huella, mod: f.mod, tam: f.tam });

    function tituloLibre(titulo) {
      let libre = titulo;
      for (let i = 2; titulos.has(clave(libre)); i++) libre = `${titulo} ${i}`;
      titulos.add(clave(libre));
      return libre;
    }
    function agregar(nota) {
      const nueva = { id: nuevoId(), creada: Date.now(), editada: Date.now(), carpetaId: null, texto: '', ...nota };
      datos.notas.push(nueva);
      notas.set(nueva.id, nueva);
      return nueva;
    }

    // Carpeta de la app que corresponde a una de la bóveda. La crea si falta.
    const mismaCarpeta = (c, nombre) => clave(c.nombre) === clave(nombre) || clave(Copia.nombreSeguro(c.nombre)) === clave(nombre);
    const buscarCarpeta = (ruta) => ruta.split('/').reduce((padre, nombre) =>
      (padre === undefined ? undefined : Carpetas.hijas(datos, padre).find((c) => mismaCarpeta(c, nombre))?.id), null);
    function carpetaPara(ruta) {
      if (!ruta) return null;
      const hallada = buscarCarpeta(ruta);
      if (hallada !== undefined) return hallada;
      const padreId = carpetaPara(carpetaDe(ruta));
      const c = { id: nuevoId(), nombre: ultimo(ruta), padreId };
      if (padreId === null) c.color = Carpetas.colorLibre(datos);
      datos.carpetas.push(c);
      resumen.carpetas++;
      return c.id;
    }
    // Y al revés, con las mayúsculas que ya tenga en la bóveda.
    function rutaDe(carpetaId) {
      let ruta = '';
      for (const c of Carpetas.ruta(datos, carpetaId)) {
        const directa = unir(ruta, c.nombre);
        ruta = dirs.get(clave(directa)) ?? dirs.get(clave(unir(ruta, Copia.nombreSeguro(c.nombre)))) ?? unir(ruta, Copia.nombreSeguro(c.nombre));
      }
      return ruta;
    }

    const contenido = (n) => Copia.comoArchivo(datos, n);

    // El archivo manda; si la app también cambió la nota, su versión queda en otra al lado.
    function traer(nota, f, cambioApp) {
      const antes = contenido(nota);
      const previa = structuredClone(nota);
      leerEnNota(datos, nota, f.texto);
      if (contenido(nota) === antes) return;
      nota.editada = f.mod || Date.now();
      if (cambioApp && (previa.texto || previa.frontal || Object.keys(previa.valores ?? {}).length)) {
        const { id: _id, fijada: _fijada, ...copia } = previa;
        const dia = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}-${String(hoy.getDate()).padStart(2, '0')}`;
        agregar({ ...copia, titulo: tituloLibre(`${nota.titulo || sinMd(ultimo(f.ruta))} (conflicto ${dia})`) });
        resumen.conflictos++;
      } else resumen.cambiadas++;
    }

    // 1. Archivos conocidos, y los que cambiaron de nombre o lugar en Obsidian.
    const faltan = [];
    for (const [id, m] of Object.entries(vinculos)) {
      const f = enBoveda.get(clave(m.ruta));
      if (f) usados.add(f); else faltan.push([id, m]);
    }
    const sueltos = () => boveda.archivos.filter((f) => !usados.has(f) && !f.error);
    const movidos = [];
    const emparejar = (igual) => {
      const libres = sueltos();
      for (const par of [...faltan]) {
        const [id, m] = par;
        const posibles = libres.filter((f) => !usados.has(f) && igual(m, f));
        const f = posibles.find((x) => clave(ultimo(x.ruta)) === clave(ultimo(m.ruta))) ?? posibles[0];
        if (!f) continue;
        usados.add(f);
        faltan.splice(faltan.indexOf(par), 1);
        if (notas.has(id)) movidos.push([id, m, f]);
        else { m.ruta = f.ruta; }
      }
    };
    if (faltan.length) {
      emparejar((m, f) => f.huella === m.archivo && (f.tam > 0 || clave(ultimo(f.ruta)) === clave(ultimo(m.ruta))));
      // Movido y además editado: solo si el nombre no deja dudas.
      const cuantos = (lista, nombre) => lista.filter((r) => clave(ultimo(r)) === nombre).length;
      const [viejos, nuevos] = [faltan.map(([, m]) => m.ruta), sueltos().map((f) => f.ruta)];
      emparejar((m, f) => {
        const nombre = clave(ultimo(m.ruta));
        return nombre === clave(ultimo(f.ruta)) && cuantos(viejos, nombre) === 1 && cuantos(nuevos, nombre) === 1;
      });
    }

    // 2. Una carpeta renombrada o movida en Obsidian sigue siendo la misma en la app.
    if (!ocupadas.size) {
      for (const [, m, f] of movidos) {
        let [a, b] = [carpetaDe(m.ruta), carpetaDe(f.ruta)];
        while (a && b && clave(a) !== clave(b) && clave(ultimo(a)) === clave(ultimo(b)) && carpetaDe(a) && carpetaDe(b)) [a, b] = [carpetaDe(a), carpetaDe(b)];
        if (!a || !b || clave(a) === clave(b) || dirs.has(clave(a)) || buscarCarpeta(b) !== undefined) continue;
        const id = Object.keys(estado.carpetas).find((c) => clave(estado.carpetas[c]) === clave(a));
        const c = id && Carpetas.buscar(datos, id);
        if (!c) continue;
        const padreId = carpetaPara(carpetaDe(b));
        if (padreId !== null && Carpetas.conDescendientes(datos, id).has(padreId)) continue;
        if (padreId === null && c.padreId !== null) c.color = Carpetas.colorLibre(datos);
        if (padreId !== null) {
          delete c.color;
          delete c.archivada;
        }
        Object.assign(c, { nombre: ultimo(b), padreId });
        for (const [x, r] of Object.entries(estado.carpetas)) if (clave(`${r}/`).startsWith(clave(`${a}/`))) estado.carpetas[x] = b + r.slice(a.length);
        resumen.carpetas++;
      }
    }

    // 3. Cambios en los archivos conocidos.
    const comparar = (id, m, f) => {
      const nota = notas.get(id);
      if (f.error) return quietas.add(id);
      const cambioArchivo = f.huella !== m.archivo;
      if (!nota) { // borrada en la app
        delete vinculos[id];
        if (cambioArchivo) usados.delete(f);
        else tareas.push({ tipo: 'tirar', id, vinculo: { ...m, ruta: f.ruta } });
        return;
      }
      if (!cambioArchivo) return Object.assign(m, { mod: f.mod, tam: f.tam });
      if (ocupadas.has(id)) return quietas.add(id);
      traer(nota, f, huella(contenido(nota)) !== m.nota);
      Object.assign(m, { archivo: f.huella, mod: f.mod, tam: f.tam, nota: huella(contenido(nota)) });
    };
    for (const [id, m] of Object.entries(vinculos)) {
      const f = enBoveda.get(clave(m.ruta));
      if (f) comparar(id, m, f);
    }
    for (const [id, m, f] of movidos) {
      if (ocupadas.size) { // cambiar un título toca los enlaces de otras notas
        quietas.add(id);
        continue;
      }
      comparar(id, m, f);
      const nota = notas.get(id);
      const nombre = sinMd(ultimo(f.ruta));
      if (nota.titulo && clave(ultimo(f.ruta)) !== clave(ultimo(m.ruta))) {
        titulos.delete(clave(nota.titulo.trim()));
        const nuevo = tituloLibre(nombre);
        Notas.renombrarEnlaces(datos, nota.titulo, nuevo);
        nota.titulo = nuevo;
      }
      if (!nota.baseId) nota.carpetaId = carpetaPara(carpetaDe(f.ruta));
      Object.assign(m, { ruta: f.ruta, titulo: nota.titulo, carpeta: rutaDe(nota.carpetaId) });
      resumen.movidas++;
    }

    // 4. Archivos que ya no están.
    for (const [id, m] of faltan) {
      delete vinculos[id];
      const nota = notas.get(id);
      if (!nota || ocupadas.has(id) || huella(contenido(nota)) !== m.nota) continue; // se vuelve a escribir
      Papelera.tirarNota(datos, id);
      notas.delete(id);
      titulos.delete(clave(nota.titulo.trim()));
      resumen.borradas++;
    }

    // 5. Archivos nuevos. Si la app tiene una nota sin archivo en ese mismo lugar, es la misma.
    const sinArchivo = new Map();
    for (const n of datos.notas) {
      if (!vinculos[n.id] && n.titulo) sinArchivo.set(clave(unir(rutaDe(n.carpetaId), `${Copia.nombreSeguro(n.titulo)}.md`)), n);
    }
    for (const f of sueltos()) {
      // «Ideas 2» es el título que tuvo «Ideas.md» si ya había otra nota «Ideas».
      const repetida = () => [...sinArchivo.values()].find((n) => !vinculos[n.id]
        && clave(rutaDe(n.carpetaId)) === clave(carpetaDe(f.ruta)) && n.texto === Copia.separar(f.texto).texto
        && clave(n.titulo).replace(/ \d+$/, '') === clave(sinMd(ultimo(f.ruta))));
      let nota = sinArchivo.get(clave(f.ruta)) ?? repetida();
      if (nota && vinculos[nota.id]) nota = undefined;
      if (nota && ocupadas.has(nota.id)) continue;
      if (nota) traer(nota, f, true);
      else {
        const carpetaId = carpetaPara(carpetaDe(f.ruta));
        nota = agregar({ titulo: tituloLibre(sinMd(ultimo(f.ruta))), carpetaId, creada: f.mod || Date.now(), editada: f.mod || Date.now() });
        const nombreBase = Copia.leerYaml(Copia.separar(f.texto).frontal).find((x) => x.nombre === 'base')?.valor;
        const base = nombreBase && datos.bases.find((b) => b.nombre === nombreBase && b.carpetaId === carpetaId);
        if (base) nota.baseId = base.id;
        leerEnNota(datos, nota, f.texto);
        resumen.nuevas++;
      }
      vinculos[nota.id] = { ...vinculo(f), nota: huella(contenido(nota)), titulo: nota.titulo, carpeta: rutaDe(nota.carpetaId) };
    }

    // 6. Carpetas vacías, creadas o borradas en Obsidian o en la app.
    const conocidas = new Map(Object.entries(estado.carpetas).map(([id, r]) => [clave(r), id]));
    const limpiar = new Set();
    for (const [id, r] of Object.entries(estado.carpetas)) {
      const c = Carpetas.buscar(datos, id);
      if (dirs.has(clave(r)) && (!c || clave(rutaDe(id)) !== clave(r))) limpiar.add(dirs.get(clave(r)));
    }
    for (const r of boveda.vacias) {
      const id = conocidas.get(clave(r));
      if (!id) carpetaPara(r);
      else if (limpiar.has(r) && Carpetas.buscar(datos, id)) tareas.push({ tipo: 'carpeta', ruta: rutaDe(id) });
    }
    for (const [id, r] of Object.entries(estado.carpetas).sort(([, a], [, b]) => b.length - a.length)) {
      const c = Carpetas.buscar(datos, id);
      if (!c || dirs.has(clave(r)) || clave(rutaDe(id)) !== clave(r)) continue;
      const ocupada = Carpetas.hijas(datos, id).length || [...datos.notas, ...datos.bases].some((x) => x.carpetaId === id);
      if (ocupada) continue;
      datos.carpetas = datos.carpetas.filter((x) => x !== c);
      resumen.carpetas++;
    }

    // 7. Lo que hay que escribir en la bóveda.
    const tomadas = new Set(enBoveda.keys());
    const rutaLibre = (nota, dir) => {
      const primera = nota.texto.split('\n')[0].replace(/[#^[\]|]/g, '').trim().slice(0, 60);
      const nombre = Copia.nombreSeguro(nota.titulo || primera);
      let ruta = unir(dir, `${nombre}.md`);
      for (let i = 2; tomadas.has(clave(ruta)); i++) ruta = unir(dir, `${nombre} ${i}.md`);
      tomadas.add(clave(ruta));
      return ruta;
    };
    for (const nota of datos.notas) {
      if (quietas.has(nota.id)) continue;
      const m = vinculos[nota.id];
      if (!m && ocupadas.has(nota.id)) continue; // aún puede descartarse
      const texto = contenido(nota);
      const dir = rutaDe(nota.carpetaId);
      const siguiente = { titulo: nota.titulo, carpeta: dir, nota: huella(texto) };
      if (!m) {
        tareas.push({ tipo: 'crear', id: nota.id, ruta: rutaLibre(nota, dir), texto, siguiente });
        continue;
      }
      const otroLugar = clave(m.carpeta) !== clave(dir);
      const otroNombre = clave(m.titulo) !== clave(nota.titulo);
      if (otroLugar || otroNombre) {
        const destino = otroLugar ? dir : carpetaDe(m.ruta);
        const ruta = otroNombre ? rutaLibre(nota, destino) : unir(destino, ultimo(m.ruta));
        if (!otroNombre && tomadas.has(clave(ruta))) {
          tareas.push({ tipo: 'mover', id: nota.id, vinculo: m, ruta: rutaLibre(nota, destino), texto, siguiente });
        } else {
          tomadas.add(clave(ruta));
          tareas.push({ tipo: 'mover', id: nota.id, vinculo: m, ruta, texto, siguiente });
        }
      } else if (siguiente.nota !== m.nota) {
        tareas.push({ tipo: 'escribir', id: nota.id, vinculo: m, ruta: m.ruta, texto, siguiente });
      }
    }
    for (const r of [...limpiar].sort((a, b) => b.length - a.length)) tareas.push({ tipo: 'limpiar', ruta: r });

    estado.carpetas = {};
    const conNotas = new Set();
    for (const n of datos.notas) for (const c of Carpetas.ruta(datos, n.carpetaId)) conNotas.add(c.id);
    for (const c of datos.carpetas) {
      const r = rutaDe(c.id);
      if (dirs.has(clave(r)) || conNotas.has(c.id) || tareas.some((t) => t.tipo === 'carpeta' && t.ruta === r)) estado.carpetas[c.id] = r;
    }
    const cambioApp = Object.values(resumen).some((n) => n > 0);
    return { resumen, tareas, cambioApp, borraArchivos: tareas.filter((t) => t.tipo === 'tirar').length };
  }

  // --- La carpeta en el dispositivo (File System Access API) ---

  const cambiado = () => Object.assign(new Error('El archivo cambió mientras se sincronizaba. Se revisará la próxima vez.'), { espera: true });

  async function abrirCarpeta(dir, ruta, crear = false) {
    for (const nombre of ruta.split('/').filter(Boolean)) dir = await dir.getDirectoryHandle(nombre, { create: crear });
    return dir;
  }

  async function leerTexto(dir, ruta) {
    const archivo = await (await (await abrirCarpeta(dir, carpetaDe(ruta))).getFileHandle(ultimo(ruta))).getFile();
    return { texto: await archivo.text(), mod: archivo.lastModified, tam: archivo.size };
  }

  // null si no existe. Cualquier otro error se informa: no poder leer no es que falte.
  const leerSiExiste = (dir, ruta) => leerTexto(dir, ruta).catch((e) => {
    if (e.name === 'NotFoundError') return null;
    throw e;
  });

  // Lee la bóveda. No abre los archivos cuya fecha y tamaño siguen iguales.
  async function leerBoveda(dir, estado) {
    const conocidos = new Map(Object.values(estado.notas).map((m) => [m.ruta, m]));
    const boveda = { archivos: [], carpetas: [], vacias: [], esBoveda: false };
    const porLeer = [];
    async function recorrer(d, ruta) {
      let elementos = 0;
      const dentro = [];
      for await (const [nombre, h] of d.entries()) {
        if (!ruta && nombre === '.obsidian') boveda.esBoveda = true;
        if (nombre.startsWith('.')) continue; // configuración y papelera de Obsidian
        elementos++;
        if (h.kind === 'directory') dentro.push([h, unir(ruta, nombre)]);
        else if (/\.md$/i.test(nombre)) porLeer.push([h, unir(ruta, nombre)]);
      }
      for (const [h, r] of dentro) {
        boveda.carpetas.push(r);
        await recorrer(h, r);
      }
      if (ruta && !elementos) boveda.vacias.push(ruta);
    }
    await recorrer(dir, '');
    let i = 0;
    const leerVarios = async () => {
      while (i < porLeer.length) {
        const [h, ruta] = porLeer[i++];
        try {
          const archivo = await h.getFile();
          const [mod, tam] = [archivo.lastModified, archivo.size];
          const m = conocidos.get(ruta);
          if (m && m.mod === mod && m.tam === tam) boveda.archivos.push({ ruta, mod, tam, huella: m.archivo });
          else {
            const texto = await archivo.text();
            boveda.archivos.push({ ruta, mod, tam, texto, huella: huella(texto) });
          }
        } catch (error) {
          boveda.archivos.push({ ruta, error });
        }
      }
    };
    await Promise.all(Array.from({ length: 8 }, leerVarios));
    boveda.archivos.sort((a, b) => (a.ruta < b.ruta ? -1 : 1));
    return boveda;
  }

  // Escribe y vuelve a leer, para no dar por guardado algo que quedó a medias.
  async function escribirArchivo(dir, ruta, texto) {
    const h = await (await abrirCarpeta(dir, carpetaDe(ruta), true)).getFileHandle(ultimo(ruta), { create: true });
    const w = await h.createWritable();
    await w.write(texto);
    await w.close();
    const leido = await leerSiExiste(dir, ruta);
    if (leido?.texto !== texto) throw new Error('El archivo no quedó bien guardado.');
    return { ruta, archivo: huella(texto), mod: leido.mod, tam: leido.tam };
  }

  async function quitar(dir, ruta) {
    await (await abrirCarpeta(dir, carpetaDe(ruta))).removeEntry(ultimo(ruta));
  }

  async function comprobar(dir, { ruta, archivo }) {
    const actual = await leerSiExiste(dir, ruta);
    if (!actual || huella(actual.texto) !== archivo) throw cambiado();
    return actual.texto;
  }

  async function hacer(dir, t, estado) {
    if (t.tipo === 'carpeta') return abrirCarpeta(dir, t.ruta, true);
    if (t.tipo === 'limpiar') { // sin recursive: solo se quita si está vacía
      return quitar(dir, t.ruta).catch((e) => {
        if (!['NotFoundError', 'InvalidModificationError'].includes(e.name)) throw e;
      });
    }
    if (t.tipo === 'tirar') {
      const texto = await comprobar(dir, t.vinculo);
      const nombre = sinMd(ultimo(t.vinculo.ruta));
      let destino = `.trash/${nombre}.md`;
      const hay = (r) => leerSiExiste(dir, r);
      for (let i = 2; await hay(destino); i++) destino = `.trash/${nombre} ${i}.md`;
      await escribirArchivo(dir, destino, texto);
      return quitar(dir, t.vinculo.ruta);
    }
    if (t.vinculo) await comprobar(dir, t.vinculo);
    if (t.tipo !== 'escribir' && await leerSiExiste(dir, t.ruta)) throw cambiado();
    const guardado = await escribirArchivo(dir, t.ruta, t.texto);
    estado.notas[t.id] = { ...guardado, ...t.siguiente };
    if (t.tipo === 'mover') await quitar(dir, t.vinculo.ruta);
  }

  // Una vuelta completa. confirmar(plan) se llama antes de cambiar nada si es la
  // primera vez o si desaparecerían muchas notas; si devuelve false, no se hace nada.
  // ocupadas: función con las notas que se editan. guardarEstado se llama en cuanto
  // cambia, por si la app se cierra a la mitad.
  async function sincronizar({ dir, almacen, estado, ocupadas = () => new Set(), confirmar, guardarEstado = () => {} }) {
    const primera = !Object.keys(estado.notas).length;
    const boveda = await leerBoveda(dir, estado);
    const ensayo = combinar(almacen.leer(), boveda, structuredClone(estado), { ocupadas: ocupadas() });
    const total = Object.keys(estado.notas).length;
    const muchas = (n) => n > 5 && n > total / 4;
    const motivo = primera ? 'primera' : muchas(ensayo.resumen.borradas) ? 'borradas-obsidian' : muchas(ensayo.borraArchivos) ? 'borradas-app' : '';
    if (motivo && !await confirmar({ motivo, ...ensayo, enBoveda: boveda.archivos.length, esBoveda: boveda.esBoveda })) return null;

    let plan = null;
    const siguiente = structuredClone(estado);
    const aplicar = (d) => { plan = combinar(d, boveda, siguiente, { ocupadas: ocupadas() }); };
    if (ensayo.cambioApp) almacen.cambiar(aplicar); else aplicar(almacen.leer());
    // Entre el ensayo y ahora pudo cambiar algo: si no se guardó, se deja para la próxima.
    if (plan.cambioApp && !ensayo.cambioApp) almacen.cambiar(() => { throw cambiado(); });
    // Una nota borrada en la app sigue vinculada hasta que su archivo se haya movido.
    for (const t of plan.tareas) if (t.tipo === 'tirar') siguiente.notas[t.id] = t.vinculo;
    Object.assign(estado, siguiente);
    await guardarEstado(estado);

    const problemas = boveda.archivos.filter((f) => f.error).map((f) => ({ ruta: f.ruta, mensaje: 'No se pudo leer.' }));
    let escritas = 0;
    let seguidos = 0;
    for (const t of plan.tareas) {
      try {
        await hacer(dir, t, estado);
        if (t.tipo === 'tirar') delete estado.notas[t.id];
        if (t.id) escritas++;
        seguidos = 0;
        if (escritas % 20 === 19) await guardarEstado(estado);
      } catch (e) {
        problemas.push({ ruta: t.ruta ?? t.vinculo.ruta, mensaje: e.message });
        if (e.name === 'NotAllowedError' || (!e.espera && ++seguidos === 3)) break; // algo falla con la carpeta entera
      }
    }
    await guardarEstado(estado);
    return { resumen: plan.resumen, escritas, problemas, cambioApp: plan.cambioApp, esBoveda: boveda.esBoveda, enBoveda: boveda.archivos.length };
  }

  const api = { estadoNuevo, combinar, leerBoveda, sincronizar, huella };
  if (enNode) module.exports = api;
  else raiz.Obsidian = api;
})(globalThis);
