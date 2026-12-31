'use strict';

// Pantallas de las bases de datos: vistas, sus ajustes y las propiedades.
// Usa las funciones comunes de app.js ($, crear, intentar, pintar…).

const vistaElegida = new Map(); // base -> vista abierta
const mesVisto = new Map(); // vista de calendario -> «AAAA-MM»

const baseActual = () => datos.bases.find((b) => b.id === baseActiva);
const vistaActual = () => {
  const b = baseActual();
  return b.vistas.find((v) => v.id === vistaElegida.get(b.id)) ?? b.vistas[0];
};
const nombreVista = (v) => v.nombre || Bases.VISTAS[v.tipo];
const notaPorId = (id) => datos.notas.find((n) => n.id === id);

const aFecha = (iso) => { const [a, m, d = 1] = iso.split('-').map(Number); return new Date(a, m - 1, d); };
const aIso = (f) => [f.getFullYear(), f.getMonth() + 1, f.getDate()].map((n, i) => String(n).padStart(i ? 2 : 4, '0')).join('-');
const numero = (n) => n.toLocaleString('es', { maximumFractionDigits: 2 });
const nombreMes = (mes, largo) => aFecha(mes).toLocaleDateString('es', { month: largo ? 'long' : 'short', year: 'numeric' });

// Reemplaza el contenido sin perder el foco, lo desplegado ni el desplazamiento.
function repintar(contenedor, ...hijos) {
  const foco = contenedor.contains(document.activeElement) && document.activeElement.dataset.clave;
  const abiertos = [...contenedor.querySelectorAll('details[open][data-clave]')].map((d) => d.dataset.clave);
  const izquierda = contenedor.firstElementChild?.scrollLeft;
  contenedor.replaceChildren(...hijos.filter(Boolean));
  const buscar = (clave) => contenedor.querySelector(`[data-clave="${CSS.escape(clave)}"]`);
  for (const clave of abiertos) buscar(clave)?.setAttribute('open', '');
  if (izquierda && contenedor.firstElementChild) contenedor.firstElementChild.scrollLeft = izquierda;
  if (foco) buscar(foco)?.focus({ preventScroll: true });
}

function boton(texto, alPulsar, { clave, etiqueta, clase = '' } = {}) {
  const b = crear('button', { type: 'button', textContent: texto, className: clase, onclick: alPulsar });
  if (clave) b.dataset.clave = clave;
  if (etiqueta) b.setAttribute('aria-label', etiqueta);
  return b;
}

function desplegable(opciones, valor, alCambiar, { clave, etiqueta } = {}) {
  const s = crear('select', {}, ...opciones.map(([v, t]) => crear('option', { value: v, textContent: t })));
  s.value = valor ?? '';
  s.onchange = () => alCambiar(s.value);
  if (clave) s.dataset.clave = clave;
  if (etiqueta) s.setAttribute('aria-label', etiqueta);
  return s;
}

function ficha(opcion) {
  const f = crear('span', { className: 'ficha', textContent: opcion.nombre });
  f.dataset.tono = opcion.color;
  return f;
}

// --- Valores de las propiedades ---

// Control para editar un valor. Avisa del cambio al terminar de escribir.
function controlValor(prop, valor, alCambiar, { clave, etiqueta = prop.nombre } = {}) {
  const opciones = prop.opciones ?? [];
  if (prop.tipo === 'seleccion') {
    return desplegable([['', '—'], ...opciones.map((o) => [o.id, o.nombre])], valor, alCambiar, { clave, etiqueta });
  }
  if (prop.tipo === 'multiple') {
    const elegidas = new Set(valor);
    const titulo = crear('summary');
    const mostrar = () => {
      const f = opciones.filter((o) => elegidas.has(o.id)).map(ficha);
      titulo.replaceChildren(...(f.length ? f : ['—']));
    };
    mostrar();
    const d = crear('details', { className: 'multiple' }, titulo, ...opciones.map((o) => {
      const c = crear('input', { type: 'checkbox', checked: elegidas.has(o.id) });
      c.dataset.clave = `${clave}/${o.id}`;
      c.onchange = () => {
        if (c.checked) elegidas.add(o.id); else elegidas.delete(o.id);
        mostrar();
        alCambiar([...elegidas]);
      };
      return crear('label', { className: 'opcion' }, c, ficha(o));
    }));
    if (!opciones.length) d.append(crear('p', { className: 'ayuda', textContent: 'Agrega opciones en Propiedades.' }));
    titulo.setAttribute('aria-label', `${etiqueta}: ${opciones.filter((o) => elegidas.has(o.id)).map((o) => o.nombre).join(', ') || 'sin valor'}`);
    d.dataset.clave = clave;
    titulo.dataset.clave = `${clave}/titulo`;
    return d;
  }
  const i = crear('input', { autocomplete: 'off' });
  i.setAttribute('aria-label', etiqueta);
  if (clave) i.dataset.clave = clave;
  if (prop.tipo === 'casilla') {
    i.type = 'checkbox';
    i.checked = !!valor;
    i.onchange = () => alCambiar(i.checked);
    return i;
  }
  if (prop.tipo === 'enlace') {
    i.setAttribute('list', 'titulos');
    i.value = notaPorId(valor)?.titulo ?? '';
    i.oninput = () => i.setCustomValidity('');
    i.onchange = () => {
      const texto = i.value.trim();
      const nota = texto && Notas.resolverEnlace(datos, texto).nota;
      i.setCustomValidity(texto && !nota ? 'No hay una nota con ese título.' : '');
      if (i.reportValidity()) alCambiar(nota ? nota.id : '');
    };
    return i;
  }
  if (prop.tipo === 'numero') Object.assign(i, { type: 'number', step: 'any', inputMode: 'decimal' });
  if (prop.tipo === 'fecha') Object.assign(i, { type: 'date', max: '9999-12-31' });
  if (prop.tipo === 'url') i.inputMode = 'url';
  i.value = valor ?? '';
  i.onchange = () => { if (i.reportValidity()) alCambiar(i.value); };
  return prop.tipo === 'fecha' ? vestirFecha(i) : i;
}

