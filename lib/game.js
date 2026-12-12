// SPDX-FileCopyrightText: 2026 jbulies
// SPDX-License-Identifier: AGPL-3.0-or-later

// Juegos, equipos y estado de la partida
//
// Cada usuario tiene uno o más juegos. Un juego tiene un modo:
// - 'levels' (por niveles): de 2 a 4 equipos, cada uno con su propio grupo de preguntas
//   (group_id = posición del equipo). Las preguntas no cambian de grupo salvo que el usuario lo decida.
// - 'shared' (banco común): de 2 a 4 equipos; todas las preguntas están en el grupo 1.
// - 'individual': para seminarios y evaluaciones orales. Sin equipos, turnos ni marcador: cada
//   pregunta solo se marca como respondida (el profesor califica por su cuenta). Grupo 1.
// En los modos con equipos la app lleva el turno: tras cada respuesta le toca al equipo siguiente.
// En la tabla questions, `number` es la posición de la pregunta dentro de su grupo (1, 2, 3...).
// `questions_per_team` es, en el modo individual, el número máximo de preguntas del juego.

const MODES = { LEVELS: 'levels', SHARED: 'shared', INDIVIDUAL: 'individual' };
// Modos con un solo banco de preguntas (grupo 1)
const isBankMode = (mode) => mode === MODES.SHARED || mode === MODES.INDIVIDUAL;
const MAX_INDIVIDUAL_QUESTIONS = 60;
const DEFAULT_INDIVIDUAL_QUESTIONS = 36;
const MIN_TEAMS = 2;
const MAX_TEAMS = 4;
const DEFAULT_QUESTIONS_PER_TEAM = 12;
const MAX_QUESTIONS_PER_TEAM = 30;
// Tiempo para responder cada pregunta, en segundos: lo decide el profesor para todo el juego
const DEFAULT_QUESTION_SECONDS = 60;
const MIN_QUESTION_SECONDS = 10;
const MAX_QUESTION_SECONDS = 600;
// Valores que ofrece la página de juegos (el servidor acepta cualquiera entre el mínimo y el máximo)
const QUESTION_SECONDS_OPTIONS = [15, 20, 30, 45, 60, 90, 120, 180, 300];
const isValidQuestionSeconds = (seconds) => Number.isInteger(seconds)
    && seconds >= MIN_QUESTION_SECONDS && seconds <= MAX_QUESTION_SECONDS;

// Colores disponibles para los equipos (sin verde ni rojo oscuro, que son las marcas de acierto y fallo).
// Tonos algo apagados: en casillas grandes y en un proyector los colores puros deslumbran.
// Sobre amarillo, rojo y azul el texto oscuro pasa 4.5:1; sobre morado, el blanco.
const TEAM_COLORS = {
    amarillo: '#F2C94C',
    rojo: '#E25950',
    azul: '#4794E1',
    morado: '#8E44AD',
};
const DEFAULT_COLOR_ORDER = ['amarillo', 'rojo', 'azul', 'morado'];

// Solo las claves propias: así 'constructor' o '__proto__' no pasan por colores válidos
const isTeamColor = (color) => typeof color === 'string' && Object.hasOwn(TEAM_COLORS, color);

// Nombre por defecto de un equipo: el de su color ("Equipo Rojo"), como se les llama en el aula
const teamNameForColor = (color) => `Equipo ${color.charAt(0).toUpperCase()}${color.slice(1)}`;

// Número de grupos de preguntas del juego
const groupCount = (game) => (isBankMode(game.mode) ? 1 : game.teams.length);

// Cuántas preguntas caben en cada grupo
const groupCapacity = (game) => capacityOf(game.mode, game.questionsPerTeam, game.teams.length);

// Preguntas que caben en total en un juego: por niveles, por cada grupo
function capacityOf(mode, questionsPerTeam, teamCount) {
    return mode === MODES.SHARED ? questionsPerTeam * teamCount : questionsPerTeam;
}

const isValidGroup = (game, groupId) => Number.isInteger(groupId) && groupId >= 1 && groupId <= groupCount(game);

