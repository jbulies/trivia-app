// SPDX-FileCopyrightText: 2026 jbulies
// SPDX-License-Identifier: AGPL-3.0-or-later

// Games, teams and match state
//
// Each user has one or more games. A game has a mode:
// - 'levels' (by level): 2 to 4 teams, each with its own group of questions
//   (group_id = team position). Questions never change group unless the user decides so.
// - 'shared' (shared bank): 2 to 4 teams; all questions are in group 1.
// - 'individual': for seminars and oral assessments. No teams, turns or scoreboard: each
//   question is only marked as answered (the teacher grades on their own). Group 1.
// In the modes with teams the app keeps the turn: after each answer it is the next team's turn.
// In the questions table, `number` is the position of the question within its group (1, 2, 3...).
// In individual mode, `questions_per_team` is the maximum number of questions in the game.
//
// Functions that produce text for the user receive `t`, the translator of the request (lib/i18n.js).

const MODES = { LEVELS: 'levels', SHARED: 'shared', INDIVIDUAL: 'individual' };
// Modes with a single question bank (group 1)
const isBankMode = (mode) => mode === MODES.SHARED || mode === MODES.INDIVIDUAL;
const MAX_INDIVIDUAL_QUESTIONS = 60;
const DEFAULT_INDIVIDUAL_QUESTIONS = 36;
const MIN_TEAMS = 2;
const MAX_TEAMS = 4;
const DEFAULT_QUESTIONS_PER_TEAM = 12;
const MAX_QUESTIONS_PER_TEAM = 30;
// Time to answer each question, in seconds: the teacher sets it for the whole game
const DEFAULT_QUESTION_SECONDS = 60;
const MIN_QUESTION_SECONDS = 10;
const MAX_QUESTION_SECONDS = 600;
// Values offered by the games page (the server accepts any value between the minimum and the maximum)
const QUESTION_SECONDS_OPTIONS = [15, 20, 30, 45, 60, 90, 120, 180, 300];
const isValidQuestionSeconds = (seconds) => Number.isInteger(seconds)
    && seconds >= MIN_QUESTION_SECONDS && seconds <= MAX_QUESTION_SECONDS;

// Team colors (no green or dark red, which mark correct and wrong answers).
// Slightly muted tones: on large tiles and on a projector pure colors are dazzling.
// Dark text passes 4.5:1 on yellow, red and blue; white text on purple.
// The keys (Spanish color names) are stored in the database and in game files; the names
// shown to the user come from the locale files (colors.*).
const TEAM_COLORS = {
    amarillo: '#F2C94C',
    rojo: '#E25950',
    azul: '#4794E1',
    morado: '#8E44AD',
};
const DEFAULT_COLOR_ORDER = ['amarillo', 'rojo', 'azul', 'morado'];

// Own keys only: 'constructor' or '__proto__' never count as valid colors
const isTeamColor = (color) => typeof color === 'string' && Object.hasOwn(TEAM_COLORS, color);

// Default team name: the one of its color ("Red Team"), as teams are called in the classroom
const teamNameForColor = (color, t) => t(`teamNames.${color}`);

// Number of question groups in the game
const groupCount = (game) => (isBankMode(game.mode) ? 1 : game.teams.length);

// How many questions fit in each group
const groupCapacity = (game) => capacityOf(game.mode, game.questionsPerTeam, game.teams.length);

// Questions that fit in a game: by level, per group
function capacityOf(mode, questionsPerTeam, teamCount) {
    return mode === MODES.SHARED ? questionsPerTeam * teamCount : questionsPerTeam;
}

const isValidGroup = (game, groupId) => Number.isInteger(groupId) && groupId >= 1 && groupId <= groupCount(game);

// Creates a game with its teams, named in the user's language. Returns its id.
async function createGame(db, userId, t, {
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
        gameId, index + 1, teamNameForColor(DEFAULT_COLOR_ORDER[index], t), DEFAULT_COLOR_ORDER[index],
    ]);
    if (teams.length) {
        await db.query('INSERT INTO game_teams (game_id, position, name, color) VALUES ?', [teams]);
    }
    return gameId;
}

// The user's game with its teams, or null if it does not exist or is not theirs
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

// The user's first game. If they have none, a by-level game with 3 teams is created.
async function getDefaultGame(db, userId, t) {
    const [[first]] = await db.query('SELECT id FROM games WHERE user_id = ? ORDER BY id LIMIT 1', [userId]);
    const gameId = first ? first.id : await createGame(db, userId, t, { name: t('defaults.gameName') });
    return getGame(db, userId, gameId);
}

