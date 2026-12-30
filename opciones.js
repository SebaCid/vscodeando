'use strict';

// Menú de una nota, carpeta o base: se abre al mantenerla presionada
// (arrastrar.js) o con el botón derecho del mouse. Es un diálogo para que siga
// abierto al levantar el dedo, aunque Android mueva el foco o simule un clic: se
// cierra al elegir, al tocar fuera o con «volver».

let opcion = null; // { el, tipo, id, nombre } del elemento con el menú abierto

// aire: con el dedo, el menú se abre un poco más allá para que no lo tape.
function abrirOpciones(el, x, y, aire = 24) {
  cerrarOpciones();
  tocoFuera = false;
  const [tipo, id] = el.dataset.mover.split(':');
  const deBase = tipo === 'nota' && notaPorId(id).baseId;
  opcion = { el, tipo, id, nombre: el.dataset.nombre };
  $('opciones-nombre').textContent = opcion.nombre;
  $('opcion-nota-texto').textContent = tipo === 'base' ? 'Crear nueva entrada' : 'Crear nueva nota';
  $('opcion-mover').disabled = !!deBase;
  $('opcion-mover-texto').textContent = deBase ? 'Se mueve con su base' : '';
  $('opcion-mover').ariaLabel = $('opcion-mover').title = deBase ? 'Se mueve con su base' : 'Mover a…';
  $('opcion-obsidian').hidden = tipo !== 'nota' || !enlaceObsidian(id);
  el.classList.add('elegido');
  const m = $('menu-opciones');
  m.showModal();
  anclar(m, juntoAlPunto(el, x, y), { aire });
}

function cerrarOpciones() {
  if ($('menu-opciones').open) $('menu-opciones').close();
  document.querySelector('.elegido')?.classList.remove('elegido');
}
// Con «volver» o Escape lo cierra el navegador. El evento llega después: puede haberse abierto otro.
$('menu-opciones').onclose = () => { if (!$('menu-opciones').open) cerrarOpciones(); };

// Solo cuenta como tocar fuera un toque que empezó y terminó fuera con el menú ya abierto.
let tocoFuera = false;
const esFuera = (e) => {
  const r = $('menu-opciones').getBoundingClientRect();
  return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
};
$('menu-opciones').onpointerdown = (e) => { tocoFuera = esFuera(e); };
$('menu-opciones').onclick = (e) => {
  if (tocoFuera && e.target === $('menu-opciones') && esFuera(e)) cerrarOpciones();
};

document.addEventListener('contextmenu', (e) => {
  if ($('menu-opciones').open) return e.preventDefault();
  const el = e.target.closest?.('[data-mover]');
  if (arrastre || !el) return; // con el dedo lo abre arrastrar.js
  e.preventDefault();
  abrirOpciones(el, e.clientX, e.clientY, 4);
});

const alOpcion = (accion) => () => {
  const { el, tipo, id, nombre } = opcion;
  cerrarOpciones();
  accion({ tipo, id, nombre, error: el.closest('#menu') ? 'menu-error' : 'error' });
};

// Lo nuevo queda dentro de la carpeta, o junto a la nota o la base.
const lugarDe = ({ tipo, id }) => (tipo === 'carpeta' ? id
  : (tipo === 'base' ? datos.bases.find((b) => b.id === id) : notaPorId(id)).carpetaId);

$('opcion-carpeta').onclick = alOpcion((o) => abrirDialogoCarpeta(null, lugarDe(o)));
$('opcion-nota').onclick = alOpcion((o) => {
  const carpetaId = lugarDe(o);
  cerrarMenu();
  if (!terminarEdicion()) return;
  camino = [];
  nuevaNota({ carpetaId, baseId: o.tipo === 'base' ? o.id : '' });
});

function elegirDestino({ tipo, id, nombre }) {
  const actual = tipo === 'carpeta' ? Carpetas.buscar(datos, id).padreId : lugarDe({ tipo, id });
  const propias = tipo === 'carpeta' ? Carpetas.conDescendientes(datos, id) : new Set();
  const destino = (carpetaId, texto, nivel, icono) => {
    const b = crear('button', { type: 'button', disabled: carpetaId === actual, onclick: () => {
      if (mover(tipo, id, carpetaId, 'mover-error')) $('dialogo-mover').close();
    } }, ...(icono ? [icono] : []), crear('span', { className: 'nombre', textContent: texto }),
    ...(carpetaId === actual ? [crear('span', { className: 'suave', textContent: 'Aquí está' })] : []));
    b.style.paddingLeft = `${12 + nivel * 20}px`;
    return crear('li', {}, b);
  };
  mostrarError('mover-error', '');
  $('mover-titulo').textContent = `Mover «${nombre}» a`;
  $('mover-destinos').replaceChildren(
    destino(null, tipo === 'carpeta' ? 'Primer nivel' : 'Sin carpeta', 0),
    ...Carpetas.enOrden(datos, actual).filter((c) => !propias.has(c.id))
      .map((c) => destino(c.id, c.nombre, c.nivel, colorear(crear('span', { className: 'punto' }), c.id))),
  );
  $('dialogo-mover').showModal();
}
$('opcion-mover').onclick = alOpcion(elegirDestino);

function moverNotaAbierta() {
  const { id, titulo, baseId } = notaPorId(camino.at(-1));
  if (baseId) avisar('Esta nota se mueve con su base de datos.');
  else elegirDestino({ tipo: 'nota', id, nombre: titulo || 'Sin título' });
}
$('mover-cancelar').onclick = () => $('dialogo-mover').close();

$('opcion-obsidian').onclick = alOpcion(({ id }) => { location.href = enlaceObsidian(id); });

$('opcion-eliminar').onclick = alOpcion(({ tipo, id, nombre, error }) => {
  if (!guardarEdicion(true)) return cerrarMenu(); // el motivo se muestra en la nota
  if (tipo === 'carpeta') return borrarCarpeta(Carpetas.buscar(datos, id), error);
  const bien = tipo === 'base'
    ? tirar(error, (d) => Papelera.tirarBase(d, id), `La base «${nombre}» está en la papelera. Sus notas siguen aquí.`)
    : tirar(error, (d) => Papelera.tirarNota(d, id), `La nota «${nombre}» está en la papelera.`);
  if (bien) pintar();
});
