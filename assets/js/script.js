// SPDX-FileCopyrightText: 2026 jbulies
// SPDX-License-Identifier: AGPL-3.0-or-later

// ===============================
// TRANSLATIONS
// ===============================
// The page brings the texts in the user's language (window.I18N, from views/partials/header.ejs).
// t(key, params) works like the server's: {name} placeholders and plural forms chosen with `count`.
const I18N = window.I18N || { lang: document.documentElement.lang || 'en', strings: {} };
const LANG = I18N.lang;
const pluralRules = new Intl.PluralRules(LANG);
const ordinalRules = new Intl.PluralRules(LANG, { type: 'ordinal' });

function t(key, params = {}) {
    let value = I18N.strings[key];
    if (value === undefined) return key;
    if (value && typeof value === 'object' && typeof params.count === 'number') {
        const form = (params.ordinal ? ordinalRules : pluralRules).select(params.count);
        value = value[form] ?? value.other;
    }
    return String(value).replace(/\{(\w+)\}/g, (match, name) => (params[name] !== undefined ? String(params[name]) : match));
}

// "A, B and C" in the user's language
const joinList = (items) => new Intl.ListFormat(LANG, { style: 'long', type: 'conjunction' }).format(items.map(String));
const formatPercent = (fraction) => new Intl.NumberFormat(LANG, { style: 'percent', maximumFractionDigits: 0 }).format(fraction);

// ===============================
// SHARED HELPERS
// ===============================

// Makes a request and returns the response as JSON.
// If the session has expired, goes to the sign-in page.
async function requestJson(url, options) {
    const response = await fetch(url, options);
    const redirectedToLogin = response.redirected && new URL(response.url).pathname === '/login';

    if (response.status === 401 || redirectedToLogin) {
        window.location.href = '/login';
        throw new Error(t('sessionExpired'));
    }

    try {
        return await response.json();
    } catch {
        throw new Error(t('unexpectedResponse'));
    }
}

// ===============================
// FLOATING NOTICES
// ===============================
// They appear at the bottom right and go away on their own (errors stay longer). They pause while
// the mouse is over them. The region is aria-live, so screen readers announce them.
const NOTICE_KEY = 'trivia-notice';
const toastRegion = document.createElement('div');
toastRegion.className = 'toast-region';
toastRegion.setAttribute('aria-live', 'polite');
document.body.appendChild(toastRegion);

const TOAST_ICONS = {
    success: '<path d="M5 12.5l4.5 4.5L19 7.5" />',
    error: '<path d="M12 7.5v6M12 16.8v.2" /><circle cx="12" cy="12" r="9.5" />',
};

function notify(message, type = 'success') {
    const isSuccess = type === 'success';
    const toast = document.createElement('div');
    toast.className = `toast ${isSuccess ? 'is-success' : 'is-error'}`;
    toast.setAttribute('role', isSuccess ? 'status' : 'alert');
    toast.innerHTML = `<svg class="toast-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${TOAST_ICONS[isSuccess ? 'success' : 'error']}</svg>`
        + '<p class="toast-text"></p>'
        + `<button type="button" class="toast-close" aria-label="${t('closeNotice')}"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6 6l12 12M18 6L6 18" /></svg></button>`;
    toast.querySelector('.toast-text').textContent = message;

    const dismiss = () => {
        clearTimeout(toast.timer);
        toast.classList.add('is-leaving');
        setTimeout(() => toast.remove(), 200);
    };
    const schedule = () => { toast.timer = setTimeout(dismiss, isSuccess ? 5000 : 8000); };
    toast.querySelector('.toast-close').addEventListener('click', dismiss);
    toast.addEventListener('mouseenter', () => clearTimeout(toast.timer));
    toast.addEventListener('mouseleave', schedule);

    toastRegion.appendChild(toast);
    schedule();
}

// After a successful operation the page reloads to show the changes,
// and the notice appears once it has loaded again
function reloadWithNotice(message) {
    try { sessionStorage.setItem(NOTICE_KEY, message); } catch { /* sin sessionStorage: se recarga sin aviso */ }
    location.reload();
}

try {
    const pendingNotice = sessionStorage.getItem(NOTICE_KEY);
    if (pendingNotice) {
        sessionStorage.removeItem(NOTICE_KEY);
        notify(pendingNotice);
    }
} catch { /* sin sessionStorage */ }

// Result of an operation. If it succeeded, the page reloads with the notice.
// An error inside a dialog is shown in its box, next to the form, and the dialog stays
// open so nothing typed is lost; outside a dialog, as a floating notice.
function showMessageIn(boxId, textId, message, type = 'success') {
    if (type === 'success') {
        reloadWithNotice(message);
        return;
    }

    const box = document.getElementById(boxId);
    const text = document.getElementById(textId);
    if (!box || !text || !box.closest('.modal')) {
        notify(message, 'error');
        return;
    }

    text.textContent = message;
    box.style.display = 'block';
    box.classList.add('is-error');
    box.setAttribute('role', 'alert');

    clearTimeout(box.hideTimeout);
    box.hideTimeout = setTimeout(() => {
        box.style.display = 'none';
    }, 8000);
}

const showMessage = (message, type) => showMessageIn('messageBox', 'messageText', message, type);
const showModalMessage = (message, type) => showMessageIn('modalMessageBox', 'modalMessageText', message, type);
const showQuestionsMessage = (message, type) => showMessageIn('questionsMessageBox', 'questionsMessageText', message, type);
const showUsersMessage = (message, type) => showMessageIn('usersMessageBox', 'usersMessageText', message, type);
const showReorderMessage = (message, type) => showMessageIn('reorderMessageBox', 'reorderMessageText', message, type);

// ===============================
// DROPDOWN MENU
// ===============================
const dropdownToggle = document.querySelector('.dropdown-toggle');
const dropdownMenu = document.querySelector('.dropdown-menu');

if (dropdownToggle && dropdownMenu) {
    dropdownMenu.id = dropdownMenu.id || 'appMenu';
    dropdownToggle.setAttribute('aria-controls', dropdownMenu.id);
    dropdownToggle.setAttribute('aria-expanded', 'false');

    const setMenuOpen = (open) => {
        dropdownMenu.style.display = open ? 'block' : 'none';
        dropdownToggle.setAttribute('aria-expanded', String(open));
    };
    const menuIsOpen = () => dropdownMenu.style.display === 'block';

    dropdownToggle.addEventListener('click', (event) => {
        event.stopPropagation();
        setMenuOpen(!menuIsOpen());
        // Opened with the keyboard (Enter or Space): focus moves to the first entry
        if (menuIsOpen() && event.detail === 0) {
            const first = [...dropdownMenu.querySelectorAll('a')].find(link => link.getClientRects().length > 0);
            if (first) first.focus();
        }
    });

    window.addEventListener('click', (event) => {
        if (menuIsOpen() && !event.target.closest('.dropdown-toggle') && !event.target.closest('.dropdown-menu')) {
            setMenuOpen(false);
        }
    });

    // Escape closes the menu and returns focus to the button
    document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && menuIsOpen()) {
            setMenuOpen(false);
            dropdownToggle.focus();
        }
    });

    // Hides the menu when an entry is chosen
    dropdownMenu.addEventListener('click', (event) => {
        // Menu actions are links to "#" handled by script.js; the language links do navigate
        if (event.target.closest('a[href="#"]')) {
            event.preventDefault();
        }
        setMenuOpen(false);
    });
}

// ===============================
// DIALOGS
// ===============================
// A button with data-open-modal="id" opens that dialog; the × and the data-close-modal buttons
// (Cancel) close it, as does the Escape key. When it opens, focus goes to the first field and
// does not leave the dialog with Tab; when it closes, focus returns to the button that opened it.
const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';
const openModals = [];

// Screen readers announce each dialog with its title
document.querySelectorAll('.modal-content').forEach((content, index) => {
    if (content.hasAttribute('role')) return;
    content.setAttribute('role', 'dialog');
    content.setAttribute('aria-modal', 'true');
    const title = content.querySelector('h2, h3');
    if (title) {
        title.id = title.id || `modalTitle${index}`;
        content.setAttribute('aria-labelledby', title.id);
    }
});

function isVisible(element) {
    return element.offsetParent !== null || element.getClientRects().length > 0;
}

function openModal(modal, focusTarget) {
    if (!openModals.includes(modal)) {
        modal.returnFocus = document.activeElement;
        openModals.push(modal);
    }
    modal.style.display = 'block';
    // The first visible field (the rich text editor hides its textarea)
    const target = focusTarget
        || [...modal.querySelectorAll('input[type="text"]:not([disabled]), input[type="file"], select:not([disabled]), textarea, input[type="radio"]:checked:not([disabled])')].find(isVisible)
        || [...modal.querySelectorAll(FOCUSABLE)].find(isVisible);
    if (target) target.focus();
}

function closeModal(modal) {
    if (!modal) return;
    modal.style.display = 'none';
    const index = openModals.indexOf(modal);
    if (index === -1) return;
    openModals.splice(index, 1);

    // Focus returns to whatever opened the dialog; if that was inside a "…" menu that is now closed, to the menu
    let back = modal.returnFocus;
    const closedMenu = back && back.closest && back.closest('details:not([open])');
    if (closedMenu) back = closedMenu.querySelector('summary');
    if (back && document.contains(back) && typeof back.focus === 'function') back.focus();
}

document.querySelectorAll('[data-open-modal]').forEach(button => {
    button.addEventListener('click', () => {
        const modal = document.getElementById(button.dataset.openModal);
        if (modal) openModal(modal);
    });
});

document.querySelectorAll('.modal .close, .modal [data-close-modal]').forEach(button => {
    button.addEventListener('click', () => closeModal(button.closest('.modal')));
});

