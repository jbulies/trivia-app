// SPDX-FileCopyrightText: 2026 jbulies
// SPDX-License-Identifier: AGPL-3.0-or-later

// Exporting and importing games as JSON files
//
// Format version 2 (English keys), the one exported since 3.1.0:
//
// {
//   "format": "trivia-app/game",             optional on import
//   "version": 2,                            optional on import
//   "name": "Knowledge contest",
//   "mode": "levels",                        "levels", "shared" or "individual" (default "levels")
//   "questionsPerTeam": 12,                  optional: if missing, enough for all the questions
//   "maxQuestions": 36,                      individual mode only, instead of questionsPerTeam
//   "secondsPerQuestion": 60,                optional: 60 if missing
//   "teams": [
//     { "name": "First year", "color": "yellow",          name and color are optional
//       "questions": [                                     "levels" mode only
//         { "question": "...", "answer": "...", "image": "data:image/png;base64,..." }
//       ] }
//   ],
//   "questions": [ ... ]                     "shared" and "individual" modes: a single bank
// }
//
// Version 1, the original format of the application, is the same with Spanish keys and values
// ("formato": "trivia-app/juego", "nombre", "modo": "niveles" | "banco" | "individual",
// "preguntasPorEquipo", "maxPreguntas", "segundosPorPregunta", "equipos", "preguntas",
// "pregunta", "respuesta", "imagen"). It is still read, so older files keep working.
// Colors can be written in English or Spanish in both versions.
//
// Questions and answers can be plain text (line breaks are kept) or formatted HTML.
// HTML is cleaned on import: only formatting tags are kept.
// The image is optional and goes inside the file as a data URL (JPG, PNG, GIF or WEBP).

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const sanitizeHtml = require('sanitize-html');
const { IMAGES_DIR } = require('./uploads');
const {
    MODES, MIN_TEAMS, MAX_TEAMS, DEFAULT_QUESTIONS_PER_TEAM, MAX_QUESTIONS_PER_TEAM,
    TEAM_COLORS, DEFAULT_COLOR_ORDER, teamNameForColor, getGame,
    DEFAULT_QUESTION_SECONDS, MIN_QUESTION_SECONDS, MAX_QUESTION_SECONDS, isValidQuestionSeconds,
    MAX_INDIVIDUAL_QUESTIONS, DEFAULT_INDIVIDUAL_QUESTIONS,
} = require('./game');

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_ERRORS = 15;

// The two versions of the format: field names, mode names and format identifier
const DIALECTS = {
    en: {
        formatId: 'trivia-app/game',
        version: 2,
        keys: {
            format: 'format', version: 'version', name: 'name', mode: 'mode',
            questionsPerTeam: 'questionsPerTeam', maxQuestions: 'maxQuestions', secondsPerQuestion: 'secondsPerQuestion',
            teams: 'teams', questions: 'questions', color: 'color', question: 'question', answer: 'answer', image: 'image',
        },
        modes: { [MODES.LEVELS]: 'levels', [MODES.SHARED]: 'shared', [MODES.INDIVIDUAL]: 'individual' },
        colors: { amarillo: 'yellow', rojo: 'red', azul: 'blue', morado: 'purple' },
    },
    es: {
        formatId: 'trivia-app/juego',
        version: 1,
        keys: {
            format: 'formato', version: 'version', name: 'nombre', mode: 'modo',
            questionsPerTeam: 'preguntasPorEquipo', maxQuestions: 'maxPreguntas', secondsPerQuestion: 'segundosPorPregunta',
            teams: 'equipos', questions: 'preguntas', color: 'color', question: 'pregunta', answer: 'respuesta', image: 'imagen',
        },
        modes: { [MODES.LEVELS]: 'niveles', [MODES.SHARED]: 'banco', [MODES.INDIVIDUAL]: 'individual' },
        colors: { amarillo: 'amarillo', rojo: 'rojo', azul: 'azul', morado: 'morado' },
    },
};
const EXPORT_DIALECT = DIALECTS.en;
const SPANISH_ONLY_KEYS = ['formato', 'nombre', 'modo', 'preguntasPorEquipo', 'maxPreguntas', 'segundosPorPregunta', 'equipos', 'preguntas'];