// Valor para leer. En las tarjetas no lleva enlaces (soloTexto).
function mostrarValor(nota, prop, soloTexto) {
  const v = Bases.valorDe(nota, prop);
  const texto = Bases.textoDe(datos, nota, prop);
  if (v === undefined || !texto) return null;
  if (prop.tipo === 'seleccion' || prop.tipo === 'multiple') {
    return crear('span', { className: 'fichas' }, ...prop.opciones.filter((o) => [v].flat().includes(o.id)).map(ficha));
  }
  if (prop.tipo === 'casilla') return crear('span', { textContent: soloTexto ? `☑ ${prop.nombre}` : 'Sí' });
  if (prop.tipo === 'fecha') return crear('span', { textContent: fecha(aFecha(v)) });
  if (prop.tipo === 'numero') return crear('span', { textContent: soloTexto ? `${prop.nombre}: ${numero(v)}` : numero(v) });
  if (!soloTexto && prop.tipo === 'enlace') return boton(texto, () => abrirNota(v), { clase: 'como-enlace' });
  if (!soloTexto && prop.tipo === 'url') {
    const href = /^https?:\/\//i.test(v) ? v : /^[\w-]+(\.[\w-]+)+([/?#]|$)/.test(v) ? `https://${v}` : null;
    if (href) return crear('a', { href, target: '_blank', rel: 'noopener noreferrer', textContent: v });
  }
  return crear('span', { textContent: texto });
}

function guardarValor(nota, prop, valor) {
  intentar(camino.length ? 'lector-error' : 'base-aviso', () => almacen.cambiar((d) => Bases.cambiarValor(d, nota.id, prop.id, valor)));
  pintarLuego();
}

// --- Vista abierta ---

function pintarBase() {
  const b = baseActual();
  const v = vistaActual();
  $('base-nombre').textContent = b.nombre;
  repintar($('vistas'), ...b.vistas.map((x) => {
    const t = boton(nombreVista(x), () => { vistaElegida.set(b.id, x.id); pintar(); }, { clave: x.id });
    t.setAttribute('aria-pressed', x === v);
    return t;
  }));

  const consulta = $('buscador').value.trim();
  const encontradas = consulta && new Set(Notas.buscarNotas(datos, { consulta }));
  const todas = Bases.entradas(datos, b, v);
  const notas = consulta ? todas.filter((n) => encontradas.has(n)) : todas;
  const total = datos.notas.filter((n) => n.baseId === b.id).length;
  $('base-resumen').textContent = (notas.length === total ? plural(total) : `${notas.length} de ${plural(total)}`)
    + (v.filtros.length ? ` · ${v.filtros.length === 1 ? '1 filtro' : `${v.filtros.length} filtros`}` : '')
    + (consulta ? ` · con «${consulta}»` : '');
  const visibles = b.propiedades.filter((p) => !v.ocultas.includes(p.id));
  const dibujar = { tabla: verTabla, kanban: verKanban, calendario: verCalendario, lista: verLista, grafico: verGrafico }[v.tipo];
  $('vista').className = `vista-${v.tipo}`;
  dibujar(b, v, notas, visibles);
}

const tituloDe = (nota) => resumen(nota).titulo;
const abrirDesde = (nota, clave) =>
  boton(tituloDe(nota), () => abrirNota(nota.id), { clave: `${clave}${nota.id}`, clase: 'entrada-titulo' });

function sinNotas(b, v, notas) {
  if (notas.length) return null;
  const vacia = !datos.notas.some((n) => n.baseId === b.id);
  return crear('p', { className: 'sin-notas', textContent: vacia
    ? 'Esta base está vacía. Agrega la primera entrada con «+ Entrada».' : 'Ninguna entrada coincide con los filtros o la búsqueda.' });
}

function faltaPropiedad(b, tipo) {
  repintar($('vista'), crear('div', { className: 'sin-notas' },
    crear('p', { textContent: `Esta vista necesita una propiedad de tipo ${Bases.TIPOS[tipo]}.` }),
    boton('Agregar propiedad', () => abrirDialogoBase(b, tipo))));
}

