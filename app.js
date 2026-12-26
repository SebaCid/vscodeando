'use strict';

const $ = (id) => document.getElementById(id);
const almacen = Notas.crearAlmacen(localStorage);

let datos = { carpetas: [], notas: [], bases: [], papelera: [] };
let pantalla = 'hoy'; // 'hoy', 'ajustes' o null = notas o base
let carpetaActiva = null; // null = todas las notas
let baseActiva = null; // base abierta; si hay una, manda sobre carpetaActiva
let camino = []; // ids de las notas abiertas al seguir enlaces; la última es la que se lee
let edicion = null; // { id, nueva } de la nota que se edita; null = lectura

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

// Pregunta antes de algo que no se puede deshacer.
let respuestas = {};
function preguntar(texto, accion, alAceptar, alCancelar) {
  respuestas = { alAceptar, alCancelar };
  $('pregunta-texto').textContent = texto;
  $('pregunta-si').textContent = accion;
  $('dialogo-pregunta').returnValue = '';
  $('dialogo-pregunta').showModal();
}
$('dialogo-pregunta').onclose = () => {
  const { alAceptar, alCancelar } = respuestas;
  if ($('dialogo-pregunta').returnValue === 'si') alAceptar();
  else alCancelar?.();
};

// Mensaje breve al pie, con una acción opcional.
let finAviso = 0;
function avisar(texto, accion = '', alPulsar) {
  $('aviso-texto').textContent = texto;
  $('aviso-accion').textContent = accion;
  $('aviso-accion').hidden = !accion;
  $('aviso-accion').onclick = () => { $('aviso').hidden = true; alPulsar(); };
  $('aviso').hidden = false;
  clearTimeout(finAviso);
  finAviso = setTimeout(() => { $('aviso').hidden = true; }, accion ? 12000 : 5000);
}

// Envía algo a la papelera y ofrece deshacerlo.
function tirar(idError, fn, mensaje) {
  if (!intentar(idError, () => almacen.cambiar(fn))) return false;
  const lote = almacen.leer().papelera.at(-1);
  avisar(mensaje, 'Deshacer', () => {
    intentar('error', () => almacen.cambiar((d) => Papelera.recuperar(d, lote.id)));
    pintar();
  });
  return true;
}

// --- Apariencia, elegida en Ajustes: los estilos están en estilos.css ---

const CLAVE_APARIENCIA = 'segundo-cerebro-apariencia';
const APARIENCIAS = {
  suave: 'Suave', redondeado: 'Redondeado', capsula: 'Cápsula', redondas: 'Puntas redondas',
  cuadrado: 'Cuadrado', afiladas: 'Puntas afiladas', biselado: 'Biselado', hoja: 'Hoja',
};
if (!CSS.supports('corner-shape', 'bevel')) delete APARIENCIAS.biselado;
let apariencia = 'suave';
try {
  const elegida = localStorage.getItem(CLAVE_APARIENCIA);
  if (elegida in APARIENCIAS) apariencia = elegida;
} catch { /* se usa la de siempre */ }
document.documentElement.dataset.apariencia = apariencia;

// --- Formato de fecha, elegido en Ajustes ---

const CLAVE_FECHA = 'segundo-cerebro-fecha';
let formatoFecha = 'corto';
try {
  const elegido = localStorage.getItem(CLAVE_FECHA);
  if (elegido in Fechas.FORMATOS) formatoFecha = elegido;
} catch { /* se usa el de siempre */ }

const fecha = (ms) => Fechas.mostrar(new Date(ms), formatoFecha);
const verFechas = (texto) => Fechas.enTexto(texto, formatoFecha);

