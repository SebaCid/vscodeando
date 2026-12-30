'use strict';

// Conexión con Obsidian en pantalla (la lógica está en obsidian.js). La carpeta
// elegida y lo que se sabe de ella se guardan en IndexedDB, porque localStorage
// no puede guardar una carpeta.

const puedeConectar = typeof showDirectoryPicker === 'function' && isSecureContext && window === top;
const CADA = 5000; // cada cuánto se mira si hay algo nuevo que llevar a la bóveda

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

async function conectarObsidian() {
  let dir;
  try {
    dir = await showDirectoryPicker({ id: 'obsidian', mode: 'readwrite', startIn: 'documents' });
  } catch (e) {
    if (e.name !== 'AbortError') mostrarError('ajustes-error', 'El navegador no dejó usar esa carpeta. Elige la carpeta de tu bóveda, no una más general.');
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

$('obsidian-conectar').onclick = conectarObsidian;
$('obsidian-sincronizar').onclick = () => (permiso ? sincronizarObsidian(true) : reconectarObsidian());
$('aviso-obsidian-seguir').onclick = reconectarObsidian;
$('obsidian-desconectar').onclick = () => preguntar('Las notas se quedan en la app y en Obsidian, pero los cambios dejarán de pasar de un lado al otro.', 'Desconectar', olvidarVinculo);

function pintarObsidian() {
  const conectada = !!vinculo;
  $('aviso-obsidian').hidden = !conectada || permiso || camino.length > 0 || pantalla === 'ajustes';
  $('obsidian-conectar').hidden = conectada || !puedeConectar;
  $('obsidian-sincronizar').hidden = $('obsidian-desconectar').hidden = !conectada;
  $('obsidian-sincronizar').disabled = $('obsidian-desconectar').disabled = sincronizando;
  $('obsidian-sincronizar').textContent = permiso ? 'Sincronizar ahora' : 'Reconectar';
  $('obsidian-texto').textContent = conectada ? `Conectada con la carpeta «${vinculo.dir.name}» de este dispositivo.`
    : puedeConectar ? 'Usa las mismas notas y carpetas en las dos apps. Elige la carpeta de tu bóveda en este dispositivo.'
      : 'Aquí el navegador no permite usar carpetas. Abre la app con Chrome, en Android o en el computador, desde su propia dirección https.';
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
  pintarObsidian();
  sincronizarObsidian();
});
