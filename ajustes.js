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
  const primera = Math.min(...datos.notas.map((n) => n.creada));
  const dias = (Date.now() - Math.max(copia.ultima ?? primera, copia.aviso ?? 0)) / 86400000;
  $('aviso-copia').hidden = !datos.notas.length || camino.length > 0 || pantalla === 'ajustes' || dias < DIAS_AVISO;
  $('aviso-copia-texto').textContent = copia.ultima
    ? `Tu última copia de seguridad es del ${fecha(copia.ultima)}.` : 'Aún no tienes una copia de seguridad de tus notas.';
}

// --- Apariencia ---

$('apariencias').replaceChildren(...Object.entries(APARIENCIAS).map(([id, nombre]) => {
  const muestra = crear('span', { className: 'forma-muestra', ariaHidden: 'true' });
  muestra.dataset.apariencia = id;
  return crear('label', { className: 'forma' },
    crear('input', { type: 'radio', name: 'apariencia', value: id, checked: id === apariencia }), muestra, nombre);
}));
$('apariencias').onchange = (e) => {
  apariencia = e.target.value;
  document.documentElement.dataset.apariencia = apariencia;
  try {
    localStorage.setItem(CLAVE_APARIENCIA, apariencia);
  } catch { /* sin espacio: vale hasta cerrar la app */ }
};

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
