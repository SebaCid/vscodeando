// Datos de la app: notas, enlaces y búsqueda. No toca la pantalla, así que se
// puede probar con Node. Las notas se guardan solo en el navegador.
(function (raiz) {
  'use strict';

  const Bases = typeof module !== 'undefined' ? require('./bases.js') : raiz.Bases;
  const Carpetas = typeof module !== 'undefined' ? require('./carpetas.js') : raiz.Carpetas;
  const Papelera = typeof module !== 'undefined' ? require('./papelera.js') : raiz.Papelera;

  const CLAVE = 'notas-por-area';
  // Sin crypto.randomUUID: no existe al abrir la app por http desde el teléfono.
  const nuevoId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 10);

  const normalizar = (texto) =>
    texto.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

  // Los enlaces no distinguen mayúsculas, pero sí tildes, como en Obsidian.
  const claveTitulo = (titulo) => titulo.trim().normalize('NFC').toLowerCase();

  // Recorre los enlaces [[Nota#Título|texto]] que están fuera del código y los
  // cambia por lo que devuelva fn.
  const CODIGO_O_ENLACE =
    /^[ \t>]*(`{3,}|~{3,})[^\n]*(?:\n[\s\S]*?(?:\n[ \t>]*\1[`~]*[ \t]*$|(?![\s\S]))|$)|(`+)(?!`)[^\n]*?[^`\n]\2(?!`)|\[\[([^\[\]\n|]+?)(\\?\|[^\[\]\n]*)?\]\]/gm;
  const cambiarEnlaces = (texto, fn) =>
    texto.replace(CODIGO_O_ENLACE, (todo, _cerco, _comilla, destino, alias = '') =>
      (destino === undefined ? todo : fn(destino, alias, todo)));

  // Separa «Nota#Título». Una nota antigua puede tener # en su propio título.
  function resolverEnlace(datos, destino, idPropia) {
    const buscar = (t) => datos.notas.find((n) => n.titulo && claveTitulo(n.titulo) === claveTitulo(t));
    const exacta = buscar(destino);
    if (exacta) return { titulo: exacta.titulo, seccion: '', nota: exacta };
    const [titulo, ...resto] = destino.split('#');
    // Obsidian agrega la carpeta si hay dos notas con el mismo nombre: [[Viajes/Ideas]].
    const nota = titulo.trim() ? buscar(titulo) ?? (titulo.includes('/') ? buscar(titulo.slice(titulo.lastIndexOf('/') + 1).replace(/\.md$/i, '')) : undefined) : datos.notas.find((n) => n.id === idPropia);
    return { titulo: titulo.trim(), seccion: (resto.at(-1) || '').trim(), nota };
  }

  // Notas que enlazan a la nota dada, con la primera línea donde lo hacen.
  function enlacesDeVuelta(datos, id) {
    return datos.notas.flatMap((nota) => {
      if (nota.id === id) return [];
      let linea = null;
      cambiarEnlaces(nota.texto, (destino, _alias, todo) => {
        if (linea === null && resolverEnlace(datos, destino, nota.id).nota?.id === id) {
          linea = nota.texto.split('\n').find((l) => l.includes(todo));
        }
        return todo;
      });
      if (linea === null) {
        const prop = datos.bases.find((b) => b.id === nota.baseId)?.propiedades
          .find((p) => p.tipo === 'enlace' && nota.valores?.[p.id] === id);
        if (prop) linea = `En la propiedad ${prop.nombre}`;
      }
      return linea === null ? [] : [{ nota, linea }];
    });
  }

  // «Sin título», «Sin título 2»…
  function tituloLibre(datos, titulo = 'Sin título') {
    const usados = new Set(datos.notas.map((n) => claveTitulo(n.titulo)));
    let libre = titulo;
    for (let i = 2; usados.has(claveTitulo(libre)); i++) libre = `${titulo} ${i}`;
    return libre;
  }

  function validarTitulo(datos, titulo, idPropia) {
    if (/[#|^:[\]\\/]|%%/.test(titulo)) {
      throw new Error('El título no puede llevar # | ^ : [ ] / \\ ni %%, porque impiden enlazar la nota.');
    }
    if (datos.notas.some((n) => n.id !== idPropia && claveTitulo(n.titulo) === claveTitulo(titulo))) {
      throw new Error(`Ya tienes una nota llamada «${titulo}». Usa otro título para poder enlazarla.`);
    }
  }

  // Crea o cambia una nota. La que pertenece a una base toma la carpeta de la base.
  function ponerNota(datos, { id, carpetaId = null, titulo, texto, baseId = '', valores = {} }) {
    titulo = titulo.trim();
    texto = texto.trim();
    const base = datos.bases.find((b) => b.id === baseId);
    if (baseId && !base) throw new Error('Esa base ya no existe. Elige otra.');
    if (base) carpetaId = base.carpetaId;
    if (carpetaId !== null && !Carpetas.buscar(datos, carpetaId)) {
      throw new Error('Esa carpeta ya no existe. Elige otra.');
    }
    titulo ||= texto ? '' : tituloLibre(datos);
    const ahora = Date.now();
    let nota = datos.notas.find((n) => n.id === id);
    if (!nota) {
      nota = { id: nuevoId(), creada: ahora };
      datos.notas.push(nota);
    }
    const anterior = nota.titulo;
    if (titulo && titulo !== anterior) validarTitulo(datos, titulo, nota.id);
    Object.assign(nota, { carpetaId, titulo, texto, editada: ahora });
    if (base) {
      nota.baseId = baseId;
      for (const p of base.propiedades) if (p.id in valores) Bases.ponerValor(nota, p, valores[p.id]);
    } else {
      delete nota.baseId;
      delete nota.valores;
    }
    if (anterior && titulo && titulo !== anterior) renombrarEnlaces(datos, anterior, titulo);
    return nota;
  }

  function crearAlmacen(storage) {
    // Se lee antes de cada cambio para no pisar lo guardado en otra pestaña.
    function leer() {
      const guardado = storage.getItem(CLAVE);
      if (guardado === null) {
        return {
          carpetas: Carpetas.INICIALES.map((c) => ({ ...c })),
          notas: [],
          bases: [],
          papelera: [],
        };
      }
      const datos = JSON.parse(guardado);
      if (!datos || !Array.isArray(datos.carpetas ?? datos.areas) || !Array.isArray(datos.notas)) {
        throw new Error('Los datos guardados no tienen el formato esperado.');
      }
      datos.bases ??= []; // guardado antes de que existieran
      datos.papelera ??= [];
      Carpetas.migrar(datos);
      return datos;
    }

    function cambiar(fn) {
      const datos = leer();
      const resultado = fn(datos);
      Papelera.purgar(datos);
      storage.setItem(CLAVE, JSON.stringify(datos));
      return resultado;
    }

    return {
      leer,
      cambiar,

      guardarNota: (nota) => cambiar((datos) => ponerNota(datos, nota)),

      // Definitivo. Lo que borra la persona va antes a la papelera (papelera.js).
      borrarNota(id) {
        cambiar((datos) => { datos.notas = datos.notas.filter((n) => n.id !== id); });
      },

      // Pone los datos de una copia y devuelve los anteriores, para poder deshacer.
      reemplazar(datos) {
        const anteriores = leer();
        storage.setItem(CLAVE, JSON.stringify(datos));
        return anteriores;
      },
    };
  }

  // Conserva el #Título y el texto alternativo de cada enlace.
  function renombrarEnlaces(datos, anterior, nuevo) {
    for (const nota of [...datos.notas, ...datos.papelera.flatMap((l) => l.notas)]) {
      nota.texto = cambiarEnlaces(nota.texto, (destino, alias, todo) => {
        if (claveTitulo(destino) === claveTitulo(anterior)) return `[[${nuevo}${alias}]]`;
        const corte = destino.indexOf('#');
        return corte > 0 && claveTitulo(destino.slice(0, corte)) === claveTitulo(anterior)
          ? `[[${nuevo}${destino.slice(corte)}${alias}]]` : todo;
      });
    }
  }

  // Títulos que se ofrecen al escribir [[: primero los que empiezan igual.
  function sugerirTitulos(datos, consulta, idPropia) {
    const c = normalizar(consulta.trim());
    return datos.notas
      .filter((n) => n.titulo && n.id !== idPropia && normalizar(n.titulo).includes(c))
      .sort((a, b) => normalizar(b.titulo).startsWith(c) - normalizar(a.titulo).startsWith(c) || b.editada - a.editada)
      .slice(0, 5)
      .map((n) => n.titulo);
  }

  // Encuentra las notas que contienen todas las palabras, sin distinguir tildes
  // ni mayúsculas, en el título, el texto, la carpeta, la base o las propiedades.
  // Las fijadas van primero. Las áreas archivadas solo aparecen al buscar o abrirlas.
  function buscarNotas(datos, { consulta = '', carpetaId = null } = {}) {
    const palabras = normalizar(consulta).split(/\s+/).filter(Boolean);
    const dentro = carpetaId !== null && Carpetas.conDescendientes(datos, carpetaId);
    return datos.notas
      .filter((n) => (dentro ? dentro.has(n.carpetaId) : palabras.length > 0 || !Carpetas.archivada(datos, n.carpetaId)))
      .filter((n) => {
        const base = datos.bases.find((b) => b.id === n.baseId);
        const propiedades = base ? [base.nombre, ...base.propiedades.map((p) => Bases.textoDe(datos, n, p))] : [];
        const contenido = normalizar([n.titulo, n.texto, Carpetas.nombreRuta(datos, n.carpetaId), ...propiedades].join('\n'));
        return palabras.every((p) => contenido.includes(p));
      })
      .sort((a, b) => !!b.fijada - !!a.fijada || b.editada - a.editada);
  }

  const api = { normalizar, CLAVE, crearAlmacen, ponerNota, tituloLibre, validarTitulo, buscarNotas, resolverEnlace, enlacesDeVuelta, sugerirTitulos, renombrarEnlaces };
  if (typeof module !== 'undefined') module.exports = api;
  else raiz.Notas = api;
})(globalThis);
