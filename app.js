'use strict';

const $ = (id) => document.getElementById(id);
const almacen = Notas.crearAlmacen(localStorage);

let datos = { areas: [], notas: [], bases: [] };
let areaActiva = null; // null = todas; '' = sin clasificar
let baseActiva = null; // base abierta; si hay una, manda sobre areaActiva
let valoresEditor = {}; // propiedades de la nota que se está editando
let notaAbierta = null; // null = nota nueva
let camino = []; // ids de las notas abiertas al seguir enlaces; la última es la visible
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
    $('nueva').disabled = $('editar-areas').disabled = $('nueva-base').disabled = true;
    return;
  }
  if (!buscarArea(areaActiva) || (areaActiva === '' && !contar(''))) areaActiva = null;
  if (!datos.bases.some((b) => b.id === baseActiva)) baseActiva = null;
  $('titulos').replaceChildren(...datos.notas.filter((n) => n.titulo).map((n) => crear('option', { value: n.titulo })));
  pintarAreas();
  pintarContenido();
  if ($('lector').open) pintarLector();
}

function pintarContenido() {
  $('zona-notas').hidden = baseActiva !== null;
  $('zona-base').hidden = baseActiva === null;
  if (baseActiva === null) pintarNotas();
  else pintarBase();
}

function pintarAreas() {
  const fila = (tipo, id, nombre, color, cantidad) => {
    const b = crear('button', { type: 'button', className: 'area' },
      crear('span', { className: 'punto' }), crear('span', { className: 'nombre', textContent: nombre }),
      crear('span', { className: 'cantidad', textContent: cantidad }));
    if (color !== undefined) b.dataset.color = color;
    b.dataset.clave = tipo + id;
    b.setAttribute('aria-pressed', tipo === 'base' ? baseActiva === id : baseActiva === null && areaActiva === id);
    b.onclick = () => {
      baseActiva = tipo === 'base' ? id : null;
      if (tipo === 'area') areaActiva = id;
      pintar();
    };
    return crear('li', {}, b);
  };
  repintar($('areas'),
    fila('area', null, 'Todas', undefined, datos.notas.length),
    ...datos.areas.map((a) => fila('area', a.id, a.nombre, a.color, contar(a.id))),
    contar('') && fila('area', '', Notas.SIN_AREA.nombre, undefined, contar('')));
  repintar($('bases'), ...datos.bases.map((b) =>
    fila('base', b.id, b.nombre, buscarArea(b.areaId)?.color, datos.notas.filter((n) => n.baseId === b.id).length)));
}

// Título y texto sin marcas de Markdown. Se recuerda para no repetirlo en cada búsqueda.
const resumenes = new WeakMap();
function resumen(nota) {
  if (!resumenes.has(nota)) {
    const r = Markdown.resumir(nota.texto);
    const [primera, ...resto] = r.texto.split('\n');
    resumenes.set(nota, nota.titulo ? { ...r, titulo: nota.titulo } : { ...r, titulo: primera || 'Sin título', texto: resto.join('\n') });
  }
  return resumenes.get(nota);
}

