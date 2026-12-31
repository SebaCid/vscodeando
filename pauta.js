// Turnos que llegan desde la app de Pautas. Pautas calcula las noches y las
// manda en un enlace (#pauta=…); aquí solo se leen, así la rotación y los
// nombres no están en este código. No toca la pantalla.
(function (raiz) {
  'use strict';

  const Notas = typeof module !== 'undefined' ? require('./notas.js') : raiz.Notas;

  const VERSION = 1;
  const MAX_NOCHES = 400;

  const esDia = (t) => typeof t === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(t)
    && !Number.isNaN(Date.parse(t)) && new Date(t).toISOString().slice(0, 10) === t;
  const exigir = (bien) => { if (!bien) throw new Error('forma inesperada'); };
  const limpio = (t, largo) => {
    exigir(typeof t === 'string' && t.length <= largo);
    return t.replace(/\s+/g, ' ').trim();
  };

  // Comprueba lo recibido, porque un enlace lo puede escribir cualquiera.
  function revisar(p) {
    exigir(p && typeof p === 'object' && esDia(p.desde) && esDia(p.hasta) && p.desde <= p.hasta);
    exigir(Array.isArray(p.noches) && p.noches.length <= MAX_NOCHES);
    const noches = p.noches.map((n) => {
      exigir(n && esDia(n.dia) && n.dia >= p.desde && n.dia <= p.hasta && Array.isArray(n.puestos) && n.puestos.length <= 20);
      return { dia: n.dia, nombre: limpio(n.nombre, 60), puestos: n.puestos.map((x) => {
        exigir(Array.isArray(x) && x.length === 2);
        return [limpio(x[0], 60), limpio(x[1], 500)];
      }) };
    }).sort((a, b) => a.dia.localeCompare(b.dia));
    exigir(new Set(noches.map((n) => n.dia)).size === noches.length);
    const origen = typeof p.origen === 'string' && /^https:\/\/claude\.ai\/[\w/-]+$/.test(p.origen) ? p.origen : '';
    return { desde: p.desde, hasta: p.hasta, noches, origen };
  }

  // En el enlace los textos van una sola vez, en una lista, para que quepa:
  // cada noche es [día, nombre, [puesto, quiénes, puesto, quiénes…]] con posiciones de esa lista.
  function abrir({ textos, noches, ...resto }) {
    exigir(Array.isArray(textos) && Array.isArray(noches));
    return { ...resto, noches: noches.map(([dia, nombre, puestos]) => {
      exigir(Array.isArray(puestos) && puestos.length % 2 === 0);
      return { dia, nombre: textos[nombre], puestos: puestos.flatMap((p, i) => (i % 2 ? [] : [[textos[p], textos[puestos[i + 1]]]])) };
    }) };
  }

  // Lee lo que va después de «#pauta=»: JSON en base64 para direcciones.
  function leer(codigo) {
    let p;
    try {
      const bytes = Uint8Array.from(atob(codigo.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
      p = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    } catch {
      throw new Error('Los turnos llegaron incompletos. Vuelve a enviarlos desde Pautas.');
    }
    if (p?.version > VERSION) throw new Error('Pautas usa una versión más nueva. Actualiza Segundo cerebro y vuelve a enviar los turnos.');
    try {
      return revisar(abrir(p));
    } catch {
      throw new Error('No se pudieron leer los turnos. Vuelve a enviarlos desde Pautas.');
    }
  }

  // Lo nuevo reemplaza su período; de lo anterior quedan solo los días previos.
  function combinar(antes, nueva) {
    if (!antes || antes.desde >= nueva.desde) return nueva;
    const previas = antes.noches.filter((n) => n.dia < nueva.desde).slice(-MAX_NOCHES);
    return { ...nueva, desde: antes.desde, noches: [...previas, ...nueva.noches] };
  }

  // «turno», «libre» o «desconocido» si ese día no está en lo recibido.
  function estado(pauta, dia) {
    if (!pauta || dia < pauta.desde || dia > pauta.hasta) return 'desconocido';
    return pauta.noches.some((n) => n.dia === dia) ? 'turno' : 'libre';
  }
  const noche = (pauta, dia) => pauta?.noches.find((n) => n.dia === dia);
  const proxima = (pauta, dia) => pauta?.noches.find((n) => n.dia > dia);

  const titulo = (dia) => `Turno noche ${dia}`;
  const notaDe = (datos, dia) => Notas.resolverEnlace(datos, titulo(dia)).nota;
  const sinMarcas = (t) => t.replace(/[\\`*_[\]<>#~=|]/g, '\\$&');

  // Guarda la noche como nota. Si ya existe la devuelve sin tocarla, porque puede tener novedades escritas.
  function guardar(datos, n, carpetaId = null) {
    const texto = [`📅 ${n.dia}`, ...(n.nombre ? [sinMarcas(n.nombre)] : []),
      n.puestos.map(([puesto, quienes]) => `- **${sinMarcas(puesto)}:** ${sinMarcas(quienes)}`).join('\n'),
      '## Novedades'].filter(Boolean).join('\n\n');
    return notaDe(datos, n.dia) ?? Notas.ponerNota(datos, { titulo: titulo(n.dia), texto, carpetaId });
  }

  const api = { leer, revisar, combinar, estado, noche, proxima, notaDe, guardar };
  if (typeof module !== 'undefined') module.exports = api;
  else raiz.Pauta = api;
})(globalThis);
