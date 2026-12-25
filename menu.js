'use strict';

// Menú lateral: árbol de carpetas, bases y notas. Usa las funciones de app.js.

const CLAVE_MENU = 'segundo-cerebro-menu';
const enTelefono = matchMedia('(max-width: 720px)');
let menu = { abiertas: [], oculto: false };
try {
  menu = { ...menu, ...JSON.parse(localStorage.getItem(CLAVE_MENU)) };
} catch { /* solo se pierde qué carpetas estaban abiertas */ }

function recordarMenu() {
  try {
    localStorage.setItem(CLAVE_MENU, JSON.stringify(menu));
  } catch { /* sin espacio: el menú funciona igual, pero no se recuerda */ }
}

function abrirCarpeta(id, abierta = true) {
  menu.abiertas = menu.abiertas.filter((x) => x !== id);
  if (abierta) menu.abiertas.push(id);
  recordarMenu();
}

// Despliega las carpetas que llevan hasta la indicada.
function mostrarEnMenu(carpetaId) {
  for (const c of Carpetas.ruta(datos, carpetaId)) abrirCarpeta(c.id);
}

// Muestra una carpeta (null = todas las notas) o una base en el panel principal.
function irA({ carpetaId = null, baseId = null }) {
  if (!terminarEdicion()) return;
  camino = [];
  baseActiva = baseId;
  carpetaActiva = carpetaId;
  $('buscador').value = '';
  pintar();
  scrollTo(0, 0);
}

// Donde queda lo nuevo: la carpeta que se ve, o la de la nota o base abierta.
const carpetaAbierta = () => {
  if (camino.length) return notaPorId(camino.at(-1)).carpetaId;
  return baseActiva === null ? carpetaActiva : baseActual().carpetaId;
};

const opcionesCarpeta = () => [['', 'Sin carpeta'],
  ...Carpetas.enOrden(datos).map((c) => [c.id, '\u00a0\u00a0\u00a0'.repeat(c.nivel) + c.nombre])];

function llenarCarpetas(select, valor) {
  select.replaceChildren(...opcionesCarpeta().map(([v, t]) => crear('option', { value: v, textContent: t })));
  select.value = valor ?? '';
}

// --- Árbol ---

function filaMenu(tipo, id, nombre, alPulsar, { actual, icono, extra = [] }) {
  const b = crear('button', { type: 'button', className: 'nodo', title: nombre, onclick: alPulsar },
    ...(icono ? [icono] : []), crear('span', { className: 'nombre', textContent: nombre }));
  b.dataset.clave = `${tipo}:${id}`;
  if (actual) b.setAttribute('aria-current', 'true');
  const fila = crear('div', { className: 'rama' }, b, ...extra);
  if (id !== null) {
    fila.draggable = true;
    fila.ondragstart = (e) => {
      e.dataTransfer.setData('text/x-menu', `${tipo}:${id}`);
      e.dataTransfer.effectAllowed = 'move';
    };
  }
  return fila;
}

const colorear = (el, carpetaId) => {
  const color = Carpetas.color(datos, carpetaId);
  if (color !== undefined) el.dataset.color = color;
  return el;
};

function contenidoCarpeta(carpetaId) {
  const orden = (a, b) => a[0].localeCompare(b[0], 'es', { numeric: true, sensitivity: 'base' });
  const bases = datos.bases.filter((b) => b.carpetaId === carpetaId).map((b) => [b.nombre, b]).sort(orden);
  const notas = datos.notas.filter((n) => !n.baseId && n.carpetaId === carpetaId).map((n) => [resumen(n).titulo, n]).sort(orden);
  return [
    ...Carpetas.hijas(datos, carpetaId).map(ramaCarpeta),
    ...bases.map(([nombre, b]) => crear('li', {}, filaMenu('base', b.id, nombre, () => { cerrarMenu(); irA({ baseId: b.id }); }, {
      actual: !camino.length && baseActiva === b.id,
      icono: colorear(crear('span', { className: 'icono-base', ariaHidden: 'true' }), carpetaId),
    }))),
    ...notas.map(([titulo, n]) => crear('li', {}, filaMenu('nota', n.id, titulo, () => {
      cerrarMenu();
      if (!terminarEdicion()) return;
      camino = [];
      abrirNota(n.id);
    }, { actual: camino.at(-1) === n.id }))),
  ];
}