// Color written in a file (English or Spanish) -> color key stored in the database
const COLOR_ALIASES = {};
for (const dialect of Object.values(DIALECTS)) {
    for (const [key, name] of Object.entries(dialect.colors)) COLOR_ALIASES[name] = key;
}

// Image types, recognized by their first bytes and not only by what the file claims
const IMAGE_TYPES = {
    'image/jpeg': { extension: '.jpg', test: (b) => b[0] === 0xFF && b[1] === 0xD8 && b[2] === 0xFF },
    'image/png': { extension: '.png', test: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A])) },
    'image/gif': { extension: '.gif', test: (b) => b.subarray(0, 4).toString('latin1') === 'GIF8' },
    'image/webp': { extension: '.webp', test: (b) => b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP' },
};
const EXTENSION_TYPES = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.gif': 'image/gif', '.webp': 'image/webp' };

// Only formatting tags, like the ones the editor produces. No scripts, styles or event handlers.
const SANITIZE_OPTIONS = {
    allowedTags: [
        'p', 'br', 'strong', 'b', 'em', 'i', 'u', 's', 'sub', 'sup', 'span', 'div',
        'ul', 'ol', 'li', 'a', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'pre', 'code', 'hr',
        'img', 'table', 'thead', 'tbody', 'tr', 'th', 'td',
    ],
    allowedAttributes: {
        a: ['href', 'title'],
        img: ['src', 'alt', 'width', 'height'],
        '*': ['style'],
    },
    allowedStyles: {
        '*': { 'text-align': [/^(left|right|center|justify)$/] },
    },
    allowedSchemes: ['http', 'https', 'mailto'],
    allowedSchemesByTag: { img: ['http', 'https'] },
    allowProtocolRelative: false,
};

const looksLikeHtml = (text) => /<\/?[a-z][a-z0-9]*(\s[^<>]*)?\/?>/i.test(text);

const escapeHtml = (text) => text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

// Plain text to HTML: each block separated by a blank line is a paragraph
// and single line breaks are kept.
function textToHtml(text) {
    return text
        .replace(/\r\n?/g, '\n')
        .split(/\n\s*\n/)
        .map(block => block.trim())
        .filter(Boolean)
        .map(block => `<p>${escapeHtml(block).replace(/\n/g, '<br>')}</p>`)
        .join('\n');
}

// HTML from the file, cleaned. Plain text is turned into paragraphs.
const contentToHtml = (value) => (looksLikeHtml(value) ? sanitizeHtml(value, SANITIZE_OPTIONS) : textToHtml(value));

// On export, unformatted paragraphs (only text and line breaks) are written as plain text
// so the file is easier to read and edit. Anything with formatting stays as HTML.
function htmlToContent(html) {
    const source = (html || '').trim();
    if (!/^(<p>[^<]*(<br\s*\/?>[^<]*)*<\/p>\s*)+$/.test(source)) return source;
    const decode = (part) => part
        .replace(/&nbsp;/g, ' ')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/&amp;/g, '&');
    const paragraphs = [...source.matchAll(/<p>([\s\S]*?)<\/p>/g)]
        .map(match => match[1].split(/<br\s*\/?>/).map(line => decode(line).trim()).join('\n').trim());
    if (paragraphs.some(paragraph => !paragraph)) return source;
    const text = paragraphs.join('\n\n');
    // If it would be taken for HTML when imported again, it is left as it was
    return looksLikeHtml(text) ? source : text;
}

const hasText = (html) => /<img\b/i.test(html) || html.replace(/<[^>]*>/g, '').replace(/&nbsp;/gi, ' ').trim() !== '';

// ----- Export -----

async function readImageAsDataUrl(filename) {
    if (!filename) return null;
    const type = EXTENSION_TYPES[path.extname(filename).toLowerCase()];
    if (!type) return null;
    try {
        const data = await fs.promises.readFile(path.join(IMAGES_DIR, path.basename(filename)));
        return `data:${type};base64,${data.toString('base64')}`;
    } catch (err) {
        if (err.code !== 'ENOENT') throw err;
        return null; // The image is no longer on disk: the question is exported without it
    }
}