// Un campo de fecha del navegador muestra el orden del dispositivo: encima se
// pone el elegido. Devuelve el campo con su envoltorio.
function vestirFecha(campo) {
  let marco = campo.parentElement;
  if (!marco?.classList.contains('campo-fecha')) {
    marco = crear('span', { className: 'campo-fecha' });
    campo.replaceWith(marco);
    marco.append(campo);
    campo.addEventListener('input', () => vestirFecha(campo));
  }
  if (campo.value) marco.dataset.fecha = Fechas.mostrar(aFecha(campo.value), formatoFecha === 'largo' ? 'corto' : formatoFecha); // el largo no cabe
  else delete marco.dataset.fecha;
  return marco;
}

const plural = (n) => (n === 1 ? '1 nota' : `${n} notas`);

function pintar() {
  porPintar = false;
  try {
    datos = almacen.leer();
  } catch {
    mostrarError('error', 'No se pudieron leer las notas guardadas en este navegador. No se ha borrado ni cambiado nada.');
    for (const b of document.querySelectorAll('.barra button, #menu button, #menu-nuevo button')) b.disabled = true;
    return;
  }
  if (!Carpetas.buscar(datos, carpetaActiva)) carpetaActiva = null;
  if (!datos.bases.some((b) => b.id === baseActiva)) baseActiva = null;
  camino = camino.filter((id) => datos.notas.some((n) => n.id === id));
  if (edicion && camino.at(-1) !== edicion.id) edicion = null;
  $('titulos').replaceChildren(...datos.notas.filter((n) => n.titulo).map((n) => crear('option', { value: n.titulo })));
  pintarMenu();
  pintarContenido();
  registrar();
}

// Un campo se guarda al salir de él, y a veces se sale pulsando otro control.
// Si se repintara en ese momento, el control cambiaría a mitad del toque y el
// toque se perdería: se espera a que termine.
let pulsado = null;
let porPintar = false;

function pintarLuego() {
  porPintar = true;
  setTimeout(() => { if (porPintar && !pulsado) pintar(); });
}

function soltar() {
  pulsado = null;
  if (porPintar) pintarLuego();
}

// Al mantener presionado, Android simula el botón derecho sin avisar que se suelta.
document.addEventListener('mousedown', (e) => { if (e.button === 0) pulsado = e.target; }, true);
// Una lista desplegable sigue abierta al soltar: termina al elegir o al salir.
document.addEventListener('mouseup', () => { if (pulsado?.tagName !== 'SELECT') soltar(); }, true);
document.addEventListener('dragend', soltar, true);
for (const tipo of ['change', 'focusout']) {
  document.addEventListener(tipo, (e) => { if (e.target === pulsado) soltar(); }, true);
}