// The user's games with their number of teams and questions
async function listGames(db, userId, t) {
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
        // Total questions that fit in the game (in individual mode, the number set)
        capacity: row.mode === MODES.INDIVIDUAL ? row.questions_per_team : row.questions_per_team * Number(row.team_count),
    }));
    for (const game of games) {
        game.problem = await playProblem(db, game, t);
    }
    return games;
}

// Why a game cannot be played, or null if it can.
// A round only closes once every team has answered: in a by-level game,
// a team without questions would leave every round open.
async function playProblem(db, game, t) {
    if (isBankMode(game.mode)) {
        const [[{ total }]] = await db.query('SELECT COUNT(*) AS total FROM questions WHERE game_id = ?', [game.id]);
        return Number(total) === 0 ? t('errors.noQuestions') : null;
    }
    const [teams] = await db.query(
        `SELECT t.name, (SELECT COUNT(*) FROM questions q WHERE q.game_id = t.game_id AND q.group_id = t.position) AS total
         FROM game_teams t WHERE t.game_id = ? ORDER BY t.position`,
        [game.id]
    );
    const empty = teams.filter(team => Number(team.total) === 0).map(team => team.name);
    if (empty.length === teams.length) return t('errors.noQuestions');
    if (empty.length === 1) return t('errors.teamWithoutQuestions', { names: empty[0] });
    if (empty.length > 1) return t('errors.teamsWithoutQuestions', { names: t.list(empty) });
    return null;
}

// Validates game settings received from the browser.
// Returns { error } or { settings: { name, mode, questionsPerTeam, questionSeconds, teams: [{ name, color }] } }
function validateGameSettings(body, t) {
    const text = (value) => (typeof value === 'string' ? value.trim() : '');
    const name = text(body.name);
    const mode = body.mode;
    const questionsPerTeam = Number(body.questionsPerTeam);
    // Without a time, the usual one: 1 minute
    const questionSeconds = body.questionSeconds === undefined ? DEFAULT_QUESTION_SECONDS : Number(body.questionSeconds);
    const teams = Array.isArray(body.teams)
        ? body.teams.map(team => ({ name: text(team && team.name), color: team && team.color }))
        : [];

    if (!name || name.length > 100) {
        return { error: t('errors.gameName') };
    }
    if (!Object.values(MODES).includes(mode)) {
        return { error: t('errors.gameMode') };
    }
    if (!isValidQuestionSeconds(questionSeconds)) {
        return { error: t('errors.questionSeconds', { min: MIN_QUESTION_SECONDS, max: MAX_QUESTION_SECONDS }) };
    }
    // Individual: no teams; the number of questions is the game total
    if (mode === MODES.INDIVIDUAL) {
        if (!Number.isInteger(questionsPerTeam) || questionsPerTeam < 1 || questionsPerTeam > MAX_INDIVIDUAL_QUESTIONS) {
            return { error: t('errors.individualQuestions', { max: MAX_INDIVIDUAL_QUESTIONS }) };
        }
        return { settings: { name, mode, questionsPerTeam, questionSeconds, teams: [] } };
    }
    if (!Number.isInteger(questionsPerTeam) || questionsPerTeam < 1 || questionsPerTeam > MAX_QUESTIONS_PER_TEAM) {
        return { error: t('errors.questionsPerTeam', { max: MAX_QUESTIONS_PER_TEAM }) };
    }
    if (teams.length < MIN_TEAMS || teams.length > MAX_TEAMS) {
        return { error: t('errors.teamCount', { min: MIN_TEAMS, max: MAX_TEAMS }) };
    }
    if (teams.some(team => !team.name || team.name.length > 50)) {
        return { error: t('errors.teamName') };
    }
    if (new Set(teams.map(team => team.name.toLowerCase())).size !== teams.length) {
        return { error: t('errors.teamNameRepeated') };
    }
    if (teams.some(team => !isTeamColor(team.color))) {
        return { error: t('errors.teamColor') };
    }
    if (new Set(teams.map(team => team.color)).size !== teams.length) {
        return { error: t('errors.teamColorRepeated') };
    }
    return { settings: { name, mode, questionsPerTeam, questionSeconds, teams } };
}

