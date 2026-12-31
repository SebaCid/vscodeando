'use strict';

// Mantener presionada una nota, carpeta o base abre sus opciones (opciones.js).
// Si después se mueve el dedo, se arrastra hasta una carpeta del menú. Con el mouse se usa el arrastre del navegador (menu.js).

const ESPERA_TOQUE = 450; // ms presionando antes de abrir las opciones
const TEMBLOR = 28; // px que puede moverse el dedo con las opciones abiertas sin arrastrar
const ESPERA_ABRIR = 700; // ms sobre una carpeta cerrada antes de abrirla
let arrastre = null;

function empezarArrastre(e) {
  const el = e.target.closest?.('[data-mover]');
  if (arrastre) return terminarArrastre(false); // un segundo dedo cancela
  if (!el || e.touches.length > 1) return;
  const { clientX: x, clientY: y } = e.touches[0];
  // El menú se repinta durante el arrastre: los eventos siguen llegando a
  // e.target aunque salga de la página, pero ya no al documento.
  arrastre = { el, objetivo: e.target, x, y, listo: false, activo: false, espera: setTimeout(presionar, ESPERA_TOQUE) };
  e.target.addEventListener('touchmove', seguirDedo, { passive: false });
  e.target.addEventListener('touchend', soltarDedo);
  e.target.addEventListener('touchcancel', cancelarDedo);
}

function presionar() {
  Object.assign(arrastre, { listo: true, x0: arrastre.x, y0: arrastre.y });
  navigator.vibrate?.(15);
  abrirOpciones(arrastre.el, arrastre.x, arrastre.y);
}

function levantar() {
  cerrarOpciones();
  const [tipo, id] = arrastre.el.dataset.mover.split(':');
  const base = tipo === 'nota' && datos.bases.find((b) => b.id === notaPorId(id)?.baseId);
  if (base) {
    arrastre.fijo = true;
    avisar(`Esta nota va en la carpeta de su base «${base.nombre}».`);
    return;
  }
  Object.assign(arrastre, { activo: true, desde: Date.now(), tipo, id });
  arrastre.fantasma = crear('div', { className: 'fantasma', textContent: arrastre.el.dataset.nombre });
  document.body.append(arrastre.fantasma);
  if (enTelefono.matches && !document.body.classList.contains('menu-abierto')) {
    arrastre.abrioMenu = true; // las carpetas están en el menú
    document.body.classList.add('menu-abierto');
    aplicarMenu();
  }
  arrastre.cuadro = requestAnimationFrame(desplazarMenu);
  apuntar();
}

function seguirDedo(e) {
  const { clientX: x, clientY: y } = e.touches[0];
  if (!arrastre.listo) {
    if (Math.hypot(x - arrastre.x, y - arrastre.y) > 10) terminarArrastre(false); // está desplazando la página
    return;
  }
  e.preventDefault();
  const distancia = Math.hypot(x - arrastre.x0, y - arrastre.y0);
  if (!arrastre.activo && !arrastre.fijo && distancia > TEMBLOR) levantar();
  if (!arrastre.activo) return;
  Object.assign(arrastre, { x, y });
  apuntar();
}

// Marca la carpeta que está bajo el dedo.
function apuntar() {
  const { x, y, fantasma } = arrastre;
  fantasma.style.transform = `translate(${Math.min(x + 12, innerWidth - fantasma.offsetWidth - 8)}px, ${y - 52}px)`;
  const debajo = document.elementFromPoint(x, y);
  const li = debajo?.closest('#arbol li[data-carpeta]');
  const destino = li ? li.dataset.carpeta : debajo?.closest('#arbol') ? '' : null;
  document.querySelector('.soltar')?.classList.remove('soltar');
  if (destino !== null) (li ? li.querySelector('.rama') : $('arbol')).classList.add('soltar');
  if (destino === arrastre.destino) return;
  arrastre.destino = destino;
  clearTimeout(arrastre.abrir);
  if (destino && !menu.abiertas.includes(destino)) {
    arrastre.abrir = setTimeout(() => {
      abrirCarpeta(destino);
      pintarMenu();
      apuntar();
    }, ESPERA_ABRIR);
  }
}

// Cerca del borde superior o inferior, el menú avanza solo.
function desplazarMenu() {
  const r = $('menu').getBoundingClientRect();
  const { x, y } = arrastre;
  const paso = x > r.right ? 0 : y < r.top + 60 ? -8 : y > Math.min(r.bottom, innerHeight) - 60 ? 8 : 0;
  if (paso) {
    const antes = $('menu').scrollTop;
    $('menu').scrollTop += paso;
    if ($('menu').scrollTop !== antes) apuntar();
  }
  arrastre.cuadro = requestAnimationFrame(desplazarMenu);
}

function soltarDedo(e) {
  if (arrastre.listo) e.preventDefault(); // no cuenta como toque
  terminarArrastre(true);
}
function cancelarDedo() { terminarArrastre(false); }

function terminarArrastre(mueve) {
  const { el, x, y, x0, y0, desde, objetivo, activo, tipo, id, destino, fantasma, abrioMenu, espera, abrir, cuadro } = arrastre;
  arrastre = null;
  clearTimeout(espera);
  clearTimeout(abrir);
  cancelAnimationFrame(cuadro);
  objetivo.removeEventListener('touchmove', seguirDedo);
  objetivo.removeEventListener('touchend', soltarDedo);
  objetivo.removeEventListener('touchcancel', cancelarDedo);
  if (!activo) return;
  fantasma.remove();
  document.querySelector('.soltar')?.classList.remove('soltar');
  // Un arrastre brevísimo que termina donde empezó fue un temblor. Si duró más, puede
  // haber ahí una carpeta del menú, que se abrió encima de la nota.
  if (Date.now() - desde < 500 && Math.hypot(x - x0, y - y0) <= TEMBLOR) {
    if (abrioMenu) cerrarMenu();
    abrirOpciones(el, x0, y0);
    return;
  }
  const bien = !mueve || destino === null || mover(tipo, id, destino || null);
  if (abrioMenu && bien) cerrarMenu();
}

document.addEventListener('touchstart', empezarArrastre, { passive: true });
// Al mantener presionado, el navegador abriría su menú o su propio arrastre.
document.addEventListener('contextmenu', (e) => { if (arrastre) e.preventDefault(); });
document.addEventListener('dragstart', (e) => { if (arrastre || $('menu-opciones').open) e.preventDefault(); }, true);
