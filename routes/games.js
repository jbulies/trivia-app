// SPDX-FileCopyrightText: 2026 jbulies
// SPDX-License-Identifier: AGPL-3.0-or-later

// Game management and choosing the game for a match
const express = require('express');
const pool = require('../config/db_config');
const { isAuthenticated } = require('../lib/auth');
const { saveSession } = require('../lib/session');
const { deleteImageFile, uploadGameFile } = require('../lib/uploads');
const { exportGame, exportFileName, parseGameFile, importGame, templateFile } = require('../lib/gameFile');
const { parseId, sendServerError } = require('../lib/utils');
const { defaultTeamNames } = require('../lib/i18n');
const {
    MIN_TEAMS, MAX_TEAMS, MAX_QUESTIONS_PER_TEAM, TEAM_COLORS, teamNameForColor,
    DEFAULT_QUESTION_SECONDS, QUESTION_SECONDS_OPTIONS, MAX_INDIVIDUAL_QUESTIONS, DEFAULT_INDIVIDUAL_QUESTIONS,
    createGame, getGame, listGames, playProblem, validateGameSettings, planQuestionPlacement, placeQuestions, newGameState,
} = require('../lib/game');

const router = express.Router();

// Games page
router.get('/games', isAuthenticated, async (req, res) => {
    try {
        const games = await listGames(pool, req.user.id, req.t);
        // Teams of each game, to show them and for the edit form
        const teamsByGame = {};
        for (const game of games) {
            teamsByGame[game.id] = (await getGame(pool, req.user.id, game.id)).teams;
        }
        res.render('games', {
            isAdmin: req.user.isAdmin,
            games,
            teamsByGame,
            teamColors: TEAM_COLORS,
            colorNames: Object.fromEntries(Object.keys(TEAM_COLORS).map(color => [color, req.t(`colors.${color}`)])),
            teamDefaults: defaultTeamNames(),
            limits: {
                MIN_TEAMS, MAX_TEAMS, MAX_QUESTIONS_PER_TEAM, DEFAULT_QUESTION_SECONDS, QUESTION_SECONDS_OPTIONS,
                MAX_INDIVIDUAL_QUESTIONS, DEFAULT_INDIVIDUAL_QUESTIONS,
            },
        });
    } catch (err) {
        sendServerError(req, res, err);
    }
});

// The user's games as JSON (to choose a game when starting a match)
router.get('/my-games', isAuthenticated, async (req, res) => {
    try {
        res.json(await listGames(pool, req.user.id, req.t));
    } catch (err) {
        sendServerError(req, res, err);
    }
});

// Create a game. Teams get default names and colors, which can be changed later.
router.post('/games', isAuthenticated, async (req, res) => {
    const teamCount = Number(req.body.teamCount);
    // Validated with the same function as when editing, with provisional teams
    const { error, settings } = validateGameSettings({
        name: req.body.name,
        mode: req.body.mode,
        questionsPerTeam: req.body.questionsPerTeam,
        questionSeconds: req.body.questionSeconds,
        teams: Number.isInteger(teamCount) && teamCount > 0 && teamCount <= MAX_TEAMS
            ? Object.keys(TEAM_COLORS).slice(0, teamCount).map(color => ({ name: teamNameForColor(color, req.t), color }))
            : [],
    }, req.t);
    if (error) {
        return res.status(400).json({ success: false, message: error });
    }

    try {
        await createGame(pool, req.user.id, req.t, {
            name: settings.name,
            mode: settings.mode,
            teamCount: settings.teams.length,
            questionsPerTeam: settings.questionsPerTeam,
            questionSeconds: settings.questionSeconds,
        });
        res.json({ success: true, message: req.t('success.gameCreated') });
    } catch (err) {
        sendServerError(req, res, err);
    }
});

