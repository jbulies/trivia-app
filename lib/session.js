// SPDX-FileCopyrightText: 2026 jbulies
// SPDX-License-Identifier: AGPL-3.0-or-later

// Sesiones guardadas en MySQL
const crypto = require('crypto');
const session = require('express-session');
const sessionStore = require('../config/mysqlSessionStore');

const SESSION_COOKIE = 'trivia_app';

// Secreto para firmar las sesiones. Sin SESSION_SECRET se genera uno aleatorio
// (seguro, pero las sesiones abiertas se pierden al reiniciar la aplicación)
let sessionSecret = process.env.SESSION_SECRET;
if (!sessionSecret) {
    console.warn('ADVERTENCIA: SESSION_SECRET no está definido en .env; se usará un secreto temporal.');
    sessionSecret = crypto.randomBytes(32).toString('hex');
}

const sessionMiddleware = session({
    name: SESSION_COOKIE,
    secret: sessionSecret,
    store: sessionStore,
    resave: false,
    saveUninitialized: false,
    cookie: {
        maxAge: 1000 * 60 * 60 * 24, // 1 día
        httpOnly: true, // La cookie no es accesible desde JavaScript
        sameSite: 'lax', // No se envía en peticiones POST desde otros sitios
        secure: 'auto' // Solo por HTTPS cuando la petición llega por HTTPS
    }
});

// Guarda la sesión y devuelve una promesa
const saveSession = (req) => new Promise((resolve, reject) => {
    req.session.save(err => (err ? reject(err) : resolve()));
});

module.exports = { SESSION_COOKIE, sessionMiddleware, saveSession };
