# Changes

Version history of Trivia App, from newest to oldest.

## 3.1.0 — 2026-12-14

The interface in three languages, and a help page.

- The interface is available in English, Spanish and Portuguese. The language follows the browser's and can be changed from the menu or the sign-in page; the choice is remembered.
- New games and teams take their default names in the user's language ("My game", "Yellow Team"...).
- Game files use version 2 of the format, with English keys and values (`name`, `mode`, `teams`, `question`, `answer`...). Version 1 files, with Spanish keys, are still imported. The downloadable template is written in the interface language.
- The game file errors are reported in the interface language.
- New Help page, in the menu of every page: how to get started, the game modes, how a match is played, preparing games and questions, importing and exporting, language and users.
- Fixed: when a game file had a JSON syntax error, the message did not always say on which line and column (it depended on the error and on the Node.js version). The position is now found by the app itself.
- Some internal addresses were renamed to English (`/games/template`, `/games/import`, `/games/:id/export`).
- The documentation, the screenshots, this history and the code comments are now in English. The game file format has its own page (`docs/game-file.md`).

## 3.0.0 — 2026-12-11

A complete new interface.

- A renewed look on every page: its own typeface (Lexend, bundled with the app, so it works offline), softer team colors and a common header.
- The board fills the screen and each team starts on a new row. A side panel shows the turn and the live scoreboard.
- In by-level mode, everything that does not belong to the team whose turn it is is dimmed.
- The question shows the timer as a ring and the answer in a separate panel. If there is an image, it shrinks when the answer is shown.
- Scoreboard with one card per team, sorted by points, and the table of rounds including the current one.
- Results screen at the end of the match: winner or tie, ranking and each team's right and wrong answers. In individual mode, a closing card.
- Managing games, questions and users was rebuilt with lists, dialogs, a search box and a question filter.
- The browser's alerts and confirmations are replaced by the app's own dialogs, usable with the keyboard.
- Logo and favicon with the new palette.
- Shorter documentation, with screenshots. The game file format has its own page.

## 2.5.1 — 2026-12-11

- Example game ready to import from Manage games: Research Methodology, 36 questions in a shared bank with 3 teams. Loading example data from MySQL is no longer needed.

## 2.5.0 — 2026-12-11

- New individual mode, meant for seminars and oral assessments. There are no teams, turns or scoreboard: the app only marks the answered questions and the teacher grades on their own.
- The bar shows the progress (for example, "Answered: 12 of 36").
- Up to 60 questions per game in this mode (36 by default).
- A game can switch from a mode with teams to individual, and back.
- The game file supports individual mode.

## 2.4.1 — 2026-12-11

- Simpler installation: the complete database schema is in `config/database.sql` and there are no longer scripts to upgrade databases from earlier versions.

## 2.4.0 — 2026-12-11

- Each game has its own time per question: between 15 seconds and 5 minutes, 1 minute by default. Changing it during a match does not restart it.
- With more than a minute, the timer shows minutes and seconds.
- In shared bank mode, before starting, a wave of colors runs across the board as a waiting screen. If the system asks for reduced motion, there is no animation.
- The game file supports the time per question.

## 2.3.0 — 2026-12-10

- Each match starts with a presentation of the game: its name, the board with all the colors and the Start button. It is there to explain the rules before starting.
- Reloading the page does not go back to the presentation. New match does show it.

## 2.2.0 — 2026-12-10

- Teams are named after their color by default (Yellow Team, Red Team…). If the color changes, the name changes with it, unless a custom name was given.
- The games list is easier to read on medium screens and on phones.

## 2.1.0 — 2026-12-10

- Export and import games in a JSON file that includes teams, questions and images. Use it to make copies or share games with other teachers.
- Importing always creates a new game and never changes existing ones.
- The format is designed to be written by hand. There is a downloadable example template.
- If the file has errors, the app shows where each one is before creating anything.
- Imported content is cleaned to prevent malicious code.
- The turn is also shown in by-level mode. The tiles of the teams that do not have the turn are dimmed, although they can still be opened.

## 2.0.0 — 2026-12-10

Several games per user and new modes.

- Each user can have several games, each with its own name, mode and 2 to 4 teams with name and color.
- By-level mode: each team has its own questions, for example one per year of the degree.
- Shared bank mode: all the teams answer from the same bank and the app keeps the turn.
- New Manage games page and New match button to choose which game to start.
- A team without questions cannot be played.
- Answered questions show the color of the team that answered them and a right or wrong icon, with a short animation when graded.

## 1.0.1 — 2026-12-10

First published version.

- Board of 36 questions split among three teams, with a 1-minute countdown, an option to see the answer and a record of right and wrong answers.
- Scoreboard by rounds.
- Question management with a rich text editor and images.
- Users with two roles, Administrator and User, and hashed passwords.
- Security: each user only sees and changes their own content; uploads limited to images of up to 5 MB; lockout after several failed sign-in attempts.
- Works without an internet connection.
- Board usable with the keyboard.
