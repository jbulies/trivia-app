# Game file

In **Manage games**, the **Export to a file** option in each game's **…** menu downloads a `.json` file with the whole game: teams, questions and images. The **Import game** button loads it back, always as a new game: existing games are never changed. If a game with the same name already exists, a number is added to the imported one, for example "Contest (2)".

Use it to back up a contest, reuse it or share it with another teacher. The file can also be written by hand, or generated with another tool, to prepare the question bank outside the app. The **Import game** dialog offers an example template to download, written in the interface language.

## Example

```json
{
  "format": "trivia-app/game",
  "version": 2,
  "name": "Knowledge contest",
  "mode": "levels",
  "questionsPerTeam": 12,
  "secondsPerQuestion": 60,
  "teams": [
    {
      "name": "First year",
      "color": "yellow",
      "questions": [
        { "question": "How many bones are there in the adult human body?", "answer": "206" },
        { "question": "Which organ produces insulin?", "answer": "The pancreas." }
      ]
    },
    {
      "name": "Second year",
      "color": "red",
      "questions": [
        {
          "question": "Name the four chambers of the heart.",
          "answer": "Right atrium\nLeft atrium\nRight ventricle\nLeft ventricle"
        },
        {
          "question": "<p>What is <strong>homeostasis</strong>?</p>",
          "answer": "<p>The maintenance of the <em>balance</em> of the internal environment.</p>"
        }
      ]
    }
  ]
}
```

## Fields

| Field | Required | Description |
| --- | --- | --- |
| `format`, `version` | No | Identify the file: `"trivia-app/game"` and `2`. Exported files include them. |
| `name` | Yes | Name of the game, up to 100 characters. |
| `mode` | No | `"levels"` (default), `"shared"` or `"individual"`. |
| `questionsPerTeam` | No | Only with teams: 1 to 30. If missing, 12 or as many as needed to fit all the questions. |
| `maxQuestions` | No | Only in `"individual"` mode: 1 to 60. If missing, 36 or as many as needed to fit all the questions. |
| `secondsPerQuestion` | No | Time to answer each question, in seconds: 10 to 600 (for example, 90 for a minute and a half). If missing, 60. |
| `teams` | Yes, except in `"individual"` mode | List of 2 to 4 teams. Individual mode does not use this field. |
| `teams[].name` | No | Up to 50 characters. By default, the name of its color in the interface language: "Yellow Team", "Red Team"... |
| `teams[].color` | No | `yellow`, `red`, `blue` or `purple`, without repeating. By default, the ones still free, in that order. |
| `teams[].questions` | No | Only in `"levels"` mode: that team's questions, in order. |
| `questions` | No | In `"shared"` mode, the bank common to all the teams; in `"individual"` mode, the game's questions. |

Each question has:

| Field | Required | Description |
| --- | --- | --- |
| `question` | Yes | Plain text or HTML. |
| `answer` | Yes | Plain text or HTML. |
| `image` | No | The image inside the file itself, as `"data:image/png;base64,..."`. JPG, PNG, GIF and WEBP are accepted, up to 5 MB. |

## Text and formatting

- **Plain text:** a line break is written `\n` and a blank line (`\n\n`) separates paragraphs. Quotes inside the text are written `\"`.
- **HTML:** the editor's formatting tags are accepted (bold, italics, lists, links, alignment...). Everything else, such as scripts, styles or event handlers, is removed on import.
- On export, questions without formatting are written as plain text, so that the file is easy to read and edit.

## Errors on import

The whole file is checked before anything is created. If there are problems, nothing is imported and the app shows a list with each error and where it is; for example, `Team "First year", question 3: the text of "answer" is missing.`

The file can be up to 60 MB.

## Version 1 files

Files from Trivia App 3.0.0 and earlier use version 1 of the format, with Spanish keys and values (`"formato": "trivia-app/juego"`, `nombre`, `modo`, `equipos`, `pregunta`, `respuesta`, colors `amarillo`, `rojo`, `azul`, `morado`, modes `niveles`, `banco`, `individual`). They are still imported as they are; export always writes version 2.

| Version 1 | Version 2 |
| --- | --- |
| `formato` | `format` |
| `nombre` | `name` |
| `modo`: `niveles`, `banco`, `individual` | `mode`: `levels`, `shared`, `individual` |
| `preguntasPorEquipo` | `questionsPerTeam` |
| `maxPreguntas` | `maxQuestions` |
| `segundosPorPregunta` | `secondsPerQuestion` |
| `equipos` | `teams` |
| `preguntas` | `questions` |
| `pregunta`, `respuesta`, `imagen` | `question`, `answer`, `image` |
