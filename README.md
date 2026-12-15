# 40X20 FutsalHub · gestión de equipos

Aplicación web para el cuerpo técnico: calendario del equipo, sesiones de entrenamiento, plantilla, planificación semanal, catálogo de ejercicios y análisis de vídeo de los partidos.

**Abrir la aplicación: https://julimartin30.github.io/editor-video-futbol/**

Funciona entera en el navegador. No hay servidor ni cuentas, y **los vídeos no se suben a ningún sitio**.

## Diseño

Imagen de marca **40X20 FutsalHub** (logotipo «40X20 / pizarra / FUTSALHUB by Julimartin»): fondo hueso, tinta negra y rojo de pista; rotulación Archivo extendida y negra para la marca y los títulos, Archivo y Archivo Narrow para el resto (`css/marca.css`).

**Portada** (al estilo de la intro de TRACKME Fitness): el logotipo en negro sobre fondo hueso; al abrir se trazan las líneas de la pista de la pizarra. Al deslizar, las letras se apartan, la pizarra se acerca y sus fichas juegan la jugada (`js/portada.js`), aparece el lema «ALL TOGETHER» y, al seguir, «Elige equipo». Arriba a la derecha, «Ir a equipos» salta la portada. Con «reducir movimiento» activado, todo se muestra quieto.

**Importar calendario de competición**: en Calendario, «Importar calendario» lee el PDF de calendario de la federación (`js/calendario-pdf.js`, con pdf.js en `lib/pdfjs/`). Detecta la competición y los equipos, propone el que más se parece al equipo actual y añade sus partidos con jornada, rival, local/visitante y la hora elegida. Los partidos que ya están (misma fecha y rival) no se duplican.

## Acceso de entrenadores (como en TRACKME Fitness)

Sin servidor ni base de datos: los datos se guardan **cifrados** en este repositorio, en la rama `datos` (aparte del código, para que guardar no vuelva a publicar la web).

**Activarlo (una vez, el administrador):**
1. Abre la app en su dirección de GitHub Pages. En «Elige equipo», pulsa **Activar acceso de entrenadores**.
2. Elige tu nombre, usuario y contraseña de administrador. La contraseña cifra los datos: si la olvidas, no se pueden recuperar.
3. Crea una clave de GitHub: tu foto → **Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token**. Elige solo este repositorio y el permiso **Contents: Read and write**. Pégala en el formulario.
4. Si el dispositivo ya tenía equipos, la app ofrece subirlos a tu cuenta.

**Uso:**
- **Administración → Entrenadores**: da de alta a cada entrenador con usuario y contraseña, y envíale los datos con «Copiar» o «WhatsApp». Desde ahí también le das una contraseña nueva si la olvida, o lo desactivas.
- **Compartir un equipo**: en «Editar equipo → Entrenadores con acceso», escribe el usuario del otro entrenador y pulsa «Dar acceso». Todos los entrenadores con acceso pueden editar el equipo. Al quitar a alguien, el equipo cambia de clave y deja de verlo.
- El administrador ve todos los equipos (**Administración → Equipos**) y gestiona sus accesos.
- Cada uno entra desde cualquier dispositivo con su usuario. Los cambios se envían agrupados a los pocos segundos; sin conexión, quedan pendientes y se envían al volver.
- Los **vídeos** y las miniaturas de los cortes se quedan en cada dispositivo. Se comparten los cortes, etiquetas y notas.
- Cuando la clave de GitHub caduque, crea otra y pégala en **Administración → Clave de GitHub**: se actualiza para todos.

**Seguridad:**
- Cada usuario tiene su fichero cifrado (AES-256-GCM) que solo se abre con su contraseña (PBKDF2-SHA256).
- Cada equipo tiene su propio fichero cifrado con su propia clave. Esa clave se reparte a cada entrenador con acceso cifrada con su clave pública (ECDH), así que nadie sin acceso puede leerlo.
- La clave de GitHub viaja cifrada dentro del fichero de cada entrenador, porque su app la necesita para guardar. Alguien con usuario y conocimientos técnicos podría extraerla. Solo da acceso a este repositorio, y el historial de Git permite deshacer cualquier cambio. Si sospechas que se ha filtrado, bórrala en GitHub y pon otra en Administración.

