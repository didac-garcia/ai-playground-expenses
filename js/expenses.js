/**
 * Pure domain logic for expenses.
 *
 * Rules for this module:
 * - No DOM access and no storage access: every function is deterministic
 *   given its arguments, so it can be tested in isolation.
 * - Amounts are always integers in cents (e.g. 12,50 € === 1250).
 * - Dates are ISO calendar dates ("YYYY-MM-DD"); months are "YYYY-MM".
 */
(function (Gastos) {
  "use strict";

  const LOCALE = "es-ES";
  const CURRENCY = "EUR";

  /** Largest accepted amount: 1.000.000,00 €. Keeps values well inside safe integers. */
  const MAX_AMOUNT_CENTS = 100000000;
  const MAX_DESCRIPTION_LENGTH = 120;

  const AMOUNT_PATTERN = /^\d+(?:[.,]\d{1,2})?$/;
  const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
  const MONTH_KEY_PATTERN = /^\d{4}-(?:0[1-9]|1[0-2])$/;

  const CATEGORIES = Object.freeze([
    Object.freeze({ id: "food", label: "Alimentación" }),
    Object.freeze({ id: "transport", label: "Transporte" }),
    Object.freeze({ id: "home", label: "Hogar" }),
    Object.freeze({ id: "leisure", label: "Ocio" }),
    Object.freeze({ id: "health", label: "Salud" }),
    Object.freeze({ id: "other", label: "Otros" }),
  ]);

  const CATEGORY_LABELS = new Map(CATEGORIES.map((category) => [category.id, category.label]));

  /** Validation error codes. The UI maps them to user-facing messages. */
  const ERROR_CODES = Object.freeze({
    AMOUNT_REQUIRED: "amountRequired",
    AMOUNT_INVALID: "amountInvalid",
    AMOUNT_NOT_POSITIVE: "amountNotPositive",
    AMOUNT_TOO_LARGE: "amountTooLarge",
    DATE_REQUIRED: "dateRequired",
    DATE_INVALID: "dateInvalid",
    CATEGORY_REQUIRED: "categoryRequired",
    CATEGORY_INVALID: "categoryInvalid",
    DESCRIPTION_TOO_LONG: "descriptionTooLong",
  });

  const currencyFormatter = new Intl.NumberFormat(LOCALE, { style: "currency", currency: CURRENCY });
  const dateFormatter = new Intl.DateTimeFormat(LOCALE, {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
  const monthFormatter = new Intl.DateTimeFormat(LOCALE, { month: "long", year: "numeric", timeZone: "UTC" });

  // ---------------------------------------------------------------------------
  // Small helpers
  // ---------------------------------------------------------------------------

  function toText(value) {
    if (typeof value === "string") return value;
    if (value === null || value === undefined) return "";
    return String(value);
  }

  function padTwo(number) {
    return String(number).padStart(2, "0");
  }

  /** Builds a Date at UTC midnight so formatting never shifts the day. */
  function isoDateToUtcDate(isoDate) {
    const [year, month, day] = isoDate.split("-").map(Number);
    return new Date(Date.UTC(year, month - 1, day));
  }

  function capitalize(text) {
    return text.charAt(0).toUpperCase() + text.slice(1);
  }

  // ---------------------------------------------------------------------------
  // Amounts
  // ---------------------------------------------------------------------------

  /**
   * Parses a user-typed amount ("12,50", "12.5", "7") into integer cents.
   * Accepts a comma or a dot as decimal separator and at most two decimals.
   * Thousands separators, signs and exponents are rejected.
   * @returns {number|null} cents, or null if the text is not a valid amount.
   */
  function parseAmountToCents(raw) {
    const text = toText(raw).trim();
    if (!AMOUNT_PATTERN.test(text)) return null;

    const [units, decimals = ""] = text.split(/[.,]/);
    const cents = Number(units) * 100 + Number(decimals.padEnd(2, "0"));
    return Number.isSafeInteger(cents) ? cents : null;
  }

  /** Converts cents to the editable text used in the form ("12,50"). */
  function centsToInputValue(cents) {
    return `${Math.floor(cents / 100)},${padTwo(cents % 100)}`;
  }

  function formatCents(cents) {
    return currencyFormatter.format(cents / 100);
  }

  function sumCents(expenses) {
    return expenses.reduce((total, expense) => total + expense.amountCents, 0);
  }

  // ---------------------------------------------------------------------------
  // Dates
  // ---------------------------------------------------------------------------

  /** True only for real calendar dates in "YYYY-MM-DD" form (rejects 2023-02-29). */
  function isValidIsoDate(value) {
    const match = ISO_DATE_PATTERN.exec(toText(value));
    if (!match) return false;

    const [year, month, day] = match.slice(1).map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));
    return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  }

  function isValidMonthKey(value) {
    return MONTH_KEY_PATTERN.test(toText(value));
  }

  /** Local calendar date of a Date object as "YYYY-MM-DD" (no UTC shift). */
  function toIsoDate(date) {
    return `${date.getFullYear()}-${padTwo(date.getMonth() + 1)}-${padTwo(date.getDate())}`;
  }

  function getMonthKey(isoDate) {
    return isoDate.slice(0, 7);
  }

  function formatDate(isoDate) {
    return dateFormatter.format(isoDateToUtcDate(isoDate));
  }

  /** "2026-11" -> "Noviembre de 2026". */
  function formatMonthLabel(monthKey) {
    return capitalize(monthFormatter.format(isoDateToUtcDate(`${monthKey}-01`)));
  }

  // ---------------------------------------------------------------------------
  // Categories
  // ---------------------------------------------------------------------------

  function isCategoryId(value) {
    return CATEGORY_LABELS.has(value);
  }

  function getCategoryLabel(categoryId) {
    return CATEGORY_LABELS.get(categoryId) || categoryId;
  }

  // ---------------------------------------------------------------------------
  // Validation
  // ---------------------------------------------------------------------------

  function getAmountError(rawAmount, amountCents) {
    const text = rawAmount.trim();
    if (text === "") return ERROR_CODES.AMOUNT_REQUIRED;
    if (text.startsWith("-") && parseAmountToCents(text.slice(1)) !== null) {
      return ERROR_CODES.AMOUNT_NOT_POSITIVE;
    }
    if (amountCents === null) return ERROR_CODES.AMOUNT_INVALID;
    if (amountCents <= 0) return ERROR_CODES.AMOUNT_NOT_POSITIVE;
    if (amountCents > MAX_AMOUNT_CENTS) return ERROR_CODES.AMOUNT_TOO_LARGE;
    return null;
  }

  function getDateError(date) {
    if (date === "") return ERROR_CODES.DATE_REQUIRED;
    if (!isValidIsoDate(date)) return ERROR_CODES.DATE_INVALID;
    return null;
  }

  function getCategoryError(category) {
    if (category === "") return ERROR_CODES.CATEGORY_REQUIRED;
    if (!isCategoryId(category)) return ERROR_CODES.CATEGORY_INVALID;
    return null;
  }

  function getDescriptionError(description) {
    return description.length > MAX_DESCRIPTION_LENGTH ? ERROR_CODES.DESCRIPTION_TOO_LONG : null;
  }

  /**
   * Validates raw form input and returns normalized values.
   * @param {{amount?: string, date?: string, category?: string, description?: string}} input
   * @returns {{valid: boolean, errors: Object<string, string>, values: {amountCents: (number|null), date: string, category: string, description: string}}}
   */
  function validateExpenseInput(input) {
    const source = input || {};
    const rawAmount = toText(source.amount);
    const values = {
      amountCents: parseAmountToCents(rawAmount),
      date: toText(source.date).trim(),
      category: toText(source.category).trim(),
      description: toText(source.description).trim(),
    };

    const candidateErrors = {
      amount: getAmountError(rawAmount, values.amountCents),
      date: getDateError(values.date),
      category: getCategoryError(values.category),
      description: getDescriptionError(values.description),
    };

    const errors = {};
    Object.keys(candidateErrors).forEach((field) => {
      if (candidateErrors[field]) errors[field] = candidateErrors[field];
    });

    return { valid: Object.keys(errors).length === 0, errors, values };
  }

  /** Structural check for stored records (used when loading persisted data). */
  function isValidExpense(candidate) {
    return (
      candidate !== null &&
      typeof candidate === "object" &&
      typeof candidate.id === "string" &&
      candidate.id !== "" &&
      Number.isSafeInteger(candidate.amountCents) &&
      candidate.amountCents > 0 &&
      candidate.amountCents <= MAX_AMOUNT_CENTS &&
      isValidIsoDate(candidate.date) &&
      isCategoryId(candidate.category) &&
      typeof candidate.description === "string" &&
      candidate.description.length <= MAX_DESCRIPTION_LENGTH &&
      typeof candidate.createdAt === "string" &&
      typeof candidate.updatedAt === "string"
    );
  }

  /**
   * Keeps only valid, uniquely identified expenses.
   * @returns {{expenses: Array, discardedCount: number}}
   */
  function sanitizeExpenses(candidates) {
    if (!Array.isArray(candidates)) return { expenses: [], discardedCount: 0 };

    const seenIds = new Set();
    const expenses = candidates.filter((candidate) => {
      if (!isValidExpense(candidate) || seenIds.has(candidate.id)) return false;
      seenIds.add(candidate.id);
      return true;
    });
    return { expenses, discardedCount: candidates.length - expenses.length };
  }

  // ---------------------------------------------------------------------------
  // Collection operations (never mutate their inputs)
  // ---------------------------------------------------------------------------

  function pickEditableFields(values) {
    return {
      amountCents: values.amountCents,
      date: values.date,
      category: values.category,
      description: values.description,
    };
  }

  /**
   * Builds a new expense from already validated values.
   * @param {{amountCents: number, date: string, category: string, description: string}} values
   * @param {{id: string, timestamp: string}} meta
   */
  function createExpense(values, meta) {
    return Object.assign({ id: meta.id }, pickEditableFields(values), {
      createdAt: meta.timestamp,
      updatedAt: meta.timestamp,
    });
  }

  function updateExpense(expenses, id, values, timestamp) {
    return expenses.map((expense) =>
      expense.id === id ? Object.assign({}, expense, pickEditableFields(values), { updatedAt: timestamp }) : expense
    );
  }

  function removeExpense(expenses, id) {
    return expenses.filter((expense) => expense.id !== id);
  }

  function findExpense(expenses, id) {
    return expenses.find((expense) => expense.id === id) || null;
  }

  /** Newest date first; for the same date, the most recently created first. */
  function compareByDateDesc(a, b) {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1;
    if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? 1 : -1;
    return 0;
  }

  function sortByDateDesc(expenses) {
    return expenses.slice().sort(compareByDateDesc);
  }

  /**
   * @param {{month?: string, category?: string}} filters  Empty string means "all".
   */
  function filterExpenses(expenses, filters) {
    const month = (filters && filters.month) || "";
    const category = (filters && filters.category) || "";
    return expenses.filter(
      (expense) =>
        (month === "" || getMonthKey(expense.date) === month) && (category === "" || expense.category === category)
    );
  }

  /** Total per category, in the canonical category order, including zeros. */
  function totalsByCategory(expenses) {
    const totals = new Map(CATEGORIES.map((category) => [category.id, 0]));
    expenses.forEach((expense) => {
      if (totals.has(expense.category)) {
        totals.set(expense.category, totals.get(expense.category) + expense.amountCents);
      }
    });
    return CATEGORIES.map((category) => ({ category: category.id, totalCents: totals.get(category.id) }));
  }

  /**
   * Summary for one month ("" = every month).
   * @returns {{totalCents: number, count: number, byCategory: Array<{category: string, totalCents: number}>}}
   */
  function buildSummary(expenses, month) {
    const inPeriod = filterExpenses(expenses, { month });
    return { totalCents: sumCents(inPeriod), count: inPeriod.length, byCategory: totalsByCategory(inPeriod) };
  }

  /** Distinct months present in the expenses plus any valid extra keys, newest first. */
  function listMonthKeys(expenses, extraMonthKeys) {
    const keys = new Set(expenses.map((expense) => getMonthKey(expense.date)));
    (extraMonthKeys || []).filter(isValidMonthKey).forEach((key) => keys.add(key));
    return Array.from(keys).sort().reverse();
  }

  // ---------------------------------------------------------------------------
  // Sample data
  // ---------------------------------------------------------------------------

  /** monthsAgo: 0 = reference month. Amounts in cents. */
  const SAMPLE_TEMPLATES = Object.freeze([
    { monthsAgo: 0, day: 1, amountCents: 4000, category: "transport", description: "Abono de transporte mensual" },
    { monthsAgo: 0, day: 2, amountCents: 6845, category: "food", description: "Compra semanal en el supermercado" },
    { monthsAgo: 0, day: 5, amountCents: 7230, category: "home", description: "Factura de la luz" },
    { monthsAgo: 0, day: 8, amountCents: 1800, category: "leisure", description: "Cine con amigos" },
    { monthsAgo: 0, day: 10, amountCents: 435, category: "food", description: "Panadería" },
    { monthsAgo: 0, day: 12, amountCents: 1295, category: "health", description: "Farmacia" },
    { monthsAgo: 1, day: 1, amountCents: 75000, category: "home", description: "Alquiler" },
    { monthsAgo: 1, day: 3, amountCents: 5420, category: "food", description: "Compra semanal" },
    { monthsAgo: 1, day: 9, amountCents: 6000, category: "transport", description: "Gasolina" },
    { monthsAgo: 1, day: 15, amountCents: 3500, category: "leisure", description: "Entrada de concierto" },
    { monthsAgo: 1, day: 20, amountCents: 2999, category: "other", description: "Regalo de cumpleaños" },
    { monthsAgo: 1, day: 22, amountCents: 6000, category: "health", description: "Revisión en el dentista" },
    { monthsAgo: 2, day: 4, amountCents: 4599, category: "home", description: "Internet y móvil" },
    { monthsAgo: 2, day: 11, amountCents: 3260, category: "food", description: "Mercado del barrio" },
    { monthsAgo: 2, day: 18, amountCents: 1990, category: "leisure", description: "Libro" },
  ]);

  /**
   * Resolves the date of a sample template relative to the reference date,
   * never producing a day in the future or past the end of the month.
   */
  function resolveSampleDate(referenceDate, monthsAgo, day) {
    const monthStart = new Date(referenceDate.getFullYear(), referenceDate.getMonth() - monthsAgo, 1);
    const daysInMonth = new Date(monthStart.getFullYear(), monthStart.getMonth() + 1, 0).getDate();
    const maxDay = monthsAgo === 0 ? referenceDate.getDate() : daysInMonth;
    monthStart.setDate(Math.min(day, maxDay));
    return toIsoDate(monthStart);
  }

  /**
   * Builds the sample expenses spread over the reference month and the two previous ones.
   * @param {Date} referenceDate  Usually "today".
   * @param {function(): string} createId
   * @param {string} timestamp  ISO timestamp used for createdAt/updatedAt.
   */
  function buildSampleExpenses(referenceDate, createId, timestamp) {
    return SAMPLE_TEMPLATES.map((template) =>
      createExpense(
        {
          amountCents: template.amountCents,
          date: resolveSampleDate(referenceDate, template.monthsAgo, template.day),
          category: template.category,
          description: template.description,
        },
        { id: createId(), timestamp }
      )
    );
  }

  Gastos.expenses = Object.freeze({
    CATEGORIES,
    ERROR_CODES,
    MAX_AMOUNT_CENTS,
    MAX_DESCRIPTION_LENGTH,
    parseAmountToCents,
    centsToInputValue,
    formatCents,
    sumCents,
    isValidIsoDate,
    isValidMonthKey,
    toIsoDate,
    getMonthKey,
    formatDate,
    formatMonthLabel,
    isCategoryId,
    getCategoryLabel,
    validateExpenseInput,
    isValidExpense,
    sanitizeExpenses,
    createExpense,
    updateExpense,
    removeExpense,
    findExpense,
    sortByDateDesc,
    filterExpenses,
    totalsByCategory,
    buildSummary,
    listMonthKeys,
    buildSampleExpenses,
  });
})((window.Gastos = window.Gastos || {}));
