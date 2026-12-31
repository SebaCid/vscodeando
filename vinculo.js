'use strict';

// Conexión con Obsidian en pantalla (la lógica está en obsidian.js). La carpeta
// elegida y lo que se sabe de ella se guardan en IndexedDB, porque localStorage
// no puede guardar una carpeta.

const puedeConectar = typeof showDirectoryPicker === 'function' && isSecureContext && window === top;
const DIRECCION = 'https://sebacid.github.io/vscodeando/'; // donde está publicada la app
const CLAVE_INVITACION = 'segundo-cerebro-obsidian-despues';
const CADA = 5000; // cada cuánto se mira si hay algo nuevo que llevar a la bóveda

let cargado = false; // ya se sabe si hay una carpeta conectada
let vinculo = null; // { dir, estado, ultima, esBoveda } o null si no está conectada
let permiso = false;
let sincronizando = false;
let conexionError = '';
let problemas = [];
let ultimoGuardado = null; // datos de la app en la última sincronización

function conBase(modo, fn) {
  return new Promise((resolver, rechazar) => {
    const abrir = indexedDB.open('segundo-cerebro', 1);
    abrir.onupgradeneeded = () => abrir.result.createObjectStore('obsidian');
    abrir.onerror = () => rechazar(abrir.error);
    abrir.onsuccess = () => {
      const t = abrir.result.transaction('obsidian', modo);
      const pedido = fn(t.objectStore('obsidian'));
      t.oncomplete = () => { abrir.result.close(); resolver(pedido.result); };
      t.onerror = t.onabort = () => { abrir.result.close(); rechazar(t.error); };
    };
  });
}
const guardarVinculo = () => conBase('readwrite', (o) => o.put(vinculo, 'vinculo'));

const cuantas = (n, una, varias) => (n === 1 ? `1 ${una}` : `${n} ${varias}`);

// --- Preguntas antes de cambiar algo ---

const pedir = (texto, accion) => new Promise((resolver) => { preguntar(texto, accion, () => resolver(true), () => resolver(false)); });

function confirmarPlan({ motivo, resumen, tareas, borraArchivos, enBoveda, esBoveda }) {
  if (motivo === 'primera') {
    const crear = tareas.filter((t) => t.tipo === 'crear').length;
    return pedir([
      esBoveda ? '' : `«${vinculo.dir.name}» no parece la carpeta principal de una bóveda de Obsidian.`,
      enBoveda ? `Se agregarán a la app ${cuantas(enBoveda, 'nota', 'notas')} de «${vinculo.dir.name}». Tus archivos actuales no se modifican.` : `«${vinculo.dir.name}» no tiene notas.`,
      crear ? `En la bóveda se ${crear === 1 ? 'creará 1 archivo' : `crearán ${crear} archivos`} con lo que ya tienes en la app.` : '',
      resumen.conflictos ? `${cuantas(resumen.conflictos, 'nota está', 'notas están')} en ambos lados con distinto texto: se conservan las dos versiones.` : '',
      'Desde ahora, lo que cambies en un lado cambiará en el otro.',
    ].filter(Boolean).join(' '), 'Conectar');
  }
  return motivo === 'borradas-obsidian'
    ? pedir(`${resumen.borradas} notas ya no están en la carpeta de Obsidian. ¿Enviarlas a la papelera de la app? Si no las borraste, elige «Cancelar» y revisa la carpeta.`, 'Enviar a la papelera')
    : pedir(`${borraArchivos} notas ya no están en la app. ¿Quitarlas también de Obsidian? Quedarán en la carpeta .trash de la bóveda.`, 'Quitar de Obsidian');
}

// --- Sincronizar ---

const enUso = () => new Set(edicion ? [edicion.id] : []);
const guardadoAhora = () => localStorage.getItem(Notas.CLAVE);