async function exportQuestion(row) {
    const question = { question: htmlToContent(row.question), answer: htmlToContent(row.answer) };
    const image = await readImageAsDataUrl(row.image);
    if (image) question.image = image;
    return question;
}

const exportColor = (color) => EXPORT_DIALECT.colors[color] || color;

// The user's game ready to be saved as a file, or null if it does not exist or is not theirs
async function exportGame(db, userId, gameId) {
    const game = await getGame(db, userId, gameId);
    if (!game) return null;

    const [rows] = await db.query(
        'SELECT group_id, question, answer, image FROM questions WHERE game_id = ? ORDER BY group_id, number, id',
        [game.id]
    );
    const file = {
        format: EXPORT_DIALECT.formatId,
        version: EXPORT_DIALECT.version,
        name: game.name,
        mode: EXPORT_DIALECT.modes[game.mode],
    };
    // Individual: no teams; its limit is the total number of questions
    if (game.mode === MODES.INDIVIDUAL) {
        file.maxQuestions = game.questionsPerTeam;
    } else {
        file.questionsPerTeam = game.questionsPerTeam;
    }
    file.secondsPerQuestion = game.questionSeconds;

    if (game.mode === MODES.INDIVIDUAL) {
        file.questions = [];
        for (const row of rows) file.questions.push(await exportQuestion(row));
    } else if (game.mode === MODES.SHARED) {
        file.teams = game.teams.map(team => ({ name: team.name, color: exportColor(team.color) }));
        file.questions = [];
        for (const row of rows) file.questions.push(await exportQuestion(row));
    } else {
        file.teams = [];
        for (const team of game.teams) {
            const questions = [];
            for (const row of rows.filter(r => r.group_id === team.position)) {
                questions.push(await exportQuestion(row));
            }
            file.teams.push({ name: team.name, color: exportColor(team.color), questions });
        }
    }
    return { game, file };
}

// Safe file name from the game name
function exportFileName(gameName, t) {
    const base = gameName
        .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-zA-Z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .toLowerCase()
        .slice(0, 60);
    return `${base || t('file.exportFallback')}.json`;
}

// ----- Import: read and validate -----

// Finds where a text stops being valid JSON, as an offset (the text's length when it ends too early),
// or -1 if it is valid. JSON.parse does not always say where: depending on the Node version and the
// error, its message has the position, the line and column, or neither.
function jsonErrorOffset(text) {
    let i = 0;
    const fail = (at = i) => { throw at; };
    const skipSpace = () => { while (i < text.length && ' \t\n\r'.includes(text[i])) i++; };
    const expect = (word) => {
        for (const char of word) {
            if (text[i] !== char) fail();
            i++;
        }
    };
    const digits = () => {
        const from = i;
        while (text[i] >= '0' && text[i] <= '9') i++;
        if (i === from) fail();
    };
    const string = () => {
        i++; // opening quote
        for (;;) {
            if (i >= text.length) fail();
            const char = text[i];
            if (char === '"') { i++; return; }
            if (char < ' ') fail();
            if (char === '\\') {
                i++;
                if (text[i] === 'u') {
                    i++;
                    for (let n = 0; n < 4; n++, i++) if (!/[0-9a-fA-F]/.test(text[i] || '')) fail();
                    continue;
                }
                if (!'"\\/bfnrt'.includes(text[i] || 'x')) fail();
            }
            i++;
        }
    };
    const value = () => {
        skipSpace();
        const char = text[i];
        if (char === '{') {
            i++;
            skipSpace();
            if (text[i] === '}') { i++; return; }
            for (;;) {
                skipSpace();
                if (text[i] !== '"') fail();
                string();
                skipSpace();
                expect(':');
                value();
                skipSpace();
                if (text[i] === ',') { i++; continue; }
                if (text[i] === '}') { i++; return; }
                fail();
            }
        }
        if (char === '[') {
            i++;
            skipSpace();
            if (text[i] === ']') { i++; return; }
            for (;;) {
                value();
                skipSpace();
                if (text[i] === ',') { i++; continue; }
                if (text[i] === ']') { i++; return; }
                fail();
            }
        }
        if (char === '"') return string();
        if (char === '-' || (char >= '0' && char <= '9')) {
            if (text[i] === '-') i++;
            if (text[i] === '0') i++;
            else digits();
            if (text[i] === '.') { i++; digits(); }
            if (text[i] === 'e' || text[i] === 'E') {
                i++;
                if (text[i] === '+' || text[i] === '-') i++;
                digits();
            }
            return;
        }
        if (char === 't') return expect('true');
        if (char === 'f') return expect('false');
        if (char === 'n') return expect('null');
        fail();
    };
    try {
        value();
        skipSpace();
        if (i < text.length) fail();
        return -1;
    } catch (at) {
        if (typeof at !== 'number') throw at;
        return Math.min(at, text.length);
    }
}

