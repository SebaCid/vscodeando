// Tareas: son las casillas «- [ ]» escritas en las notas, con fecha opcional en
// el formato 📅 AAAA-MM-DD. No se guardan aparte: cambiar una edita su línea.
(function (raiz) {
  'use strict';

  const Carpetas = typeof module !== 'undefined' ? require('./carpetas.js') : raiz.Carpetas;
  const Markdown = typeof module !== 'undefined' ? require('./markdown.js') : raiz.Markdown;
  const Notas = typeof module !== 'undefined' ? require('./notas.js') : raiz.Notas;

  const FECHA = /\s*📅\uFE0F?\s*(\d{4}-\d{2}-\d{2})(?!\d)/u;

  // Todas las tareas de una carpeta con sus subcarpetas, o de las áreas activas.
  function listar(datos, carpetaId = null) {
    return Notas.buscarNotas(datos, { carpetaId }).flatMap((nota) => {
      if (!/\[[ xX]\]/.test(nota.texto)) return [];
      const lineas = nota.texto.split('\n');
      return Markdown.tareas(nota.texto).map(({ linea, hecha, texto }) => ({
        nota, linea, hecha,
        original: lineas[linea], // para comprobar que sigue ahí antes de cambiarla
        texto: Markdown.resumir(texto.replace(FECHA, '')).texto || 'Tarea sin texto',
        fecha: FECHA.exec(texto)?.[1] ?? '',
      }));
    });
  }

  const porFecha = (a, b) => (a.fecha || '9999').localeCompare(b.fecha || '9999') || a.nota.creada - b.nota.creada || a.linea - b.linea;

  // Separa las que tienen fecha según el día de hoy («AAAA-MM-DD»).
  function agenda(tareas, hoy) {
    const conFecha = tareas.filter((t) => t.fecha).sort(porFecha);
    return {
      atrasadas: conFecha.filter((t) => t.fecha < hoy),
      hoy: conFecha.filter((t) => t.fecha === hoy),
      proximas: conFecha.filter((t) => t.fecha > hoy),
    };
  }

  function cambiarLinea(datos, { notaId, linea, original }, fn) {
    const nota = datos.notas.find((n) => n.id === notaId);
    const lineas = nota ? nota.texto.split('\n') : [];
    const actual = lineas[linea] ?? '';
    if (!/^[^[]*\[[ xX]\]/.test(actual) || (original !== undefined && actual !== original)) {
      throw new Error('La nota cambió y no se pudo actualizar la tarea. Vuelve a intentarlo.');
    }
    lineas[linea] = fn(actual);
    nota.texto = lineas.join('\n');
    nota.editada = Date.now();
    return lineas[linea];
  }

  // Devuelve la línea nueva.
  const alternar = (datos, tarea) => cambiarLinea(datos, tarea, (l) =>
    l.replace(/^([^[]*\[)([ xX])\]/, (_todo, antes, marca) => `${antes}${marca === ' ' ? 'x' : ' '}]`));

  // Cambia la fecha; vacía la quita.
  const posponer = (datos, tarea, fecha) => cambiarLinea(datos, tarea, (l) => {
    const nueva = fecha ? ` 📅 ${fecha}` : '';
    return FECHA.test(l) ? l.replace(FECHA, nueva) : l.trimEnd() + nueva;
  });

  // Las tareas rápidas se reúnen en una nota por carpeta.
  function agregar(datos, { texto, carpetaId = null, fecha = '' }) {
    const limpio = texto.trim().replace(/\s+/g, ' ');
    if (!limpio) throw new Error('Escribe la tarea.');
    const carpeta = Carpetas.buscar(datos, carpetaId);
    const titulo = carpeta ? `Tareas sueltas de ${carpeta.nombre.replace(/[#|^:[\]]|%%/g, '-')}` : 'Tareas sueltas';
    const suya = datos.notas.find((n) => n.carpetaId === carpetaId && !n.baseId
      && n.titulo.startsWith(titulo) && /^( \d+)?$/.test(n.titulo.slice(titulo.length)));
    const linea = `- [ ] ${limpio}${fecha ? ` 📅 ${fecha}` : ''}`;
    if (!suya) return Notas.ponerNota(datos, { titulo: Notas.tituloLibre(datos, titulo), texto: linea, carpetaId });
    const ultima = suya.texto.split('\n').at(-1);
    suya.texto += (suya.texto ? (/^\s*[-*+] /.test(ultima) ? '\n' : '\n\n') : '') + linea;
    suya.editada = Date.now();
    return suya;
  }

  const api = { listar, agenda, porFecha, alternar, posponer, agregar };
  if (typeof module !== 'undefined') module.exports = api;
  else raiz.Tareas = api;
})(globalThis);