document.addEventListener('keydown', (event) => {
    const top = openModals[openModals.length - 1];
    if (!top) return;

    // Escape closes only the top dialog (e.g. the confirmation, not the form below it)
    if (event.key === 'Escape') {
        event.preventDefault();
        if (top.onCancel) top.onCancel();
        else closeModal(top);
        return;
    }

    // Tab does not leave the dialog
    if (event.key === 'Tab') {
        const items = [...top.querySelectorAll(FOCUSABLE)].filter(isVisible);
        if (!items.length) return;
        const first = items[0];
        const last = items[items.length - 1];
        if (!top.contains(document.activeElement)) {
            event.preventDefault();
            first.focus();
        } else if (event.shiftKey && document.activeElement === first) {
            event.preventDefault();
            last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first.focus();
        }
    }
});

// Our own confirmation instead of confirm(): returns a promise that resolves to true if accepted.
// For destructive actions the button is red and focus starts on Cancel.
const confirmModal = document.createElement('div');
confirmModal.id = 'confirmDialog';
confirmModal.className = 'modal confirm-modal';
confirmModal.innerHTML = `
    <div class="modal-content confirm-content" role="alertdialog" aria-modal="true" aria-labelledby="confirmTitle" aria-describedby="confirmMessage">
        <span class="confirm-icon" aria-hidden="true"><svg viewBox="0 0 24 24" focusable="false"><path d="M12 8v5M12 16.3v.2" /><path d="M10.3 3.9L2.6 17.5A2 2 0 0 0 4.3 20.5h15.4a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" /></svg></span>
        <div class="confirm-body">
            <h3 id="confirmTitle"></h3>
            <p id="confirmMessage"></p>
        </div>
        <div class="modal-actions">
            <button type="button" id="confirmCancel" class="secondary-button">${t('cancel')}</button>
            <button type="button" id="confirmAccept"></button>
        </div>
    </div>`;
document.body.appendChild(confirmModal);

function confirmDialog({ title, message, confirmText = t('continue'), danger = false }) {
    return new Promise(resolve => {
        const accept = document.getElementById('confirmAccept');
        const cancel = document.getElementById('confirmCancel');
        document.getElementById('confirmTitle').textContent = title;
        document.getElementById('confirmMessage').textContent = message;
        accept.textContent = confirmText;
        accept.className = danger ? 'danger-button' : '';
        confirmModal.classList.toggle('is-danger', danger);

        const finish = (result) => {
            accept.onclick = null;
            cancel.onclick = null;
            confirmModal.onCancel = null;
            confirmModal.onclick = null;
            closeModal(confirmModal);
            resolve(result);
        };
        accept.onclick = () => finish(true);
        cancel.onclick = () => finish(false);
        confirmModal.onCancel = () => finish(false);
        // Clicking outside the box also cancels
        confirmModal.onclick = (event) => { if (event.target === confirmModal) finish(false); };

        openModal(confirmModal, danger ? cancel : accept);
    });
}

// Row "…" menus (<details>): they close when clicking outside or opening another one
document.addEventListener('click', (event) => {
    document.querySelectorAll('details.row-menu[open]').forEach(menu => {
        if (!menu.contains(event.target)) menu.removeAttribute('open');
    });
});

// ===============================
// MAIN PAGE LOGIC (index.ejs)
// ===============================
const mainDiv = document.getElementById('main');
const questionPage = document.getElementById('questionPage');

