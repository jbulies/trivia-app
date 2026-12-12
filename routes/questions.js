// SPDX-FileCopyrightText: 2026 jbulies
// SPDX-License-Identifier: AGPL-3.0-or-later

// Gestión de preguntas (dashboard)
const express = require('express');
const pool = require('../config/db_config');
const { isAuthenticated } = require('../lib/auth');
const { uploadImage, deleteImageFile } = require('../lib/uploads');
const { hasContent, parseId, shuffleArray, sendServerError } = require('../lib/utils');
const { MODES, isBankMode, getGame, getDefaultGame, listGames, isValidGroup, findFreeNumber, placeQuestions } = require('../lib/game');

const router = express.Router();

// Pregunta de un juego del usuario, o undefined
async function findOwnQuestion(userId, questionId) {
    const [[question]] = await pool.query(
        `SELECT q.id, q.game_id, q.group_id, q.number, q.image
         FROM questions q JOIN games g ON g.id = q.game_id
         WHERE q.id = ? AND g.user_id = ?`,
        [questionId, userId]
    );
    return question;
}

// Mensaje cuando un grupo ya no admite más preguntas
const groupFullMessage = (game, groupId) => (isBankMode(game.mode)
    ? 'El banco de preguntas está completo.'
    : `El grupo de ${game.teams[groupId - 1].name} está completo.`);

