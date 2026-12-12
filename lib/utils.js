// SPDX-FileCopyrightText: 2026 jbulies
// SPDX-License-Identifier: AGPL-3.0-or-later

// Utilidades generales compartidas por las rutas

// Texto recibido de un formulario, sin espacios sobrantes
const cleanText = (value) => (typeof value === 'string' ? value.trim() : '');

// Comprueba que un contenido HTML de TinyMCE tenga texto o una imagen
function hasContent(html) {
    if (typeof html !== 'string') return false;
    if (/<img\b/i.test(html)) return true;
    return html.replace(/<[^>]*>/g, '').replace(/&nbsp;/gi, ' ').trim() !== '';
}

// Convierte un parámetro de la URL en un id entero positivo (o null)
function parseId(value) {
    const id = Number(value);
    return Number.isInteger(id) && id > 0 ? id : null;
}

function shuffleArray(array) {
    for (let i = array.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [array[i], array[j]] = [array[j], array[i]];
    }
    return array;
}

// Respuesta de error según el tipo de petición (página o JavaScript)
function sendServerError(req, res, err) {
    console.error(err);
    if (res.headersSent) return;
    if (req.method === 'GET' && !req.xhr && req.accepts(['html', 'json']) === 'html') {
        return res.status(500).send('Error interno del servidor.');
    }
    return res.status(500).json({ success: false, message: 'Error interno del servidor.' });
}

module.exports = { cleanText, hasContent, parseId, shuffleArray, sendServerError };
