// SPDX-FileCopyrightText: 2026 jbulies
// SPDX-License-Identifier: AGPL-3.0-or-later

const session = require('express-session');
const MySQLStore = require('express-mysql-session')(session);
const pool = require('./db_config');

// Session store in the MySQL `sessions` table
const sessionStore = new MySQLStore({
    clearExpired: true, // Delete expired sessions automatically
    checkExpirationInterval: 15 * 60 * 1000, // Every 15 minutes
    expiration: 24 * 60 * 60 * 1000, // 1 day
}, pool);

module.exports = sessionStore;
