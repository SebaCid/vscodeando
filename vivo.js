// Qué se oculta y qué aspecto toma cada parte de una nota mientras se escribe.
// Recibe el texto en Markdown y devuelve tramos, sin tocar la pantalla. Reconoce
// lo mismo que markdown.js al leer, pero aquí hace falta saber dónde está cada marca.
(function (raiz) {
  'use strict';

  const ENLACE_NOTA = /!?\[\[([^\[\]\n|]+?)(?:\\?\|([^\[\]\n]*))?\]\]/y;
  const ENLACE = /\[((?:[^\[\]\n\\]|\\.)+)\]\((<[^<>\n]*>|[^\s()<]*(?:\([^\s()]*\)[^\s()]*)*)(?:\s+"[^"\n]*")?\)/y;
  const IMAGEN = /!\[[^\]\n]*\]\([^)\n]*\)/y;
  const DIRECCION = /https?:\/\/[^\s<>]+/y;
  const ETIQUETA = /#(?=[\p{N}]*[\p{L}\p{M}_/-])[\p{L}\p{M}\p{N}_/-]+/uy;
  const FECHA = /📅\uFE0F?\s*(\d{4}-\d{2}-\d{2})(?!\d)/uy;
  const HTML = /<(u|sub|sup)>/y;
  const SIGNO = /[\p{P}\p{S}]/u;
  const CLASES = { u: 'v-subrayado', sub: 'v-sub', sup: 'v-sup' };

  const probar = (patron, texto, pos) => { patron.lastIndex = pos; return patron.exec(texto); };

  // Lo encontrado en cada línea, para no repetirlo mientras se escribe en otra.
  let sabidas = new Map();

  // cursor: dónde se está escribiendo. recien: final de lo último tecleado, o -1. Una
  // marca que termina justo ahí sigue a la vista hasta agregar un espacio o moverse.
  function analizar(texto, { cursor = -1, recien = -1 } = {}) {
    const lineas = []; // { pos, clase, nivel }
    let ocultos = []; // { desde, hasta, tipo, … }: tipo abre, cierra, bloque, punto, casilla, raya o fecha
    let marcas = []; // { desde, hasta, clase }
    let pares = []; // { abre, cierra, clase }: marcas de apertura y cierre ocultas
    const tablas = []; // { desde, hasta }

    const ocultar = (desde, hasta, tipo, mas) => { if (hasta > desde) ocultos.push({ desde, hasta, tipo, ...mas }); };
    function par(abre0, abre1, cierra0, cierra1, clase) {
      if (cierra0 > abre1) marcas.push({ desde: abre1, hasta: cierra0, clase });
      if (cierra1 === recien) return;
      ocultar(abre0, abre1, 'abre');
      ocultar(cierra0, cierra1, 'cierra');
      pares.push({ abre: [abre0, abre1], cierra: [cierra0, cierra1], clase });
    }

    // Texto dentro de una línea, entre ini y fin.
    function enLinea(ini, fin) {
      const corridas = []; // *, _ y ~ que pueden abrir o cerrar
      let i = ini;
      while (i < fin) {
        const c = texto[i];
        let m;
        const cabe = (x) => x && x.index + x[0].length <= fin;
        if (c === '\\' && i + 1 < fin && /[!-/:-@[-`{-~]/.test(texto[i + 1])) {
          if (i + 2 !== recien) ocultar(i, i + 1, 'abre');
          i += 2;
        } else if (c === '`') {
          const largo = /^`+/.exec(texto.slice(i, fin))[0].length;
          let j = i + largo;
          let cierre = -1;
          while (j < fin && cierre < 0) {
            if (texto[j] !== '`') { j++; continue; }
            const n = /^`+/.exec(texto.slice(j, fin))[0].length;
            if (n === largo) cierre = j; else j += n;
          }
          if (cierre > 0) par(i, i + largo, cierre, cierre + largo, 'v-codigo');
          i = cierre > 0 ? cierre + largo : i + largo;
        } else if ((c === '[' || c === '!') && cabe(m = probar(ENLACE_NOTA, texto, i))) {
          const hasta = i + m[0].length;
          const alias = m[2]?.trim() ? m[2] : null;
          const visible = alias === null ? texto.indexOf('[[', i) + 2 : hasta - 2 - alias.length;
          const largo = (alias ?? m[1]).length;
          par(i, visible, visible + largo, hasta, 'v-enlace v-nota');
          i = hasta;
        } else if (c === '!' && cabe(m = probar(IMAGEN, texto, i))) {
          i += m[0].length;
        } else if (c === '[' && cabe(m = probar(ENLACE, texto, i)) && !/^<?\s*(javascript|vbscript|file|data):/i.test(m[2])) {
          const medio = i + 1 + m[1].length;
          par(i, i + 1, medio, i + m[0].length, 'v-enlace');
          enLinea(i + 1, medio);
          i += m[0].length;
        } else if (c === '=' && texto.startsWith('==', i)) {
          const cierre = texto.indexOf('==', i + 2);
          const vale = cierre >= 0 && cierre + 2 <= fin && (cierre === i + 2 ? cursor === cierre
            : /\S/.test(texto[i + 2]) && (/\S/.test(texto[cierre - 1]) || cursor === cierre));
          if (vale) {
            par(i, i + 2, cierre, cierre + 2, 'v-resaltado');
            enLinea(i + 2, cierre);
            i = cierre + 2;
          } else i += 2;
        } else if (c === '<' && cabe(m = probar(HTML, texto, i))) {
          const dentro = i + m[0].length;
          const cierre = texto.indexOf(`</${m[1]}>`, dentro);
          const hasta = cierre + m[0].length + 1;
          if (cierre >= 0 && hasta <= fin && (cierre > dentro || cursor === cierre)) {
            par(i, dentro, cierre, hasta, CLASES[m[1]]);
            enLinea(dentro, cierre);
            i = hasta;
          } else i = dentro;
        } else if (c === '#' && (i === 0 || /\s/.test(texto[i - 1])) && cabe(m = probar(ETIQUETA, texto, i))) {
          marcas.push({ desde: i, hasta: i + m[0].length, clase: 'v-etiqueta' });
          i += m[0].length;
        } else if (c === 'h' && cabe(m = probar(DIRECCION, texto, i))) {
          marcas.push({ desde: i, hasta: i + m[0].length, clase: 'v-enlace' });
          i += m[0].length;
        } else if (c === '\ud83d' && cabe(m = probar(FECHA, texto, i))) {
          const hasta = i + m[0].length;
          if (hasta !== recien) ocultar(i, hasta, 'fecha', { texto: m[0] });
          i = hasta;
        } else if (c === '*' || c === '_' || c === '~') {
          let j = i;
          while (j < fin && texto[j] === c) j++;
          corridas.push(corrida(c, i, j, ini, fin));
          i = j;
        } else i++;
      }
      emparejar(corridas);
    }

    // Reglas de CommonMark para saber si una corrida de *, _ o ~ abre o cierra.
    function corrida(c, desde, hasta, ini, fin) {
      const antes = desde > ini ? texto[desde - 1] : ' ';
      const despues = hasta < fin ? texto[hasta] : ' ';
      const espacioAntes = /\s/.test(antes);
      const espacioDespues = /\s/.test(despues);
      const signoAntes = SIGNO.test(antes);
      const signoDespues = SIGNO.test(despues);
      const izquierda = !espacioDespues && (!signoDespues || espacioAntes || signoAntes);
      const derecha = !espacioAntes && (!signoAntes || espacioDespues || signoDespues);
      return {
        c, desde, hasta, largo: hasta - desde,
        abre: c === '_' ? izquierda && (!derecha || signoAntes) : izquierda,
        // Un espacio recién puesto antes del cierre no quita el formato: falta la palabra que sigue.
        cierra: (c === '_' ? derecha && (!izquierda || signoDespues) : derecha) || (cursor === desde && espacioAntes && espacioDespues),
      };
    }

    function emparejar(corridas) {
      for (let k = 0; k < corridas.length; k++) {
        const cierre = corridas[k];
        // «**» recién puesto con su botón: el cursor está entre las dos mitades.
        const mitad = cierre.largo / 2;
        if (cursor === cierre.desde + mitad && ((cierre.c === '*' && mitad <= 3 && cierre.largo % 2 === 0) || (cierre.c === '~' && mitad === 2))) {
          if (mitad === 3) {
            par(cierre.desde, cursor - 1, cursor + 1, cierre.hasta, 'v-negrita');
            par(cursor - 1, cursor, cursor, cursor + 1, 'v-cursiva');
          } else par(cierre.desde, cursor, cursor, cierre.hasta, cierre.c === '~' ? 'v-tachado' : mitad === 2 ? 'v-negrita' : 'v-cursiva');
          cierre.desde = cierre.hasta;
          continue;
        }
        if (!cierre.cierra) continue;
        for (let j = k - 1; j >= 0 && cierre.desde < cierre.hasta;) {
          const inicio = corridas[j];
          const quedan = [inicio.hasta - inicio.desde, cierre.hasta - cierre.desde];
          const tercio = (inicio.cierra || cierre.abre) && (inicio.largo + cierre.largo) % 3 === 0
            && !(inicio.largo % 3 === 0 && cierre.largo % 3 === 0);
          const n = Math.min(...quedan) >= 2 ? 2 : inicio.c === '~' ? 0 : Math.min(...quedan);
          if (inicio.c !== cierre.c || !inicio.abre || !n || (inicio.c !== '~' && tercio)) { j--; continue; }
          par(inicio.hasta - n, inicio.hasta, cierre.desde, cierre.desde + n,
            inicio.c === '~' ? 'v-tachado' : n === 2 ? 'v-negrita' : 'v-cursiva');
          inicio.hasta -= n;
          cierre.desde += n;
          // Lo que quedó sin pareja entre ambas ya no puede cruzarlas.
          for (let x = j + 1; x < k; x++) corridas[x].abre = false;
        }
      }
    }

    // La misma línea en otra parte de la nota tiene las mismas marcas, corridas.
    const usadas = new Map();
    function enLineaSabida(ini, fin) {
      if (ini === fin) return;
      if ((cursor >= ini && cursor <= fin) || (recien >= ini && recien <= fin)) return enLinea(ini, fin);
      const clave = texto.slice(Math.max(0, ini - 1), fin); // la letra anterior decide si «#» es etiqueta
      let hallado = usadas.get(clave) ?? sabidas.get(clave);
      if (!hallado) {
        const antes = [ocultos, marcas, pares];
        [ocultos, marcas, pares] = [[], [], []];
        enLinea(ini, fin);
        hallado = { ini, ocultos, marcas, pares };
        [ocultos, marcas, pares] = antes;
      }
      usadas.set(clave, hallado);
      const d = ini - hallado.ini;
      const correr = (x) => ({ ...x, desde: x.desde + d, hasta: x.hasta + d });
      for (const x of hallado.ocultos) ocultos.push(correr(x));
      for (const x of hallado.marcas) marcas.push(correr(x));
      for (const { abre, cierra, clase } of hallado.pares) {
        pares.push({ abre: [abre[0] + d, abre[1] + d], cierra: [cierra[0] + d, cierra[1] + d], clase });
      }
    }

    const filas = [];
    for (let pos = 0; ;) {
      const salto = texto.indexOf('\n', pos);
      const fin = salto < 0 ? texto.length : salto;
      filas.push([pos, fin]);
      if (salto < 0) break;
      pos = salto + 1;
    }
    const leer = (n) => (filas[n] ? texto.slice(...filas[n]) : '');
    const celdas = (t) => t.trim().replace(/^\||(?<!\\)\|$/g, '').split(/(?<!\\)\|/).length;
    const esGuia = (t) => /^ {0,3}\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/.test(t) && t.includes('|');

    let cerca = null; // bloque de código abierto
    let listas = []; // sangría de cada lista abierta
    for (let n = 0; n < filas.length; n++) {
      const [ini, fin] = filas[n];
      const t = leer(n);
      const alFinal = recien === fin;
      if (cerca) {
        const cierra = new RegExp(`^\\s*${cerca[0]}{${cerca.length},}\\s*$`).test(t);
        lineas.push({ pos: ini, clase: `v-bloque-codigo${cierra ? ' v-cerca' : ''}` });
        if (cierra) {
          cerca = null;
          if (!alFinal) ocultar(ini, fin, 'cerca');
        }
        continue;
      }
      if (!t.trim()) continue;

      const abre = /^\s*(`{3,}|~{3,})([^`]*)$/.exec(t);
      if (abre) {
        [, cerca] = abre;
        lineas.push({ pos: ini, clase: 'v-bloque-codigo v-cerca' });
        if (!alFinal) ocultar(ini, ini + t.indexOf(cerca) + cerca.length, 'cerca');
        continue;
      }
      const sangria = /^\s*/.exec(t)[0].replace(/\t/g, '    ').length;
      const trasBlanco = !leer(n - 1).trim();
      if (sangria === 0 && trasBlanco && !/^([-*+]|\d{1,9}[.)])\s/.test(t)) listas = [];
      if (sangria >= 4 && trasBlanco && !listas.length) {
        lineas.push({ pos: ini, clase: 'v-bloque-codigo' });
        continue;
      }
      if (t.includes('|') && esGuia(leer(n + 1)) && celdas(t) === celdas(leer(n + 1))) {
        let ultima = n + 1;
        while (leer(ultima + 1).trim() && !/^ {0,3}(#{1,6}\s|>|```|~~~|[-*+]\s)/.test(leer(ultima + 1))) ultima++;
        tablas.push({ desde: ini, hasta: filas[ultima][1] });
        n = ultima;
        continue;
      }
      if (/^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/.test(t) && (trasBlanco || t.trim()[0] !== '-') && !(cursor > ini && cursor < fin)) {
        if (!alFinal) ocultar(ini, fin, 'raya');
        continue;
      }

      let pos = ini;
      const cita = /^ {0,3}(?:>[ \t]?)+/.exec(t);
      const clases = [];
      if (cita && !(alFinal && cita[0].length === t.length && !/\s$/.test(t))) {
        clases.push('v-cita');
        pos += cita[0].length;
        ocultar(ini, pos, 'bloque');
      }
      const resto = texto.slice(pos, fin);
      const titulo = /^ {0,3}(#{1,6})[ \t]+/.exec(resto);
      const punto = /^(\s*)([-*+]|\d{1,9}[.)])[ \t]+(\[([ xX])\][ \t]+)?/.exec(resto);
      let nivel;
      if (titulo) {
        clases.push(`v-titulo v-h${titulo[1].length}`);
        ocultar(pos, pos + titulo[0].length, 'bloque');
        pos += titulo[0].length;
      } else if (punto) {
        const [todo, espacios, signo, casilla, estado] = punto;
        const ancho = espacios.replace(/\t/g, '    ').length;
        while (listas.length && listas.at(-1) >= ancho) listas.pop();
        nivel = Math.min(listas.length, 8);
        listas.push(ancho);
        clases.push('v-punto');
        const numero = /\d/.test(signo);
        const inicioSigno = pos + espacios.length;
        const trasSigno = pos + todo.length - (casilla ?? '').length;
        if (numero) {
          ocultar(pos, inicioSigno, 'sangria');
          marcas.push({ desde: inicioSigno, hasta: trasSigno, clase: 'v-numero' });
          if (casilla) ocultar(trasSigno, pos + todo.length, 'casilla', { hecha: estado !== ' ', suelta: true });
        } else if (casilla) ocultar(pos, pos + todo.length, 'casilla', { hecha: estado !== ' ' });
        else ocultar(pos, trasSigno, 'punto');
        pos += todo.length;
        if (casilla && estado !== ' ' && fin > pos) marcas.push({ desde: pos, hasta: fin, clase: 'v-hecha' });
      }
      if (clases.length) lineas.push({ pos: ini, clase: clases.join(' '), nivel });
      enLineaSabida(pos, fin);
    }
    sabidas = usadas;

    ocultos.sort((a, b) => a.desde - b.desde || a.hasta - b.hasta);
    return { lineas, ocultos, marcas: marcas.filter((m) => m.hasta > m.desde), pares, tablas };
  }

  const PREFIJOS = ['bloque', 'punto', 'casilla'];

  // Qué borrar al quitar el tramo de a hasta b: si queda solo una marca de un par
  // dentro, se conserva; si se va todo lo que rodeaban, se van las dos.
  function borrar(analisis, a, b) {
    let [ini, fin] = [a, b];
    for (let cambio = true; cambio;) {
      cambio = false;
      for (const { abre, cierra } of analisis.pares) {
        if (ini <= abre[1] && fin >= cierra[0] && ini >= abre[0] && fin <= cierra[1] && (ini > abre[0] || fin < cierra[1])) {
          ini = abre[0];
          fin = cierra[1];
          cambio = true;
        }
      }
    }
    const conservar = analisis.pares.flatMap(({ abre, cierra }) => {
      const dentro = ([x, y]) => x < fin && y > ini;
      return dentro(abre) === dentro(cierra) ? [] : [dentro(abre) ? abre : cierra];
    }).sort((x, y) => x[0] - y[0]);
    const tramos = [];
    let pos = ini;
    for (const [x, y] of conservar) {
      if (x > pos) tramos.push([pos, x]);
      pos = Math.max(pos, y);
    }
    if (fin > pos) tramos.push([pos, fin]);
    return tramos;
  }

  // Retroceso: borra la letra que se ve antes del cursor, no una marca oculta. Al
  // comienzo de un título, una lista o una cita, le quita ese formato.
  function retroceso(texto, analisis, cursor) {
    const vacio = analisis.pares.find(({ abre, cierra }) => abre[1] === cursor && cierra[0] === cursor);
    if (vacio) return [[vacio.abre[0], vacio.cierra[1]]];
    let p = cursor;
    for (;;) {
      const oculto = analisis.ocultos.find((o) => o.hasta === p);
      if (!oculto) break;
      if (oculto.tipo !== 'abre' && oculto.tipo !== 'cierra') {
        if (PREFIJOS.includes(oculto.tipo) || oculto.tipo === 'fecha') return [[oculto.desde, p]];
        if (oculto.tipo === 'sangria') return [[oculto.desde, p]];
        return null;
      }
      p = oculto.desde;
    }
    if (p === 0) return p === cursor ? null : [];
    const letra = [...new Intl.Segmenter('es').segment(texto.slice(Math.max(0, p - 40), p))].at(-1).segment.length;
    return borrar(analisis, p - letra, p);
  }

  const api = { analizar, borrar, retroceso };
  if (typeof module !== 'undefined') module.exports = api;
  else raiz.Vivo = api;
})(globalThis);