function verTabla(b, v, notas, visibles) {
  const cabecera = crear('tr', {}, ...['Título', ...visibles.map((p) => p.nombre)]
    .map((t) => crear('th', { scope: 'col', textContent: t })));
  const filas = notas.map((n) => crear('tr', {},
    crear('th', { scope: 'row' }, abrirDesde(n, 't')),
    ...visibles.map((p) => {
      const celda = crear('td', {}, controlValor(p, n.valores?.[p.id], (valor) => guardarValor(n, p, valor),
        { clave: `${n.id}/${p.id}`, etiqueta: `${p.nombre} de ${tituloDe(n)}` }));
      celda.dataset.tipo = p.tipo;
      const opcion = p.tipo === 'seleccion' && p.opciones.find((o) => o.id === n.valores?.[p.id]);
      if (opcion) celda.dataset.tono = opcion.color;
      return celda;
    })));
  repintar($('vista'), crear('div', { className: 'desplaza' },
    crear('table', {}, crear('thead', {}, cabecera), crear('tbody', {}, ...filas))), sinNotas(b, v, notas));
}

function verKanban(b, v, notas, visibles) {
  const prop = Bases.propiedadPara(b, v.agrupar, ['seleccion']);
  if (!prop) return faltaPropiedad(b, 'seleccion');
  const columnas = Bases.agruparPor(prop, notas).map(({ opcion, notas: suyas }) => {
    const nombre = opcion?.nombre ?? 'Sin valor';
    const col = crear('section', { className: 'columna' },
      crear('header', {}, opcion ? ficha(opcion) : crear('span', { className: 'ficha', textContent: nombre }),
        crear('span', { className: 'cantidad', textContent: suyas.length }),
        boton('+', () => nuevaEntrada({ [prop.id]: opcion?.id ?? '' }), { etiqueta: `Nueva entrada en ${nombre}`, clave: `mas${opcion?.id}` })),
      ...suyas.map((n) => {
        const mover = desplegable([...prop.opciones.map((o) => [o.id, o.nombre]), ['', 'Sin valor']], opcion?.id,
          (valor) => guardarValor(n, prop, valor), { clave: `m${n.id}`, etiqueta: `Mover ${tituloDe(n)} a otra columna` });
        const t = crear('article', { className: 'tarjeta', draggable: true }, abrirDesde(n, 'k'),
          ...visibles.filter((p) => p !== prop).map((p) => mostrarValor(n, p, true)).filter(Boolean), mover);
        t.ondragstart = (e) => { e.dataTransfer.setData('text/plain', n.id); e.dataTransfer.effectAllowed = 'move'; };
        return t;
      }));
    col.setAttribute('aria-label', nombre);
    col.ondragover = (e) => { e.preventDefault(); col.classList.add('destino'); };
    col.ondragleave = (e) => { if (!col.contains(e.relatedTarget)) col.classList.remove('destino'); };
    col.ondrop = (e) => {
      e.preventDefault();
      col.classList.remove('destino');
      const n = notaPorId(e.dataTransfer.getData('text/plain'));
      if (n?.baseId === b.id) guardarValor(n, prop, opcion?.id ?? '');
    };
    return col;
  });
  repintar($('vista'), crear('div', { className: 'desplaza columnas' }, ...columnas));
}

function filaLista(n, visibles, clave) {
  return crear('li', {}, abrirDesde(n, clave),
    crear('span', { className: 'valores' }, ...visibles.map((p) => mostrarValor(n, p, true)).filter(Boolean)));
}

function verLista(b, v, notas, visibles) {
  repintar($('vista'), crear('ul', { className: 'entradas' }, ...notas.map((n) => filaLista(n, visibles, 'l'))), sinNotas(b, v, notas));
}

function verCalendario(b, v, notas, visibles) {
  const prop = Bases.propiedadPara(b, v.fecha, ['fecha']);
  if (!prop) return faltaPropiedad(b, 'fecha');
  const hoy = aIso(new Date());
  const mes = mesVisto.get(v.id) ?? hoy.slice(0, 7);
  const ir = (salto) => () => {
    const f = aFecha(mes);
    mesVisto.set(v.id, salto ? aIso(new Date(f.getFullYear(), f.getMonth() + salto, 1)).slice(0, 7) : hoy.slice(0, 7));
    pintar();
  };
  const tono = Bases.propiedadPara(b, null, ['seleccion']);
  const colorDe = (n) => tono?.opciones.find((o) => o.id === n.valores?.[tono.id])?.color;

  const primero = aFecha(mes);
  const antes = (primero.getDay() + 6) % 7; // la semana parte el lunes
  const cuantos = new Date(primero.getFullYear(), primero.getMonth() + 1, 0).getDate();
  const celdas = Array.from({ length: Math.ceil((antes + cuantos) / 7) * 7 }, (_, i) => {
    const dia = i - antes + 1;
    if (dia < 1 || dia > cuantos) return crear('div', { className: 'dia fuera' });
    const iso = `${mes}-${String(dia).padStart(2, '0')}`;
    const celda = crear('div', { className: 'dia' },
      boton(dia, () => nuevaEntrada({ [prop.id]: iso }), { clave: iso, etiqueta: `Nueva entrada el ${fecha(aFecha(iso))}` }),
      ...notas.filter((n) => n.valores?.[prop.id] === iso).map((n) => {
        const e = abrirDesde(n, 'c');
        const color = colorDe(n);
        if (color !== undefined) e.dataset.tono = color;
        return e;
      }));
    if (iso === hoy) celda.classList.add('hoy');
    marcarTurno(celda, iso, celda.firstChild);
    return celda;
  });

  const delMes = notas.filter((n) => n.valores?.[prop.id]?.startsWith(mes))
    .sort((x, y) => x.valores[prop.id].localeCompare(y.valores[prop.id]));
  const sinFecha = notas.filter((n) => !n.valores?.[prop.id]);
  const lista = (titulo, ns, clave, clase = '') => ns.length > 0 && crear('section', { className: clase },
    crear('h3', { textContent: titulo }), crear('ul', { className: 'entradas' }, ...ns.map((n) => filaLista(n, visibles, clave))));
  repintar($('vista'),
    crear('div', { className: 'mes' }, crear('h3', { textContent: nombreMes(mes, true) }),
      boton('‹', ir(-1), { etiqueta: 'Mes anterior', clave: 'antes' }), boton('Hoy', ir(0), { clave: 'hoy' }),
      boton('›', ir(1), { etiqueta: 'Mes siguiente', clave: 'despues' })),
    crear('div', { className: 'cuadricula' },
      ...['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'].map((d) => crear('span', { className: 'dia-nombre', textContent: d })), ...celdas),
    lista('Este mes', delMes, 'a', 'agenda'), lista('Sin fecha', sinFecha, 's'));
}

