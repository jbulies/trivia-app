<div align="center">

<img src="assets/img/logo_trivia.png" alt="" width="96" />

# Trivia App

Competencias de preguntas orales para el aula, listas para el proyector.

![Node.js](https://img.shields.io/badge/Node.js-339933?logo=nodedotjs&logoColor=white)
![Express](https://img.shields.io/badge/Express-000000?logo=express&logoColor=white)
![MySQL](https://img.shields.io/badge/MySQL-4479A1?logo=mysql&logoColor=white)
![EJS](https://img.shields.io/badge/EJS-B4CA65?logo=ejs&logoColor=black)
[![DOI](https://zenodo.org/badge/DOI/10.5281/zenodo.25109007.svg)](https://doi.org/10.5281/zenodo.25109007)

<img src="docs/img/tablero.png" alt="Tablero de una partida por niveles: casillas de tres equipos, algunas respondidas con acierto o fallo, el turno del Segundo año y el marcador en vivo" width="860" />

</div>

## Qué es

Trivia App sirve para dirigir una competencia de preguntas entre equipos: una clase dividida en grupos o un encuentro de conocimientos entre estudiantes de distintos años. También sirve para seminarios y evaluaciones orales individuales. El profesor prepara sus juegos, los proyecta y la aplicación lleva el tiempo, los turnos y el marcador.

## Modos de juego

| Modo | Para qué sirve | Cómo se juega |
| --- | --- | --- |
| **Por niveles** | Equipos de distinto nivel, por ejemplo primer, segundo y tercer año | Cada equipo tiene sus preguntas, de su color. Las casillas de los equipos sin turno se ven atenuadas. |
| **Banco común** | Equipos del mismo nivel | Todos responden del mismo banco. El equipo en turno elige cualquier casilla, que toma su color. |
| **Individual** | Seminarios y evaluaciones orales | Sin equipos ni marcador. El profesor califica por su cuenta; la aplicación marca las preguntas respondidas y muestra el avance. |

<table>
  <tr>
    <td width="50%"><img src="docs/img/pregunta.png" alt="Pregunta con imagen, cronómetro en anillo y botones Correcto e Incorrecto" /></td>
    <td width="50%"><img src="docs/img/resultados.png" alt="Pantalla de resultados: gana el Primer año, con la clasificación y los aciertos y fallos de cada equipo" /></td>
  </tr>
  <tr>
    <td align="center">Pregunta con imagen y cronómetro</td>
    <td align="center">Resultados al terminar</td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/img/banco-comun.png" alt="Presentación de un juego de banco común con la ola de colores de los equipos" /></td>
    <td width="50%"><img src="docs/img/individual.png" alt="Tablero del modo individual con diez preguntas respondidas y la tarjeta de avance" /></td>
  </tr>
  <tr>
    <td align="center">Presentación en banco común</td>
    <td align="center">Seminario individual</td>
  </tr>
</table>

## Características

- **Pensada para proyectar:** tablero grande que se ajusta a la pantalla, tarjeta del turno con el color del equipo y marcador en vivo al lado.
- **Preguntas con tiempo:** cronómetro en anillo que pasa a ámbar y a rojo en los últimos segundos. El tiempo por pregunta se elige por juego, de 15 segundos a 5 minutos.
- **Marcador por rondas:** una ronda se cierra cuando todos los equipos han respondido lo mismo, y la ronda en curso se ve desde el primer acierto.
- **Resultados al terminar:** quién gana (o si hay empate), la clasificación y los aciertos y fallos de cada equipo.
- **Varios juegos por profesor:** de 2 a 4 equipos con nombre y color propios, hasta 30 preguntas por equipo (60 en el modo individual), con texto enriquecido e imágenes.
- **Exportar e importar** un juego completo en un archivo, para respaldarlo o compartirlo. Ver [Archivo de juego](docs/archivo-de-juego.md).
- **La partida se conserva** al recargar la página: casillas respondidas, turno y marcador.
- **Usuarios y roles:** administrador y usuario, contraseñas cifradas con bcrypt y bloqueo temporal tras 10 intentos fallidos.

<p align="center"><img src="docs/img/juegos.png" alt="Página Mis juegos con un juego de cada modo" width="720" /></p>

## Instalación

Requisitos: [Node.js](https://nodejs.org/) 18 o superior y [MySQL](https://www.mysql.com/) 8 o [MariaDB](https://mariadb.org/) 10.2 o superior.

1. Clonar el repositorio e instalar las dependencias:

   ```bash
   git clone https://github.com/jbulies/trivia-app.git
   cd trivia-app
   npm install
   ```

2. Crear la base de datos (crea `trivia_db`, sus tablas, un usuario administrador y su primer juego):

   ```bash
   mysql -u root -p < config/database.sql
   ```

3. Copiar `.env.example` a `.env` y ajustar los valores:

   | Variable | Descripción | Por defecto |
   | --- | --- | --- |
   | `DB_HOST` | Servidor de MySQL | `localhost` |
   | `DB_USER` | Usuario de MySQL | `root` |
   | `DB_PASSWORD` | Contraseña de MySQL | (vacía) |
   | `DB_NAME` | Nombre de la base de datos | `trivia_db` |
   | `PORT` | Puerto del servidor | `3000` |
   | `URL` | URL pública de la aplicación | `http://localhost:3000` |
   | `SESSION_SECRET` | Secreto para firmar las sesiones | — |

4. Iniciar la aplicación y abrir <http://localhost:3000>:

   ```bash
   npm start
   ```

El acceso inicial es el usuario `admin` con la contraseña `admin123`. Conviene cambiarla después del primer inicio de sesión.

Para probarla sin escribir preguntas, [`examples/metodologia-de-la-investigacion.json`](examples/metodologia-de-la-investigacion.json) es un juego completo de 36 preguntas en banco común: se carga en **Administrar juegos** con **Importar juego**.

## Uso

1. En **Administrar juegos**, crear un juego (o usar el que ya existe) y ajustar sus equipos.
2. Con el botón **Preguntas** de cada juego, agregar sus preguntas.
3. En el tablero, elegir el juego con **Nueva partida**.
4. Presentar el juego y, cuando todo esté listo, pulsar **Comenzar**.
5. Los equipos eligen casillas por turnos y el profesor marca cada respuesta como correcta o incorrecta.

## Estructura del proyecto

```text
trivia-app/
├── app.js        # Servidor Express: configuración y registro de rutas
├── routes/       # Sesión, tablero, juegos, preguntas y usuarios
├── lib/          # Juegos y partida, archivo de juego, autenticación, sesiones, imágenes
├── config/       # Esquema de la base de datos y conexión
├── views/        # Plantillas EJS
├── examples/     # Juego de ejemplo para importar
├── docs/         # Archivo de juego y capturas
└── assets/       # CSS, JavaScript, imágenes, sonidos y fuente (Lexend, licencia OFL)
```

Hecho con Node.js, Express 5, MySQL, EJS, TinyMCE, bcrypt, multer y sanitize-html.

## Cómo citar / How to cite

[![DOI](https://zenodo.org/badge/DOI/10.5281/zenodo.25109007.svg)](https://doi.org/10.5281/zenodo.25109007)

Si usas Trivia App en tu docencia o en una publicación, cítala con los datos de [`CITATION.cff`](CITATION.cff). En GitHub, el botón **Cite this repository** de la columna derecha da la cita en formato APA y BibTeX.

If you use Trivia App in your teaching or in a publication, please cite it using the metadata in [`CITATION.cff`](CITATION.cff). On GitHub, the **Cite this repository** button in the right sidebar provides the citation in APA and BibTeX formats.

> Bulies Cruz, J. R. (2026). *Trivia App* (Version 3.0.0) [Computer software]. Zenodo. <https://doi.org/10.5281/zenodo.25109007>

<p align="center">Desarrollado por jbulies</p>
