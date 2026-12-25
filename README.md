# Segundo cerebro

App web para tomar notas, enlazarlas y organizarlas por áreas de la vida y en bases de datos. Funciona en teléfono y computador.

Permite crear, editar y borrar notas, asignar cada una a un área (o dejarla en «Sin clasificar»), cambiar las áreas y encontrar notas con un buscador que no distingue tildes ni mayúsculas.

## Cómo se escribe

Las notas usan Markdown con la sintaxis de Obsidian:

| Escribes | Resultado |
| --- | --- |
| `[[Nota]]`, `[[Nota\|texto]]`, `[[Nota#Título]]` | Enlace a otra nota. Al escribir `[[` aparecen sugerencias |
| `- [ ] Pagar la luz` | Tarea que se marca al leer la nota |
| `📅 2026-12-31` | Fecha de una tarea (formato del complemento Tasks). Por ahora solo se muestra |
| `#idea` | Etiqueta. Al tocarla se buscan las notas que la llevan |
| `==texto==`, `**texto**`, `# Título`, tablas, código | Formato |

Para conectar ideas al estilo Zettelkasten:

- Cada nota muestra al pie las notas que la enlazan.
- Un enlace a una nota que no existe se ve punteado y, al tocarlo, la crea.
- Al cambiar el título de una nota se actualizan sus enlaces. Por eso los títulos no se repiten ni llevan `# | ^ : [ ] / \ %%`.

El HTML escrito en una nota se muestra como texto y no se ejecuta. Todavía no se incrustan notas (`![[Nota]]` se ve como enlace) ni se enlaza a párrafos.

## Bases de datos

Una base reúne notas que comparten propiedades, como en Notion. Cada entrada es una nota normal, así que también lleva texto, enlaces y tareas, y aparece en el buscador.

- **Propiedades:** texto, número, selección, selección múltiple, fecha, casilla, enlace web y enlace a nota.
- **Vistas:** tabla (se edita en la misma celda), kanban, calendario, lista y gráfico. Cada base parte con las cinco y puedes agregar más.
- **Gráficos:** barras, línea por mes y proporción. Cuentan entradas o suman una propiedad numérica.
- Cada vista guarda sus filtros, su orden y las propiedades que muestra. Cambiar una vista nunca cambia las notas.

Una nota pertenece a una sola base y toma su área. Si borras una base, sus notas se conservan sin esas propiedades.

## Cómo ejecutarla

Descarga el repositorio y abre `index.html` en el navegador. No hay que instalar nada.

Para probarla en el teléfono, con el computador y el teléfono en la misma red wifi, ejecuta en la carpeta del proyecto:

```sh
python3 -m http.server 8000
```

Luego abre `http://IP-DE-TU-COMPUTADOR:8000` en el teléfono. Mientras el comando esté activo, cualquiera en esa red puede abrir la app, pero no ver tus notas.

## Dónde se guardan las notas

Solo en el navegador donde las escribes (`localStorage`). No se envían a ningún servidor ni al repositorio. Esto implica que:

- El teléfono y el computador no comparten notas.
- Si borras los datos del navegador, pierdes las notas. Todavía no hay copia de seguridad.
- El navegador también puede borrarlas por su cuenta: Safari lo hace [tras siete días de uso sin abrir el sitio](https://developer.mozilla.org/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria). Por ahora, no guardes aquí nada que no puedas perder.
- Las notas tampoco pasan de una dirección a otra: las que escribas abriendo el archivo no aparecen en `http://…`.

Este repositorio es público: no guardes en él notas personales ni contraseñas.

## Tecnología

HTML, CSS y JavaScript, sin compilación. Para una app de este tamaño basta con eso, y se abre en cualquier dispositivo. La única biblioteca es [markdown-it](https://github.com/markdown-it/markdown-it) 15.2.1 (licencia MIT), incluida en `vendor/`.

| Archivo | Contenido |
| --- | --- |
| `index.html` | Estructura de la pantalla |
| `estilos.css` | Diseño para teléfono, computador y modo oscuro |
| `notas.js` | Datos, guardado, búsqueda y enlaces |
| `bases.js` | Propiedades, filtros, orden y datos de los gráficos |
| `markdown.js` | Conversión de Markdown y sintaxis de Obsidian |
| `app.js` | Pantallas de notas, lectura y áreas |
| `vistas.js` | Pantallas de las bases y sus vistas |
| `img/` | Logo e iconos |

## Pruebas

Con [Node.js](https://nodejs.org) 22 o posterior:

```sh
node --test
```
