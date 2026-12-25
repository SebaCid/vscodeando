// Lo borrado se guarda 30 días por si hay que recuperarlo. Cada borrado es un
// lote: una nota, una base, o una carpeta con todo lo que contenía.
(function (raiz) {
  'use strict';

  const Bases = typeof module !== 'undefined' ? require('./bases.js') : raiz.Bases;
  const Carpetas = typeof module !== 'undefined' ? require('./carpetas.js') : raiz.Carpetas;

  const DIAS = 30;
  const DIA = 24 * 60 * 60 * 1000;
  const nuevoId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  const clave = (t) => t.trim().normalize('NFC').toLowerCase();

  const diasRestantes = (lote, ahora = Date.now()) => Math.ceil(DIAS - (ahora - lote.borrado) / DIA);

  function purgar(datos, ahora = Date.now()) {
    datos.papelera = datos.papelera.filter((l) => diasRestantes(l, ahora) > 0);
  }

  function tirar(datos, lote) {
    datos.papelera.push({ id: nuevoId(), borrado: Date.now(), carpetas: [], bases: [], notas: [], valores: {}, ...lote });
  }

  function tirarNota(datos, id) {
    const nota = datos.notas.find((n) => n.id === id);
    if (!nota) throw new Error('Esta nota ya no existe.');
    datos.notas = datos.notas.filter((n) => n !== nota);
    tirar(datos, { tipo: 'nota', nombre: nota.titulo || 'Sin título', notas: [nota] });
  }

  // Las notas de la base se quedan. Se guardan sus valores para poder recuperarlos.
  function tirarBase(datos, id) {
    const base = datos.bases.find((b) => b.id === id);
    if (!base) throw new Error('Esta base ya no existe.');
    const valores = Object.fromEntries(datos.notas.filter((n) => n.baseId === id).map((n) => [n.id, n.valores ?? {}]));
    Bases.borrarBase(datos, id);
    tirar(datos, { tipo: 'base', nombre: base.nombre, bases: [base], valores });
  }

  function contenido(datos, id) {
    const ids = Carpetas.conDescendientes(datos, id);
    return {
      carpetas: datos.carpetas.filter((c) => ids.has(c.id)),
      bases: datos.bases.filter((b) => ids.has(b.carpetaId)),
      notas: datos.notas.filter((n) => ids.has(n.carpetaId)),
    };
  }

  function tirarCarpeta(datos, id) {
    const carpeta = Carpetas.buscar(datos, id);
    if (!carpeta) throw new Error('Esta carpeta ya no existe.');
    const lote = contenido(datos, id);
    for (const que of ['carpetas', 'bases', 'notas']) datos[que] = datos[que].filter((x) => !lote[que].includes(x));
    tirar(datos, { tipo: 'carpeta', nombre: carpeta.nombre, ...lote });
  }

  // «Viajes», «Viajes 2»… si mientras tanto se creó otra cosa con ese nombre.
  function nombreLibre(nombre, usados) {
    const claves = new Set(usados.map(clave));
    let libre = nombre;
    for (let i = 2; claves.has(clave(libre)); i++) libre = `${nombre} ${i}`;
    return libre;
  }

  // Si ya no existe el lugar donde estaba, queda suelto en el primer nivel.
  function recuperar(datos, loteId) {
    const lote = datos.papelera.find((l) => l.id === loteId);
    if (!lote) throw new Error('Esto ya no está en la papelera.');
    const sinBase = lote.notas.find((n) => n.baseId && ![...datos.bases, ...lote.bases].some((b) => b.id === n.baseId));
    const enPapelera = sinBase && datos.papelera.find((l) => l.bases.some((b) => b.id === sinBase.baseId));
    if (enPapelera) throw new Error(`Esta nota es de la base «${enPapelera.nombre}», que también está en la papelera. Recupérala antes.`);

    datos.papelera = datos.papelera.filter((l) => l !== lote);
    const propias = new Set(lote.carpetas.map((c) => c.id));
    for (const c of lote.carpetas) {
      if (!propias.has(c.padreId)) {
        if (!Carpetas.buscar(datos, c.padreId)) {
          c.padreId = null;
          c.color ??= Carpetas.colorLibre(datos);
        }
        c.nombre = nombreLibre(c.nombre, Carpetas.hijas(datos, c.padreId).map((h) => h.nombre));
      }
    }
    datos.carpetas.push(...lote.carpetas);
    const lugar = (id) => (Carpetas.buscar(datos, id) ? id : null);
    for (const b of lote.bases) {
      b.nombre = nombreLibre(b.nombre, datos.bases.map((x) => x.nombre));
      b.carpetaId = lugar(b.carpetaId);
      datos.bases.push(b);
      for (const n of datos.notas) {
        if (!n.baseId && n.id in lote.valores) Object.assign(n, { baseId: b.id, valores: lote.valores[n.id], carpetaId: b.carpetaId });
      }
    }
    for (const n of lote.notas) {
      if (n.titulo) n.titulo = nombreLibre(n.titulo, datos.notas.map((x) => x.titulo));
      const base = datos.bases.find((b) => b.id === n.baseId);
      if (!base) {
        delete n.baseId;
        delete n.valores;
      }
      n.carpetaId = base ? base.carpetaId : lugar(n.carpetaId);
      datos.notas.push(n);
    }
    return lote;
  }

  const api = { DIAS, diasRestantes, purgar, tirarNota, tirarBase, tirarCarpeta, contenido, recuperar };
  if (typeof module !== 'undefined') module.exports = api;
  else raiz.Papelera = api;
})(globalThis);