// Con pedida, la persona tocó un botón: se le puede preguntar y se le cuenta el resultado.
async function sincronizarObsidian(pedida = false) {
  if (!vinculo || !permiso || sincronizando) return;
  sincronizando = true;
  pintarObsidian();
  const vuelta = async () => {
    const guardado = await conBase('readonly', (o) => o.get('vinculo')); // pudo cambiar en otra pestaña
    if (!guardado) {
      vinculo = null;
      return null;
    }
    vinculo = guardado;
    const antes = guardadoAhora();
    // Si las notas de este navegador se borraron, se empieza de nuevo en vez de vaciar la bóveda.
    if (!almacen.leer().notas.length && !almacen.leer().papelera.length) vinculo.estado = Obsidian.estadoNuevo();
    const r = await Obsidian.sincronizar({
      dir: vinculo.dir, almacen, estado: vinculo.estado, ocupadas: enUso, guardarEstado: guardarVinculo,
      confirmar: (plan) => {
        if (pedida) return confirmarPlan(plan);
        if (plan.motivo === 'primera' && !plan.enBoveda && !plan.tareas.length) return true;
        conexionError = 'Desaparecieron muchas notas de un lado. Toca «Sincronizar ahora» para decidir qué hacer.';
        return false;
      },
    });
    if (r) {
      Object.assign(vinculo, { ultima: Date.now(), esBoveda: r.esBoveda });
      await guardarVinculo();
      conexionError = '';
    }
    ultimoGuardado = r?.cambioApp ? guardadoAhora() : antes;
    return r;
  };
  try {
    const r = navigator.locks ? await navigator.locks.request('segundo-cerebro-obsidian', vuelta) : await vuelta();
    if (r) {
      ({ problemas } = r);
      const { nuevas, cambiadas, movidas, borradas, conflictos } = r.resumen;
      if (r.cambioApp) pintar();
      if (conflictos) avisar(`${cuantas(conflictos, 'nota cambió', 'notas cambiaron')} en la app y en Obsidian. Guardé las dos versiones: busca «conflicto».`);
      else if (problemas.length && pedida) avisar('Algunas notas no se pudieron sincronizar. Revisa el detalle en Ajustes.');
      else if (pedida) {
        const llegan = nuevas + cambiadas + movidas + borradas;
        avisar(llegan || r.escritas ? `Sincronizado: ${cuantas(llegan, 'cambio', 'cambios')} desde Obsidian y ${cuantas(r.escritas, 'cambio', 'cambios')} hacia Obsidian.` : 'Todo está al día con Obsidian.');
      }
    }
  } catch (e) {
    ultimoGuardado = guardadoAhora(); // no insistir hasta que algo cambie
    if (e.name === 'NotAllowedError') permiso = false;
    else {
      conexionError = e.name === 'QuotaExceededError' ? 'Tus notas de Obsidian no caben en el espacio que el navegador da a la app. No se cambió nada.'
        : e.name === 'NotFoundError' ? 'No se encontró la carpeta. Si la moviste, desconecta y vuelve a elegirla.'
          : e.espera ? '' : `No se pudo sincronizar. ${e.message}`;
      if (pedida && conexionError) avisar(conexionError);
    }
  } finally {
    sincronizando = false;
    pintarObsidian();
  }
}

// --- Conectar ---

// Donde no se puede conectar, los botones llevan a Ajustes, que explica qué hacer.
function verAjustesObsidian() {
  irA({ pantalla: 'ajustes' });
  $('seccion-obsidian').scrollIntoView({ block: 'center' });
}

async function conectarObsidian() {
  if (!puedeConectar) return verAjustesObsidian();
  let dir;
  try {
    dir = await showDirectoryPicker({ id: 'obsidian', mode: 'readwrite', startIn: 'documents' });
  } catch (e) {
    if (e.name === 'AbortError') return;
    verAjustesObsidian();
    mostrarError('ajustes-error', 'El navegador no dejó usar esa carpeta. Elige la carpeta de tu bóveda, no una más general.');
    return;
  }
  mostrarError('ajustes-error', '');
  if (!terminarEdicion()) return;
  vinculo = { dir, estado: Obsidian.estadoNuevo(), ultima: 0, esBoveda: false };
  permiso = true;
  conexionError = '';
  problemas = [];
  try {
    await guardarVinculo();
  } catch {
    vinculo = null;
    mostrarError('ajustes-error', 'Este navegador no puede recordar la carpeta, así que no se conectó.');
    return;
  }
  await sincronizarObsidian(true);
  if (vinculo && !vinculo.ultima) await olvidarVinculo(); // dijo que no, o falló: queda como antes
}