function pintarNotas() {
  const consulta = $('buscador').value.trim();
  const area = buscarArea(areaActiva);
  const encontradas = Notas.buscarNotas(datos, { consulta, areaId: areaActiva });

  $('resumen').textContent = encontradas.length
    ? plural(encontradas.length) + (area ? ` en ${area.nombre}` : '') + (consulta ? ` con «${consulta}»` : '') : '';

  $('notas').replaceChildren(...encontradas.map((n) => {
    const suArea = buscarArea(n.areaId);
    const { titulo, texto, tareas } = resumen(n);
    const b = crear('button', { type: 'button', className: 'nota' },
      crear('span', { className: 'nota-titulo', textContent: titulo }),
      crear('span', { className: 'nota-texto', textContent: texto }),
      crear('span', { className: 'nota-pie' },
        crear('span', { className: 'etiqueta', textContent: suArea.nombre }),
        ...(tareas.total ? [crear('span', { textContent: `${tareas.hechas}/${tareas.total} tareas` })] : []),
        crear('span', { textContent: fecha(n.editada) })));
    if (suArea.color !== undefined) b.dataset.color = suArea.color;
    b.onclick = () => abrirNota(n.id);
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

// --- Lectura de una nota y enlaces ---

function abrirNota(id, seccion = '') {
  if (camino.at(-1) !== id) camino.push(id);
  if (!$('lector').open) $('lector').showModal();
  mostrarError('lector-error', '');
  pintarLector();
  const encabezado = seccion && [...$('lector-texto').querySelectorAll('h1,h2,h3,h4,h5,h6')]
    .find((h) => h.textContent.trim().toLowerCase() === seccion.toLowerCase());
  if (encabezado) encabezado.scrollIntoView();
  else {
    $('lector').scrollTop = 0;
    $('lector-titulo').focus({ preventScroll: true });
  }
}

function pintarLector() {
  camino = camino.filter((id) => datos.notas.some((n) => n.id === id));
  const nota = datos.notas.find((n) => n.id === camino.at(-1));
  if (!nota) return cerrarLector();
  const area = buscarArea(nota.areaId);
  $('lector-volver').hidden = camino.length < 2;
  $('lector-area').textContent = area.nombre;
  if (area.color === undefined) delete $('lector-area').dataset.color;
  else $('lector-area').dataset.color = area.color;
  $('lector-titulo').textContent = nota.titulo || 'Sin título';
  $('lector-propiedades').replaceChildren(...leerPropiedades(nota));
  // Markdown.aHtml escapa el HTML que venga dentro de la nota.
  $('lector-texto').innerHTML = Markdown.aHtml(nota.texto, (d) => !!Notas.resolverEnlace(datos, d, nota.id).nota);

  const vuelta = Notas.enlacesDeVuelta(datos, nota.id);
  $('vuelta').hidden = !vuelta.length;
  $('lista-vuelta').replaceChildren(...vuelta.map(({ nota: otra, linea }) => {
    const b = crear('button', { type: 'button' },
      crear('span', { className: 'nota-titulo', textContent: resumen(otra).titulo }),
      crear('span', { className: 'nota-texto', textContent: Markdown.resumir(linea).texto }));
    b.onclick = () => abrirNota(otra.id);
    return crear('li', {}, b);
  }));
}

function cerrarLector() {
  camino = [];
  $('lector').close();
}

$('lector-texto').onclick = (e) => {
  const enlace = e.target.closest('.enlace-nota, .hashtag');
  if (enlace) {
    e.preventDefault();
    if (enlace.dataset.etiqueta) {
      cerrarLector();
      areaActiva = baseActiva = null;
      $('buscador').value = enlace.dataset.etiqueta;
      pintar();
      return;
    }
    const actual = datos.notas.find((n) => n.id === camino.at(-1));
    const { titulo, seccion, nota } = Notas.resolverEnlace(datos, enlace.dataset.destino, actual.id);
    if (nota) abrirNota(nota.id, seccion);
    else abrirEditor(null, { titulo, areaId: actual.areaId, baseId: '' });
  } else if (e.target.matches('[data-linea]')) {
    const { linea } = e.target.dataset;
    intentar('lector-error', () => almacen.alternarTarea(camino.at(-1), Number(linea)));
    pintar();
    $('lector-texto').querySelector(`[data-linea="${linea}"]`)?.focus();
  }
};
$('lector-volver').onclick = () => { camino.pop(); abrirNota(camino.at(-1)); };
$('lector-editar').onclick = () => abrirEditor(datos.notas.find((n) => n.id === camino.at(-1)));
$('lector-cerrar').onclick = cerrarLector;
$('lector').addEventListener('close', () => { camino = []; });

// --- Editor de notas ---

const contenidoEditor = () => JSON.stringify([$('nota-area').value, $('nota-base').value, valoresEditor, $('nota-titulo').value, $('nota-texto').value]);

// Se abre encima del lector, así que al cerrarlo se vuelve a la nota que se leía.
function abrirEditor(nota, { titulo = '', areaId = areaActiva ?? '', baseId = baseActiva ?? '', valores = {} } = {}) {
  notaAbierta = nota;
  $('editor-titulo').textContent = nota ? 'Editar nota' : 'Nueva nota';
  $('nota-area').replaceChildren(
    ...[Notas.SIN_AREA, ...datos.areas].map((a) => crear('option', { value: a.id, textContent: a.nombre })));
  $('nota-area').value = nota ? nota.areaId : areaId;
  $('nota-base').replaceChildren(crear('option', { value: '', textContent: 'Ninguna' }),
    ...datos.bases.map((b) => crear('option', { value: b.id, textContent: b.nombre })));
  $('nota-base').value = nota ? nota.baseId ?? '' : baseId;
  $('nota-base').parentElement.hidden = !datos.bases.length;
  valoresEditor = { ...nota?.valores, ...valores };
  pintarCamposBase();
  $('nota-titulo').value = nota ? nota.titulo : titulo;
  $('nota-texto').value = nota ? nota.texto : '';
  $('borrar').hidden = !nota;
  mostrarError('editor-error', '');
  inicial = contenidoEditor();
  cerrarSugerencias();
  $('editor').showModal();
  (nota || titulo ? $('nota-texto') : $('nota-titulo')).focus();
}

// Una nota de una base usa el área de la base.
function pintarCamposBase() {
  const base = datos.bases.find((b) => b.id === $('nota-base').value);
  $('nota-area').disabled = !!base;
  if (base) $('nota-area').value = base.areaId;
  $('nota-propiedades').replaceChildren(...(base ? camposPropiedades(base, valoresEditor) : []));
}
$('nota-base').onchange = pintarCamposBase;

function cerrarEditor() {
  if (contenidoEditor() === inicial || confirm('¿Descartar los cambios de esta nota?')) $('editor').close();
}

$('nueva').onclick = () => nuevaNota();
$('cancelar').onclick = cerrarEditor;
// Escape: se intercepta la tecla porque el evento «cancel» no siempre se puede detener.
$('editor').addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { e.preventDefault(); cerrarEditor(); }
});
$('editor').addEventListener('cancel', (e) => { e.preventDefault(); cerrarEditor(); });

$('form-nota').onsubmit = (e) => {
  e.preventDefault();
  const areaId = $('nota-area').value;
  const baseId = $('nota-base').value;
  const propiedades = datos.bases.find((b) => b.id === baseId)?.propiedades ?? [];
  let nota;
  const guardada = intentar('editor-error', () => { nota = almacen.guardarNota({
    id: notaAbierta?.id, areaId, titulo: $('nota-titulo').value, texto: $('nota-texto').value,
    baseId, valores: Object.fromEntries(propiedades.map((p) => [p.id, valoresEditor[p.id] ?? ''])),
  }); });
  if (!guardada) return;
  $('editor').close();
  // Que la nota recién guardada quede a la vista.
  if (baseActiva !== null) {
    if (baseActiva !== baseId && !$('lector').open) {
      baseActiva = baseId || null;
      areaActiva = null;
    }
  } else if (areaActiva !== null && areaActiva !== areaId) areaActiva = areaId;
  if (!notaAbierta) $('buscador').value = '';
  pintar();
  if ($('lector').open) abrirNota(nota.id);
};

$('borrar').onclick = () => {
  if (!confirm('¿Borrar esta nota? No se puede recuperar.')) return;
  if (intentar('editor-error', () => almacen.borrarNota(notaAbierta.id))) {
    $('editor').close();
    pintar();
  }
};

// --- Escritura en Markdown ---

const campo = $('nota-texto');
let elegida = 0; // sugerencia marcada

// Reemplaza un tramo del texto. execCommand conserva la opción de deshacer.
function escribir(desde, hasta, texto) {
  campo.focus();
  campo.setSelectionRange(desde, hasta);
  if (!document.execCommand(texto ? 'insertText' : 'delete', false, texto)) {
    campo.setRangeText(texto, desde, hasta, 'end');
    campo.dispatchEvent(new Event('input'));
  }
}

const enlaceEnCurso = () => /\[\[([^\[\]\n|#]*)$/.exec(campo.value.slice(0, campo.selectionStart));

function cerrarSugerencias() {
  $('sugerencias').hidden = true;
  campo.removeAttribute('aria-activedescendant');
}

function marcarSugerencia(i) {
  const opciones = [...$('sugerencias').children];
  elegida = (i + opciones.length) % opciones.length;
  opciones.forEach((o, n) => o.setAttribute('aria-selected', n === elegida));
  campo.setAttribute('aria-activedescendant', opciones[elegida].id);
}

function sugerir() {
  const m = campo.selectionStart === campo.selectionEnd && enlaceEnCurso();
  if (!m) return cerrarSugerencias();
  const consulta = m[1].trim();
  const titulos = Notas.sugerirTitulos(datos, consulta, notaAbierta?.id);
  const opciones = titulos.map((t) => [t, t]);
  if (consulta && !Notas.resolverEnlace(datos, consulta).nota) opciones.push([consulta, `Enlazar «${consulta}» y crearla después`]);
  if (!opciones.length) return cerrarSugerencias();
  $('sugerencias').replaceChildren(...opciones.map(([titulo, texto], i) => {
    const li = crear('li', { id: `sugerencia-${i}`, textContent: texto });
    li.setAttribute('role', 'option');
    li.dataset.titulo = titulo;
    li.onpointerdown = (e) => e.preventDefault(); // no cierra el teclado del teléfono
    li.onclick = () => elegirSugerencia(i);
    return li;
  }));
  $('sugerencias').hidden = false;
  marcarSugerencia(0);
}

function elegirSugerencia(i) {
  const { titulo } = $('sugerencias').children[i].dataset;
  const m = enlaceEnCurso();
  cerrarSugerencias();
  if (!m) return;
  const cursor = campo.selectionStart;
  const cierre = campo.value.startsWith(']]', cursor) ? 2 : 0;
  escribir(cursor - m[1].length, cursor + cierre, `${titulo}]]`);
}

campo.addEventListener('input', sugerir);
campo.addEventListener('click', sugerir);
campo.addEventListener('blur', cerrarSugerencias);
campo.addEventListener('keydown', (e) => {
  if ($('sugerencias').hidden || e.isComposing) return;
  const accion = {
    ArrowDown: () => marcarSugerencia(elegida + 1),
    ArrowUp: () => marcarSugerencia(elegida - 1),
    Enter: () => elegirSugerencia(elegida),
    Tab: () => elegirSugerencia(elegida),
    Escape: cerrarSugerencias,
  }[e.key];
  if (!accion) return;
  e.preventDefault();
  e.stopPropagation(); // que Escape no cierre también el editor
  accion();
});

// Enter dentro de una lista agrega otro punto; en un punto vacío, la termina.
campo.addEventListener('beforeinput', (e) => {
  if (e.inputType !== 'insertLineBreak' || campo.selectionStart !== campo.selectionEnd) return;
  const cursor = campo.selectionStart;
  const inicio = campo.value.lastIndexOf('\n', cursor - 1) + 1;
  const m = /^(\s*)([-*+]|(\d+)([.)]))( +)(\[[ xX]\] +)?(.*)$/.exec(campo.value.slice(inicio, cursor));
  if (!m) return;
  e.preventDefault();
  if (!m[7].trim()) return escribir(inicio, cursor, '');
  escribir(cursor, cursor, `\n${m[1]}${m[3] ? Number(m[3]) + 1 + m[4] : m[2]}${m[5]}${m[6] ? '[ ] ' : ''}`);
});

// Pone una marca al comienzo de cada línea seleccionada, o la quita si ya está.
function marcarLineas(marca) {
  const inicio = campo.value.lastIndexOf('\n', campo.selectionStart - 1) + 1;
  const salto = campo.value.indexOf('\n', campo.selectionEnd);
  const fin = salto < 0 ? campo.value.length : salto;
  const lineas = campo.value.slice(inicio, fin).split('\n').map((l) => {
    const [, sangria, previa, resto] = /^(\s*)([-*+] \[[ xX]\] |[-*+] |#{1,6} )?(.*)$/.exec(l);
    return sangria + (previa === marca ? '' : marca) + resto;
  });
  escribir(inicio, fin, lineas.join('\n'));
}

function envolver(antes, despues) {
  const { selectionStart: a, selectionEnd: b } = campo;
  const texto = campo.value.slice(a, b);
  escribir(a, b, antes + texto + despues);
  if (!texto) campo.setSelectionRange(a + antes.length, a + antes.length);
}

const formatos = {
  enlace: () => { envolver('[[', ']]'); sugerir(); },
  tarea: () => marcarLineas('- [ ] '),
  lista: () => marcarLineas('- '),
  titulo: () => marcarLineas('## '),
  negrita: () => envolver('**', '**'),
  fecha: () => {
    const hoy = new Date();
    const dos = (n) => String(n).padStart(2, '0');
    const antes = /\S$/.test(campo.value.slice(0, campo.selectionStart)) ? ' ' : '';
    escribir(campo.selectionStart, campo.selectionEnd, `${antes}📅 ${hoy.getFullYear()}-${dos(hoy.getMonth() + 1)}-${dos(hoy.getDate())}`);
  },
};
for (const b of $('formato').children) {
  b.onpointerdown = (e) => e.preventDefault(); // conserva la selección y el teclado
  b.onclick = () => formatos[b.dataset.formato]();
}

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
    quitar.disabled = datos.areas.length === 1 || contar(a.id) > 0 || datos.bases.some((b) => b.areaId === a.id);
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

$('buscador').oninput = pintarContenido;
window.addEventListener('storage', pintar); // cambios hechos en otra pestaña
document.addEventListener('DOMContentLoaded', pintar); // cuando ya cargó vistas.js
