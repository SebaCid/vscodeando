// Árbol de carpetas. Las áreas de la vida son las carpetas del primer nivel, y
// una nota o una base sin carpeta (carpetaId null) queda suelta al final.
(function (raizGlobal) {
  'use strict';

  const COLORES = 8;
  const INICIALES = ['Personal', 'Trabajo o estudio', 'Salud', 'Finanzas', 'Hogar']
    .map((nombre, i) => ({ id: 'area-' + i, nombre, padreId: null, color: i }));

  const nuevoId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  const normalizar = (t) => t.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

  const buscar = (datos, id) => datos.carpetas.find((c) => c.id === id);
  const hijas = (datos, id) => datos.carpetas.filter((c) => c.padreId === id);

  // Carpetas desde el primer nivel hasta la indicada.
  function ruta(datos, id) {
    const camino = [];
    for (let c = buscar(datos, id); c; c = buscar(datos, c.padreId)) camino.unshift(c);
    return camino;
  }

  const nombreRuta = (datos, id) => ruta(datos, id).map((c) => c.nombre).join(' › ') || 'Sin carpeta';
  const archivada = (datos, id) => !!ruta(datos, id)[0]?.archivada;
  const color = (datos, id) => ruta(datos, id)[0]?.color;

  // Ids de la carpeta y de todo lo que cuelga de ella.
  function conDescendientes(datos, id) {
    const ids = new Set([id]);
    for (const actual of ids) for (const h of hijas(datos, actual)) ids.add(h.id);
    return ids;
  }

  // En el orden del árbol, con su nivel, para los menús desplegables. No incluye
  // las áreas archivadas, salvo la que contiene la carpeta elegida.
  function enOrden(datos, elegida = null) {
    const area = ruta(datos, elegida)[0];
    const recorrer = (padreId, nivel) => hijas(datos, padreId)
      .filter((c) => !c.archivada || c === area)
      .flatMap((c) => [{ ...c, nivel }, ...recorrer(c.id, nivel + 1)]);
    return recorrer(null, 0);
  }

  function validar(datos, nombre, padreId, idPropio) {
    const limpio = nombre.trim();
    if (!limpio) throw new Error('Escribe un nombre para la carpeta.');
    if (padreId !== null && !buscar(datos, padreId)) throw new Error('La carpeta de destino ya no existe.');
    const repetida = hijas(datos, padreId).some((c) => c.id !== idPropio && normalizar(c.nombre) === normalizar(limpio));
    if (repetida) throw new Error(`Ya hay una carpeta «${limpio}» en ese lugar.`);
    return limpio;
  }

  // «/» y «\» no sirven en nombres de carpeta al exportar.
  function validarCaracteres(nombre) {
    if (/[\\/]/.test(nombre)) throw new Error('El nombre de la carpeta no puede llevar / ni \\.');
  }

  function colorLibre(datos) {
    const usados = hijas(datos, null).map((c) => c.color);
    return [...Array(COLORES).keys()].find((c) => !usados.includes(c)) ?? usados.length % COLORES;
  }

  function crear(datos, { nombre, padreId = null }) {
    validarCaracteres(nombre);
    const nueva = { id: nuevoId(), nombre: validar(datos, nombre, padreId), padreId };
    if (padreId === null) nueva.color = colorLibre(datos);
    datos.carpetas.push(nueva);
    return nueva;
  }

  function editar(datos, id, { nombre, padreId }) {
    const c = buscar(datos, id);
    if (!c) throw new Error('Esta carpeta ya no existe.');
    if (nombre !== c.nombre) validarCaracteres(nombre);
    if (padreId !== null && conDescendientes(datos, id).has(padreId)) {
      throw new Error('Una carpeta no puede quedar dentro de sí misma.');
    }
    c.nombre = validar(datos, nombre, padreId, id);
    if (padreId === null && c.padreId !== null) c.color = colorLibre(datos);
    if (padreId !== null) {
      delete c.color;
      delete c.archivada;
    }
    c.padreId = padreId;
  }

  // Cambia el lugar entre sus hermanas: -1 sube, 1 baja.
  function desplazar(datos, id, sentido) {
    const c = buscar(datos, id);
    const hermanas = hijas(datos, c.padreId).filter((h) => !h.archivada);
    const otra = hermanas[hermanas.indexOf(c) + sentido];
    if (!otra) return;
    const [i, j] = [datos.carpetas.indexOf(c), datos.carpetas.indexOf(otra)];
    [datos.carpetas[i], datos.carpetas[j]] = [otra, c];
  }

  // Un área archivada sale del menú y de Hoy, pero conserva todo.
  function archivar(datos, id, si) {
    const c = buscar(datos, id);
    if (!c || c.padreId !== null) throw new Error('Solo se archivan las carpetas del primer nivel.');
    if (si) c.archivada = true; else delete c.archivada;
  }

  // Las entradas de una base van siempre con ella.
  function moverNota(datos, id, carpetaId) {
    const nota = datos.notas.find((n) => n.id === id);
    if (!nota || nota.baseId || (carpetaId !== null && !buscar(datos, carpetaId))) throw new Error('No se pudo mover la nota.');
    nota.carpetaId = carpetaId;
  }

  function moverBase(datos, id, carpetaId) {
    const base = datos.bases.find((b) => b.id === id);
    if (!base || (carpetaId !== null && !buscar(datos, carpetaId))) throw new Error('No se pudo mover la base.');
    base.carpetaId = carpetaId;
    for (const n of datos.notas) if (n.baseId === id) n.carpetaId = carpetaId;
  }

  // Datos guardados cuando solo había áreas: cada una pasa a ser una carpeta.
  function migrar(datos) {
    if (datos.carpetas) return;
    datos.carpetas = datos.areas.map(({ id, nombre, color: c }) => ({ id, nombre, padreId: null, color: c }));
    delete datos.areas;
    for (const x of [...datos.notas, ...datos.bases]) {
      x.carpetaId = x.areaId || null;
      delete x.areaId;
    }
  }

  const api = {
    INICIALES, buscar, hijas, ruta, nombreRuta, color, colorLibre, archivada, conDescendientes, enOrden,
    crear, editar, desplazar, archivar, moverNota, moverBase, migrar,
  };
  if (typeof module !== 'undefined') module.exports = api;
  else raizGlobal.Carpetas = api;
})(globalThis);
