// SPDX-FileCopyrightText: 2026 jbulies
// SPDX-License-Identifier: AGPL-3.0-or-later

// Gestión de juegos y elección del juego de la partida
const express = require('express');
const pool = require('../config/db_config');
const { isAuthenticated } = require('../lib/auth');
const { saveSession } = require('../lib/session');
const { deleteImageFile, uploadGameFile } = require('../lib/uploads');
const { exportGame, exportFileName, parseGameFile, importGame, templateFile } = require('../lib/gameFile');
const { parseId, sendServerError } = require('../lib/utils');
const {
    MIN_TEAMS, MAX_TEAMS, MAX_QUESTIONS_PER_TEAM, TEAM_COLORS, teamNameForColor,
    DEFAULT_QUESTION_SECONDS, QUESTION_SECONDS_OPTIONS, MAX_INDIVIDUAL_QUESTIONS, DEFAULT_INDIVIDUAL_QUESTIONS,
    createGame, getGame, listGames, playProblem, validateGameSettings, planQuestionPlacement, placeQuestions, newGameState,
} = require('../lib/game');

const router = express.Router();

// Página de juegos
router.get('/games', isAuthenticated, async (req, res) => {
    try {
        const games = await listGames(pool, req.user.id);
        // Equipos de cada juego, para mostrarlos y para el formulario de edición
        const teamsByGame = {};
        for (const game of games) {
            teamsByGame[game.id] = (await getGame(pool, req.user.id, game.id)).teams;
        }
        res.render('games', {
            isAdmin: req.user.isAdmin,
            games,
            teamsByGame,
            teamColors: TEAM_COLORS,
            limits: {
                MIN_TEAMS, MAX_TEAMS, MAX_QUESTIONS_PER_TEAM, DEFAULT_QUESTION_SECONDS, QUESTION_SECONDS_OPTIONS,
                MAX_INDIVIDUAL_QUESTIONS, DEFAULT_INDIVIDUAL_QUESTIONS,
            },
        });
    } catch (err) {
        sendServerError(req, res, err);
    }
});

// Juegos del usuario en JSON (para elegir juego al empezar una partida)
router.get('/my-games', isAuthenticated, async (req, res) => {
    try {
        res.json(await listGames(pool, req.user.id));
    } catch (err) {
        sendServerError(req, res, err);
    }
});

// Crear juego. Los equipos reciben nombres y colores por defecto, que luego se pueden cambiar.
router.post('/games', isAuthenticated, async (req, res) => {
    const teamCount = Number(req.body.teamCount);
    // Se validan con la misma función que al editar, con equipos provisionales
    const { error, settings } = validateGameSettings({
        name: req.body.name,
        mode: req.body.mode,
        questionsPerTeam: req.body.questionsPerTeam,
        questionSeconds: req.body.questionSeconds,
        teams: Number.isInteger(teamCount) && teamCount > 0 && teamCount <= MAX_TEAMS
            ? Object.keys(TEAM_COLORS).slice(0, teamCount).map(color => ({ name: teamNameForColor(color), color }))
            : [],
    });
    if (error) {
        return res.status(400).json({ success: false, message: error });
    }

    try {
        await createGame(pool, req.user.id, {
            name: settings.name,
            mode: settings.mode,
            teamCount: settings.teams.length,
            questionsPerTeam: settings.questionsPerTeam,
            questionSeconds: settings.questionSeconds,
        });
        res.json({ success: true, message: 'Juego creado con éxito.' });
    } catch (err) {
        sendServerError(req, res, err);
    }
});

// Editar juego: nombre, modo, preguntas por equipo, tiempo por pregunta y equipos (nombre y color).
// Cambiar solo el tiempo no reinicia la partida en curso: se aplica desde la siguiente pregunta.
// Si cambian los equipos o el modo, las preguntas se recolocan en la misma transacción.
router.put('/games/:id', isAuthenticated, async (req, res) => {
    const id = parseId(req.params.id);
    const { error, settings } = validateGameSettings(req.body);
    if (!id) {
        return res.status(404).json({ success: false, message: 'Juego no encontrado.' });
    }
    if (error) {
        return res.status(400).json({ success: false, message: error });
    }

    let connection;
    try {
        const game = await getGame(pool, req.user.id, id);
        if (!game) {
            return res.status(404).json({ success: false, message: 'Juego no encontrado.' });
        }

        connection = await pool.getConnection();
        await connection.beginTransaction();

        const [questions] = await connection.query(
            'SELECT id, group_id, number FROM questions WHERE game_id = ? ORDER BY group_id, number, id FOR UPDATE',
            [game.id]
        );
        const plan = planQuestionPlacement(game, settings, questions);
        if (plan.error) {
            await connection.rollback();
            return res.status(400).json({ success: false, message: plan.error });
        }

        await placeQuestions(connection, game.id, plan.placements);
        await connection.query(
            'UPDATE games SET name = ?, mode = ?, questions_per_team = ?, question_seconds = ? WHERE id = ?',
            [settings.name, settings.mode, settings.questionsPerTeam, settings.questionSeconds, game.id]
        );
        await connection.query('DELETE FROM game_teams WHERE game_id = ?', [game.id]);
        // El modo individual no tiene equipos
        if (settings.teams.length) {
            await connection.query(
                'INSERT INTO game_teams (game_id, position, name, color) VALUES ?',
                [settings.teams.map((team, index) => [game.id, index + 1, team.name, team.color])]
            );
        }

        await connection.commit();
        res.json({ success: true, message: 'Juego actualizado con éxito.' });
    } catch (err) {
        if (connection) await connection.rollback().catch(() => {});
        sendServerError(req, res, err);
    } finally {
        if (connection) connection.release();
    }
});