if (mainDiv && questionPage) {
    const boardView = document.getElementById('boardView');
    const boardCard = mainDiv.parentElement;
    const scorePage = document.getElementById('scorePage');
    const questionText = document.getElementById('questionText');
    const questionImage = document.getElementById('questionImage');
    const questionNumber = document.getElementById('questionNumber');
    const answerText = document.getElementById('answerText');
    const answerContent = document.getElementById('answerContent');
    const showAnswerButton = document.getElementById('showAnswer');
    const correctAnswerBtn = document.getElementById('correctAnswer');
    const wrongAnswerBtn = document.getElementById('wrongAnswer');
    const doneAnswerBtn = document.getElementById('doneAnswer');
    const scoreButtonLink = document.getElementById('scoreButton');
    const scoreMenuItem = scoreButtonLink ? scoreButtonLink.closest('li') : null;
    const timeUpSound = document.getElementById('timeUpSound');
    const timeLeftElement = document.getElementById('timeLeft');
    const timeUnitElement = document.getElementById('timeUnit');
    const timerProgress = document.getElementById('timerProgress');
    const gameTitle = document.getElementById('gameTitle');
    const gameProblem = document.getElementById('gameProblem');
    const timerElement = document.getElementById('timer');

    const turnBar = document.getElementById('turnBar');
    const turnInfo = document.getElementById('turnInfo');
    const liveScore = document.getElementById('liveScore');
    const resultsView = document.getElementById('resultsView');
    const resultsButton = document.getElementById('resultsButton');

    // Icons of the answered tiles (same stroke as the Correct and Wrong ones)
    const SVG_NS = 'http://www.w3.org/2000/svg';
    const RESULT_PATHS = {
        correct: ['M5 12.5l4.5 4.5L19 7.5'],
        wrong: ['M7 7l10 10', 'M17 7L7 17']
    };
    function resultIcon(correct) {
        const svg = document.createElementNS(SVG_NS, 'svg');
        svg.setAttribute('viewBox', '0 0 24 24');
        svg.setAttribute('aria-hidden', 'true');
        svg.setAttribute('focusable', 'false');
        svg.classList.add('result-icon');
        for (const d of RESULT_PATHS[correct ? 'correct' : 'wrong']) {
            const path = document.createElementNS(SVG_NS, 'path');
            path.setAttribute('d', d);
            svg.append(path);
        }
        return svg;
    }
    const DEFAULT_COLOR = '#CCCCCC';
    // Individual mode (seminars): a single color that belongs to no team
    const INDIVIDUAL_COLOR = '#455A64';
    // Timer color when no team is answering (an already answered question)
    const NEUTRAL_COLOR = '#1A7D62';

    let teams = [];             // Teams of the game: [{ name, color }]
    let currentGameId = null;   // Game of the current match
    let gameMode = 'levels';    // 'levels' (by level), 'shared' (shared bank) or 'individual'
    let playable = false;       // The game can be played and some questions are still unanswered
    let turn = null;            // Index of the team whose turn it is, or null when no questions are left
    let started = true;         // false while the game is presented, before pressing Start
    let questionsList = [];     // Questions on the board
    let scoresByRound = [];     // Closed rounds: [[team 1 points, team 2 points, ...], ...]
    let openRound = null;       // Open round: { points: [...], answers: [...] }
    let currentQuestion = null; // Open question
    let isSaving = false;       // Prevents saving the same answer twice
    let timerInterval;
    let questionSeconds = 60;   // Time to answer each question, set by the game
    let waveTimer = null;       // Color wave of the shared bank presentation
    let waveTeam = 0;           // Team whose color the wave is showing right now

    // Wave: every WAVE_HOLD ms the board turns to the next team's color, diagonally from the
    // top left corner; the whole sweep takes WAVE_SPREAD ms (plus a 2 s fade, in CSS)
    const WAVE_HOLD = 5000;
    const WAVE_SPREAD = 2500;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

    const teamColor = (team) => (teams[team] ? teams[team].color : DEFAULT_COLOR);
    const teamName = (team) => (teams[team] ? teams[team].name : '');
    const isShared = () => gameMode === 'shared';
    // Individual: no teams, turns or scoreboard; each question is only marked as answered
    const isIndividual = () => gameMode === 'individual';
    const hasTurn = () => turn !== null;
    const answeredCount = () => questionsList.filter(question => question.answered).length;
    const isFinished = () => questionsList.length > 0 && answeredCount() === questionsList.length;
    // Presentation: before starting, the board shows all its colors and the turn card shows
    // the game name with the Start button. Only if the game can be played.
    const isPresenting = () => !started && playable;
    // In the shared bank, the presentation is a wave that goes through the team colors.
    // Without animations (system preference), the tiles alternate the colors and stay still.
    const usesWave = () => isShared() && isPresenting() && !reducedMotion.matches;

    // Dark or white text on a color, whichever has more contrast (WCAG):
    // dark on yellow, red and blue; white on purple and slate (colors in lib/game.js)
    const INK_ON_COLOR = '#102028';
    function textColorFor(hex) {
        const luminance = (color) => {
            const [r, g, b] = [1, 3, 5].map(i => {
                const c = parseInt(color.slice(i, i + 2), 16) / 255;
                return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
            });
            return 0.2126 * r + 0.7152 * g + 0.0722 * b;
        };
        const background = luminance(hex);
        const onDark = (background + 0.05) / (luminance(INK_ON_COLOR) + 0.05);
        const onWhite = 1.05 / (background + 0.05);
        return onDark >= onWhite ? INK_ON_COLOR : '#FFFFFF';
    }

    // Mixes a color with white: amount is the share of the color (0 = white, 1 = the color)
    const OFF_TURN_TINT = 0.3;
    const OFF_TURN_INK = '#3E4C55';
    const OFF_TURN_RING_TINT = 0.5;
    // Question just graded: it is not dimmed until its animation ends
    let settlingQuestion = null;
    const SETTLE_MS = 1100;
    function tint(hex, amount) {
        const channels = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
        return '#' + channels.map(c => Math.round(255 - (255 - c) * amount).toString(16).padStart(2, '0')).join('');
    }

    // Color and content of a tile.
    // Free: filled, with its number, in its team's color (by level) or the color of the team whose turn it is (shared bank).
    // By level, the free tiles of the teams without the turn look dimmed (but they can be opened).
    // Answered: empty (white background), with a ring in the color of the team that answered it
    // and a large correct or wrong icon instead of the number.
    function paintButton(question) {
        const button = question.button;
        const number = String(question.boardNumber);

        button.classList.toggle('answered', question.answered);
        button.classList.toggle('correct', question.answered && question.correct);
        button.classList.toggle('wrong', question.answered && !question.correct);
        button.classList.remove('just-answered');
        // By level, everything that is not the current team's is dimmed: its free tiles and also the
        // answered ones. The one just graded waits for its animation to end (settlingQuestion).
        const offTurn = !isShared() && !isIndividual() && hasTurn() && !isPresenting()
            && question.team !== turn && question !== settlingQuestion;
        button.classList.toggle('off-turn', offTurn);

        button.classList.toggle('plain', question.answered && isIndividual());
        button.style.color = '';

        if (isIndividual()) {
            // Free: slate with the number in white. Answered: outlined, with the number
            // in light gray and no correct or wrong mark (the teacher grades on their own)
            button.style.setProperty('--team', INDIVIDUAL_COLOR);
            button.style.backgroundColor = question.answered ? '' : INDIVIDUAL_COLOR;
            if (!question.answered) button.style.color = '#FFFFFF';
            button.replaceChildren(number);
            button.removeAttribute('title');
            button.setAttribute('aria-label', question.answered ? t('tileAnswered', { number }) : t('tile', { number }));
            return;
        }

        if (!question.answered) {
            button.style.removeProperty('--team');
            // In the shared bank, during the presentation: the wave color or, without animations,
            // the team colors alternating
            const colorTeam = !isShared() ? question.team
                : usesWave() ? waveTeam
                    : isPresenting() ? (question.boardNumber - 1) % teams.length
                        : turn;
            const color = teamColor(colorTeam);
            if (button.classList.contains('off-turn')) {
                // Dimmed: a light tone of the color and the number in dark gray, still readable from afar
                button.style.backgroundColor = tint(color, OFF_TURN_TINT);
                button.style.color = OFF_TURN_INK;
            } else {
                button.style.backgroundColor = color;
                button.style.color = textColorFor(color);
            }
            button.replaceChildren(number);
            button.removeAttribute('title');
            button.setAttribute('aria-label', t('tile', { number }));
        } else {
            button.style.backgroundColor = '';
            // Dimmed: the ring in a light tone of the team color (the icon is softened in CSS)
            const ring = teamColor(question.answeredBy);
            button.style.setProperty('--team', offTurn ? tint(ring, OFF_TURN_RING_TINT) : ring);
            button.replaceChildren(resultIcon(question.correct));
            button.title = t('tile', { number });
            button.setAttribute('aria-label', t(question.correct ? 'tileCorrect' : 'tileWrong', { number, team: teamName(question.answeredBy) }));
        }
    }

    // ----- Board size -----
    // On wide screens (projector) the board fills all the available height: the number of columns
    // that gives the largest tiles is chosen, preferring complete rows.
    // On narrow screens the tiles have a fixed size and the board grows downwards.
    const wideScreen = window.matchMedia('(min-width: 900px)');
    const TILE_MAX = 132;
    const TILE_MIN = 44;
    const TILE_SMALL = 64;
    const GAP_RATIO = 0.18; // gap between tiles, relative to their size

    function fitBoard() {
        const count = questionsList.length;
        if (!count || boardView.style.display === 'none') return;
        const style = getComputedStyle(boardCard);
        const width = boardCard.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
        if (width <= 0) return;

        // "Clean" columns: by level, each team starts on a new row (12, 12 and 12 in 6
        // columns are two rows per team); in the other modes, the last row is complete
        const blocks = [];
        questionsList.forEach((question, index) => {
            if (index > 0 && question.team === questionsList[index - 1].team) blocks[blocks.length - 1]++;
            else blocks.push(1);
        });
        const byTeam = gameMode === 'levels' && blocks.length > 1;
        const isClean = (c) => (byTeam ? blocks.every(size => size % c === 0) : count % c === 0);

        let cols;
        let size;
        if (wideScreen.matches) {
            const problem = gameProblem.style.display === 'none' ? 0 : gameProblem.offsetHeight + 16;
            const height = boardCard.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom) - problem;
            let best = { cols: 1, score: 0, size: 0 };
            for (let c = 1; c <= count; c++) {
                const rows = Math.ceil(count / c);
                const fit = Math.min(width / (c + (c - 1) * GAP_RATIO), height / (rows + (rows - 1) * GAP_RATIO));
                const capped = Math.min(fit, TILE_MAX);
                // A split row (by a team or because it is the last one) looks untidy:
                // it is only chosen if it gains a lot of size
                const score = capped * (isClean(c) ? 1 : byTeam ? 0.85 : 0.92);
                if (score > best.score + 0.5) best = { cols: c, score, size: capped };
            }
            cols = best.cols;
            size = Math.max(TILE_MIN, Math.floor(best.size));
        } else {
            size = Math.min(TILE_SMALL, Math.floor(width / (1 + GAP_RATIO)));
            const maxCols = Math.max(1, Math.min(count, Math.floor((width + size * GAP_RATIO) / (size * (1 + GAP_RATIO)))));
            // By level, fewer columns if that way each team starts on a new row (at least 3)
            cols = maxCols;
            if (byTeam) {
                for (let c = maxCols; c >= Math.min(3, maxCols); c--) {
                    if (isClean(c)) { cols = c; break; }
                }
            }
        }
        mainDiv.style.setProperty('--cols', cols);
        mainDiv.style.setProperty('--tile', `${size}px`);
    }

    if ('ResizeObserver' in window) {
        new ResizeObserver(() => fitBoard()).observe(boardCard);
    } else {
        window.addEventListener('resize', fitBoard);
    }

    // ----- Turn card (beside the board) -----
    // Presentation: the game name and the Start button. By level and shared bank: the team
    // whose turn it is, in its color. Individual: the progress. Hidden when no questions are left.
    function turnCard(label, name, hint) {
        const parts = [];
        const labelEl = document.createElement('span');
        labelEl.className = 'turn-label';
        labelEl.textContent = label;
        const nameEl = document.createElement('span');
        nameEl.className = 'turn-name';
        nameEl.textContent = name;
        parts.push(labelEl, nameEl);
        if (hint) {
            const hintEl = document.createElement('span');
            hintEl.className = 'turn-hint';
            hintEl.textContent = hint;
            parts.push(hintEl);
        }
        return parts;
    }

    const PRESENTATION_HINTS = {
        levels: t('hintLevels'),
        shared: t('hintShared'),
        individual: t('hintIndividual'),
    };

    function showTurn() {
        turnBar.classList.toggle('presenting', isPresenting());
        turnBar.classList.toggle('progress', !isPresenting() && isIndividual());
        if (isPresenting()) {
            const start = document.createElement('button');
            start.type = 'button';
            start.id = 'startGameButton';
            start.className = 'start-button';
            start.textContent = t('start');
            start.addEventListener('click', startGame);
            turnBar.replaceChildren(...turnCard(t('presentation'), gameTitle.textContent, PRESENTATION_HINTS[gameMode]), start);
            turnBar.style.backgroundColor = '';
            turnBar.style.color = '';
        } else if (isIndividual()) {
            // Seminar progress
            const done = answeredCount();
            const total = questionsList.length;
            const bar = document.createElement('span');
            bar.className = 'progress-bar';
            const fill = document.createElement('span');
            fill.style.width = `${total ? Math.round(done / total * 100) : 0}%`;
            bar.append(fill);
            turnBar.replaceChildren(...turnCard(t('progress'), t('doneOfTotal', { done, total }), t('questionsAnswered')), bar);
            turnBar.setAttribute('aria-label', t('progressLabel', { done, total }));
            turnBar.style.backgroundColor = INDIVIDUAL_COLOR;
            turnBar.style.color = '#FFFFFF';
        } else if (hasTurn()) {
            const color = teamColor(turn);
            turnBar.replaceChildren(...turnCard(t('turn'), teamName(turn), isShared() ? t('anyTile') : t('ownTile')));
            turnBar.style.backgroundColor = color;
            turnBar.style.color = textColorFor(color);
        }
        if (isPresenting() || !isIndividual()) turnBar.removeAttribute('aria-label');
        showBoardSide();
    }

    // What goes with the board: the turn card and the live scoreboard
    function showBoardSide() {
        // In individual mode the card shows the progress until the end; with teams, the turn
        const showCard = isPresenting() || (isIndividual() ? !gameProblem.textContent && questionsList.length > 0 : hasTurn());
        turnBar.style.display = showCard ? '' : 'none';
        // There is no scoreboard in individual mode
        liveScore.style.display = !isIndividual() && !gameProblem.textContent && teams.length > 0 ? '' : 'none';
        if (scoreMenuItem) scoreMenuItem.style.display = isIndividual() ? 'none' : '';
        // Match over: the results can be reopened from the board
        resultsButton.style.display = hasResults() ? '' : 'none';
    }

    // Wave of the shared bank presentation. Each tile waits according to its distance to the
    // top left corner, so the new color sweeps the board diagonally.
    function waveStep() {
        if (!usesWave()) {
            stopWave();
            questionsList.forEach(question => paintButton(question));
            return;
        }
        waveTeam = (waveTeam + 1) % teams.length;
        const board = mainDiv.getBoundingClientRect();
        const positions = questionsList.map(question => {
            const tile = question.button.getBoundingClientRect();
            return (tile.left - board.left) + (tile.top - board.top);
        });
        const farthest = Math.max(1, ...positions);
        questionsList.forEach((question, index) => {
            question.button.style.setProperty('--wave-delay', `${Math.round(positions[index] / farthest * WAVE_SPREAD)}ms`);
            paintButton(question);
        });
    }

    function startWave() {
        if (waveTimer || !usesWave()) return;
        mainDiv.classList.add('wave');
        waveTimer = setInterval(waveStep, WAVE_HOLD);
    }

    function stopWave() {
        clearInterval(waveTimer);
        waveTimer = null;
        mainDiv.classList.remove('wave');
        questionsList.forEach(question => question.button.style.removeProperty('--wave-delay'));
    }

    // Start the match: the presentation ends and the turn appears
    async function startGame() {
        if (started) return;
        try {
            const result = await requestJson('/start-game', { method: 'POST' });
            if (!result.success) throw new Error(result.message || t('startFailed'));
            started = true;
            stopWave();
            questionsList.forEach(question => paintButton(question));
            showTurn();
        } catch (error) {
            console.error('Could not start the match:', error);
            notify(error.message || t('startFailed'), 'error');
        }
    }

    // Team that answers a question: in the shared bank, the team whose turn it is; by level, the owner
    // of the question. null for an answered question or one without a team.
    function answeringTeamOf(question) {
        const team = isShared() ? turn : question.team;
        return question.answered || team === null || !teams[team] ? null : team;
    }

    // "Answering: Team N" label on the question page, in the team's color
    function showAnsweringTeam(question) {
        const team = answeringTeamOf(question);
        if (team === null) {
            turnInfo.style.display = 'none';
            return;
        }
        const color = teamColor(team);
        const name = document.createElement('span');
        name.className = 'turn-name';
        name.textContent = teamName(team);
        turnInfo.replaceChildren(t('answering'), name);
        turnInfo.style.backgroundColor = color;
        turnInfo.style.color = textColorFor(color);
        turnInfo.style.display = '';
    }

    function setGradingEnabled(enabled) {
        correctAnswerBtn.disabled = !enabled;
        wrongAnswerBtn.disabled = !enabled;
        doneAnswerBtn.disabled = !enabled;
    }

    async function loadBoard() {
        try {
            const data = await requestJson('/questions');
            if (!data || !data.game || !Array.isArray(data.questions) || !data.scoreboard) {
                throw new Error(t('loadFailed'));
            }

            const questions = data.questions;
            teams = data.game.teams;
            currentGameId = data.game.id;
            gameMode = data.game.mode;
            document.body.dataset.mode = gameMode;
            playable = !data.problem && questions.some(question => !question.answered);
            // Individual: a single Answered button instead of Correct and Wrong
            correctAnswerBtn.style.display = wrongAnswerBtn.style.display = isIndividual() ? 'none' : '';
            doneAnswerBtn.style.display = isIndividual() ? '' : 'none';
            questionSeconds = Number.isInteger(data.game.questionSeconds) ? data.game.questionSeconds : 60;
            started = data.started !== false;
            // If the game cannot be played, the turn is not shown
            turn = Number.isInteger(data.turn) && !data.problem ? data.turn : null;
            gameTitle.textContent = data.game.name;
            gameProblem.textContent = data.problem ? t('cannotPlay', { problem: data.problem }) : '';
            gameProblem.style.display = data.problem ? '' : 'none';
            questionsList = questions;
            setScoreboard(data.scoreboard);

            questions.forEach((question, index) => {
                const button = document.createElement('button');
                button.type = 'button';
                button.className = 'button';
                button.addEventListener('click', () => showQuestion(question));

                // Consecutive number on the board, even if the stored numbers are not
                question.boardNumber = index + 1;
                question.button = button;
                paintButton(question);
                mainDiv.appendChild(button);
            });
            showTurn();
            fitBoard();
            startWave();
            if (hasResults()) showResults(false);

            // If the match started on its own and the user has several games, ask which one to play
            if (!data.chosen) {
                const games = await requestJson('/my-games');
                if (Array.isArray(games) && games.length > 1) {
                    openNewGameModal(games, false);
                }
            }
        } catch (error) {
            console.error('Could not load the board:', error);
        }
    }

    async function showQuestion(question) {
        // Opening a question during the presentation starts the match
        if (!started) await startGame();
        try {
            const data = await requestJson(`/questions/${question.id}`);
            if (!data || data.id !== question.id) {
                throw new Error(t('questionNotFound'));
            }

            currentQuestion = question;
            questionText.innerHTML = data.question;
            questionImage.src = data.image ? `/img/${data.image}` : '';
            questionImage.style.display = data.image ? 'block' : 'none';
            questionPage.classList.toggle('has-image', Boolean(data.image));
            questionPage.classList.remove('answer-shown');
            questionNumber.textContent = t('questionOf', { number: question.boardNumber, total: questionsList.length });
            answerContent.innerHTML = data.answer;
            answerText.style.display = 'none';
            showAnswerButton.disabled = false;
            showAnswerButton.style.display = '';

            // An answered question can be viewed, but not graded again
            setGradingEnabled(!question.answered);
            correctAnswerBtn.title = wrongAnswerBtn.title = doneAnswerBtn.title = question.answered ? t('alreadyAnswered') : '';

            questionPage.style.display = 'block';
            mainDiv.style.display = 'none';
            boardView.style.display = 'none';
            resultsView.style.display = 'none';
            turnBar.style.display = 'none';
            showAnsweringTeam(question);
            // The timer ring takes the color of the answering team
            const team = answeringTeamOf(question);
            timerElement.style.setProperty('--ring', isIndividual() ? INDIVIDUAL_COLOR : team === null ? NEUTRAL_COLOR : teamColor(team));
            window.scrollTo(0, 0);
            startTimer();
        } catch (error) {
            console.error('Could not load the question:', error);
            notify(t('questionLoadFailed'), 'error');
        }
    }

    // Question timer: a ring that empties. Up to 1 minute it counts seconds;
    // with more time, minutes and seconds ("1:30"), easier to read from afar.
    // The ring turns amber in the last 15 s and red in the last 5.
    const RING_LENGTH = 2 * Math.PI * 52;
    function startTimer() {
        clearInterval(timerInterval);
        let timeLeft = questionSeconds;
        const inMinutes = questionSeconds > 60;
        const showTime = () => {
            timeLeftElement.textContent = inMinutes
                ? `${Math.floor(timeLeft / 60)}:${String(timeLeft % 60).padStart(2, '0')}`
                : timeLeft;
            timerProgress.style.strokeDashoffset = (RING_LENGTH * (1 - timeLeft / questionSeconds)).toFixed(1);
            timerElement.classList.toggle('is-warning', timeLeft <= 15 && timeLeft > 5);
            timerElement.classList.toggle('is-danger', timeLeft <= 5);
        };
        timeUnitElement.textContent = inMinutes ? t('minutes') : t('seconds');
        timerProgress.style.strokeDasharray = RING_LENGTH.toFixed(1);
        // The ring is full again at once, without animating back
        timerElement.classList.add('is-resetting');
        timerElement.classList.remove('is-over');
        showTime();
        void timerElement.offsetWidth;
        timerElement.classList.remove('is-resetting');
        timerInterval = setInterval(() => {
            if (timeLeft <= 0) {
                clearInterval(timerInterval);
                timerElement.classList.add('is-over');
                // The browser may block the sound; that is not an application error
                timeUpSound.play().catch(() => {});
            } else {
                timeLeft--;
                showTime();
            }
        }, 1000);
    }

    // Records the answer on the server, which keeps the score and closes the rounds.
    // In individual mode it only marks the question as answered (`correct` is null).
    async function recordAnswer(correct) {
        if (!currentQuestion || currentQuestion.answered || isSaving) {
            return;
        }

        isSaving = true;
        setGradingEnabled(false);
        try {
            const result = await requestJson('/answer', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(isIndividual() ? { questionId: currentQuestion.id } : { questionId: currentQuestion.id, correct })
            });
            if (!result.success || !result.scoreboard) {
                throw new Error(result.message || t('saveFailed'));
            }

            currentQuestion.answered = true;
            currentQuestion.answeredBy = result.team;
            currentQuestion.correct = correct;
            // Passes the turn: the card changes and, depending on the mode, the tile colors or dimming
            turn = Number.isInteger(result.turn) ? result.turn : null;
            playable = questionsList.some(question => !question.answered);
            const answered = currentQuestion;
            settlingQuestion = answered;
            questionsList.forEach(question => paintButton(question));
            setScoreboard(result.scoreboard);
            showTurn();
            goBack();
            // With the board visible again, the icon is drawn and the tile bounces slightly;
            // afterwards, if its team no longer has the turn, it fades to dimmed
            answered.button.classList.add('just-answered');
            setTimeout(() => {
                if (settlingQuestion !== answered) return;
                settlingQuestion = null;
                paintButton(answered);
            }, SETTLE_MS);
            // It was the last one: once its result has been seen, the board gives way to the results
            // (if the user is still on the board)
            if (hasResults()) {
                setTimeout(() => {
                    if (hasResults() && boardView.style.display !== 'none') showResults(true);
                }, RESULTS_DELAY);
            }
        } catch (error) {
            console.error('Could not save the answer:', error);
            notify(error.message || t('saveFailed'), 'error');
            setGradingEnabled(!currentQuestion.answered);
        } finally {
            isSaving = false;
        }
    }

    // ----- Scoreboard -----
    // Counts the closed rounds and the open one: points change as soon as an answer is graded.
    // In the open round, a team that has not answered yet shows "not yet".
    function setScoreboard(scoreboard) {
        scoresByRound = Array.isArray(scoreboard.rounds) ? scoreboard.rounds : [];
        const current = scoreboard.current;
        openRound = current && Array.isArray(current.points) && Array.isArray(current.answers) ? current : null;
        updateScores();
    }

    const roundIsOpen = () => Boolean(openRound) && openRound.answers.some(count => Number(count) > 0);

    function totals() {
        const total = teams.map(() => 0);
        scoresByRound.forEach(round => round.forEach((points, team) => {
            if (team < total.length) total[team] += Number(points) || 0;
        }));
        if (roundIsOpen()) {
            openRound.points.forEach((points, team) => {
                if (team < total.length) total[team] += Number(points) || 0;
            });
        }
        return total;
    }

    // "Round 2", "Round 2 in progress" or "Match over"
    function roundLabel() {
        if (isFinished()) return t('matchOver');
        const number = scoresByRound.length + 1;
        return roundIsOpen() ? t('roundOpen', { number }) : t('round', { number });
    }

    const pointsText = (points) => t('points', { count: points });
    const ordinal = (place) => t('ordinal', { count: place, ordinal: true });

    function teamDot(team) {
        const dot = document.createElement('span');
        dot.className = 'team-dot';
        dot.style.backgroundColor = teamColor(team);
        dot.setAttribute('aria-hidden', 'true');
        return dot;
    }

    function updateScores() {
        const total = totals();
        const label = roundLabel();
        const max = Math.max(0, ...total);
        document.getElementById('liveRound').textContent = label;
        document.getElementById('scoreRound').textContent = label;
        document.getElementById('liveProgress').textContent =
            t('liveProgress', { done: answeredCount(), count: questionsList.length });

        // Live scoreboard beside the board: during the match the teams always keep the same
        // order (they do not jump around on every point); at the end, from most to fewest points
        const liveOrder = teams.map((team, index) => index);
        if (isFinished()) liveOrder.sort((a, b) => total[b] - total[a] || a - b);
        document.getElementById('liveScoreList').replaceChildren(...liveOrder.map(index => {
            const team = teams[index];
            const item = document.createElement('li');
            const name = document.createElement('span');
            name.className = 'live-name';
            name.textContent = team.name;
            const points = document.createElement('span');
            points.className = 'live-points';
            points.textContent = total[index];
            points.setAttribute('aria-label', pointsText(total[index]));
            const bar = document.createElement('span');
            bar.className = 'live-bar';
            bar.setAttribute('aria-hidden', 'true');
            const fill = document.createElement('span');
            fill.style.width = `${max ? Math.round(total[index] / max * 100) : 0}%`;
            fill.style.backgroundColor = team.color;
            bar.append(fill);
            item.append(teamDot(index), name, points, bar);
            return item;
        }));

        updateScoreCards(total);
        updateScoreTable(total);
    }

    // Cards of the Scoreboard view, from most to fewest points. Tied teams share the place.
    function updateScoreCards(total) {
        const order = teams.map((team, index) => index).sort((a, b) => total[b] - total[a] || a - b);
        const best = total.length ? Math.max(...total) : 0;
        const leaders = total.filter(points => points === best).length;
        document.getElementById('scoreCards').replaceChildren(...order.map(index => {
            const place = 1 + total.filter(points => points > total[index]).length;
            const card = document.createElement('article');
            card.className = 'score-card';
            card.style.setProperty('--team', teamColor(index));

            const top = document.createElement('div');
            top.className = 'score-card-top';
            const placeEl = document.createElement('span');
            placeEl.className = 'score-place';
            // Without points there are no places to show yet
            placeEl.textContent = best > 0 ? ordinal(place) : '';
            top.append(placeEl);
            if (best > 0 && total[index] === best) {
                const badge = document.createElement('span');
                badge.className = 'round-badge';
                badge.textContent = leaders > 1 ? t('tie') : isFinished() ? t('winner') : t('leading');
                top.append(badge);
            }

            const name = document.createElement('div');
            name.className = 'score-team';
            const nameText = document.createElement('span');
            nameText.textContent = teamName(index);
            name.append(teamDot(index), nameText);

            const points = document.createElement('div');
            points.className = 'score-points';
            const number = document.createElement('span');
            number.textContent = total[index];
            const unit = document.createElement('span');
            unit.textContent = t('pointUnit', { count: total[index] });
            points.append(number, unit);

            card.append(top, name, points);
            return card;
        }));
    }

    // Table by rounds: one column per team, one row per round (the open one marked "in progress")
    // and the total at the bottom
    function updateScoreTable(total) {
        const table = document.querySelector('#scoreTable table');
        const headRow = table.querySelector('thead tr');

        const cell = (tag, content, className) => {
            const element = document.createElement(tag);
            // textContent: team names are never interpreted as HTML
            if (content instanceof Node) element.append(content); else element.textContent = content;
            if (className) element.className = className;
            return element;
        };
        const rowHeader = (text, extra) => {
            const th = cell('th', text);
            th.scope = 'row';
            if (extra) th.append(extra);
            return th;
        };

        const corner = cell('th', t('roundHeader'));
        corner.scope = 'col';
        headRow.replaceChildren(corner, ...teams.map((team, index) => {
            const label = document.createElement('span');
            label.className = 'score-col';
            const text = document.createElement('span');
            text.textContent = team.name;
            label.append(teamDot(index), text);
            const th = cell('th', label);
            th.scope = 'col';
            return th;
        }));

        const rows = scoresByRound.map((round, index) => {
            const tr = document.createElement('tr');
            tr.append(rowHeader(t('round', { number: index + 1 })), ...teams.map((team, column) => cell('td', Number(round[column]) || 0)));
            return tr;
        });
        if (roundIsOpen()) {
            const tr = document.createElement('tr');
            tr.className = 'open-round';
            const note = document.createElement('span');
            note.className = 'round-note';
            note.textContent = t('inProgress');
            tr.append(
                rowHeader(t('round', { number: scoresByRound.length + 1 }), note),
                ...teams.map((team, column) => (Number(openRound.answers[column]) > 0
                    ? cell('td', Number(openRound.points[column]) || 0)
                    : cell('td', t('pending'), 'pending')))
            );
            rows.push(tr);
        }
        table.querySelector('tbody').replaceChildren(...rows);

        const totalRow = document.createElement('tr');
        totalRow.append(rowHeader(t('total')), ...total.map(points => cell('td', points)));
        table.querySelector('tfoot').replaceChildren(totalRow);
    }

    function showScore() {
        clearInterval(timerInterval);
        currentQuestion = null;
        mainDiv.style.display = 'none';
        boardView.style.display = 'none';
        turnBar.style.display = 'none';
        questionPage.style.display = 'none';
        resultsView.style.display = 'none';
        scorePage.style.display = 'block';
        window.scrollTo(0, 0);
    }

    function showAnswer() {
        clearInterval(timerInterval);
        answerText.style.display = 'block';
        questionPage.classList.add('answer-shown');
        showAnswerButton.disabled = true;
        showAnswerButton.style.display = 'none';
        // The button disappears: focus moves to the answer, which screen readers read
        answerText.focus();
    }

    // Back to the board without marking the question as answered
    function goBack() {
        const lastButton = currentQuestion && currentQuestion.button;
        currentQuestion = null;
        clearInterval(timerInterval);
        questionPage.style.display = 'none';
        scorePage.style.display = 'none';
        resultsView.style.display = 'none';
        boardView.style.display = '';
        mainDiv.style.display = 'grid';
        gameProblem.style.display = gameProblem.textContent ? '' : 'none';
        showBoardSide();
        fitBoard();
        if (lastButton) {
            lastButton.focus();
        }
    }

    // ----- Results -----
    // When the match ends, the board (all tiles answered) gives way to a screen
    // that says who won: the winner in large type and the ranking, with each team's correct
    // and wrong answers in a strip. In individual mode, only that all questions were answered.
    const RESULTS_DELAY = 1500; // after grading the last one, time to see its tile
    const hasResults = () => isFinished() && !gameProblem.textContent;
    const TROPHY_PATHS = ['M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4z', 'M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3'];

    function svgIcon(paths, className) {
        const svg = document.createElementNS(SVG_NS, 'svg');
        svg.setAttribute('viewBox', '0 0 24 24');
        svg.setAttribute('aria-hidden', 'true');
        svg.setAttribute('focusable', 'false');
        svg.classList.add(className);
        for (const d of paths) {
            const path = document.createElementNS(SVG_NS, 'path');
            path.setAttribute('d', d);
            svg.append(path);
        }
        return svg;
    }

    function medal(color, paths) {
        const element = document.createElement('span');
        element.className = 'results-medal';
        element.style.backgroundColor = color;
        element.style.color = textColorFor(color);
        element.append(svgIcon(paths, 'results-medal-icon'));
        return element;
    }


    function renderResults() {
        const medals = document.getElementById('resultsMedals');
        const title = document.getElementById('resultsTitle');
        const subtitle = document.getElementById('resultsSubtitle');
        const hero = document.getElementById('resultsHero');
        const actions = document.getElementById('resultsActions');
        const count = questionsList.length;

        resultsView.classList.toggle('solo', isIndividual());
        document.getElementById('resultsRanking').style.display = isIndividual() ? 'none' : '';
        document.getElementById('resultsDetailButton').style.display = isIndividual() ? 'none' : '';

        if (isIndividual()) {
            // No winner or grading: a centered card with the buttons inside
            medals.replaceChildren(medal(INDIVIDUAL_COLOR, RESULT_PATHS.correct));
            title.textContent = t('soloDone', { count });
            subtitle.textContent = '';
            subtitle.style.display = 'none';
            hero.append(actions);
            hero.style.setProperty('--blob-a', '#ECEFF1');
            hero.style.setProperty('--blob-b', '#F1F3F4');
            return;
        }
        resultsView.append(actions);
        subtitle.style.display = '';

        const total = totals();
        const order = teams.map((team, index) => index).sort((a, b) => total[b] - total[a] || a - b);
        const best = total.length ? Math.max(...total) : 0;
        const winners = best > 0 ? order.filter(index => total[index] === best) : [];

        // Correct and wrong answers of each team, in board order
        const answersOf = (team) => questionsList.filter(question => question.answered && question.answeredBy === team);

        if (winners.length === 1) {
            const [winner] = winners;
            const hits = answersOf(winner).filter(question => question.correct).length;
            title.textContent = t('wins', { team: teamName(winner) });
            subtitle.textContent = t('winnerDetail', { points: pointsText(best), hits, total: answersOf(winner).length });
        } else if (winners.length > 1) {
            title.textContent = t('tie');
            subtitle.textContent = t('tieDetail', { names: joinList(winners.map(teamName)), points: pointsText(best) });
        } else {
            title.textContent = t('noWinner');
            subtitle.textContent = t('noPoints');
        }
        const medalTeams = winners.length ? winners : [];
        medals.replaceChildren(...(medalTeams.length
            ? medalTeams.map(team => medal(teamColor(team), TROPHY_PATHS))
            : [medal(INDIVIDUAL_COLOR, TROPHY_PATHS)]));
        medals.classList.toggle('several', medalTeams.length > 1);
        const first = medalTeams.length ? teamColor(medalTeams[0]) : INDIVIDUAL_COLOR;
        const last = medalTeams.length ? teamColor(medalTeams[medalTeams.length - 1]) : INDIVIDUAL_COLOR;
        hero.style.setProperty('--blob-a', tint(first, 0.14));
        hero.style.setProperty('--blob-b', tint(last, 0.1));

        document.getElementById('resultsList').replaceChildren(...order.map((team, position) => {
            const answers = answersOf(team);
            const hits = answers.filter(question => question.correct).length;
            const misses = answers.length - hits;
            const won = winners.includes(team);

            const item = document.createElement('li');
            item.className = 'results-row' + (won ? ' winner' : '');
            item.style.setProperty('--i', position);
            if (won) item.style.backgroundColor = tint(teamColor(team), 0.16);

            const place = document.createElement('span');
            place.className = 'results-place';
            place.textContent = ordinal(1 + total.filter(points => points > total[team]).length);

            const name = document.createElement('span');
            name.className = 'results-name';
            const nameText = document.createElement('span');
            nameText.textContent = teamName(team);
            name.append(teamDot(team), nameText);

            const record = document.createElement('span');
            record.className = 'results-record';
            const strip = document.createElement('span');
            strip.className = 'results-strip';
            strip.setAttribute('role', 'img');
            strip.setAttribute('aria-label', joinList([t('hits', { count: hits }), t('misses', { count: misses })]));
            strip.append(...answers.map(question => {
                const dot = document.createElement('span');
                dot.className = 'results-dot ' + (question.correct ? 'correct' : 'wrong');
                dot.append(svgIcon(RESULT_PATHS[question.correct ? 'correct' : 'wrong'], 'results-dot-icon'));
                return dot;
            }));
            const detail = document.createElement('span');
            detail.className = 'results-detail';
            detail.textContent = answers.length
                ? t('recordDetail', { hits, total: answers.length, percent: formatPercent(hits / answers.length) })
                : t('noAnswers');
            record.append(strip, detail);

            const points = document.createElement('span');
            points.className = 'results-points';
            const number = document.createElement('span');
            number.textContent = total[team];
            const unit = document.createElement('span');
            unit.textContent = t('pointUnit', { count: total[team] });
            points.append(number, unit);

            item.append(place, name, record, points);
            return item;
        }));
    }

    // animate: with the entrance animation (when the match ends); without it on reload
    function showResults(animate) {
        clearInterval(timerInterval);
        currentQuestion = null;
        renderResults();
        boardView.style.display = 'none';
        questionPage.style.display = 'none';
        scorePage.style.display = 'none';
        resultsView.classList.toggle('entering', Boolean(animate));
        resultsView.style.display = '';
        window.scrollTo(0, 0);
        document.getElementById('resultsTitle').focus({ preventScroll: true });
    }

    // Back from the scoreboard: to the results if the match is over, otherwise to the board
    function goHome() {
        if (hasResults()) showResults(false);
        else goBack();
    }

    // ----- New match: choosing the game -----
    const newGameModal = document.getElementById('newGameModal');
    const gameOptions = document.getElementById('gameOptions');


    // Shows the list of games. `warn`: say that the current match will be lost.
    function openNewGameModal(games, warn) {
        gameOptions.replaceChildren(...games.map(game => {
            const playable = !game.problem;
            const label = document.createElement('label');
            label.className = 'game-option' + (playable ? '' : ' disabled');

            const radio = document.createElement('input');
            radio.type = 'radio';
            radio.name = 'gameId';
            radio.value = game.id;
            radio.disabled = !playable;
            radio.checked = playable && game.id === currentGameId;

            const text = document.createElement('span');
            const name = document.createElement('strong');
            name.textContent = game.name;
            const details = document.createElement('small');
            const teamsText = game.mode === 'individual' ? t('noTeams') : t('teamCount', { count: game.teamCount });
            details.textContent = t('gameOption', { teams: teamsText, mode: t(`mode_${game.mode}`), questions: t('questionCount', { count: game.questionCount }) })
                + (playable ? '' : t('gameOptionProblem', { problem: game.problem }));
            text.append(name, details);

            label.append(radio, text);
            return label;
        }));
        // If the current game cannot be played, the first playable one is selected
        if (!gameOptions.querySelector('input:checked')) {
            const first = gameOptions.querySelector('input:not(:disabled)');
            if (first) first.checked = true;
        }
        document.getElementById('newGameWarning').style.display = warn ? '' : 'none';
        openModal(newGameModal);
    }

    async function showNewGame(event) {
        event.preventDefault();
        try {
            const games = await requestJson('/my-games');
            if (!Array.isArray(games)) throw new Error(t('gamesLoadFailed'));
            openNewGameModal(games, questionsList.some(question => question.answered) || scoresByRound.length > 0);
        } catch (error) {
            console.error('Could not load the games:', error);
            notify(error.message || t('gamesLoadFailed'), 'error');
        }
    }

    async function startNewGame(event) {
        event.preventDefault();
        const selected = gameOptions.querySelector('input:checked');
        if (!selected) return;

        try {
            const result = await requestJson('/new-game', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ gameId: Number(selected.value) })
            });
            if (!result.success) {
                throw new Error(result.message || t('startFailed'));
            }
            // The board changes completely (another game, other teams): reload
            location.reload();
        } catch (error) {
            console.error('Could not start the match:', error);
            notify(error.message || t('startFailed'), 'error');
        }
    }

    document.getElementById('newGameForm').addEventListener('submit', startNewGame);
    document.getElementById('closeNewGame').addEventListener('click', () => {
        closeModal(newGameModal);
    });

    correctAnswerBtn.addEventListener('click', () => recordAnswer(true));
    wrongAnswerBtn.addEventListener('click', () => recordAnswer(false));
    doneAnswerBtn.addEventListener('click', () => recordAnswer(null));
    showAnswerButton.addEventListener('click', showAnswer);
    // Back: from the question, to the board; from the scoreboard, to the results if the match is over
    document.querySelectorAll('.go-back-button').forEach(button => {
        button.addEventListener('click', scorePage.contains(button) ? goHome : goBack);
    });
    resultsButton.addEventListener('click', () => showResults(false));
    document.getElementById('resultsBoardButton').addEventListener('click', goBack);
    document.getElementById('resultsDetailButton').addEventListener('click', showScore);
    document.getElementById('resultsNewGameButton').addEventListener('click', showNewGame);
    document.getElementById('scoreButton').addEventListener('click', showScore);
    document.getElementById('liveScoreButton').addEventListener('click', showScore);
    document.getElementById('newGameButton').addEventListener('click', showNewGame);

    timeUpSound.load();
    loadBoard();
}

