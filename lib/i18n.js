// SPDX-FileCopyrightText: 2026 jbulies
// SPDX-License-Identifier: AGPL-3.0-or-later

// Interface languages: English, Spanish and Portuguese.
//
// The language comes from the "lang" cookie (set by the language selector) or, without it,
// from the browser's Accept-Language header. English is used when neither matches.
// Texts live in locales/<code>.json. A text can have placeholders ({name}) and, when it
// depends on a number, plural forms ({ "one": "...", "other": "..." }) chosen with the
// "count" parameter and Intl.PluralRules.

const DICTIONARIES = {
    en: require('../locales/en.json'),
    es: require('../locales/es.json'),
    pt: require('../locales/pt.json'),
};
const LANGUAGES = [
    { code: 'en', name: 'English' },
    { code: 'es', name: 'Español' },
    { code: 'pt', name: 'Português' },
];
const DEFAULT_LANG = 'en';
const LANG_COOKIE = 'lang';
const isSupported = (code) => typeof code === 'string' && Object.hasOwn(DICTIONARIES, code);

function lookup(dictionary, key) {
    return key.split('.').reduce((value, part) => (value && typeof value === 'object' ? value[part] : undefined), dictionary);
}

const pluralRules = {};
const ordinalRules = {};
function pluralForm(lang, count, ordinal) {
    const cache = ordinal ? ordinalRules : pluralRules;
    cache[lang] = cache[lang] || new Intl.PluralRules(lang, ordinal ? { type: 'ordinal' } : undefined);
    return cache[lang].select(count);
}

// Text for a key in a language, with its placeholders filled in.
// Missing keys fall back to English and, as a last resort, to the key itself.
function translate(lang, key, params = {}) {
    let value = lookup(DICTIONARIES[lang], key);
    if (value === undefined) value = lookup(DICTIONARIES[DEFAULT_LANG], key);
    if (value === undefined) return key;
    if (value && typeof value === 'object' && !Array.isArray(value) && typeof params.count === 'number') {
        value = value[pluralForm(lang, params.count, params.ordinal)] ?? value.other;
    }
    if (typeof value !== 'string') return value;
    return value.replace(/\{(\w+)\}/g, (match, name) => (params[name] !== undefined ? String(params[name]) : match));
}

// "A, B and C" (type 'conjunction') or "A, B or C" (type 'disjunction') in the language
function joinList(lang, items, type = 'conjunction') {
    return new Intl.ListFormat(lang, { style: 'long', type }).format(items.map(String));
}

// Translator bound to a language: t(key, params), plus t.lang and t.list(items, type)
function translator(lang) {
    const t = (key, params) => translate(lang, key, params);
    t.lang = lang;
    t.list = (items, type) => joinList(lang, items, type);
    return t;
}

function readCookie(req, name) {
    const header = req.headers.cookie || '';
    for (const part of header.split(';')) {
        const [rawName, ...rest] = part.trim().split('=');
        if (rawName === name) {
            try { return decodeURIComponent(rest.join('=')); } catch { return null; }
        }
    }
    return null;
}

// Best supported language in an Accept-Language header ("pt-BR,pt;q=0.9,en;q=0.8"), or null
function fromAcceptLanguage(header) {
    if (!header) return null;
    const ranked = header.split(',')
        .map((item, index) => {
            const [tag, ...options] = item.trim().split(';');
            const q = options.map(option => option.trim()).find(option => option.startsWith('q='));
            return { code: tag.trim().toLowerCase().split('-')[0], q: q ? Number(q.slice(2)) : 1, index };
        })
        .filter(item => item.code && item.q > 0)
        .sort((a, b) => b.q - a.q || a.index - b.index);
    const match = ranked.find(item => isSupported(item.code));
    return match ? match.code : null;
}

function detectLanguage(req) {
    const chosen = readCookie(req, LANG_COOKIE);
    if (isSupported(chosen)) return chosen;
    return fromAcceptLanguage(req.headers['accept-language']) || DEFAULT_LANG;
}

// Texts that assets/js/script.js needs, as a JSON string that is safe inside <script>
const clientCache = {};
function clientStrings(lang) {
    if (!clientCache[lang]) {
        clientCache[lang] = JSON.stringify({ lang, strings: DICTIONARIES[lang].client })
            .replace(/</g, '\\u003c')
            .replace(/\u2028/g, '\\u2028')
            .replace(/\u2029/g, '\\u2029');
    }
    return clientCache[lang];
}

// Default team name for a color ("Yellow Team") in every language, so the games page can tell
// whether a team still has its default name in any of them
function defaultTeamNames() {
    const names = {};
    for (const dictionary of Object.values(DICTIONARIES)) {
        for (const [color, name] of Object.entries(dictionary.teamNames)) {
            (names[color] = names[color] || []).push(name);
        }
    }
    return names;
}

// Adds req.lang and req.t, and the same for the views (lang, t, languages, i18nClient)
function i18nMiddleware(req, res, next) {
    const lang = detectLanguage(req);
    req.lang = lang;
    req.t = translator(lang);
    res.locals.lang = lang;
    res.locals.t = req.t;
    res.locals.languages = LANGUAGES;
    res.locals.i18nClient = clientStrings(lang);
    res.setHeader('Content-Language', lang);
    res.vary('Accept-Language');
    next();
}

// GET /lang/:code: remembers the chosen language for a year and goes back to the same page
function setLanguage(req, res) {
    const { code } = req.params;
    if (isSupported(code)) {
        res.cookie(LANG_COOKIE, code, { maxAge: 365 * 24 * 60 * 60 * 1000, sameSite: 'lax', httpOnly: true, secure: req.secure });
    }
    // Only back to a page of this application
    let back = '/';
    try {
        const referer = new URL(req.get('referer') || '', `${req.protocol}://${req.get('host')}`);
        if (referer.host === req.get('host') && !referer.pathname.startsWith('/lang/')) back = referer.pathname + referer.search;
    } catch { /* invalid Referer: go to the board */ }
    res.redirect(back);
}

module.exports = { LANGUAGES, DEFAULT_LANG, translate, translator, joinList, detectLanguage, defaultTeamNames, i18nMiddleware, setLanguage };