Ficheros: `js/cripto.js` (cifrado), `js/github.js` (API de contenidos de GitHub), `js/cuentas.js` (usuarios, equipos, buzón para compartir, cola de cambios), `js/acceso.js` (pantallas de acceso y administración).

## Cómo se organiza
1. **Elige equipo.** La primera pantalla muestra tus equipos (escudo, nombre y categoría), agrupados por **entidad** (club), cada uno con el **escudo de su entidad**. Con «Nuevo equipo» das de alta otro; con ✎ cambias su nombre, categoría, temporada, entidad, escudo de la entidad (se sube una vez y lo usan todos sus equipos), abreviatura o color. Los equipos de la misma entidad comparten jugadores: se pueden añadir a las convocatorias y a los cortes del análisis de vídeo («＋ Otro» junto a los jugadores del corte).
1. **Elige equipo.** La primera pantalla muestra tus equipos (escudo, nombre y categoría). Con «Nuevo equipo» das de alta otro; con ✎ cambias su nombre, categoría, temporada, color o **campo habitual**. El campo habitual aparece por defecto como instalación de los entrenamientos y como lugar de los partidos en casa (también los importados del calendario); se puede cambiar en cada evento, y al marcar un partido como visitante se quita.
2. **Calendario.** Al entrar en un equipo se abre su calendario mensual. A la izquierda de cada semana está su número: púlsalo para ir a esa semana. En el móvil, cada evento se ve en su día como una pastilla del color de su tipo con su icono (balón = partido, cono = entrenamiento, pliegues), y debajo del mes aparece la agenda con la hora, el título, el lugar y el resultado de cada evento; tocar un día con eventos lleva a ese día en la agenda. Bajo el número de cada semana hay un botón de **WhatsApp** que genera el **plan semanal** para compartir (encabezado con el nombre del equipo en mayúsculas y el número de semana, por ejemplo «Plan Semanal INTER B (S51)»): cada día con su icono (⏸️ descanso de lunes a viernes sin eventos, ▶️ entrenamiento, 🆚 partido) y debajo una línea por cosa, cada una con su emoji: ⚽ hora de inicio, 🏋️ gym y 🎥 vídeo con su hora (ordenados por hora), 🏟️ instalación; en los partidos, ⌚ hora y ⚽ jornada y rival. El texto se puede retocar, copiar, compartir o abrir en WhatsApp; el mismo botón está en la vista Semanas. El botón **PDF** genera la **planificación mensual** en una hoja apaisada (el mes por semanas con los eventos de cada día, su hora y resultado o minutos, y los contenidos tácticos de cada semana), lista para imprimir o guardar en PDF.
3. **Botón ＋** (abajo a la derecha, también al pulsar un día): añade un evento.
   - **Partido**: se rellena en tres apartados: **Datos del partido** (rival, local o visitante, fecha, hora, jornada, competición y lugar), **Convocatoria** y **Postpartido** (resultado como en el marcador: primero los goles del equipo local y después los del visitante, con el nombre de cada equipo bajo su casilla; en toda la app el resultado se muestra en ese orden, y **minutos jugados** de cada convocado, con el total). Con «Cargar PDF de minutos» se leen los minutos de un PDF (acta, informe de minutos…): se busca el nombre de cada jugador en cualquier formato («GÓMEZ, PABLO», «P. Gómez», «Dani» por «Daniel»; si el nombre solo coincide en parte, por ejemplo «GÓMEZ», vale cuando el dorsal de la línea es el suyo, sin tener en cuenta los ceros a la izquierda: 7 = 07) y su tiempo (23:45, 0:23:45, 24′; si hay columnas por parte se toma el total). Los minutos leídos se marcan en amarillo para revisarlos, y los jugadores de la plantilla con minutos que no estaban convocados se añaden a la convocatoria. Desde el partido puedes crear o abrir su **análisis de vídeo**.
   - **Entrenamiento**: se ve como una **hoja de sesión** con la imagen de 40X20 FutsalHub (cabecera con el equipo y su escudo; fecha, nº de jugadores, nº de porteros y jugadores en recuperación; objetivos generales y específicos; y contenidos con tiempo y horario, estructura, dimensiones, descripción y descripción gráfica), agrupada en **Calentamiento**, **Parte principal** y **Vuelta a la calma**. Se imprime o se guarda en PDF con «Imprimir / PDF». Con «Editar sesión» se añaden ejercicios a cada fase, del catálogo o nuevos, se ordenan con ↑ ↓ y se ajustan sus minutos; los objetivos específicos se escriben como lista (Intro crea un punto nuevo y salen como viñetas en la hoja); bajo los objetivos generales y los específicos, el desplegable «De los contenidos tácticos» permite elegir uno de los contenidos anotados en las semanas (primero los de la semana de la sesión) en vez de escribirlo a mano; los horarios se calculan desde la hora de inicio y la duración de la sesión es la suma de los tiempos de las tareas.
   - **Gym y vídeo**: en el entrenamiento, bajo los datos de la convocatoria, hay una casilla para cada uno; al marcarla se habilita su hora. Aparecen en la hoja de sesión, en la convocatoria y en el plan semanal.
   - **Convocatoria** (entrenamientos y partidos; en el entrenamiento es lo primero que se rellena, con fecha, hora de inicio, citación e instalación, y de ella salen el nº de jugadores, porteros y «Rec» de la hoja; cualquier convocado se puede marcar como «Rec»; en el texto de WhatsApp sale con «(rec)» en lugar de la abreviatura del equipo y al final de la lista): hora de citación (por defecto, la de inicio en entrenamientos y 1 h 30 min antes en partidos), encabezado (solo en partidos; en el entrenamiento sale siempre «Entrenamiento + equipo» y se cambia retocando el texto de WhatsApp) y jugadores convocados con sus fichas (también de otros equipos de la misma **entidad**, que salen con la abreviatura del equipo, por ejemplo «(Jdh)»). «Texto para WhatsApp» genera el mensaje con el formato habitual (fecha, pabellón, citación, gym y vídeo si los hay, porteros, jugadores y las indicaciones fijas del club; en partidos también rival, hora de inicio y jornada), listo para copiar, compartir o abrir en WhatsApp.
   - **Pliegues**: peso, suma de pliegues y **hora de citación** de cada jugador. Además de la plantilla, se pueden añadir jugadores de otros equipos de la entidad (su medición aparece también en su ficha) y jugadores escritos a mano. «Asignar horas de citación por turnos» reparte las horas desde la primera citación, cada X minutos y con N jugadores por turno. Con las flechas ↑ ↓ se cambia el orden de la lista: el jugador intercambia su puesto y su hora de citación con el de al lado. Con la ✕ se desconvoca a cualquier jugador (también a los del equipo, que se pueden volver a convocar desde el desplegable). «Convocatoria para WhatsApp» genera el texto con los jugadores agrupados por hora (solo los que tienen hora) para copiar, compartir o enviar por WhatsApp.
