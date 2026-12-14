// SPDX-FileCopyrightText: 2026 jbulies
// SPDX-License-Identifier: AGPL-3.0-or-later

// Board and current match
const express = require('express');
const pool = require('../config/db_config');
const { isAuthenticated } = require('../lib/auth');
const { saveSession } = require('../lib/session');
const { parseId, sendServerError } = require('../lib/utils');
const { MODES, loadGameState, answeringTeam, recordAnswer, recordIndividualAnswer, currentTurn, hasStarted, publicGame, playProblem } = require('../lib/game');

const router = express.Router();

// Team a question belongs to in a by-level game (0-based index)
const teamOfGroup = (groupId) => groupId - 1;

// Scoreboard for the browser: teams, closed rounds and the open round
// (each team's points and how many questions it has answered in it)
const scoreboard = (game, state) => ({
    teams: publicGame(game).teams,
    rounds: state.scoresByRound,
    current: { points: state.currentRound, answers: state.answersThisRound },
});

// Main board
router.get('/', isAuthenticated, (req, res) => {
    res.render('index', { isAdmin: req.user.isAdmin });
});

// Current game, scoreboard and questions, with which ones were answered and by whom
// (all in one request, so the board never creates two matches at once while loading)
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
            chosen: Boolean(state.chosen), // false: the match started on its own with the default game
            problem: await playProblem(pool, game, req.t), // why it cannot be played, or null
            started: hasStarted(state), // false: the game is being presented
            turn: currentTurn(state, questions), // null when no questions are left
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

// A question of the current game
router.get('/questions/:id', isAuthenticated, async (req, res) => {
    const id = parseId(req.params.id);
    if (!id) {
        return res.status(404).json({ success: false, message: req.t('errors.questionNotFound') });
    }

    try {
        const { game } = await loadGameState(pool, req);
        const [[question]] = await pool.query(
            'SELECT id, question, answer, image FROM questions WHERE id = ? AND game_id = ?',
            [id, game.id]
        );
        if (!question) {
            return res.status(404).json({ success: false, message: req.t('errors.questionNotFound') });
        }
        res.json(question);
    } catch (err) {
        sendServerError(req, res, err);
    }
});

// Scores of the closed rounds in the current match
router.get('/scoreboard', isAuthenticated, async (req, res) => {
    try {
        const { game, state } = await loadGameState(pool, req);
        await saveSession(req);
        res.json(scoreboard(game, state));
    } catch (err) {
        sendServerError(req, res, err);
    }
});

// Ends the presentation and starts the match: from now on the turn is shown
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

// Records a team's answer: marks the question as answered, adds the point,
// closes the round once every team has answered the same number of questions
// and passes the turn.
// In individual mode it only marks the question as answered: no team, result or rounds.
router.post('/answer', isAuthenticated, async (req, res) => {
    const questionId = parseId(req.body.questionId);
    const correct = req.body.correct;

    if (!questionId) {
        return res.status(400).json({ success: false, message: req.t('errors.invalidAnswer') });
    }

    try {
        const { game, state } = await loadGameState(pool, req);
        const individual = game.mode === MODES.INDIVIDUAL;
        if (!individual && typeof correct !== 'boolean') {
            return res.status(400).json({ success: false, message: req.t('errors.invalidAnswer') });
        }
        const [[question]] = await pool.query(
            'SELECT id, group_id FROM questions WHERE id = ? AND game_id = ?',
            [questionId, game.id]
        );
        if (question && individual) {
            if (state.answered[questionId]) {
                return res.status(409).json({ success: false, message: req.t('errors.alreadyAnswered') });
            }
            recordIndividualAnswer(state, questionId);
            state.started = true;
            await saveSession(req);
            return res.json({ success: true, team: null, turn: null, scoreboard: scoreboard(game, state) });
        }
        const team = question ? answeringTeam(state, question) : -1;
        if (team < 0) {
            return res.status(404).json({ success: false, message: req.t('errors.questionNotFound') });
        }
        if (state.answered[questionId]) {
            return res.status(409).json({ success: false, message: req.t('errors.alreadyAnswered') });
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
