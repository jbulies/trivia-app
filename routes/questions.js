// SPDX-FileCopyrightText: 2026 jbulies
// SPDX-License-Identifier: AGPL-3.0-or-later

// Question management (dashboard)
const express = require('express');
const pool = require('../config/db_config');
const { isAuthenticated } = require('../lib/auth');
const { uploadImage, deleteImageFile } = require('../lib/uploads');
const { hasContent, parseId, shuffleArray, sendServerError } = require('../lib/utils');
const { MODES, isBankMode, getGame, getDefaultGame, listGames, isValidGroup, findFreeNumber, placeQuestions } = require('../lib/game');

const router = express.Router();

// A question in one of the user's games, or undefined
async function findOwnQuestion(userId, questionId) {
    const [[question]] = await pool.query(
        `SELECT q.id, q.game_id, q.group_id, q.number, q.image
         FROM questions q JOIN games g ON g.id = q.game_id
         WHERE q.id = ? AND g.user_id = ?`,
        [questionId, userId]
    );
    return question;
}

// Message when a group has no room for more questions
const groupFullMessage = (game, groupId, t) => (isBankMode(game.mode)
    ? t('errors.bankFull')
    : t('errors.groupFull', { name: game.teams[groupId - 1].name }));

// Questions of a game: the one in ?game=, the one of the current match or the first one
router.get('/dashboard', isAuthenticated, async (req, res) => {
    try {
        const requestedId = parseId(req.query.game);
        const currentId = req.session.game && req.session.game.gameId;
        const game = (requestedId && await getGame(pool, req.user.id, requestedId))
            || (currentId && await getGame(pool, req.user.id, currentId))
            || await getDefaultGame(pool, req.user.id, req.t);
        const games = await listGames(pool, req.user.id, req.t);
        const [rows] = await pool.query(
            'SELECT id, number, question, answer, image, group_id FROM questions WHERE game_id = ? ORDER BY group_id, number',
            [game.id]
        );
        // Number shown on the board: consecutive, in the same order
        const questions = rows.map((question, index) => ({
            ...question,
            boardNumber: index + 1,
            teamName: game.mode === MODES.LEVELS && game.teams[question.group_id - 1]
                ? game.teams[question.group_id - 1].name
                : '',
        }));
        res.render('dashboard', { isAdmin: req.user.isAdmin, game, games, questions });
    } catch (err) {
        sendServerError(req, res, err);
    }
});

// Add a new question to the given game
router.post('/dashboard', isAuthenticated, uploadImage('image'), async (req, res) => {
    const image = req.file ? req.file.filename : null;
    const { question, answer } = req.body;
    const gameId = parseId(req.body.game_id);

    const fail = (status, message) => {
        deleteImageFile(image);
        return res.status(status).json({ success: false, message });
    };

    if (!hasContent(question) || !hasContent(answer)) {
        return fail(400, req.t('errors.emptyQuestion'));
    }

    try {
        const game = gameId && await getGame(pool, req.user.id, gameId);
        if (!game) return fail(404, req.t('errors.gameNotFound'));

        // In the single-bank modes every question goes to group 1
        const groupId = isBankMode(game.mode) ? 1 : Number(req.body.group_id);
        if (!isValidGroup(game, groupId)) return fail(400, req.t('errors.chooseTeam'));

        const number = await findFreeNumber(pool, game, groupId);
        if (number === null) {
            return fail(400, groupFullMessage(game, groupId, req.t));
        }

        await pool.query(
            'INSERT INTO questions (game_id, group_id, number, question, image, answer) VALUES (?, ?, ?, ?, ?, ?)',
            [game.id, groupId, number, question, image, answer]
        );
        res.json({ success: true, message: req.t('success.questionAdded') });
    } catch (err) {
        deleteImageFile(image);
        if (err.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({ success: false, message: req.t('errors.numberConflict') });
        }
        sendServerError(req, res, err);
    }
});

