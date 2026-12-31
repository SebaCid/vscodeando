'use strict';

// En el teléfono, deslizar el dedo a la derecha desde cualquier parte abre el
// menú, que sigue al dedo; deslizar a la izquierda lo cierra. Usa menu.js.

const DURACION = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 200;
let gesto = null;

// Una tabla o un kanban ya corridos hacia el lado se deslizan ellos primero.
function sePuedeCorrer(el) {
  for (let e = el; e && e !== document.body; e = e.parentElement) if (e.scrollLeft > 0) return true;
  return false;
}

document.addEventListener('touchstart', (e) => {
  if (gesto) return acabarGesto(gesto.abierto); // un segundo dedo lo cancela
  if (!enTelefono.matches || e.touches.length > 1 || document.querySelector('dialog[open], :popover-open')) return;
  const abierto = document.body.classList.contains('menu-abierto');
  if (!abierto && (!e.target.closest?.('main, .barra') || e.target.closest('.lienzo') || sePuedeCorrer(e.target))) return;
  const { clientX: x, clientY: y } = e.touches[0];
  gesto = { objetivo: e.target, abierto, x, y, dx: 0, inicio: e.timeStamp, activo: false };
  // En e.target, porque la nota puede repintarse mientras se desliza.
  e.target.addEventListener('touchmove', moverGesto, { passive: false });
  e.target.addEventListener('touchend', soltarGesto);
  e.target.addEventListener('touchcancel', cancelarGesto);
}, { passive: true });

function moverGesto(e) {
  const dx = e.touches[0].clientX - gesto.x;
  const dy = e.touches[0].clientY - gesto.y;
  if (!gesto.activo) {
    if (Math.hypot(dx, dy) < 10) return;
    // Hacia abajo se recorre la nota; tras mantener presionado se selecciona texto o se arrastra.
    const lado = gesto.abierto ? -dx : dx;
    if (lado < Math.abs(dy) * 1.5 || e.timeStamp - gesto.inicio > 400) return olvidarGesto();
    gesto.activo = true;
    document.body.classList.remove('sin-menu');
    $('fondo-menu').hidden = false;
    gesto.ancho = $('menu').offsetWidth;
  }
  e.preventDefault();
  gesto.velocidad = (dx - gesto.dx) / Math.max(1, e.timeStamp - (gesto.ultimo ?? gesto.inicio)); // px por ms
  gesto.dx = dx;
  gesto.ultimo = e.timeStamp;
  ponerMenu(Math.min(0, Math.max(-gesto.ancho, (gesto.abierto ? 0 : -gesto.ancho) + dx)), gesto.ancho);
}

function ponerMenu(x, ancho) {
  $('menu').style.transform = `translateX(${x}px)`;
  $('fondo-menu').style.opacity = 1 + x / ancho;
}

function soltarGesto(e) {
  if (!gesto.activo) return olvidarGesto();
  e.preventDefault(); // no cuenta como toque
  const { dx, ancho, abierto, velocidad } = gesto;
  const rapido = Math.abs(velocidad) > 0.3 && e.timeStamp - gesto.ultimo < 80;
  const visible = (abierto ? ancho : 0) + dx;
  acabarGesto(rapido ? velocidad > 0 : visible > ancho * (abierto ? 0.65 : 0.35));
}
function cancelarGesto() { acabarGesto(gesto.abierto); }

function olvidarGesto() {
  const { objetivo } = gesto;
  gesto = null;
  objetivo.removeEventListener('touchmove', moverGesto);
  objetivo.removeEventListener('touchend', soltarGesto);
  objetivo.removeEventListener('touchcancel', cancelarGesto);
}

function acabarGesto(abrir) {
  const { activo, ancho } = gesto;
  olvidarGesto();
  if (!activo) return;
  document.body.classList.add('menu-animado');
  ponerMenu(abrir ? 0 : -ancho, ancho);
  setTimeout(() => {
    document.body.classList.remove('menu-animado');
    $('menu').style.transform = $('fondo-menu').style.opacity = '';
    const estaba = document.body.classList.contains('menu-abierto');
    document.body.classList.toggle('menu-abierto', abrir);
    aplicarMenu();
    // Al abrir se guarda el teclado; si no llegó a abrirse, se sigue escribiendo igual.
    if (abrir && !estaba) $('arbol').querySelector('button').focus({ preventScroll: true });
  }, DURACION);
}