async function olvidarVinculo() {
  vinculo = null;
  await conBase('readwrite', (o) => o.delete('vinculo')).catch(() => {});
  pintarObsidian();
}

async function reconectarObsidian() {
  try {
    permiso = await vinculo.dir.requestPermission({ mode: 'readwrite' }) === 'granted';
  } catch {
    permiso = false;
  }
  pintarObsidian();
  if (permiso) await sincronizarObsidian(true);
  else avisar('Obsidian sigue en pausa. Tus notas de la app están bien.');
}

// El mismo botón conecta, reconecta o sincroniza, según haga falta.
function seguirConObsidian() {
  cerrarMenu();
  return !vinculo ? conectarObsidian() : permiso ? sincronizarObsidian(true) : reconectarObsidian();
}
for (const id of ['obsidian-conectar', 'obsidian-sincronizar', 'aviso-obsidian-seguir', 'menu-obsidian']) $(id).onclick = seguirConObsidian;

$('aviso-obsidian-despues').onclick = () => {
  try { localStorage.setItem(CLAVE_INVITACION, '1'); } catch { /* sin espacio: volverá a ofrecerlo */ }
  $('aviso-obsidian').hidden = true;
  avisar('Puedes conectarla cuando quieras desde el menú.');
};

$('obsidian-abrir').onclick = () => { location.href = `obsidian://open?vault=${encodeURIComponent(vinculo.dir.name)}`; };
$('lector-obsidian').onclick = async () => {
  const id = camino.at(-1);
  guardarEdicion(true);
  await Promise.race([sincronizarObsidian(), new Promise((r) => { setTimeout(r, 2000); })]); // que Obsidian abra lo último
  location.href = enlaceObsidian(id);
};
$('obsidian-copiar').onclick = async () => {
  try {
    await navigator.clipboard.writeText(DIRECCION);
    avisar('Dirección copiada. Pégala en Chrome.');
  } catch {
    avisar(`Escribe esta dirección en Chrome: ${DIRECCION}`);
  }
};

// Por qué no se puede conectar aquí, y adónde ir. En Android se puede abrir Chrome desde otro navegador.
function salida() {
  const ua = navigator.userAgent;
  const android = /Android/.test(ua);
  if (window !== top) return { texto: `Esta es la versión de prueba y no puede usar la carpeta de Obsidian. Abre la app completa en Chrome: ${DIRECCION}`, accion: 'Abrir la app completa', url: DIRECCION };
  if (/iPhone|iPad/.test(ua)) return { texto: 'En iPhone y iPad los navegadores no permiten usar la carpeta de Obsidian. Funciona en Android y en el computador.' };
  if (!isSecureContext) return { texto: `Para conectar Obsidian, abre la app en su propia dirección: ${DIRECCION}`, accion: 'Abrir la app', url: DIRECCION };
  if (android && !/; wv\)|SamsungBrowser|OPR\/|EdgA|Firefox|Brave/.test(ua) && !navigator.brave) return { texto: 'Tu versión de Chrome no permite usar carpetas. Actualízala en Play Store y vuelve a abrir la app.' };
  if (android) return { texto: 'Este navegador no permite usar la carpeta de Obsidian. Abre la app en Chrome.', accion: 'Abrir en Chrome', url: `intent://${DIRECCION.slice(8)}#Intent;scheme=https;package=com.android.chrome;end` };
  return { texto: 'Este navegador no permite usar la carpeta de Obsidian. Abre la app en Chrome o Edge.' };
}
$('obsidian-desconectar').onclick = () => preguntar('Las notas se quedan en la app y en Obsidian, pero los cambios dejarán de pasar de un lado al otro.', 'Desconectar', olvidarVinculo);

