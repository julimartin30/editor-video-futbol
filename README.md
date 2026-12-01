# Editor de vídeo · Fútbol

Aplicación web para analizar partidos: mientras ves el vídeo pulsas botones para guardar cortes de cada acción. Después los revisas ordenados por categoría, ajustas su duración, dibujas encima (flechas, círculos, sombras, zonas, texto) y montas listas de reproducción que puedes ver seguidas o exportar como un vídeo.

**Abrir la aplicación: https://julimartin30.github.io/editor-video-futbol/**

Funciona entera en el navegador. No hay servidor ni cuentas, y **el vídeo no se sube a ningún sitio**.

## Qué hace

| Pestaña | Para qué sirve |
|---|---|
| **Panel** | Botones de etiquetado agrupados (Ataque, Defensa, Transiciones, Otros). Cada botón guarda un corte con *X* segundos antes y *Y* después del momento en que lo pulsas. Los botones en modo «inicio y fin» se pulsan al empezar y al acabar la jugada. Cada botón tiene su tecla rápida. El panel es editable: nombres, colores, teclas, grupos y segundos. |
| **Cortes** | Todos los cortes con miniatura, agrupados por categoría o en orden cronológico, con filtro y búsqueda en las notas. Al abrir uno puedes recortarlo (arrastrando los extremos, con ±0,5 s o con «Aquí»), cambiarle la categoría, escribir notas y dibujar. |
| **Listas** | Listas de reproducción con los cortes que elijas, en el orden que quieras (arrastrar o ↑ ↓). Se reproducen seguidas o se exportan como un único vídeo. |

### Dibujos sobre la imagen

En el editor de un corte, para el vídeo en el fotograma que quieras explicar y pulsa **«Dibujar en el fotograma actual»**:

- **Flecha** y **línea**, continuas o discontinuas (pases, desmarques, movimientos).
- **Círculo** bajo un jugador. Un clic sin arrastrar crea uno del tamaño de un jugador.
- **Foco**: oscurece toda la imagen menos la zona marcada. Sirve para resaltar a un jugador o una zona.
- **Zona**: polígono semitransparente (espacios libres, líneas defensivas…). Haz clic en cada esquina y pulsa Intro o doble clic para cerrarla.
- **Rectángulo**, **lápiz libre** y **texto**.
- Cada dibujo tiene su color y su grosor. Se puede seleccionar, mover, borrar y deshacer.

Cada grupo de dibujos lleva una **pausa**: al reproducir, el vídeo se congela ahí esos segundos con los dibujos y luego sigue. Con «Sigue visible» los dibujos se mantienen unos segundos con el vídeo en marcha.

### Exportar

- **Vídeo**: un corte, una selección o una lista entera, con los dibujos, las pausas y (opcionalmente) un rótulo con la categoría y el minuto. Se graba en tiempo real, así que tarda lo mismo que dura. Chrome y Edge generan MP4; Firefox genera WebM.
- **Análisis (.json)**: copia de seguridad de todo el trabajo (panel, cortes, dibujos, listas). Sirve también para pasárselo a otra persona, que tendrá que abrir el mismo archivo de vídeo.

## Atajos de teclado

| Tecla | Acción |
|---|---|
| Espacio | Reproducir / pausa |
| ← → | 2 s atrás / adelante (con Mayús, 10 s) |
| , . | Fotograma anterior / siguiente |
| M | Silenciar |
| Teclas del panel (1, 2, Q, W, A…) | Guardar la acción |
| Esc | Anular jugadas «inicio y fin» abiertas |

Al dibujar: V mover, P lápiz, A flecha, L línea, C círculo, F foco, R rectángulo, Z zona, T texto, Supr borrar, Ctrl+Z deshacer.

## Publicarlo con GitHub Pages

1. En el repositorio: **Settings → Pages**.
2. En «Branch» elige `main` y la carpeta `/ (root)`, y pulsa **Save**.
3. En uno o dos minutos estará en `https://julimartin30.github.io/editor-video-futbol/`.

GitHub Pages solo está disponible en repositorios privados con un plan de pago (GitHub Pro, Team o Enterprise). Con una cuenta gratuita tienes dos opciones:

- Hacer el repositorio público. Solo se publica el código de la aplicación: tus vídeos y análisis siguen en tu ordenador.
- Usarla sin publicar: descarga el repositorio («Code → Download ZIP») y ábrelo con un servidor local, por ejemplo `python3 -m http.server` dentro de la carpeta y luego `http://localhost:8000`. Abrir `index.html` con doble clic no funciona, porque el navegador bloquea los módulos de JavaScript en archivos locales.

## Navegadores y formatos

- Recomendado: **Chrome o Edge** en ordenador. Recuerdan el archivo de vídeo de cada análisis y solo piden permiso para volver a abrirlo. En Firefox y Safari hay que elegir el archivo cada vez que abres un análisis.
- Formatos de vídeo: MP4 (H.264) funciona en todos los navegadores. WebM también. MOV y MKV dependen del navegador y de los códecs del archivo.
- También se puede cargar un vídeo por dirección web (`https://…/partido.mp4`). Si ese servidor no permite el acceso desde otras webs (CORS), se reproduce, pero no se generan miniaturas ni se puede exportar.
- Funciona en tablet y móvil, aunque para etiquetar con teclado y dibujar con precisión es más cómodo el ordenador.

## Dónde se guarda todo

- Los análisis se guardan en el almacenamiento del navegador (IndexedDB) del equipo donde trabajas. Si borras los datos del navegador o usas el modo incógnito, se pierden. Haz copias con «Exportar análisis».
- Los vídeos nunca se copian ni se suben. La aplicación solo guarda su nombre y tamaño para comprobar que abres el archivo correcto.

## Estructura

```
index.html            Página de la aplicación
css/editor.css        Estilos
js/app.js             Interfaz: análisis, panel, cortes, listas, reproducción
js/dibujo.js          Dibujos: pintado y editor
js/exportar.js        Exportación a vídeo (canvas + MediaRecorder)
js/almacen.js         Guardado local (IndexedDB)
js/util.js            Utilidades
icono.svg, manifest.webmanifest
```

No usa librerías externas ni necesita compilación.