// --- Gráficos ---

function verGrafico(b, v, notas) {
  const forma = v.forma ?? 'barras';
  const tipos = Bases.TIPOS_GRAFICO[forma];
  const prop = Bases.propiedadPara(b, v.por, tipos);
  if (!prop) return faltaPropiedad(b, tipos[0]);
  const medida = b.propiedades.find((p) => p.id === v.medida && p.tipo === 'numero');
  const nada = sinNotas(b, v, notas);
  if (nada) return repintar($('vista'), nada);

  const grupos = Bases.serie(notas, prop, medida).map((g) => ({ ...g, nombre: g.nombre ?? nombreMes(g.mes) }));
  const titulo = crear('h3', { textContent: `${medida ? `Suma de ${medida.nombre}` : 'Entradas'} por ${prop.nombre}` });
  const marco = crear('figure', {}, titulo);
  repintar($('vista'), marco); // antes de dibujar, para conocer el ancho disponible
  if (forma === 'linea') graficoLinea(marco, grupos);
  else if (forma === 'proporcion') graficoProporcion(marco, grupos);
  else graficoBarras(marco, grupos);
}

function graficoBarras(marco, grupos) {
  const min = Math.min(0, ...grupos.map((g) => g.valor));
  const max = Math.max(0, ...grupos.map((g) => g.valor));
  const parte = (n) => (max === min ? 0 : (100 * n) / (max - min));
  marco.append(crear('ul', { className: 'barras' }, ...grupos.map((g) => {
    const barra = crear('span', { className: `relleno${g.valor < 0 ? ' negativo' : ''}${g.sinValor ? ' sin-valor' : ''}` });
    barra.style.left = `${parte(Math.min(g.valor, 0) - min)}%`;
    barra.style.width = `${parte(Math.abs(g.valor))}%`;
    return crear('li', { title: `${g.nombre}: ${numero(g.valor)}` }, crear('span', { textContent: g.nombre }),
      crear('span', { className: 'riel' }, barra), crear('span', { className: 'cifra', textContent: numero(g.valor) }));
  })));
}

function graficoProporcion(marco, grupos) {
  if (grupos.some((g) => g.valor < 0)) {
    marco.append(crear('p', { textContent: 'Hay sumas negativas, que no se pueden mostrar como partes de un total. Usa el gráfico de barras.' }));
    return;
  }
  const partes = Bases.partes(grupos);
  const total = partes.reduce((s, g) => s + g.valor, 0);
  if (!total) return marco.append(crear('p', { textContent: 'El total es cero, así que no hay partes que mostrar.' }));
  const porcentaje = (g) => `${numero(Math.round((1000 * g.valor) / total) / 10)} %`;
  const conTono = (el, g) => { if (g.color !== undefined) el.dataset.tono = g.color; return el; };
  marco.append(
    crear('div', { className: 'partes', ariaHidden: 'true' }, ...partes.map((g) => {
      const p = conTono(crear('span', { title: `${g.nombre}: ${numero(g.valor)} (${porcentaje(g)})` }), g);
      p.style.flexGrow = g.valor / total;
      if (g.valor / total >= 0.18) p.textContent = `${Math.round((100 * g.valor) / total)} %`;
      return p;
    })),
    crear('ul', { className: 'leyenda' }, ...partes.map((g) => crear('li', {}, conTono(crear('span', { className: 'muestra' }), g),
      crear('span', { textContent: g.nombre }), crear('span', { className: 'cifra', textContent: numero(g.valor) }),
      crear('span', { className: 'cifra suave', textContent: porcentaje(g) })))),
    crear('p', { className: 'ayuda', textContent: `Total: ${numero(total)}` }));
}

function svg(etiqueta, atributos, ...hijos) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', etiqueta);
  for (const [k, v] of Object.entries(atributos)) el.setAttribute(k, v);
  el.append(...hijos);
  return el;
}

