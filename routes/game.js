// SPDX-FileCopyrightText: 2026 jbulies
// SPDX-License-Identifier: AGPL-3.0-or-later

// Tablero y partida en curso
const express = require('express');
const pool = require('../config/db_config');
const { isAuthenticated } = require('../lib/auth');
const { saveSession } = require('../lib/session');
const { parseId, sendServerError } = require('../lib/utils');
const { MODES, loadGameState, answeringTeam, recordAnswer, recordIndividualAnswer, currentTurn, hasStarted, publicGame, playProblem } = require('../lib/game');

const router = express.Router();

// Equipo al que pertenece una pregunta en un juego por niveles (índice desde 0)
const teamOfGroup = (groupId) => groupId - 1;

// Marcador para el navegador: equipos, rondas cerradas y la ronda abierta
// (puntos de cada equipo y cuántas preguntas ha respondido en ella)
const scoreboard = (game, state) => ({
    teams: publicGame(game).teams,
    rounds: state.scoresByRound,
    current: { points: state.currentRound, answers: state.answersThisRound },
});

// Tablero principal
router.get('/', isAuthenticated, (req, res) => {
    res.render('index', { isAdmin: req.user.isAdmin });
});

// Juego en curso, marcador y preguntas, indicando cuáles ya se respondieron y quién las respondió
// (todo en una sola petición: así el tablero no crea dos partidas a la vez al cargar)
router.get('/questions', isAuthenticated, async (req, res) => {
    try {
        const { game, state } = await loadGameState(pool, req);
        await saveSession(req);

        const [questions] = await pool.query(
            'SELECT id, group_id FROM questions WHERE game_id = ? ORDER BY group_id, number',
            [game.id]
        );
        res.json({
            game: publicGame(game),
            chosen: Boolean(state.chosen), // false: la partida empezó sola con el juego por defecto
            problem: await playProblem(pool, game), // motivo por el que no se puede jugar, o null
            started: hasStarted(state), // false: se está presentando el juego
            turn: currentTurn(state, questions), // null si ya no quedan preguntas
            scoreboard: scoreboard(game, state),
            questions: questions.map(question => {
                const answer = state.answered[question.id];
                return {
                    id: question.id,
                    team: game.mode === MODES.LEVELS ? teamOfGroup(question.group_id) : null,
                    answered: Boolean(answer),
                    answeredBy: answer ? answer.team : null,
                    correct: answer ? answer.correct : null,
                };
            }),
        });
    } catch (err) {
        sendServerError(req, res, err);
    }
});

// Una pregunta del juego en curso
router.get('/questions/:id', isAuthenticated, async (req, res) => {
    const id = parseId(req.params.id);
    if (!id) {
        return res.status(404).json({ success: false, message: 'Pregunta no encontrada.' });
    }

    try {
        const { game } = await loadGameState(pool, req);
        const [[question]] = await pool.query(
            'SELECT id, question, answer, image FROM questions WHERE id = ? AND game_id = ?',
            [id, game.id]
        );
        if (!question) {
            return res.status(404).json({ success: false, message: 'Pregunta no encontrada.' });
        }
        res.json(question);
    } catch (err) {
        sendServerError(req, res, err);
    }
});

// Puntuaciones de las rondas cerradas en la partida actual
router.get('/scoreboard', isAuthenticated, async (req, res) => {
    try {
        const { game, state } = await loadGameState(pool, req);
        await saveSession(req);
        res.json(scoreboard(game, state));
    } catch (err) {
        sendServerError(req, res, err);
    }
});

// Termina la presentación del juego y empieza la partida: desde aquí se muestra el turno
router.post('/start-game', isAuthenticated, async (req, res) => {
    try {
        const { state } = await loadGameState(pool, req);
        state.started = true;
        await saveSession(req);
        res.json({ success: true });
    } catch (err) {
        sendServerError(req, res, err);
    }
});

// Registra la respuesta de un equipo: marca la pregunta como respondida, suma el punto,
// cierra la ronda cuando todos los equipos han respondido la misma cantidad de preguntas
// y pasa el turno
// En el modo individual solo marca la pregunta como respondida: no hay equipo, resultado ni rondas.
router.post('/answer', isAuthenticated, async (req, res) => {
    const questionId = parseId(req.body.questionId);
    const correct = req.body.correct;

    if (!questionId) {
        return res.status(400).json({ success: false, message: 'Respuesta no válida.' });
    }

    try {
        const { game, state } = await loadGameState(pool, req);
        const individual = game.mode === MODES.INDIVIDUAL;
        if (!individual && typeof correct !== 'boolean') {
            return res.status(400).json({ success: false, message: 'Respuesta no válida.' });
        }
        const [[question]] = await pool.query(
            'SELECT id, group_id FROM questions WHERE id = ? AND game_id = ?',
            [questionId, game.id]
        );
        if (question && individual) {
            if (state.answered[questionId]) {
                return res.status(409).json({ success: false, message: 'Esta pregunta ya fue respondida.' });
            }
            recordIndividualAnswer(state, questionId);
            state.started = true;
            await saveSession(req);
            return res.json({ success: true, team: null, turn: null, scoreboard: scoreboard(game, state) });
        }
        const team = question ? answeringTeam(state, question) : -1;
        if (team < 0) {
            return res.status(404).json({ success: false, message: 'Pregunta no encontrada.' });
        }
        if (state.answered[questionId]) {
            return res.status(409).json({ success: false, message: 'Esta pregunta ya fue respondida.' });
        }

        recordAnswer(state, questionId, team, correct);
        state.started = true;
        await saveSession(req);
        const [questions] = await pool.query('SELECT id, group_id FROM questions WHERE game_id = ?', [game.id]);
        res.json({ success: true, team, turn: currentTurn(state, questions), scoreboard: scoreboard(game, state) });
    } catch (err) {
        sendServerError(req, res, err);
    }
});

module.exports = router;
