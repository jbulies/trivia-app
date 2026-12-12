// SPDX-FileCopyrightText: 2026 jbulies
// SPDX-License-Identifier: AGPL-3.0-or-later

// Inicio y cierre de sesión
const express = require('express');
const bcrypt = require('bcrypt');
const pool = require('../config/db_config');
const { SESSION_COOKIE, saveSession } = require('../lib/session');
const { cleanText, sendServerError } = require('../lib/utils');

const router = express.Router();

// Límite de intentos de inicio de sesión fallidos por dirección IP
const LOGIN_MAX_ATTEMPTS = 10;
const LOGIN_WINDOW_MS = 15 * 60 * 1000; // 15 minutos
const failedLogins = new Map();

function isLoginBlocked(ip) {
    const entry = failedLogins.get(ip);
    if (!entry) return false;
    if (Date.now() - entry.firstAttempt > LOGIN_WINDOW_MS) {
        failedLogins.delete(ip);
        return false;
    }
    return entry.count >= LOGIN_MAX_ATTEMPTS;
}

function registerFailedLogin(ip) {
    const entry = failedLogins.get(ip);
    if (!entry || Date.now() - entry.firstAttempt > LOGIN_WINDOW_MS) {
        failedLogins.set(ip, { count: 1, firstAttempt: Date.now() });
    } else {
        entry.count++;
    }
}

// Limpia periódicamente los registros caducados
setInterval(() => {
    const now = Date.now();
    for (const [ip, entry] of failedLogins) {
        if (now - entry.firstAttempt > LOGIN_WINDOW_MS) failedLogins.delete(ip);
    }
}, LOGIN_WINDOW_MS).unref();

router.get('/login', (req, res) => {
    if (req.session.authenticated) {
        return res.redirect('/'); // Evita que usuarios autenticados vean el login
    }
    res.render('login', { error: req.query.error });
});

router.post('/login', async (req, res) => {
    const username = cleanText(req.body.username);
    const password = typeof req.body.password === 'string' ? req.body.password : '';

    if (isLoginBlocked(req.ip)) {
        return res.redirect('/login?error=blocked');
    }
    if (!username || !password) {
        return res.redirect('/login?error=invalid');
    }

    try {
        // Usuario con distinción de mayúsculas y minúsculas
        const [[user]] = await pool.query('SELECT id, password FROM users WHERE BINARY username = ?', [username]);
        const isPasswordValid = user ? await bcrypt.compare(password, user.password) : false;

        if (!isPasswordValid) {
            registerFailedLogin(req.ip);
            return res.redirect('/login?error=invalid');
        }

        failedLogins.delete(req.ip);

        // Nueva sesión para evitar reutilizar un identificador anterior
        req.session.regenerate(async (err) => {
            if (err) return sendServerError(req, res, err);
            req.session.authenticated = true;
            req.session.user_id = user.id;
            try {
                await saveSession(req);
                res.redirect('/');
            } catch (saveErr) {
                sendServerError(req, res, saveErr);
            }
        });
    } catch (err) {
        sendServerError(req, res, err);
    }
});

router.post('/logout', (req, res) => {
    req.session.destroy((err) => {
        if (err) {
            return res.status(500).json({ success: false, message: 'Error al cerrar sesión.' });
        }
        res.clearCookie(SESSION_COOKIE);
        res.redirect('/login');
    });
});

module.exports = router;
