// SPDX-FileCopyrightText: 2026 jbulies
// SPDX-License-Identifier: AGPL-3.0-or-later

require('dotenv').config();
const express = require('express');
const path = require('path');
const { sessionMiddleware } = require('./lib/session');
const { i18nMiddleware, setLanguage } = require('./lib/i18n');
const { sendServerError } = require('./lib/utils');

const app = express();
const port = process.env.PORT || 3000;

// ===============================
// GENERAL SETTINGS
// ===============================

// The application runs behind the web server's proxy (LiteSpeed/Apache),
// so Express can tell whether the original request came over HTTPS
app.set('trust proxy', 1);
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.disable('x-powered-by');

// Basic security headers
app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff'); // Do not guess file types
    res.setHeader('X-Frame-Options', 'DENY'); // Do not allow the app inside another website
    res.setHeader('Referrer-Policy', 'same-origin');
    next();
});
app.use('/tinymce', express.static(path.join(__dirname, 'node_modules', 'tinymce')));
app.use(express.static(path.join(__dirname, 'assets')));
app.use(i18nMiddleware); // Interface language: req.lang and req.t
app.use(express.urlencoded({ extended: false }));
app.use(express.json());
app.use(sessionMiddleware);

// ===============================
// ROUTES
// ===============================

app.get('/lang/:code', setLanguage);         // Language selector
app.use(require('./routes/auth'));      // Sign in and sign out
app.use(require('./routes/game'));      // Board and current match
app.use(require('./routes/games'));     // Game management and choosing the game
app.use(require('./routes/questions')); // Question management
app.use(require('./routes/users'));     // User management
app.use(require('./routes/help'));      // Help page

// ===============================
// UNHANDLED ERRORS
// ===============================
app.use((err, req, res, next) => {
    if (err.type === 'entity.parse.failed') {
        return res.status(400).json({ success: false, message: req.t('errors.invalidRequest') });
    }
    if (err.type === 'entity.too.large') {
        return res.status(413).json({ success: false, message: req.t('errors.tooLarge') });
    }
    sendServerError(req, res, err);
});

app.listen(port, () => {
    console.log(`Server running at http://localhost:${port}`);
});