function graficoLinea(marco, grupos) {
  const puntos = grupos.filter((g) => g.mes);
  const sin = grupos.find((g) => g.sinValor);
  if (puntos.length) {
    const ancho = marco.firstChild.clientWidth; // sin los márgenes
    const alto = 260;
    const min = Math.min(0, ...puntos.map((p) => p.valor));
    const max = Math.max(1, ...puntos.map((p) => p.valor));
    const bruto = (max - min) / 4;
    const potencia = 10 ** Math.floor(Math.log10(bruto));
    const paso = Math.max([1, 2, 5, 10].map((k) => k * potencia).find((k) => k >= bruto), puntos.every((p) => Number.isInteger(p.valor)) ? 1 : 0);
    const abajo = Math.floor(min / paso) * paso;
    const arriba = Math.ceil(max / paso) * paso;
    const marcas = Array.from({ length: Math.round((arriba - abajo) / paso) + 1 }, (_, i) => abajo + i * paso);
    const izq = 12 + 8 * Math.max(...marcas.map((m) => numero(m).length));
    const der = 28;
    const x = (i) => (puntos.length === 1 ? (izq + ancho - der) / 2 : izq + (i * (ancho - izq - der)) / (puntos.length - 1));
    const y = (n) => 12 + ((arriba - n) * (alto - 44)) / (arriba - abajo);
    const cada = Math.ceil(puntos.length / Math.max(1, Math.floor((ancho - izq - der) / 84)));
    const guia = svg('line', { class: 'guia', y1: 12, y2: alto - 32, visibility: 'hidden' });
    const punto = svg('circle', { class: 'punto-linea', r: 5, visibility: 'hidden' });
    const ultimo = puntos.length - 1;
    const dibujo = svg('svg', { width: ancho, height: alto, role: 'img', 'aria-label': `${marco.firstChild.textContent}. Los datos están en la tabla de abajo.` },
      ...marcas.flatMap((m) => [
        svg('line', { class: 'reja', x1: izq, x2: ancho - der, y1: y(m), y2: y(m) }),
        svg('text', { x: izq - 8, y: y(m) + 4, 'text-anchor': 'end' }, numero(m))]),
      ...puntos.flatMap((p, i) => ((ultimo - i) % cada ? [] : [
        svg('text', { x: x(i), y: alto - 10, 'text-anchor': i === ultimo && i ? 'end' : 'middle', dx: i === ultimo && i ? der : 0 }, p.nombre)])),
      svg('polyline', { class: 'linea', points: puntos.map((p, i) => `${x(i)},${y(p.valor)}`).join(' ') }),
      svg('circle', { class: 'punto-linea', r: 4, cx: x(ultimo), cy: y(puntos[ultimo].valor) }), guia, punto);
    const globo = crear('div', { className: 'globo', hidden: true });
    const lienzo = crear('div', { className: 'lienzo' }, dibujo, globo);
    lienzo.onpointermove = lienzo.onpointerdown = (e) => {
      const px = e.clientX - lienzo.getBoundingClientRect().left;
      const i = puntos.reduce((mejor, _, j) => (Math.abs(x(j) - px) < Math.abs(x(mejor) - px) ? j : mejor), 0);
      for (const [k, v] of [['x1', x(i)], ['x2', x(i)], ['visibility', 'visible']]) guia.setAttribute(k, v);
      for (const [k, v] of [['cx', x(i)], ['cy', y(puntos[i].valor)], ['visibility', 'visible']]) punto.setAttribute(k, v);
      globo.replaceChildren(crear('strong', { textContent: numero(puntos[i].valor) }), ` ${puntos[i].nombre}`);
      globo.hidden = false;
      globo.style.left = `${Math.min(Math.max(x(i) - globo.offsetWidth / 2, 0), ancho - globo.offsetWidth)}px`;
    };
    lienzo.onpointerleave = () => {
      globo.hidden = true;
      guia.setAttribute('visibility', 'hidden');
      punto.setAttribute('visibility', 'hidden');
    };
    const tabla = crear('details', {}, crear('summary', { textContent: 'Ver datos' }), crear('table', {}, ...puntos.map((p) =>
      crear('tr', {}, crear('th', { scope: 'row', textContent: p.nombre }), crear('td', { textContent: numero(p.valor) })))));
    tabla.dataset.clave = 'datos';
    marco.append(lienzo, tabla);
  }
  if (sin) marco.append(crear('p', { className: 'ayuda', textContent: `${plural(sin.notas.length)} sin fecha no ${sin.notas.length === 1 ? 'aparece' : 'aparecen'} en la línea.` }));
}

window.addEventListener('resize', () => {
  if (!camino.length && baseActual() && vistaActual().tipo === 'grafico') pintarBase();
});

// --- Nueva entrada: parte con los valores que piden los filtros de la vista ---

function nuevaEntrada(valores = {}) {
  const b = baseActual();
  const previos = {};
  for (const f of vistaActual().filtros) {
    const p = b.propiedades.find((x) => x.id === f.prop);
    if (!f.valor || !p) continue;
    if (f.cond === 'es') previos[p.id] = f.valor;
    if (f.cond === 'contiene' && p.tipo === 'multiple') previos[p.id] = [f.valor];
  }
  nuevaNota({ baseId: b.id, valores: { ...previos, ...valores } });
}

