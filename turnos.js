'use strict';

// Turnos de Pautas en pantalla: el resumen en Hoy y la marca en los calendarios
// (la lógica está en pauta.js). Se guardan solo en este navegador, aparte de las notas.

const CLAVE_PAUTA = 'segundo-cerebro-pauta';
let pauta = leerPauta();
let nocheVista = null; // día elegido en el calendario de turnos; null = hoy
let mesTurnos = null;

function leerPauta() {
  try {
    const guardada = JSON.parse(localStorage.getItem(CLAVE_PAUTA));
    return guardada && Pauta.revisar(guardada);
  } catch { return null; }
}

function ponerPauta(nueva) {
  if (nueva) localStorage.setItem(CLAVE_PAUTA, JSON.stringify(nueva));
  else localStorage.removeItem(CLAVE_PAUTA);
  pauta = nueva;
}

const esTurno = (iso) => Pauta.estado(pauta, iso) === 'turno';

// Agrega la marca de turno a un día de cualquier calendario.
function marcarTurno(celda, iso, b = celda) {
  if (!esTurno(iso)) return;
  celda.classList.add('con-turno');
  b.setAttribute('aria-label', `${b.getAttribute('aria-label') ?? b.textContent}, con turno`);
}

const cambiarPauta = (nueva, mensaje) => {
  const antes = pauta;
  if (!intentar('error', () => ponerPauta(nueva))) return;
  nocheVista = mesTurnos = null;
  pintar();
  avisar(mensaje, 'Deshacer', () => { intentar('error', () => ponerPauta(antes)); pintar(); });
};

function recibirPauta() {
  const codigo = /^#pauta=(.*)$/s.exec(location.hash)?.[1];
  if (codigo === undefined) return;
  // Se quita de la dirección para no repetirlo al recargar ni dejar nombres a la vista.
  try { history.replaceState(history.state, '', location.pathname + location.search); } catch { /* no disponible */ }
  let nueva;
  if (!intentar('error', () => { nueva = Pauta.leer(codigo); })) return;
  irA({ pantalla: 'hoy' });
  if (camino.length) return; // no se pudo salir de la nota que se editaba
  cambiarPauta(Pauta.combinar(pauta, nueva), `Turnos recibidos: ${nueva.noches.length === 1 ? '1 noche' : `${nueva.noches.length} noches`}, hasta el ${fecha(aFecha(nueva.hasta))}.`);
}

function abrirNotaTurno(n) {
  let nota;
  // Va al área de trabajo si existe; si no, queda sin carpeta.
  const area = datos.carpetas.find((c) => c.padreId === null && !c.archivada && /^trabajo/i.test(c.nombre));
  if (!intentar('error', () => { nota = almacen.cambiar((d) => Pauta.guardar(d, n, area?.id ?? null)); })) return;
  datos = almacen.leer();
  abrirNota(nota.id);
}

function resumenTurno(hoy) {
  const deHoy = Pauta.noche(pauta, hoy);
  if (deHoy) return `Hoy tienes turno${deHoy.nombre ? ` · ${deHoy.nombre}` : ''}`;
  if (Pauta.estado(pauta, hoy) === 'desconocido') return 'Actualiza tus turnos desde Pautas';
  const sigue = Pauta.proxima(pauta, hoy);
  return `Hoy libre${sigue ? ` · Próximo turno: ${fechaCercana(sigue.dia).toLowerCase()}` : ''}`;
}

function detalleTurno(dia) {
  const n = Pauta.noche(pauta, dia);
  const titulo = crear('h3', { textContent: fechaCercana(dia) });
  if (!n) {
    return [titulo, crear('p', { className: 'suave', textContent: Pauta.estado(pauta, dia) === 'libre'
      ? 'Noche libre.' : 'Sin datos de este día. Envíalos otra vez desde Pautas.' })];
  }
  return [titulo,
    n.nombre && crear('p', { className: 'suave', textContent: n.nombre }),
    crear('dl', { className: 'puestos' }, ...n.puestos.map(([puesto, quienes]) =>
      crear('div', {}, crear('dt', { textContent: puesto }), crear('dd', { textContent: quienes })))),
    boton(Pauta.notaDe(datos, dia) ? 'Abrir la nota de esta noche' : 'Guardar como nota', () => abrirNotaTurno(n), { clave: 'turno-nota' }),
  ].filter(Boolean);
}

function pintarTurnos() {
  $('turnos').hidden = pantalla !== 'hoy' || !pauta;
  if ($('turnos').hidden) return;
  const hoy = hoyIso();
  const elegida = nocheVista ?? hoy;
  const mes = mesTurnos ?? elegida.slice(0, 7);
  const primero = aFecha(mes);
  const cuantos = new Date(primero.getFullYear(), primero.getMonth() + 1, 0).getDate();
  const ir = (salto) => () => {
    mesTurnos = aIso(new Date(primero.getFullYear(), primero.getMonth() + salto, 1)).slice(0, 7);
    pintarTurnos();
  };
  const dias = Array.from({ length: cuantos }, (_, i) => {
    const iso = `${mes}-${String(i + 1).padStart(2, '0')}`;
    const b = boton(i + 1, () => { nocheVista = iso; pintarTurnos(); }, {
      clave: iso, etiqueta: aFecha(iso).toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long' }) });
    if (i === 0) b.style.gridColumnStart = (primero.getDay() + 6) % 7 + 1; // la semana parte el lunes
    marcarTurno(b, iso);
    if (iso === hoy) b.setAttribute('aria-current', 'date');
    b.setAttribute('aria-pressed', iso === elegida);
    return b;
  });
  const resumenEl = crear('summary', { textContent: `🌙 ${resumenTurno(hoy)}` });
  resumenEl.dataset.clave = 'turnos-titulo';
  const caja = crear('details', {}, resumenEl,
    ...detalleTurno(elegida),
    crear('div', { className: 'mes' }, crear('h3', { textContent: nombreMes(mes, true) }),
      boton('‹', ir(-1), { etiqueta: 'Mes anterior', clave: 'turnos-antes' }),
      boton('›', ir(1), { etiqueta: 'Mes siguiente', clave: 'turnos-despues' })),
    crear('div', { className: 'dias-turno' },
      ...['lu', 'ma', 'mi', 'ju', 'vi', 'sá', 'do'].map((d) => crear('span', { textContent: d, ariaHidden: 'true' })), ...dias),
    crear('p', { className: 'suave', textContent: 'Los días marcados son noches de turno.' }));
  caja.dataset.clave = 'turnos';
  repintar($('turnos'), caja);
}

function pintarAjustesTurnos() {
  $('pautas-estado').textContent = pauta ? `Tienes turnos hasta el ${fecha(aFecha(pauta.hasta))}.` : 'Aún no has recibido turnos.';
  $('pautas-abrir').hidden = !pauta?.origen;
  if (pauta?.origen) $('pautas-abrir').href = pauta.origen;
  $('pautas-quitar').hidden = !pauta;
}
$('pautas-quitar').onclick = () => cambiarPauta(null, 'Se quitaron los turnos. Tus notas siguen igual.');

addEventListener('hashchange', recibirPauta);
addEventListener('storage', (e) => { if (e.key === CLAVE_PAUTA) { pauta = leerPauta(); pintar(); } });
document.addEventListener('DOMContentLoaded', recibirPauta); // después de la primera pintada de app.js