// ===============================
// QUESTION MANAGEMENT LOGIC (dashboard.ejs)
// ===============================
if (window.location.pathname === '/dashboard') {
    // Switch game
    const gameSelector = document.getElementById('gameSelector');
    if (gameSelector) {
        gameSelector.addEventListener('change', () => {
            window.location.href = `/dashboard?game=${encodeURIComponent(gameSelector.value)}`;
        });
    }

    // Checks that TinyMCE content has some text or an image
    const hasContent = (html) => {
        const container = document.createElement('div');
        container.innerHTML = html;
        return container.textContent.trim() !== '' || container.querySelector('img') !== null;
    };

    document.addEventListener('DOMContentLoaded', () => {
        // Initialize TinyMCE
        tinymce.init({
            selector: '#question, #answer, #editQuestion, #editAnswer',
            height: 200,
            menubar: false,
            plugins: 'lists link image code',
            toolbar: 'undo redo | bold italic | alignleft aligncenter alignright | bullist numlist | code',
            license_key: 'gpl'
        });

        const questionForm = document.getElementById('formQuestion');
        const saveButton = document.getElementById('saveButton');

        saveButton.addEventListener('click', async (e) => {
            e.preventDefault();

            if (!questionForm) {
                console.error('Question form not found.');
                return;
            }

            // Copy the TinyMCE content to the textarea
            tinymce.triggerSave();

            if (!hasContent(tinymce.get('question').getContent()) || !hasContent(tinymce.get('answer').getContent())) {
                showMessage(t('emptyQuestion'), 'error');
                return;
            }

            try {
                const data = await requestJson('/dashboard', {
                    method: 'POST',
                    body: new FormData(questionForm)
                });
                showMessage(data.message, data.success ? 'success' : 'error');
            } catch (error) {
                console.error('Error:', error);
                showMessage(error.message, 'error');
            }
        });
    });

    const editModal = document.getElementById('editModal');

    if (editModal) {
        const showImage = document.getElementById('showImage');
        const imageText = document.getElementById('imageText');
        const deleteImageButton = document.getElementById('deleteImageButton');
        const editIdInput = document.querySelector('#editForm [name="id"]');

        document.querySelectorAll('.edit-button').forEach(button => {
            button.addEventListener('click', () => {
                const row = button.closest('tr');
                const questionId = button.getAttribute('data-id');
                const question = row.querySelector('.q-question').innerHTML;
                const answer = row.querySelector('.q-answer-content').innerHTML;
                const image = row.dataset.image || null;

                // Fill in the form fields
                const editGroupSelect = document.getElementById('editGroupId');
                if (editGroupSelect) {
                    editGroupSelect.value = row.dataset.group;
                }
                editIdInput.value = questionId;
                document.getElementById('editImage').value = '';

                // If there is an image, show it in the dialog
                if (image) {
                    showImage.src = image;
                    showImage.style.display = 'block';
                    imageText.style.display = 'none';
                    deleteImageButton.style.display = 'inline-flex';
                } else {
                    showImage.style.display = 'none';
                    imageText.style.display = 'block';
                    deleteImageButton.style.display = 'none';
                }

                // Put the question and answer into the TinyMCE editors
                tinymce.get('editQuestion').setContent(question);
                tinymce.get('editAnswer').setContent(answer);

                openModal(editModal);
            });
        });

        // Delete the image of the question open in the dialog
        deleteImageButton.addEventListener('click', async () => {
            const questionId = editIdInput.value;
            if (!questionId || !await confirmDialog({
                title: t('deleteImageTitle'),
                message: t('deleteImageMessage'),
                confirmText: t('deleteImage'),
                danger: true,
            })) return;

            try {
                const data = await requestJson(`/dashboard/${questionId}/deleteImage`, {
                    method: 'DELETE',
                });

                if (data.success) {
                    showImage.style.display = 'none';
                    imageText.style.display = 'block';
                    deleteImageButton.style.display = 'none';
                    showModalMessage(data.message);
                } else {
                    showModalMessage(data.message, 'error');
                }
            } catch (error) {
                console.error(error);
                showModalMessage(error.message, 'error');
            }
        });

        document.getElementById('editForm').addEventListener('submit', async (e) => {
            e.preventDefault();

            const formData = new FormData(e.target);

            // TinyMCE content without the extra formatting
            const questionContent = tinymce.get('editQuestion').getContent({ format: 'raw' });
            const answerContent = tinymce.get('editAnswer').getContent({ format: 'raw' });

            if (!hasContent(questionContent) || !hasContent(answerContent)) {
                showModalMessage(t('emptyQuestion'), 'error');
                return;
            }

            formData.set('editQuestion', questionContent);
            formData.set('editAnswer', answerContent);

            const id = formData.get('id');

            try {
                const data = await requestJson(`/dashboard/${id}`, {
                    method: 'PUT',
                    body: formData
                });
                showModalMessage(data.message, data.success ? 'success' : 'error');
            } catch (error) {
                console.error('Error:', error);
                showModalMessage(error.message, 'error');
            }
        });

        document.querySelectorAll('.delete-button').forEach(button => {
            button.addEventListener('click', async () => {
                const id = button.getAttribute('data-id');
                const text = button.closest('tr').querySelector('.q-question').textContent.trim();
                if (!await confirmDialog({
                    title: t('deleteQuestionTitle'),
                    message: t('deleteQuestionMessage', { text: text.length > 90 ? text.slice(0, 90) + '…' : text }),
                    confirmText: t('deleteQuestion'),
                    danger: true,
                })) return;

                try {
                    const data = await requestJson(`/dashboard/${id}`, { method: 'DELETE' });
                    showQuestionsMessage(data.message, data.success ? 'success' : 'error');
                } catch (error) {
                    console.error('Error:', error);
                    showQuestionsMessage(error.message, 'error');
                }
            });
        });
    }

    // Search and filter by team without reloading the page
    const searchInput = document.getElementById('questionSearch');
    const teamFilter = document.getElementById('teamFilter');
    const questionRows = [...document.querySelectorAll('.questions-list tbody tr')];
    const normalize = (text) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    questionRows.forEach(row => {
        row.dataset.search = normalize(`${row.querySelector('.q-question').textContent} ${row.querySelector('.q-answer-content').textContent}`);
    });
    function filterQuestions() {
        const words = normalize(searchInput ? searchInput.value : '').split(/\s+/).filter(Boolean);
        const group = teamFilter ? teamFilter.value : '';
        let shown = 0;
        questionRows.forEach(row => {
            const visible = (!group || row.dataset.group === group) && words.every(word => row.dataset.search.includes(word));
            row.style.display = visible ? '' : 'none';
            if (visible) shown++;
        });
        const count = document.getElementById('filterCount');
        if (count) {
            count.textContent = shown === questionRows.length
                ? t('filterAll', { count: questionRows.length })
                : t('filterSome', { shown, total: questionRows.length });
        }
        const none = document.getElementById('noMatches');
        if (none) none.style.display = shown ? 'none' : '';
    }
    if (searchInput) searchInput.addEventListener('input', filterQuestions);
    if (teamFilter) teamFilter.addEventListener('change', filterQuestions);
    if (questionRows.length) filterQuestions();

    // Shuffle the questions
    const reorderButton = document.getElementById('reorderQuestions');
    if (reorderButton) {
        reorderButton.addEventListener('click', async () => {
            const message = reorderButton.dataset.mode === 'levels' ? t('reorderLevels') : t('reorderOther');
            if (!await confirmDialog({ title: t('reorderTitle'), message, confirmText: t('reorder') })) return;

            try {
                const data = await requestJson('/reorder-questions', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ game_id: Number(reorderButton.dataset.gameId) })
                });
                showReorderMessage(data.message, data.success ? 'success' : 'error');
            } catch (error) {
                console.error('Error:', error);
                showReorderMessage(error.message, 'error');
            }
        });
    }
}

