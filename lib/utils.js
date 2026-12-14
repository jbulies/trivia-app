// SPDX-FileCopyrightText: 2026 jbulies
// SPDX-License-Identifier: AGPL-3.0-or-later

// General helpers shared by the routes

// Text received from a form, without surrounding spaces
const cleanText = (value) => (typeof value === 'string' ? value.trim() : '');

// Checks that TinyMCE HTML content has some text or an image
function hasContent(html) {
    if (typeof html !== 'string') return false;
    if (/<img\b/i.test(html)) return true;
    return html.replace(/<[^>]*>/g, '').replace(/&nbsp;/gi, ' ').trim() !== '';
}

// Turns a URL parameter into a positive integer id (or null)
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

// Error response suited to the kind of request (page or JavaScript)
function sendServerError(req, res, err) {
    console.error(err);
    if (res.headersSent) return;
    const message = req.t ? req.t('errors.server') : 'Internal server error.';
    if (req.method === 'GET' && !req.xhr && req.accepts(['html', 'json']) === 'html') {
        return res.status(500).send(message);
    }
    return res.status(500).json({ success: false, message });
}

module.exports = { cleanText, hasContent, parseId, shuffleArray, sendServerError };
