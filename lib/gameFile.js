// SPDX-FileCopyrightText: 2026 jbulies
// SPDX-License-Identifier: AGPL-3.0-or-later

// Exportar e importar juegos en un archivo JSON
//
// Formato (versión 1). Las claves van en español para que el archivo se pueda escribir a mano.
//
// {
//   "formato": "trivia-app/juego",          opcional al importar
//   "version": 1,                            opcional al importar
//   "nombre": "Encuentro de conocimientos",
//   "modo": "niveles",                       "niveles" o "banco" (por defecto, "niveles")
//   "preguntasPorEquipo": 12,                opcional: si falta, se calcula para que quepan todas
//   "equipos": [
//     { "nombre": "Primer año", "color": "amarillo",       nombre y color, opcionales
//       "preguntas": [                                     solo en modo "niveles"
//         { "pregunta": "...", "respuesta": "...", "imagen": "data:image/png;base64,..." }
//       ] }
//   ],
//   "preguntas": [ ... ]                     solo en modo "banco": un único banco para todos
// }
//
// La pregunta y la respuesta pueden ser texto simple (los saltos de línea se respetan)
// o HTML con formato. El HTML se limpia al importar: solo se conservan etiquetas de formato.
// La imagen es opcional y va dentro del archivo como "data URL" (JPG, PNG, GIF o WEBP).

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

const FORMAT_ID = 'trivia-app/juego';
const FORMAT_VERSION = 1;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_ERRORS = 15;

const MODE_NAMES = { niveles: MODES.LEVELS, banco: MODES.SHARED, individual: MODES.INDIVIDUAL };
const MODE_KEYS = { [MODES.LEVELS]: 'niveles', [MODES.SHARED]: 'banco', [MODES.INDIVIDUAL]: 'individual' };

const GAME_KEYS = ['formato', 'version', 'nombre', 'modo', 'preguntasPorEquipo', 'maxPreguntas', 'segundosPorPregunta', 'equipos', 'preguntas'];
const TEAM_KEYS = ['nombre', 'color', 'preguntas'];
const QUESTION_KEYS = ['pregunta', 'respuesta', 'imagen'];

// Tipos de imagen admitidos, reconocidos por sus primeros bytes y no solo por lo que declara el archivo
const IMAGE_TYPES = {
    'image/jpeg': { extension: '.jpg', test: (b) => b[0] === 0xFF && b[1] === 0xD8 && b[2] === 0xFF },
    'image/png': { extension: '.png', test: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A])) },
    'image/gif': { extension: '.gif', test: (b) => b.subarray(0, 4).toString('latin1') === 'GIF8' },
    'image/webp': { extension: '.webp', test: (b) => b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP' },
};
const EXTENSION_TYPES = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.gif': 'image/gif', '.webp': 'image/webp' };

// Solo etiquetas de formato, como las que produce el editor. Nada de scripts, estilos ni eventos.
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

// Texto simple a HTML: cada bloque separado por una línea en blanco es un párrafo
// y los saltos de línea sueltos se conservan.
function textToHtml(text) {
    return text
        .replace(/\r\n?/g, '\n')
        .split(/\n\s*\n/)
        .map(block => block.trim())
        .filter(Boolean)
        .map(block => `<p>${escapeHtml(block).replace(/\n/g, '<br>')}</p>`)
        .join('\n');
}

// HTML del archivo, limpio. Si es texto simple, se convierte a párrafos.
const contentToHtml = (value) => (looksLikeHtml(value) ? sanitizeHtml(value, SANITIZE_OPTIONS) : textToHtml(value));

// Al exportar, los párrafos sin formato (solo texto y saltos de línea) se escriben como texto simple
// para que el archivo se lea y se edite mejor. Lo que tenga formato se deja en HTML.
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
    // Si al importarlo de nuevo se confundiría con HTML, se deja como estaba
    return looksLikeHtml(text) ? source : text;
}

const hasText = (html) => /<img\b/i.test(html) || html.replace(/<[^>]*>/g, '').replace(/&nbsp;/gi, ' ').trim() !== '';

// ----- Exportar -----