// ===============================
// USER MANAGEMENT LOGIC (users.ejs)
// ===============================
if (window.location.pathname === '/users') {
    const addUserForm = document.getElementById('addUserForm');

    if (addUserForm) {
        addUserForm.addEventListener('submit', async (event) => {
            event.preventDefault(); // Prevents the normal form submission

            try {
                const data = await requestJson('/users', {
                    method: 'POST',
                    body: new FormData(addUserForm)
                });

                if (data.success) {
                    showMessage(data.message);
                    addUserForm.reset();
                } else {
                    showMessage(data.message, 'error');
                }
            } catch (error) {
                console.error('Could not add the user:', error);
                showMessage(error.message || t('addUserFailed'), 'error');
            }
        });
    }

    const editModal = document.getElementById('editModal');

    if (editModal) {
        document.querySelectorAll('.edit-button').forEach(button => {
            button.addEventListener('click', () => {
                const row = button.closest('tr');
                const user = JSON.parse(row.dataset.user);

                document.getElementById('editId').value = user.id;
                document.getElementById('editUser').value = user.username;
                document.getElementById('editFirstName').value = user.firstName;
                document.getElementById('editLastName').value = user.lastName;
                document.getElementById('editPassword').value = ''; // Empty = the current password is kept
                document.getElementById('editIsAdmin').checked = user.isAdmin;
                // Administrators cannot remove their own role
                document.getElementById('editIsAdmin').disabled = row.dataset.self === 'true';

                openModal(editModal);
            });
        });

        document.getElementById('editForm').addEventListener('submit', async (e) => {
            e.preventDefault();

            const id = document.getElementById('editId').value;
            const payload = {
                editFirstName: document.getElementById('editFirstName').value,
                editLastName: document.getElementById('editLastName').value,
                editUser: document.getElementById('editUser').value,
                editPassword: document.getElementById('editPassword').value,
                editIsAdmin: document.getElementById('editIsAdmin').checked ? 1 : 0
            };

            try {
                const data = await requestJson(`/users/${id}`, {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload)
                });
                showModalMessage(data.message, data.success ? 'success' : 'error');
            } catch (error) {
                console.error('Could not update the user:', error);
                showModalMessage(error.message, 'error');
            }
        });

        document.querySelectorAll('.delete-button').forEach(button => {
            button.addEventListener('click', async () => {
                const id = button.getAttribute('data-id');
                const user = JSON.parse(button.closest('tr').dataset.user);
                const name = `${user.firstName} ${user.lastName}`.trim();
                if (!await confirmDialog({
                    title: t('deleteUserTitle'),
                    message: t('deleteUserMessage', { name: name || t('theUser') }),
                    confirmText: t('deleteUser'),
                    danger: true,
                })) return;

                try {
                    const data = await requestJson(`/users/${id}`, { method: 'DELETE' });
                    showUsersMessage(data.message, data.success ? 'success' : 'error');
                } catch (error) {
                    console.error('Could not delete the user:', error);
                    showUsersMessage(error.message, 'error');
                }
            });
        });
    }
}

