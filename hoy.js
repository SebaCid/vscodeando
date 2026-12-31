'use strict';

// Tareas: la pantalla Hoy y las pendientes de cada carpeta. Usa app.js y vistas.js.

const hechasAhora = new Set(); // recién marcadas: siguen a la vista por si fue un error
const claveTarea = (id, original) => `${id}|${original}`;
const hoyIso = () => aIso(new Date());

function enDias(n) {
  const f = new Date();
  f.setDate(f.getDate() + n);
  return aIso(f);
}

// «sáb, 26 dic» o «sáb, 26/12», según el formato elegido.
const conDia = (f, largo, conAnio, formato = formatoFecha) =>
  `${f.toLocaleDateString('es', { weekday: largo })}, ${Fechas.mostrar(f, formato, conAnio)}`;

function fechaCercana(iso) {
  const cerca = { [enDias(-1)]: 'Ayer', [enDias(0)]: 'Hoy', [enDias(1)]: 'Mañana' };
  return cerca[iso] ?? conDia(aFecha(iso), 'short', iso.slice(0, 4) !== hoyIso().slice(0, 4));
}

const pendientesDeHoy = () => {
  const { atrasadas, hoy } = Tareas.agenda(Tareas.listar(datos).filter((t) => !t.hecha), hoyIso());
  return atrasadas.length + hoy.length;
};

function cambiarTarea(t, fn) {
  const ref = { notaId: t.nota.id, linea: t.linea, original: t.original };
  intentar('tareas-error', () => {
    const linea = almacen.cambiar((d) => fn(d, ref));
    hechasAhora.delete(claveTarea(t.nota.id, t.original));
    if (/^[^[]*\[[xX]\]/.test(linea)) hechasAhora.add(claveTarea(t.nota.id, linea));
  });
  pintar();
}

function filaTarea(t) {
  const clave = `${t.nota.id}:${t.linea}`;
  const casilla = crear('input', { type: 'checkbox', checked: t.hecha });
  casilla.setAttribute('aria-label', `Hecha: ${t.texto}`);
  casilla.dataset.clave = `c${clave}`;
  casilla.onchange = () => cambiarTarea(t, Tareas.alternar);
  const nota = resumen(t.nota).titulo;
  const lugar = t.nota.carpetaId ? Carpetas.nombreRuta(datos, t.nota.carpetaId) : '';
  const ir = boton('', () => abrirNota(t.nota.id), { clase: 'tarea-texto', clave: `t${clave}` });
  ir.append(crear('span', { textContent: t.texto }),
    crear('span', { className: 'suave', textContent: nota.includes(lugar) ? nota : `${nota} · ${lugar}` }));
  const cuando = boton(t.fecha ? fechaCercana(t.fecha) : 'Fecha', () => abrirMenuFecha(cuando, t), {
    clase: 'cuando', clave: `f${clave}`, etiqueta: t.fecha ? `Cambiar fecha, ${fechaCercana(t.fecha)}` : 'Poner fecha' });
  if (t.fecha && t.fecha < hoyIso() && !t.hecha) cuando.classList.add('atrasada');
  return crear('li', { className: t.hecha ? 'hecha' : '' }, casilla, ir, cuando);
}

function pintarTareas() {
  const enHoy = pantalla === 'hoy';
  const hoy = hoyIso();
  $('tareas-titulo').textContent = enHoy ? 'Hoy' : Carpetas.buscar(datos, carpetaActiva).nombre;
  $('tareas-dia').textContent = !enHoy ? ''
    : formatoFecha === 'corto' || formatoFecha === 'largo' ? conDia(new Date(), 'long', false, 'largo') : conDia(new Date(), 'long', true);

  // La fecha propuesta cambia al ir a otro lugar o al empezar otro día.
  const lugar = `${enHoy ? 'hoy' : carpetaActiva}|${hoy}`;
  if ($('form-tarea').dataset.lugar !== lugar) {
    $('form-tarea').dataset.lugar = lugar;
    $('tarea-fecha').value = enHoy ? hoy : '';
    mostrarError('tareas-error', '');
  }
  vestirFecha($('tarea-fecha'));
  pintarTurnos();
  $('campo-tarea-carpeta').hidden = !enHoy;
  if (enHoy) llenarCarpetas($('tarea-carpeta'), $('tarea-carpeta').value);

  const tareas = Tareas.listar(datos, enHoy ? null : carpetaActiva)
    .filter((t) => !t.hecha || hechasAhora.has(claveTarea(t.nota.id, t.original)));
  const lista = (titulo, suyas) => suyas.length > 0 && crear('section', {},
    crear('h3', { textContent: titulo }), crear('ul', { className: 'tareas' }, ...suyas.map(filaTarea)));
  if (!enHoy) {
    repintar($('lista-tareas'), lista('Tareas pendientes', tareas.sort(Tareas.porFecha)));
    return;
  }
  const { atrasadas, hoy: deHoy, proximas } = Tareas.agenda(tareas, hoy);
  let despues = null;
  if (proximas.length) {
    despues = crear('details', {}, crear('summary', { textContent: `Próximas (${proximas.length})` }),
      crear('ul', { className: 'tareas' }, ...proximas.map(filaTarea)));
    despues.dataset.clave = 'proximas';
    despues.firstChild.dataset.clave = 'proximas-titulo';
  }
  repintar($('lista-tareas'), lista('Atrasadas', atrasadas), lista('Para hoy', deHoy),
    !atrasadas.length && !deHoy.length && crear('p', { className: 'sin-notas', textContent: 'No tienes tareas para hoy.' }), despues);
}

$('form-tarea').onsubmit = (e) => {
  e.preventDefault();
  const tarea = {
    texto: $('tarea-texto').value,
    fecha: $('tarea-fecha').value,
    carpetaId: pantalla === 'hoy' ? $('tarea-carpeta').value || null : carpetaActiva,
  };
  if (!intentar('tareas-error', () => almacen.cambiar((d) => Tareas.agregar(d, tarea)))) return;
  $('tarea-texto').value = '';
  pintar();
  $('tarea-texto').focus();
  if (pantalla === 'hoy' && tarea.fecha !== hoyIso()) {
    avisar(tarea.fecha ? `Tarea guardada para ${fechaCercana(tarea.fecha).toLowerCase()}.` : 'Tarea guardada sin fecha, en su nota.');
  }
};

// --- Cambiar la fecha de una tarea ---

let tareaElegida = null;

function abrirMenuFecha(b, t) {
  tareaElegida = t;
  $('otra-fecha').value = t.fecha;
  vestirFecha($('otra-fecha'));
  $('quitar-fecha').hidden = !t.fecha;
  $('menu-fecha').showPopover();
  anclar($('menu-fecha'), junto(b));
  $('menu-fecha').querySelector('button').focus();
}

function ponerFecha(fecha) {
  $('menu-fecha').hidePopover();
  cambiarTarea(tareaElegida, (d, ref) => Tareas.posponer(d, ref, fecha));
}

for (const b of $('menu-fecha').querySelectorAll('[data-dias]')) {
  b.onclick = () => ponerFecha(enDias(b.dataset.dias === 'lunes' ? (8 - new Date().getDay()) % 7 || 7 : Number(b.dataset.dias)));
}
$('quitar-fecha').onclick = () => ponerFecha('');
$('form-fecha').onsubmit = (e) => {
  e.preventDefault();
  if ($('otra-fecha').value) ponerFecha($('otra-fecha').value);
};

// Al volver a la app otro día, Hoy se actualiza.
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && !camino.length && pantalla === 'hoy') pintar();
});
