// SPDX-FileCopyrightText: 2026 jbulies
// SPDX-License-Identifier: AGPL-3.0-or-later

require('dotenv').config();
const express = require('express');
const path = require('path');
const { sessionMiddleware } = require('./lib/session');
const { sendServerError } = require('./lib/utils');

const app = express();
const port = process.env.PORT || 3000;

// ===============================
// CONFIGURACIÓN GENERAL
// ===============================

// La aplicación se ejecuta detrás del proxy del servidor web (LiteSpeed/Apache),
// así Express sabe si la petición original llegó por HTTPS
app.set('trust proxy', 1);
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.disable('x-powered-by');

// Cabeceras de seguridad básicas
app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff'); // No interpretar archivos con otro tipo
    res.setHeader('X-Frame-Options', 'DENY'); // No permitir que la app se cargue dentro de otra web
    res.setHeader('Referrer-Policy', 'same-origin');
    next();
});
app.use('/tinymce', express.static(path.join(__dirname, 'node_modules', 'tinymce')));
app.use(express.static(path.join(__dirname, 'assets')));
app.use(express.urlencoded({ extended: false }));
app.use(express.json());
app.use(sessionMiddleware);

// ===============================
// RUTAS
// ===============================

app.use(require('./routes/auth'));      // Inicio y cierre de sesión
app.use(require('./routes/game'));      // Tablero y partida
app.use(require('./routes/games'));     // Gestión de juegos y elección del juego
app.use(require('./routes/questions')); // Gestión de preguntas
app.use(require('./routes/users'));     // Gestión de usuarios

// ===============================
// ERRORES NO CONTROLADOS
// ===============================
app.use((err, req, res, next) => {
    if (err.type === 'entity.parse.failed') {
        return res.status(400).json({ success: false, message: 'Petición no válida.' });
    }
    if (err.type === 'entity.too.large') {
        return res.status(413).json({ success: false, message: 'El contenido es demasiado grande.' });
    }
    sendServerError(req, res, err);
});

app.listen(port, () => {
    console.log(`Servidor en ejecución en http://localhost:${port}`);
});
