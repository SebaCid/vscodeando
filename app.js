'use strict';

const $ = (id) => document.getElementById(id);
const almacen = Notas.crearAlmacen(localStorage);

let datos = { areas: [], notas: [] };
let areaActiva = null; // null = todas; '' = sin clasificar
let notaAbierta = null; // null = nota nueva
let inicial = ''; // contenido del editor al abrirlo

function crear(etiqueta, props = {}, ...hijos) {
  const el = Object.assign(document.createElement(etiqueta), props);
  el.append(...hijos);
  return el;
}

function mostrarError(id, mensaje) {
  $(id).textContent = mensaje;
  $(id).hidden = !mensaje;
}

// Ejecuta un cambio y muestra el motivo si no se pudo guardar.
function intentar(idError, accion) {
  try {
    accion();
    mostrarError(idError, '');
    return true;
  } catch (e) {
    mostrarError(idError, e.name === 'QuotaExceededError'
      ? 'No queda espacio en este navegador. El cambio no se guardó.' : e.message);
    return false;
  }
}

const buscarArea = (id) => [Notas.SIN_AREA, ...datos.areas].find((a) => a.id === id);
const contar = (id) => datos.notas.filter((n) => n.areaId === id).length;
const fecha = (ms) => new Date(ms).toLocaleDateString('es', { day: 'numeric', month: 'short', year: 'numeric' });
const plural = (n) => (n === 1 ? '1 nota' : `${n} notas`);

function pintar() {
  try {
    datos = almacen.leer();
  } catch {
    mostrarError('error', 'No se pudieron leer las notas guardadas en este navegador. No se ha borrado ni cambiado nada.');
    $('nueva').disabled = $('editar-areas').disabled = true;
    return;
  }
  if (!buscarArea(areaActiva) || (areaActiva === '' && !contar(''))) areaActiva = null;
  pintarAreas();
  pintarNotas();
}

function pintarAreas() {
  const boton = (id, nombre, color, cantidad) => {
    const b = crear('button', { type: 'button', className: 'area' },
      crear('span', { className: 'punto' }), crear('span', { className: 'nombre', textContent: nombre }),
      crear('span', { className: 'cantidad', textContent: cantidad }));
    if (color !== undefined) b.dataset.color = color;
    b.setAttribute('aria-pressed', areaActiva === id);
    b.onclick = () => {
      areaActiva = id;
      for (const otro of $('areas').querySelectorAll('button')) otro.setAttribute('aria-pressed', otro === b);
      pintarNotas();
    };
    return crear('li', {}, b);
  };
  $('areas').replaceChildren(
    boton(null, 'Todas', undefined, datos.notas.length),
    ...datos.areas.map((a) => boton(a.id, a.nombre, a.color, contar(a.id))),
    ...(contar('') ? [boton('', Notas.SIN_AREA.nombre, undefined, contar(''))] : []));
}

function pintarNotas() {
  const consulta = $('buscador').value.trim();
  const area = buscarArea(areaActiva);
  const encontradas = Notas.buscarNotas(datos, { consulta, areaId: areaActiva });

  $('resumen').textContent = encontradas.length
    ? plural(encontradas.length) + (area ? ` en ${area.nombre}` : '') + (consulta ? ` con «${consulta}»` : '') : '';

  $('notas').replaceChildren(...encontradas.map((n) => {
    const suArea = buscarArea(n.areaId);
    const b = crear('button', { type: 'button', className: 'nota' },
      crear('span', { className: 'nota-titulo', textContent: n.titulo || n.texto.split('\n')[0] }),
      crear('span', { className: 'nota-texto', textContent: n.titulo ? n.texto : n.texto.split('\n').slice(1).join('\n') }),
      crear('span', { className: 'nota-pie' },
        crear('span', { className: 'etiqueta', textContent: suArea.nombre }),
        crear('span', { textContent: fecha(n.editada) })));
    if (suArea.color !== undefined) b.dataset.color = suArea.color;
    b.onclick = () => abrirEditor(n);
    return crear('li', {}, b);
  }));

  $('vacio').hidden = encontradas.length > 0;
  if (encontradas.length) return;
  const enOtras = consulta && area ? Notas.buscarNotas(datos, { consulta }).length : 0;
  const [texto, accion, alPulsar] = consulta
    ? [`No hay notas con «${consulta}»${area ? ` en ${area.nombre}` : ''}.`,
      enOtras ? `Ver ${plural(enOtras)} en todas las áreas` : 'Limpiar búsqueda',
      () => { if (enOtras) areaActiva = null; else $('buscador').value = ''; pintar(); $('buscador').focus(); }]
    : [area ? `Todavía no tienes notas en ${area.nombre}.` : 'Todavía no tienes notas.',
      area ? 'Escribir la primera' : 'Escribir la primera nota', () => abrirEditor(null)];
  $('vacio-texto').textContent = texto;
  $('vacio-accion').textContent = accion;
  $('vacio-accion').onclick = alPulsar;
}

