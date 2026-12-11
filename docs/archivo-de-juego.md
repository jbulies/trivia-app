# Archivo de juego

En **Administrar juegos**, la opción **Exportar a un archivo** del menú **…** de cada juego descarga un archivo `.json` con el juego completo: equipos, preguntas e imágenes. El botón **Importar juego** lo vuelve a cargar, siempre como un juego nuevo: los juegos existentes no se modifican. Si ya existe uno con el mismo nombre, al importado se le añade un número, por ejemplo "Encuentro (2)".

Sirve para respaldar un encuentro, reutilizarlo o compartirlo con otro profesor. El archivo también se puede escribir a mano, o generar con otra herramienta, para preparar el banco de preguntas fuera de la aplicación. El diálogo **Importar juego** ofrece una plantilla de ejemplo para descargar.

## Ejemplo

```json
{
  "formato": "trivia-app/juego",
  "version": 1,
  "nombre": "Encuentro de conocimientos",
  "modo": "niveles",
  "preguntasPorEquipo": 12,
  "segundosPorPregunta": 60,
  "equipos": [
    {
      "nombre": "Primer año",
      "color": "amarillo",
      "preguntas": [
        { "pregunta": "¿Cuántos huesos tiene el cuerpo humano adulto?", "respuesta": "206" },
        { "pregunta": "¿Qué órgano produce la insulina?", "respuesta": "El páncreas." }
      ]
    },
    {
      "nombre": "Segundo año",
      "color": "rojo",
      "preguntas": [
        {
          "pregunta": "Menciona las cuatro cavidades del corazón.",
          "respuesta": "Aurícula derecha\nAurícula izquierda\nVentrículo derecho\nVentrículo izquierdo"
        },
        {
          "pregunta": "<p>¿Qué es la <strong>homeostasis</strong>?</p>",
          "respuesta": "<p>El mantenimiento del <em>equilibrio</em> del medio interno.</p>"
        }
      ]
    }
  ]
}
```

## Campos

| Campo | Obligatorio | Descripción |
| --- | --- | --- |
| `formato`, `version` | No | Identifican el archivo: `"trivia-app/juego"` y `1`. Los archivos exportados los incluyen. |
| `nombre` | Sí | Nombre del juego, hasta 100 caracteres. |
| `modo` | No | `"niveles"` (por defecto), `"banco"` o `"individual"`. |
| `preguntasPorEquipo` | No | Solo con equipos: de 1 a 30. Si falta, se usa 12 o lo necesario para que quepan todas las preguntas. |
| `maxPreguntas` | No | Solo en modo `"individual"`: de 1 a 60. Si falta, se usa 36 o lo necesario para que quepan todas las preguntas. |
| `segundosPorPregunta` | No | Tiempo para responder cada pregunta, en segundos: de 10 a 600 (por ejemplo, 90 para un minuto y medio). Si falta, 60. |
| `equipos` | Sí, salvo en modo `"individual"` | Lista de 2 a 4 equipos. El modo individual no lleva este campo. |
| `equipos[].nombre` | No | Hasta 50 caracteres. Por defecto, el de su color: "Equipo Amarillo", "Equipo Rojo"... |
| `equipos[].color` | No | `amarillo`, `rojo`, `azul` o `morado`, sin repetir. Por defecto, los que queden libres en ese orden. |
| `equipos[].preguntas` | No | Solo en modo `"niveles"`: las preguntas de ese equipo, en orden. |
| `preguntas` | No | En modo `"banco"`, el banco común a todos los equipos; en modo `"individual"`, las preguntas del juego. |

Cada pregunta lleva:

| Campo | Obligatorio | Descripción |
| --- | --- | --- |
| `pregunta` | Sí | Texto simple o HTML. |
| `respuesta` | Sí | Texto simple o HTML. |
| `imagen` | No | La imagen dentro del propio archivo, como `"data:image/png;base64,..."`. Se admiten JPG, PNG, GIF y WEBP, de hasta 5 MB. |

## Texto y formato

- **Texto simple:** un salto de línea se escribe `\n` y una línea en blanco (`\n\n`) separa párrafos. Las comillas dentro del texto se escriben `\"`.
- **HTML:** se admiten las etiquetas de formato del editor (negrita, cursiva, listas, enlaces, alineación...). Todo lo demás, como scripts, estilos o eventos, se elimina al importar.
- Al exportar, las preguntas sin formato se escriben como texto simple, para que el archivo se lea y se edite con comodidad.

## Errores al importar

El archivo se revisa completo antes de crear nada. Si hay problemas, no se importa nada y la aplicación muestra una lista con cada error y dónde está; por ejemplo, "Revisa la línea 14, columna 5" si falta una coma, o "Equipo "Primer año", pregunta 3: falta el texto de "respuesta"".

El archivo puede pesar hasta 60 MB.
