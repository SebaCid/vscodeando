'use strict';

// Menú de opciones del editor: se abre al escribir «/» al comienzo de una palabra,
// se filtra con lo que se escribe a continuación y se cierra con Escape.

const menuBarra = $('opciones-barra');
let marcada = 0; // opción marcada
let descartada = -1; // posición de la «/» que se cerró con Escape

const pulsar = (id) => () => $(id).click();
const nivel = (n) => [`Título ${n}`, `H${n}`, `${'#'.repeat(n)} `, `h${n} encabezado`, () => marcarLineas(`${'#'.repeat(n)} `, false)];

function moverActual() {
  const { id, titulo, baseId } = notaPorId(edicion.id);
  if (baseId) avisar('Esta nota se mueve con su base de datos.');
  else elegirDestino({ tipo: 'nota', id, nombre: titulo });
}

// [nombre, ícono, cómo se escribe, otras palabras para encontrarla, acción]
const OPCIONES = {
  Párrafos: [
    ...[1, 2, 3, 4, 5, 6].map(nivel),
    ['Texto normal', '¶', '', 'parrafo', () => marcarLineas('', false)],
    ['Tarea', '☐', '- [ ]', 'pendiente casilla', () => marcarLineas('- [ ] ', false)],
    ['Lista', '•', '-', 'viñetas puntos', () => marcarLineas('- ', false)],
    ['Lista numerada', '1.', '1.', 'numeros', () => marcarLineas('1. ', false)],
    ['Cita', '❝', '>', '', () => marcarLineas('> ', false)],
  ],
  'Formato de texto': [
    ['Negrita', 'N', '**', 'bold', () => darFormato('negrita')],
    ['Cursiva', 'C', '*', 'italica', () => darFormato('cursiva')],
    ['Subrayado', 'S', '<u>', '', () => darFormato('subrayado')],
    ['Tachado', 'T', '~~', '', () => darFormato('tachado')],
    ['Resaltado', '▮', '==', 'destacado marcador', () => envolver('==', '==')],
    ['Subíndice', 'x₂', '<sub>', '', () => darFormato('subindice')],
    ['Superíndice', 'x²', '<sup>', 'exponente', () => darFormato('superindice')],
    ['Código', '‹›', '`', '', () => envolver('`', '`')],
  ],
  Insertar: [
    ['Enlace a otra nota', '⇄', '[[', 'vinculo', () => formatos.enlace()],
    ['Fecha', '📅', '', 'calendario dia', () => ponerFechaEnNota()],
    ['Fecha de hoy', '📅', '', 'dia', () => escribir(campo.selectionStart, campo.selectionStart, `📅 ${hoyIso()} `)],
    ['Etiqueta', '#', '#', 'hashtag', () => escribir(campo.selectionStart, campo.selectionStart, '#')],
    ['Tabla', '▦', '| |', 'columnas filas', () => insertarBloque('| Columna 1 | Columna 2 |\n| --- | --- |\n|  |  |', 2, 11)],
    ['Bloque de código', '{ }', '```', 'programa', () => insertarBloque('```\n\n```', 4, 4)],
    ['Separador', '―', '---', 'linea division', () => insertarBloque('---\n\n', 5, 5)],
  ],
  Crear: [
    ['Nueva nota', '+', '', 'crear', pulsar('nueva')],
    ['Nueva carpeta', '+', '', 'crear', pulsar('nueva-carpeta')],
    ['Nueva base de datos', '+', '', 'crear', pulsar('nueva-base')],
  ],
  'Esta nota': [
    ['Pasar a lectura', '👁', '', 'leer ver', pulsar('lector-modo')],
    ['Mover a una carpeta', '📂', '', 'cambiar', moverActual],
    ['Fijar o soltar', '☆', '', 'favorita estrella', pulsar('lector-fijar')],
    ['Eliminar nota', '🗑', '', 'borrar papelera', pulsar('borrar')],
  ],
};

// Agrega un bloque en su propio párrafo: sin la línea en blanco, «---» volvería
// título al texto anterior. Deja seleccionado el tramo de ini a fin.
function insertarBloque(bloque, ini, fin) {
  const cursor = campo.selectionStart;
  const [antes, despues] = [campo.value.slice(0, cursor), campo.value.slice(cursor)];
  const separar = !antes.trim() || /\n[^\S\n]*\n[^\S\n]*$/.test(antes) ? '' : /\n[^\S\n]*$/.test(antes) ? '\n' : '\n\n';
  const cierre = !despues || despues.startsWith('\n\n') || bloque.endsWith('\n') ? '' : despues[0] === '\n' ? '\n' : '\n\n';
  escribir(cursor, cursor, separar + bloque + cierre);
  const desde = cursor + separar.length;
  campo.setSelectionRange(desde + ini, desde + fin);
}

