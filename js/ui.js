/**
 * DOM layer: renders state and forwards user intents to the app via handlers.
 *
 * Rules for this module:
 * - Never insert user data with innerHTML; build nodes and use textContent.
 * - No business rules here: computations come from Gastos.expenses.
 * - No persistence here: the app decides what to save.
 */
(function (Gastos) {
  "use strict";

  const domain = Gastos.expenses;
  const codes = domain.ERROR_CODES;

  const FORM_FIELDS = Object.freeze(["amount", "date", "category", "description"]);
  const STATUS_TIMEOUT_MS = 4000;

  const ERROR_MESSAGES = Object.freeze({
    [codes.AMOUNT_REQUIRED]: "Introduce un importe.",
    [codes.AMOUNT_INVALID]: "Introduce un importe válido con hasta dos decimales, por ejemplo 12,50.",
    [codes.AMOUNT_NOT_POSITIVE]: "El importe debe ser mayor que 0.",
    [codes.AMOUNT_TOO_LARGE]: `El importe no puede superar ${domain.formatCents(domain.MAX_AMOUNT_CENTS)}.`,
    [codes.DATE_REQUIRED]: "Introduce una fecha.",
    [codes.DATE_INVALID]: "Introduce una fecha válida.",
    [codes.CATEGORY_REQUIRED]: "Selecciona una categoría.",
    [codes.CATEGORY_INVALID]: "Selecciona una categoría de la lista.",
    [codes.DESCRIPTION_TOO_LONG]: `La descripción no puede superar ${domain.MAX_DESCRIPTION_LENGTH} caracteres.`,
  });

  const FORM_MODES = Object.freeze({
    create: { title: "Nuevo gasto", submitLabel: "Añadir gasto" },
    edit: { title: "Editar gasto", submitLabel: "Guardar cambios" },
  });

  /**
   * Minimal DOM builder. Text is always assigned through textContent.
   * @param {Document} doc
   * @param {string} tag
   * @param {{className?: string, text?: string, attrs?: Object<string,string>, dataset?: Object<string,string>}} [options]
   * @param {Node[]} [children]
   */
  function createElement(doc, tag, options, children) {
    const settings = options || {};
    const node = doc.createElement(tag);
    if (settings.className) node.className = settings.className;
    if (settings.text !== undefined) node.textContent = settings.text;
    Object.entries(settings.attrs || {}).forEach(([name, value]) => node.setAttribute(name, value));
    Object.entries(settings.dataset || {}).forEach(([name, value]) => {
      node.dataset[name] = value;
    });
    (children || []).forEach((child) => node.appendChild(child));
    return node;
  }

  function describeExpense(expense) {
    const description = expense.description || domain.getCategoryLabel(expense.category);
    return `${description}, ${domain.formatCents(expense.amountCents)}, ${domain.formatDate(expense.date)}`;
  }

  /**
   * @param {Document} doc
   * @param {{
   *   onSubmit: function(Object): void,
   *   onEdit: function(string): void,
   *   onCancelEdit: function(): void,
   *   onDelete: function(string): void,
   *   onFilterChange: function(Object): void,
   *   onLoadSample: function(): void
   * }} handlers
   */
  function createUI(doc, handlers) {
    const byId = (id) => doc.getElementById(id);
    const el = {
      form: byId("expense-form"),
      formTitle: byId("form-title"),
      submitButton: byId("submit-button"),
      cancelEditButton: byId("cancel-edit"),
      loadSampleButton: byId("load-sample"),
      summaryPeriod: byId("summary-period"),
      summaryTotal: byId("summary-total"),
      categoryTotals: byId("category-totals"),
      categoryTotalsEmpty: byId("category-totals-empty"),
      listTitle: byId("list-title"),
      listCount: byId("list-count"),
      listEmpty: byId("list-empty"),
      list: byId("expense-list"),
      filterMonth: byId("filter-month"),
      filterCategory: byId("filter-category"),
      status: byId("status"),
      dialog: byId("confirm-dialog"),
      dialogTitle: byId("confirm-title"),
      dialogMessage: byId("confirm-message"),
      dialogAccept: byId("confirm-accept"),
      dialogCancel: byId("confirm-cancel"),
    };
    const fields = {};
    FORM_FIELDS.forEach((name) => {
      fields[name] = { input: byId(name), error: byId(`${name}-error`) };
    });

    let statusTimer = null;
    let resolvePendingConfirm = null;

    // -------------------------------------------------------------------------
    // Setup
    // -------------------------------------------------------------------------

    function appendCategoryOptions(select) {
      domain.CATEGORIES.forEach((category) => {
        select.appendChild(createElement(doc, "option", { text: category.label, attrs: { value: category.id } }));
      });
    }

    function bindEvents() {
      el.form.addEventListener("submit", (event) => {
        event.preventDefault();
        handlers.onSubmit(readForm());
      });
      el.form.addEventListener("input", (event) => clearFieldError(event.target.name));
      el.form.addEventListener("change", (event) => clearFieldError(event.target.name));
      el.form.addEventListener("keydown", (event) => {
        if (event.key === "Escape" && !el.cancelEditButton.hidden) handlers.onCancelEdit();
      });
      el.cancelEditButton.addEventListener("click", () => handlers.onCancelEdit());
      el.loadSampleButton.addEventListener("click", () => handlers.onLoadSample());
      el.filterMonth.addEventListener("change", () => handlers.onFilterChange({ month: el.filterMonth.value }));
      el.filterCategory.addEventListener("change", () =>
        handlers.onFilterChange({ category: el.filterCategory.value })
      );
      el.list.addEventListener("click", handleListClick);
      bindDialogEvents();
    }

    /**
     * The dialog is settled from explicit user actions (buttons, Escape) rather
     * than the native "close" event, which some embedded/headless Chromium
     * builds never fire and which, when late, could cancel a newer request.
     */
    function bindDialogEvents() {
      el.dialogAccept.addEventListener("click", () => settleConfirm(true));
      el.dialogCancel.addEventListener("click", () => settleConfirm(false));
      el.dialog.addEventListener("keydown", (event) => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        settleConfirm(false);
      });
      el.dialog.addEventListener("cancel", (event) => {
        event.preventDefault();
        settleConfirm(false);
      });
    }

    function handleListClick(event) {
      const button = event.target.closest("button[data-action]");
      if (!button) return;
      const item = button.closest("[data-id]");
      if (!item) return;
      if (button.dataset.action === "edit") handlers.onEdit(item.dataset.id);
      if (button.dataset.action === "delete") handlers.onDelete(item.dataset.id);
    }

    // -------------------------------------------------------------------------
    // Form
    // -------------------------------------------------------------------------

    function readForm() {
      const values = {};
      FORM_FIELDS.forEach((name) => {
        values[name] = fields[name].input.value;
      });
      return values;
    }

    function setFieldError(name, message) {
      const field = fields[name];
      if (!field) return;
      field.error.textContent = message;
      field.error.hidden = false;
      field.input.setAttribute("aria-invalid", "true");
    }

    function clearFieldError(name) {
      const field = fields[name];
      if (!field) return;
      field.error.textContent = "";
      field.error.hidden = true;
      field.input.removeAttribute("aria-invalid");
    }

    function clearFormErrors() {
      FORM_FIELDS.forEach(clearFieldError);
    }

    /** @param {Object<string, string>} errors  field name -> error code */
    function showFormErrors(errors) {
      FORM_FIELDS.forEach((name) => {
        if (errors[name]) setFieldError(name, ERROR_MESSAGES[errors[name]] || "Valor no válido.");
        else clearFieldError(name);
      });
      const firstInvalid = FORM_FIELDS.find((name) => errors[name]);
      if (firstInvalid) fields[firstInvalid].input.focus();
    }

    function resetForm(defaultDate) {
      el.form.reset();
      fields.date.input.value = defaultDate;
      clearFormErrors();
    }

    function fillForm(expense) {
      clearFormErrors();
      fields.amount.input.value = domain.centsToInputValue(expense.amountCents);
      fields.date.input.value = expense.date;
      fields.category.input.value = expense.category;
      fields.description.input.value = expense.description;
    }

    function focusForm() {
      fields.amount.input.focus();
    }

    function renderFormMode(isEditing) {
      const mode = isEditing ? FORM_MODES.edit : FORM_MODES.create;
      el.formTitle.textContent = mode.title;
      el.submitButton.textContent = mode.submitLabel;
      el.cancelEditButton.hidden = !isEditing;
    }

    // -------------------------------------------------------------------------
    // Filters
    // -------------------------------------------------------------------------

    function renderMonthOptions(expenses, filters, currentMonth) {
      const monthKeys = domain.listMonthKeys(expenses, [currentMonth, filters.month]);
      const options = [createElement(doc, "option", { text: "Todos los meses", attrs: { value: "" } })].concat(
        monthKeys.map((key) => createElement(doc, "option", { text: domain.formatMonthLabel(key), attrs: { value: key } }))
      );
      el.filterMonth.replaceChildren(...options);
      el.filterMonth.value = filters.month;
    }

    function renderFilters(expenses, filters, currentMonth) {
      renderMonthOptions(expenses, filters, currentMonth);
      el.filterCategory.value = filters.category;
    }

    // -------------------------------------------------------------------------
    // Summary
    // -------------------------------------------------------------------------

    function createCategoryTotalItem(entry, periodTotalCents) {
      const share = periodTotalCents > 0 ? (entry.totalCents / periodTotalCents) * 100 : 0;
      const bar = createElement(doc, "span", { className: "category-total__bar", attrs: { "aria-hidden": "true" } }, [
        createElement(doc, "span", { className: `category-total__fill category--${entry.category}` }),
      ]);
      bar.firstChild.style.width = `${share.toFixed(1)}%`;

      return createElement(doc, "li", { className: "category-total" }, [
        createElement(doc, "span", { className: "category-total__label", text: domain.getCategoryLabel(entry.category) }),
        createElement(doc, "span", { className: "category-total__amount", text: domain.formatCents(entry.totalCents) }),
        bar,
      ]);
    }

    function renderSummary(expenses, month) {
      const summary = domain.buildSummary(expenses, month);
      const visibleTotals = summary.byCategory.filter((entry) => entry.totalCents > 0);

      el.summaryPeriod.textContent = month ? domain.formatMonthLabel(month) : "Todos los meses";
      el.summaryTotal.textContent = domain.formatCents(summary.totalCents);
      el.categoryTotals.replaceChildren(
        ...visibleTotals.map((entry) => createCategoryTotalItem(entry, summary.totalCents))
      );
      el.categoryTotalsEmpty.hidden = visibleTotals.length > 0;
    }

    // -------------------------------------------------------------------------
    // List
    // -------------------------------------------------------------------------

    function createActionButton(action, label, expense, extraClass) {
      return createElement(doc, "button", {
        className: `button button--small ${extraClass}`,
        text: label,
        attrs: { type: "button", "aria-label": `${label}: ${describeExpense(expense)}` },
        dataset: { action },
      });
    }

    function createExpenseItem(expense, isBeingEdited) {
      const hasDescription = expense.description !== "";
      const meta = createElement(doc, "p", { className: "expense__meta" }, [
        createElement(doc, "time", { text: domain.formatDate(expense.date), attrs: { datetime: expense.date } }),
        createElement(doc, "span", {
          className: `badge category--${expense.category}`,
          text: domain.getCategoryLabel(expense.category),
        }),
      ]);

      return createElement(
        doc,
        "li",
        { className: isBeingEdited ? "expense expense--editing" : "expense", dataset: { id: expense.id } },
        [
          createElement(doc, "div", { className: "expense__main" }, [
            createElement(doc, "p", {
              className: hasDescription ? "expense__description" : "expense__description expense__description--empty",
              text: hasDescription ? expense.description : "Sin descripción",
            }),
            meta,
          ]),
          createElement(doc, "p", { className: "expense__amount", text: domain.formatCents(expense.amountCents) }),
          createElement(doc, "div", { className: "expense__actions" }, [
            createActionButton("edit", "Editar", expense, "button--ghost"),
            createActionButton("delete", "Eliminar", expense, "button--danger-ghost"),
          ]),
        ]
      );
    }

    function describeCount(count) {
      return count === 1 ? "1 gasto" : `${count} gastos`;
    }

    function renderList(expenses, filters, editingId) {
      const visible = domain.sortByDateDesc(domain.filterExpenses(expenses, filters));

      el.list.replaceChildren(...visible.map((expense) => createExpenseItem(expense, expense.id === editingId)));
      el.listCount.textContent =
        visible.length > 0 ? `${describeCount(visible.length)} · ${domain.formatCents(domain.sumCents(visible))}` : "";
      el.listEmpty.hidden = visible.length > 0;
      el.listEmpty.textContent =
        expenses.length === 0
          ? "Aún no hay gastos. Añade el primero o carga los datos de ejemplo."
          : "No hay gastos para los filtros seleccionados.";
    }

    function focusList() {
      el.listTitle.focus();
    }

    // -------------------------------------------------------------------------
    // Feedback: status messages and confirmation dialog
    // -------------------------------------------------------------------------

    /** @param {"success"|"error"|"info"} [tone] */
    function announce(message, tone) {
      clearTimeout(statusTimer);
      el.status.dataset.tone = tone || "info";
      el.status.textContent = message;
      statusTimer = setTimeout(() => {
        el.status.textContent = "";
      }, STATUS_TIMEOUT_MS);
    }

    /**
     * Asks the user to confirm a destructive action.
     * @param {{title: string, message: string, confirmLabel: string}} options
     * @returns {Promise<boolean>}
     */
    function confirmAction(options) {
      if (typeof el.dialog.showModal !== "function") {
        return Promise.resolve(window.confirm(options.message));
      }
      el.dialogTitle.textContent = options.title;
      el.dialogMessage.textContent = options.message;
      el.dialogAccept.textContent = options.confirmLabel;
      settleConfirm(false); // Never leave a previous request hanging.

      return new Promise((resolve) => {
        resolvePendingConfirm = resolve;
        el.dialog.showModal();
      });
    }

    /** Closes the dialog and resolves the pending request once; later calls are no-ops. */
    function settleConfirm(confirmed) {
      const resolve = resolvePendingConfirm;
      resolvePendingConfirm = null;
      if (el.dialog.open) el.dialog.close();
      if (resolve) resolve(confirmed);
    }

    // -------------------------------------------------------------------------
    // Public API
    // -------------------------------------------------------------------------

    /**
     * @param {{expenses: Array, filters: {month: string, category: string}, editingId: (string|null), currentMonth: string}} state
     */
    function render(state) {
      renderFormMode(state.editingId !== null);
      renderFilters(state.expenses, state.filters, state.currentMonth);
      renderSummary(state.expenses, state.filters.month);
      renderList(state.expenses, state.filters, state.editingId);
    }

    appendCategoryOptions(fields.category.input);
    appendCategoryOptions(el.filterCategory);
    fields.description.input.maxLength = domain.MAX_DESCRIPTION_LENGTH;
    bindEvents();

    return Object.freeze({
      render,
      showFormErrors,
      resetForm,
      fillForm,
      focusForm,
      focusList,
      announce,
      confirm: confirmAction,
      describeExpense,
    });
  }

  Gastos.ui = Object.freeze({ createUI });
})((window.Gastos = window.Gastos || {}));