4. **Menú lateral**:
   - **Análisis de vídeo**: el editor de cortes (ver abajo), con los análisis del equipo.
   - **Plantilla**: fichas de los jugadores por posición, con foto, dorsal, edad (por año de nacimiento), altura, y el peso y Σ de pliegues de la última medición. Cada ficha guarda también lateralidad, notas, el historial de pliegues y el de lesiones (tipo, descripción, fechas de baja y alta); los jugadores lesionados llevan una cruz roja en la foto. También muestra sus **minutos** de la temporada (minutos totales, partidos jugados, convocatorias y media por partido) y la lista de partidos ya jugados a los que fue convocado, con el resultado y sus minutos (también los de otros equipos de la entidad). La ficha muestra además los **cortes de vídeo** en los que está etiquetado el jugador (de los análisis de su equipo y de los otros equipos de la entidad), agrupados por análisis; al pulsar uno se abre el editor de vídeo en ese corte y, al volver, se regresa a la ficha.
   - **Semanas**: arriba, la **última jornada** (rival, jornada, fecha y resultado) con su **feedback de competición para la semana**, y el **próximo rival** (jornada, fecha, pabellón y días que faltan) con las **anotaciones sobre el próximo rival**; pulsando cualquiera de los dos se abre el partido. Debajo, los **contenidos tácticos** de la semana, junto a sus días con los partidos y entrenamientos (y los ejercicios de cada sesión). Los tres apartados se escriben como **listas**: Intro crea un punto nuevo, borrar en un punto vacío lo quita, la × elimina un punto y al pegar varias líneas se crea un punto por línea. El botón **PDF** genera la **planificación semanal** (última jornada con el feedback, próximo rival con las anotaciones, contenidos tácticos y cada día con sus eventos y los ejercicios de las sesiones) para imprimirla o guardarla en PDF.
   - **Ejercicios**: catálogo de la temporada agrupado por tipo, con búsqueda por nombre. Cada ejercicio tiene el formato de la hoja: tiempo, estructura (por ejemplo 3x2 / 4x4), dimensiones (40x20), descripción y **descripción gráfica**, que se dibuja en una pizarra de pista de fútbol sala con jugadores de dos equipos, porteros, comodines, balones, conos y flechas de movimiento, pase y conducción (o se sustituye por una imagen).
   - **Pizarra**: pizarra táctica de fútbol sala (la misma pista de los ejercicios) con jugadores de dos equipos, porteros, comodines, balón, conos, flechas de movimiento, pase y conducción, y **rotulador** rojo o negro para dibujar a mano alzada. Se puede poner a **pantalla completa** y **grabar**: se graba la pizarra (con la voz del micrófono si se activa 🎙) mientras se mueven las fichas y se dibuja. Al detener, el clip se guarda en «Clips grabados», donde se puede ver, renombrar, **descargar** (MP4 o WebM según el navegador), compartir o borrar. El botón de la cámara descarga una imagen PNG de la pizarra. El dibujo se conserva al salir; los clips se guardan en el dispositivo, como los vídeos de los análisis.

