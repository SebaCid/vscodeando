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

  // Prepararlos es lento y el editor muestra muchas fechas: se guardan.
  const escritores = {};

  // conAnio: false lo omite, para fechas del año en curso.
  function mostrar(f, formato, conAnio = true) {
    if (!/\W/.test(formato)) {
      const clave = `${formato} ${conAnio}`;
      escritores[clave] ??= new Intl.DateTimeFormat('es', { day: 'numeric', month: formato === 'largo' ? 'long' : 'short', ...(conAnio && { year: 'numeric' }) });
      return escritores[clave].format(f);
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

  // En meses y años se queda en el último día si el mes de llegada es más corto.
  function sumar(f, n, unidad) {
    if (unidad === 'dia' || unidad === 'semana') return new Date(f.getFullYear(), f.getMonth(), f.getDate() + n * (unidad === 'semana' ? 7 : 1));
    const mes = f.getMonth() + n * (unidad === 'año' ? 12 : 1);
    const ultimo = new Date(f.getFullYear(), mes + 1, 0).getDate();
    return new Date(f.getFullYear(), mes, Math.min(f.getDate(), ultimo));
  }

  const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

  // Entiende «15/8», «15/8/2027», «2027-08-15», «15 de agosto» y «en 10 días».
  // Sin año es la próxima vez que llega ese día. Devuelve null si no es una fecha.
  function interpretar(texto, hoy, formato = '') {
    const t = texto.trim().toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '');
    let m = /^(en|hace) (\d{1,3}) (dia|semana|mes|ano)(?:e?s)?$/.exec(t);
    if (m) return sumar(hoy, m[1] === 'en' ? Number(m[2]) : -m[2], m[3] === 'ano' ? 'año' : m[3]);
    let a, mes, d;
    if ((m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(t))) [, a, mes, d] = m;
    else if ((m = /^(\d{1,2})[-/.](\d{1,2})(?:[-/.](\d{4}|\d{2}))?$/.exec(t))) {
      [, d, mes, a] = m;
      if (/m.*d/.test(formato)) [d, mes] = [mes, d]; // se escribe en el orden elegido en Ajustes
    } else if ((m = /^(\d{1,2}) (?:de )?([a-z]{3,})(?: (?:de )?(\d{4}))?$/.exec(t))) {
      [, d, , a] = m;
      mes = MESES.findIndex((x) => x.startsWith(m[2].replace(/^set/, 'sept'))) + 1;
    } else return null;
    const enAnio = (anio) => {
      const f = new Date(anio, mes - 1, d);
      return f.getMonth() === mes - 1 && f.getDate() === Number(d) ? f : null;
    };
    if (a) return enAnio(a.length === 2 ? 2000 + Number(a) : Number(a));
    const inicio = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate());
    // Hasta ocho años, por el 29 de febrero.
    for (let i = 0; i <= 8; i++) {
      const f = enAnio(hoy.getFullYear() + i);
      if (f && f >= inicio) return f;
    }
    return null;
  }

  const api = { FORMATOS, mostrar, enTexto, sumar, interpretar };
  if (typeof module !== 'undefined') module.exports = api;
  else raiz.Fechas = api;
})(globalThis);