// Turns a JSON syntax error into a message with line and column
function jsonErrorMessage(text, t) {
    const offset = jsonErrorOffset(text);
    let where = '';
    if (offset >= 0) {
        const before = text.slice(0, offset).split('\n');
        const line = before.length;
        const column = before[before.length - 1].replace(/\r$/, '').length + 1;
        where = t('file.jsonWhere', { line, column });
    }
    return t('file.invalidJson', { where, hint: t('file.jsonHint') });
}

function decodeImage(value, t) {
    const match = /^data:(image\/[a-z]+);base64,([A-Za-z0-9+/=\s]+)$/i.exec(value);
    if (!match) {
        return { error: t('file.imageFormat') };
    }
    const type = IMAGE_TYPES[match[1].toLowerCase()];
    if (!type) {
        return { error: t('file.imageType') };
    }
    const data = Buffer.from(match[2].replace(/\s/g, ''), 'base64');
    if (data.length > MAX_IMAGE_BYTES) {
        return { error: t('file.imageSize') };
    }
    if (!type.test(data)) {
        return { error: t('file.imageDamaged') };
    }
    return { image: { data, extension: type.extension } };
}

// Reads and validates the file. Returns { errors: [...] } or { game: { name, mode, questionsPerTeam, questionSeconds, teams, groups } },
// where groups is a list of question groups already converted to HTML.
// Error messages are in the user's language and name the fields as the file writes them.
function parseGameFile(buffer, t) {
    const errors = [];
    const fail = (message) => {
        if (errors.length < MAX_ERRORS) errors.push(message);
    };
    const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

    // The BOM added by some Windows editors is accepted
    const text = buffer.toString('utf8').replace(/^\uFEFF/, '');
    let data;
    try {
        data = JSON.parse(text);
    } catch {
        return { errors: [jsonErrorMessage(text, t)] };
    }
    if (!isObject(data)) {
        return { errors: [t('file.notObject')] };
    }

    // Version 1 (Spanish keys) or version 2 (English keys)
    const dialect = SPANISH_ONLY_KEYS.some(key => Object.hasOwn(data, key)) ? DIALECTS.es : DIALECTS.en;
    const K = dialect.keys;
    const modeOf = Object.fromEntries(Object.entries(dialect.modes).map(([mode, name]) => [name, mode]));
    const GAME_KEYS = [K.format, K.version, K.name, K.mode, K.questionsPerTeam, K.maxQuestions, K.secondsPerQuestion, K.teams, K.questions];
    const TEAM_KEYS = [K.name, K.color, K.questions];
    const QUESTION_KEYS = [K.question, K.answer, K.image];

    const unknownKeys = (object, valid, where) => {
        for (const key of Object.keys(object)) {
            if (!valid.includes(key)) {
                fail(t('file.unknownKey', { where, key, valid: valid.join(', ') }));
            }
        }
    };

    unknownKeys(data, GAME_KEYS, t('file.whereGame'));
    if (data[K.format] !== undefined && data[K.format] !== dialect.formatId) {
        fail(t('file.formatValue', { field: K.format, value: dialect.formatId }));
    }
    if (data[K.version] !== undefined && data[K.version] !== dialect.version) {
        fail(t('file.version', { version: data[K.version], supported: dialect.version }));
    }

    const name = typeof data[K.name] === 'string' ? data[K.name].trim() : '';
    if (!name || name.length > 100) {
        fail(t('file.name', { field: K.name }));
    }

    const modeKey = data[K.mode] === undefined ? dialect.modes[MODES.LEVELS] : data[K.mode];
    const mode = typeof modeKey === 'string' ? modeOf[modeKey.trim().toLowerCase()] : undefined;
    if (!mode) {
        fail(t('file.mode', { field: K.mode, values: t.list(Object.values(dialect.modes).map(value => `"${value}"`), 'disjunction') }));
    }
    const modeName = (value) => dialect.modes[value];

    // Questions
    const readQuestions = (list, where) => {
        if (list === undefined) return [];
        if (!Array.isArray(list)) {
            fail(t('file.notList', { where, field: K.questions }));
            return [];
        }
        return list.map((item, index) => {
            const at = t('file.whereQuestion', { where, number: index + 1 });
            if (!isObject(item)) {
                fail(t('file.braces', { where: at }));
                return null;
            }
            unknownKeys(item, QUESTION_KEYS, at);
            const result = {};
            for (const [key, field] of [[K.question, 'question'], [K.answer, 'answer']]) {
                const value = item[key];
                const html = typeof value === 'string' ? contentToHtml(value) : '';
                if (!hasText(html)) {
                    fail(t('file.missingText', { where: at, field: key }));
                }
                result[field] = html;
            }
            const image = item[K.image];
            if (image !== undefined && image !== null && image !== '') {
                const decoded = typeof image === 'string' ? decodeImage(image, t) : { error: t('file.imageNotText') };
                if (decoded.error) fail(`${at}: ${decoded.error}`);
                result.image = decoded.image || null;
            }
            return result;
        });
    };

    // Time per question: optional, 1 minute if missing
    const readQuestionSeconds = () => {
        const seconds = data[K.secondsPerQuestion] === undefined ? DEFAULT_QUESTION_SECONDS : data[K.secondsPerQuestion];
        if (!isValidQuestionSeconds(seconds)) {
            fail(t('file.seconds', { field: K.secondsPerQuestion, min: MIN_QUESTION_SECONDS, max: MAX_QUESTION_SECONDS }));
        }
        return seconds;
    };

    // Teams (individual mode has none)
    if (mode === MODES.INDIVIDUAL) {
        if (data[K.teams] !== undefined) fail(t('file.individualTeams', { mode: modeName(MODES.INDIVIDUAL), field: K.teams }));
        if (data[K.questionsPerTeam] !== undefined) fail(t('file.individualPerTeam', { mode: modeName(MODES.INDIVIDUAL), max: K.maxQuestions }));
        const questions = readQuestions(data[K.questions], t('file.whereQuestions'));
        // Maximum number of questions: the one given or enough for all of them (at least 36)
        let maxQuestions = Math.max(DEFAULT_INDIVIDUAL_QUESTIONS, questions.length);
        if (data[K.maxQuestions] !== undefined) {
            maxQuestions = data[K.maxQuestions];
            if (!Number.isInteger(maxQuestions) || maxQuestions < 1 || maxQuestions > MAX_INDIVIDUAL_QUESTIONS) {
                fail(t('file.integerRange', { field: K.maxQuestions, max: MAX_INDIVIDUAL_QUESTIONS }));
            } else if (questions.length > maxQuestions) {
                fail(t('file.maxExceeded', { count: questions.length, field: K.maxQuestions, max: maxQuestions }));
            }
        } else if (questions.length > MAX_INDIVIDUAL_QUESTIONS) {
            fail(t('file.tooManyIndividual', { max: MAX_INDIVIDUAL_QUESTIONS }));
        }
        const questionSeconds = readQuestionSeconds();
        if (errors.length) return { errors };
        return { game: { name, mode, questionsPerTeam: maxQuestions, questionSeconds, teams: [], groups: [questions] } };
    }
    if (data[K.maxQuestions] !== undefined) {
        fail(t('file.maxOnlyIndividual', { field: K.maxQuestions, mode: modeName(MODES.INDIVIDUAL), perTeam: K.questionsPerTeam }));
    }
    const teamList = data[K.teams];
    if (!Array.isArray(teamList) || teamList.length < MIN_TEAMS || teamList.length > MAX_TEAMS) {
        fail(t('file.teamsList', { field: K.teams, min: MIN_TEAMS, max: MAX_TEAMS }));
        return { errors };
    }

    const usedColors = new Set();
    const teams = teamList.map((team, index) => {
        const where = t('file.whereTeam', { number: index + 1 });
        if (!isObject(team)) {
            fail(t('file.braces', { where }));
            return { name: '', color: null, questions: undefined };
        }
        unknownKeys(team, TEAM_KEYS, where);
        let teamName = null; // No name: the team is named after its color
        if (team[K.name] !== undefined) {
            teamName = typeof team[K.name] === 'string' ? team[K.name].trim() : '';
            if (!teamName || teamName.length > 50) fail(t('file.teamName', { where }));
        }
        let color = null;
        if (team[K.color] !== undefined) {
            const written = typeof team[K.color] === 'string' ? team[K.color].trim().toLowerCase() : '';
            color = Object.hasOwn(COLOR_ALIASES, written) ? COLOR_ALIASES[written] : null;
            if (!color) {
                fail(t('file.teamColor', { where, colors: Object.values(dialect.colors).join(', ') }));
            } else if (usedColors.has(color)) {
                fail(t('file.teamColorUsed', { where, color: written }));
            }
            if (color) usedColors.add(color);
        }
        return { name: teamName, color, questions: team[K.questions] };
    });
    // Teams without a color get the free ones, in the usual order
    const freeColors = DEFAULT_COLOR_ORDER.filter(color => !usedColors.has(color));
    teams.forEach(team => {
        if (!team.color) team.color = freeColors.shift();
        if (team.name === null) team.name = teamNameForColor(team.color, t);
    });
    const names = teams.map(team => team.name.toLowerCase()).filter(Boolean);
    if (new Set(names).size !== names.length) {
        fail(t('file.teamNameRepeated'));
    }

    let groups = [];
    if (mode === MODES.SHARED) {
        teams.forEach((team, index) => {
            if (team.questions !== undefined) {
                fail(t('file.sharedTeamQuestions', { where: t('file.whereTeam', { number: index + 1 }), mode: modeName(MODES.SHARED), field: K.questions }));
            }
        });
        groups = [readQuestions(data[K.questions], t('file.whereBank'))];
    } else if (mode === MODES.LEVELS) {
        if (data[K.questions] !== undefined) {
            fail(t('file.levelsQuestions', { mode: modeName(MODES.LEVELS), modeField: K.mode, shared: modeName(MODES.SHARED) }));
        }
        groups = teams.map(team => readQuestions(team.questions, `"${team.name}"`));
    }

    // Questions per team: the one given or the minimum for all questions to fit (at least 12)
    const largestGroup = Math.max(0, ...groups.map(group => group.length));
    const needed = mode === MODES.SHARED ? Math.ceil(largestGroup / teams.length) : largestGroup;
    let questionsPerTeam = Math.max(DEFAULT_QUESTIONS_PER_TEAM, needed);
    if (data[K.questionsPerTeam] !== undefined) {
        questionsPerTeam = data[K.questionsPerTeam];
        if (!Number.isInteger(questionsPerTeam) || questionsPerTeam < 1 || questionsPerTeam > MAX_QUESTIONS_PER_TEAM) {
            fail(t('file.integerRange', { field: K.questionsPerTeam, max: MAX_QUESTIONS_PER_TEAM }));
        } else if (needed > questionsPerTeam) {
            fail(mode === MODES.SHARED
                ? t('file.bankOverflow', { count: largestGroup, capacity: questionsPerTeam * teams.length, perTeam: questionsPerTeam, field: K.questionsPerTeam })
                : t('file.teamOverflow', { count: largestGroup, field: K.questionsPerTeam, perTeam: questionsPerTeam }));
        }
    } else if (needed > MAX_QUESTIONS_PER_TEAM) {
        fail(t('file.tooManyPerTeam', { max: MAX_QUESTIONS_PER_TEAM }));
    }

    const questionSeconds = readQuestionSeconds();

    if (errors.length) return { errors };
    return {
        game: {
            name,
            mode,
            questionsPerTeam,
            questionSeconds,
            teams: teams.map(team => ({ name: team.name, color: team.color })),
            groups,
        },
    };
}

