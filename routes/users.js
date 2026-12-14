// SPDX-FileCopyrightText: 2026 jbulies
// SPDX-License-Identifier: AGPL-3.0-or-later

// User management (administrators only)
const express = require('express');
const bcrypt = require('bcrypt');
const pool = require('../config/db_config');
const { isAuthenticated, isAdmin } = require('../lib/auth');
const { parseFormWithoutFiles, deleteImageFile } = require('../lib/uploads');
const { cleanText, parseId, sendServerError } = require('../lib/utils');
const { createGame } = require('../lib/game');

const router = express.Router();
const SALT_ROUNDS = 10;

router.get('/users', isAuthenticated, async (req, res) => {
    if (!req.user.isAdmin) {
        return res.redirect('/');
    }
    try {
        const [users] = await pool.query(
            'SELECT id, username, first_name, last_name, is_admin FROM users ORDER BY id'
        );
        res.render('users', { users, currentUserId: req.user.id });
    } catch (err) {
        sendServerError(req, res, err);
    }
});

// Validates a user's data. Returns an error message or null.
function validateUser({ firstName, lastName, username }, t) {
    if (!firstName || !lastName || !username) {
        return t('errors.userRequired');
    }
    if ([firstName, lastName, username].some(value => value.length > 255)) {
        return t('errors.fieldLength');
    }
    return null;
}

// Is there another user with that username? (case-insensitive, like the unique index)
async function usernameTaken(username, excludeId = 0) {
    const [rows] = await pool.query('SELECT id FROM users WHERE username = ? AND id <> ?', [username, excludeId]);
    return rows.length > 0;
}

// Add a new user
router.post('/users', isAuthenticated, isAdmin, parseFormWithoutFiles, async (req, res) => {
    const data = {
        firstName: cleanText(req.body.first_name),
        lastName: cleanText(req.body.last_name),
        username: cleanText(req.body.username),
    };
    const password = typeof req.body.password === 'string' ? req.body.password : '';
    const isAdminUser = req.body.isAdmin === '1' ? 1 : 0;

    const error = validateUser(data, req.t) || (!password ? req.t('errors.passwordRequired') : null);
    if (error) {
        return res.status(400).json({ success: false, message: error });
    }

    try {
        if (await usernameTaken(data.username)) {
            return res.status(400).json({ success: false, message: req.t('errors.usernameTaken') });
        }

        const hashedPassword = await bcrypt.hash(password, SALT_ROUNDS);
        const [result] = await pool.query(
            'INSERT INTO users (first_name, last_name, username, password, is_admin) VALUES (?, ?, ?, ?, ?)',
            [data.firstName, data.lastName, data.username, hashedPassword, isAdminUser]
        );
        // Each user starts with a by-level game with 3 teams (named in the administrator's language)
        await createGame(pool, result.insertId, req.t, { name: req.t('defaults.gameName') });
        res.json({ success: true, message: req.t('success.userAdded') });
    } catch (err) {
        if (err.code === 'ER_DUP_ENTRY') {
            return res.status(400).json({ success: false, message: req.t('errors.usernameTaken') });
        }
        sendServerError(req, res, err);
    }
});

// Update an existing user
router.put('/users/:id', isAuthenticated, isAdmin, async (req, res) => {
    const id = parseId(req.params.id);
    const data = {
        firstName: cleanText(req.body.editFirstName),
        lastName: cleanText(req.body.editLastName),
        username: cleanText(req.body.editUser),
    };
    const newPassword = typeof req.body.editPassword === 'string' ? req.body.editPassword : '';
    const isAdminUser = Number(req.body.editIsAdmin) === 1 ? 1 : 0;

    if (!id) {
        return res.status(404).json({ success: false, message: req.t('errors.userNotFound') });
    }
    // Administrators cannot remove their own role (so there is always an administrator)
    if (id === req.user.id && isAdminUser !== 1) {
        return res.status(400).json({ success: false, message: req.t('errors.ownAdmin') });
    }
    const error = validateUser(data, req.t);
    if (error) {
        return res.status(400).json({ success: false, message: error });
    }

    try {
        const [[user]] = await pool.query('SELECT id FROM users WHERE id = ?', [id]);
        if (!user) {
            return res.status(404).json({ success: false, message: req.t('errors.userNotFound') });
        }
        if (await usernameTaken(data.username, id)) {
            return res.status(400).json({ success: false, message: req.t('errors.usernameTakenOther') });
        }

        const fields = ['first_name = ?', 'last_name = ?', 'username = ?', 'is_admin = ?'];
        const values = [data.firstName, data.lastName, data.username, isAdminUser];
        // The password only changes when a new one is typed
        if (newPassword) {
            fields.push('password = ?');
            values.push(await bcrypt.hash(newPassword, SALT_ROUNDS));
        }

        await pool.query(`UPDATE users SET ${fields.join(', ')} WHERE id = ?`, [...values, id]);
        res.json({ success: true, message: req.t('success.userUpdated') });
    } catch (err) {
        if (err.code === 'ER_DUP_ENTRY') {
            return res.status(400).json({ success: false, message: req.t('errors.usernameTakenOther') });
        }
        sendServerError(req, res, err);
    }
});

// Delete a user with their games, questions and images
router.delete('/users/:id', isAuthenticated, isAdmin, async (req, res) => {
    const id = parseId(req.params.id);

    if (id === req.user.id) {
        return res.status(400).json({ success: false, message: req.t('errors.deleteSelf') });
    }

    try {
        const [[user]] = await pool.query('SELECT id FROM users WHERE id = ?', [id]);
        if (!user) {
            return res.status(404).json({ success: false, message: req.t('errors.userNotFound') });
        }

        const [images] = await pool.query(
            `SELECT q.image FROM questions q JOIN games g ON g.id = q.game_id
             WHERE g.user_id = ? AND q.image IS NOT NULL`,
            [id]
        );

        // Explicit deletion in order, without relying on ON DELETE CASCADE
        await pool.query('DELETE q FROM questions q JOIN games g ON g.id = q.game_id WHERE g.user_id = ?', [id]);
        await pool.query('DELETE t FROM game_teams t JOIN games g ON g.id = t.game_id WHERE g.user_id = ?', [id]);
        await pool.query('DELETE FROM games WHERE user_id = ?', [id]);
        await pool.query('DELETE FROM users WHERE id = ?', [id]);
        images.forEach(row => deleteImageFile(row.image));

        res.json({ success: true, message: req.t('success.userDeleted') });
    } catch (err) {
        sendServerError(req, res, err);
    }
});

module.exports = router;