$('nueva-entrada').onclick = () => nuevaEntrada();

// --- Ajustes de la vista ---

function cambiarVista(cambios) {
  const { id } = vistaActual();
  intentar('vista-error', () => almacen.cambiar((d) => Bases.editarVista(d, baseActiva, id, cambios)));
  pintar();
  pintarDialogoVista();
}

function pintarDialogoVista() {
  const b = baseActual();
  const v = vistaActual();
  const props = [Bases.TITULO, ...b.propiedades];
  const campo = (texto, control) => crear('label', {}, `${texto} `, control);
  const elegir = (texto, uso, tipos) => {
    const sirven = b.propiedades.filter((p) => tipos.includes(p.tipo));
    if (!sirven.length) return null;
    return campo(texto, desplegable(sirven.map((p) => [p.id, p.nombre]), Bases.propiedadPara(b, v[uso], tipos).id,
      (id) => cambiarVista({ [uso]: id }), { clave: uso }));
  };

  const nombre = crear('input', { value: v.nombre, placeholder: Bases.VISTAS[v.tipo], maxLength: 40, autocomplete: 'off' });
  nombre.dataset.clave = 'nombre';
  nombre.onchange = () => { const valor = nombre.value.trim(); setTimeout(() => cambiarVista({ nombre: valor })); };

  const deVista = {
    kanban: () => [elegir('Agrupar por', 'agrupar', ['seleccion'])],
    calendario: () => [elegir('Ubicar por', 'fecha', ['fecha'])],
    grafico: () => {
      const forma = v.forma ?? 'barras';
      const numeros = b.propiedades.filter((p) => p.tipo === 'numero');
      return [
        campo('Gráfico', desplegable(Object.entries(Bases.GRAFICOS), forma, (x) => cambiarVista({ forma: x }), { clave: 'forma' })),
        elegir('Agrupar por', 'por', Bases.TIPOS_GRAFICO[forma]),
        campo('Medir', desplegable([['', 'Cantidad de entradas'], ...numeros.map((p) => [p.id, `Suma de ${p.nombre}`])],
          numeros.some((p) => p.id === v.medida) ? v.medida : '', (x) => cambiarVista({ medida: x }), { clave: 'medida' })),
      ];
    },
  }[v.tipo]?.() ?? [];

  const cambiarFiltro = (i, cambios) => cambiarVista({ filtros: v.filtros.map((f, j) => (i === j ? { ...f, ...cambios } : f)) });
  const condicion = (p) => Object.keys(Bases.CONDICIONES[p.tipo])[0];
  const filtros = v.filtros.map((f, i) => {
    const p = props.find((x) => x.id === f.prop);
    // Se filtra por una opción a la vez, también en las propiedades múltiples.
    const control = Bases.pideValor(f.cond) && controlValor(p.tipo === 'multiple' ? { ...p, tipo: 'seleccion' } : p, f.valor,
      (valor) => setTimeout(() => cambiarFiltro(i, { valor })), { clave: `f${i}v`, etiqueta: 'Valor del filtro' });
    return crear('li', { className: 'filtro' },
      desplegable(props.map((x) => [x.id, x.nombre]), p.id, (id) => {
        cambiarFiltro(i, { prop: id, cond: condicion(props.find((x) => x.id === id)), valor: '' });
      }, { clave: `f${i}p`, etiqueta: 'Propiedad del filtro' }),
      desplegable(Object.entries(Bases.CONDICIONES[p.tipo]), f.cond, (cond) => cambiarFiltro(i, { cond }), { clave: `f${i}c`, etiqueta: 'Condición' }),
      ...(control ? [control] : []),
      boton('Quitar', () => cambiarVista({ filtros: v.filtros.filter((_, j) => j !== i) }), { etiqueta: 'Quitar filtro' }));
  });

  const orden = v.tipo !== 'grafico' && v.tipo !== 'calendario' && crear('div', { className: 'par' },
    campo('Ordenar por', desplegable([['', 'Orden de creación'], ...props.map((p) => [p.id, p.nombre])], v.orden?.prop,
      (prop) => cambiarVista({ orden: prop ? { prop, desc: v.orden?.desc ?? false } : null }), { clave: 'orden' })),
    ...(v.orden ? [campo('Sentido', desplegable([['', 'Ascendente'], ['desc', 'Descendente']], v.orden.desc ? 'desc' : '',
      (x) => cambiarVista({ orden: { ...v.orden, desc: !!x } }), { clave: 'sentido' }))] : []));

  const visibles = v.tipo !== 'grafico' && b.propiedades.length > 0 && crear('fieldset', {}, crear('legend', { textContent: 'Propiedades visibles' }),
    ...b.propiedades.map((p) => {
      const c = crear('input', { type: 'checkbox', checked: !v.ocultas.includes(p.id) });
      c.dataset.clave = `o${p.id}`;
      c.onchange = () => cambiarVista({ ocultas: c.checked ? v.ocultas.filter((o) => o !== p.id) : [...v.ocultas, p.id] });
      return crear('label', { className: 'opcion' }, c, p.nombre);
    }));

  repintar($('vista-opciones'),
    crear('div', { className: 'par' }, campo('Nombre', nombre),
      campo('Tipo de vista', desplegable(Object.entries(Bases.VISTAS), v.tipo, (tipo) => cambiarVista({ tipo }), { clave: 'tipo' }))),
    ...deVista,
    crear('fieldset', {}, crear('legend', { textContent: 'Filtros' }), crear('ul', {}, ...filtros),
      boton('Agregar filtro', () => cambiarVista({ filtros: [...v.filtros, { prop: 'titulo', cond: condicion(Bases.TITULO), valor: '' }] }), { clave: 'mas' })),
    orden, visibles);
  $('vista-quitar').disabled = b.vistas.length === 1;
}

