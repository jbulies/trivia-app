# Cambios

Historial de versiones de Trivia App, de la más reciente a la más antigua.

## 3.0.0 — 2026-12-11

Nueva interfaz completa.

- Aspecto renovado en todas las páginas: tipografía propia (Lexend, incluida en la aplicación, por lo que funciona sin internet), colores de equipo más suaves y una cabecera común.
- El tablero ocupa toda la pantalla y cada equipo empieza en una fila nueva. Un panel lateral muestra el turno y el marcador en vivo.
- En el modo por niveles se atenúa todo lo que no pertenece al equipo en turno.
- La pregunta muestra el cronómetro como un anillo y la respuesta en un panel aparte. Si hay imagen, se reduce al mostrar la respuesta.
- Marcador con una tarjeta por equipo, ordenadas por puntos, y la tabla de rondas con la ronda en curso.
- Pantalla de resultados al terminar la partida: ganador o empate, clasificación y aciertos y fallos de cada equipo. En el modo individual, una tarjeta de cierre.
- La gestión de juegos, preguntas y usuarios se rehízo con listas, diálogos, buscador y filtro de preguntas.
- Los avisos y confirmaciones del navegador se sustituyen por diálogos propios, accesibles con el teclado.
- Logo y favicon con la paleta nueva.
- Documentación más breve, con capturas de pantalla. El formato del archivo de juego tiene su propia página (`docs/archivo-de-juego.md`).

## 2.5.1 — 2026-12-11

- Juego de ejemplo listo para importar desde Administrar juegos: Metodología de la Investigación, 36 preguntas en banco común con 3 equipos. Ya no hace falta cargar datos de ejemplo desde MySQL.

## 2.5.0 — 2026-12-11

- Nuevo modo individual, pensado para seminarios y evaluaciones orales. No hay equipos, turnos ni marcador: la aplicación solo marca las preguntas respondidas y el profesor califica por su cuenta.
- La barra muestra el avance (por ejemplo, «Respondidas: 12 de 36»).
- Hasta 60 preguntas por juego en este modo (36 por defecto).
- Un juego puede pasar de un modo con equipos al individual, y al revés.
- El archivo de juego admite el modo individual.

## 2.4.1 — 2026-12-11

- La instalación se simplifica: el esquema completo de la base de datos está en `config/database.sql` y ya no hay scripts para actualizar bases de versiones anteriores.

## 2.4.0 — 2026-12-11

- Cada juego tiene su propio tiempo por pregunta: entre 15 segundos y 5 minutos, 1 minuto por defecto. Cambiarlo durante una partida no la reinicia.
- Con más de un minuto, el cronómetro muestra minutos y segundos.
- En el modo banco común, antes de comenzar, una ola de colores recorre el tablero como pantalla de espera. Si el sistema pide reducir el movimiento, no hay animación.
- El archivo de juego admite el tiempo por pregunta.

## 2.3.0 — 2026-12-10

- Cada partida empieza con una presentación del juego: su nombre, el tablero con todos los colores y el botón Comenzar. Sirve para explicar las reglas antes de empezar.
- Al recargar la página no se vuelve a la presentación. Nueva partida sí la muestra.

## 2.2.0 — 2026-12-10

- Los equipos se llaman por su color por defecto (Equipo Amarillo, Equipo Rojo…). Si se cambia el color, el nombre cambia con él, salvo que se haya puesto un nombre propio.
- La lista de juegos se lee mejor en pantallas medianas y en el móvil.

## 2.1.0 — 2026-12-10

- Exportar e importar juegos en un archivo JSON que incluye equipos, preguntas e imágenes. Sirve para hacer copias o compartir juegos con otros profesores.
- Importar crea siempre un juego nuevo y nunca modifica los existentes.
- El formato está pensado para escribirlo a mano. Hay una plantilla de ejemplo descargable.
- Si el archivo tiene errores, la aplicación indica dónde está cada uno antes de crear nada.
- El contenido importado se limpia para evitar código malicioso.
- El turno se muestra también en el modo por niveles. Las casillas de los equipos sin turno se ven atenuadas, aunque se pueden abrir igualmente.

## 2.0.0 — 2026-12-10

Varios juegos por usuario y nuevos modos.

- Cada usuario puede tener varios juegos, cada uno con su nombre, su modo y de 2 a 4 equipos con nombre y color.
- Modo por niveles: cada equipo tiene sus propias preguntas, por ejemplo una por año de la carrera.
- Modo banco común: todos los equipos responden del mismo banco y la aplicación lleva el turno.
- Nueva página Administrar juegos y botón Nueva partida para elegir qué juego empezar.
- No se puede jugar con un equipo que no tenga preguntas.
- Las preguntas respondidas muestran el color del equipo que las respondió y un icono de acierto o fallo, con una breve animación al calificar.

## 1.0.1 — 2026-12-10

Primera versión publicada.

- Tablero de 36 preguntas repartidas entre tres equipos, con cuenta regresiva de 1 minuto, opción de ver la respuesta y registro de aciertos y fallos.
- Marcador por rondas.
- Gestión de preguntas con editor de texto enriquecido e imágenes.
- Usuarios con dos roles, Administrador y Usuario, y contraseñas cifradas.
- Seguridad: cada usuario solo ve y modifica su propio contenido; subida limitada a imágenes de hasta 5 MB; bloqueo tras varios intentos de acceso fallidos.
- Funciona sin conexión a internet.
- Tablero utilizable con el teclado.
