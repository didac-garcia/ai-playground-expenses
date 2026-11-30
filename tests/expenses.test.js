(function () {
  "use strict";

  const { describe, test, assert } = window.MiniTest;
  const domain = window.Gastos.expenses;
  const codes = domain.ERROR_CODES;

  const TIMESTAMP = "2026-11-15T10:00:00.000Z";

  /** Builds a valid stored expense, overriding any field. */
  function makeExpense(overrides) {
    return Object.assign(
      {
        id: "id-1",
        amountCents: 1000,
        date: "2026-11-10",
        category: "food",
        description: "Compra",
        createdAt: TIMESTAMP,
        updatedAt: TIMESTAMP,
      },
      overrides
    );
  }

  function validInput(overrides) {
    return Object.assign({ amount: "12,50", date: "2026-11-10", category: "food", description: "Compra" }, overrides);
  }

  function sequentialIds() {
    let next = 0;
    return () => `sample-${++next}`;
  }

  const FIXTURE = Object.freeze([
    makeExpense({ id: "a", date: "2026-11-02", category: "food", amountCents: 1250 }),
    makeExpense({ id: "b", date: "2026-11-20", category: "transport", amountCents: 4000 }),
    makeExpense({ id: "c", date: "2026-10-31", category: "food", amountCents: 999 }),
    makeExpense({ id: "d", date: "2026-11-20", category: "leisure", amountCents: 1, createdAt: "2026-11-21T00:00:00.000Z" }),
    makeExpense({ id: "e", date: "2025-11-05", category: "home", amountCents: 75000 }),
  ]);

  describe("parseAmountToCents", () => {
    test("parses comma and dot decimals", () => {
      assert.equal(domain.parseAmountToCents("12,50"), 1250);
      assert.equal(domain.parseAmountToCents("12.50"), 1250);
    });

    test("pads a single decimal digit", () => {
      assert.equal(domain.parseAmountToCents("12,5"), 1250);
      assert.equal(domain.parseAmountToCents("0.1"), 10);
    });

    test("parses integers and the smallest amount", () => {
      assert.equal(domain.parseAmountToCents("7"), 700);
      assert.equal(domain.parseAmountToCents("0,01"), 1);
    });

    test("ignores surrounding whitespace", () => {
      assert.equal(domain.parseAmountToCents("  7,05 "), 705);
    });

    test("avoids floating point errors (0.1 + 0.2)", () => {
      assert.equal(domain.parseAmountToCents("0.1") + domain.parseAmountToCents("0.2"), 30);
    });

    test("rejects more than two decimals", () => {
      assert.equal(domain.parseAmountToCents("12,345"), null);
    });

    test("rejects non-numeric, signed, exponent and thousands formats", () => {
      ["", "abc", "-5", "+5", "1e3", "1.234,56", "12,", ",5", "12 50"].forEach((text) => {
        assert.equal(domain.parseAmountToCents(text), null, `input ${JSON.stringify(text)}`);
      });
    });

    test("handles non-string input", () => {
      assert.equal(domain.parseAmountToCents(null), null);
      assert.equal(domain.parseAmountToCents(undefined), null);
      assert.equal(domain.parseAmountToCents(12.5), 1250);
    });
  });

  describe("centsToInputValue", () => {
    test("formats cents as editable text with a comma", () => {
      assert.equal(domain.centsToInputValue(1250), "12,50");
      assert.equal(domain.centsToInputValue(5), "0,05");
      assert.equal(domain.centsToInputValue(100000), "1000,00");
    });

    test("round-trips through parseAmountToCents", () => {
      [1, 99, 100, 1234, 99999999].forEach((cents) => {
        assert.equal(domain.parseAmountToCents(domain.centsToInputValue(cents)), cents);
      });
    });
  });

  describe("isValidIsoDate", () => {
    test("accepts real calendar dates", () => {
      assert.ok(domain.isValidIsoDate("2026-11-30"));
      assert.ok(domain.isValidIsoDate("2024-02-29"), "leap day");
    });

    test("rejects impossible dates", () => {
      assert.equal(domain.isValidIsoDate("2023-02-29"), false, "non-leap year");
      assert.equal(domain.isValidIsoDate("2026-04-31"), false, "April has 30 days");
      assert.equal(domain.isValidIsoDate("2026-13-01"), false, "month 13");
      assert.equal(domain.isValidIsoDate("2026-00-10"), false, "month 0");
      assert.equal(domain.isValidIsoDate("2026-01-00"), false, "day 0");
    });

    test("rejects other formats and non-strings", () => {
      ["30/11/2026", "2026-1-5", "2026/11/30", "", "hoy"].forEach((value) => {
        assert.equal(domain.isValidIsoDate(value), false, `input ${JSON.stringify(value)}`);
      });
      assert.equal(domain.isValidIsoDate(null), false);
      assert.equal(domain.isValidIsoDate(undefined), false);
    });
  });

  describe("validateExpenseInput", () => {
    test("accepts a valid input and normalizes values", () => {
      const result = domain.validateExpenseInput(validInput({ description: "  Compra  " }));
      assert.equal(result.valid, true);
      assert.deepEqual(result.errors, {});
      assert.deepEqual(result.values, {
        amountCents: 1250,
        date: "2026-11-10",
        category: "food",
        description: "Compra",
      });
    });

    test("description is optional", () => {
      assert.equal(domain.validateExpenseInput(validInput({ description: "" })).valid, true);
    });

    test("requires an amount", () => {
      assert.equal(domain.validateExpenseInput(validInput({ amount: "  " })).errors.amount, codes.AMOUNT_REQUIRED);
    });

    test("rejects zero and negative amounts as not positive", () => {
      assert.equal(domain.validateExpenseInput(validInput({ amount: "0" })).errors.amount, codes.AMOUNT_NOT_POSITIVE);
      assert.equal(domain.validateExpenseInput(validInput({ amount: "0,00" })).errors.amount, codes.AMOUNT_NOT_POSITIVE);
      assert.equal(domain.validateExpenseInput(validInput({ amount: "-3,5" })).errors.amount, codes.AMOUNT_NOT_POSITIVE);
    });

    test("rejects malformed amounts", () => {
      assert.equal(domain.validateExpenseInput(validInput({ amount: "abc" })).errors.amount, codes.AMOUNT_INVALID);
      assert.equal(domain.validateExpenseInput(validInput({ amount: "1,999" })).errors.amount, codes.AMOUNT_INVALID);
    });

    test("accepts the maximum amount and rejects anything above", () => {
      assert.equal(domain.validateExpenseInput(validInput({ amount: "1000000" })).valid, true);
      assert.equal(
        domain.validateExpenseInput(validInput({ amount: "1000000,01" })).errors.amount,
        codes.AMOUNT_TOO_LARGE
      );
    });

    test("requires a valid date", () => {
      assert.equal(domain.validateExpenseInput(validInput({ date: "" })).errors.date, codes.DATE_REQUIRED);
      assert.equal(domain.validateExpenseInput(validInput({ date: "2026-02-30" })).errors.date, codes.DATE_INVALID);
      assert.equal(domain.validateExpenseInput(validInput({ date: "10/11/2026" })).errors.date, codes.DATE_INVALID);
    });

    test("requires a known category", () => {
      assert.equal(domain.validateExpenseInput(validInput({ category: "" })).errors.category, codes.CATEGORY_REQUIRED);
      assert.equal(
        domain.validateExpenseInput(validInput({ category: "travel" })).errors.category,
        codes.CATEGORY_INVALID
      );
    });

    test("limits the description length", () => {
      const max = domain.MAX_DESCRIPTION_LENGTH;
      assert.equal(domain.validateExpenseInput(validInput({ description: "x".repeat(max) })).valid, true);
      assert.equal(
        domain.validateExpenseInput(validInput({ description: "x".repeat(max + 1) })).errors.description,
        codes.DESCRIPTION_TOO_LONG
      );
    });

    test("reports every invalid field at once", () => {
      const result = domain.validateExpenseInput({ amount: "", date: "", category: "" });
      assert.equal(result.valid, false);
      assert.deepEqual(Object.keys(result.errors).sort(), ["amount", "category", "date"]);
    });

    test("tolerates missing input", () => {
      assert.equal(domain.validateExpenseInput(undefined).valid, false);
    });
  });

  describe("isValidExpense and sanitizeExpenses", () => {
    test("accepts a well-formed record", () => {
      assert.ok(domain.isValidExpense(makeExpense()));
    });

    test("rejects malformed records", () => {
      [
        null,
        "texto",
        makeExpense({ id: "" }),
        makeExpense({ amountCents: 12.5 }),
        makeExpense({ amountCents: "1250" }),
        makeExpense({ amountCents: 0 }),
        makeExpense({ amountCents: -100 }),
        makeExpense({ date: "2026-02-30" }),
        makeExpense({ category: "travel" }),
        makeExpense({ description: 42 }),
        makeExpense({ createdAt: undefined }),
      ].forEach((candidate, index) => {
        assert.equal(domain.isValidExpense(candidate), false, `candidate #${index}`);
      });
    });

    test("keeps valid records, drops invalid ones and duplicate ids", () => {
      const result = domain.sanitizeExpenses([
        makeExpense({ id: "x" }),
        makeExpense({ id: "y", amountCents: -1 }),
        makeExpense({ id: "x", description: "duplicada" }),
        makeExpense({ id: "z" }),
      ]);
      assert.deepEqual(
        result.expenses.map((expense) => expense.id),
        ["x", "z"]
      );
      assert.equal(result.discardedCount, 2);
    });

    test("returns an empty list for non-array input", () => {
      assert.deepEqual(domain.sanitizeExpenses({ foo: 1 }), { expenses: [], discardedCount: 0 });
    });
  });

  describe("createExpense, updateExpense, removeExpense", () => {
    const values = { amountCents: 1250, date: "2026-11-10", category: "food", description: "Compra" };

    test("createExpense builds a complete record", () => {
      assert.deepEqual(domain.createExpense(values, { id: "n1", timestamp: TIMESTAMP }), {
        id: "n1",
        amountCents: 1250,
        date: "2026-11-10",
        category: "food",
        description: "Compra",
        createdAt: TIMESTAMP,
        updatedAt: TIMESTAMP,
      });
    });

    test("createExpense ignores unexpected fields", () => {
      const expense = domain.createExpense(Object.assign({ extra: true }, values), { id: "n1", timestamp: TIMESTAMP });
      assert.equal("extra" in expense, false);
    });

    test("updateExpense replaces editable fields and keeps createdAt", () => {
      const original = [makeExpense({ id: "a" }), makeExpense({ id: "b" })];
      const later = "2026-11-16T09:00:00.000Z";
      const updated = domain.updateExpense(
        original,
        "a",
        { amountCents: 500, date: "2026-11-01", category: "health", description: "Farmacia" },
        later
      );

      assert.equal(updated[0].amountCents, 500);
      assert.equal(updated[0].category, "health");
      assert.equal(updated[0].createdAt, TIMESTAMP);
      assert.equal(updated[0].updatedAt, later);
      assert.equal(updated[1], original[1], "untouched records keep their identity");
      assert.equal(original[0].amountCents, 1000, "input is not mutated");
    });

    test("updateExpense with an unknown id changes nothing", () => {
      const original = [makeExpense()];
      assert.deepEqual(domain.updateExpense(original, "missing", values, TIMESTAMP), original);
    });

    test("removeExpense removes only the matching record", () => {
      const original = [makeExpense({ id: "a" }), makeExpense({ id: "b" })];
      assert.deepEqual(
        domain.removeExpense(original, "a").map((expense) => expense.id),
        ["b"]
      );
      assert.equal(original.length, 2, "input is not mutated");
    });

    test("findExpense returns the record or null", () => {
      assert.equal(domain.findExpense(FIXTURE, "c").id, "c");
      assert.equal(domain.findExpense(FIXTURE, "missing"), null);
    });
  });

  describe("sortByDateDesc", () => {
    test("orders by date descending, newest creation first on ties", () => {
      assert.deepEqual(
        domain.sortByDateDesc(FIXTURE).map((expense) => expense.id),
        ["d", "b", "a", "c", "e"]
      );
    });

    test("does not mutate the input", () => {
      const copy = FIXTURE.slice();
      domain.sortByDateDesc(copy);
      assert.deepEqual(copy, FIXTURE.slice());
    });

    test("handles an empty list", () => {
      assert.deepEqual(domain.sortByDateDesc([]), []);
    });
  });

  describe("filterExpenses", () => {
    const ids = (expenses) => expenses.map((expense) => expense.id).sort();

    test("empty filters return everything", () => {
      assert.equal(domain.filterExpenses(FIXTURE, { month: "", category: "" }).length, FIXTURE.length);
      assert.equal(domain.filterExpenses(FIXTURE).length, FIXTURE.length);
    });

    test("filters by month (boundaries included, same month of another year excluded)", () => {
      assert.deepEqual(ids(domain.filterExpenses(FIXTURE, { month: "2026-11" })), ["a", "b", "d"]);
      assert.deepEqual(ids(domain.filterExpenses(FIXTURE, { month: "2026-10" })), ["c"]);
    });

    test("filters by category", () => {
      assert.deepEqual(ids(domain.filterExpenses(FIXTURE, { category: "food" })), ["a", "c"]);
    });

    test("combines month and category", () => {
      assert.deepEqual(ids(domain.filterExpenses(FIXTURE, { month: "2026-11", category: "food" })), ["a"]);
    });

    test("a month without expenses returns an empty list", () => {
      assert.deepEqual(domain.filterExpenses(FIXTURE, { month: "2026-01" }), []);
    });
  });

  describe("totals", () => {
    test("sumCents adds integer cents exactly", () => {
      assert.equal(domain.sumCents(FIXTURE), 1250 + 4000 + 999 + 1 + 75000);
    });

    test("sumCents of amounts with decimals has no floating point drift", () => {
      const tenCents = Array.from({ length: 10 }, (_, index) => makeExpense({ id: `t${index}`, amountCents: 10 }));
      assert.equal(domain.sumCents(tenCents), 100);
      assert.equal(domain.formatCents(domain.sumCents(tenCents)), domain.formatCents(100));
    });

    test("sumCents of an empty list is 0", () => {
      assert.equal(domain.sumCents([]), 0);
    });

    test("totalsByCategory lists every category in order, including zeros", () => {
      assert.deepEqual(domain.totalsByCategory(FIXTURE), [
        { category: "food", totalCents: 2249 },
        { category: "transport", totalCents: 4000 },
        { category: "home", totalCents: 75000 },
        { category: "leisure", totalCents: 1 },
        { category: "health", totalCents: 0 },
        { category: "other", totalCents: 0 },
      ]);
    });

    test("buildSummary totals only the selected month", () => {
      const summary = domain.buildSummary(FIXTURE, "2026-11");
      assert.equal(summary.totalCents, 5251);
      assert.equal(summary.count, 3);
      assert.equal(summary.byCategory.find((entry) => entry.category === "food").totalCents, 1250);
    });

    test("buildSummary of a month without expenses is all zeros", () => {
      const summary = domain.buildSummary(FIXTURE, "2026-01");
      assert.equal(summary.totalCents, 0);
      assert.equal(summary.count, 0);
      assert.ok(summary.byCategory.every((entry) => entry.totalCents === 0));
      assert.equal(summary.byCategory.length, domain.CATEGORIES.length);
    });

    test("buildSummary with an empty month covers every expense", () => {
      assert.equal(domain.buildSummary(FIXTURE, "").totalCents, domain.sumCents(FIXTURE));
    });
  });

  describe("months", () => {
    test("getMonthKey extracts YYYY-MM", () => {
      assert.equal(domain.getMonthKey("2026-11-30"), "2026-11");
    });

    test("listMonthKeys returns distinct months newest first", () => {
      assert.deepEqual(domain.listMonthKeys(FIXTURE), ["2026-11", "2026-10", "2025-11"]);
    });

    test("listMonthKeys adds valid extra months and ignores invalid ones", () => {
      assert.deepEqual(domain.listMonthKeys([], ["2026-12", "", "2026-13", "2026-12"]), ["2026-12"]);
    });

    test("toIsoDate uses the local calendar date", () => {
      assert.equal(domain.toIsoDate(new Date(2026, 0, 5, 23, 59)), "2026-01-05");
    });
  });

  describe("formatting (es-ES)", () => {
    test("formatCents shows euros with a decimal comma", () => {
      assert.equal(domain.formatCents(1250), "12,50 €");
      assert.equal(domain.formatCents(0), "0,00 €");
      assert.equal(domain.formatCents(1), "0,01 €");
    });

    test("formatMonthLabel capitalizes the month name", () => {
      assert.equal(domain.formatMonthLabel("2026-11"), "Noviembre de 2026");
    });

    test("formatDate does not shift the day across time zones", () => {
      assert.ok(domain.formatDate("2026-01-01").startsWith("1 "), domain.formatDate("2026-01-01"));
    });

    test("getCategoryLabel returns the Spanish label", () => {
      assert.equal(domain.getCategoryLabel("food"), "Alimentación");
      assert.equal(domain.getCategoryLabel("other"), "Otros");
    });
  });

  describe("buildSampleExpenses", () => {
    test("builds 15 valid expenses with unique ids", () => {
      const samples = domain.buildSampleExpenses(new Date(2026, 10, 30), sequentialIds(), TIMESTAMP);
      assert.equal(samples.length, 15);
      assert.ok(samples.every(domain.isValidExpense), "every sample is valid");
      assert.equal(new Set(samples.map((expense) => expense.id)).size, 15);
    });

    test("spreads samples over the reference month and the two previous ones", () => {
      const samples = domain.buildSampleExpenses(new Date(2026, 10, 30), sequentialIds(), TIMESTAMP);
      assert.deepEqual(domain.listMonthKeys(samples), ["2026-11", "2026-10", "2026-09"]);
    });

    test("never dates a sample after the reference day", () => {
      const samples = domain.buildSampleExpenses(new Date(2026, 0, 1), sequentialIds(), TIMESTAMP);
      assert.ok(samples.every((expense) => expense.date <= "2026-01-01"));
      assert.deepEqual(domain.listMonthKeys(samples), ["2026-01", "2025-12", "2025-11"], "crosses the year boundary");
    });
  });
})();
