# Segundo cerebro

App web para tomar notas, enlazarlas, organizar tareas y llevar bases de datos. Funciona en teléfono y computador, también sin conexión.

- **Menú lateral:** carpetas dentro de carpetas, bases y notas sueltas. Las carpetas del primer nivel son las áreas de tu vida; se ordenan y se archivan. Para mover una nota se arrastra a una carpeta; en el teléfono, manteniéndola presionada y moviendo el dedo. Si se mantiene presionada sin moverla, o con el botón derecho del mouse, se abre un menú para crear una carpeta o una nota ahí mismo, moverla o eliminarla. También se mueve con el botón 👉📂 dentro de la nota. En el teléfono, el menú se abre deslizando el dedo hacia la derecha.
- **Botón +:** crea una nota, una carpeta o una base de datos en el lugar que estás viendo.
- **Leer y editar:** un botón alterna entre ambas vistas; muestra un ojo al leer y un lápiz al editar (Ctrl+E o ⌘E). Los cambios se guardan solos.
- **Hoy:** tareas atrasadas y de hoy, con tarea rápida y cambio de fecha. Cada carpeta muestra además sus tareas pendientes.
- **Turnos:** recibe las noches de turno desde la app de Pautas, las muestra en Hoy, las marca en los calendarios y guarda una noche como nota.
- **Buscador:** no distingue tildes ni mayúsculas.
- **Ajustes:** apariencia (modo claro u oscuro, estilo, forma, color principal y color de cada nivel de título), formato de fecha (día/mes/año, mes/día/año, año-mes-día y otros), copia de seguridad, papelera de 30 días, áreas archivadas e instalación.

## Cómo se escribe

Al escribir `/` se abre un menú con todas las opciones: títulos, listas, formatos, fecha, tabla, enlaces y más. Se filtra escribiendo, por ejemplo `/tabla`.

Con `@` se elige una fecha: calendario, hoy, mañana, próximo lunes, fin de mes y otras. También entiende fechas escritas, como `@15/8`, `@15 de agosto` o `@en 10 días`.

Las notas usan Markdown con la sintaxis de Obsidian. Al completar una marca y seguir con un espacio, los símbolos se ocultan y queda el resultado; la nota se guarda igual, con sus símbolos:

| Escribes | Resultado |
| --- | --- |
| `[[Nota]]`, `[[Nota\|texto]]`, `[[Nota#Título]]` | Enlace a otra nota. Al escribir `[[` aparecen sugerencias |
| `- [ ] Pagar la luz` | Tarea que se marca al leer o al escribir |
| `- [ ] Pagar la luz 📅 2026-12-31` | Tarea que aparece en Hoy desde ese día (formato del complemento Tasks) |
| `#idea` | Etiqueta. Al tocarla se buscan las notas que la llevan |
| `# Título` … `###### Título` | Títulos de seis niveles, con un espacio después de los `#` |
| `**negrita**`, `*cursiva*`, `~~tachado~~`, `==resaltado==` | Formato del texto |
| `<u>subrayado</u>`, `H<sub>2</sub>O`, `x<sup>2</sup>` | Subrayado, subíndice y superíndice. Son las únicas etiquetas HTML que se aplican |
| Tablas, `` `código` `` | Igual que en Obsidian |

Para conectar ideas al estilo Zettelkasten:

- Cada nota muestra al pie las notas que la enlazan.
- Un enlace a una nota que no existe se ve punteado y, al tocarlo, la crea.
- Al cambiar el título de una nota se actualizan sus enlaces. Por eso los títulos no se repiten ni llevan `# | ^ : [ ] / \ %%`.

En el editor, los botones ponen y quitan cada formato sobre el texto elegido. «Fecha» abre un calendario; sobre una tarea que ya tiene fecha, la cambia. El resto del HTML escrito en una nota se muestra como texto y no se ejecuta. Todavía no se incrustan notas (`![[Nota]]` se ve como enlace) ni se enlaza a párrafos.

## Bases de datos

Una base reúne notas que comparten propiedades, como en Notion. Cada entrada es una nota normal, así que también lleva texto, enlaces y tareas, y aparece en el buscador.

- **Propiedades:** texto, número, selección, selección múltiple, fecha, casilla, enlace web y enlace a nota.
- **Vistas:** tabla (se edita en la misma celda), kanban, calendario, lista y gráfico. Cada base parte con las cinco y puedes agregar más.
- **Gráficos:** barras, línea por mes y proporción. Cuentan entradas o suman una propiedad numérica.
- Cada vista guarda sus filtros, su orden y las propiedades que muestra. Cambiar una vista nunca cambia las notas.

Una nota pertenece a una sola base y va en la misma carpeta. Si borras una base, sus notas se conservan sin esas propiedades, que vuelven si recuperas la base de la papelera.

## Conexión con Obsidian

«Conectar con Obsidian», en el menú lateral, en Hoy o en Ajustes, elige la carpeta de tu bóveda en ese dispositivo. Desde ahí, las notas y carpetas son las mismas en las dos apps: se sincronizan al abrir la app, al volver a ella y después de cada cambio. Con la app cerrada no se sincroniza.

- **Dónde funciona:** Chrome en Android (132 o posterior) y Chrome o Edge en el computador, con la app en su propia dirección `https`. En Android, la bóveda debe estar en el almacenamiento del dispositivo, no en el de la app de Obsidian.
- **Botones:** el del menú lateral conecta, sincroniza o reconecta, según haga falta. Cada nota tiene además «Abrir en Obsidian».
- **Al conectar** no se modifica ningún archivo existente. Las propiedades de Obsidian que la app no usa se conservan.
- **Si una nota cambió en los dos lados**, se guardan las dos versiones; una queda como «Nota (conflicto 2026-12-31)».
- **Lo que borras** en Obsidian va a la papelera de la app, y lo que borras en la app va a la carpeta `.trash` de la bóveda. Si desaparecen muchas notas a la vez, la app pregunta antes.
- Las imágenes y otros adjuntos se quedan en la bóveda: la app no los muestra ni los toca.
- El navegador puede pedir permiso otra vez para usar la carpeta; la app muestra entonces el botón «Reconectar».