function ramaCarpeta(c) {
  const abierta = menu.abiertas.includes(c.id);
  const actual = !camino.length && baseActiva === null && carpetaActiva === c.id;
  const flecha = boton('', () => { abrirCarpeta(c.id, !abierta); pintarMenu(); },
    { clase: 'flecha', etiqueta: `${abierta ? 'Cerrar' : 'Abrir'} ${c.nombre}`, clave: `flecha:${c.id}` });
  flecha.setAttribute('aria-expanded', abierta);
  const fila = filaMenu('carpeta', c.id, c.nombre, () => {
    abrirCarpeta(c.id, !(actual && abierta)); // un segundo toque la cierra
    irA({ carpetaId: c.id });
  }, {
    actual,
    icono: colorear(crear('span', { className: 'punto' }), c.id),
    extra: [boton('⋯', () => abrirDialogoCarpeta(c), { clase: 'mas', etiqueta: `Opciones de ${c.nombre}`, clave: `mas:${c.id}` })],
  });
  fila.prepend(flecha);
  const li = crear('li', {}, fila);
  if (abierta) {
    const dentro = contenidoCarpeta(c.id);
    li.append(dentro.length ? crear('ul', {}, ...dentro) : crear('p', { className: 'vacia', textContent: 'Vacía' }));
  }
  recibir(li, c.id, fila);
  return li;
}

// Permite soltar carpetas, bases y notas sobre un elemento del árbol.
function recibir(el, carpetaId, marca) {
  const sirve = (e) => e.dataTransfer.types.includes('text/x-menu');
  el.ondragover = (e) => {
    if (!sirve(e)) return;
    e.preventDefault();
    e.stopPropagation();
    for (const otro of document.querySelectorAll('.soltar')) if (otro !== marca) otro.classList.remove('soltar');
    marca.classList.add('soltar');
  };
  el.ondrop = (e) => {
    if (!sirve(e)) return;
    e.preventDefault();
    e.stopPropagation();
    marca.classList.remove('soltar');
    const [tipo, id] = e.dataTransfer.getData('text/x-menu').split(':');
    mover(tipo, id, carpetaId);
  };
}
document.addEventListener('dragend', () => document.querySelector('.soltar')?.classList.remove('soltar'));

function mover(tipo, id, carpetaId) {
  const cambio = {
    nota: (d) => Carpetas.moverNota(d, id, carpetaId),
    base: (d) => Carpetas.moverBase(d, id, carpetaId),
    carpeta: (d) => Carpetas.editar(d, id, { nombre: Carpetas.buscar(d, id)?.nombre, padreId: carpetaId }),
  }[tipo];
  if (intentar('menu-error', () => almacen.cambiar(cambio)) && carpetaId) mostrarEnMenu(carpetaId);
  pintar();
}

function pintarMenu() {
  const todas = filaMenu('todas', null, 'Todas las notas', () => { cerrarMenu(); irA({}); },
    { actual: !camino.length && baseActiva === null && carpetaActiva === null,
      extra: [crear('span', { className: 'cantidad', textContent: datos.notas.length })] });
  repintar($('arbol'), crear('li', {}, todas), ...contenidoCarpeta(null));
}
recibir($('menu'), null, $('arbol'));

// --- Abrir y cerrar el menú ---

function aplicarMenu() {
  const visible = enTelefono.matches ? document.body.classList.contains('menu-abierto') : !menu.oculto;
  document.body.classList.toggle('sin-menu', !visible);
  $('alternar-menu').setAttribute('aria-expanded', visible);
  document.querySelector('main').inert = enTelefono.matches && visible;
  $('fondo-menu').hidden = !(enTelefono.matches && visible);
}

