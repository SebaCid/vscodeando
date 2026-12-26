'use strict';

// Botón o gesto «atrás»: vuelve a lo que se veía antes en vez de salir de la app.
// Cada vista distinta es una entrada del historial del navegador. Un menú o un
// diálogo abierto ocupa otra, así «atrás» solo lo cierra. Los que aparecen al
// escribir no cuentan.

let paso = { n: 0, vista: '', capa: false }; // la entrada actual
const vistas = []; // vista de cada entrada, para saber cuál es la anterior
const alturas = []; // cuánto se había bajado en cada entrada
let porRegistrar = false;
let volviendo = false; // se pidió retroceder y aún no ocurre
let sinHistorial = false;
let ultimaNota = null; // vista con la última nota abierta
try { history.scrollRestoration = 'manual'; } catch { /* no disponible */ }

const leerVista = () => JSON.stringify({ camino, pantalla, carpetaActiva, baseActiva });
const capasAbiertas = () => [...document.querySelectorAll('dialog[open], :popover-open:not([popover="manual"])')];
const hayCapa = () => capasAbiertas().length > 0 || (enTelefono.matches && document.body.classList.contains('menu-abierto'));

function anotar(como, siguiente) {
  paso = siguiente;
  vistas[paso.n] = paso.vista;
  try {
    history[`${como}State`]({ ...paso, busqueda: $('buscador').value, buscandoDesde }, '');
  } catch {
    sinHistorial = true; // el navegador no lo permite aquí: queda el botón «Volver»
  }
}

// Se llama tras cada cambio en pantalla. Espera al final de la acción, que puede
// cerrar un menú y abrir otra vista a la vez.
function registrar() {
  if (porRegistrar) return;
  porRegistrar = true;
  queueMicrotask(() => {
    porRegistrar = false;
    const vista = leerVista();
    const capa = hayCapa();
    if (camino.length) ultimaNota = vista;
    if (volviendo || sinHistorial) return; // si está volviendo, se registra al llegar
    if (!vistas.length) return anotar('replace', { n: history.state?.n ?? 0, vista, capa });
    if (paso.capa || (vista === paso.vista && !capa)) return anotar('replace', { ...paso, vista, capa });
    if (!capa && vista === vistas[paso.n - 1]) { // «Cerrar» o «Volver»: es lo mismo que ir atrás
      volviendo = true;
      history.back();
      setTimeout(() => { volviendo = false; }, 1000); // por si no llegara a ocurrir
      return;
    }
    anotar('push', { n: paso.n + 1, vista, capa });
    vistas.length = paso.n + 1;
  });
}

function mostrarVista(vista) {
  if (!terminarEdicion()) return false;
  ({ camino, pantalla, carpetaActiva, baseActiva } = JSON.parse(vista));
  hechasAhora.clear();
  pintar();
  return true;
}

addEventListener('popstate', ({ state }) => {
  if (!state?.vista) return registrar();
  const antes = paso;
  paso = { n: state.n, vista: state.vista, capa: false };
  vistas[paso.n] = paso.vista;
  if (volviendo) { // ya se está viendo
    volviendo = false;
    return registrar();
  }
  if (hayCapa()) {
    for (const c of capasAbiertas()) {
      if (c.tagName === 'DIALOG') c.close(); else c.hidePopover();
    }
    cerrarMenu();
    if (state.vista === leerVista()) return registrar();
  }
  const vista = leerVista();
  if (state.vista !== vista) {
    $('buscador').value = state.busqueda ?? '';
    if (!mostrarVista(state.vista)) return anotar('push', { ...antes, n: paso.n + 1, capa: false });
    buscandoDesde = state.buscandoDesde ?? null;
  }
  // Una entrada repetida, o una nota que ya no existe: se sigue hasta algo distinto.
  if (leerVista() === vista && state.n < antes.n) return history.back();
  scrollTo(0, alturas[paso.n] ?? 0);
});

addEventListener('scroll', () => { if (!hayCapa()) alturas[paso.n] = scrollY; }, { passive: true });
for (const d of document.querySelectorAll('dialog')) new MutationObserver(registrar).observe(d, { attributeFilter: ['open'] });
for (const p of document.querySelectorAll('[popover]:not([popover="manual"])')) p.addEventListener('toggle', registrar);

// --- Botón «Volver» de Ajustes, por si el teléfono no avisa del gesto ---

function pintarVolver() {
  const id = ultimaNota && JSON.parse(ultimaNota).camino.at(-1);
  const nota = id && notaPorId(id);
  $('ajustes-volver').title = `Volver a ${nota ? `«${resumen(nota).titulo}»` : 'Hoy'}`;
  $('ajustes-volver').setAttribute('aria-label', $('ajustes-volver').title);
  $('ajustes-volver').onclick = () => {
    if (!nota) return irA({ pantalla: 'hoy' });
    mostrarVista(ultimaNota);
    scrollTo(0, 0);
  };
}