## Conexión con Pautas

Pautas abre esta app con las noches en la dirección, después de `#pauta=`. Esa parte de una dirección no se envía al servidor; la app la lee, la borra de la dirección y guarda los turnos en el navegador. Es un envío y no una sincronización: tras un cambio en Pautas hay que enviar otra vez. Cada envío reemplaza los turnos de su período y se puede deshacer. No cambia las notas ya guardadas.

Los turnos no van en la copia de seguridad ni a Obsidian, salvo las noches que guardes como nota.

El contenido es JSON en base64 para direcciones: `{ version: 1, desde, hasta, origen, textos: [], noches: [[dia, nombre, [puesto, quienes, puesto, quienes…]]] }`, con días `AAAA-MM-DD`; nombre, puesto y quienes son posiciones de `textos`, para que el enlace sea corto. Un día entre `desde` y `hasta` que no está en `noches` es libre.

## Cómo ejecutarla

Descarga el repositorio y abre `index.html` en el navegador. No hay que instalar nada.

Para instalarla en el teléfono hace falta publicarla en una dirección `https`, por ejemplo con GitHub Pages: basta con copiar los archivos, sin ningún paso previo. Al abrirla, el menú del navegador ofrece instalarla y desde ahí funciona sin conexión.

Para probarla en este computador como si estuviera publicada:

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

Luego abre `http://localhost:8000`.

## Dónde se guardan las notas

En el navegador donde las escribes (`localStorage`) y, si la conectas, en la carpeta de tu bóveda de Obsidian. No se envían a ningún servidor ni al repositorio. Esto implica que:

- El teléfono y el computador no comparten notas por sí solos. Si ambos están conectados a una bóveda que Obsidian ya sincroniza, se comparten por ahí; si no, descarga una copia y restáurala en el otro.
- Si borras los datos del navegador, pierdes las notas. La app recuerda hacer una copia cada siete días.
- El navegador también puede borrarlas por su cuenta: Safari lo hace [tras siete días de uso sin abrir el sitio](https://developer.mozilla.org/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria), salvo que la app esté instalada.
- Las notas no pasan de una dirección a otra: las que escribas abriendo el archivo no aparecen en `http://…`.

La copia es un ZIP con cada nota como archivo `.md` en su carpeta, con sus propiedades al comienzo, para abrirlas en Obsidian u otro editor. Incluye además `segundo-cerebro.json`, que es lo que se usa al restaurar: los cambios que hagas en los `.md` no vuelven a la app. Restaurar reemplaza todo lo que haya. La copia no va cifrada.

Este repositorio es público: no guardes en él notas personales, copias de seguridad ni contraseñas.

## Tecnología

HTML, CSS y JavaScript, sin compilación. Para una app de este tamaño basta con eso, y se abre en cualquier dispositivo. Usa dos bibliotecas con licencia MIT, incluidas en `vendor/`: [markdown-it](https://github.com/markdown-it/markdown-it) 15.2.1 para leer y [CodeMirror](https://codemirror.net/) 6 para escribir (`state` 6.7.6, `view` 6.44.5 y `commands` 6.11.2, unidos con esbuild en la variable `CM`).

| Archivo | Contenido |
| --- | --- |
| `index.html` | Estructura de la pantalla |
| `estilos.css` | Diseño para teléfono, computador y modo oscuro |
| `notas.js` | Datos, guardado, búsqueda y enlaces |
| `editor.js`, `vivo.js` | Campo donde se escribe la nota y qué símbolos oculta |
| `carpetas.js` | Árbol de carpetas y áreas |
| `tareas.js` | Tareas escritas en las notas y sus fechas |
| `papelera.js` | Borrar y recuperar |
| `copia.js` | Copia de seguridad en ZIP |
| `obsidian.js`, `vinculo.js` | Conexión con una bóveda de Obsidian |
| `apariencia.js`, `colores.js` | Modo, estilos, formas y colores |
| `fechas.js` | Formatos para mostrar fechas |
| `bases.js` | Propiedades, filtros, orden y datos de los gráficos |
| `markdown.js` | Conversión de Markdown y sintaxis de Obsidian |
| `formato.js` | Poner y quitar formatos en el editor |
| `app.js` | Lista de notas, lectura y edición |
| `menu.js` | Menú lateral, carpetas y botón «+» |
| `arrastrar.js` | Mantener presionado y mover con el dedo |
| `opciones.js` | Menú de una nota, carpeta o base |
| `deslizar.js` | Abrir y cerrar el menú deslizando el dedo |
| `hoy.js` | Hoy y tareas de cada carpeta |
| `pauta.js`, `turnos.js` | Turnos recibidos desde la app de Pautas |
| `calendario.js` | Elegir una fecha al escribir |
| `ajustes.js` | Copia, papelera, áreas archivadas e instalación |
| `historial.js` | Botón «atrás» del teléfono o del navegador |
| `vistas.js` | Pantallas de las bases y sus vistas |
| `sw.js`, `manifest.webmanifest` | Uso sin conexión e instalación. Un archivo nuevo se agrega a la lista de `sw.js` |
| `img/` | Logo e iconos |

## Pruebas

Con [Node.js](https://nodejs.org) 22 o posterior:

```sh
node --test
```
