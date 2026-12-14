<div align="center">

<img src="assets/img/logo_trivia.png" alt="" width="96" />

# Trivia App

Oral quiz competitions for the classroom, ready for the projector.

![Node.js](https://img.shields.io/badge/Node.js-339933?logo=nodedotjs&logoColor=white)
![Express](https://img.shields.io/badge/Express-000000?logo=express&logoColor=white)
![MySQL](https://img.shields.io/badge/MySQL-4479A1?logo=mysql&logoColor=white)
![EJS](https://img.shields.io/badge/EJS-B4CA65?logo=ejs&logoColor=black)
[![DOI](https://zenodo.org/badge/DOI/10.5281/zenodo.25109007.svg)](https://doi.org/10.5281/zenodo.25109007)

<img src="docs/img/board.png" alt="Board of a match by level: tiles of three teams, some answered right or wrong, Second year's turn and the live scoreboard" width="860" />

</div>

## What it is

Trivia App runs a quiz competition between teams: a class split into groups, or a knowledge contest between students from different years. It also works for seminars and individual oral assessments. The teacher prepares their games and puts them on the projector, and the app keeps track of the time, the turns and the score.

The interface is available in English, Spanish and Portuguese. It follows the browser's language, and it can be changed from the menu or the sign-in page.

## Game modes

| Mode | What it is for | How it is played |
| --- | --- | --- |
| **By level** | Teams of different levels, for example first, second and third year | Each team has its own questions, in its color. The tiles of the teams that do not have the turn are dimmed. |
| **Shared bank** | Teams of the same level | Everyone answers from the same bank. The team whose turn it is picks any tile, which takes its color. |
| **Individual** | Seminars and oral assessments | No teams and no scoreboard. The teacher grades on their own; the app marks the answered questions and shows the progress. |

<table>
  <tr>
    <td width="50%"><img src="docs/img/question.png" alt="Question with an image, ring timer and Wrong and Correct buttons" /></td>
    <td width="50%"><img src="docs/img/results.png" alt="Results screen: First year wins, with the ranking and each team's right and wrong answers" /></td>
  </tr>
  <tr>
    <td align="center">Question with an image and timer</td>
    <td align="center">Results at the end</td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/img/shared-bank.png" alt="Presentation of a shared bank game with the wave of team colors" /></td>
    <td width="50%"><img src="docs/img/individual.png" alt="Individual mode board with ten answered questions and the progress card" /></td>
  </tr>
  <tr>
    <td align="center">Shared bank presentation</td>
    <td align="center">Individual seminar</td>
  </tr>
</table>

## Features

- **Made for the projector:** a large board that fits the screen, a turn card in the team's color and a live scoreboard beside it.
- **Timed questions:** a ring timer that turns amber and then red in the last seconds. The time per question is set for each game, from 15 seconds to 5 minutes.
- **Scoreboard by rounds:** a round closes when every team has answered the same number of questions, and the current round shows from the first correct answer.
- **Results at the end:** who wins (or whether there is a tie), the ranking and each team's right and wrong answers.
- **Several games per teacher:** 2 to 4 teams with their own name and color, up to 30 questions per team (60 in individual mode), with rich text and images.
- **Export and import** a whole game as a file, to back it up or share it. See [Game file](docs/game-file.md).
- **The match is kept** when the page is reloaded: answered tiles, turn and score.
- **Users and roles:** administrator and user, passwords hashed with bcrypt and a temporary lockout after 10 failed attempts.
- **Three languages:** English, Spanish and Portuguese, detected from the browser.
- **Built-in help:** a Help page in the menu explains the game modes, how a match is played and how to prepare and import games.

<p align="center"><img src="docs/img/games.png" alt="My games page with one game of each mode" width="720" /></p>

## Installation

Requirements: [Node.js](https://nodejs.org/) 18 or later and [MySQL](https://www.mysql.com/) 8 or [MariaDB](https://mariadb.org/) 10.2 or later.

1. Clone the repository and install the dependencies:

   ```bash
   git clone https://github.com/jbulies/trivia-app.git
   cd trivia-app
   npm install
   ```

2. Create the database (this creates `trivia_db`, its tables, an administrator user and their first game):

   ```bash
   mysql -u root -p < config/database.sql
   ```

3. Copy `.env.example` to `.env` and adjust the values:

   | Variable | Description | Default |
   | --- | --- | --- |
   | `DB_HOST` | MySQL server | `localhost` |
   | `DB_USER` | MySQL user | `root` |
   | `DB_PASSWORD` | MySQL password | (empty) |
   | `DB_NAME` | Database name | `trivia_db` |
   | `PORT` | Server port | `3000` |
   | `URL` | Public URL of the app | `http://localhost:3000` |
   | `SESSION_SECRET` | Secret used to sign the sessions | — |

4. Start the app and open <http://localhost:3000>:

   ```bash
   npm start
   ```

The first sign-in is the user `admin` with the password `admin123`. Change it after signing in for the first time.

To try it without writing questions, [`examples/metodologia-de-la-investigacion.json`](examples/metodologia-de-la-investigacion.json) is a complete 36-question shared bank game (in Spanish, on research methodology): load it in **Manage games** with **Import game**.

## Usage

1. In **Manage games**, create a game (or use the one that already exists) and set up its teams.
2. With the **Questions** button of each game, add its questions.
3. On the board, choose the game with **New match**.
4. Present the game and, when everything is ready, press **Start**.
5. The teams pick tiles in turns and the teacher marks each answer as correct or wrong.

## Project structure

```text
trivia-app/
├── app.js        # Express server: setup and route registration
├── routes/       # Session, board, games, questions, users and help
├── lib/          # Games and matches, game file, authentication, sessions, images, translations
├── locales/      # Interface texts in English, Spanish and Portuguese
├── config/       # Database schema and connection
├── views/        # EJS templates
├── examples/     # Example game to import
├── docs/         # Game file and screenshots
└── assets/       # CSS, JavaScript, images, sounds and font (Lexend, OFL license)
```

Built with Node.js, Express 5, MySQL, EJS, TinyMCE, bcrypt, multer and sanitize-html.

## How to cite

[![DOI](https://zenodo.org/badge/DOI/10.5281/zenodo.25109007.svg)](https://doi.org/10.5281/zenodo.25109007)

If you use Trivia App in your teaching or in a publication, please cite it using the metadata in [`CITATION.cff`](CITATION.cff). On GitHub, the **Cite this repository** button in the right sidebar provides the citation in APA and BibTeX formats.

> Bulies Cruz, J. R. (2026). *Trivia App* (Version 3.1.0) [Computer software]. Zenodo. <https://doi.org/10.5281/zenodo.25109007>

<p align="center"><sub>License GNU AGPL v3 or later · Developed by jbulies</sub></p>