function abrirDialogoVista() {
  mostrarError('vista-error', '');
  pintarDialogoVista();
  $('dialogo-vista').showModal();
}

$('vista-ajustes').onclick = abrirDialogoVista;
$('vista-cerrar').onclick = () => $('dialogo-vista').close();
$('vista-nueva').onclick = () => {
  let v;
  if (!intentar('base-aviso', () => { v = almacen.cambiar((d) => Bases.agregarVista(d, baseActiva, 'tabla')); })) return;
  vistaElegida.set(baseActiva, v.id);
  pintar();
  abrirDialogoVista();
};
$('vista-quitar').onclick = () => {
  const v = vistaActual();
  preguntar(`¿Quitar la vista «${nombreVista(v)}»? Las notas no se borran.`, 'Quitar vista', () => {
    if (!intentar('vista-error', () => almacen.cambiar((d) => Bases.quitarVista(d, baseActiva, v.id)))) return;
    $('dialogo-vista').close();
    pintar();
  });
};

// --- Base: nombre, carpeta y propiedades ---

function abrirDialogoBase(b, tipo = 'texto') {
  mostrarError('base-error', '');
  $('base-titulo').textContent = b ? `Base ${b.nombre}` : 'Nueva base de datos';
  $('base-campo-nombre').value = b ? b.nombre : '';
  llenarCarpetas($('base-campo-carpeta'), b ? b.carpetaId : carpetaAbierta());
  $('base-propiedades').hidden = $('base-borrar').hidden = !b;
  $('base-ayuda').hidden = !!b;
  $('base-cancelar').hidden = !!b;
  $('base-guardar').textContent = b ? 'Listo' : 'Crear';
  $('prop-tipo').replaceChildren(...Object.entries(Bases.TIPOS).map(([v, t]) => crear('option', { value: v, textContent: t })));
  $('prop-tipo').value = tipo;
  $('dialogo-base').dataset.id = b ? b.id : '';
  if (b) pintarPropiedades();
  $('dialogo-base').showModal();
  if (b && tipo !== 'texto') $('prop-nombre').focus();
}

// Aplica un cambio de propiedades u opciones y vuelve a mostrar la lista.
function cambiarBase(fn) {
  const { id } = $('dialogo-base').dataset;
  const bien = intentar('base-error', () => almacen.cambiar((d) => fn(d, id, d.bases.find((b) => b.id === id))));
  pintar();
  pintarPropiedades();
  return bien;
}

function filaEditable(x, i, que, { renombrar, subir, quitar, detalle }) {
  const nombre = crear('input', { value: x.nombre, maxLength: 60, autocomplete: 'off' });
  nombre.dataset.clave = `n${x.id}`;
  nombre.setAttribute('aria-label', `Nombre de ${que} ${x.nombre}`);
  nombre.onchange = () => { const { value } = nombre; setTimeout(() => cambiarBase((d, id) => renombrar(d, id, value))); };
  const arriba = boton('↑', () => cambiarBase(subir), { etiqueta: `Subir ${x.nombre}`, clave: `s${x.id}` });
  arriba.disabled = i === 0;
  return crear('div', { className: 'fila' }, nombre, ...(detalle ? [crear('span', { className: 'tipo', textContent: detalle })] : []),
    arriba, boton('Quitar', quitar, { etiqueta: `Quitar ${x.nombre}` }));
}

