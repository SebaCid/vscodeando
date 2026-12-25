# Segundo cerebro

App web para tomar notas y organizarlas por áreas de la vida. Funciona en teléfono y computador.

Por ahora permite crear, editar y borrar notas, asignar cada una a un área (o dejarla en «Sin clasificar»), cambiar las áreas y encontrar notas con un buscador que no distingue tildes ni mayúsculas.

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

HTML, CSS y JavaScript, sin dependencias ni compilación. Para una app de este tamaño basta con eso, y se abre en cualquier dispositivo.

| Archivo | Contenido |
| --- | --- |
| `index.html` | Estructura de la pantalla |
| `estilos.css` | Diseño para teléfono, computador y modo oscuro |
| `notas.js` | Datos, guardado y búsqueda |
| `app.js` | Lo que ocurre en la pantalla |
| `img/` | Logo e iconos |

## Pruebas

Con [Node.js](https://nodejs.org) 22 o posterior:

```sh
node --test
```