// ----- Import: save -----

// Creates the imported game with its teams, questions and images. Returns the final game name.
// If anything fails, nothing is left half done: no rows in the database and no images on disk.
async function importGame(pool, userId, game) {
    // If there is already a game with that name, a number is added to tell them apart
    const [existing] = await pool.query('SELECT name FROM games WHERE user_id = ?', [userId]);
    const taken = new Set(existing.map(row => row.name.toLowerCase()));
    let name = game.name;
    for (let n = 2; taken.has(name.toLowerCase()); n++) {
        const suffix = ` (${n})`;
        name = game.name.slice(0, 100 - suffix.length) + suffix;
    }

    const written = [];
    let connection;
    try {
        // Images first, so the transaction is not kept open while writing to disk
        const rows = [];
        for (const [groupIndex, group] of game.groups.entries()) {
            for (const [questionIndex, question] of group.entries()) {
                let filename = null;
                if (question.image) {
                    filename = Date.now() + '-' + crypto.randomBytes(4).toString('hex') + question.image.extension;
                    await fs.promises.writeFile(path.join(IMAGES_DIR, filename), question.image.data, { flag: 'wx' });
                    written.push(filename);
                }
                rows.push([groupIndex + 1, questionIndex + 1, question.question, filename, question.answer]);
            }
        }

        connection = await pool.getConnection();
        await connection.beginTransaction();
        const [result] = await connection.query(
            'INSERT INTO games (user_id, name, mode, questions_per_team, question_seconds) VALUES (?, ?, ?, ?, ?)',
            [userId, name, game.mode, game.questionsPerTeam, game.questionSeconds]
        );
        const gameId = result.insertId;
        if (game.teams.length) {
            await connection.query(
                'INSERT INTO game_teams (game_id, position, name, color) VALUES ?',
                [game.teams.map((team, index) => [gameId, index + 1, team.name, team.color])]
            );
        }
        if (rows.length) {
            await connection.query(
                'INSERT INTO questions (game_id, group_id, number, question, image, answer) VALUES ?',
                [rows.map(row => [gameId, ...row])]
            );
        }
        await connection.commit();
        return { name, questionCount: rows.length };
    } catch (err) {
        if (connection) await connection.rollback().catch(() => {});
        await Promise.all(written.map(filename => fs.promises.unlink(path.join(IMAGES_DIR, filename)).catch(() => {})));
        throw err;
    } finally {
        if (connection) connection.release();
    }
}

// Sample file for preparing a game outside the application, with its texts in the user's language
function templateFile(t) {
    const text = (key) => t(`file.template.${key}`);
    const [first, second, third] = text('teams');
    return {
        format: EXPORT_DIALECT.formatId,
        version: EXPORT_DIALECT.version,
        name: text('name'),
        mode: 'levels',
        questionsPerTeam: 12,
        secondsPerQuestion: 60,
        teams: [
            {
                name: first,
                color: 'yellow',
                questions: [
                    { question: text('q1'), answer: text('a1') },
                    { question: text('q2'), answer: text('a2') },
                ],
            },
            {
                name: second,
                color: 'red',
                questions: [
                    { question: text('q3'), answer: text('a3') },
                    { question: text('q4'), answer: text('a4') },
                ],
            },
            {
                name: third,
                color: 'blue',
                questions: [
                    { question: text('q5'), answer: text('a5') },
                ],
            },
        ],
    };
}

module.exports = { exportGame, exportFileName, parseGameFile, importGame, templateFile };
