// Cómo se muestran las fechas. Se guardan siempre como AAAA-MM-DD, que es lo que
// entienden Obsidian, la pantalla Hoy y los calendarios.
(function (raiz) {
  'use strict';

  const FORMATOS = {
    corto: 'día, mes abreviado y año',
    largo: 'día, mes completo y año',
    'd/m/a': 'día/mes/año',
    'd-m-a': 'día-mes-año',
    'd.m.a': 'día.mes.año',
    'm/d/a': 'mes/día/año',
    'a-m-d': 'año-mes-día',
    'a/m/d': 'año/mes/día',
  };
  const MARCA = /📅\uFE0F?\s*(\d{4})-(\d{2})-(\d{2})(?!\d)/gu;

  // conAnio: false lo omite, para fechas del año en curso.
  function mostrar(f, formato, conAnio = true) {
    if (!/\W/.test(formato)) {
      return f.toLocaleDateString('es', { day: 'numeric', month: formato === 'largo' ? 'long' : 'short', ...(conAnio && { year: 'numeric' }) });
    }
    const partes = {
      d: String(f.getDate()).padStart(2, '0'),
      m: String(f.getMonth() + 1).padStart(2, '0'),
      a: String(f.getFullYear()).padStart(4, '0'),
    };
    const separador = formato[1];
    return formato.split(separador).filter((p) => conAnio || p !== 'a').map((p) => partes[p]).join(separador);
  }

  // Cambia cada «📅 2026-12-31» de un texto. Una fecha que no existe queda como se escribió.
  const enTexto = (texto, formato) => texto.replace(MARCA, (todo, a, m, d) => {
    const f = new Date(a, m - 1, d);
    return f.getMonth() === m - 1 && f.getDate() === Number(d) ? `📅 ${mostrar(f, formato)}` : todo;
  });

  const api = { FORMATOS, mostrar, enTexto };
  if (typeof module !== 'undefined') module.exports = api;
  else raiz.Fechas = api;
})(globalThis);