async function readImageAsDataUrl(filename) {
    if (!filename) return null;
    const type = EXTENSION_TYPES[path.extname(filename).toLowerCase()];
    if (!type) return null;
    try {
        const data = await fs.promises.readFile(path.join(IMAGES_DIR, path.basename(filename)));
        return `data:${type};base64,${data.toString('base64')}`;
    } catch (err) {
        if (err.code !== 'ENOENT') throw err;
        return null; // La imagen ya no está en el disco: se exporta la pregunta sin ella
    }
}

async function exportQuestion(row) {
    const question = { pregunta: htmlToContent(row.question), respuesta: htmlToContent(row.answer) };
    const image = await readImageAsDataUrl(row.image);
    if (image) question.imagen = image;
    return question;
}

// Juego del usuario listo para guardarlo como archivo, o null si no existe o no es suyo
async function exportGame(db, userId, gameId) {
    const game = await getGame(db, userId, gameId);
    if (!game) return null;

    const [rows] = await db.query(
        'SELECT group_id, question, answer, image FROM questions WHERE game_id = ? ORDER BY group_id, number, id',
        [game.id]
    );
    const file = {
        formato: FORMAT_ID,
        version: FORMAT_VERSION,
        nombre: game.name,
        modo: MODE_KEYS[game.mode],
    };
    // Individual: sin equipos; su límite es el total de preguntas
    if (game.mode === MODES.INDIVIDUAL) {
        file.maxPreguntas = game.questionsPerTeam;
    } else {
        file.preguntasPorEquipo = game.questionsPerTeam;
    }
    file.segundosPorPregunta = game.questionSeconds;

    if (game.mode === MODES.INDIVIDUAL) {
        file.preguntas = [];
        for (const row of rows) file.preguntas.push(await exportQuestion(row));
    } else if (game.mode === MODES.SHARED) {
        file.equipos = game.teams.map(team => ({ nombre: team.name, color: team.color }));
        file.preguntas = [];
        for (const row of rows) file.preguntas.push(await exportQuestion(row));
    } else {
        file.equipos = [];
        for (const team of game.teams) {
            const questions = [];
            for (const row of rows.filter(r => r.group_id === team.position)) {
                questions.push(await exportQuestion(row));
            }
            file.equipos.push({ nombre: team.name, color: team.color, preguntas: questions });
        }
    }
    return { game, file };
}