// ===============================
// GAME MANAGEMENT LOGIC (games.ejs)
// ===============================
if (window.location.pathname === '/games') {
    const showGamesMessage = (message, type) => showMessageIn('gamesMessageBox', 'gamesMessageText', message, type);
    const colorNames = Object.keys(window.TEAM_COLORS);
    const limits = window.GAME_LIMITS;
    const colorLabel = (color) => (window.TEAM_COLOR_NAMES || {})[color] || color;
    const defaultNames = window.TEAM_DEFAULT_NAMES || {};
    // Default team name: the one of its color, in the user's language, as on the server
    const teamNameForColor = (color) => (defaultNames[color] || [])[['en', 'es', 'pt'].indexOf(LANG)] || colorLabel(color);
    // Whether a name is still the default one of its color, in any language
    const isDefaultName = (name, color) => (defaultNames[color] || []).some(value => value.toLowerCase() === name.trim().toLowerCase());

    // Individual mode has no teams: the questions field becomes the game total
    function setQuestionsField(input, label, help, individual) {
        label.textContent = individual ? t('numberOfQuestions') : t('questionsPerTeam');
        input.max = individual ? limits.MAX_INDIVIDUAL_QUESTIONS : limits.MAX_QUESTIONS_PER_TEAM;
        if (help) {
            help.textContent = individual
                ? t('upTo', { max: limits.MAX_INDIVIDUAL_QUESTIONS })
                : t('sharedHelp');
        }
    }

    // Create a game
    const newGameForm = document.getElementById('newGameForm');
    const newGameQuestions = document.getElementById('gameQuestionsPerTeam');
    // The mode is chosen with three cards (radios name="mode")
    const newGameMode = () => newGameForm.querySelector('input[name="mode"]:checked').value;
    newGameForm.querySelectorAll('input[name="mode"]').forEach(radio => radio.addEventListener('change', () => {
        const individual = newGameMode() === 'individual';
        document.getElementById('gameTeamsGroup').style.display = individual ? 'none' : '';
        setQuestionsField(newGameQuestions, document.getElementById('gameQuestionsLabel'), document.getElementById('gameQuestionsHelp'), individual);
        // Default values for each mode: 36 questions in individual, 12 per team with teams
        if (individual && Number(newGameQuestions.value) === 12) newGameQuestions.value = limits.DEFAULT_INDIVIDUAL_QUESTIONS;
        if (!individual && Number(newGameQuestions.value) === limits.DEFAULT_INDIVIDUAL_QUESTIONS) newGameQuestions.value = 12;
    }));
    newGameForm.addEventListener('submit', async (event) => {
        event.preventDefault();
        const payload = {
            name: document.getElementById('gameName').value,
            mode: newGameMode(),
            teamCount: Number(document.getElementById('gameTeams').value),
            questionsPerTeam: Number(document.getElementById('gameQuestionsPerTeam').value),
            questionSeconds: Number(document.getElementById('gameQuestionSeconds').value),
        };
        try {
            const data = await requestJson('/games', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            showMessage(data.message, data.success ? 'success' : 'error');
        } catch (error) {
            console.error('Could not create the game:', error);
            showMessage(error.message, 'error');
        }
    });

    // Edit a game
    const gameModal = document.getElementById('gameModal');
    const teamsContainer = document.getElementById('editTeams');
    const addTeamButton = document.getElementById('addTeamButton');

    // One row per team: name and color. Only the last team can be removed,
    // so the others keep their position and their questions.
    function renderTeams(teams) {
        teamsContainer.replaceChildren(...teams.map((team, index) => {
            const row = document.createElement('div');
            row.className = 'team-row';

            const dot = document.createElement('span');
            dot.className = 'team-dot';
            dot.style.backgroundColor = window.TEAM_COLORS[team.color] || '#CCCCCC';

            const name = document.createElement('input');
            name.type = 'text';
            name.maxLength = 50;
            name.value = team.name;
            name.required = true;
            name.setAttribute('aria-label', t('teamNameLabel', { number: index + 1 }));
            name.addEventListener('input', () => { teams[index].name = name.value; });

            const color = document.createElement('select');
            color.setAttribute('aria-label', t('teamColorLabel', { number: index + 1 }));
            colorNames.forEach(colorName => {
                const option = document.createElement('option');
                option.value = colorName;
                option.textContent = colorLabel(colorName);
                color.appendChild(option);
            });
            color.value = team.color;
            color.addEventListener('change', () => {
                // If the team still has its color's default name, the name changes with the color;
                // a custom name is left alone
                if (isDefaultName(teams[index].name, teams[index].color)) {
                    teams[index].name = teamNameForColor(color.value);
                    name.value = teams[index].name;
                }
                teams[index].color = color.value;
                dot.style.backgroundColor = window.TEAM_COLORS[color.value];
            });

            row.append(dot, name, color);
            if (index === teams.length - 1 && teams.length > limits.MIN_TEAMS) {
                const remove = document.createElement('button');
                remove.type = 'button';
                remove.className = 'delete-button';
                remove.textContent = t('remove');
                remove.addEventListener('click', () => {
                    teams.pop();
                    renderTeams(teams);
                });
                row.appendChild(remove);
            }
            return row;
        }));
        addTeamButton.style.display = teams.length < limits.MAX_TEAMS ? '' : 'none';
    }

    let editingTeams = [];
    let editingMode = null;     // Game mode when the form was opened
    let editingQuestions = 0;   // Game questions when the form was opened

    addTeamButton.addEventListener('click', () => {
        const usedColors = new Set(editingTeams.map(team => team.color));
        const color = colorNames.find(colorName => !usedColors.has(colorName)) || colorNames[0];
        editingTeams.push({ name: teamNameForColor(color), color });
        renderTeams(editingTeams);
    });

    document.querySelectorAll('.edit-button').forEach(button => {
        button.addEventListener('click', () => {
            const game = JSON.parse(button.closest('tr').dataset.game);
            document.getElementById('editGameId').value = game.id;
            document.getElementById('editGameName').value = game.name;
            document.getElementById('editGameMode').value = game.mode;
            document.getElementById('editGameQuestionsPerTeam').value = game.questionsPerTeam;
            // A time that is not in the list (for example, from an imported file) is added as an option
            const timeSelect = document.getElementById('editGameQuestionSeconds');
            timeSelect.querySelectorAll('option[data-custom]').forEach(option => option.remove());
            if (![...timeSelect.options].some(option => Number(option.value) === game.questionSeconds)) {
                const option = new Option(t('secondsOption', { count: game.questionSeconds }), game.questionSeconds);
                option.dataset.custom = '1';
                timeSelect.add(option);
            }
            timeSelect.value = game.questionSeconds;
            editingMode = game.mode;
            editingQuestions = game.questionCount;
            editingTeams = game.teams.map(team => ({ ...team }));
            renderTeams(editingTeams);
            showEditFields(game.mode);
            previousEditMode = game.mode;
            openModal(gameModal);
        });
    });

    // Shows or hides the teams according to the mode chosen in the edit form
    const editModeSelect = document.getElementById('editGameMode');
    const editQuestionsInput = document.getElementById('editGameQuestionsPerTeam');
    function showEditFields(mode) {
        const individual = mode === 'individual';
        document.getElementById('editTeamsGroup').style.display = individual ? 'none' : '';
        setQuestionsField(editQuestionsInput, document.getElementById('editGameQuestionsLabel'), null, individual);
    }
    let previousEditMode = null; // Mode chosen before the last change in the form
    editModeSelect.addEventListener('change', () => {
        const mode = editModeSelect.value;
        const fromIndividual = previousEditMode === 'individual';
        const toIndividual = mode === 'individual';
        const value = Number(editQuestionsInput.value) || 0;
        if (toIndividual && !fromIndividual) {
            // From questions per team to questions in total
            const total = value * Math.max(1, editingTeams.length);
            editQuestionsInput.value = Math.min(limits.MAX_INDIVIDUAL_QUESTIONS, Math.max(total, editingQuestions, 1));
        } else if (fromIndividual && !toIndividual) {
            // To a mode with teams: if it has none, the usual ones are created (3, named after their color)
            if (editingTeams.length < limits.MIN_TEAMS) {
                editingTeams = colorNames.slice(0, 3).map(color => ({ name: teamNameForColor(color), color }));
                renderTeams(editingTeams);
            }
            const perTeam = Math.ceil(Math.max(value, editingQuestions) / editingTeams.length);
            editQuestionsInput.value = Math.min(limits.MAX_QUESTIONS_PER_TEAM, Math.max(12, perTeam));
        }
        previousEditMode = mode;
        showEditFields(mode);
    });

    document.getElementById('editGameForm').addEventListener('submit', async (event) => {
        event.preventDefault();
        const id = document.getElementById('editGameId').value;
        const newMode = document.getElementById('editGameMode').value;

        // Changing the mode moves the questions: warn first
        if (newMode !== editingMode && editingQuestions > 0) {
            const message = newMode === 'levels' ? t('modeToLevels')
                : newMode === 'individual' ? t('modeToIndividual')
                    : t('modeToShared');
            if (!await confirmDialog({ title: t('modeTitle'), message, confirmText: t('changeMode') })) return;
        }

        const payload = {
            name: document.getElementById('editGameName').value,
            mode: document.getElementById('editGameMode').value,
            questionsPerTeam: Number(document.getElementById('editGameQuestionsPerTeam').value),
            questionSeconds: Number(document.getElementById('editGameQuestionSeconds').value),
            teams: editingTeams,
        };
        try {
            const data = await requestJson(`/games/${id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            showModalMessage(data.message, data.success ? 'success' : 'error');
        } catch (error) {
            console.error('Could not update the game:', error);
            showModalMessage(error.message, 'error');
        }
    });

    // Import a game from a file. Errors are shown in a list that does not go away on its own,
    // so the file can be fixed calmly.
    const importForm = document.getElementById('importGameForm');
    const importButton = document.getElementById('importButton');
    const importErrors = document.getElementById('importErrors');
    importForm.addEventListener('submit', async (event) => {
        event.preventDefault();
        importErrors.classList.add('hidden');
        importButton.disabled = true;
        importButton.textContent = t('importing');
        try {
            const data = await requestJson('/games/import', { method: 'POST', body: new FormData(importForm) });
            if (data.success) {
                closeModal(document.getElementById('importModal'));
                showGamesMessage(data.message, 'success');
                return;
            }
            document.getElementById('importErrorsTitle').textContent = data.message;
            const list = document.getElementById('importErrorsList');
            list.replaceChildren(...(data.errors || []).map(text => {
                const item = document.createElement('li');
                item.textContent = text;
                return item;
            }));
            importErrors.classList.remove('hidden');
        } catch (error) {
            console.error('Could not import the game:', error);
            showGamesMessage(error.message, 'error');
        } finally {
            importButton.disabled = false;
            importButton.textContent = t('importGame');
        }
    });

    // Delete a game
    document.querySelectorAll('.table-container .delete-button').forEach(button => {
        button.addEventListener('click', async () => {
            button.closest('details').removeAttribute('open');
            const name = JSON.parse(button.closest('tr').dataset.game).name;
            if (!await confirmDialog({
                title: t('deleteGameTitle'),
                message: t('deleteGameMessage', { name }),
                confirmText: t('deleteGame'),
                danger: true,
            })) return;
            try {
                const data = await requestJson(`/games/${button.dataset.id}`, { method: 'DELETE' });
                showGamesMessage(data.message, data.success ? 'success' : 'error');
            } catch (error) {
                console.error('Could not delete the game:', error);
                showGamesMessage(error.message, 'error');
            }
        });
    });
}

// ===============================
// NAVIGATION AND SIGN-OUT BUTTONS
// ===============================
const navigationButtons = {
    homeButton: '/',
    gamesButton: '/games',
    questionsButton: '/dashboard',
    usersButton: '/users',
    helpButton: '/help',
};

Object.entries(navigationButtons).forEach(([buttonId, url]) => {
    const button = document.getElementById(buttonId);
    if (button) {
        button.addEventListener('click', () => {
            window.location.href = url;
        });
    }
});

// Sign-out button
const logoutButton = document.getElementById('logoutButton');
if (logoutButton) {
    logoutButton.addEventListener('click', () => {
        fetch('/logout', {
            method: 'POST'
        })
        .then(response => {
            if (response.ok) {
                window.location.href = '/login';
            } else {
                notify(t('logoutFailed'), 'error');
            }
        })
        .catch(error => {
            console.error('Error:', error);
            notify(t('logoutFailed'), 'error');
        });
    });
}
