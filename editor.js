'use strict';

// Editor de la nota: se escribe en Markdown y al completar cada marca queda a la
// vista solo el resultado. El texto guardado no cambia. La pantalla la lleva
// CodeMirror; qué se oculta lo decide vivo.js. El resto de la app lo usa como un
// campo de texto: value, selectionStart, selectionEnd y los avisos input, select y blur.

(() => {
  const { EditorState, StateField, Prec, Compartment, EditorView, Decoration, WidgetType, keymap, placeholder,
    history, historyKeymap, standardKeymap, insertNewline } = CM;
  const campo = document.getElementById('nota-texto');

  // --- Lo que reemplaza a las marcas ---

  class Pieza extends WidgetType {
    constructor(clave, dibujar) { super(); Object.assign(this, { clave, dibujar }); }
    eq(otra) { return otra.clave === this.clave; }
    toDOM(v) { return this.dibujar(v); }
    ignoreEvent() { return true; }
  }

  const hacer = (etiqueta, clase, texto = '') => {
    const el = document.createElement(etiqueta);
    el.className = clase;
    if (texto) el.textContent = texto;
    return el;
  };
  // Sin esto, tocar la pieza movería el cursor y abriría el teclado.
  const alTocar = (el, accion) => {
    el.addEventListener('mousedown', (e) => e.preventDefault());
    el.addEventListener('click', (e) => { e.preventDefault(); accion(); });
    return el;
  };

  const punto = new Pieza('punto', () => hacer('span', 'v-signo', '•'));
  const raya = new Pieza('raya', () => hacer('span', 'v-raya'));
  const casilla = (hecha, suelta) => new Pieza(`casilla ${hecha} ${suelta}`, (v) => {
    const marco = hacer('span', suelta ? 'v-casilla' : 'v-signo v-casilla');
    const control = hacer('input', '');
    Object.assign(control, { type: 'checkbox', checked: hecha, tabIndex: -1, ariaLabel: 'Tarea hecha' });
    marco.append(alTocar(control, () => {
      const linea = v.state.doc.lineAt(v.posAtDOM(marco));
      const desde = linea.from + linea.text.search(/\[[ xX]\]/) + 1;
      v.dispatch({ changes: { from: desde, to: desde + 1, insert: hecha ? ' ' : 'x' }, userEvent: 'input.menu' });
    }));
    return marco;
  });
  const fecha = (texto) => new Pieza(`fecha ${verFechas(texto)}`, (v) => {
    const el = hacer('span', 'fecha-tarea', verFechas(texto));
    return alTocar(el, () => {
      const fin = v.posAtDOM(el) + texto.length;
      campo.setSelectionRange(fin, fin);
      ponerFechaEnNota();
    });
  });
  const tabla = (texto) => new Pieza(`tabla ${texto}`, (v) => {
    const el = hacer('div', 'markdown v-tabla');
    el.innerHTML = Markdown.aHtml(texto, null, verFechas); // escapa el HTML de la nota
    el.title = 'Toca para editar la tabla';
    return alTocar(el, () => {
      v.dispatch({ selection: { anchor: v.posAtDOM(el) }, scrollIntoView: true });
      v.focus();
    });
  });

  // --- Aspecto del texto ---

  // El texto completo se pide varias veces por tecla: se arma una sola.
  let armado = { doc: null, texto: '' };
  function textoDe({ doc }) {
    if (armado.doc !== doc) armado = { doc, texto: doc.toString() };
    return armado.texto;
  }

  const NADA = Decoration.replace({});
  const pieza = (widget) => Decoration.replace({ widget });

  function vestir(estado, recien) {
    const texto = textoDe(estado);
    const { from, to, empty, head } = estado.selection.main;
    const analisis = Vivo.analizar(texto, { cursor: empty ? head : -1, recien });
    const ocultos = analisis.ocultos.map(({ desde, hasta, tipo, hecha, suelta }) => ({
      punto: () => pieza(punto),
      casilla: () => pieza(casilla(hecha, suelta)),
      raya: () => pieza(raya),
      fecha: () => pieza(fecha(texto.slice(desde, hasta))),
    }[tipo]?.() ?? NADA).range(desde, hasta));
    const adornos = [
      ...ocultos,
      ...analisis.marcas.map((m) => Decoration.mark({ class: m.clase }).range(m.desde, m.hasta)),
      ...analisis.lineas.map((l) => Decoration.line({
        class: l.clase, ...(l.nivel && { attributes: { style: `--nivel: ${l.nivel}` } }),
      }).range(l.pos)),
      // La tabla se ve armada mientras el cursor está en otra parte.
      ...analisis.tablas.map((t) => (from <= t.hasta && to >= t.desde ? null
        : Decoration.replace({ widget: tabla(texto.slice(t.desde, t.hasta)), block: true }).range(t.desde, t.hasta))).filter(Boolean),
    ];
    return { analisis, recien, adornos: Decoration.set(adornos, true), atomicos: Decoration.set(ocultos, true) };
  }

  const aspecto = StateField.define({
    create: (estado) => vestir(estado, -1),
    update(antes, tr) {
      if (!tr.docChanged && !tr.selection) return antes;
      const teclea = tr.docChanged && tr.isUserEvent('input.type');
      return vestir(tr.state, teclea ? tr.state.selection.main.head : -1);
    },
    provide: (f) => [
      EditorView.decorations.from(f, (x) => x.adornos),
      EditorView.atomicRanges.of((v) => v.state.field(f).atomicos),
    ],
  });
  const analisisDe = (v) => v.state.field(aspecto).analisis;

  // --- Teclas ---

  function borrarAtras(v) {
    const { from, to, empty } = v.state.selection.main;
    const analisis = analisisDe(v);
    const tramos = empty ? Vivo.retroceso(v.state.doc.toString(), analisis, from) : Vivo.borrar(analisis, from, to);
    if (!tramos) return false;
    if (tramos.length) {
      // Un solo cambio que llega hasta el cursor: si queda antes, en Android el
      // teclado pierde la cuenta de lo escrito.
      const desde = tramos[0][0];
      const hasta = Math.max(to, tramos.at(-1)[1]);
      const queda = (fin) => {
        let texto = '';
        let pos = desde;
        for (const [a, b] of [...tramos, [fin, fin]]) {
          texto += v.state.sliceDoc(pos, Math.max(pos, Math.min(a, fin)));
          pos = Math.max(pos, b);
        }
        return texto;
      };
      v.dispatch({
        changes: { from: desde, to: hasta, insert: queda(hasta) }, selection: { anchor: desde + queda(to).length },
        userEvent: 'delete.backward', scrollIntoView: true,
      });
    }
    return true;
  }

  // Enter dentro de una lista o cita agrega otro punto; en uno vacío, la termina.
  // En medio de un formato, lo cierra en esta línea y lo sigue en la próxima.
  function saltarLinea(v) {
    const { empty, head } = v.state.selection.main;
    if (!empty) return insertNewline(v);
    const analisis = analisisDe(v);
    const linea = v.state.doc.lineAt(head);
    if (analisis.lineas.some((l) => l.pos === linea.from && l.clase.includes('v-bloque-codigo'))) return insertNewline(v);
    let p = head;
    for (let o; (o = analisis.ocultos.find((x) => x.tipo === 'cierra' && x.desde === p && x.hasta > p));) p = o.hasta;
    const dentro = analisis.pares.filter(({ abre, cierra }) => abre[1] <= p && cierra[0] >= p).sort((a, b) => a.abre[0] - b.abre[0]);
    const enlace = dentro.find((x) => x.clase.includes('v-enlace') || x.clase === 'v-codigo');
    if (enlace) {
      p = enlace.cierra[1];
      dentro.length = 0;
    }
    const m = /^((?: {0,3}>[ \t]?)*)(\s*)(?:([-*+]|(\d+)([.)]))([ \t]+)(\[[ xX]\][ \t]+)?)?/.exec(linea.text);
    const [todo, cita, sangria, signo, numero, cierreNumero, espacio, tarea] = m;
    let prefijo = '';
    if ((signo || cita) && p - linea.from >= todo.length) {
      if (!linea.text.slice(todo.length).trim()) {
        v.dispatch({ changes: { from: linea.from, to: linea.to }, userEvent: 'delete', scrollIntoView: true });
        return true;
      }
      prefijo = cita + (signo ? sangria + (numero ? Number(numero) + 1 + cierreNumero : signo) + espacio + (tarea ? '[ ] ' : '') : '');
    }
    const trozo = ([a, b]) => v.state.sliceDoc(a, b);
    const texto = `${dentro.map((x) => trozo(x.cierra)).reverse().join('')}\n${prefijo}${dentro.map((x) => trozo(x.abre)).join('')}`;
    v.dispatch({ changes: { from: p, insert: texto }, selection: { anchor: p + texto.length }, userEvent: 'input', scrollIntoView: true });
    return true;
  }

  // --- Marcas que quedan sin terminar ---

  // Al salir de un formato vacío se quita, y si termina en espacios se dejan fuera:
  // «**hola **» no es negrita en Markdown.
  function arreglar(texto, cursor) {
    const { pares } = Vivo.analizar(texto, { cursor });
    const par = pares.filter(({ abre, cierra, clase }) => cierra[0] === cursor && !/v-codigo|v-enlace/.test(clase)
      && !/\S$/.test(texto.slice(abre[1], cierra[0]))).sort((a, b) => b.abre[0] - a.abre[0])[0];
    if (!par) return null;
    const dentro = texto.slice(par.abre[1], par.cierra[0]);
    const palabras = dentro.trimEnd();
    const abre = palabras && texto.slice(...par.abre);
    const cierra = palabras && texto.slice(...par.cierra);
    return { from: par.abre[0], to: par.cierra[1], insert: abre + palabras + cierra + dentro.slice(palabras.length) };
  }

  function ordenar(cursor) {
    for (let i = 0; i < 4; i++) {
      const cambio = arreglar(campo.value, cursor);
      if (!cambio) return;
      vista.dispatch({ changes: cambio, userEvent: 'input.menu' });
      cursor = cambio.from + cambio.insert.length;
    }
  }

  // --- La vista y su comportamiento de campo de texto ---

  const avisar = (nombre) => campo.dispatchEvent(new Event(nombre));
  const deshacer = new Compartment();
  let callado = false; // la app cambia el texto completo, no la persona
  const extensiones = [
    aspecto,
    deshacer.of(history()),
    Prec.high(keymap.of([{ key: 'Backspace', run: borrarAtras }, { key: 'Enter', run: saltarLinea }])),
    // Ctrl+U es subrayado (app.js).
    keymap.of([...standardKeymap, ...historyKeymap.filter((t) => t.key !== 'Mod-u')]),
    // En Android el retroceso puede llegar como un cambio de texto, sin tecla.
    EditorView.inputHandler.of((v, from, to, texto) => {
      const { empty, head } = v.state.selection.main;
      if (texto || !empty || to !== head || from < head - 2) return false;
      const tramos = Vivo.retroceso(v.state.doc.toString(), analisisDe(v), head);
      const igual = !tramos || (tramos.length === 1 && tramos[0][0] === from && tramos[0][1] === to);
      return !igual && borrarAtras(v);
    }),
    EditorView.lineWrapping,
    placeholder(campo.dataset.ayuda),
    EditorView.contentAttributes.of({
      'aria-label': campo.dataset.nombre, 'aria-controls': 'sugerencias opciones-barra', 'aria-autocomplete': 'list',
      spellcheck: 'true', autocorrect: 'on', autocapitalize: 'sentences',
    }),
    // Al tocar el final de una palabra con formato, lo que sigue va sin él.
    EditorState.transactionFilter.of((tr) => {
      if (!tr.isUserEvent('select.pointer') || tr.docChanged || !tr.selection?.main.empty) return tr;
      const { head } = tr.selection.main;
      let p = head;
      for (const { cierra } of [...tr.startState.field(aspecto).analisis.pares].sort((a, b) => a.cierra[0] - b.cierra[0])) {
        if (cierra[0] === p) [, p] = cierra;
      }
      return p === head ? tr : [tr, { selection: { anchor: p }, sequential: true }];
    }),
    EditorView.updateListener.of((u) => {
      if (callado) return;
      if (u.docChanged) avisar('input');
      if (u.selectionSet && !u.docChanged) ordenar(u.startState.selection.main.head);
      if (u.docChanged || u.selectionSet) avisar('select');
      if (u.focusChanged && !u.view.hasFocus) avisar('blur');
    }),
  ];
  const vista = new EditorView({ state: EditorState.create({ extensions: extensiones }), parent: campo });

  // Pone el texto de otra nota. No se puede deshacer hacia la anterior. No usa
  // setState porque en Android el teclado seguiría escribiendo en el texto viejo.
  function ponerTexto(texto) {
    callado = true;
    vista.dispatch({ effects: deshacer.reconfigure([]) });
    vista.dispatch({ changes: { from: 0, to: vista.state.doc.length, insert: texto }, selection: { anchor: texto.length } });
    vista.dispatch({ effects: deshacer.reconfigure(history()) });
    callado = false;
    avisar('select');
  }

  // El aviso input que ve la app es el de arriba, cuando el texto ya cambió.
  vista.contentDOM.addEventListener('input', (e) => e.stopPropagation());

  const seleccion = () => vista.state.selection.main;
  Object.defineProperties(campo, {
    value: {
      get: () => textoDe(vista.state),
      set: (t) => ponerTexto(t.replace(/\r\n?/g, '\n')),
    },
    selectionStart: { get: () => seleccion().from },
    selectionEnd: { get: () => seleccion().to },
  });
  Object.assign(campo, {
    contenido: vista.contentDOM,
    focus: () => vista.focus(),
    setSelectionRange(ini, fin) {
      const tope = (n) => Math.min(n, vista.state.doc.length);
      vista.dispatch({ selection: { anchor: tope(ini), head: tope(fin) } });
    },
    reemplazar(desde, hasta, texto) {
      vista.dispatch({
        changes: { from: desde, to: hasta, insert: texto }, selection: { anchor: desde + texto.length }, userEvent: 'input.menu', scrollIntoView: true,
      });
    },
    // Dónde se ve el cursor en la pantalla, o null si no está a la vista.
    lugarDelCursor: () => vista.coordsAtPos(seleccion().head),
    ordenar: () => ordenar(seleccion().head),
    // Formatos que rodean al cursor, de afuera hacia adentro.
    formatos: () => analisisDe(vista).pares.filter(({ abre, cierra }) => abre[1] <= seleccion().from && cierra[0] >= seleccion().to),
    // Al pedir de nuevo un formato al final de lo escrito, se sale de él; justo después, se vuelve a entrar.
    entrarOSalir(clase) {
      const { empty, head } = seleccion();
      if (!empty) return false;
      const { pares } = analisisDe(vista);
      const sale = pares.find((x) => x.clase === clase && x.cierra[0] === head);
      if (sale) {
        // Al moverse pueden salir espacios del formato: se mide desde el final.
        const [, p] = sale.cierra;
        const queda = vista.state.doc.length - p;
        vista.dispatch({ selection: { anchor: p } });
        const fin = vista.state.doc.length - queda;
        vista.dispatch({ selection: { anchor: fin } });
        vista.focus();
        return true;
      }
      const entra = pares.find((x) => x.clase === clase && x.cierra[1] === head);
      if (entra) {
        vista.dispatch({ selection: { anchor: entra.cierra[0] } });
        vista.focus();
      }
      return !!entra;
    },
  });
})();
