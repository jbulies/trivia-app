// SPDX-FileCopyrightText: 2026 jbulies
// SPDX-License-Identifier: AGPL-3.0-or-later

// Access control for the routes
const pool = require('../config/db_config');
const { SESSION_COOKIE } = require('./session');
const { sendServerError } = require('./utils');

// Checks the session and loads the user. If the user no longer exists, the session is closed.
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

    // Requests that change data come from JavaScript: answer with JSON
    if (req.method !== 'GET') {
        return res.status(401).json({ success: false, message: req.t('errors.sessionExpired') });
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
    return res.status(403).json({ success: false, message: req.t('errors.accessDenied') });
};

module.exports = { isAuthenticated, isAdmin };