// Preguntas de un juego: el indicado en ?juego=, el de la partida en curso o el primero
router.get('/dashboard', isAuthenticated, async (req, res) => {
    try {
        const requestedId = parseId(req.query.juego);
        const currentId = req.session.game && req.session.game.gameId;
        const game = (requestedId && await getGame(pool, req.user.id, requestedId))
            || (currentId && await getGame(pool, req.user.id, currentId))
            || await getDefaultGame(pool, req.user.id);
        const games = await listGames(pool, req.user.id);
        const [rows] = await pool.query(
            'SELECT id, number, question, answer, image, group_id FROM questions WHERE game_id = ? ORDER BY group_id, number',
            [game.id]
        );
        // Número con el que aparece en el tablero: consecutivo en el mismo orden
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

// Agregar nueva pregunta al juego indicado
router.post('/dashboard', isAuthenticated, uploadImage('image'), async (req, res) => {
    const image = req.file ? req.file.filename : null;
    const { question, answer } = req.body;
    const gameId = parseId(req.body.game_id);

    const fail = (status, message) => {
        deleteImageFile(image);
        return res.status(status).json({ success: false, message });
    };

    if (!hasContent(question) || !hasContent(answer)) {
        return fail(400, 'La pregunta y la respuesta no pueden estar vacías.');
    }

    try {
        const game = gameId && await getGame(pool, req.user.id, gameId);
        if (!game) return fail(404, 'Juego no encontrado.');

        // En el banco común todas las preguntas van al grupo 1
        const groupId = isBankMode(game.mode) ? 1 : Number(req.body.group_id);
        if (!isValidGroup(game, groupId)) return fail(400, 'Elige un equipo válido.');

        const number = await findFreeNumber(pool, game, groupId);
        if (number === null) {
            return fail(400, groupFullMessage(game, groupId));
        }

        await pool.query(
            'INSERT INTO questions (game_id, group_id, number, question, image, answer) VALUES (?, ?, ?, ?, ?, ?)',
            [game.id, groupId, number, question, image, answer]
        );
        res.json({ success: true, message: 'Pregunta agregada con éxito.' });
    } catch (err) {
        deleteImageFile(image);
        if (err.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({ success: false, message: 'No se pudo asignar un número a la pregunta. Inténtalo de nuevo.' });
        }
        sendServerError(req, res, err);
    }
});

// Reordenar aleatoriamente las preguntas de un juego dentro de cada grupo
router.post('/reorder-questions', isAuthenticated, async (req, res) => {
    const gameId = parseId(req.body.game_id);
    let connection;
    try {
        const game = gameId && await getGame(pool, req.user.id, gameId);
        if (!game) {
            return res.status(404).json({ success: false, message: 'Juego no encontrado.' });
        }

        const [questions] = await pool.query(
            'SELECT id, group_id FROM questions WHERE game_id = ? ORDER BY group_id, id',
            [game.id]
        );
        if (!questions.length) {
            return res.json({ success: false, message: 'No hay preguntas para reordenar.' });
        }

        // Nueva posición de cada pregunta dentro de su grupo
        const byGroup = new Map();
        questions.forEach(question => {
            if (!byGroup.has(question.group_id)) byGroup.set(question.group_id, []);
            byGroup.get(question.group_id).push(question.id);
        });
        const placements = new Map();
        for (const [group, ids] of byGroup) {
            shuffleArray(ids).forEach((id, index) => placements.set(id, { group, number: index + 1 }));
        }

        // Todo en una transacción: si algo falla, las preguntas quedan como estaban
        connection = await pool.getConnection();
        await connection.beginTransaction();
        await placeQuestions(connection, game.id, placements);
        await connection.commit();
        res.json({ success: true, message: 'Preguntas reordenadas correctamente.' });
    } catch (err) {
        if (connection) await connection.rollback().catch(() => {});
        sendServerError(req, res, err);
    } finally {
        if (connection) connection.release();
    }
});

// Actualizar pregunta existente
router.put('/dashboard/:id', isAuthenticated, uploadImage('editImage'), async (req, res) => {
    const id = parseId(req.params.id);
    const newImage = req.file ? req.file.filename : null;
    const { editQuestion, editAnswer } = req.body;

    const fail = (status, message) => {
        deleteImageFile(newImage);
        return res.status(status).json({ success: false, message });
    };

    if (!id) return fail(404, 'Pregunta no encontrada.');
    if (!hasContent(editQuestion) || !hasContent(editAnswer)) {
        return fail(400, 'La pregunta y la respuesta no pueden estar vacías.');
    }

    try {
        const question = await findOwnQuestion(req.user.id, id);
        if (!question) return fail(404, 'Pregunta no encontrada.');
        const game = await getGame(pool, req.user.id, question.game_id);

        const groupId = isBankMode(game.mode) ? 1 : Number(req.body.editGroupId);
        if (!isValidGroup(game, groupId)) return fail(400, 'Elige un equipo válido.');

        // Si cambia de grupo, ocupa la primera posición libre del nuevo grupo
        let number = question.number;
        if (groupId !== question.group_id) {
            number = await findFreeNumber(pool, game, groupId);
            if (number === null) {
                return fail(400, groupFullMessage(game, groupId));
            }
        }

        await pool.query(
            'UPDATE questions SET question = ?, answer = ?, image = ?, group_id = ?, number = ? WHERE id = ?',
            [editQuestion, editAnswer, newImage || question.image, groupId, number, id]
        );

        // La imagen anterior se borra solo cuando la nueva ya está guardada
        if (newImage && question.image) {
            deleteImageFile(question.image);
        }

        res.json({ success: true, message: 'Pregunta actualizada con éxito.' });
    } catch (err) {
        deleteImageFile(newImage);
        if (err.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({ success: false, message: 'No se pudo asignar un número a la pregunta. Inténtalo de nuevo.' });
        }
        sendServerError(req, res, err);
    }
});

// Eliminar la imagen de una pregunta
router.delete('/dashboard/:id/deleteImage', isAuthenticated, async (req, res) => {
    const id = parseId(req.params.id);

    try {
        const question = id && await findOwnQuestion(req.user.id, id);
        if (!question) {
            return res.status(404).json({ success: false, message: 'Pregunta no encontrada.' });
        }
        if (!question.image) {
            return res.status(400).json({ success: false, message: 'La pregunta no tiene imagen.' });
        }

        await pool.query('UPDATE questions SET image = NULL WHERE id = ?', [id]);
        deleteImageFile(question.image);
        res.json({ success: true, message: 'Imagen eliminada correctamente.' });
    } catch (err) {
        sendServerError(req, res, err);
    }
});

// Eliminar pregunta
router.delete('/dashboard/:id', isAuthenticated, async (req, res) => {
    const id = parseId(req.params.id);

    try {
        const question = id && await findOwnQuestion(req.user.id, id);
        if (!question) {
            return res.status(404).json({ success: false, message: 'Pregunta no encontrada.' });
        }

        await pool.query('DELETE FROM questions WHERE id = ?', [id]);
        deleteImageFile(question.image);
        res.json({ success: true, message: 'Pregunta eliminada con éxito.' });
    } catch (err) {
        sendServerError(req, res, err);
    }
});

module.exports = router;
