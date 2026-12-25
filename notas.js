// Datos de la app: áreas, notas y búsqueda. No toca la pantalla, así que se
// puede probar con Node. Las notas se guardan solo en el navegador.
(function (raiz) {
  'use strict';

  const CLAVE = 'notas-por-area';
  const COLORES = 8;
  const AREAS_INICIALES = ['Personal', 'Trabajo o estudio', 'Salud', 'Finanzas', 'Hogar'];
  // Reúne las notas guardadas sin elegir área. No se guarda en la lista de áreas.
  const SIN_AREA = { id: '', nombre: 'Sin clasificar' };

  // Sin crypto.randomUUID: no existe al abrir la app por http desde el teléfono.
  const nuevoId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 10);

  const normalizar = (texto) =>
    texto.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

  function crearAlmacen(storage) {
    // Se lee antes de cada cambio para no pisar lo guardado en otra pestaña.
    function leer() {
      const guardado = storage.getItem(CLAVE);
      if (guardado === null) {
        return {
          areas: AREAS_INICIALES.map((nombre, i) => ({ id: 'area-' + i, nombre, color: i })),
          notas: [],
        };
      }
      const datos = JSON.parse(guardado);
      if (!datos || !Array.isArray(datos.areas) || !Array.isArray(datos.notas)) {
        throw new Error('Los datos guardados no tienen el formato esperado.');
      }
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

      guardarNota({ id, areaId, titulo, texto }) {
        titulo = titulo.trim();
        texto = texto.trim();
        if (!titulo && !texto) throw new Error('Escribe un título o un texto para guardar la nota.');
        return cambiar((datos) => {
          if (areaId !== SIN_AREA.id && !datos.areas.some((a) => a.id === areaId)) {
            throw new Error('Esa área ya no existe. Elige otra.');
          }
          const ahora = Date.now();
          let nota = datos.notas.find((n) => n.id === id);
          if (!nota) {
            nota = { id: nuevoId(), creada: ahora };
            datos.notas.push(nota);
          }
          return Object.assign(nota, { areaId, titulo, texto, editada: ahora });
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
          if (datos.areas.length === 1) throw new Error('Necesitas al menos un área.');
          datos.areas = datos.areas.filter((a) => a.id !== id);
        });
      },
    };
  }

  // Encuentra las notas que contienen todas las palabras, sin distinguir tildes
  // ni mayúsculas, en el título, el texto o el nombre del área.
  function buscarNotas(datos, { consulta = '', areaId = null } = {}) {
    const palabras = normalizar(consulta).split(/\s+/).filter(Boolean);
    const nombres = new Map([SIN_AREA, ...datos.areas].map((a) => [a.id, a.nombre]));
    return datos.notas
      .filter((n) => areaId === null || n.areaId === areaId)
      .filter((n) => {
        const contenido = normalizar([n.titulo, n.texto, nombres.get(n.areaId)].join('\n'));
        return palabras.every((p) => contenido.includes(p));
      })
      .sort((a, b) => b.editada - a.editada);
  }

  const api = { CLAVE, SIN_AREA, crearAlmacen, buscarNotas };
  if (typeof module !== 'undefined') module.exports = api;
  else raiz.Notas = api;
})(globalThis);