// Shuffle the questions of a game within each group
router.post('/reorder-questions', isAuthenticated, async (req, res) => {
    const gameId = parseId(req.body.game_id);
    let connection;
    try {
        const game = gameId && await getGame(pool, req.user.id, gameId);
        if (!game) {
            return res.status(404).json({ success: false, message: req.t('errors.gameNotFound') });
        }

        const [questions] = await pool.query(
            'SELECT id, group_id FROM questions WHERE game_id = ? ORDER BY group_id, id',
            [game.id]
        );
        if (!questions.length) {
            return res.json({ success: false, message: req.t('errors.nothingToReorder') });
        }

        // New position of each question within its group
        const byGroup = new Map();
        questions.forEach(question => {
            if (!byGroup.has(question.group_id)) byGroup.set(question.group_id, []);
            byGroup.get(question.group_id).push(question.id);
        });
        const placements = new Map();
        for (const [group, ids] of byGroup) {
            shuffleArray(ids).forEach((id, index) => placements.set(id, { group, number: index + 1 }));
        }

        // All in one transaction: if anything fails, the questions stay as they were
        connection = await pool.getConnection();
        await connection.beginTransaction();
        await placeQuestions(connection, game.id, placements);
        await connection.commit();
        res.json({ success: true, message: req.t('success.reordered') });
    } catch (err) {
        if (connection) await connection.rollback().catch(() => {});
        sendServerError(req, res, err);
    } finally {
        if (connection) connection.release();
    }
});

// Update an existing question
router.put('/dashboard/:id', isAuthenticated, uploadImage('editImage'), async (req, res) => {
    const id = parseId(req.params.id);
    const newImage = req.file ? req.file.filename : null;
    const { editQuestion, editAnswer } = req.body;

    const fail = (status, message) => {
        deleteImageFile(newImage);
        return res.status(status).json({ success: false, message });
    };

    if (!id) return fail(404, req.t('errors.questionNotFound'));
    if (!hasContent(editQuestion) || !hasContent(editAnswer)) {
        return fail(400, req.t('errors.emptyQuestion'));
    }

    try {
        const question = await findOwnQuestion(req.user.id, id);
        if (!question) return fail(404, req.t('errors.questionNotFound'));
        const game = await getGame(pool, req.user.id, question.game_id);

        const groupId = isBankMode(game.mode) ? 1 : Number(req.body.editGroupId);
        if (!isValidGroup(game, groupId)) return fail(400, req.t('errors.chooseTeam'));

        // If it changes group, it takes the first free position in the new group
        let number = question.number;
        if (groupId !== question.group_id) {
            number = await findFreeNumber(pool, game, groupId);
            if (number === null) {
                return fail(400, groupFullMessage(game, groupId, req.t));
            }
        }

        await pool.query(
            'UPDATE questions SET question = ?, answer = ?, image = ?, group_id = ?, number = ? WHERE id = ?',
            [editQuestion, editAnswer, newImage || question.image, groupId, number, id]
        );

        // The previous image is deleted only once the new one is saved
        if (newImage && question.image) {
            deleteImageFile(question.image);
        }

        res.json({ success: true, message: req.t('success.questionUpdated') });
    } catch (err) {
        deleteImageFile(newImage);
        if (err.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({ success: false, message: req.t('errors.numberConflict') });
        }
        sendServerError(req, res, err);
    }
});

// Delete a question's image
router.delete('/dashboard/:id/deleteImage', isAuthenticated, async (req, res) => {
    const id = parseId(req.params.id);

    try {
        const question = id && await findOwnQuestion(req.user.id, id);
        if (!question) {
            return res.status(404).json({ success: false, message: req.t('errors.questionNotFound') });
        }
        if (!question.image) {
            return res.status(400).json({ success: false, message: req.t('errors.noImage') });
        }

        await pool.query('UPDATE questions SET image = NULL WHERE id = ?', [id]);
        deleteImageFile(question.image);
        res.json({ success: true, message: req.t('success.imageDeleted') });
    } catch (err) {
        sendServerError(req, res, err);
    }
});

// Delete a question
router.delete('/dashboard/:id', isAuthenticated, async (req, res) => {
    const id = parseId(req.params.id);

    try {
        const question = id && await findOwnQuestion(req.user.id, id);
        if (!question) {
            return res.status(404).json({ success: false, message: req.t('errors.questionNotFound') });
        }

        await pool.query('DELETE FROM questions WHERE id = ?', [id]);
        deleteImageFile(question.image);
        res.json({ success: true, message: req.t('success.questionDeleted') });
    } catch (err) {
        sendServerError(req, res, err);
    }
});

module.exports = router;
