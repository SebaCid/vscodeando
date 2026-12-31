'use strict';

// Pantalla Ajustes: apariencia, formato de fecha, copia de seguridad, papelera, áreas archivadas e instalación.

const CLAVE_COPIA = 'segundo-cerebro-copia';
const DIAS_AVISO = 7;
let copia = {}; // { ultima, aviso } en milisegundos
try {
  copia = JSON.parse(localStorage.getItem(CLAVE_COPIA)) ?? {};
} catch { /* sin este dato la app solo recuerda antes hacer una copia */ }

function recordarCopia(cambios) {
  copia = { ...copia, ...cambios };
  try {
    localStorage.setItem(CLAVE_COPIA, JSON.stringify(copia));
  } catch { /* sin espacio: volverá a avisar */ }
}

// --- Copia de seguridad ---

async function guardarArchivo(nombre, archivo) {
  const url = URL.createObjectURL(archivo);
  crear('a', { href: url, download: nombre }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

async function descargarCopia() {
  try {
    const zip = new Blob([Copia.exportar(almacen.leer())], { type: 'application/zip' });
    await guardarArchivo(`segundo-cerebro-${hoyIso()}.zip`, zip);
  } catch {
    avisar('No se guardó la copia.');
    return;
  }
  recordarCopia({ ultima: Date.now() });
  avisar('Copia lista. Guárdala fuera de este dispositivo.');
  pintar();
}

async function restaurarCopia(archivo) {
  let leida;
  try {
    leida = await Copia.importar(new Uint8Array(await archivo.arrayBuffer()));
  } catch (e) {
    mostrarError('ajustes-error', e.message);
    return;
  }
  mostrarError('ajustes-error', '');
  const actuales = almacen.leer().notas.length;
  preguntar(`La copia es del ${fecha(leida.fecha)} y tiene ${plural(leida.datos.notas.length)}. ${
    actuales ? `Reemplazará todo lo que hay ahora en este dispositivo (${plural(actuales)}).` : ''}`, 'Restaurar', () => {
    let anteriores;
    if (!intentar('ajustes-error', () => { anteriores = almacen.reemplazar(leida.datos); })) return;
    irA({ pantalla: 'ajustes' });
    avisar('Copia restaurada.', 'Deshacer', () => {
      if (intentar('ajustes-error', () => almacen.reemplazar(anteriores))) pintar();
    });
  });
}

$('copia-descargar').onclick = descargarCopia;
$('aviso-copia-descargar').onclick = descargarCopia;
$('aviso-copia-despues').onclick = () => { recordarCopia({ aviso: Date.now() }); pintarAvisoCopia(); };
$('copia-restaurar').onclick = () => $('copia-archivo').click();
$('copia-archivo').onchange = () => {
  const [archivo] = $('copia-archivo').files;
  $('copia-archivo').value = ''; // permite volver a elegir el mismo
  if (archivo) restaurarCopia(archivo);
};

function pintarAvisoCopia() {
  pintarObsidian();
  const primera = Math.min(...datos.notas.map((n) => n.creada));
  const dias = (Date.now() - Math.max(copia.ultima ?? primera, copia.aviso ?? 0)) / 86400000;
  $('aviso-copia').hidden = !datos.notas.length || camino.length > 0 || pantalla === 'ajustes' || dias < DIAS_AVISO;
  $('aviso-copia-texto').textContent = copia.ultima
    ? `Tu última copia de seguridad es del ${fecha(copia.ultima)}.` : 'Aún no tienes una copia de seguridad de tus notas.';
}

// --- Apariencia (apariencia.js) ---

function opcionesDe(campo, nombres, conMuestra) {
  return Object.entries(nombres).map(([id, nombre]) => {
    const radio = crear('input', { type: 'radio', name: campo, value: id, onchange: () => { cambiarApariencia({ [campo]: id }); pintarApariencia(); } });
    if (!conMuestra) return crear('label', {}, radio, nombre);
    const muestra = crear('span', { className: 'forma-muestra', ariaHidden: 'true' }, crear('span', { className: 'm-boton' }));
    muestra.dataset[conMuestra] = id;
    return crear('label', { className: 'forma' }, radio, muestra, nombre);
  });
}
$('modos').replaceChildren(...opcionesDe('modo', MODOS));
$('estilos').replaceChildren(...opcionesDe('estilo', ESTILOS, 'estilo'));
$('formas').replaceChildren(...opcionesDe('forma', FORMAS, 'apariencia'));

const nombreColor = (c) => (!c ? 'Original' : FLUORESCENTES[c] ? `${FLUORESCENTES[c]} fluorescente` : OTROS_COLORES[c] ?? c);

function pintarApariencia() {
  const { modo, estilo, forma, color, titulos } = apariencia;
  for (const [campo, valor] of Object.entries({ modo, estilo, forma })) {
    document.querySelector(`#seccion-apariencia [name="${campo}"][value="${valor}"]`).checked = true;
  }
  $('estilo-actual').textContent = ESTILOS[estilo];
  $('forma-actual').textContent = FORMAS[forma];
  const cuantos = Object.keys(titulos).length;
  $('titulos-actual').textContent = cuantos ? `${cuantos} de 6 cambiados` : 'originales';

  const circulo = (c) => {
    const i = crear('i');
    i.style.background = c || 'var(--marca-fondo)';
    return i;
  };
  $('color-principal').replaceChildren(crear('span', { textContent: 'Color principal' }),
    crear('span', { className: 'suave', textContent: nombreColor(color) }), circulo(color));
  repintar($('titulos-colores'), ...[1, 2, 3, 4, 5, 6].map((n) => {
    const c = titulos[n];
    const muestra = crear('span', { textContent: `Título ${n}` });
    muestra.style.color = c ?? '';
    const cuesta = c && Colores.contraste(c, FONDOS[temaActual()][1]) < 3;
    const b = boton('', () => elegirColor(`Color del título ${n}`, c, (nuevo) => {
      const { [n]: _quitado, ...resto } = apariencia.titulos;
      cambiarApariencia({ titulos: nuevo ? { ...resto, [n]: nuevo } : resto });
    }), { clase: 'elige-color', clave: `titulo${n}` });
    const i = circulo(c);
    if (!c) i.style.background = n === 6 ? 'var(--suave)' : 'var(--tinta)';
    b.append(muestra, crear('span', { className: 'suave', textContent: cuesta ? `${nombreColor(c)}. Cuesta leerlo en modo ${temaActual()}` : nombreColor(c) }), i);
    return b;
  }));
}
$('color-principal').onclick = () => elegirColor('Color principal', apariencia.color, (color) => cambiarApariencia({ color }));
$('apariencia-original').onclick = () => {
  const antes = apariencia;
  cambiarApariencia(ORIGINAL);
  pintarApariencia();
  avisar('Volviste a la apariencia original.', 'Deshacer', () => { cambiarApariencia(antes); pintarApariencia(); });
};

let alElegirColor = null;
function elegirColor(titulo, actual, alElegir) {
  alElegirColor = alElegir;
  $('color-titulo').textContent = titulo;
  for (const [id, colores] of [['color-fluorescentes', FLUORESCENTES], ['color-otros', OTROS_COLORES]]) {
    $(id).replaceChildren(...Object.entries(colores).map(([c, nombre]) => {
      const b = boton(nombre, () => usarColor(c), { clase: 'muestra-color' });
      b.style.setProperty('--c', c);
      b.setAttribute('aria-pressed', c === actual);
      return b;
    }));
  }
  $('color-otro').value = actual ?? '#1f4b5c';
  $('dialogo-color').showModal();
}
function usarColor(c) {
  $('dialogo-color').close();
  alElegirColor(c);
  pintarApariencia();
}
$('color-otro').onchange = () => usarColor($('color-otro').value);
$('color-original').onclick = () => usarColor(null);
$('color-cancelar').onclick = () => $('dialogo-color').close();

// --- Formato de fecha ---

$('formato-fecha').onchange = () => {
  formatoFecha = $('formato-fecha').value;
  try {
    localStorage.setItem(CLAVE_FECHA, formatoFecha);
  } catch { /* sin espacio: vale hasta cerrar la app */ }
  pintar();
};

// --- Pantalla ---

const TIPOS_LOTE = { nota: 'Nota', base: 'Base de datos', carpeta: 'Carpeta' };

function recuperarLote(id) {
  let lote;
  if (!intentar('ajustes-error', () => { lote = almacen.cambiar((d) => Papelera.recuperar(d, id)); })) return;
  pintar();
  avisar(`«${lote.nombre}» volvió a tus notas.`);
}

function pintarAjustes() {
  pintarVolver();
  pintarApariencia();
  const hoy = new Date();
  $('formato-fecha').replaceChildren(...Object.entries(Fechas.FORMATOS).map(([v, orden]) =>
    crear('option', { value: v, textContent: `${Fechas.mostrar(hoy, v)} (${orden})` })));
  $('formato-fecha').value = formatoFecha;

  $('copia-ultima').textContent = copia.ultima ? `Última copia: ${fecha(copia.ultima)}.` : 'Aún no has hecho una copia.';

  const lotes = [...datos.papelera].reverse();
  $('papelera-vacia').hidden = lotes.length > 0;
  $('papelera-vaciar').hidden = !lotes.length;
  repintar($('papelera'), ...lotes.map((l) => {
    const dias = Papelera.diasRestantes(l);
    const cuantas = l.tipo === 'carpeta' ? ` con ${plural(l.notas.length)}` : '';
    return crear('li', {},
      crear('div', {}, crear('strong', { textContent: l.nombre }),
        crear('span', { className: 'suave', textContent: `${TIPOS_LOTE[l.tipo]}${cuantas} · ${dias === 1 ? 'queda 1 día' : `quedan ${dias} días`}` })),
      boton('Recuperar', () => recuperarLote(l.id), { etiqueta: `Recuperar ${l.nombre}`, clave: l.id }));
  }));

  const archivadas = datos.carpetas.filter((c) => c.archivada);
  $('seccion-archivadas').hidden = !archivadas.length;
  repintar($('archivadas'), ...archivadas.map((c) => crear('li', {},
    crear('div', {}, crear('strong', { textContent: c.nombre }),
      crear('span', { className: 'suave', textContent: plural(Papelera.contenido(datos, c.id).notas.length) })),
    boton('Volver a usar', () => {
      if (intentar('ajustes-error', () => almacen.cambiar((d) => Carpetas.archivar(d, c.id, false)))) pintar();
    }, { etiqueta: `Volver a usar ${c.nombre}`, clave: c.id }))));

  pintarInstalacion();
  pintarObsidian();
  pintarAjustesTurnos();
}

$('papelera-vaciar').onclick = () => preguntar('Se eliminará todo lo que hay en la papelera. Esto no se puede deshacer.', 'Vaciar papelera', () => {
  if (intentar('ajustes-error', () => almacen.cambiar((d) => { d.papelera = []; }))) pintar();
});

// --- Instalación y uso sin conexión ---

let invitacion = null; // la entrega el navegador si se puede instalar

function pintarInstalacion() {
  const instalada = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const enLinea = 'serviceWorker' in navigator && isSecureContext && location.protocol !== 'file:';
  $('instalar').hidden = !invitacion;
  $('instalar-texto').textContent = instalada ? 'La app está instalada y funciona sin conexión.'
    : invitacion ? 'Ábrela desde tu pantalla de inicio, también sin conexión.'
      : enLinea ? 'En el menú del navegador, elige «Instalar app» o «Agregar a pantalla de inicio». Después funciona sin conexión.'
        : 'Para instalarla, ábrela desde una dirección https.';
}

$('instalar').onclick = async () => {
  invitacion.prompt();
  await invitacion.userChoice;
  invitacion = null;
  pintarInstalacion();
};
addEventListener('beforeinstallprompt', (e) => { invitacion = e; pintarInstalacion(); });

if (/^https?:$/.test(location.protocol)) {
  document.head.append(crear('link', { rel: 'manifest', href: 'manifest.webmanifest' }));
  if ('serviceWorker' in navigator && isSecureContext) navigator.serviceWorker.register('sw.js').catch(() => {}); // sin él, solo falta el uso sin conexión
}