// Moves the questions of a game to their new groups and positions.
// `placements` is a Map id -> { group, number }. Must run inside a transaction.
async function placeQuestions(connection, gameId, placements) {
    if (!placements.size) return;
    // 1. Unique negative temporary positions, so the unique constraint is never hit
    await connection.query('UPDATE questions SET number = -id WHERE game_id = ?', [gameId]);
    // 2. Final group and position in a single query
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

// Works out where each question goes with the new game settings.
// Returns { error } if they do not fit or if a team that still has questions would be removed.
// Questions keep their order and are numbered without gaps.
function planQuestionPlacement(game, settings, questions, t) {
    const placements = new Map();
    const teamCount = settings.teams.length;
    const perTeam = settings.questionsPerTeam;
    // questions comes sorted by group and position

    if (isBankMode(settings.mode)) {
        const capacity = capacityOf(settings.mode, perTeam, teamCount);
        if (questions.length > capacity) {
            return { error: t('errors.tooManyQuestions', { count: questions.length, capacity }) };
        }
        questions.forEach((question, index) => placements.set(question.id, { group: 1, number: index + 1 }));
        return { placements };
    }

    if (isBankMode(game.mode)) {
        // From a single bank to by level: shared out in order, filling one team after another
        if (questions.length > perTeam * teamCount) {
            return { error: t('errors.tooManyQuestions', { count: questions.length, capacity: perTeam * teamCount }) };
        }
        questions.forEach((question, index) => placements.set(question.id, {
            group: Math.floor(index / perTeam) + 1,
            number: (index % perTeam) + 1,
        }));
        return { placements };
    }

    // By level to by level: each question stays in its group
    const byGroup = new Map();
    questions.forEach(question => {
        if (!byGroup.has(question.group_id)) byGroup.set(question.group_id, []);
        byGroup.get(question.group_id).push(question.id);
    });
    for (const [groupId, ids] of byGroup) {
        const teamName = game.teams[groupId - 1] ? game.teams[groupId - 1].name : t('errors.teamFallback', { number: groupId });
        if (groupId > teamCount) {
            return { error: t('errors.removeTeamWithQuestions', { name: teamName, count: ids.length }) };
        }
        if (ids.length > perTeam) {
            return { error: t('errors.teamOverLimit', { name: teamName, count: ids.length, limit: perTeam }) };
        }
        ids.forEach((id, index) => placements.set(id, { group: groupId, number: index + 1 }));
    }
    return { placements };
}

// First free position in the group, or null if the group is full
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
// MATCH STATE (in the session)
// ===============================
//
// req.session.game = {
//     version, gameId, mode, teamCount,
//     chosen,  // false if the match started on its own with the default game
//     started, // false while the game is being presented (before pressing Start or opening a question)
//     turn,    // index of the team whose turn it is (before skipping teams without questions)
//     answered: { [questionId]: { team, correct } },  // team = team index (0, 1, ...)
//     scoresByRound: [[team 1 points, team 2 points, ...], ...],
//     currentRound: [...], answersThisRound: [...],
// }

const STATE_VERSION = 3;

function newGameState(game, chosen = false) {
    const zeros = () => game.teams.map(() => 0); // no teams (individual): empty lists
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

// Game and state of the current match. If there is no match, if it comes from an earlier version
// of the application, or if the game changed mode or teams or no longer exists, a new one starts.
async function loadGameState(db, req) {
    const state = req.session.game;
    let game = null;

    if (state && state.version === STATE_VERSION) {
        game = await getGame(db, req.user.id, state.gameId);
        if (game && game.teams.length === state.teamCount && game.mode === state.mode) {
            return { game, state };
        }
    }

    // If the game still exists (it only changed), it is kept and stays chosen
    const chosen = Boolean(game && state.chosen);
    game = game || await getDefaultGame(db, req.user.id, req.t);
    req.session.game = newGameState(game, chosen);
    return { game, state: req.session.game };
}

// Team that answers a question: in the shared bank, the team whose turn it is;
// by level, the owner of the question's group. Returns -1 if it belongs to no team.
function answeringTeam(state, question) {
    const team = state.mode === MODES.SHARED ? state.turn : question.group_id - 1;
    return Number.isInteger(team) && team >= 0 && team < state.teamCount ? team : -1;
}

// Individual mode: the question is only marked as answered, with no team, result or rounds
function recordIndividualAnswer(state, questionId) {
    state.answered[questionId] = { team: null, correct: null };
}

// Records an answer, closes the round once every team has answered the same number
// of questions and passes the turn to the team after the one that answered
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

// The match started if Start was pressed (opening or answering a question also marks it)
// (matches saved before the presentation existed have no `started`)
const hasStarted = (state) => Boolean(state.started);

// Team whose turn it is, or null if no questions are left.
// Teams without free questions are skipped: by level, the ones that finished their group.
// `questions` are the game's questions ({ id, group_id }).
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

// Game data the board needs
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