function cerrarMenu() {
  if (!enTelefono.matches || !document.body.classList.contains('menu-abierto')) return;
  document.body.classList.remove('menu-abierto');
  aplicarMenu();
  $('alternar-menu').focus({ preventScroll: true });
}

$('alternar-menu').onclick = () => {
  if (enTelefono.matches) {
    if (document.body.classList.contains('menu-abierto')) return cerrarMenu();
    document.body.classList.add('menu-abierto');
    aplicarMenu();
    $('arbol').querySelector('button').focus({ preventScroll: true });
  } else {
    menu.oculto = !menu.oculto;
    recordarMenu();
    aplicarMenu();
  }
  if (baseActual()) pintarContenido(); // los gráficos usan el ancho disponible
};
$('fondo-menu').onclick = cerrarMenu;
enTelefono.addEventListener('change', () => { document.body.classList.remove('menu-abierto'); aplicarMenu(); });
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || document.querySelector('dialog[open], :popover-open')) return;
  if (document.body.classList.contains('menu-abierto')) cerrarMenu();
  else if (camino.length && !e.target.matches('input, select, textarea')) cerrarLector();
});
aplicarMenu();

// --- Botón «+ Nuevo»: nota, carpeta o base de datos ---

for (const b of document.querySelectorAll('.abrir-nuevo')) {
  b.addEventListener('click', () => { // junto al botón, sin salirse de la pantalla
    const r = b.getBoundingClientRect();
    const { style } = $('menu-nuevo');
    style.left = `${Math.min(r.left, innerWidth - 256)}px`;
    style.top = r.bottom + 170 < innerHeight ? `${r.bottom + 6}px` : 'auto';
    style.bottom = r.bottom + 170 < innerHeight ? 'auto' : `${innerHeight - r.top + 6}px`;
  });
}
const alElegir = (accion) => () => { $('menu-nuevo').hidePopover(); accion(); };
$('nueva').onclick = alElegir(() => { cerrarMenu(); nuevaNota(); });
$('nueva-carpeta').onclick = alElegir(() => abrirDialogoCarpeta(null));
$('nueva-base').onclick = alElegir(() => { cerrarMenu(); abrirDialogoBase(null); });

// --- Crear, renombrar, mover y borrar carpetas ---

let carpetaEditada = null;

function abrirDialogoCarpeta(c) {
  carpetaEditada = c;
  mostrarError('carpeta-error', '');
  $('carpeta-titulo').textContent = c ? `Carpeta ${c.nombre}` : 'Nueva carpeta';
  $('carpeta-nombre').value = c ? c.nombre : '';
  const excluidas = c ? Carpetas.conDescendientes(datos, c.id) : new Set();
  llenarCarpetas($('carpeta-padre'), c ? c.padreId : carpetaAbierta());
  $('carpeta-padre').options[0].textContent = 'Ninguna (primer nivel)';
  for (const o of [...$('carpeta-padre').options]) if (excluidas.has(o.value)) o.remove();
  $('carpeta-borrar').hidden = !c;
  $('carpeta-guardar').textContent = c ? 'Guardar' : 'Crear';
  $('dialogo-carpeta').showModal();
  $('carpeta-nombre').focus();
}

$('carpeta-cancelar').onclick = () => $('dialogo-carpeta').close();
$('form-carpeta').onsubmit = (e) => {
  e.preventDefault();
  const cambios = { nombre: $('carpeta-nombre').value, padreId: $('carpeta-padre').value || null };
  let nueva;
  if (!intentar('carpeta-error', () => {
    nueva = almacen.cambiar((d) => (carpetaEditada ? Carpetas.editar(d, carpetaEditada.id, cambios) : Carpetas.crear(d, cambios)));
  })) return;
  $('dialogo-carpeta').close();
  pintar();
  mostrarEnMenu(nueva ? nueva.id : cambios.padreId);
  if (nueva) irA({ carpetaId: nueva.id });
  else pintarMenu();
};
$('carpeta-borrar').onclick = () => {
  if (!intentar('carpeta-error', () => almacen.cambiar((d) => Carpetas.borrar(d, carpetaEditada.id)))) return;
  $('dialogo-carpeta').close();
  pintar();
};