function pintarPropiedades() {
  const b = datos.bases.find((x) => x.id === $('dialogo-base').dataset.id);
  if (!b) return;
  const suyas = datos.notas.filter((n) => n.baseId === b.id);
  repintar($('lista-propiedades'), ...b.propiedades.map((p, i) => {
    const li = crear('li', {}, filaEditable(p, i, 'la propiedad', {
      detalle: Bases.TIPOS[p.tipo],
      renombrar: (d, id, valor) => Bases.renombrarPropiedad(d, id, p.id, valor),
      subir: (_d, _id, base) => Bases.subir(base.propiedades, p.id),
      quitar: () => {
        const usos = suyas.filter((n) => n.valores?.[p.id] !== undefined).length;
        const si = () => cambiarBase((d, id) => Bases.quitarPropiedad(d, id, p.id));
        if (usos) preguntar(`¿Quitar «${p.nombre}»? Se borrará su valor en ${plural(usos)}.`, 'Quitar', si);
        else si();
      },
    }));
    if (!p.opciones) return li;
    const nueva = crear('input', { placeholder: 'Nueva opción', maxLength: 60, autocomplete: 'off' });
    nueva.dataset.clave = `x${p.id}`;
    nueva.setAttribute('aria-label', `Nueva opción de ${p.nombre}`);
    const agregar = () => {
      const { value } = nueva;
      if (cambiarBase((d, id) => Bases.agregarOpcion(d, id, p.id, value))) $('lista-propiedades').querySelector(`[data-clave="x${p.id}"]`).focus();
    };
    nueva.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); agregar(); } };
    const opciones = crear('details', {}, crear('summary', { textContent: p.opciones.length ? `Opciones: ${p.opciones.map((o) => o.nombre).join(', ')}` : 'Agregar opciones' }),
      ...p.opciones.map((o, j) => {
        const fila = filaEditable(o, j, 'la opción', {
          renombrar: (d, id, valor) => Bases.renombrarOpcion(d, id, p.id, o.id, valor),
          subir: (_d, _id, base) => Bases.subir(base.propiedades.find((x) => x.id === p.id).opciones, o.id),
          quitar: () => {
            const usos = suyas.filter((n) => [n.valores?.[p.id]].flat().includes(o.id)).length;
            const si = () => cambiarBase((d, id) => Bases.quitarOpcion(d, id, p.id, o.id));
            if (usos) preguntar(`¿Quitar «${o.nombre}»? Se quitará de ${plural(usos)}.`, 'Quitar', si);
            else si();
          },
        });
        const punto = crear('span', { className: 'muestra' });
        punto.dataset.tono = o.color;
        fila.prepend(punto);
        return fila;
      }),
      crear('div', { className: 'fila' }, nueva, boton('Agregar', agregar)));
    opciones.dataset.clave = `d${p.id}`;
    opciones.firstChild.dataset.clave = `r${p.id}`;
    li.append(opciones);
    return li;
  }));
}

$('prop-agregar').onclick = () => {
  const nueva = { nombre: $('prop-nombre').value, tipo: $('prop-tipo').value };
  if (cambiarBase((d, id) => Bases.agregarPropiedad(d, id, nueva))) $('prop-nombre').value = '';
};
$('prop-nombre').onkeydown = (e) => {
  if (e.key === 'Enter') { e.preventDefault(); $('prop-agregar').click(); }
};
$('form-base').onsubmit = (e) => {
  e.preventDefault();
  const { id } = $('dialogo-base').dataset;
  const base = { nombre: $('base-campo-nombre').value, carpetaId: $('base-campo-carpeta').value || null };
  let nueva;
  if (!intentar('base-error', () => { nueva = almacen.cambiar((d) => (id ? Bases.editarBase(d, id, base) : Bases.crearBase(d, base))); })) return;
  $('dialogo-base').close();
  pintar();
  mostrarEnMenu(base.carpetaId);
  if (nueva) irA({ baseId: nueva.id });
  else pintarMenu();
};
$('base-cancelar').onclick = () => $('dialogo-base').close();
$('base-borrar').onclick = () => {
  const { id } = $('dialogo-base').dataset;
  const { nombre } = datos.bases.find((b) => b.id === id);
  if (!tirar('base-error', (d) => Papelera.tirarBase(d, id), `La base «${nombre}» está en la papelera. Sus notas siguen aquí.`)) return;
  $('dialogo-base').close();
  baseActiva = null;
  pintar();
};
$('base-ajustes').onclick = () => abrirDialogoBase(baseActual());

// --- Propiedades dentro de una nota ---

// Las propiedades se editan igual al leer y al escribir, y se guardan enseguida.
function camposPropiedades(nota) {
  const base = datos.bases.find((b) => b.id === nota.baseId);
  const filas = [];
  if (edicion && datos.bases.length) {
    filas.push(['Base', desplegable([['', 'Ninguna'], ...datos.bases.map((b) => [b.id, b.nombre])], nota.baseId, (id) => {
      const enUso = Object.keys(nota.valores ?? {}).length;
      const cambiar = () => {
        guardarEdicion(true);
        const { titulo, texto, carpetaId } = notaPorId(nota.id);
        intentar('lector-error', () => almacen.guardarNota({ id: nota.id, titulo, texto, carpetaId, baseId: id }));
        pintar();
      };
      if (enUso) preguntar('Al cambiar de base, la nota pierde los valores de sus propiedades. ¿Continuar?', 'Cambiar de base', cambiar, pintar);
      else cambiar();
    }, { clave: 'base', etiqueta: 'Base' })]);
  } else if (base) {
    filas.push(['Base', boton(base.nombre, () => irA({ baseId: base.id }), { clase: 'como-enlace', clave: 'base' })]);
  }
  for (const p of base?.propiedades ?? []) {
    const control = controlValor(p, nota.valores?.[p.id], (v) => guardarValor(nota, p, v), { clave: p.id });
    // Los enlaces además se pueden abrir.
    const abrir = (p.tipo === 'url' || p.tipo === 'enlace') && mostrarValor(nota, p);
    if (abrir && abrir.tagName !== 'SPAN') {
      abrir.textContent = 'Abrir';
      abrir.setAttribute('aria-label', `Abrir ${p.nombre}`);
    }
    filas.push([p.nombre, control, abrir]);
  }
  return filas.map(([nombre, control, abrir]) => crear('div', { className: 'campo' },
    crear('span', { textContent: nombre }), crear('div', {}, control, ...(abrir && abrir.tagName !== 'SPAN' ? [abrir] : []))));
}
