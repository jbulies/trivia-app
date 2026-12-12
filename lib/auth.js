// SPDX-FileCopyrightText: 2026 jbulies
// SPDX-License-Identifier: AGPL-3.0-or-later

// Control de acceso a las rutas
const pool = require('../config/db_config');
const { SESSION_COOKIE } = require('./session');
const { sendServerError } = require('./utils');

// Comprueba la sesión y carga el usuario. Si el usuario ya no existe, cierra la sesión.
const isAuthenticated = async (req, res, next) => {
    try {
        if (req.session && req.session.authenticated) {
            const [[user]] = await pool.query('SELECT id, is_admin FROM users WHERE id = ?', [req.session.user_id]);
            if (user) {
                req.user = { id: user.id, isAdmin: user.is_admin === 1 };
                return next();
            }
        }
    } catch (err) {
        return sendServerError(req, res, err);
    }

    // Las peticiones que modifican datos se hacen desde JavaScript: responder con JSON
    if (req.method !== 'GET') {
        return res.status(401).json({ success: false, message: 'Tu sesión ha expirado. Inicia sesión de nuevo.' });
    }
    req.session.destroy(() => {
        res.clearCookie(SESSION_COOKIE);
        res.redirect('/login');
    });
};

const isAdmin = (req, res, next) => {
    if (req.user && req.user.isAdmin) {
        return next();
    }
    return res.status(403).json({ success: false, message: 'Acceso denegado.' });
};

module.exports = { isAuthenticated, isAdmin };
