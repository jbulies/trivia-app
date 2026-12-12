// SPDX-FileCopyrightText: 2026 jbulies
// SPDX-License-Identifier: AGPL-3.0-or-later

// ===============================
// UTILIDADES COMUNES
// ===============================

// Hace una petición y devuelve la respuesta en JSON.
// Si la sesión ha expirado, redirige a la página de inicio de sesión.
async function requestJson(url, options) {
    const response = await fetch(url, options);
    const redirectedToLogin = response.redirected && new URL(response.url).pathname === '/login';

    if (response.status === 401 || redirectedToLogin) {
        window.location.href = '/login';
        throw new Error('Tu sesión ha expirado. Inicia sesión de nuevo.');
    }

    try {
        return await response.json();
    } catch {
        throw new Error('Respuesta inesperada del servidor.');
    }
}

// ===============================
// AVISOS FLOTANTES
// ===============================
// Aparecen abajo a la derecha y se van solos (los de error duran más). Se pausan con el ratón
// encima. La región es aria-live, así que los lectores de pantalla los anuncian.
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
        + '<button type="button" class="toast-close" aria-label="Cerrar aviso"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6 6l12 12M18 6L6 18" /></svg></button>';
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

// Tras una operación correcta la página se recarga para reflejar los cambios,
// y el aviso se muestra al cargar de nuevo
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

// Resultado de una operación. Si fue correcta, recarga la página con el aviso.
// Si hubo un error dentro de un diálogo, se muestra en su caja, junto al formulario, y el
// diálogo sigue abierto para no perder lo escrito; fuera de un diálogo, como aviso flotante.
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
// MENÚ DESPLEGABLE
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
        // Abierto con el teclado (Intro o espacio): el foco pasa a la primera opción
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

    // Escape cierra el menú y devuelve el foco al botón
    document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && menuIsOpen()) {
            setMenuOpen(false);
            dropdownToggle.focus();
        }
    });

    // Oculta el menú al elegir una opción
    dropdownMenu.addEventListener('click', (event) => {
        if (event.target.closest('a')) {
            event.preventDefault();
        }
        setMenuOpen(false);
    });
}

// ===============================
// DIÁLOGOS
// ===============================
// Un botón con data-open-modal="id" abre ese diálogo; la × y los botones data-close-modal
// (Cancelar) lo cierran, igual que la tecla Escape. Al abrirse, el foco va al primer campo y
// no sale del diálogo con Tab; al cerrarse vuelve al botón que lo abrió.
const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';
const openModals = [];

// Los lectores de pantalla anuncian cada diálogo con su título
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
    // El primer campo visible (el editor de texto enriquecido oculta su textarea)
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

    // El foco vuelve a quien abrió el diálogo; si estaba en un menú "…" ya cerrado, al menú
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

    // Escape cierra solo el diálogo de encima (p. ej. la confirmación, no el formulario de debajo)
    if (event.key === 'Escape') {
        event.preventDefault();
        if (top.onCancel) top.onCancel();
        else closeModal(top);
        return;
    }

    // Tab no sale del diálogo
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

