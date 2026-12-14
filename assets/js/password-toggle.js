// SPDX-FileCopyrightText: 2026 jbulies
// SPDX-License-Identifier: AGPL-3.0-or-later

// Eye button of the password fields. Its labels come from the page, in the user's language
// (data-label-show and data-label-hide, see views/partials/password-toggle.ejs).
document.querySelectorAll('[data-password-toggle]').forEach(button => {
    const inputId = button.getAttribute('aria-controls');
    const passwordInput = inputId ? document.getElementById(inputId) : null;

    if (!(passwordInput instanceof HTMLInputElement)) {
        console.error(`Password field "${inputId}" not found.`);
        return;
    }

    button.addEventListener('click', () => {
        const showPassword = passwordInput.type === 'password';
        const label = showPassword ? button.dataset.labelHide : button.dataset.labelShow;

        passwordInput.type = showPassword ? 'text' : 'password';
        button.setAttribute('aria-pressed', String(showPassword));
        button.setAttribute('aria-label', label);
        button.title = label;
    });
});
