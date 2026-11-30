# AGENTS.md

Conventions for anyone (human or AI) changing this project. Follow them unless the user explicitly asks otherwise.

## Hard constraints

- **Vanilla only.** HTML, CSS and JavaScript. No Node, npm, bundlers, frameworks, CDNs or external dependencies. Everything must work offline.
- **Must run from `file://`.** The app is opened by double-clicking `index.html`. Therefore:
  - **No ES modules** (`import`/`export`, `<script type="module">`): Chrome blocks them on `file://`.
  - No `fetch` of local files, no service workers.
  - Use classic `<script src>` tags. **Load order matters**: `expenses.js` → `storage.js` → `ui.js` → `app.js`.
- **Single global namespace: `window.Gastos`.** Each file is an IIFE that attaches one frozen object:
  ```js
  (function (Gastos) {
    "use strict";
    // ...
    Gastos.someModule = Object.freeze({ publicFn });
  })((window.Gastos = window.Gastos || {}));
  ```
  Never declare other globals in app code. (The test page also exposes `window.MiniTest`.)
- **Amounts are integers in cents.** `12,50 €` is stored and computed as `1250`. Parse user input with `Gastos.expenses.parseAmountToCents`, display with `Gastos.expenses.formatCents` (`Intl.NumberFormat("es-ES")`, EUR). Never store or add floats.
- **Dates** are ISO calendar strings `YYYY-MM-DD`; months are `YYYY-MM`. Use `toIsoDate` for "today" (local date, not `toISOString()`, which shifts to UTC).
- **Never put user data in `innerHTML`.** Build nodes with `document.createElement` (see `createElement` in `ui.js`) and use `textContent`.
- **Language:** UI text in Spanish. Code, identifiers and comments in English.

## Architecture

| File | Responsibility | May use |
| --- | --- | --- |
| `js/expenses.js` | Pure domain logic: categories, parsing, validation, create/update/remove, sort, filter, totals, formatting, sample data. | Nothing else. **No DOM, no storage, no `Date.now()`** (time and ids are passed in). |
| `js/storage.js` | Versioned `localStorage` envelope `{ version, expenses }` under key `gastos.v1`. | Injectable backend for tests. |
| `js/ui.js` | Rendering and DOM events. Maps validation error codes to Spanish messages. | `Gastos.expenses` (read-only helpers). |
| `js/app.js` | Owns state, handles UI intents, calls domain, saves, re-renders. | All modules. |

Data flow: **UI event → app handler → domain function → `storage.save` → `ui.render(state)`**.

Rules:

- Business rules live in `expenses.js` and are covered by tests. If you need a calculation in the UI, add a pure function to the domain first.
- Domain functions never mutate their inputs; they return new arrays/objects.
- Validation returns **error codes** (`ERROR_CODES`), not messages. Messages live in `ui.js` (`ERROR_MESSAGES`).
- Categories are defined once in `CATEGORIES` (stable English `id` + Spanish `label`). The UI builds its `<option>`s from it; do not duplicate the list in HTML.

## Persistence

- Key: `gastos.v1`. Value: `{"version":1,"expenses":[...]}`.
- All reads and writes are wrapped in `try/catch`. `load()` returns a status: `ok`, `empty`, `corrupt` or `unavailable`.
- Corrupt data is copied to `gastos.v1.corrupt` before the app starts empty; the user is notified.
- Individual invalid records are dropped by `sanitizeExpenses` on load (and the user is notified).
- **Changing the stored shape?** Bump the version (`gastos.v2`), and add a migration from the previous key instead of breaking existing data.

## Tests

- Open `tests/tests.html` (double-click). Tests run on load; the summary is green/red and the tab title shows `✔ passed/total`. Failures are also logged to the console. `window.MiniTest.summary` holds `{ total, passed, failed }` for automation.
- Runner: `tests/runner.js` (no libraries). API: `describe(name, fn)`, `test(name, fn)`, `assert.ok/equal/notEqual/deepEqual/throws`. Tests are synchronous.
- Add tests in `tests/*.test.js` and register new files in `tests/tests.html`.
- Every domain change needs tests, including edge cases: decimals, empty months, invalid dates, boundaries.
- All tests must pass before considering a change finished.

## Style

- `"use strict"`, `const`/`let`, small single-purpose functions, descriptive names, JSDoc on public functions.
- No duplicated logic: reuse domain helpers.
- Accessibility: every control has an associated `<label>`; errors use `aria-invalid` + `aria-describedby`; everything works with the keyboard; keep visible focus styles and WCAG AA contrast.
- CSS uses the custom properties defined in `:root` (light and dark themes); BEM-like class names.
- Formatting is enforced by `.editorconfig` (UTF-8, 2-space indent, final newline) and `.gitattributes` (LF line endings in every text file, also on Windows). Do not commit CRLF.
