'use strict';

// Calendario para elegir una fecha al escribir una nota. Es propio porque el
// del navegador no se puede abrir desde un botón cuando la app va dentro de otra página.

let calendario = null; // { mes, elegida, alElegir, cursor, usada }

function elegirFecha(elegida, alElegir) {
  calendario = { mes: (elegida || hoyIso()).slice(0, 7), elegida, alElegir, cursor: [campo.selectionStart, campo.selectionEnd] };
  pintarCalendario();
  $('dialogo-calendario').showModal();
  enfocarDia(elegida || hoyIso());
}

const enfocarDia = (iso) => $('calendario-dias').querySelector(`[data-dia="${iso}"]`)?.focus();

function pintarCalendario() {
  const { mes, elegida } = calendario;
  const primero = aFecha(mes);
  const antes = (primero.getDay() + 6) % 7; // la semana parte el lunes
  const cuantos = new Date(primero.getFullYear(), primero.getMonth() + 1, 0).getDate();
  $('calendario-mes').textContent = nombreMes(mes, true);
  $('calendario-dias').replaceChildren(
    ...['lu', 'ma', 'mi', 'ju', 'vi', 'sá', 'do'].map((d) => crear('span', { textContent: d, ariaHidden: 'true' })),
    ...Array.from({ length: cuantos }, (_, i) => {
      const iso = `${mes}-${String(i + 1).padStart(2, '0')}`;
      const b = boton(i + 1, () => usarFecha(iso), {
        etiqueta: aFecha(iso).toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }),
      });
      b.dataset.dia = iso;
      if (i === 0) b.style.gridColumnStart = antes + 1;
      if (iso === hoyIso()) b.setAttribute('aria-current', 'date');
      if (iso === elegida) b.classList.add('principal');
      marcarTurno(b, iso);
      return b;
    }),
  );
}

function usarFecha(iso) {
  calendario.usada = true;
  $('dialogo-calendario').close();
  calendario.alElegir(iso);
}

function cambiarMes(salto) {
  const f = aFecha(calendario.mes);
  calendario.mes = aIso(new Date(f.getFullYear(), f.getMonth() + salto, 1)).slice(0, 7);
  pintarCalendario();
}
$('calendario-antes').onclick = () => cambiarMes(-1);
$('calendario-despues').onclick = () => cambiarMes(1);
$('calendario-hoy').onclick = () => usarFecha(hoyIso());
$('calendario-cancelar').onclick = () => $('dialogo-calendario').close();
// Si no se eligió, se sigue escribiendo donde estaba el cursor.
$('dialogo-calendario').onclose = () => {
  if (calendario.usada || !edicion) return;
  campo.focus({ preventScroll: true });
  campo.setSelectionRange(...calendario.cursor);
};

// Con el teclado, las flechas recorren los días y pasan de mes.
$('calendario-dias').onkeydown = (e) => {
  const salto = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
  if (!salto || !e.target.dataset.dia) return;
  e.preventDefault();
  const f = aFecha(e.target.dataset.dia);
  const iso = aIso(new Date(f.getFullYear(), f.getMonth(), f.getDate() + salto));
  if (!iso.startsWith(calendario.mes)) {
    calendario.mes = iso.slice(0, 7);
    pintarCalendario();
  }
  enfocarDia(iso);
};

// --- Botón «Fecha» del editor ---

// La fecha que se cambia: la que toca el cursor o, en una tarea, la que ya tiene.
function fechaEnCursor() {
  const { value, selectionStart: a, selectionEnd: b } = campo;
  const inicio = value.lastIndexOf('\n', a - 1) + 1;
  const linea = value.slice(inicio).split('\n', 1)[0];
  const fechas = [...linea.matchAll(/📅\uFE0F?\s*(\d{4}-\d{2}-\d{2})(?!\d)/gu)]
    .map((m) => ({ ini: inicio + m.index, fin: inicio + m.index + m[0].length, iso: m[1] }));
  return fechas.find((f) => a >= f.ini && b <= f.fin)
    ?? (/^\s*(?:[-*+]|\d+[.)])\s+\[[ xX]\]/.test(linea) && a === b ? fechas[0] : undefined);
}

function ponerFechaEnNota() {
  const previa = fechaEnCursor();
  const lugar = previa ?? { ini: campo.selectionStart, fin: campo.selectionEnd };
  const valida = previa && aIso(aFecha(previa.iso)) === previa.iso;
  elegirFecha(valida ? previa.iso : '', (iso) => escribirFecha(iso, lugar));
}

// Cambia la fecha que ya está en el lugar o agrega una nueva, separada de las palabras vecinas.
function escribirFecha(iso, lugar = fechaEnCursor() ?? { ini: campo.selectionStart, fin: campo.selectionEnd }) {
  const nueva = !lugar.iso;
  const antes = nueva && /\S$/.test(campo.value.slice(0, lugar.ini)) ? ' ' : '';
  const despues = nueva && /^[\p{L}\p{N}]/u.test(campo.value.slice(lugar.fin)) ? ' ' : '';
  escribir(lugar.ini, lugar.fin, `${antes}📅 ${iso}${despues}`);
}