function pintarContenido() {
  const leyendo = camino.length > 0;
  document.body.classList.toggle('editando', !!edicion);
  $('lector').hidden = !leyendo;
  $('zona-notas').hidden = leyendo || pantalla || baseActiva !== null;
  $('zona-base').hidden = leyendo || baseActiva === null;
  $('zona-ajustes').hidden = leyendo || pantalla !== 'ajustes';
  const conTareas = pantalla === 'hoy' || (carpetaActiva !== null && !$('buscador').value.trim());
  $('zona-tareas').hidden = leyendo || !conTareas;
  if (!$('zona-tareas').hidden) pintarTareas();
  pintarAvisoCopia();
  if (leyendo) pintarLector();
  else if (pantalla === 'ajustes') pintarAjustes();
  else if (pantalla) return;
  else if (baseActiva === null) pintarNotas();
  else pintarBase();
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
  const lugar = carpetaActiva && Carpetas.nombreRuta(datos, carpetaActiva);
  const encontradas = Notas.buscarNotas(datos, { consulta, carpetaId: carpetaActiva });

  const dentro = !consulta && carpetaActiva && Carpetas.conDescendientes(datos, carpetaActiva);
  $('bases-carpeta').replaceChildren(...datos.bases.filter((b) => dentro && dentro.has(b.carpetaId)).map((b) =>
    crear('li', {}, boton(b.nombre, () => irA({ baseId: b.id })))));

  $('resumen').textContent = encontradas.length
    ? plural(encontradas.length) + (lugar ? ` en ${lugar}` : '') + (consulta ? ` con «${consulta}»` : '') : '';

  $('notas').replaceChildren(...encontradas.map((n) => {
    const { titulo, texto, tareas } = resumen(n);
    const b = crear('button', { type: 'button', className: 'nota' },
      crear('span', { className: 'nota-titulo', textContent: (n.fijada ? '★ ' : '') + titulo }),
      crear('span', { className: 'nota-texto', textContent: verFechas(texto) }),
      crear('span', { className: 'nota-pie' },
        crear('span', { className: 'etiqueta', textContent: Carpetas.nombreRuta(datos, n.carpetaId) }),
        ...(tareas.total ? [crear('span', { textContent: `${tareas.hechas}/${tareas.total} tareas` })] : []),
        crear('span', { textContent: fecha(n.editada) })));
    colorear(b, n.carpetaId);
    hacerMovible(b, 'nota', n.id, titulo);
    if (n.baseId) b.draggable = false; // va con su base
    b.onclick = () => abrirNota(n.id);
    return crear('li', {}, b);
  }));

  $('vacio').hidden = encontradas.length > 0;
  if (encontradas.length) return;
  const enOtras = consulta && lugar ? Notas.buscarNotas(datos, { consulta }).length : 0;
  const [texto, accion, alPulsar] = consulta
    ? [`No hay notas con «${consulta}»${lugar ? ` en ${lugar}` : ''}.`,
      enOtras ? `Ver ${plural(enOtras)} en todas las carpetas` : 'Limpiar búsqueda',
      () => { if (enOtras) carpetaActiva = null; else $('buscador').value = ''; pintar(); $('buscador').focus(); }]
    : [lugar ? `Todavía no tienes notas en ${lugar}.` : 'Todavía no tienes notas.',
      lugar ? 'Escribir la primera' : 'Escribir la primera nota', () => nuevaNota()];
  $('vacio-texto').textContent = texto;
  $('vacio-accion').textContent = accion;
  $('vacio-accion').onclick = alPulsar;
}

// --- Lectura de una nota y enlaces ---

function abrirNota(id, seccion = '') {
  if (!terminarEdicion()) return;
  if (camino.at(-1) !== id) camino.push(id);
  mostrarError('lector-error', '');
  pintar();
  const encabezado = seccion && [...$('lector-texto').querySelectorAll('h1,h2,h3,h4,h5,h6')]
    .find((h) => h.textContent.trim().toLowerCase() === seccion.toLowerCase());
  if (encabezado) encabezado.scrollIntoView();
  else {
    scrollTo(0, 0);
    $('lector-titulo').focus({ preventScroll: true });
  }
}

function pintarLector() {
  const nota = datos.notas.find((n) => n.id === camino.at(-1));
  $('lector-volver').hidden = camino.length < 2;
  llenarCarpetas($('lector-carpeta'), nota.carpetaId);
  $('lector-carpeta').disabled = !!nota.baseId; // va con su base
  $('lector-titulo').textContent = nota.titulo || 'Sin título';
  $('lector-fijar').textContent = nota.fijada ? '★' : '☆';
  $('lector-fijar').setAttribute('aria-pressed', !!nota.fijada);
  $('lector-modo').textContent = edicion ? 'Leer' : 'Editar';
  $('lector-modo').title = `${edicion ? 'Ver la nota con formato' : 'Editar la nota'} (${esMac ? '⌘' : 'Ctrl+'}E)`;
  for (const id of ['campo-titulo', 'nota-escritura']) $(id).hidden = !edicion;
  for (const id of ['lector-titulo', 'lector-texto']) $(id).hidden = !!edicion;
  repintar($('nota-propiedades'), ...camposPropiedades(nota));
  if (!nota.texto) {
    $('lector-texto').replaceChildren(crear('p', { className: 'sin-notas', textContent: 'Esta nota está vacía.' }),
      boton('Escribir', alternarModo));
  // Markdown.aHtml escapa el HTML que venga dentro de la nota.
  } else $('lector-texto').innerHTML = Markdown.aHtml(nota.texto, (d) => !!Notas.resolverEnlace(datos, d, nota.id).nota, verFechas);

  const vuelta = Notas.enlacesDeVuelta(datos, nota.id);
  $('vuelta').hidden = !vuelta.length;
  $('lista-vuelta').replaceChildren(...vuelta.map(({ nota: otra, linea }) => {
    const b = crear('button', { type: 'button' },
      crear('span', { className: 'nota-titulo', textContent: resumen(otra).titulo }),
      crear('span', { className: 'nota-texto', textContent: verFechas(Markdown.resumir(linea).texto) }));
    b.onclick = () => abrirNota(otra.id);
    return crear('li', {}, b);
  }));
}

