// SPDX-FileCopyrightText: 2026 jbulies
// SPDX-License-Identifier: AGPL-3.0-or-later

// Sessions stored in MySQL
const crypto = require('crypto');
const session = require('express-session');
const sessionStore = require('../config/mysqlSessionStore');

const SESSION_COOKIE = 'trivia_app';

// Secret used to sign the sessions. Without SESSION_SECRET a random one is generated
// (safe, but open sessions are lost when the application restarts)
let sessionSecret = process.env.SESSION_SECRET;
if (!sessionSecret) {
    console.warn('WARNING: SESSION_SECRET is not set in .env; a temporary secret will be used.');
    sessionSecret = crypto.randomBytes(32).toString('hex');
}

const sessionMiddleware = session({
    name: SESSION_COOKIE,
    secret: sessionSecret,
    store: sessionStore,
    resave: false,
    saveUninitialized: false,
    cookie: {
        maxAge: 1000 * 60 * 60 * 24, // 1 day
        httpOnly: true, // The cookie is not available to JavaScript
        sameSite: 'lax', // Not sent with POST requests from other sites
        secure: 'auto' // HTTPS only when the request arrives over HTTPS
    }
});

// Saves the session and returns a promise
const saveSession = (req) => new Promise((resolve, reject) => {
    req.session.save(err => (err ? reject(err) : resolve()));
});

module.exports = { SESSION_COOKIE, sessionMiddleware, saveSession };
