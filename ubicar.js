'use strict';

// Dónde se abren los menús: a la derecha de lo que los activa. Si no caben ahí, van
// justo encima o debajo, y nunca se salen de la pantalla. Siguen a su activador al
// desplazar la página, girar el teléfono o mostrar el teclado.

const BORDE = 8; // espacio libre hasta el borde de la pantalla
const anclados = new Map(); // menú abierto -> cómo ubicarlo

const estaAbierto = (m) => m.matches(':popover-open, dialog[open]');
const entre = (minimo, valor, maximo) => Math.max(minimo, Math.min(valor, maximo));

// ancla: función que da el rectángulo del activador, en coordenadas de la pantalla.
// minimo: ancho con que el menú aún se lee bien. alto: tope de altura.
// aire: separación. deTexto: se usa mientras se escribe, con el teclado abierto.
function anclar(m, ancla, opciones = {}) {
  anclados.set(m, { ancla, minimo: 200, alto: Infinity, aire: BORDE, ...opciones });
  ubicar(m);
}

function ubicar(m) {
  const { ancla, minimo, alto, aire, deTexto } = anclados.get(m);
  const r = ancla();
  const v = window.visualViewport; // lo que deja a la vista el teclado
  const izquierda = (v?.offsetLeft ?? 0) + BORDE;
  const arriba = (v?.offsetTop ?? 0) + BORDE;
  const derecha = izquierda + (v?.width ?? innerWidth) - 2 * BORDE;
  const abajo = arriba + (v?.height ?? innerHeight) - 2 * BORDE;

  const recorrido = m.scrollTop;
  m.style.width = m.style.maxHeight = '';
  const natural = m.offsetWidth;
  const lado = derecha - r.right - aire;
  const alLado = lado >= Math.min(minimo, natural);
  const ancho = Math.min(natural, alLado ? lado : derecha - izquierda);
  if (ancho < natural) m.style.width = `${ancho}px`;
  m.style.left = `${entre(izquierda, alLado ? r.right + aire : r.left, derecha - ancho)}px`;

  // No siempre se sabe cuánto tapa el teclado del teléfono: al escribir se prefiere subir.
  const haciaArriba = deTexto && matchMedia('(pointer: coarse)').matches;
  const tope = Math.min(alto, abajo - arriba);
  let maximo = tope;
  let sube;
  if (alLado) {
    sube = haciaArriba && r.bottom + 4 - arriba >= 180;
    if (sube) maximo = Math.min(tope, r.bottom + 4 - arriba);
  } else {
    const encima = r.top - aire - arriba;
    const debajo = abajo - r.bottom - aire;
    sube = encima > debajo ? debajo < Math.min(tope, m.offsetHeight) || haciaArriba : haciaArriba && encima >= 180;
    maximo = Math.min(tope, Math.max(132, sube ? encima : debajo));
  }
  m.style.maxHeight = `${maximo}px`;
  const h = m.offsetHeight;
  const y = alLado ? (sube ? r.bottom + 4 - h : r.top - 4) : (sube ? r.top - aire - h : r.bottom + aire);
  m.style.top = `${entre(arriba, y, abajo - h)}px`;
  m.scrollTop = recorrido;
}

// Junto a un botón u otro elemento. Si la pantalla se redibuja y ya no está, queda donde estaba.
function junto(el) {
  let ultimo = el.getBoundingClientRect();
  return () => {
    if (el.isConnected) ultimo = el.getBoundingClientRect();
    return ultimo;
  };
}

// Junto a un punto tocado dentro de un elemento.
function juntoAlPunto(el, x, y) {
  const lugar = junto(el);
  const [dx, dy] = [x - lugar().left, y - lugar().top];
  return () => new DOMRect(lugar().left + dx, lugar().top + dy, 0, 0);
}

// Junto al cursor del texto: se mide una vez en una copia con el mismo aspecto.
function juntoAlCursor() {
  const estilo = getComputedStyle(campo);
  const copia = crear('div', { ariaHidden: 'true' });
  for (const p of ['font', 'letterSpacing', 'lineHeight', 'padding', 'border', 'boxSizing', 'tabSize']) copia.style[p] = estilo[p];
  Object.assign(copia.style, {
    position: 'absolute', visibility: 'hidden', whiteSpace: 'pre-wrap', overflowWrap: 'break-word',
    left: `${campo.offsetLeft}px`, top: `${campo.offsetTop}px`, width: `${campo.offsetWidth}px`,
  });
  const marca = crear('span', { textContent: '\u200b' });
  copia.append(campo.value.slice(0, campo.selectionStart), marca);
  campo.after(copia);
  const r = marca.getBoundingClientRect();
  copia.remove();
  const inicio = campo.getBoundingClientRect();
  return () => {
    const ahora = campo.getBoundingClientRect();
    return new DOMRect(r.left + ahora.left - inicio.left, r.top + ahora.top - inicio.top, 0, r.height);
  };
}

// Menú que acompaña a lo que se escribe, sin quitarle el cursor al texto.
function abrirAlEscribir(m, minimo) {
  if (!estaAbierto(m)) m.showPopover();
  anclar(m, juntoAlCursor(), { minimo, alto: 340, deTexto: true });
}
const cerrarAlEscribir = (m) => { if (estaAbierto(m)) m.hidePopover(); };

let porUbicar = 0;
function reubicar(e) {
  if (!anclados.size || porUbicar || anclados.has(e.target)) return; // se recorre el propio menú
  porUbicar = requestAnimationFrame(() => {
    porUbicar = 0;
    for (const m of anclados.keys()) if (estaAbierto(m)) ubicar(m); else anclados.delete(m);
  });
}
addEventListener('scroll', reubicar, { passive: true, capture: true });
addEventListener('resize', reubicar);
window.visualViewport?.addEventListener('resize', reubicar);
window.visualViewport?.addEventListener('scroll', reubicar);
