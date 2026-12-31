// Negrita, cursiva y demás formatos del editor: pone o quita las marcas que
// rodean el texto elegido. Recibe y devuelve texto, sin tocar la pantalla.
(function (raiz) {
  'use strict';

  // Markdown no tiene subrayado, subíndice ni superíndice: se usan las mismas
  // etiquetas HTML que entiende Obsidian.
  const MARCAS = {
    negrita: ['**', '**'], cursiva: ['*', '*'], tachado: ['~~', '~~'],
    subrayado: ['<u>', '</u>'], subindice: ['<sub>', '</sub>'], superindice: ['<sup>', '</sup>'],
  };

  // Si justo antes y después de un tramo está la marca. Un asterisco es cursiva,
  // dos son negrita y tres son ambas.
  function rodeado(antes, despues, [abre, cierra]) {
    if (abre[0] !== '*') return antes.endsWith(abre) && despues.startsWith(cierra);
    const n = Math.min(/\**$/.exec(antes)[0].length, /^\**/.exec(despues)[0].length);
    return abre.length === 2 ? n >= 2 : n % 2 === 1;
  }

  const capa = (antes, despues) => Object.values(MARCAS).find((m) => rodeado(antes, despues, m));

  // Deja fuera los espacios, la viñeta o los # del comienzo y las marcas que se
  // hayan incluido en la selección.
  function ajustar(texto, ini, fin) {
    if (ini === 0 || texto[ini - 1] === '\n') {
      ini += /^\s*(?:>\s?)*(?:(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?|#{1,6}\s+)?/.exec(texto.slice(ini, fin))[0].length;
    }
    while (ini < fin && /\s/.test(texto[ini])) ini++;
    while (fin > ini && /\s/.test(texto[fin - 1])) fin--;
    for (;;) {
      const dentro = texto.slice(ini, fin);
      const marca = Object.values(MARCAS).find(([a, c]) => dentro.length > a.length + c.length
        && dentro.startsWith(a) && dentro.endsWith(c) && !dentro.slice(a.length, -c.length).includes(a));
      if (marca) {
        ini += marca[0].length;
        fin -= marca[1].length;
        continue;
      }
      // Solo una de las dos marcas quedó dentro de la selección.
      const [antes, despues] = [texto.slice(0, ini), texto.slice(fin)];
      const alFinal = Object.values(MARCAS).find(([a, c]) => antes.endsWith(a) && dentro.length > c.length && dentro.endsWith(c)
        && !dentro.slice(0, -c.length).includes(a));
      const alInicio = Object.values(MARCAS).find(([a, c]) => despues.startsWith(c) && dentro.length > a.length && dentro.startsWith(a)
        && !dentro.slice(a.length).includes(c));
      if (alFinal) fin -= alFinal[1].length;
      else if (alInicio) ini += alInicio[0].length;
      else return [ini, fin];
    }
  }

  // Dónde está la marca que ya rodea el tramo, aunque haya otras entremedio.
  function encontrar(texto, ini, fin, marca) {
    for (;;) {
      const [antes, despues] = [texto.slice(0, ini), texto.slice(fin)];
      if (rodeado(antes, despues, marca)) return [ini - marca[0].length, fin];
      const otra = capa(antes, despues);
      if (!otra) return null;
      ini -= otra[0].length;
      fin += otra[1].length;
    }
  }

  // Devuelve el texto nuevo y la selección, que sigue sobre las mismas palabras.
  // Sin selección usa la palabra donde está el cursor o deja las marcas listas
  // para escribir. En varias líneas marca cada una, porque un formato no las cruza.
  function alternar(texto, ini, fin, nombre) {
    const marca = MARCAS[nombre];
    const [abre, cierra] = marca;
    let tramos = [];
    if (ini === fin) {
      const antes = /[\p{L}\p{M}\p{N}]*$/u.exec(texto.slice(0, ini))[0].length;
      const despues = /^[\p{L}\p{M}\p{N}]*/u.exec(texto.slice(fin))[0].length;
      tramos = [antes && despues ? [ini - antes, fin + despues] : [ini, fin]];
    } else {
      let desde = ini;
      for (const linea of texto.slice(ini, fin).split('\n')) {
        const [a, b] = ajustar(texto, desde, desde + linea.length);
        if (a < b) tramos.push([a, b]);
        desde += linea.length + 1;
      }
    }
    const puestas = tramos.map(([a, b]) => encontrar(texto, a, b, marca));
    const quitar = tramos.length > 0 && puestas.every(Boolean);
    const cambios = tramos.flatMap(([a, b], i) => {
      if (quitar) return [{ pos: puestas[i][0], borra: abre.length, pone: '', abre: true }, { pos: puestas[i][1], borra: cierra.length, pone: '' }];
      return puestas[i] ? [] : [{ pos: a, borra: 0, pone: abre, abre: true }, { pos: b, borra: 0, pone: cierra }];
    });
    const correr = (p) => cambios.reduce((s, c) => (c.pos < p || (c.abre && c.pos === p) ? s + c.pone.length - c.borra : s), p);
    const [primero, ultimo] = ini === fin || !tramos.length ? [ini, fin] : [tramos[0][0], tramos.at(-1)[1]];
    let nuevo = texto;
    for (const { pos, borra, pone } of cambios.reverse()) nuevo = nuevo.slice(0, pos) + pone + nuevo.slice(pos + borra);
    return { texto: nuevo, ini: correr(primero), fin: correr(ultimo) };
  }

  const api = { MARCAS, alternar };
  if (typeof module !== 'undefined') module.exports = api;
  else raiz.Formato = api;
})(globalThis);
