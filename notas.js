// Datos de la app: áreas, notas y búsqueda. No toca la pantalla, así que se
// puede probar con Node. Las notas se guardan solo en el navegador.
(function (raiz) {
  'use strict';

  const Bases = typeof module !== 'undefined' ? require('./bases.js') : raiz.Bases;

  const CLAVE = 'notas-por-area';
  const COLORES = 8;
  const AREAS_INICIALES = ['Personal', 'Trabajo o estudio', 'Salud', 'Finanzas', 'Hogar'];
  // Reúne las notas guardadas sin elegir área. No se guarda en la lista de áreas.
  const SIN_AREA = { id: '', nombre: 'Sin clasificar' };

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
    const nota = titulo.trim() ? buscar(titulo) : datos.notas.find((n) => n.id === idPropia);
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

  function validarTitulo(datos, titulo, idPropia) {
    if (/[#|^:[\]\\/]|%%/.test(titulo)) {
      throw new Error('El título no puede llevar # | ^ : [ ] / \\ ni %%, porque impiden enlazar la nota.');
    }
    if (datos.notas.some((n) => n.id !== idPropia && claveTitulo(n.titulo) === claveTitulo(titulo))) {
      throw new Error(`Ya tienes una nota llamada «${titulo}». Usa otro título para poder enlazarla.`);
    }
  }

  function crearAlmacen(storage) {
    // Se lee antes de cada cambio para no pisar lo guardado en otra pestaña.
    function leer() {
      const guardado = storage.getItem(CLAVE);
      if (guardado === null) {
        return {
          areas: AREAS_INICIALES.map((nombre, i) => ({ id: 'area-' + i, nombre, color: i })),
          notas: [],
          bases: [],
        };
      }
      const datos = JSON.parse(guardado);
      if (!datos || !Array.isArray(datos.areas) || !Array.isArray(datos.notas)) {
        throw new Error('Los datos guardados no tienen el formato esperado.');
      }
      datos.bases ??= []; // guardado antes de que existieran las bases
      return datos;
    }

    function cambiar(fn) {
      const datos = leer();
      const resultado = fn(datos);
      storage.setItem(CLAVE, JSON.stringify(datos));
      return resultado;
    }

    function validarNombre(datos, nombre, idPropio) {
      const limpio = nombre.trim();
      if (!limpio) throw new Error('Escribe un nombre para el área.');
      if (datos.areas.some((a) => a.id !== idPropio && normalizar(a.nombre) === normalizar(limpio))) {
        throw new Error(`Ya tienes un área llamada «${limpio}».`);
      }
      return limpio;
    }

    return {
      leer,
      cambiar,

      // Una nota que pertenece a una base toma el área de la base.
      guardarNota({ id, areaId, titulo, texto, baseId = '', valores = {} }) {
        titulo = titulo.trim();
        texto = texto.trim();
        if (!titulo && !texto) throw new Error('Escribe un título o un texto para guardar la nota.');
        return cambiar((datos) => {
          const base = datos.bases.find((b) => b.id === baseId);
          if (baseId && !base) throw new Error('Esa base ya no existe. Elige otra.');
          if (base) areaId = base.areaId;
          if (areaId !== SIN_AREA.id && !datos.areas.some((a) => a.id === areaId)) {
            throw new Error('Esa área ya no existe. Elige otra.');
          }
          const ahora = Date.now();
          let nota = datos.notas.find((n) => n.id === id);
          if (!nota) {
            nota = { id: nuevoId(), creada: ahora };
            datos.notas.push(nota);
          }
          const anterior = nota.titulo;
          if (titulo && titulo !== anterior) validarTitulo(datos, titulo, nota.id);
          Object.assign(nota, { areaId, titulo, texto, editada: ahora });
          if (base) {
            nota.baseId = baseId;
            for (const p of base.propiedades) if (p.id in valores) Bases.ponerValor(nota, p, valores[p.id]);
          } else {
            delete nota.baseId;
            delete nota.valores;
          }
          if (anterior && titulo && titulo !== anterior) renombrarEnlaces(datos, anterior, titulo);
          return nota;
        });
      },

      // Marca o desmarca la casilla de una línea («- [ ]» o «- [x]»).
      alternarTarea(id, linea) {
        cambiar((datos) => {
          const nota = datos.notas.find((n) => n.id === id);
          const lineas = nota ? nota.texto.split('\n') : [];
          const m = /^([^[]*\[)([ xX])(\][\s\S]*)$/.exec(lineas[linea] ?? '');
          if (!m) throw new Error('La nota cambió y no se pudo marcar la tarea. Vuelve a intentarlo.');
          lineas[linea] = m[1] + (m[2] === ' ' ? 'x' : ' ') + m[3];
          nota.texto = lineas.join('\n');
          nota.editada = Date.now();
        });
      },

      borrarNota(id) {
        cambiar((datos) => { datos.notas = datos.notas.filter((n) => n.id !== id); });
      },

      agregarArea(nombre) {
        return cambiar((datos) => {
          const limpio = validarNombre(datos, nombre);
          const usados = datos.areas.map((a) => a.color);
          const libre = [...Array(COLORES).keys()].find((c) => !usados.includes(c));
          const area = { id: nuevoId(), nombre: limpio, color: libre ?? datos.areas.length % COLORES };
          datos.areas.push(area);
          return area;
        });
      },

      renombrarArea(id, nombre) {
        cambiar((datos) => {
          datos.areas.find((a) => a.id === id).nombre = validarNombre(datos, nombre, id);
        });
      },

      quitarArea(id) {
        cambiar((datos) => {
          if (datos.notas.some((n) => n.areaId === id)) throw new Error('Esta área todavía tiene notas.');
          if (datos.bases.some((b) => b.areaId === id)) throw new Error('Esta área todavía tiene bases.');
          if (datos.areas.length === 1) throw new Error('Necesitas al menos un área.');
          datos.areas = datos.areas.filter((a) => a.id !== id);
        });
      },
    };
  }

  // Conserva el #Título y el texto alternativo de cada enlace.
  function renombrarEnlaces(datos, anterior, nuevo) {
    for (const nota of datos.notas) {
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
  // ni mayúsculas, en el título, el texto, el área, la base o las propiedades.
  function buscarNotas(datos, { consulta = '', areaId = null } = {}) {
    const palabras = normalizar(consulta).split(/\s+/).filter(Boolean);
    const nombres = new Map([SIN_AREA, ...datos.areas].map((a) => [a.id, a.nombre]));
    return datos.notas
      .filter((n) => areaId === null || n.areaId === areaId)
      .filter((n) => {
        const base = datos.bases.find((b) => b.id === n.baseId);
        const propiedades = base ? [base.nombre, ...base.propiedades.map((p) => Bases.textoDe(datos, n, p))] : [];
        const contenido = normalizar([n.titulo, n.texto, nombres.get(n.areaId), ...propiedades].join('\n'));
        return palabras.every((p) => contenido.includes(p));
      })
      .sort((a, b) => b.editada - a.editada);
  }

  const api = { CLAVE, SIN_AREA, crearAlmacen, buscarNotas, resolverEnlace, enlacesDeVuelta, sugerirTitulos };
  if (typeof module !== 'undefined') module.exports = api;
  else raiz.Notas = api;
})(globalThis);