// Crea un juego con sus equipos. Devuelve su id.
async function createGame(db, userId, {
    name,
    mode = MODES.LEVELS,
    teamCount = 3,
    questionsPerTeam = DEFAULT_QUESTIONS_PER_TEAM,
    questionSeconds = DEFAULT_QUESTION_SECONDS,
}) {
    const [result] = await db.query(
        'INSERT INTO games (user_id, name, mode, questions_per_team, question_seconds) VALUES (?, ?, ?, ?, ?)',
        [userId, name, mode, questionsPerTeam, questionSeconds]
    );
    const gameId = result.insertId;
    const teams = Array.from({ length: teamCount }, (_, index) => [
        gameId, index + 1, teamNameForColor(DEFAULT_COLOR_ORDER[index]), DEFAULT_COLOR_ORDER[index],
    ]);
    if (teams.length) {
        await db.query('INSERT INTO game_teams (game_id, position, name, color) VALUES ?', [teams]);
    }
    return gameId;
}

// Juego del usuario con sus equipos, o null si no existe o no es suyo
async function getGame(db, userId, gameId) {
    const [[game]] = await db.query(
        'SELECT id, name, mode, questions_per_team, question_seconds FROM games WHERE id = ? AND user_id = ?',
        [gameId, userId]
    );
    if (!game) return null;

    const [teams] = await db.query(
        'SELECT position, name, color FROM game_teams WHERE game_id = ? ORDER BY position',
        [game.id]
    );
    return {
        id: game.id,
        name: game.name,
        mode: game.mode,
        questionsPerTeam: game.questions_per_team,
        questionSeconds: game.question_seconds,
        teams: teams.map(team => ({
            position: team.position,
            name: team.name,
            color: team.color,
            hex: isTeamColor(team.color) ? TEAM_COLORS[team.color] : '#CCCCCC',
        })),
    };
}

// Primer juego del usuario. Si no tiene ninguno, se le crea uno por niveles con 3 equipos.
async function getDefaultGame(db, userId) {
    const [[first]] = await db.query('SELECT id FROM games WHERE user_id = ? ORDER BY id LIMIT 1', [userId]);
    const gameId = first ? first.id : await createGame(db, userId, { name: 'Mi juego' });
    return getGame(db, userId, gameId);
}

// Juegos del usuario con su número de equipos y de preguntas
async function listGames(db, userId) {
    const [rows] = await db.query(
        `SELECT g.id, g.name, g.mode, g.questions_per_team, g.question_seconds,
                (SELECT COUNT(*) FROM game_teams t WHERE t.game_id = g.id) AS team_count,
                (SELECT COUNT(*) FROM questions q WHERE q.game_id = g.id) AS question_count
         FROM games g WHERE g.user_id = ? ORDER BY g.id`,
        [userId]
    );
    const games = rows.map(row => ({
        id: row.id,
        name: row.name,
        mode: row.mode,
        questionsPerTeam: row.questions_per_team,
        questionSeconds: row.question_seconds,
        teamCount: Number(row.team_count),
        questionCount: Number(row.question_count),
        // Total de preguntas que caben en el juego (en individual, el número indicado)
        capacity: row.mode === MODES.INDIVIDUAL ? row.questions_per_team : row.questions_per_team * Number(row.team_count),
    }));
    for (const game of games) {
        game.problem = await playProblem(db, game);
    }
    return games;
}

// Motivo por el que no se puede jugar un juego, o null si se puede.
// Una ronda solo se cierra cuando han respondido todos los equipos: en un juego por niveles,
// un equipo sin preguntas dejaría todas las rondas abiertas.
async function playProblem(db, game) {
    if (isBankMode(game.mode)) {
        const [[{ total }]] = await db.query('SELECT COUNT(*) AS total FROM questions WHERE game_id = ?', [game.id]);
        return Number(total) === 0 ? 'El juego no tiene preguntas.' : null;
    }
    const [teams] = await db.query(
        `SELECT t.name, (SELECT COUNT(*) FROM questions q WHERE q.game_id = t.game_id AND q.group_id = t.position) AS total
         FROM game_teams t WHERE t.game_id = ? ORDER BY t.position`,
        [game.id]
    );
    const empty = teams.filter(team => Number(team.total) === 0).map(team => team.name);
    if (empty.length === teams.length) return 'El juego no tiene preguntas.';
    if (empty.length === 1) return `${empty[0]} no tiene preguntas.`;
    if (empty.length > 1) return `${empty.join(', ')} no tienen preguntas.`;
    return null;
}

