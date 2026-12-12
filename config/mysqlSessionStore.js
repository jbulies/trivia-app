// SPDX-FileCopyrightText: 2026 jbulies
// SPDX-License-Identifier: AGPL-3.0-or-later

const session = require('express-session');
const MySQLStore = require('express-mysql-session')(session);
const pool = require('./db_config');

// Almacén de sesiones en la tabla `sessions` de MySQL
const sessionStore = new MySQLStore({
    clearExpired: true, // Elimina automáticamente las sesiones caducadas
    checkExpirationInterval: 15 * 60 * 1000, // Cada 15 minutos
    expiration: 24 * 60 * 60 * 1000, // 1 día
}, pool);

module.exports = sessionStore;