function cerrarLector() {
  if (!terminarEdicion()) return;
  camino = [];
  pintar();
}

$('lector-texto').onclick = (e) => {
  const enlace = e.target.closest('.enlace-nota, .hashtag');
  if (enlace) {
    e.preventDefault();
    if (enlace.dataset.etiqueta) {
      irA({});
      $('buscador').value = enlace.dataset.etiqueta;
      pintar();
      return;
    }
    const actual = datos.notas.find((n) => n.id === camino.at(-1));
    const { titulo, seccion, nota } = Notas.resolverEnlace(datos, enlace.dataset.destino, actual.id);
    if (nota) abrirNota(nota.id, seccion);
    else nuevaNota({ titulo });
  } else if (e.target.matches('[data-linea]')) {
    const { linea } = e.target.dataset;
    intentar('lector-error', () => almacen.cambiar((d) => Tareas.alternar(d, { notaId: camino.at(-1), linea: Number(linea) })));
    pintar();
    $('lector-texto').querySelector(`[data-linea="${linea}"]`)?.focus();
  }
};
$('lector-volver').onclick = () => {
  if (!terminarEdicion()) return;
  if (camino.length > 1) camino.pop();
  abrirNota(camino.at(-1));
};
$('lector-modo').onclick = alternarModo;
$('lector-fijar').onclick = () => {
  intentar('lector-error', () => almacen.cambiar((d) => {
    const nota = d.notas.find((n) => n.id === camino.at(-1));
    if (nota.fijada) delete nota.fijada; else nota.fijada = true;
  }));
  pintar();
};
$('lector-cerrar').onclick = cerrarLector;
$('lector-carpeta').onchange = () => {
  mover('nota', camino.at(-1), $('lector-carpeta').value || null);
};

// --- Edición: se escribe en la misma nota y los cambios se guardan solos ---

const esMac = /Mac|iPhone|iPad/.test(navigator.platform);
let guardadoPendiente = 0;

function llenarEdicion(nota) {
  $('nota-titulo').value = nota.titulo;
  $('nota-texto').value = nota.texto;
  mostrarError('titulo-error', '');
}

const sinCambios = (nota) => $('nota-texto').value.trim() === nota.texto && $('nota-titulo').value.trim() === nota.titulo;

// El título se guarda al terminar de escribirlo (conTitulo) y no letra a letra,
// porque cambiarlo actualiza los enlaces de otras notas. Si no sirve, se
// conserva el anterior y se guarda el resto. Devuelve si se pudo guardar.
function guardarEdicion(conTitulo) {
  clearTimeout(guardadoPendiente);
  const nota = edicion && datos.notas.find((n) => n.id === edicion.id);
  if (!nota) return true;
  let { titulo } = nota;
  if (conTitulo) {
    titulo = $('nota-titulo').value.trim() || nota.titulo;
    if (titulo !== nota.titulo) {
      if (!intentar('titulo-error', () => Notas.validarTitulo(datos, titulo, nota.id))) ({ titulo } = nota);
    } else mostrarError('titulo-error', '');
  }
  const texto = $('nota-texto').value;
  if (titulo === nota.titulo && texto.trim() === nota.texto) return true;
  const bien = intentar('lector-error', () => almacen.guardarNota({
    id: nota.id, carpetaId: nota.carpetaId, titulo, texto, baseId: nota.baseId,
  }));
  if (bien) {
    datos = almacen.leer();
    pintarLuego();
  }
  return bien;
}