// Valida la configuración de un juego recibida del navegador.
// Devuelve { error } o { settings: { name, mode, questionsPerTeam, questionSeconds, teams: [{ name, color }] } }
function validateGameSettings(body) {
    const text = (value) => (typeof value === 'string' ? value.trim() : '');
    const name = text(body.name);
    const mode = body.mode;
    const questionsPerTeam = Number(body.questionsPerTeam);
    // Sin tiempo indicado, el de siempre: 1 minuto
    const questionSeconds = body.questionSeconds === undefined ? DEFAULT_QUESTION_SECONDS : Number(body.questionSeconds);
    const teams = Array.isArray(body.teams)
        ? body.teams.map(team => ({ name: text(team && team.name), color: team && team.color }))
        : [];

    if (!name || name.length > 100) {
        return { error: 'El nombre del juego es obligatorio (máximo 100 caracteres).' };
    }
    if (!Object.values(MODES).includes(mode)) {
        return { error: 'Elige un modo de juego válido.' };
    }
    if (!isValidQuestionSeconds(questionSeconds)) {
        return { error: `El tiempo por pregunta debe estar entre ${MIN_QUESTION_SECONDS} y ${MAX_QUESTION_SECONDS} segundos.` };
    }
    // Individual: sin equipos; el número de preguntas es el total del juego
    if (mode === MODES.INDIVIDUAL) {
        if (!Number.isInteger(questionsPerTeam) || questionsPerTeam < 1 || questionsPerTeam > MAX_INDIVIDUAL_QUESTIONS) {
            return { error: `El número de preguntas debe estar entre 1 y ${MAX_INDIVIDUAL_QUESTIONS}.` };
        }
        return { settings: { name, mode, questionsPerTeam, questionSeconds, teams: [] } };
    }
    if (!Number.isInteger(questionsPerTeam) || questionsPerTeam < 1 || questionsPerTeam > MAX_QUESTIONS_PER_TEAM) {
        return { error: `Las preguntas por equipo deben estar entre 1 y ${MAX_QUESTIONS_PER_TEAM}.` };
    }
    if (teams.length < MIN_TEAMS || teams.length > MAX_TEAMS) {
        return { error: `El juego debe tener entre ${MIN_TEAMS} y ${MAX_TEAMS} equipos.` };
    }
    if (teams.some(team => !team.name || team.name.length > 50)) {
        return { error: 'Cada equipo necesita un nombre (máximo 50 caracteres).' };
    }
    if (new Set(teams.map(team => team.name.toLowerCase())).size !== teams.length) {
        return { error: 'Dos equipos no pueden tener el mismo nombre.' };
    }
    if (teams.some(team => !isTeamColor(team.color))) {
        return { error: 'Elige un color válido para cada equipo.' };
    }
    if (new Set(teams.map(team => team.color)).size !== teams.length) {
        return { error: 'Cada equipo debe tener un color distinto.' };
    }
    return { settings: { name, mode, questionsPerTeam, questionSeconds, teams } };
}

// Coloca las preguntas de un juego en sus nuevos grupos y posiciones.
// `placements` es un Map id -> { group, number }. Debe ejecutarse dentro de una transacción.
async function placeQuestions(connection, gameId, placements) {
    if (!placements.size) return;
    // 1. Posiciones temporales negativas y únicas para no chocar con la restricción de unicidad
    await connection.query('UPDATE questions SET number = -id WHERE game_id = ?', [gameId]);
    // 2. Grupo y posición finales en una sola consulta
    const ids = [...placements.keys()];
    const groupCases = ids.map(() => 'WHEN ? THEN ?').join(' ');
    const numberCases = ids.map(() => 'WHEN ? THEN ?').join(' ');
    await connection.query(
        `UPDATE questions
         SET group_id = CASE id ${groupCases} END, number = CASE id ${numberCases} END
         WHERE game_id = ? AND id IN (?)`,
        [
            ...ids.flatMap(id => [id, placements.get(id).group]),
            ...ids.flatMap(id => [id, placements.get(id).number]),
            gameId,
            ids,
        ]
    );
}