function pintarObsidian() {
  const conectada = !!vinculo;
  const nombre = !conectada ? 'Conectar con Obsidian' : permiso ? 'Sincronizar con Obsidian' : 'Reconectar Obsidian';
  $('menu-obsidian').textContent = sincronizando ? 'Sincronizando…' : nombre;
  $('menu-obsidian').disabled = sincronizando;
  let invitar = !conectada && cargado;
  try { invitar &&= !localStorage.getItem(CLAVE_INVITACION); } catch { /* se ofrece igual */ }
  invitar &&= pantalla === 'hoy';
  $('aviso-obsidian').hidden = !(invitar || (conectada && !permiso)) || camino.length > 0 || pantalla === 'ajustes';
  $('aviso-obsidian-texto').textContent = conectada ? 'Obsidian está en pausa. El navegador necesita tu permiso para volver a usar la carpeta.' : '¿Usas Obsidian? Conecta tu bóveda para tener aquí las mismas notas y carpetas.';
  $('aviso-obsidian-seguir').textContent = nombre;
  $('aviso-obsidian-despues').hidden = conectada;
  $('lector-obsidian').hidden = !camino.length || !enlaceObsidian(camino.at(-1));
  const otra = puedeConectar ? {} : salida();
  $('obsidian-otra').hidden = !otra.url;
  $('obsidian-otra').textContent = otra.accion ?? '';
  if (otra.url) $('obsidian-otra').href = otra.url;
  $('obsidian-copiar').hidden = puedeConectar;
  $('obsidian-ayuda').hidden = conectada || !puedeConectar;
  $('obsidian-abrir').hidden = !vinculo?.esBoveda;
  $('obsidian-conectar').hidden = conectada || !puedeConectar;
  $('obsidian-sincronizar').hidden = $('obsidian-desconectar').hidden = !conectada;
  $('obsidian-sincronizar').disabled = $('obsidian-desconectar').disabled = sincronizando;
  $('obsidian-sincronizar').textContent = permiso ? 'Sincronizar ahora' : 'Reconectar';
  $('obsidian-texto').textContent = conectada ? `Conectada con la carpeta «${vinculo.dir.name}» de este dispositivo.`
    : otra.texto ?? 'Usa las mismas notas y carpetas en las dos apps. Al tocar el botón, entra en la carpeta de tu bóveda, elige «Usar esta carpeta» y acepta el permiso.';
  $('obsidian-estado').textContent = !conectada ? ''
    : sincronizando ? 'Sincronizando…'
      : !permiso ? 'En pausa: falta tu permiso para usar la carpeta.'
        : conexionError || (vinculo.ultima ? `Última sincronización: ${new Date(vinculo.ultima).toLocaleString('es', { dateStyle: 'medium', timeStyle: 'short' })}.` : '');
  $('obsidian-problemas').hidden = !conectada || !problemas.length;
  $('obsidian-problemas').querySelector('summary').textContent = cuantas(problemas.length, 'nota sin sincronizar', 'notas sin sincronizar');
  $('obsidian-problemas').querySelector('ul').replaceChildren(...problemas.slice(0, 50).map((p) => crear('li', { textContent: `${p.ruta}: ${p.mensaje}` })));
}

// Dirección que abre la nota en Obsidian, si ya tiene archivo.
function enlaceObsidian(id) {
  const m = vinculo?.esBoveda && vinculo.estado.notas[id];
  return m ? `obsidian://open?vault=${encodeURIComponent(vinculo.dir.name)}&file=${encodeURIComponent(m.ruta.replace(/\.md$/i, ''))}` : '';
}

// --- Cuándo se sincroniza sola: al abrir la app, al volver a ella, al salir y tras cada cambio ---

document.addEventListener('visibilitychange', () => sincronizarObsidian());
addEventListener('focus', () => { if (Date.now() - (vinculo?.ultima ?? 0) > CADA) sincronizarObsidian(); });
setInterval(() => {
  if (vinculo && permiso && !document.hidden && !document.querySelector('dialog[open]') && guardadoAhora() !== ultimoGuardado) sincronizarObsidian();
}, CADA);

document.addEventListener('DOMContentLoaded', async () => {
  try {
    vinculo = puedeConectar ? await conBase('readonly', (o) => o.get('vinculo')) ?? null : null;
    permiso = !!vinculo && await vinculo.dir.queryPermission({ mode: 'readwrite' }) === 'granted';
  } catch {
    vinculo = null;
  }
  cargado = true;
  pintarObsidian();
  sincronizarObsidian();
});