// Guarda antes de ir a otro lado. Una nota nueva que quedó tal cual se descarta.
function terminarEdicion() {
  if (!edicion) return true;
  if (!guardarEdicion(true)) {
    preguntar('No se pudieron guardar los últimos cambios. Si sales, se pierden. Puedes copiar el texto antes.', 'Salir sin guardar', () => {
      edicion = null;
      pintar();
    });
    return false;
  }
  const { id, nueva } = edicion;
  edicion = null;
  const nota = datos.notas.find((n) => n.id === id);
  if (nueva && nota && !nota.texto && nota.titulo === nueva.titulo && JSON.stringify(nota.valores) === nueva.valores) {
    intentar('error', () => almacen.borrarNota(id));
    camino = camino.filter((x) => x !== id);
  }
  return true;
}

function editar(nota, nueva = null) {
  edicion = { id: nota.id, nueva };
  llenarEdicion(nota);
  cerrarSugerencias();
  pintar();
  ajustarAlto();
}

function alternarModo() {
  const recorrido = () => document.documentElement.scrollHeight - innerHeight;
  const parte = recorrido() > 0 ? scrollY / recorrido() : 0;
  if (edicion) {
    if (!guardarEdicion(true)) return;
    if (!$('titulo-error').hidden) return $('nota-titulo').focus();
    edicion = null;
    pintar();
    $('lector-modo').focus({ preventScroll: true });
  } else {
    editar(datos.notas.find((n) => n.id === camino.at(-1)));
    $('nota-texto').focus({ preventScroll: true });
  }
  scrollTo(0, parte * recorrido()); // la misma altura aproximada del texto
}

// Crea la nota en el lugar que se está viendo, o en el indicado, y la abre para escribir.
function nuevaNota({ titulo, baseId = '', valores = {}, carpetaId = carpetaAbierta() } = {}) {
  if (!terminarEdicion()) return;
  let nota;
  if (!intentar(camino.length ? 'lector-error' : 'error', () => {
    nota = almacen.guardarNota({ titulo: titulo ?? Notas.tituloLibre(almacen.leer()), texto: '', carpetaId, baseId, valores });
  })) return pintar();
  $('buscador').value = '';
  camino.push(nota.id);
  datos = almacen.leer();
  mostrarEnMenu(nota.carpetaId);
  mostrarError('lector-error', '');
  navigator.storage?.persist?.().catch(() => {}); // pide que el navegador no borre los datos por su cuenta
  editar(nota, { titulo: nota.titulo, valores: JSON.stringify(nota.valores) });
  scrollTo(0, 0);
  if (titulo) return $('nota-texto').focus({ preventScroll: true });
  $('nota-titulo').focus({ preventScroll: true });
  $('nota-titulo').select();
}

function ajustarAlto() {
  if (CSS.supports('field-sizing', 'content')) return; // lo hace el navegador
  const { scrollX: x, scrollY: y } = window;
  $('nota-texto').style.height = 'auto';
  $('nota-texto').style.height = `${$('nota-texto').scrollHeight + 2}px`;
  scrollTo(x, y);
}