Si ya usabas el editor de vídeo, al abrir esta versión tus análisis y tu plantilla pasan a un equipo llamado «Mi equipo», que puedes renombrar.

# Análisis de vídeo

## Qué hace

| Zona | Para qué sirve |
|---|---|
| **Panel de análisis** (debajo del vídeo) | Botones de etiquetado en tres grupos: **Ataque** (Ataque 3-1, Ataque 4-0, ABP), **Defensa** (Defensa Posicional, Defensa de ABP) y **Situaciones especiales** (5x4, 4x5, Incorporaciones de portero), con las teclas 1 a 8 (cada botón muestra la suya debajo del nombre). Todos los botones de un grupo comparten color: azul ataque, rojo defensa y ámbar situaciones especiales. Cada botón guarda un corte con *X* segundos antes y *Y* después del momento en que lo pulsas. Con «Editar panel» cambias nombres, teclas, grupos, segundos y el color de cada grupo, o pones un botón en modo «inicio y fin» (se pulsa al empezar y al acabar la jugada). |
| **Cortes** (lateral) | Todos los cortes con miniatura, agrupados por categoría o en orden cronológico, con filtro por categoría y por jugador y búsqueda por nombre o notas. Al abrir uno puedes ponerle **nombre** y, en secciones desplegables (Duración, Jugadores, Notas, Dibujos y Listas),, cambiarle la categoría, marcar los **jugadores implicados** en una tira de fichas redondas con su foto y dorsal (puedes marcar varios), escribir notas, dibujar y **recortarlo o alargarlo** sin límite: arrastrando los extremos (también más allá de la barra), con − / + (medio segundo), o reproduciendo lo anterior (⏮) o lo siguiente (⏭) y pulsando «Aquí». |
| **Listas** (lateral) | Listas de reproducción con los cortes que elijas, en el orden que quieras (arrastrar o ↑ ↓). Se reproducen seguidas o se exportan como un único vídeo. |
| **Plantilla** (botón de arriba) | La plantilla del equipo (la misma que en la sección «Plantilla»). Se puede pegar una lista desde Excel. |

