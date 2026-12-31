// Cálculos de contraste (WCAG) para que cualquier color elegido se pueda leer.
(function (raiz) {
  'use strict';

  const partes = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const esColor = (hex) => typeof hex === 'string' && /^#[0-9a-f]{6}$/i.test(hex);

  function luz(hex) {
    const [r, g, b] = partes(hex).map((x) => {
      const c = x / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }

  function contraste(a, b) {
    const [mayor, menor] = [luz(a), luz(b)].sort((x, y) => y - x);
    return (mayor + 0.05) / (menor + 0.05);
  }

  const mezclar = (a, b, parte) => {
    const otra = partes(b);
    return `#${partes(a).map((x, i) => Math.round(x + (otra[i] - x) * parte).toString(16).padStart(2, '0')).join('')}`;
  };

  // El mismo color, aclarado u oscurecido solo lo necesario para leerse sobre el fondo.
  function legible(hex, fondo, minimo = 4.5) {
    const hacia = contraste('#000000', fondo) > contraste('#ffffff', fondo) ? '#000000' : '#ffffff';
    for (let parte = 0; parte < 1; parte += 0.04) {
      const c = mezclar(hex, hacia, parte);
      if (contraste(c, fondo) >= minimo) return c;
    }
    return hacia;
  }

  // Color del texto que va encima.
  const encima = (hex) => (contraste('#10191d', hex) >= contraste('#ffffff', hex) ? '#10191d' : '#ffffff');

  const api = { esColor, contraste, legible, encima };
  if (typeof module !== 'undefined') module.exports = api;
  else raiz.Colores = api;
})(globalThis);