// Edit a game: name, mode, questions per team, time per question and teams (name and color).
// Changing only the time does not restart the current match: it applies from the next question.
// If the teams or the mode change, the questions are moved in the same transaction.
router.put('/games/:id', isAuthenticated, async (req, res) => {
    const id = parseId(req.params.id);
    const { error, settings } = validateGameSettings(req.body, req.t);
    if (!id) {
        return res.status(404).json({ success: false, message: req.t('errors.gameNotFound') });
    }
    if (error) {
        return res.status(400).json({ success: false, message: error });
    }

    let connection;
    try {
        const game = await getGame(pool, req.user.id, id);
        if (!game) {
            return res.status(404).json({ success: false, message: req.t('errors.gameNotFound') });
        }

        connection = await pool.getConnection();
        await connection.beginTransaction();

        const [questions] = await connection.query(
            'SELECT id, group_id, number FROM questions WHERE game_id = ? ORDER BY group_id, number, id FOR UPDATE',
            [game.id]
        );
        const plan = planQuestionPlacement(game, settings, questions, req.t);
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
        // Individual mode has no teams
        if (settings.teams.length) {
            await connection.query(
                'INSERT INTO game_teams (game_id, position, name, color) VALUES ?',
                [settings.teams.map((team, index) => [game.id, index + 1, team.name, team.color])]
            );
        }

        await connection.commit();
        res.json({ success: true, message: req.t('success.gameUpdated') });
    } catch (err) {
        if (connection) await connection.rollback().catch(() => {});
        sendServerError(req, res, err);
    } finally {
        if (connection) connection.release();
    }
});

// Delete a game with its questions and images. At least one must always remain.
router.delete('/games/:id', isAuthenticated, async (req, res) => {
    const id = parseId(req.params.id);

    try {
        const game = id && await getGame(pool, req.user.id, id);
        if (!game) {
            return res.status(404).json({ success: false, message: req.t('errors.gameNotFound') });
        }
        const [[{ total }]] = await pool.query('SELECT COUNT(*) AS total FROM games WHERE user_id = ?', [req.user.id]);
        if (total <= 1) {
            return res.status(400).json({ success: false, message: req.t('errors.onlyGame') });
        }

        const [images] = await pool.query(
            'SELECT image FROM questions WHERE game_id = ? AND image IS NOT NULL',
            [game.id]
        );
        await pool.query('DELETE FROM questions WHERE game_id = ?', [game.id]);
        await pool.query('DELETE FROM game_teams WHERE game_id = ?', [game.id]);
        await pool.query('DELETE FROM games WHERE id = ?', [game.id]);
        images.forEach(row => deleteImageFile(row.image));

        res.json({ success: true, message: req.t('success.gameDeleted') });
    } catch (err) {
        sendServerError(req, res, err);
    }
});

// Download a file as an attachment
function sendJsonFile(res, filename, data) {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(JSON.stringify(data, null, 2));
}

// Sample template for preparing a game outside the application
router.get('/games/template', isAuthenticated, (req, res) => {
    sendJsonFile(res, `${req.t('file.templateFileName')}.json`, templateFile(req.t));
});

// Export a game with its teams, questions and images
router.get('/games/:id/export', isAuthenticated, async (req, res) => {
    const id = parseId(req.params.id);
    try {
        const exported = id && await exportGame(pool, req.user.id, id);
        if (!exported) {
            return res.status(404).send(req.t('errors.gameNotFound'));
        }
        sendJsonFile(res, exportFileName(exported.game.name, req.t), exported.file);
    } catch (err) {
        sendServerError(req, res, err);
    }
});

// Import a game from a file. It always creates a new game; existing ones are never changed.
router.post('/games/import', isAuthenticated, uploadGameFile('file'), async (req, res) => {
    if (!req.file) {
        return res.status(400).json({ success: false, message: req.t('errors.chooseFile') });
    }
    const { errors, game } = parseGameFile(req.file.buffer, req.t);
    if (errors) {
        return res.status(400).json({ success: false, message: req.t('errors.importFailed'), errors });
    }
    try {
        const { name, questionCount } = await importGame(pool, req.user.id, game);
        const questions = req.t('count.questions', { count: questionCount });
        const message = name === game.name
            ? req.t('success.imported', { name, questions })
            : req.t('success.importedRenamed', { name, questions, original: game.name });
        res.json({ success: true, message });
    } catch (err) {
        sendServerError(req, res, err);
    }
});

// Start a new match with the chosen game
router.post('/new-game', isAuthenticated, async (req, res) => {
    const gameId = parseId(req.body.gameId);

    try {
        const game = gameId && await getGame(pool, req.user.id, gameId);
        if (!game) {
            return res.status(404).json({ success: false, message: req.t('errors.gameNotFound') });
        }
        const problem = await playProblem(pool, game, req.t);
        if (problem) {
            return res.status(400).json({ success: false, message: req.t('errors.cannotPlay', { name: game.name, problem }) });
        }
        req.session.game = newGameState(game, true);
        await saveSession(req);
        res.json({ success: true });
    } catch (err) {
        sendServerError(req, res, err);
    }
});

module.exports = router;
