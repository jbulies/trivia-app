// SPDX-FileCopyrightText: 2026 jbulies
// SPDX-License-Identifier: AGPL-3.0-or-later

// Help page: how the game works, in the user's language
const express = require('express');
const { isAuthenticated } = require('../lib/auth');

const router = express.Router();

router.get('/help', isAuthenticated, (req, res) => {
    res.render('help', { isAdmin: req.user.isAdmin, sections: req.t('help.sections') });
});

module.exports = router;