// Eliminar juego con sus preguntas e imágenes. Siempre debe quedar al menos uno.
router.delete('/games/:id', isAuthenticated, async (req, res) => {
    const id = parseId(req.params.id);

    try {
        const game = id && await getGame(pool, req.user.id, id);
        if (!game) {
            return res.status(404).json({ success: false, message: 'Juego no encontrado.' });
        }
        const [[{ total }]] = await pool.query('SELECT COUNT(*) AS total FROM games WHERE user_id = ?', [req.user.id]);
        if (total <= 1) {
            return res.status(400).json({ success: false, message: 'No puedes eliminar tu único juego.' });
        }

        const [images] = await pool.query(
            'SELECT image FROM questions WHERE game_id = ? AND image IS NOT NULL',
            [game.id]
        );
        await pool.query('DELETE FROM questions WHERE game_id = ?', [game.id]);
        await pool.query('DELETE FROM game_teams WHERE game_id = ?', [game.id]);
        await pool.query('DELETE FROM games WHERE id = ?', [game.id]);
        images.forEach(row => deleteImageFile(row.image));

        res.json({ success: true, message: 'Juego eliminado con éxito.' });
    } catch (err) {
        sendServerError(req, res, err);
    }
});

// Descargar un archivo como adjunto
function sendJsonFile(res, filename, data) {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(JSON.stringify(data, null, 2));
}

// Plantilla de ejemplo para preparar un juego fuera de la aplicación
router.get('/games/plantilla', isAuthenticated, (req, res) => {
    sendJsonFile(res, 'plantilla-juego.json', templateFile());
});

// Exportar un juego con sus equipos, preguntas e imágenes
router.get('/games/:id/exportar', isAuthenticated, async (req, res) => {
    const id = parseId(req.params.id);
    try {
        const exported = id && await exportGame(pool, req.user.id, id);
        if (!exported) {
            return res.status(404).send('Juego no encontrado.');
        }
        sendJsonFile(res, exportFileName(exported.game.name), exported.file);
    } catch (err) {
        sendServerError(req, res, err);
    }
});

// Importar un juego desde un archivo. Siempre crea un juego nuevo; nunca modifica los existentes.
router.post('/games/importar', isAuthenticated, uploadGameFile('archivo'), async (req, res) => {
    if (!req.file) {
        return res.status(400).json({ success: false, message: 'Elige un archivo para importar.' });
    }
    const { errors, game } = parseGameFile(req.file.buffer);
    if (errors) {
        return res.status(400).json({ success: false, message: 'No se importó el juego. Corrige estos problemas en el archivo:', errors });
    }
    try {
        const { name, questionCount } = await importGame(pool, req.user.id, game);
        const questions = `${questionCount} ${questionCount === 1 ? 'pregunta' : 'preguntas'}`;
        const message = name === game.name
            ? `Juego "${name}" importado con ${questions}.`
            : `Juego importado como "${name}" con ${questions}, porque ya tenías uno llamado "${game.name}".`;
        res.json({ success: true, message });
    } catch (err) {
        sendServerError(req, res, err);
    }
});

// Empezar una partida nueva con el juego elegido
router.post('/new-game', isAuthenticated, async (req, res) => {
    const gameId = parseId(req.body.gameId);

    try {
        const game = gameId && await getGame(pool, req.user.id, gameId);
        if (!game) {
            return res.status(404).json({ success: false, message: 'Juego no encontrado.' });
        }
        const problem = await playProblem(pool, game);
        if (problem) {
            return res.status(400).json({ success: false, message: `No se puede jugar "${game.name}": ${problem}` });
        }
        req.session.game = newGameState(game, true);
        await saveSession(req);
        res.json({ success: true });
    } catch (err) {
        sendServerError(req, res, err);
    }
});

module.exports = router;