// Confirmación propia en lugar de confirm(): devuelve una promesa con true si se acepta.
// En las acciones destructivas el botón es rojo y el foco empieza en Cancelar.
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
            <button type="button" id="confirmCancel" class="secondary-button">Cancelar</button>
            <button type="button" id="confirmAccept"></button>
        </div>
    </div>`;
document.body.appendChild(confirmModal);

function confirmDialog({ title, message, confirmText = 'Continuar', danger = false }) {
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
        // Pulsar fuera de la caja también cancela
        confirmModal.onclick = (event) => { if (event.target === confirmModal) finish(false); };

        openModal(confirmModal, danger ? cancel : accept);
    });
}

// Menús "…" de las filas (<details>): se cierran al pulsar fuera o al abrir otro
document.addEventListener('click', (event) => {
    document.querySelectorAll('details.row-menu[open]').forEach(menu => {
        if (!menu.contains(event.target)) menu.removeAttribute('open');
    });
});

// ===============================
// LÓGICA PARA LA PÁGINA PRINCIPAL (index.ejs)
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

    // Iconos de las casillas respondidas (mismo trazo que los de Correcto e Incorrecto)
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
    // Modo individual (seminarios): un solo color, que no es de ningún equipo
    const INDIVIDUAL_COLOR = '#455A64';
    // Color del cronómetro cuando no responde ningún equipo (una pregunta ya respondida)
    const NEUTRAL_COLOR = '#1A7D62';

    let teams = [];             // Equipos del juego: [{ name, color }]
    let currentGameId = null;   // Juego de la partida en curso
    let gameMode = 'levels';    // 'levels' (por niveles), 'shared' (banco común) o 'individual'
    let playable = false;       // El juego se puede jugar y quedan preguntas sin responder
    let turn = null;            // Índice del equipo en turno, o null si ya no quedan preguntas
    let started = true;         // false mientras se presenta el juego, antes de pulsar Comenzar
    let questionsList = [];     // Preguntas del tablero
    let scoresByRound = [];     // Rondas cerradas: [[puntos equipo 1, puntos equipo 2, ...], ...]
    let openRound = null;       // Ronda abierta: { points: [...], answers: [...] }
    let currentQuestion = null; // Pregunta abierta
    let isSaving = false;       // Evita registrar dos veces la misma respuesta
    let timerInterval;
    let questionSeconds = 60;   // Tiempo para responder cada pregunta, según el juego
    let waveTimer = null;       // Ola de colores de la presentación en banco común
    let waveTeam = 0;           // Equipo cuyo color muestra la ola en este momento

    // Ola: cada WAVE_HOLD ms el tablero pasa al color del equipo siguiente, en diagonal desde la
    // esquina superior izquierda; el recorrido completo dura WAVE_SPREAD ms (más 2 s de fundido, en CSS)
    const WAVE_HOLD = 5000;
    const WAVE_SPREAD = 2500;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

    const teamColor = (team) => (teams[team] ? teams[team].color : DEFAULT_COLOR);
    const teamName = (team) => (teams[team] ? teams[team].name : '');
    const isShared = () => gameMode === 'shared';
    // Individual: sin equipos, turnos ni marcador; cada pregunta solo se marca como respondida
    const isIndividual = () => gameMode === 'individual';
    const hasTurn = () => turn !== null;
    const answeredCount = () => questionsList.filter(question => question.answered).length;
    const isFinished = () => questionsList.length > 0 && answeredCount() === questionsList.length;
    // Presentación: antes de empezar, el tablero se ve con todos sus colores y la tarjeta del turno
    // muestra el nombre del juego con el botón Comenzar. Solo si el juego se puede jugar.
    const isPresenting = () => !started && playable;
    // En banco común, la presentación es una ola que recorre los colores de los equipos.
    // Sin animaciones (preferencia del sistema), las casillas alternan los colores, fijas.
    const usesWave = () => isShared() && isPresenting() && !reducedMotion.matches;

    // Texto oscuro o blanco sobre un color, el que tenga más contraste (WCAG):
    // oscuro sobre amarillo, rojo y azul; blanco sobre morado y pizarra (colores en lib/game.js)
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

    // Mezcla un color con blanco: amount es la parte del color (0 = blanco, 1 = el color)
    const OFF_TURN_TINT = 0.3;
    const OFF_TURN_INK = '#3E4C55';
    const OFF_TURN_RING_TINT = 0.5;
    // Pregunta recién calificada: no se atenúa hasta que termina su animación
    let settlingQuestion = null;
    const SETTLE_MS = 1100;
    function tint(hex, amount) {
        const channels = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
        return '#' + channels.map(c => Math.round(255 - (255 - c) * amount).toString(16).padStart(2, '0')).join('');
    }

    // Color y contenido de una casilla.
    // Libre: llena, con su número, del color de su equipo (por niveles) o del equipo en turno (banco común).
    // Por niveles, las libres de los equipos que no tienen el turno se ven atenuadas (pero se pueden abrir).
    // Respondida: vacía (fondo blanco), con un aro del color del equipo que la respondió
    // y un icono grande de acierto o fallo en lugar del número.
    function paintButton(question) {
        const button = question.button;
        const number = String(question.boardNumber);

        button.classList.toggle('answered', question.answered);
        button.classList.toggle('correct', question.answered && question.correct);
        button.classList.toggle('wrong', question.answered && !question.correct);
        button.classList.remove('just-answered');
        // Por niveles se atenúa todo lo que no es del equipo en turno: sus casillas libres y también las
        // respondidas. La recién calificada espera a que termine su animación (settlingQuestion).
        const offTurn = !isShared() && !isIndividual() && hasTurn() && !isPresenting()
            && question.team !== turn && question !== settlingQuestion;
        button.classList.toggle('off-turn', offTurn);

        button.classList.toggle('plain', question.answered && isIndividual());
        button.style.color = '';

        if (isIndividual()) {
            // Libre: color pizarra con el número en blanco. Respondida: en contorno, con el número
            // en gris claro y sin acierto ni fallo (el profesor califica por su cuenta)
            button.style.setProperty('--team', INDIVIDUAL_COLOR);
            button.style.backgroundColor = question.answered ? '' : INDIVIDUAL_COLOR;
            if (!question.answered) button.style.color = '#FFFFFF';
            button.replaceChildren(number);
            button.removeAttribute('title');
            button.setAttribute('aria-label', question.answered ? `Pregunta ${number}, respondida` : `Pregunta ${number}`);
            return;
        }

        if (!question.answered) {
            button.style.removeProperty('--team');
            // En banco común, durante la presentación: el color de la ola o, sin animaciones,
            // los colores de los equipos alternados
            const colorTeam = !isShared() ? question.team
                : usesWave() ? waveTeam
                    : isPresenting() ? (question.boardNumber - 1) % teams.length
                        : turn;
            const color = teamColor(colorTeam);
            if (button.classList.contains('off-turn')) {
                // Atenuada: un tono claro del color y el número en gris oscuro, que se sigue leyendo desde lejos
                button.style.backgroundColor = tint(color, OFF_TURN_TINT);
                button.style.color = OFF_TURN_INK;
            } else {
                button.style.backgroundColor = color;
                button.style.color = textColorFor(color);
            }
            button.replaceChildren(number);
            button.removeAttribute('title');
            button.setAttribute('aria-label', `Pregunta ${number}`);
        } else {
            button.style.backgroundColor = '';
            // Atenuada: el aro en un tono claro del color del equipo (el icono se suaviza en CSS)
            const ring = teamColor(question.answeredBy);
            button.style.setProperty('--team', offTurn ? tint(ring, OFF_TURN_RING_TINT) : ring);
            button.replaceChildren(resultIcon(question.correct));
            button.title = `Pregunta ${number}`;
            button.setAttribute('aria-label', `Pregunta ${number}, respondida por ${teamName(question.answeredBy)}: ${question.correct ? 'correcta' : 'incorrecta'}`);
        }
    }

    // ----- Tamaño del tablero -----
    // En pantallas anchas (proyector) el tablero ocupa todo el alto disponible: se elige el número
    // de columnas con el que las casillas salen más grandes, prefiriendo filas completas.
    // En pantallas estrechas las casillas tienen un tamaño fijo y el tablero crece hacia abajo.
    const wideScreen = window.matchMedia('(min-width: 900px)');
    const TILE_MAX = 132;
    const TILE_MIN = 44;
    const TILE_SMALL = 64;
    const GAP_RATIO = 0.18; // separación entre casillas, en proporción a su tamaño

    function fitBoard() {
        const count = questionsList.length;
        if (!count || boardView.style.display === 'none') return;
        const style = getComputedStyle(boardCard);
        const width = boardCard.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
        if (width <= 0) return;

        // Columnas "limpias": por niveles, cada equipo empieza en una fila nueva (12, 12 y 12 en 6
        // columnas son dos filas por equipo); en los demás modos, la última fila queda completa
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
                // Una fila partida (por un equipo o por ser la última) se ve desordenada:
                // solo se elige si gana bastante tamaño
                const score = capped * (isClean(c) ? 1 : byTeam ? 0.85 : 0.92);
                if (score > best.score + 0.5) best = { cols: c, score, size: capped };
            }
            cols = best.cols;
            size = Math.max(TILE_MIN, Math.floor(best.size));
        } else {
            size = Math.min(TILE_SMALL, Math.floor(width / (1 + GAP_RATIO)));
            const maxCols = Math.max(1, Math.min(count, Math.floor((width + size * GAP_RATIO) / (size * (1 + GAP_RATIO)))));
            // Por niveles, menos columnas si así cada equipo empieza en fila nueva (con 3 como mínimo)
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

    // ----- Tarjeta del turno (al lado del tablero) -----
    // Presentación: el nombre del juego y el botón Comenzar. Por niveles y banco común: el equipo
    // en turno, en su color. Individual: el avance. Se oculta cuando ya no quedan preguntas.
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
        levels: 'Cada equipo responde las casillas de su color.',
        shared: 'Las casillas son de todos: responde el equipo en turno.',
        individual: 'Abre las casillas en el orden que quieras.',
    };

    function showTurn() {
        turnBar.classList.toggle('presenting', isPresenting());
        turnBar.classList.toggle('progress', !isPresenting() && isIndividual());
        if (isPresenting()) {
            const start = document.createElement('button');
            start.type = 'button';
            start.id = 'startGameButton';
            start.className = 'start-button';
            start.textContent = 'Comenzar';
            start.addEventListener('click', startGame);
            turnBar.replaceChildren(...turnCard('Presentación', gameTitle.textContent, PRESENTATION_HINTS[gameMode]), start);
            turnBar.style.backgroundColor = '';
            turnBar.style.color = '';
        } else if (isIndividual()) {
            // Avance del seminario
            const done = answeredCount();
            const total = questionsList.length;
            const bar = document.createElement('span');
            bar.className = 'progress-bar';
            const fill = document.createElement('span');
            fill.style.width = `${total ? Math.round(done / total * 100) : 0}%`;
            bar.append(fill);
            turnBar.replaceChildren(...turnCard('Avance', `${done} de ${total}`, 'preguntas respondidas'), bar);
            turnBar.setAttribute('aria-label', `Respondidas: ${done} de ${total}`);
            turnBar.style.backgroundColor = INDIVIDUAL_COLOR;
            turnBar.style.color = '#FFFFFF';
        } else if (hasTurn()) {
            const color = teamColor(turn);
            turnBar.replaceChildren(...turnCard('Turno', teamName(turn), isShared() ? 'Elige cualquier casilla' : 'Elige una casilla de su color'));
            turnBar.style.backgroundColor = color;
            turnBar.style.color = textColorFor(color);
        }
        if (isPresenting() || !isIndividual()) turnBar.removeAttribute('aria-label');
        showBoardSide();
    }

    // Lo que acompaña al tablero: la tarjeta del turno y el marcador en vivo
    function showBoardSide() {
        // En el modo individual la tarjeta muestra el avance hasta el final; con equipos, el turno
        const showCard = isPresenting() || (isIndividual() ? !gameProblem.textContent && questionsList.length > 0 : hasTurn());
        turnBar.style.display = showCard ? '' : 'none';
        // El marcador no existe en el modo individual
        liveScore.style.display = !isIndividual() && !gameProblem.textContent && teams.length > 0 ? '' : 'none';
        if (scoreMenuItem) scoreMenuItem.style.display = isIndividual() ? 'none' : '';
        // Partida terminada: se puede volver a los resultados desde el tablero
        resultsButton.style.display = hasResults() ? '' : 'none';
    }

    // Ola de la presentación en banco común. Cada casilla espera según su distancia a la esquina
    // superior izquierda, así el color nuevo recorre el tablero en diagonal.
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

    // Comenzar la partida: termina la presentación y aparece el turno
    async function startGame() {
        if (started) return;
        try {
            const result = await requestJson('/start-game', { method: 'POST' });
            if (!result.success) throw new Error(result.message || 'No se pudo comenzar la partida.');
            started = true;
            stopWave();
            questionsList.forEach(question => paintButton(question));
            showTurn();
        } catch (error) {
            console.error('Error al comenzar la partida:', error);
            notify(error.message || 'No se pudo comenzar la partida.', 'error');
        }
    }

    // Equipo que responde una pregunta: en banco común, el equipo en turno; por niveles, el dueño
    // de la pregunta. null en una pregunta ya respondida o sin equipo.
    function answeringTeamOf(question) {
        const team = isShared() ? turn : question.team;
        return question.answered || team === null || !teams[team] ? null : team;
    }

    // Etiqueta "Responde: Equipo N" en la página de la pregunta, en el color del equipo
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
        turnInfo.replaceChildren('Responde: ', name);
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
                throw new Error('No se pudieron cargar los datos de la partida.');
            }

            const questions = data.questions;
            teams = data.game.teams;
            currentGameId = data.game.id;
            gameMode = data.game.mode;
            document.body.dataset.mode = gameMode;
            playable = !data.problem && questions.some(question => !question.answered);
            // Individual: un solo botón, Respondida, en lugar de Correcto e Incorrecto
            correctAnswerBtn.style.display = wrongAnswerBtn.style.display = isIndividual() ? 'none' : '';
            doneAnswerBtn.style.display = isIndividual() ? '' : 'none';
            questionSeconds = Number.isInteger(data.game.questionSeconds) ? data.game.questionSeconds : 60;
            started = data.started !== false;
            // Si el juego no se puede jugar, no se muestra el turno
            turn = Number.isInteger(data.turn) && !data.problem ? data.turn : null;
            gameTitle.textContent = data.game.name;
            gameProblem.textContent = data.problem ? `No se puede jugar: ${data.problem} Elige otro juego en Nueva partida o completa sus preguntas.` : '';
            gameProblem.style.display = data.problem ? '' : 'none';
            questionsList = questions;
            setScoreboard(data.scoreboard);

            questions.forEach((question, index) => {
                const button = document.createElement('button');
                button.type = 'button';
                button.className = 'button';
                button.addEventListener('click', () => showQuestion(question));

                // Número consecutivo en el tablero, aunque los números reales no lo sean
                question.boardNumber = index + 1;
                question.button = button;
                paintButton(question);
                mainDiv.appendChild(button);
            });
            showTurn();
            fitBoard();
            startWave();
            if (hasResults()) showResults(false);

            // Si la partida empezó sola y el usuario tiene varios juegos, se le pregunta cuál jugar
            if (!data.chosen) {
                const games = await requestJson('/my-games');
                if (Array.isArray(games) && games.length > 1) {
                    openNewGameModal(games, false);
                }
            }
        } catch (error) {
            console.error('Error cargando preguntas:', error);
        }
    }

    async function showQuestion(question) {
        // Abrir una pregunta durante la presentación comienza la partida
        if (!started) await startGame();
        try {
            const data = await requestJson(`/questions/${question.id}`);
            if (!data || data.id !== question.id) {
                throw new Error('Pregunta no encontrada');
            }

            currentQuestion = question;
            questionText.innerHTML = data.question;
            questionImage.src = data.image ? `/img/${data.image}` : '';
            questionImage.style.display = data.image ? 'block' : 'none';
            questionPage.classList.toggle('has-image', Boolean(data.image));
            questionPage.classList.remove('answer-shown');
            questionNumber.textContent = `Pregunta ${question.boardNumber} de ${questionsList.length}`;
            answerContent.innerHTML = data.answer;
            answerText.style.display = 'none';
            showAnswerButton.disabled = false;
            showAnswerButton.style.display = '';

            // Una pregunta ya respondida se puede ver, pero no volver a calificar
            setGradingEnabled(!question.answered);
            correctAnswerBtn.title = wrongAnswerBtn.title = doneAnswerBtn.title = question.answered ? 'Esta pregunta ya fue respondida' : '';

            questionPage.style.display = 'block';
            mainDiv.style.display = 'none';
            boardView.style.display = 'none';
            resultsView.style.display = 'none';
            turnBar.style.display = 'none';
            showAnsweringTeam(question);
            // El anillo del cronómetro va en el color del equipo que responde
            const team = answeringTeamOf(question);
            timerElement.style.setProperty('--ring', isIndividual() ? INDIVIDUAL_COLOR : team === null ? NEUTRAL_COLOR : teamColor(team));
            window.scrollTo(0, 0);
            startTimer();
        } catch (error) {
            console.error('Error al cargar la pregunta:', error);
            notify('No se pudo cargar la pregunta.', 'error');
        }
    }

    // Cronómetro de la pregunta: un anillo que se vacía. Hasta 1 minuto se cuentan los segundos;
    // con más tiempo, minutos y segundos ("1:30"), que se leen mejor desde lejos.
    // El anillo pasa a ámbar en los últimos 15 s y a rojo en los últimos 5.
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
        timeUnitElement.textContent = inMinutes ? 'minutos' : 'segundos';
        timerProgress.style.strokeDasharray = RING_LENGTH.toFixed(1);
        // El anillo vuelve a estar lleno al instante, sin animar la vuelta atrás
        timerElement.classList.add('is-resetting');
        timerElement.classList.remove('is-over');
        showTime();
        void timerElement.offsetWidth;
        timerElement.classList.remove('is-resetting');
        timerInterval = setInterval(() => {
            if (timeLeft <= 0) {
                clearInterval(timerInterval);
                timerElement.classList.add('is-over');
                // El navegador puede bloquear el sonido; no es un error de la aplicación
                timeUpSound.play().catch(() => {});
            } else {
                timeLeft--;
                showTime();
            }
        }, 1000);
    }

    // Registra la respuesta en el servidor, que lleva el marcador y cierra las rondas.
    // En el modo individual solo marca la pregunta como respondida (`correct` es null).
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
                throw new Error(result.message || 'No se pudo guardar la respuesta.');
            }

            currentQuestion.answered = true;
            currentQuestion.answeredBy = result.team;
            currentQuestion.correct = correct;
            // Pasa el turno: cambian la tarjeta y, según el modo, el color o el atenuado de las casillas
            turn = Number.isInteger(result.turn) ? result.turn : null;
            playable = questionsList.some(question => !question.answered);
            const answered = currentQuestion;
            settlingQuestion = answered;
            questionsList.forEach(question => paintButton(question));
            setScoreboard(result.scoreboard);
            showTurn();
            goBack();
            // Con el tablero ya visible, el icono se dibuja y la casilla da un pequeño rebote;
            // después, si su equipo ya no tiene el turno, se atenúa con un fundido
            answered.button.classList.add('just-answered');
            setTimeout(() => {
                if (settlingQuestion !== answered) return;
                settlingQuestion = null;
                paintButton(answered);
            }, SETTLE_MS);
            // Era la última: cuando se ha visto su resultado, el tablero da paso a los resultados
            // (si el usuario sigue en el tablero)
            if (hasResults()) {
                setTimeout(() => {
                    if (hasResults() && boardView.style.display !== 'none') showResults(true);
                }, RESULTS_DELAY);
            }
        } catch (error) {
            console.error('Error al guardar la respuesta:', error);
            notify(error.message || 'No se pudo guardar la respuesta.', 'error');
            setGradingEnabled(!currentQuestion.answered);
        } finally {
            isSaving = false;
        }
    }

    // ----- Marcador -----
    // Cuenta las rondas cerradas y la ronda abierta: los puntos cambian en cuanto se califica.
    // En la ronda abierta, un equipo que todavía no ha respondido aparece "por responder".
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

    // "Ronda 2", "Ronda 2 en curso" o "Partida terminada"
    function roundLabel() {
        if (isFinished()) return 'Partida terminada';
        const number = scoresByRound.length + 1;
        return roundIsOpen() ? `Ronda ${number} en curso` : `Ronda ${number}`;
    }

    const pointsText = (points) => `${points} ${points === 1 ? 'punto' : 'puntos'}`;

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
            `${answeredCount()} de ${questionsList.length} ${questionsList.length === 1 ? 'pregunta respondida' : 'preguntas respondidas'}`;

        // Marcador en vivo, al lado del tablero: durante la partida, los equipos siempre en el mismo
        // orden (no saltan de sitio en cada acierto); al terminar, de más a menos puntos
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

    // Tarjetas de la vista Marcador, de más a menos puntos. Los empatados comparten el puesto.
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
            // Sin puntos todavía no hay puestos que mostrar
            placeEl.textContent = best > 0 ? `${place}.º` : '';
            top.append(placeEl);
            if (best > 0 && total[index] === best) {
                const badge = document.createElement('span');
                badge.className = 'round-badge';
                badge.textContent = leaders > 1 ? 'Empate' : isFinished() ? 'Ganador' : 'Va ganando';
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
            unit.textContent = total[index] === 1 ? 'punto' : 'puntos';
            points.append(number, unit);

            card.append(top, name, points);
            return card;
        }));
    }

    // Tabla por rondas: una columna por equipo, una fila por ronda (la abierta, marcada "en curso")
    // y el total al pie
    function updateScoreTable(total) {
        const table = document.querySelector('#scoreTable table');
        const headRow = table.querySelector('thead tr');

        const cell = (tag, content, className) => {
            const element = document.createElement(tag);
            // textContent: los nombres de equipo nunca se interpretan como HTML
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

        const corner = cell('th', 'Ronda');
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
            tr.append(rowHeader(`Ronda ${index + 1}`), ...teams.map((team, t) => cell('td', Number(round[t]) || 0)));
            return tr;
        });
        if (roundIsOpen()) {
            const tr = document.createElement('tr');
            tr.className = 'open-round';
            const note = document.createElement('span');
            note.className = 'round-note';
            note.textContent = ' · en curso';
            tr.append(
                rowHeader(`Ronda ${scoresByRound.length + 1}`, note),
                ...teams.map((team, t) => (Number(openRound.answers[t]) > 0
                    ? cell('td', Number(openRound.points[t]) || 0)
                    : cell('td', 'por responder', 'pending')))
            );
            rows.push(tr);
        }
        table.querySelector('tbody').replaceChildren(...rows);

        const totalRow = document.createElement('tr');
        totalRow.append(rowHeader('Total'), ...total.map(points => cell('td', points)));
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
        // El botón desaparece: el foco pasa a la respuesta, que los lectores de pantalla leen
        answerText.focus();
    }

    // Vuelve al tablero sin marcar la pregunta como respondida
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

    // ----- Resultados -----
    // Al terminar la partida, el tablero (todas las casillas respondidas) da paso a una pantalla
    // que dice quién ganó: el ganador en grande y la clasificación, con los aciertos y fallos de
    // cada equipo en una tira. En el modo individual, solo que se respondieron todas las preguntas.
    const RESULTS_DELAY = 1500; // tras calificar la última, el tiempo para ver su casilla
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

    // "A", "A y B", "A, B y C"
    const joinNames = (names) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}` : names[0] || '');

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
            // Sin ganador ni calificación: una tarjeta centrada, con los botones dentro
            medals.replaceChildren(medal(INDIVIDUAL_COLOR, RESULT_PATHS.correct));
            title.textContent = count === 1 ? 'Se respondió la pregunta' : `Se respondieron las ${count} preguntas`;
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

        // Aciertos y fallos de cada equipo, en el orden del tablero
        const answersOf = (team) => questionsList.filter(question => question.answered && question.answeredBy === team);

        if (winners.length === 1) {
            const [winner] = winners;
            const hits = answersOf(winner).filter(question => question.correct).length;
            title.textContent = `Gana ${teamName(winner)}`;
            subtitle.textContent = `${pointsText(best)} · ${hits} de ${answersOf(winner).length} aciertos`;
        } else if (winners.length > 1) {
            title.textContent = 'Empate';
            subtitle.textContent = `${joinNames(winners.map(teamName))} · ${pointsText(best)} cada uno`;
        } else {
            title.textContent = 'Sin ganador';
            subtitle.textContent = 'Ningún equipo sumó puntos';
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
            place.textContent = `${1 + total.filter(points => points > total[team]).length}.º`;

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
            strip.setAttribute('aria-label', `${hits} ${hits === 1 ? 'acierto' : 'aciertos'} y ${misses} ${misses === 1 ? 'fallo' : 'fallos'}`);
            strip.append(...answers.map(question => {
                const dot = document.createElement('span');
                dot.className = 'results-dot ' + (question.correct ? 'correct' : 'wrong');
                dot.append(svgIcon(RESULT_PATHS[question.correct ? 'correct' : 'wrong'], 'results-dot-icon'));
                return dot;
            }));
            const detail = document.createElement('span');
            detail.className = 'results-detail';
            detail.textContent = answers.length
                ? `${hits} de ${answers.length} aciertos · ${Math.round(hits / answers.length * 100)} %`
                : 'Sin preguntas respondidas';
            record.append(strip, detail);

            const points = document.createElement('span');
            points.className = 'results-points';
            const number = document.createElement('span');
            number.textContent = total[team];
            const unit = document.createElement('span');
            unit.textContent = total[team] === 1 ? 'punto' : 'puntos';
            points.append(number, unit);

            item.append(place, name, record, points);
            return item;
        }));
    }

    // animate: con la entrada animada (al terminar la partida); al recargar, sin ella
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

    // Volver desde el marcador: a los resultados si la partida terminó, si no al tablero
    function goHome() {
        if (hasResults()) showResults(false);
        else goBack();
    }

    // ----- Nueva partida: elegir el juego -----
    const newGameModal = document.getElementById('newGameModal');
    const gameOptions = document.getElementById('gameOptions');

    const modeLabel = (mode) => ({ levels: 'por niveles', shared: 'banco común', individual: 'individual' }[mode] || mode);

    // Muestra la lista de juegos. `warn`: avisar de que se pierde la partida actual.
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
            const teamsText = game.mode === 'individual' ? 'sin equipos' : `${game.teamCount} equipos`;
            details.textContent = `${teamsText}, ${modeLabel(game.mode)}, ${game.questionCount} ${game.questionCount === 1 ? 'pregunta' : 'preguntas'}`
                + (playable ? '' : `. No se puede jugar: ${game.problem}`);
            text.append(name, details);

            label.append(radio, text);
            return label;
        }));
        // Si el juego actual no se puede jugar, se marca el primero que sí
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
            if (!Array.isArray(games)) throw new Error('No se pudieron cargar los juegos.');
            openNewGameModal(games, questionsList.some(question => question.answered) || scoresByRound.length > 0);
        } catch (error) {
            console.error('Error al cargar los juegos:', error);
            notify(error.message || 'No se pudieron cargar los juegos.', 'error');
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
                throw new Error(result.message || 'No se pudo empezar la partida.');
            }
            // El tablero cambia por completo (otro juego, otros equipos): se recarga
            location.reload();
        } catch (error) {
            console.error('Error al empezar la partida:', error);
            notify(error.message || 'No se pudo empezar la partida.', 'error');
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
    // Volver: desde la pregunta, al tablero; desde el marcador, a los resultados si la partida terminó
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
// LÓGICA PARA ADMINISTRAR PREGUNTAS (dashboard.ejs)
// ===============================
if (window.location.pathname === '/dashboard') {
    // Cambiar de juego
    const gameSelector = document.getElementById('gameSelector');
    if (gameSelector) {
        gameSelector.addEventListener('change', () => {
            window.location.href = `/dashboard?juego=${encodeURIComponent(gameSelector.value)}`;
        });
    }

    // Comprueba que un contenido de TinyMCE tenga texto o una imagen
    const hasContent = (html) => {
        const container = document.createElement('div');
        container.innerHTML = html;
        return container.textContent.trim() !== '' || container.querySelector('img') !== null;
    };

    document.addEventListener('DOMContentLoaded', () => {
        // Inicializar TinyMCE
        tinymce.init({
            selector: '#question, #answer, #editQuestion, #editAnswer',
            height: 200,
            menubar: false,
            plugins: 'lists link image code',
            toolbar: 'undo redo | bold italic | alignleft aligncenter alignright | bullist numlist | code',
            license_key: 'gpl'
        });

        const formPregunta = document.getElementById('formQuestion');
        const saveButton = document.getElementById('saveButton');

        saveButton.addEventListener('click', async (e) => {
            e.preventDefault();

            if (!formPregunta) {
                console.error('No se encontró el formulario.');
                return;
            }

            // Guardar el contenido de TinyMCE en el textarea
            tinymce.triggerSave();

            if (!hasContent(tinymce.get('question').getContent()) || !hasContent(tinymce.get('answer').getContent())) {
                showMessage('La pregunta y la respuesta no pueden estar vacías.', 'error');
                return;
            }

            try {
                const data = await requestJson('/dashboard', {
                    method: 'POST',
                    body: new FormData(formPregunta)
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

                // Establecer los valores en los campos del formulario
                const editGroupSelect = document.getElementById('editGroupId');
                if (editGroupSelect) {
                    editGroupSelect.value = row.dataset.group;
                }
                editIdInput.value = questionId;
                document.getElementById('editImage').value = '';

                // Si la imagen existe, la mostramos en el modal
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

                // Establecer el contenido de la pregunta y la respuesta en el editor TinyMCE
                tinymce.get('editQuestion').setContent(question);
                tinymce.get('editAnswer').setContent(answer);

                openModal(editModal);
            });
        });

        // Eliminar la imagen de la pregunta que está abierta en el modal
        deleteImageButton.addEventListener('click', async () => {
            const questionId = editIdInput.value;
            if (!questionId || !await confirmDialog({
                title: '¿Eliminar la imagen?',
                message: 'La pregunta se quedará sin imagen. El archivo se borra del servidor.',
                confirmText: 'Eliminar imagen',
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

            // Contenido de TinyMCE sin el formateo extra
            const questionContent = tinymce.get('editQuestion').getContent({ format: 'raw' });
            const answerContent = tinymce.get('editAnswer').getContent({ format: 'raw' });

            if (!hasContent(questionContent) || !hasContent(answerContent)) {
                showModalMessage('La pregunta y la respuesta no pueden estar vacías.', 'error');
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
                    title: '¿Eliminar esta pregunta?',
                    message: `"${text.length > 90 ? text.slice(0, 90) + '…' : text}". Se borra con su respuesta e imagen y no se puede deshacer.`,
                    confirmText: 'Eliminar pregunta',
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

    // Buscar y filtrar por equipo, sin recargar la página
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
                ? `${questionRows.length} ${questionRows.length === 1 ? 'pregunta' : 'preguntas'}`
                : `${shown} de ${questionRows.length} preguntas`;
        }
        const none = document.getElementById('noMatches');
        if (none) none.style.display = shown ? 'none' : '';
    }
    if (searchInput) searchInput.addEventListener('input', filterQuestions);
    if (teamFilter) teamFilter.addEventListener('change', filterQuestions);
    if (questionRows.length) filterQuestions();

    // Reordenar las preguntas al azar
    const reorderButton = document.getElementById('reorderQuestions');
    if (reorderButton) {
        reorderButton.addEventListener('click', async () => {
            const message = reorderButton.dataset.mode === 'levels'
                ? 'Las preguntas cambiarán de orden al azar en el tablero. Cada una se queda en su equipo. No se puede deshacer. ¿Continuar?'
                : 'Las preguntas cambiarán de orden al azar en el tablero. No se puede deshacer. ¿Continuar?';
            if (!await confirmDialog({ title: '¿Reordenar las preguntas al azar?', message: message.replace(' ¿Continuar?', ''), confirmText: 'Reordenar' })) return;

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
// LÓGICA PARA ADMINISTRAR USUARIOS (users.ejs)
// ===============================
if (window.location.pathname === '/users') {
    const addUserForm = document.getElementById('addUserForm');

    if (addUserForm) {
        addUserForm.addEventListener('submit', async (event) => {
            event.preventDefault(); // Evita el envío de formulario estándar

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
                console.error('Error al agregar usuario:', error);
                showMessage(error.message || 'Ocurrió un error inesperado al agregar el usuario.', 'error');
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
                document.getElementById('editPassword').value = ''; // Vacía = se mantiene la contraseña actual
                document.getElementById('editIsAdmin').checked = user.isAdmin;
                // El administrador no puede quitarse a sí mismo el rol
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
                console.error('Error al actualizar usuario:', error);
                showModalMessage(error.message, 'error');
            }
        });

        document.querySelectorAll('.delete-button').forEach(button => {
            button.addEventListener('click', async () => {
                const id = button.getAttribute('data-id');
                const user = JSON.parse(button.closest('tr').dataset.user);
                const name = `${user.firstName} ${user.lastName}`.trim();
                if (!await confirmDialog({
                    title: '¿Eliminar este usuario?',
                    message: `${name || 'El usuario'} dejará de poder entrar, y se borrarán sus juegos y sus preguntas. No se puede deshacer.`,
                    confirmText: 'Eliminar usuario',
                    danger: true,
                })) return;

                try {
                    const data = await requestJson(`/users/${id}`, { method: 'DELETE' });
                    showUsersMessage(data.message, data.success ? 'success' : 'error');
                } catch (error) {
                    console.error('Error al eliminar usuario:', error);
                    showUsersMessage(error.message, 'error');
                }
            });
        });
    }
}

// ===============================
// LÓGICA PARA ADMINISTRAR JUEGOS (games.ejs)
// ===============================
if (window.location.pathname === '/games') {
    const showGamesMessage = (message, type) => showMessageIn('gamesMessageBox', 'gamesMessageText', message, type);
    const colorNames = Object.keys(window.TEAM_COLORS);
    const limits = window.GAME_LIMITS;
    const capitalize = (text) => text.charAt(0).toUpperCase() + text.slice(1);
    // Nombre por defecto de un equipo: el de su color, como en el servidor
    const teamNameForColor = (color) => `Equipo ${capitalize(color)}`;

    // El modo individual no tiene equipos: el campo de preguntas pasa a ser el total del juego
    function setQuestionsField(input, label, help, individual) {
        label.textContent = individual ? 'Número de preguntas' : 'Preguntas por equipo';
        input.max = individual ? limits.MAX_INDIVIDUAL_QUESTIONS : limits.MAX_QUESTIONS_PER_TEAM;
        if (help) {
            help.textContent = individual
                ? `Hasta ${limits.MAX_INDIVIDUAL_QUESTIONS} preguntas.`
                : 'En banco común, el banco admite esta cantidad multiplicada por el número de equipos.';
        }
    }

    // Crear juego
    const newGameForm = document.getElementById('newGameForm');
    const newGameQuestions = document.getElementById('gameQuestionsPerTeam');
    // El modo se elige con tres tarjetas (radios name="mode")
    const newGameMode = () => newGameForm.querySelector('input[name="mode"]:checked').value;
    newGameForm.querySelectorAll('input[name="mode"]').forEach(radio => radio.addEventListener('change', () => {
        const individual = newGameMode() === 'individual';
        document.getElementById('gameTeamsGroup').style.display = individual ? 'none' : '';
        setQuestionsField(newGameQuestions, document.getElementById('gameQuestionsLabel'), document.getElementById('gameQuestionsHelp'), individual);
        // Valores por defecto de cada modo: 36 preguntas en individual, 12 por equipo con equipos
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
            console.error('Error al crear el juego:', error);
            showMessage(error.message, 'error');
        }
    });

    // Editar juego
    const gameModal = document.getElementById('gameModal');
    const teamsContainer = document.getElementById('editTeams');
    const addTeamButton = document.getElementById('addTeamButton');

    // Una fila por equipo: nombre y color. Solo se puede quitar el último equipo,
    // para que los demás conserven su posición y sus preguntas.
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
            name.setAttribute('aria-label', `Nombre del equipo ${index + 1}`);
            name.addEventListener('input', () => { teams[index].name = name.value; });

            const color = document.createElement('select');
            color.setAttribute('aria-label', `Color del equipo ${index + 1}`);
            colorNames.forEach(colorName => {
                const option = document.createElement('option');
                option.value = colorName;
                option.textContent = capitalize(colorName);
                color.appendChild(option);
            });
            color.value = team.color;
            color.addEventListener('change', () => {
                // Si el equipo conserva el nombre de su color, el nombre cambia con el color;
                // un nombre personalizado no se toca
                if (teams[index].name.trim().toLowerCase() === teamNameForColor(teams[index].color).toLowerCase()) {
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
                remove.textContent = 'Quitar';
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
    let editingMode = null;     // Modo del juego al abrir el formulario
    let editingQuestions = 0;   // Preguntas del juego al abrir el formulario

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
            // Un tiempo que no está en la lista (por ejemplo, de un archivo importado) se añade como opción
            const timeSelect = document.getElementById('editGameQuestionSeconds');
            timeSelect.querySelectorAll('option[data-custom]').forEach(option => option.remove());
            if (![...timeSelect.options].some(option => Number(option.value) === game.questionSeconds)) {
                const option = new Option(`${game.questionSeconds} segundos`, game.questionSeconds);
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

    // Muestra u oculta los equipos según el modo elegido en el formulario de edición
    const editModeSelect = document.getElementById('editGameMode');
    const editQuestionsInput = document.getElementById('editGameQuestionsPerTeam');
    function showEditFields(mode) {
        const individual = mode === 'individual';
        document.getElementById('editTeamsGroup').style.display = individual ? 'none' : '';
        setQuestionsField(editQuestionsInput, document.getElementById('editGameQuestionsLabel'), null, individual);
    }
    let previousEditMode = null; // Modo elegido antes del último cambio en el formulario
    editModeSelect.addEventListener('change', () => {
        const mode = editModeSelect.value;
        const fromIndividual = previousEditMode === 'individual';
        const toIndividual = mode === 'individual';
        const value = Number(editQuestionsInput.value) || 0;
        if (toIndividual && !fromIndividual) {
            // De preguntas por equipo a preguntas en total
            const total = value * Math.max(1, editingTeams.length);
            editQuestionsInput.value = Math.min(limits.MAX_INDIVIDUAL_QUESTIONS, Math.max(total, editingQuestions, 1));
        } else if (fromIndividual && !toIndividual) {
            // A un modo con equipos: si no tiene, se le crean los de siempre (3, por su color)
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

        // Cambiar de modo recoloca las preguntas: se avisa antes
        if (newMode !== editingMode && editingQuestions > 0) {
            const message = newMode === 'levels'
                ? 'Las preguntas se repartirán entre los equipos en su orden actual, llenando un equipo tras otro. Después revisa a qué equipo quedó cada una. ¿Continuar?'
                : newMode === 'individual'
                    ? 'Todas las preguntas pasarán a un único banco y el juego dejará de tener equipos. ¿Continuar?'
                    : 'Todas las preguntas pasarán a un banco común y dejarán de pertenecer a un equipo. ¿Continuar?';
            if (!await confirmDialog({ title: '¿Cambiar el modo del juego?', message: message.replace(' ¿Continuar?', ''), confirmText: 'Cambiar el modo' })) return;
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
            console.error('Error al actualizar el juego:', error);
            showModalMessage(error.message, 'error');
        }
    });

    // Importar juego desde un archivo. Los errores se muestran en una lista que no desaparece sola,
    // para poder corregir el archivo con calma.
    const importForm = document.getElementById('importGameForm');
    const importButton = document.getElementById('importButton');
    const importErrors = document.getElementById('importErrors');
    importForm.addEventListener('submit', async (event) => {
        event.preventDefault();
        importErrors.classList.add('hidden');
        importButton.disabled = true;
        importButton.textContent = 'Importando...';
        try {
            const data = await requestJson('/games/importar', { method: 'POST', body: new FormData(importForm) });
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
            console.error('Error al importar el juego:', error);
            showGamesMessage(error.message, 'error');
        } finally {
            importButton.disabled = false;
            importButton.textContent = 'Importar juego';
        }
    });

    // Eliminar juego
    document.querySelectorAll('.table-container .delete-button').forEach(button => {
        button.addEventListener('click', async () => {
            button.closest('details').removeAttribute('open');
            const name = JSON.parse(button.closest('tr').dataset.game).name;
            if (!await confirmDialog({
                title: '¿Eliminar este juego?',
                message: `"${name}" se borrará con todas sus preguntas e imágenes. No se puede deshacer.`,
                confirmText: 'Eliminar juego',
                danger: true,
            })) return;
            try {
                const data = await requestJson(`/games/${button.dataset.id}`, { method: 'DELETE' });
                showGamesMessage(data.message, data.success ? 'success' : 'error');
            } catch (error) {
                console.error('Error al eliminar el juego:', error);
                showGamesMessage(error.message, 'error');
            }
        });
    });
}

// ===============================
// LÓGICA PARA BOTONES DE NAVEGACIÓN Y LOGOUT
// ===============================
const navigationButtons = {
    homeButton: '/',
    gamesButton: '/games',
    questionsButton: '/dashboard',
    usersButton: '/users',
};

Object.entries(navigationButtons).forEach(([buttonId, url]) => {
    const button = document.getElementById(buttonId);
    if (button) {
        button.addEventListener('click', () => {
            window.location.href = url;
        });
    }
});

// Lógica para el botón de cierre de sesión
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
                notify('No se pudo cerrar la sesión.', 'error');
            }
        })
        .catch(error => {
            console.error('Error:', error);
            notify('No se pudo cerrar la sesión.', 'error');
        });
    });
}
