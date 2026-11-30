/**
 * Application bootstrap: owns the state and wires domain, storage and UI.
 *
 * Data flow: UI event -> handler here -> domain function -> save -> render.
 */
(function (Gastos) {
  "use strict";

  const domain = Gastos.expenses;
  const STATUS = Gastos.storage.STATUS;

  const LOAD_NOTICES = Object.freeze({
    [STATUS.UNAVAILABLE]: {
      tone: "error",
      message: "El almacenamiento local no está disponible: los cambios no se guardarán al cerrar.",
    },
    [STATUS.CORRUPT]: {
      tone: "error",
      message: "Los datos guardados estaban dañados. Se ha guardado una copia de seguridad y se empieza sin gastos.",
    },
  });

  /** crypto.randomUUID needs a secure context, which file:// may not be. */
  function generateId() {
    if (window.crypto && typeof window.crypto.randomUUID === "function") {
      try {
        return window.crypto.randomUUID();
      } catch (error) {
        // Fall through to the non-cryptographic fallback; uniqueness is all we need.
      }
    }
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  }

  function nowTimestamp() {
    return new Date().toISOString();
  }

  function todayIsoDate() {
    return domain.toIsoDate(new Date());
  }

  /** @returns {{expenses: Array, notice: ({tone: string, message: string}|null)}} */
  function loadInitialExpenses(storage) {
    const loaded = storage.load();
    if (LOAD_NOTICES[loaded.status]) return { expenses: [], notice: LOAD_NOTICES[loaded.status] };

    const { expenses, discardedCount } = domain.sanitizeExpenses(loaded.expenses);
    const notice =
      discardedCount > 0
        ? { tone: "error", message: `Se han descartado ${discardedCount} gastos guardados con datos no válidos.` }
        : null;
    return { expenses, notice };
  }

  function start() {
    const storage = Gastos.storage.createStorage();
    const initial = loadInitialExpenses(storage);
    const currentMonth = domain.getMonthKey(todayIsoDate());

    const state = {
      expenses: initial.expenses,
      filters: { month: currentMonth, category: "" },
      editingId: null,
      currentMonth,
    };

    const ui = Gastos.ui.createUI(document, {
      onSubmit: handleSubmit,
      onEdit: handleEdit,
      onCancelEdit: handleCancelEdit,
      onDelete: handleDelete,
      onFilterChange: handleFilterChange,
      onLoadSample: handleLoadSample,
    });

    function render() {
      ui.render(state);
    }

    /** Replaces the expense list, persists it and reports the outcome. */
    function commitExpenses(expenses, successMessage) {
      state.expenses = expenses;
      const saved = storage.save(expenses);
      render();
      if (saved) ui.announce(successMessage, "success");
      else ui.announce("No se han podido guardar los cambios en este navegador.", "error");
    }

    function finishEditing() {
      state.editingId = null;
      ui.resetForm(todayIsoDate());
    }

    /** Makes sure a just-saved expense is visible with the current month filter. */
    function revealMonthOf(isoDate) {
      const month = domain.getMonthKey(isoDate);
      if (state.filters.month !== "" && state.filters.month !== month) {
        state.filters = Object.assign({}, state.filters, { month });
      }
    }

    function handleSubmit(input) {
      const result = domain.validateExpenseInput(input);
      if (!result.valid) {
        ui.showFormErrors(result.errors);
        return;
      }

      const isEditing = state.editingId !== null;
      const expenses = isEditing
        ? domain.updateExpense(state.expenses, state.editingId, result.values, nowTimestamp())
        : state.expenses.concat(domain.createExpense(result.values, { id: generateId(), timestamp: nowTimestamp() }));

      finishEditing();
      revealMonthOf(result.values.date);
      commitExpenses(expenses, isEditing ? "Gasto actualizado." : "Gasto añadido.");
      ui.focusForm();
    }

    function handleEdit(id) {
      const expense = domain.findExpense(state.expenses, id);
      if (!expense) return;
      state.editingId = id;
      ui.fillForm(expense);
      render();
      ui.focusForm();
    }

    function handleCancelEdit() {
      finishEditing();
      render();
      ui.focusForm();
    }

    async function handleDelete(id) {
      const expense = domain.findExpense(state.expenses, id);
      if (!expense) return;

      const confirmed = await ui.confirm({
        title: "Eliminar gasto",
        message: `Se eliminará «${ui.describeExpense(expense)}». Esta acción no se puede deshacer.`,
        confirmLabel: "Eliminar",
      });
      if (!confirmed) return;

      if (state.editingId === id) finishEditing();
      commitExpenses(domain.removeExpense(state.expenses, id), "Gasto eliminado.");
      ui.focusList();
    }

    function handleFilterChange(changes) {
      state.filters = Object.assign({}, state.filters, changes);
      render();
    }

    async function handleLoadSample() {
      if (state.expenses.length > 0) {
        const confirmed = await ui.confirm({
          title: "Cargar datos de ejemplo",
          message: `Se sustituirán tus ${state.expenses.length} gastos actuales por los datos de ejemplo. Esta acción no se puede deshacer.`,
          confirmLabel: "Sustituir",
        });
        if (!confirmed) return;
      }

      const samples = domain.buildSampleExpenses(new Date(), generateId, nowTimestamp());
      finishEditing();
      state.filters = { month: currentMonth, category: "" };
      commitExpenses(samples, `Se han cargado ${samples.length} gastos de ejemplo.`);
    }

    ui.resetForm(todayIsoDate());
    render();
    if (initial.notice) ui.announce(initial.notice.message, initial.notice.tone);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }
})((window.Gastos = window.Gastos || {}));