// Nombre de archivo seguro a partir del nombre del juego
function exportFileName(gameName) {
    const base = gameName
        .normalize('NFD').replace(/[̀-ͯ]/g, '')
        .replace(/[^a-zA-Z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .toLowerCase()
        .slice(0, 60);
    return `${base || 'juego'}.json`;
}

// ----- Importar: leer y validar -----

// Convierte el error de JSON.parse en un mensaje con línea y columna
function jsonErrorMessage(err, text) {
    const lineMatch = /line (\d+) column (\d+)/.exec(err.message);
    let line;
    let column;
    if (lineMatch) {
        [line, column] = [Number(lineMatch[1]), Number(lineMatch[2])];
    } else {
        const positionMatch = /position (\d+)/.exec(err.message);
        if (positionMatch) {
            const before = text.slice(0, Number(positionMatch[1])).split('\n');
            line = before.length;
            column = before[before.length - 1].length + 1;
        }
    }
    const where = line ? ` Revisa la línea ${line}, columna ${column}.` : '';
    const hint = 'Suele deberse a una coma de más o de menos, a unas comillas sin cerrar o a un salto de línea dentro de un texto (escríbelo como \\n).';
    return `El archivo no es un JSON válido.${where} ${hint}`;
}

function decodeImage(value) {
    const match = /^data:(image\/[a-z]+);base64,([A-Za-z0-9+/=\s]+)$/i.exec(value);
    if (!match) {
        return { error: 'la imagen debe ir como "data:image/...;base64,..." (JPG, PNG, GIF o WEBP).' };
    }
    const type = IMAGE_TYPES[match[1].toLowerCase()];
    if (!type) {
        return { error: 'solo se admiten imágenes JPG, PNG, GIF o WEBP.' };
    }
    const data = Buffer.from(match[2].replace(/\s/g, ''), 'base64');
    if (data.length > MAX_IMAGE_BYTES) {
        return { error: 'la imagen no puede superar los 5 MB.' };
    }
    if (!type.test(data)) {
        return { error: 'el contenido de la imagen no corresponde a su tipo o está dañado.' };
    }
    return { image: { data, extension: type.extension } };
}

// Lee y valida el archivo. Devuelve { errors: [...] } o { game: { name, mode, questionsPerTeam, questionSeconds, teams, groups } },
// donde groups es una lista de grupos de preguntas ya convertidas a HTML.
function parseGameFile(buffer) {
    const errors = [];
    const fail = (message) => {
        if (errors.length < MAX_ERRORS) errors.push(message);
    };
    const unknownKeys = (object, valid, where) => {
        for (const key of Object.keys(object)) {
            if (!valid.includes(key)) {
                fail(`${where}: el campo "${key}" no existe. Los campos válidos son: ${valid.join(', ')}.`);
            }
        }
    };
    const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

    // Se acepta el BOM que añaden algunos editores de Windows
    const text = buffer.toString('utf8').replace(/^﻿/, '');
    let data;
    try {
        data = JSON.parse(text);
    } catch (err) {
        return { errors: [jsonErrorMessage(err, text)] };
    }
    if (!isObject(data)) {
        return { errors: ['El archivo debe contener un objeto JSON, entre llaves { }.'] };
    }

    unknownKeys(data, GAME_KEYS, 'Juego');
    if (data.formato !== undefined && data.formato !== FORMAT_ID) {
        fail(`El campo "formato" debe ser "${FORMAT_ID}".`);
    }
    if (data.version !== undefined && data.version !== FORMAT_VERSION) {
        fail(`Este archivo es de la versión ${data.version} del formato y la aplicación solo lee la versión ${FORMAT_VERSION}.`);
    }

    const name = typeof data.nombre === 'string' ? data.nombre.trim() : '';
    if (!name || name.length > 100) {
        fail('El campo "nombre" es obligatorio (texto de hasta 100 caracteres).');
    }

    const modeKey = data.modo === undefined ? 'niveles' : data.modo;
    const mode = typeof modeKey === 'string' ? MODE_NAMES[modeKey.trim().toLowerCase()] : undefined;
    if (!mode) {
        fail('El campo "modo" debe ser "niveles", "banco" o "individual".');
    }

    // Preguntas
    const readQuestions = (list, where) => {
        if (list === undefined) return [];
        if (!Array.isArray(list)) {
            fail(`${where}: "preguntas" debe ser una lista entre corchetes [ ].`);
            return [];
        }
        return list.map((item, index) => {
            const at = `${where}, pregunta ${index + 1}`;
            if (!isObject(item)) {
                fail(`${at}: debe ir entre llaves { }.`);
                return null;
            }
            unknownKeys(item, QUESTION_KEYS, at);
            const result = {};
            for (const [key, field] of [['pregunta', 'question'], ['respuesta', 'answer']]) {
                const value = item[key];
                const html = typeof value === 'string' ? contentToHtml(value) : '';
                if (!hasText(html)) {
                    fail(`${at}: falta el texto de "${key}".`);
                }
                result[field] = html;
            }
            if (item.imagen !== undefined && item.imagen !== null && item.imagen !== '') {
                const decoded = typeof item.imagen === 'string' ? decodeImage(item.imagen) : { error: 'la imagen debe ser un texto.' };
                if (decoded.error) fail(`${at}: ${decoded.error}`);
                result.image = decoded.image || null;
            }
            return result;
        });
    };

    // Tiempo por pregunta: opcional, 1 minuto si no se indica
    const readQuestionSeconds = () => {
        const seconds = data.segundosPorPregunta === undefined ? DEFAULT_QUESTION_SECONDS : data.segundosPorPregunta;
        if (!isValidQuestionSeconds(seconds)) {
            fail(`"segundosPorPregunta" debe ser un número entero entre ${MIN_QUESTION_SECONDS} y ${MAX_QUESTION_SECONDS} (por ejemplo, 90 para un minuto y medio).`);
        }
        return seconds;
    };

    // Equipos (el modo individual no tiene)
    if (mode === MODES.INDIVIDUAL) {
        if (data.equipos !== undefined) fail('El modo "individual" no tiene equipos: quita el campo "equipos".');
        if (data.preguntasPorEquipo !== undefined) fail('El modo "individual" no tiene equipos: para limitar las preguntas usa "maxPreguntas".');
        const questions = readQuestions(data.preguntas, 'Preguntas');
        // Número máximo de preguntas: el indicado o el necesario para que quepan todas (al menos 36)
        let maxQuestions = Math.max(DEFAULT_INDIVIDUAL_QUESTIONS, questions.length);
        if (data.maxPreguntas !== undefined) {
            maxQuestions = data.maxPreguntas;
            if (!Number.isInteger(maxQuestions) || maxQuestions < 1 || maxQuestions > MAX_INDIVIDUAL_QUESTIONS) {
                fail(`"maxPreguntas" debe ser un número entero entre 1 y ${MAX_INDIVIDUAL_QUESTIONS}.`);
            } else if (questions.length > maxQuestions) {
                fail(`Hay ${questions.length} preguntas y "maxPreguntas" es ${maxQuestions}. Súbelo o quita preguntas.`);
            }
        } else if (questions.length > MAX_INDIVIDUAL_QUESTIONS) {
            fail(`Hay demasiadas preguntas: como máximo caben ${MAX_INDIVIDUAL_QUESTIONS}.`);
        }
        const questionSeconds = readQuestionSeconds();
        if (errors.length) return { errors };
        return { game: { name, mode, questionsPerTeam: maxQuestions, questionSeconds, teams: [], groups: [questions] } };
    }
    if (data.maxPreguntas !== undefined) {
        fail('"maxPreguntas" solo se usa en el modo "individual". Con equipos, usa "preguntasPorEquipo".');
    }
    if (!Array.isArray(data.equipos) || data.equipos.length < MIN_TEAMS || data.equipos.length > MAX_TEAMS) {
        fail(`El campo "equipos" debe ser una lista de ${MIN_TEAMS} a ${MAX_TEAMS} equipos, entre corchetes [ ].`);
        return { errors };
    }

    const usedColors = new Set();
    const teams = data.equipos.map((team, index) => {
        const where = `Equipo ${index + 1} de la lista`;
        if (!isObject(team)) {
            fail(`${where}: debe ir entre llaves { }.`);
            return { name: '', color: null, questions: undefined };
        }
        unknownKeys(team, TEAM_KEYS, where);
        let teamName = null; // Sin nombre: se llamará por su color
        if (team.nombre !== undefined) {
            teamName = typeof team.nombre === 'string' ? team.nombre.trim() : '';
            if (!teamName || teamName.length > 50) fail(`${where}: el nombre debe ser un texto de hasta 50 caracteres.`);
        }
        let color = null;
        if (team.color !== undefined) {
            color = typeof team.color === 'string' ? team.color.trim().toLowerCase() : '';
            if (!Object.hasOwn(TEAM_COLORS, color)) {
                fail(`${where}: el color debe ser uno de estos: ${Object.keys(TEAM_COLORS).join(', ')}.`);
                color = null;
            } else if (usedColors.has(color)) {
                fail(`${where}: el color "${color}" ya lo usa otro equipo.`);
            }
            if (color) usedColors.add(color);
        }
        return { name: teamName, color, questions: team.preguntas };
    });
    // Los equipos sin color reciben los que queden libres, en el orden de siempre
    const freeColors = DEFAULT_COLOR_ORDER.filter(color => !usedColors.has(color));
    teams.forEach(team => {
        if (!team.color) team.color = freeColors.shift();
        if (team.name === null) team.name = teamNameForColor(team.color);
    });
    const names = teams.map(team => team.name.toLowerCase()).filter(Boolean);
    if (new Set(names).size !== names.length) {
        fail('Dos equipos no pueden tener el mismo nombre.');
    }

    let groups = [];
    if (mode === MODES.SHARED) {
        teams.forEach((team, index) => {
            if (team.questions !== undefined) {
                fail(`Equipo ${index + 1} de la lista: en modo "banco" las preguntas van en la lista "preguntas" del juego, no dentro de cada equipo.`);
            }
        });
        groups = [readQuestions(data.preguntas, 'Banco')];
    } else if (mode === MODES.LEVELS) {
        if (data.preguntas !== undefined) {
            fail('En modo "niveles" las preguntas van dentro de cada equipo. Para un banco común a todos, usa "modo": "banco".');
        }
        groups = teams.map(team => readQuestions(team.questions, `"${team.name}"`));
    }

    // Preguntas por equipo: la indicada o la mínima para que quepan todas (al menos 12)
    const largestGroup = Math.max(0, ...groups.map(group => group.length));
    const needed = mode === MODES.SHARED ? Math.ceil(largestGroup / teams.length) : largestGroup;
    let questionsPerTeam = Math.max(DEFAULT_QUESTIONS_PER_TEAM, needed);
    if (data.preguntasPorEquipo !== undefined) {
        questionsPerTeam = data.preguntasPorEquipo;
        if (!Number.isInteger(questionsPerTeam) || questionsPerTeam < 1 || questionsPerTeam > MAX_QUESTIONS_PER_TEAM) {
            fail(`"preguntasPorEquipo" debe ser un número entero entre 1 y ${MAX_QUESTIONS_PER_TEAM}.`);
        } else if (needed > questionsPerTeam) {
            fail(mode === MODES.SHARED
                ? `El banco tiene ${largestGroup} preguntas y solo caben ${questionsPerTeam * teams.length} (${questionsPerTeam} por equipo). Sube "preguntasPorEquipo" o quita preguntas.`
                : `Hay un equipo con ${largestGroup} preguntas y "preguntasPorEquipo" es ${questionsPerTeam}. Súbelo o quita preguntas.`);
        }
    } else if (needed > MAX_QUESTIONS_PER_TEAM) {
        fail(`Hay demasiadas preguntas: como máximo caben ${MAX_QUESTIONS_PER_TEAM} por equipo.`);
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

// ----- Importar: guardar -----

// Crea el juego importado con sus equipos, preguntas e imágenes. Devuelve el nombre final del juego.
// Si algo falla, no queda nada a medias: ni filas en la base de datos ni imágenes en el disco.
async function importGame(pool, userId, game) {
    // Si ya hay un juego con ese nombre, se añade un número para distinguirlos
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
        // Primero las imágenes, para no tener la transacción abierta mientras se escribe en disco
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

// Archivo de ejemplo para preparar un juego fuera de la aplicación
function templateFile() {
    return {
        formato: FORMAT_ID,
        version: FORMAT_VERSION,
        nombre: 'Encuentro de conocimientos',
        modo: 'niveles',
        preguntasPorEquipo: 12,
        segundosPorPregunta: 60,
        equipos: [
            {
                nombre: 'Primer año',
                color: 'amarillo',
                preguntas: [
                    { pregunta: '¿Cuántos huesos tiene el cuerpo humano adulto?', respuesta: '206' },
                    { pregunta: '¿Qué órgano produce la insulina?', respuesta: 'El páncreas.' },
                ],
            },
            {
                nombre: 'Segundo año',
                color: 'rojo',
                preguntas: [
                    {
                        pregunta: 'Menciona las cuatro cavidades del corazón.',
                        respuesta: 'Aurícula derecha\nAurícula izquierda\nVentrículo derecho\nVentrículo izquierdo',
                    },
                    {
                        pregunta: '<p>¿Qué es la <strong>homeostasis</strong>?</p>',
                        respuesta: '<p>El mantenimiento del <em>equilibrio</em> del medio interno del organismo.</p>',
                    },
                ],
            },
            {
                nombre: 'Tercer año',
                color: 'azul',
                preguntas: [
                    { pregunta: '¿Cuál es el valor normal de la glucemia en ayunas?', respuesta: 'Entre 70 y 100 mg/dL.' },
                ],
            },
        ],
    };
}

module.exports = { exportGame, exportFileName, parseGameFile, importGame, templateFile };
