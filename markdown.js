// Convierte Markdown con la sintaxis de Obsidian en HTML. El HTML escrito dentro
// de una nota se muestra como texto, salvo <u>, <sub> y <sup>, y los enlaces javascript: se descartan.
(function (raiz) {
  'use strict';

  const markdownit = typeof module !== 'undefined' ? require('./vendor/markdown-it.min.js') : raiz.markdownit;
  const md = markdownit({ html: false, linkify: true, breaks: true });
  md.linkify.set({ fuzzyLink: false, fuzzyEmail: false });
  const escapar = md.utils.escapeHtml;

  // [[Nota]], [[Nota|texto]] y [[Nota#Título]]. ![[Nota]] se muestra como enlace.
  md.inline.ruler.before('link', 'enlace_nota', (state, silent) => {
    const patron = /!?\[\[([^\[\]\n|]+?)(?:\\?\|([^\[\]\n]*))?\]\]/y;
    patron.lastIndex = state.pos;
    const m = patron.exec(state.src);
    if (!m) return false;
    if (!silent) {
      const token = state.push('enlace_nota', '', 0);
      token.meta = { destino: m[1].trim(), alias: (m[2] || '').trim() };
      token.content = token.meta.alias || token.meta.destino.replace(/^#/, '').replace('#', ' › ');
    }
    state.pos = patron.lastIndex;
    return true;
  });
  md.renderer.rules.enlace_nota = (tokens, i, _opciones, env) => {
    const { content, meta } = tokens[i];
    const existe = !env.existe || env.existe(meta.destino);
    return `<a href="#" class="enlace-nota${existe ? '' : ' sin-crear'}" data-destino="${escapar(meta.destino)}"`
      + `${existe ? '' : ' title="Esta nota aún no existe. Toca para crearla."'}>${escapar(content)}</a>`;
  };

  // #etiqueta: no puede ser solo números ni ir pegada a otra palabra.
  md.inline.ruler.before('link', 'etiqueta', (state, silent) => {
    if (state.src[state.pos] !== '#' || (state.pos > 0 && !/\s/.test(state.src[state.pos - 1]))) return false;
    const patron = /#(?=[\p{N}]*[\p{L}\p{M}_/-])[\p{L}\p{M}\p{N}_/-]+/uy;
    patron.lastIndex = state.pos;
    const m = patron.exec(state.src);
    if (!m) return false;
    if (!silent) state.push('etiqueta', '', 0).content = m[0];
    state.pos = patron.lastIndex;
    return true;
  });
  md.renderer.rules.etiqueta = (tokens, i) =>
    `<a href="#" class="hashtag" data-etiqueta="${escapar(tokens[i].content)}">${escapar(tokens[i].content)}</a>`;

  // ==resaltado==
  md.inline.ruler.before('link', 'resaltado', (state, silent) => {
    const { src, pos, posMax } = state;
    if (!src.startsWith('==', pos)) return false;
    const fin = src.indexOf('==', pos + 2);
    if (fin <= pos + 2 || fin + 2 > posMax || /\s/.test(src[pos + 2]) || /\s/.test(src[fin - 1])) return false;
    if (!silent) {
      state.push('mark_open', 'mark', 1);
      state.pos = pos + 2;
      state.posMax = fin;
      state.md.inline.tokenize(state);
      state.push('mark_close', 'mark', -1);
      state.posMax = posMax;
    }
    state.pos = fin + 2;
    return true;
  });

  // Subrayado, subíndice y superíndice: <u>, <sub> y <sup>, sin atributos y
  // con su cierre. Obsidian los escribe igual.
  md.inline.ruler.before('link', 'etiqueta_html', (state, silent) => {
    const { src, pos, posMax } = state;
    const tag = ['u', 'sub', 'sup'].find((t) => src.startsWith(`<${t}>`, pos));
    if (!tag) return false;
    const inicio = pos + tag.length + 2;
    const cierre = `</${tag}>`;
    const fin = src.indexOf(cierre, inicio);
    if (fin <= inicio || fin + cierre.length > posMax) return false;
    if (!silent) {
      state.push('marca_open', tag, 1);
      state.pos = inicio;
      state.posMax = fin;
      state.md.inline.tokenize(state);
      state.push('marca_close', tag, -1);
      state.posMax = posMax;
    }
    state.pos = fin + cierre.length;
    return true;
  });

  // Casillas: «- [ ]» pendiente, «- [x]» hecha.
  md.core.ruler.after('block', 'tareas', (state) => {
    state.tokens.forEach((token, i) => {
      if (token.type !== 'inline' || state.tokens[i - 1].type !== 'paragraph_open' || state.tokens[i - 2]?.type !== 'list_item_open') return;
      const m = /^\[([ xX])\][ \t]+(?=\S)/.exec(token.content);
      if (!m) return;
      token.content = token.content.slice(m[0].length);
      state.tokens[i - 2].meta = { linea: token.map[0], hecha: m[1] !== ' ' };
    });
  });
  md.renderer.rules.list_item_open = (tokens, i, opciones, _env, self) => {
    const { meta } = tokens[i];
    if (!meta) return self.renderToken(tokens, i, opciones);
    return `<li class="tarea${meta.hecha ? ' hecha' : ''}"><input type="checkbox" aria-label="Tarea hecha" data-linea="${meta.linea}"${meta.hecha ? ' checked' : ''}>`;
  };

  // 📅 2026-12-31, el formato de fechas del complemento Tasks de Obsidian.
  const textoNormal = md.renderer.rules.text;
  md.renderer.rules.text = (...args) => textoNormal(...args)
    .replace(/📅\uFE0F?\s*\d{4}-\d{2}-\d{2}(?!\d)/gu, (f) => `<span class="fecha-tarea">${args[3]?.verFecha?.(f) ?? f}</span>`);

  const abrirFuera = md.renderer.rules.link_open || ((t, i, o, _e, self) => self.renderToken(t, i, o));
  md.renderer.rules.link_open = (tokens, i, ...resto) => {
    tokens[i].attrSet('target', '_blank');
    tokens[i].attrSet('rel', 'noopener noreferrer');
    return abrirFuera(tokens, i, ...resto);
  };

  // existe(destino) indica si un enlace lleva a una nota ya creada; verFecha
  // cambia «📅 2026-12-31» al formato elegido.
  const aHtml = (texto, existe, verFecha) => md.render(texto, { existe, verFecha });

  // Texto sin marcas y número de tareas, para las tarjetas de la lista.
  function resumir(texto) {
    const lineas = [];
    const tareas = { total: 0, hechas: 0 };
    let marca = '';
    for (const token of md.parse(texto, {})) {
      if (token.type === 'list_item_open') {
        if (token.meta) {
          tareas.total++;
          if (token.meta.hecha) tareas.hechas++;
        }
        marca = token.meta ? (token.meta.hecha ? '☑ ' : '☐ ') : '• ';
      } else if (token.type === 'inline') {
        lineas.push(marca + token.children.map((t) => (/break$/.test(t.type) ? '\n' : t.content)).join(''));
        marca = '';
      } else if (token.type === 'fence' || token.type === 'code_block') {
        lineas.push(token.content.trimEnd());
      }
    }
    return { texto: lineas.join('\n'), tareas };
  }

  // Tareas del texto, con su línea y lo que sigue a la casilla en esa línea.
  function tareas(texto) {
    const tokens = md.parse(texto, {});
    return tokens.flatMap((t, i) => (t.type === 'list_item_open' && t.meta
      ? [{ ...t.meta, texto: tokens[i + 2].content.split('\n')[0] }] : []));
  }

  const api = { aHtml, resumir, tareas };
  if (typeof module !== 'undefined') module.exports = api;
  else raiz.Markdown = api;
})(globalThis);