// Calcula dónde queda cada pregunta con la nueva configuración del juego.
// Devuelve { error } si no caben o si se quitaría un equipo que todavía tiene preguntas.
// Las preguntas conservan su orden y quedan numeradas sin huecos.
function planQuestionPlacement(game, settings, questions) {
    const placements = new Map();
    const teamCount = settings.teams.length;
    const perTeam = settings.questionsPerTeam;
    // questions viene ordenado por grupo y posición

    if (isBankMode(settings.mode)) {
        const capacity = capacityOf(settings.mode, perTeam, teamCount);
        if (questions.length > capacity) {
            return { error: `El juego tiene ${questions.length} preguntas y con esta configuración solo caben ${capacity}.` };
        }
        questions.forEach((question, index) => placements.set(question.id, { group: 1, number: index + 1 }));
        return { placements };
    }

    if (isBankMode(game.mode)) {
        // De banco común a por niveles: se reparten en orden, llenando un equipo tras otro
        if (questions.length > perTeam * teamCount) {
            return { error: `El juego tiene ${questions.length} preguntas y con esta configuración solo caben ${perTeam * teamCount}.` };
        }
        questions.forEach((question, index) => placements.set(question.id, {
            group: Math.floor(index / perTeam) + 1,
            number: (index % perTeam) + 1,
        }));
        return { placements };
    }

    // Por niveles a por niveles: cada pregunta se queda en su grupo
    const byGroup = new Map();
    questions.forEach(question => {
        if (!byGroup.has(question.group_id)) byGroup.set(question.group_id, []);
        byGroup.get(question.group_id).push(question.id);
    });
    for (const [groupId, ids] of byGroup) {
        const teamName = game.teams[groupId - 1] ? game.teams[groupId - 1].name : `el equipo ${groupId}`;
        if (groupId > teamCount) {
            return { error: `${teamName} tiene ${ids.length} pregunta(s). Muévelas a otro equipo o bórralas antes de quitarlo.` };
        }
        if (ids.length > perTeam) {
            return { error: `${teamName} tiene ${ids.length} preguntas y el nuevo límite por equipo es ${perTeam}.` };
        }
        ids.forEach((id, index) => placements.set(id, { group: groupId, number: index + 1 }));
    }
    return { placements };
}

// Primera posición libre del grupo, o null si el grupo está completo
async function findFreeNumber(db, game, groupId) {
    const [rows] = await db.query(
        'SELECT number FROM questions WHERE game_id = ? AND group_id = ?',
        [game.id, groupId]
    );
    const used = new Set(rows.map(row => row.number));
    for (let number = 1; number <= groupCapacity(game); number++) {
        if (!used.has(number)) return number;
    }
    return null;
}

// ===============================
// ESTADO DE LA PARTIDA (en la sesión)
// ===============================
//
// req.session.game = {
//     version, gameId, mode, teamCount,
//     chosen,  // false si la partida se empezó sola con el juego por defecto
//     started, // false mientras se presenta el juego (antes de pulsar Comenzar o abrir una pregunta)
//     turn,    // índice del equipo al que le toca responder (antes de saltar equipos sin preguntas)
//     answered: { [questionId]: { team, correct } },  // team = índice del equipo (0, 1, ...)
//     scoresByRound: [[puntos equipo 1, puntos equipo 2, ...], ...],
//     currentRound: [...], answersThisRound: [...],
// }

const STATE_VERSION = 3;

function newGameState(game, chosen = false) {
    const zeros = () => game.teams.map(() => 0); // sin equipos (individual): listas vacías
    return {
        version: STATE_VERSION,
        gameId: game.id,
        mode: game.mode,
        teamCount: game.teams.length,
        chosen,
        started: false,
        turn: 0,
        answered: {},
        scoresByRound: [],
        currentRound: zeros(),
        answersThisRound: zeros(),
    };
}