### Tamaño de las zonas

- Arrastra la **barra vertical** entre el vídeo y el menú lateral para ensanchar o estrechar el menú. Con doble clic el menú se oculta y el vídeo ocupa todo el ancho; otro doble clic lo vuelve a mostrar.
- Arrastra la **barra horizontal** entre la línea de tiempo y el panel de análisis para agrandar el vídeo o el panel. Con doble clic el panel vuelve a su tamaño automático.
- Los tamaños se recuerdan en el navegador. En el móvil las zonas se apilan y no se pueden redimensionar.

### Dibujos sobre la imagen

En el editor de un corte, para el vídeo en el fotograma que quieras explicar y pulsa **«Dibujar en el fotograma actual»**:

- **Flecha** y **línea**, continuas o discontinuas (pases, desmarques, movimientos).
- **Círculo** bajo un jugador. Un clic sin arrastrar crea uno del tamaño de un jugador.
- **Foco**: oscurece toda la imagen menos la zona marcada. Sirve para resaltar a un jugador o una zona.
- **Zona**: polígono semitransparente (espacios libres, líneas defensivas…). Haz clic en cada esquina y pulsa Intro o doble clic para cerrarla.
- **Rectángulo**, **lápiz libre** y **texto**.
- Cada dibujo tiene su color y su grosor. Se puede seleccionar, mover, borrar y deshacer.

Cada grupo de dibujos tiene su duración, que se ajusta al dibujar o después, en la lista de dibujos del corte:

- **Imagen congelada**: segundos que el vídeo se queda parado mostrando el dibujo.
- **Después, en movimiento**: segundos que el dibujo sigue en pantalla cuando el vídeo vuelve a avanzar.

### Exportar

- **Vídeo**: un corte, una selección o una lista entera, con los dibujos, las pausas y (opcionalmente) un rótulo con la categoría y el minuto. Se graba en tiempo real, así que tarda lo mismo que dura. Chrome y Edge generan MP4; Firefox genera WebM.
- **Análisis (.json)**: copia de seguridad de todo el trabajo (panel, cortes, dibujos, listas y los jugadores de la plantilla). Sirve también para pasárselo a otra persona, que tendrá que abrir el mismo archivo de vídeo.

## Atajos de teclado

| Tecla | Acción |
|---|---|
| Espacio | Reproducir / pausa |
| ← → | 2 s atrás / adelante (con Mayús, 10 s) |
| , . | Fotograma anterior / siguiente |
| M | Silenciar |
| Teclas del panel (1 a 8) | Guardar la acción |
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

- Todo (equipos, calendario, semanas, ejercicios, plantilla y análisis) se guarda en el almacenamiento del navegador (IndexedDB) del ordenador donde trabajas. Si borras los datos del navegador o usas el modo incógnito, se pierde. Por ahora solo los análisis de vídeo tienen copia de seguridad («Exportar análisis»).
- Las tipografías (Barlow y Big Shoulders) se cargan de Google Fonts. Sin conexión, la aplicación funciona igual con las del sistema.
- Los vídeos nunca se copian ni se suben. La aplicación solo guarda su nombre y tamaño para comprobar que abres el archivo correcto.

## Estructura

```
index.html            Página de la aplicación
css/editor.css        Estilos generales y del editor de vídeo
css/club.css          Estilos de la gestión del equipo
js/club.js            Equipos, calendario, eventos, plantilla, semanas y ejercicios
js/ui.js              Ventanas, fotos de jugadores y fechas
js/pizarra.js         Pizarra de ejercicios (pista de fútbol sala en SVG)
js/app.js             Análisis de vídeo: panel, cortes, listas, reproducción
js/dibujo.js          Dibujos: pintado y editor
js/exportar.js        Exportación a vídeo (canvas + MediaRecorder)
js/almacen.js         Guardado local (IndexedDB)
js/util.js            Utilidades
icono.svg, manifest.webmanifest
```

No usa librerías externas ni necesita compilación.
