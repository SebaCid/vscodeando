'use strict';

// Apariencia elegida en Ajustes. Se carga antes de mostrar la página para que no
// parpadee con otros colores. Los estilos y las formas están en estilos.css.

const CLAVE_APARIENCIA = 'segundo-cerebro-apariencia';
const MODOS = { claro: 'Claro', oscuro: 'Oscuro', dispositivo: 'Igual al dispositivo' };
const ESTILOS = {
  plano: 'Plano', '3d': '3D', relieve: 'Relieve suave', cristal: 'Cristal', contorno: 'Contorno', comic: 'Cómic', neon: 'Neón',
};
const FORMAS = {
  suave: 'Suave', redondeado: 'Redondeado', capsula: 'Cápsula', redondas: 'Puntas redondas',
  cuadrado: 'Cuadrado', afiladas: 'Puntas afiladas', biselado: 'Biselado', hoja: 'Hoja',
};
if (!CSS.supports('corner-shape', 'bevel')) delete FORMAS.biselado;
const FLUORESCENTES = {
  '#39ff14': 'Verde', '#f4ff1f': 'Amarillo', '#ff6a00': 'Naranja', '#ff1744': 'Rojo', '#ff2bd6': 'Rosa', '#b026ff': 'Violeta', '#00f0ff': 'Celeste',
};
const OTROS_COLORES = {
  '#1f6fd6': 'Azul', '#0b8a83': 'Turquesa', '#2e8540': 'Verde bosque', '#b7791f': 'Ocre', '#c0392b': 'Ladrillo', '#8e44ad': 'Morado', '#6b7280': 'Gris',
};
const FONDOS = { claro: ['#eef2f3', '#ffffff'], oscuro: ['#1a262b', '#1a262b'] }; // el más exigente para leer y el de las notas

const ORIGINAL = { modo: 'dispositivo', estilo: 'plano', forma: 'suave', color: null, titulos: {} };
let apariencia = { ...ORIGINAL };
try {
  const crudo = localStorage.getItem(CLAVE_APARIENCIA);
  const g = crudo in FORMAS ? { forma: crudo } : JSON.parse(crudo) ?? {}; // al principio solo se guardaba la forma
  if (g.modo in MODOS) apariencia.modo = g.modo;
  if (g.estilo in ESTILOS) apariencia.estilo = g.estilo;
  if (g.forma in FORMAS) apariencia.forma = g.forma;
  if (Colores.esColor(g.color)) apariencia.color = g.color;
  apariencia.titulos = Object.fromEntries(Object.entries(g.titulos ?? {}).filter(([n, c]) => /^[1-6]$/.test(n) && Colores.esColor(c)));
} catch { /* se usa la original */ }

const oscuroDelDispositivo = matchMedia('(prefers-color-scheme: dark)');
let dispositivoOscuro = () => oscuroDelDispositivo.matches;
const temaActual = () => (apariencia.modo === 'oscuro' || (apariencia.modo === 'dispositivo' && dispositivoOscuro()) ? 'oscuro' : 'claro');

function aplicarApariencia() {
  const { dataset, style } = document.documentElement;
  const { estilo, forma, color, titulos } = apariencia;
  const tema = temaActual();
  Object.assign(dataset, { tema, estilo, apariencia: forma });
  style.colorScheme = tema === 'oscuro' ? 'dark' : 'light';
  const poner = (nombre, valor) => (valor ? style.setProperty(nombre, valor) : style.removeProperty(nombre));
  poner('--marca', color && Colores.legible(color, FONDOS[tema][0])); // para textos y líneas
  poner('--marca-fondo', color);
  poner('--sobre-marca', color && Colores.encima(color));
  for (let n = 1; n <= 6; n++) poner(`--titulo-${n}`, titulos[n]);
}

function cambiarApariencia(cambios) {
  apariencia = { ...apariencia, ...cambios };
  aplicarApariencia();
  try {
    localStorage.setItem(CLAVE_APARIENCIA, JSON.stringify(apariencia));
  } catch { /* sin espacio: vale hasta cerrar la app */ }
}

oscuroDelDispositivo.addEventListener('change', aplicarApariencia);
aplicarApariencia();