// Juego y estado de la partida en curso. Si no hay partida, si es de una versión anterior
// de la aplicación o si el juego cambió de modo o de equipos o ya no existe, empieza una nueva.
async function loadGameState(db, req) {
    const state = req.session.game;
    let game = null;

    if (state && state.version === STATE_VERSION) {
        game = await getGame(db, req.user.id, state.gameId);
        if (game && game.teams.length === state.teamCount && game.mode === state.mode) {
            return { game, state };
        }
    }

    // Si el juego sigue existiendo (solo cambió), se conserva y se mantiene como elegido
    const chosen = Boolean(game && state.chosen);
    game = game || await getDefaultGame(db, req.user.id);
    req.session.game = newGameState(game, chosen);
    return { game, state: req.session.game };
}

// Equipo que responde una pregunta: en banco común, el que tiene el turno;
// por niveles, el dueño del grupo de la pregunta. Devuelve -1 si no corresponde a ningún equipo.
function answeringTeam(state, question) {
    const team = state.mode === MODES.SHARED ? state.turn : question.group_id - 1;
    return Number.isInteger(team) && team >= 0 && team < state.teamCount ? team : -1;
}

// Registra una respuesta, cierra la ronda cuando todos los equipos han respondido
// la misma cantidad de preguntas y pasa el turno al equipo siguiente al que respondió
// Modo individual: la pregunta solo queda respondida, sin equipo, resultado ni rondas
function recordIndividualAnswer(state, questionId) {
    state.answered[questionId] = { team: null, correct: null };
}

function recordAnswer(state, questionId, team, correct) {
    state.answered[questionId] = { team, correct };
    state.currentRound[team] += correct ? 1 : 0;
    state.answersThisRound[team] += 1;

    const answers = state.answersThisRound;
    if (answers.every(count => count > 0 && count === answers[0])) {
        state.scoresByRound.push([...state.currentRound]);
        state.currentRound = state.currentRound.map(() => 0);
        state.answersThisRound = state.answersThisRound.map(() => 0);
    }
    state.turn = (team + 1) % state.teamCount;
}

// La partida empezó si se pulsó Comenzar (o se abrió o respondió una pregunta, que también la marcan)
// (las partidas guardadas antes de existir la presentación no tienen `started`)
const hasStarted = (state) => Boolean(state.started);

// Equipo al que le toca, o null si ya no quedan preguntas por responder.
// Se salta a los equipos que no tienen preguntas libres: por niveles, los que terminaron su grupo.
// `questions` son las preguntas del juego ({ id, group_id }).
function currentTurn(state, questions) {
    const free = questions.filter(question => !state.answered[question.id]);
    const hasQuestions = (team) => (state.mode === MODES.SHARED
        ? free.length > 0
        : free.some(question => question.group_id - 1 === team));
    const start = Number.isInteger(state.turn) ? state.turn : 0;
    for (let offset = 0; offset < state.teamCount; offset++) {
        const team = (start + offset) % state.teamCount;
        if (hasQuestions(team)) return team;
    }
    return null;
}

// Datos del juego que necesita el tablero
const publicGame = (game) => ({
    id: game.id,
    name: game.name,
    mode: game.mode,
    questionSeconds: game.questionSeconds,
    teams: game.teams.map(({ name, hex }) => ({ name, color: hex })),
});

module.exports = {
    MODES,
    isBankMode,
    MAX_INDIVIDUAL_QUESTIONS,
    DEFAULT_INDIVIDUAL_QUESTIONS,
    capacityOf,
    recordIndividualAnswer,
    MIN_TEAMS,
    MAX_TEAMS,
    DEFAULT_QUESTIONS_PER_TEAM,
    MAX_QUESTIONS_PER_TEAM,
    DEFAULT_QUESTION_SECONDS,
    MIN_QUESTION_SECONDS,
    MAX_QUESTION_SECONDS,
    QUESTION_SECONDS_OPTIONS,
    isValidQuestionSeconds,
    TEAM_COLORS,
    DEFAULT_COLOR_ORDER,
    teamNameForColor,
    isValidGroup,
    createGame,
    getGame,
    getDefaultGame,
    listGames,
    playProblem,
    validateGameSettings,
    planQuestionPlacement,
    placeQuestions,
    findFreeNumber,
    loadGameState,
    newGameState,
    answeringTeam,
    recordAnswer,
    currentTurn,
    hasStarted,
    publicGame,
};
