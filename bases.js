// Bases de datos: cada entrada es una nota normal con propiedades, y las vistas
// solo dicen cómo mostrarlas. Estas funciones reciben los datos y no tocan la pantalla.
(function (raiz) {
  'use strict';

  const TIPOS = {
    texto: 'Texto', numero: 'Número', seleccion: 'Selección', multiple: 'Selección múltiple',
    fecha: 'Fecha', casilla: 'Casilla', url: 'Enlace web', enlace: 'Enlace a nota',
  };
  const VISTAS = { tabla: 'Tabla', kanban: 'Kanban', calendario: 'Calendario', lista: 'Lista', grafico: 'Gráfico' };
  const GRAFICOS = { barras: 'Barras', linea: 'Línea por mes', proporcion: 'Proporción' };
  const TITULO = { id: 'titulo', nombre: 'Título', tipo: 'texto' };
  const COLORES = 8;

  const VACIO = { vacio: 'está vacío', lleno: 'tiene valor' };
  const CONDICIONES = {
    texto: { contiene: 'contiene', no_contiene: 'no contiene', ...VACIO },
    url: { contiene: 'contiene', no_contiene: 'no contiene', ...VACIO },
    numero: { es: 'es igual a', desde: 'es al menos', hasta: 'es como máximo', ...VACIO },
    seleccion: { es: 'es', no_es: 'no es', ...VACIO },
    multiple: { contiene: 'incluye', no_contiene: 'no incluye', ...VACIO },
    fecha: { es: 'es', desde: 'es desde', hasta: 'es hasta', ...VACIO },
    casilla: { si: 'está marcada', no: 'no está marcada' },
    enlace: { ...VACIO },
  };
  const pideValor = (condicion) => !['vacio', 'lleno', 'si', 'no'].includes(condicion);

  const nuevoId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  const normalizar = (t) => t.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
  const buscar = (lista, id) => lista.find((x) => x.id === id);

  function base(datos, id) {
    const b = buscar(datos.bases, id);
    if (!b) throw new Error('Esta base ya no existe.');
    return b;
  }

  function nombreLibre(lista, nombre, que, idPropio) {
    const limpio = nombre.trim();
    if (!limpio) throw new Error(`Escribe un nombre para ${que}.`);
    if (lista.some((x) => x.id !== idPropio && normalizar(x.nombre) === normalizar(limpio))) {
      throw new Error(`Ya existe «${limpio}». Usa otro nombre.`);
    }
    return limpio;
  }

  // --- Cambios. Se usan dentro de almacen.cambiar() ---

  function crearBase(datos, { nombre, carpetaId }) {
    const estado = {
      id: nuevoId(), nombre: 'Estado', tipo: 'seleccion',
      opciones: [['Pendiente', 3], ['En curso', 0], ['Listo', 2]].map(([n, color]) => ({ id: nuevoId(), nombre: n, color })),
    };
    const nueva = {
      id: nuevoId(), nombre: nombreLibre(datos.bases, nombre, 'la base'), carpetaId,
      propiedades: [estado, { id: nuevoId(), nombre: 'Fecha', tipo: 'fecha' }],
      vistas: Object.keys(VISTAS).map(vistaNueva),
    };
    datos.bases.push(nueva);
    return nueva;
  }

  const vistaNueva = (tipo) => ({ id: nuevoId(), nombre: '', tipo, filtros: [], orden: null, ocultas: [] });

  function editarBase(datos, id, { nombre, carpetaId }) {
    const b = base(datos, id);
    b.nombre = nombreLibre(datos.bases, nombre, 'la base', id);
    b.carpetaId = carpetaId;
    for (const n of datos.notas) if (n.baseId === id) n.carpetaId = carpetaId;
  }

  // Las notas se conservan; solo pierden las propiedades de la base.
  function borrarBase(datos, id) {
    for (const n of datos.notas) {
      if (n.baseId !== id) continue;
      delete n.baseId;
      delete n.valores;
    }
    datos.bases = datos.bases.filter((b) => b.id !== id);
  }

  function agregarPropiedad(datos, baseId, { nombre, tipo }) {
    const b = base(datos, baseId);
    const p = { id: nuevoId(), nombre: nombreLibre([TITULO, ...b.propiedades], nombre, 'la propiedad'), tipo };
    if (tipo === 'seleccion' || tipo === 'multiple') p.opciones = [];
    b.propiedades.push(p);
    return p;
  }

  function renombrarPropiedad(datos, baseId, id, nombre) {
    const b = base(datos, baseId);
    buscar(b.propiedades, id).nombre = nombreLibre([TITULO, ...b.propiedades], nombre, 'la propiedad', id);
  }

  function quitarPropiedad(datos, baseId, id) {
    const b = base(datos, baseId);
    b.propiedades = b.propiedades.filter((p) => p.id !== id);
    for (const n of datos.notas) if (n.valores) delete n.valores[id];
    for (const v of b.vistas) {
      v.filtros = v.filtros.filter((f) => f.prop !== id);
      v.ocultas = v.ocultas.filter((o) => o !== id);
      if (v.orden?.prop === id) v.orden = null;
      for (const uso of ['agrupar', 'fecha', 'por', 'medida']) if (v[uso] === id) delete v[uso];
    }
  }

  function agregarOpcion(datos, baseId, propId, nombre) {
    const { opciones } = buscar(base(datos, baseId).propiedades, propId);
    const usados = opciones.map((o) => o.color);
    const libre = [...Array(COLORES).keys()].find((c) => !usados.includes(c));
    opciones.push({ id: nuevoId(), nombre: nombreLibre(opciones, nombre, 'la opción'), color: libre ?? opciones.length % COLORES });
  }

  function renombrarOpcion(datos, baseId, propId, id, nombre) {
    const { opciones } = buscar(base(datos, baseId).propiedades, propId);
    buscar(opciones, id).nombre = nombreLibre(opciones, nombre, 'la opción', id);
  }

  function quitarOpcion(datos, baseId, propId, id) {
    const b = base(datos, baseId);
    const p = buscar(b.propiedades, propId);
    p.opciones = p.opciones.filter((o) => o.id !== id);
    for (const n of datos.notas) {
      const v = n.valores?.[propId];
      if (v === id) delete n.valores[propId];
      else if (Array.isArray(v)) ponerValor(n, p, v.filter((x) => x !== id));
    }
    for (const v of b.vistas) v.filtros = v.filtros.filter((f) => f.valor !== id);
  }

  // Adelanta un lugar un elemento de una lista (propiedades u opciones).
  function subir(lista, id) {
    const i = lista.findIndex((x) => x.id === id);
    if (i > 0) lista.splice(i - 1, 2, lista[i], lista[i - 1]);
  }

  function agregarVista(datos, baseId, tipo) {
    const v = vistaNueva(tipo);
    base(datos, baseId).vistas.push(v);
    return v;
  }

  function editarVista(datos, baseId, id, cambios) {
    Object.assign(buscar(base(datos, baseId).vistas, id), cambios);
  }

  function quitarVista(datos, baseId, id) {
    const b = base(datos, baseId);
    if (b.vistas.length === 1) throw new Error('La base necesita al menos una vista.');
    b.vistas = b.vistas.filter((v) => v.id !== id);
  }

  // Los valores vacíos no se guardan.
  function ponerValor(nota, prop, valor) {
    let v = typeof valor === 'string' ? valor.trim() : valor;
    if (prop.tipo === 'numero' && v !== '' && v != null) {
      v = Number(v);
      if (!Number.isFinite(v)) throw new Error(`«${prop.nombre}» debe ser un número.`);
    }
    nota.valores ??= {};
    if (v === '' || v == null || v === false || (Array.isArray(v) && !v.length)) delete nota.valores[prop.id];
    else nota.valores[prop.id] = v;
  }

  function cambiarValor(datos, notaId, propId, valor) {
    const nota = buscar(datos.notas, notaId);
    const prop = nota && buscar(base(datos, nota.baseId).propiedades, propId);
    if (!prop) throw new Error('La entrada cambió y no se pudo guardar. Vuelve a intentarlo.');
    ponerValor(nota, prop, valor);
    nota.editada = Date.now();
  }

  // --- Consultas ---

  const valorDe = (nota, prop) => (prop.id === TITULO.id ? nota.titulo || undefined : nota.valores?.[prop.id]);

  // El valor tal como se lee, para mostrar, buscar y ordenar.
  function textoDe(datos, nota, prop) {
    const v = valorDe(nota, prop);
    if (v === undefined) return '';
    if (prop.tipo === 'seleccion') return buscar(prop.opciones, v)?.nombre ?? '';
    if (prop.tipo === 'multiple') return prop.opciones.filter((o) => v.includes(o.id)).map((o) => o.nombre).join(', ');
    if (prop.tipo === 'casilla') return 'Sí';
    if (prop.tipo === 'enlace') return buscar(datos.notas, v)?.titulo ?? '';
    return String(v);
  }

  function cumple(datos, nota, prop, { cond, valor }) {
    const v = valorDe(nota, prop);
    const lleno = prop.tipo === 'enlace' ? textoDe(datos, nota, prop) !== '' : v !== undefined;
    if (cond === 'vacio' || cond === 'no') return !lleno;
    if (cond === 'lleno' || cond === 'si') return lleno;
    if (valor === '' || valor == null) return true; // filtro a medio escribir
    if (cond === 'no_es') return v !== valor;
    if (cond === 'contiene' || cond === 'no_contiene') {
      const incluye = lleno && (Array.isArray(v) ? v.includes(valor) : normalizar(v).includes(normalizar(valor)));
      return incluye === (cond === 'contiene');
    }
    if (!lleno) return false;
    const meta = prop.tipo === 'numero' ? Number(valor) : valor;
    return cond === 'desde' ? v >= meta : cond === 'hasta' ? v <= meta : v === meta;
  }

  // Entradas de la base que pasan los filtros de la vista, en su orden.
  // Las que no tienen el valor por el que se ordena van al final.
  function entradas(datos, b, vista) {
    const props = [TITULO, ...b.propiedades];
    const lista = datos.notas.filter((n) => n.baseId === b.id
      && vista.filtros.every((f) => cumple(datos, n, buscar(props, f.prop), f)));
    const prop = vista.orden && buscar(props, vista.orden.prop);
    if (!prop) return lista.sort((x, y) => x.creada - y.creada);
    const clave = (n) => {
      const v = valorDe(n, prop);
      if (v === undefined) return undefined;
      if (prop.tipo === 'seleccion') return prop.opciones.findIndex((o) => o.id === v);
      return prop.tipo === 'numero' || prop.tipo === 'casilla' ? Number(v) : textoDe(datos, n, prop) || undefined;
    };
    const signo = vista.orden.desc ? -1 : 1;
    return lista.map((n) => [clave(n), n]).sort(([x], [y]) => {
      if (x === undefined || y === undefined) return (x === undefined) - (y === undefined);
      return signo * (typeof x === 'number' ? x - y : x.localeCompare(y, 'es', { numeric: true }));
    }).map(([, n]) => n);
  }

  // La propiedad elegida para una vista o, si no hay, la primera que sirva.
  const propiedadPara = (b, id, tipos) =>
    b.propiedades.find((p) => p.id === id && tipos.includes(p.tipo)) ?? b.propiedades.find((p) => tipos.includes(p.tipo));

  const agruparPor = (prop, notas) => [
    ...prop.opciones.map((o) => ({ opcion: o, notas: notas.filter((n) => valorDe(n, prop) === o.id) })),
    { opcion: null, notas: notas.filter((n) => valorDe(n, prop) === undefined) },
  ];

  const TIPOS_GRAFICO = {
    barras: ['seleccion', 'multiple', 'casilla', 'fecha'],
    linea: ['fecha'],
    proporcion: ['seleccion', 'casilla'], // una entrada con varios valores no se puede repartir
  };

  // Grupos de un gráfico: cuenta entradas o suma una propiedad numérica.
  // mes es «AAAA-MM» en los grupos por fecha, que incluyen los meses sin entradas.
  function serie(notas, prop, medida) {
    const sumar = (ns) => (medida ? ns.reduce((s, n) => s + (valorDe(n, medida) ?? 0), 0) : ns.length);
    const sin = notas.filter((n) => valorDe(n, prop) === undefined);
    let grupos;
    if (prop.tipo === 'fecha') {
      const meses = notas.map((n) => valorDe(n, prop)?.slice(0, 7)).filter(Boolean).sort();
      grupos = [];
      if (meses.length) {
        let [a, m] = meses[0].split('-').map(Number);
        const [finA, finM] = meses.at(-1).split('-').map(Number);
        // Con un rango enorme (una fecha mal escrita) solo se muestran los meses con entradas.
        const seguido = (finA - a) * 12 + finM - m < 120;
        const lista = seguido ? [] : [...new Set(meses)];
        for (; seguido && (a < finA || (a === finA && m <= finM)); m === 12 ? (a++, m = 1) : m++) {
          lista.push(`${String(a).padStart(4, '0')}-${String(m).padStart(2, '0')}`);
        }
        grupos = lista.map((mes) => ({ mes, notas: notas.filter((n) => valorDe(n, prop)?.startsWith(mes)) }));
      }
    } else if (prop.tipo === 'casilla') {
      return [{ nombre: 'Sí', color: 2, notas: notas.filter((n) => valorDe(n, prop)) }, { nombre: 'No', notas: sin }]
        .map((g) => ({ ...g, valor: sumar(g.notas) }));
    } else {
      grupos = prop.opciones.map((o) => ({
        nombre: o.nombre, color: o.color, notas: notas.filter((n) => [valorDe(n, prop)].flat().includes(o.id)),
      }));
    }
    if (sin.length) grupos.push({ nombre: 'Sin valor', sinValor: true, notas: sin });
    return grupos.map((g) => ({ ...g, valor: sumar(g.notas) }));
  }

  // Partes de un todo: sin ceros y con las menores reunidas en «Otras» si pasan de seis.
  function partes(grupos) {
    const conValor = grupos.filter((g) => g.valor > 0);
    if (conValor.length <= 6) return conValor;
    const menores = [...conValor].sort((a, b) => a.valor - b.valor).slice(0, conValor.length - 5);
    return [...conValor.filter((g) => !menores.includes(g)),
      { nombre: 'Otras', valor: menores.reduce((s, g) => s + g.valor, 0) }];
  }

  const api = {
    TIPOS, VISTAS, GRAFICOS, TITULO, CONDICIONES, TIPOS_GRAFICO, pideValor, crearBase, editarBase, borrarBase,
    agregarPropiedad, renombrarPropiedad, quitarPropiedad, agregarOpcion, renombrarOpcion, quitarOpcion, subir,
    agregarVista, editarVista, quitarVista, ponerValor, cambiarValor, valorDe, textoDe, entradas, propiedadPara,
    agruparPor, serie, partes,
  };
  if (typeof module !== 'undefined') module.exports = api;
  else raiz.Bases = api;
})(globalThis);
