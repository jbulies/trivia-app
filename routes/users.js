// SPDX-FileCopyrightText: 2026 jbulies
// SPDX-License-Identifier: AGPL-3.0-or-later

// Gestión de usuarios (solo administradores)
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

// Valida los datos de un usuario. Devuelve un mensaje de error o null.
function validateUser({ firstName, lastName, username }) {
    if (!firstName || !lastName || !username) {
        return 'Nombre, apellidos y usuario son obligatorios.';
    }
    if ([firstName, lastName, username].some(value => value.length > 255)) {
        return 'Los campos no pueden superar los 255 caracteres.';
    }
    return null;
}

// ¿Existe otro usuario con ese nombre? (sin distinguir mayúsculas, como el índice único)
async function usernameTaken(username, excludeId = 0) {
    const [rows] = await pool.query('SELECT id FROM users WHERE username = ? AND id <> ?', [username, excludeId]);
    return rows.length > 0;
}

// Agregar nuevo usuario
router.post('/users', isAuthenticated, isAdmin, parseFormWithoutFiles, async (req, res) => {
    const data = {
        firstName: cleanText(req.body.first_name),
        lastName: cleanText(req.body.last_name),
        username: cleanText(req.body.username),
    };
    const password = typeof req.body.password === 'string' ? req.body.password : '';
    const isAdminUser = req.body.isAdmin === '1' ? 1 : 0;

    const error = validateUser(data) || (!password ? 'La contraseña es obligatoria.' : null);
    if (error) {
        return res.status(400).json({ success: false, message: error });
    }

    try {
        if (await usernameTaken(data.username)) {
            return res.status(400).json({ success: false, message: 'El nombre de usuario ya está en uso.' });
        }

        const hashedPassword = await bcrypt.hash(password, SALT_ROUNDS);
        const [result] = await pool.query(
            'INSERT INTO users (first_name, last_name, username, password, is_admin) VALUES (?, ?, ?, ?, ?)',
            [data.firstName, data.lastName, data.username, hashedPassword, isAdminUser]
        );
        // Cada usuario empieza con un juego por niveles de 3 equipos
        await createGame(pool, result.insertId, { name: 'Mi juego' });
        res.json({ success: true, message: 'Usuario agregado con éxito.' });
    } catch (err) {
        if (err.code === 'ER_DUP_ENTRY') {
            return res.status(400).json({ success: false, message: 'El nombre de usuario ya está en uso.' });
        }
        sendServerError(req, res, err);
    }
});

// Actualizar usuario existente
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
        return res.status(404).json({ success: false, message: 'Usuario no encontrado.' });
    }
    // Un administrador no puede quitarse a sí mismo el rol (evita quedarse sin administradores)
    if (id === req.user.id && isAdminUser !== 1) {
        return res.status(400).json({ success: false, message: 'No puedes quitarte a ti mismo el rol de administrador.' });
    }
    const error = validateUser(data);
    if (error) {
        return res.status(400).json({ success: false, message: error });
    }

    try {
        const [[user]] = await pool.query('SELECT id FROM users WHERE id = ?', [id]);
        if (!user) {
            return res.status(404).json({ success: false, message: 'Usuario no encontrado.' });
        }
        if (await usernameTaken(data.username, id)) {
            return res.status(400).json({ success: false, message: 'El nombre de usuario ya está en uso por otro usuario.' });
        }

        const fields = ['first_name = ?', 'last_name = ?', 'username = ?', 'is_admin = ?'];
        const values = [data.firstName, data.lastName, data.username, isAdminUser];
        // La contraseña solo cambia si se escribe una nueva
        if (newPassword) {
            fields.push('password = ?');
            values.push(await bcrypt.hash(newPassword, SALT_ROUNDS));
        }

        await pool.query(`UPDATE users SET ${fields.join(', ')} WHERE id = ?`, [...values, id]);
        res.json({ success: true, message: 'Usuario actualizado con éxito.' });
    } catch (err) {
        if (err.code === 'ER_DUP_ENTRY') {
            return res.status(400).json({ success: false, message: 'El nombre de usuario ya está en uso por otro usuario.' });
        }
        sendServerError(req, res, err);
    }
});

// Eliminar usuario junto con sus juegos, preguntas e imágenes
router.delete('/users/:id', isAuthenticated, isAdmin, async (req, res) => {
    const id = parseId(req.params.id);

    if (id === req.user.id) {
        return res.status(400).json({ success: false, message: 'No puedes eliminar tu propia cuenta.' });
    }

    try {
        const [[user]] = await pool.query('SELECT id FROM users WHERE id = ?', [id]);
        if (!user) {
            return res.status(404).json({ success: false, message: 'Usuario no encontrado.' });
        }

        const [images] = await pool.query(
            `SELECT q.image FROM questions q JOIN games g ON g.id = q.game_id
             WHERE g.user_id = ? AND q.image IS NOT NULL`,
            [id]
        );

        // Borrado explícito en orden, sin depender de ON DELETE CASCADE
        await pool.query('DELETE q FROM questions q JOIN games g ON g.id = q.game_id WHERE g.user_id = ?', [id]);
        await pool.query('DELETE t FROM game_teams t JOIN games g ON g.id = t.game_id WHERE g.user_id = ?', [id]);
        await pool.query('DELETE FROM games WHERE user_id = ?', [id]);
        await pool.query('DELETE FROM users WHERE id = ?', [id]);
        images.forEach(row => deleteImageFile(row.image));

        res.json({ success: true, message: 'Usuario, juegos y preguntas eliminados con éxito.' });
    } catch (err) {
        sendServerError(req, res, err);
    }
});

module.exports = router;