$('nota-texto').addEventListener('input', () => {
  ajustarAlto();
  clearTimeout(guardadoPendiente);
  guardadoPendiente = setTimeout(guardarEdicion, 500);
});
$('nota-titulo').onchange = () => guardarEdicion(true);
$('nota-titulo').onkeydown = (e) => {
  if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); $('nota-texto').focus(); }
};
window.addEventListener('pagehide', () => guardarEdicion(true));
document.addEventListener('visibilitychange', () => { if (document.hidden) guardarEdicion(true); });
document.addEventListener('keydown', (e) => {
  if (e.key.toLowerCase() !== 'e' || !(esMac ? e.metaKey : e.ctrlKey) || e.shiftKey || e.altKey) return;
  if (!camino.length || document.querySelector('dialog[open]')) return;
  e.preventDefault();
  alternarModo();
});

$('borrar').onclick = () => {
  guardarEdicion(true);
  if (!tirar('lector-error', (d) => Papelera.tirarNota(d, edicion.id), 'La nota está en la papelera.')) return;
  clearTimeout(guardadoPendiente);
  edicion = null;
  pintar();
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
  const titulos = Notas.sugerirTitulos(datos, consulta, camino.at(-1));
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
campo.addEventListener('keydown', (e) => {
  const nombre = { b: 'negrita', i: 'cursiva', u: 'subrayado' }[e.key.toLowerCase()];
  if (!nombre || !(esMac ? e.metaKey : e.ctrlKey) || e.shiftKey || e.altKey) return;
  e.preventDefault();
  darFormato(nombre);
});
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

// Pone o quita un formato, cambiando solo el tramo necesario para poder deshacer.
function darFormato(nombre) {
  const antes = campo.value;
  const { texto, ini, fin } = Formato.alternar(antes, campo.selectionStart, campo.selectionEnd, nombre);
  if (texto === antes) return campo.focus();
  let a = 0;
  while (a < texto.length && texto[a] === antes[a]) a++;
  let z = 0;
  while (z < Math.min(texto.length, antes.length) - a && texto.at(-1 - z) === antes.at(-1 - z)) z++;
  escribir(a, antes.length - z, texto.slice(a, texto.length - z));
  campo.setSelectionRange(ini, fin);
}

// Cada toque agrega un #, hasta seis; el siguiente vuelve a texto normal.
function subirNivel() {
  const inicio = campo.value.lastIndexOf('\n', campo.selectionStart - 1) + 1;
  const nivel = /^\s*(#{1,6}) /.exec(campo.value.slice(inicio))?.[1].length ?? 0;
  marcarLineas(`${'#'.repeat(nivel === 6 ? 6 : nivel + 1)} `);
}

const formatos = {
  enlace: () => { envolver('[[', ']]'); sugerir(); },
  tarea: () => marcarLineas('- [ ] '),
  lista: () => marcarLineas('- '),
  titulo: subirNivel,
  fecha: () => ponerFechaEnNota(),
};
for (const nombre of Object.keys(Formato.MARCAS)) formatos[nombre] = () => darFormato(nombre);
for (const b of $('formato').querySelectorAll('button')) {
  b.onpointerdown = (e) => e.preventDefault(); // conserva la selección y el teclado
  b.onclick = () => formatos[b.dataset.formato]();
}

let buscandoDesde = null; // pantalla a la que se vuelve al limpiar el buscador
$('buscador').oninput = () => {
  if (pantalla && $('buscador').value) { // se busca en todo y al limpiar se vuelve
    buscandoDesde = pantalla;
    pantalla = null;
  } else if (buscandoDesde && !$('buscador').value) {
    pantalla = buscandoDesde;
    buscandoDesde = null;
  }
  if (camino.length) cerrarLector(); // los resultados reemplazan a la nota
  else pintar();
};
window.addEventListener('storage', () => { // cambios hechos en otra pestaña
  const antes = edicion && datos.notas.find((n) => n.id === edicion.id);
  const intacta = antes && sinCambios(antes);
  pintar();
  if (edicion && intacta) llenarEdicion(datos.notas.find((n) => n.id === edicion.id));
});
document.addEventListener('DOMContentLoaded', pintar); // cuando ya cargaron las demás pantallas