// La «/» debe partir una palabra: «y/o», «26/12» y las direcciones web no abren el menú.
function barraEnCurso() {
  if (campo.selectionStart !== campo.selectionEnd || enlaceEnCurso()) return null;
  const m = /(?:^|[\s(])\/((?:[^\s/][^\n/]{0,30})?)$/.exec(campo.value.slice(0, campo.selectionStart));
  return m && { desde: campo.selectionStart - m[1].length - 1, consulta: m[1] };
}

function cerrarBarra() {
  if (menuBarra.hidden) return;
  menuBarra.hidden = true;
  campo.removeAttribute('aria-activedescendant');
}

const opcionesBarra = () => [...menuBarra.querySelectorAll('[role="option"]')];

function marcarOpcion(i) {
  const opciones = opcionesBarra();
  marcada = (i + opciones.length) % opciones.length;
  opciones.forEach((o, n) => o.setAttribute('aria-selected', n === marcada));
  const o = opciones[marcada];
  campo.setAttribute('aria-activedescendant', o.id);
  // Solo se mueve la lista, no la página. En la primera se ve también el nombre del grupo.
  if (marcada === 0) menuBarra.scrollTop = 0;
  else if (o.offsetTop < menuBarra.scrollTop) menuBarra.scrollTop = o.offsetTop;
  else menuBarra.scrollTop = Math.max(menuBarra.scrollTop, o.offsetTop + o.offsetHeight - menuBarra.clientHeight);
}

function mostrarBarra() {
  const m = barraEnCurso();
  if (!m) descartada = -1;
  if (!m || m.desde === descartada) return cerrarBarra();
  const palabras = Notas.normalizar(m.consulta).split(/\s+/).filter(Boolean);
  const sirve = ([nombre, , , otras]) => {
    const suyas = Notas.normalizar(`${nombre} ${otras}`).split(' ');
    return palabras.every((p) => suyas.some((s) => s.startsWith(p)));
  };
  let n = 0;
  const filas = Object.entries(OPCIONES).flatMap(([grupo, opciones]) => {
    const visibles = opciones.filter(sirve);
    if (!visibles.length) return [];
    const titulo = crear('li', { className: 'grupo', textContent: grupo });
    titulo.setAttribute('role', 'presentation');
    return [titulo, ...visibles.map(([nombre, icono, marca, , accion]) => {
      const li = crear('li', { id: `opcion-barra-${n++}` },
        crear('span', { className: 'signo', textContent: icono, ariaHidden: 'true' }),
        crear('span', { textContent: nombre }),
        crear('span', { className: 'marca', textContent: marca, ariaHidden: 'true' }));
      li.setAttribute('role', 'option');
      li.onclick = () => usarOpcion(accion);
      return li;
    })];
  });
  if (!filas.length) return cerrarBarra();
  menuBarra.replaceChildren(...filas);
  menuBarra.hidden = false;
  ubicarBarra(m.desde);
  marcarOpcion(0);
}

// Quita la «/» y lo escrito para filtrar, y hace lo elegido en ese lugar.
function usarOpcion(accion) {
  const m = barraEnCurso();
  cerrarBarra();
  if (!m) return;
  escribir(m.desde, campo.selectionStart, '');
  accion();
}

// Dónde se ve un carácter del texto: se mide en una copia con el mismo aspecto.
function lugarEnTexto(pos) {
  const estilo = getComputedStyle(campo);
  const copia = crear('div', { ariaHidden: 'true' });
  for (const p of ['font', 'letterSpacing', 'lineHeight', 'padding', 'border', 'boxSizing', 'tabSize']) copia.style[p] = estilo[p];
  Object.assign(copia.style, {
    position: 'absolute', visibility: 'hidden', whiteSpace: 'pre-wrap', overflowWrap: 'break-word',
    left: `${campo.offsetLeft}px`, top: `${campo.offsetTop}px`, width: `${campo.offsetWidth}px`,
  });
  const marca = crear('span', { textContent: '/' });
  copia.append(campo.value.slice(0, pos), marca);
  campo.after(copia);
  const r = marca.getBoundingClientRect();
  copia.remove();
  return r;
}

// Junto a la «/». En pantallas táctiles, arriba si cabe: abajo está el teclado.
function ubicarBarra(pos) {
  const r = lugarEnTexto(pos);
  const marco = menuBarra.offsetParent.getBoundingClientRect();
  const vista = window.visualViewport;
  const arriba = r.top - (vista?.offsetTop ?? 0) - 14;
  const abajo = (vista ? vista.offsetTop + vista.height : innerHeight) - r.bottom - 14;
  const sube = matchMedia('(pointer: coarse)').matches ? arriba >= 180 || arriba > abajo : abajo < 240 && arriba > abajo;
  menuBarra.style.maxHeight = `${Math.max(132, Math.min(340, sube ? arriba : abajo))}px`;
  menuBarra.style.top = sube ? 'auto' : `${r.bottom - marco.top + 6}px`;
  menuBarra.style.bottom = sube ? `${marco.bottom - r.top + 6}px` : 'auto';
  menuBarra.style.left = `${Math.max(0, Math.min(r.left - marco.left, marco.width - menuBarra.offsetWidth))}px`;
}

menuBarra.onpointerdown = (e) => e.preventDefault(); // conserva el cursor y el teclado del teléfono
menuBarra.onmousedown = (e) => e.preventDefault();
campo.addEventListener('input', mostrarBarra);
campo.addEventListener('click', cerrarBarra);
campo.addEventListener('blur', cerrarBarra);
campo.addEventListener('keydown', (e) => {
  if (menuBarra.hidden || e.isComposing) return;
  if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return cerrarBarra();
  const accion = {
    ArrowDown: () => marcarOpcion(marcada + 1),
    ArrowUp: () => marcarOpcion(marcada - 1),
    Enter: () => opcionesBarra()[marcada].click(),
    Tab: () => opcionesBarra()[marcada].click(),
    Escape: () => { descartada = barraEnCurso()?.desde ?? -1; cerrarBarra(); },
  }[e.key];
  if (!accion) return;
  e.preventDefault();
  e.stopPropagation(); // que Escape no cierre también el editor
  accion();
});
// Algunos teclados de teléfono no avisan la tecla Enter, solo el salto de línea.
campo.addEventListener('beforeinput', (e) => {
  if (menuBarra.hidden || e.inputType !== 'insertLineBreak') return;
  e.preventDefault();
  e.stopImmediatePropagation();
  opcionesBarra()[marcada].click();
}, true);