// --- Editor de notas ---

const contenidoEditor = () => JSON.stringify([$('nota-area').value, $('nota-titulo').value, $('nota-texto').value]);

function abrirEditor(nota) {
  notaAbierta = nota;
  $('editor-titulo').textContent = nota ? 'Editar nota' : 'Nueva nota';
  $('nota-area').replaceChildren(
    ...[Notas.SIN_AREA, ...datos.areas].map((a) => crear('option', { value: a.id, textContent: a.nombre })));
  $('nota-area').value = nota ? nota.areaId : areaActiva ?? '';
  $('nota-titulo').value = nota ? nota.titulo : '';
  $('nota-texto').value = nota ? nota.texto : '';
  $('borrar').hidden = !nota;
  mostrarError('editor-error', '');
  inicial = contenidoEditor();
  $('editor').showModal();
  (nota ? $('nota-texto') : $('nota-titulo')).focus();
}

function cerrarEditor() {
  if (contenidoEditor() === inicial || confirm('¿Descartar los cambios de esta nota?')) $('editor').close();
}

$('nueva').onclick = () => abrirEditor(null);
$('cancelar').onclick = cerrarEditor;
// Escape: se intercepta la tecla porque el evento «cancel» no siempre se puede detener.
$('editor').addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { e.preventDefault(); cerrarEditor(); }
});
$('editor').addEventListener('cancel', (e) => { e.preventDefault(); cerrarEditor(); });

$('form-nota').onsubmit = (e) => {
  e.preventDefault();
  const areaId = $('nota-area').value;
  const guardada = intentar('editor-error', () => almacen.guardarNota({
    id: notaAbierta?.id, areaId, titulo: $('nota-titulo').value, texto: $('nota-texto').value,
  }));
  if (!guardada) return;
  $('editor').close();
  // Que la nota recién guardada quede a la vista.
  if (areaActiva !== null && areaActiva !== areaId) areaActiva = areaId;
  if (!notaAbierta) $('buscador').value = '';
  pintar();
};

$('borrar').onclick = () => {
  if (!confirm('¿Borrar esta nota? No se puede recuperar.')) return;
  if (intentar('editor-error', () => almacen.borrarNota(notaAbierta.id))) {
    $('editor').close();
    pintar();
  }
};

// --- Editor de áreas ---

function pintarListaAreas() {
  $('lista-areas').replaceChildren(...datos.areas.map((a) => {
    const nombre = crear('input', { value: a.nombre, maxLength: 40, autocomplete: 'off' });
    nombre.setAttribute('aria-label', `Nombre del área ${a.nombre}`);
    nombre.onchange = () => {
      if (intentar('areas-error', () => almacen.renombrarArea(a.id, nombre.value))) pintar();
      else nombre.value = a.nombre;
    };
    const quitar = crear('button', { type: 'button', textContent: 'Quitar' });
    quitar.setAttribute('aria-label', `Quitar el área ${a.nombre}`);
    quitar.disabled = datos.areas.length === 1 || contar(a.id) > 0;
    quitar.onclick = () => {
      intentar('areas-error', () => almacen.quitarArea(a.id));
      pintar();
      pintarListaAreas();
      $('area-nueva').focus();
    };
    const fila = crear('li', {}, crear('span', { className: 'punto' }), nombre, quitar);
    fila.dataset.color = a.color;
    return fila;
  }));
}

$('editar-areas').onclick = () => {
  mostrarError('areas-error', '');
  pintarListaAreas();
  $('dialogo-areas').showModal();
};
$('cerrar-areas').onclick = () => $('dialogo-areas').close();
$('form-area').onsubmit = (e) => {
  e.preventDefault();
  if (!intentar('areas-error', () => almacen.agregarArea($('area-nueva').value))) return;
  $('area-nueva').value = '';
  pintar();
  pintarListaAreas();
};

$('buscador').oninput = pintarNotas;
window.addEventListener('storage', pintar); // cambios hechos en otra pestaña

pintar();
