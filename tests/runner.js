/**
 * MiniTest: a tiny dependency-free test runner for the browser.
 *
 * Usage (in a *.test.js file loaded after this script):
 *   const { describe, test, assert } = window.MiniTest;
 *   describe("feature", () => {
 *     test("does something", () => assert.equal(1 + 1, 2));
 *   });
 *
 * Tests run automatically on window "load" and results are rendered into
 * the element with id "results". The summary is also exposed as
 * window.MiniTest.summary and reflected in document.title.
 */
(function (global) {
  "use strict";

  const registeredTests = [];
  let currentSuite = "";

  class AssertionError extends Error {
    constructor(message) {
      super(message);
      this.name = "AssertionError";
    }
  }

  // ---------------------------------------------------------------------------
  // Registration
  // ---------------------------------------------------------------------------

  function describe(name, body) {
    const parentSuite = currentSuite;
    currentSuite = parentSuite ? `${parentSuite} › ${name}` : name;
    try {
      body();
    } finally {
      currentSuite = parentSuite;
    }
  }

  function test(name, body) {
    registeredTests.push({ suite: currentSuite, name, body });
  }

  // ---------------------------------------------------------------------------
  // Assertions
  // ---------------------------------------------------------------------------

  function stringify(value) {
    if (typeof value === "string") return JSON.stringify(value);
    if (value === undefined) return "undefined";
    if (Number.isNaN(value)) return "NaN";
    try {
      return JSON.stringify(value);
    } catch (error) {
      return String(value);
    }
  }

  function isDeepEqual(a, b) {
    if (Object.is(a, b)) return true;
    if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
    if (Object.getPrototypeOf(a) !== Object.getPrototypeOf(b)) return false;

    const keysA = Object.keys(a);
    const keysB = Object.keys(b);
    if (keysA.length !== keysB.length) return false;
    return keysA.every((key) => Object.prototype.hasOwnProperty.call(b, key) && isDeepEqual(a[key], b[key]));
  }

  function fail(message, customMessage) {
    throw new AssertionError(customMessage ? `${customMessage}: ${message}` : message);
  }

  const assert = Object.freeze({
    ok(value, message) {
      if (!value) fail(`expected a truthy value, got ${stringify(value)}`, message);
    },
    equal(actual, expected, message) {
      if (!Object.is(actual, expected)) fail(`expected ${stringify(expected)}, got ${stringify(actual)}`, message);
    },
    notEqual(actual, unexpected, message) {
      if (Object.is(actual, unexpected)) fail(`expected a value different from ${stringify(unexpected)}`, message);
    },
    deepEqual(actual, expected, message) {
      if (!isDeepEqual(actual, expected)) {
        fail(`expected ${stringify(expected)}, got ${stringify(actual)}`, message);
      }
    },
    throws(fn, message) {
      try {
        fn();
      } catch (error) {
        return;
      }
      fail("expected the function to throw", message);
    },
  });

  // ---------------------------------------------------------------------------
  // Execution and reporting
  // ---------------------------------------------------------------------------

  function runTest(entry) {
    try {
      entry.body();
      return { suite: entry.suite, name: entry.name, passed: true, error: null };
    } catch (error) {
      return { suite: entry.suite, name: entry.name, passed: false, error };
    }
  }

  function run() {
    return registeredTests.map(runTest);
  }

  function summarize(results) {
    const failed = results.filter((result) => !result.passed).length;
    return { total: results.length, passed: results.length - failed, failed };
  }

  function createNode(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function groupBySuite(results) {
    const groups = new Map();
    results.forEach((result) => {
      if (!groups.has(result.suite)) groups.set(result.suite, []);
      groups.get(result.suite).push(result);
    });
    return groups;
  }

  function renderResult(result) {
    const item = createNode("li", result.passed ? "result result--pass" : "result result--fail");
    item.appendChild(createNode("span", "result__icon", result.passed ? "✔" : "✘"));
    item.appendChild(createNode("span", "result__name", result.name));
    if (!result.passed) {
      item.appendChild(createNode("pre", "result__error", result.error && (result.error.stack || String(result.error))));
    }
    return item;
  }

  function renderResults(results, container) {
    const summary = summarize(results);
    const summaryNode = createNode(
      "p",
      summary.failed === 0 ? "summary summary--pass" : "summary summary--fail",
      `${summary.passed}/${summary.total} tests pasados` + (summary.failed ? ` · ${summary.failed} fallidos` : "")
    );
    summaryNode.setAttribute("role", "status");
    summaryNode.dataset.failed = String(summary.failed);
    container.appendChild(summaryNode);

    groupBySuite(results).forEach((suiteResults, suiteName) => {
      const section = createNode("section", "suite");
      section.appendChild(createNode("h2", "suite__title", suiteName || "(sin grupo)"));
      const list = createNode("ul", "suite__results");
      suiteResults.forEach((result) => list.appendChild(renderResult(result)));
      section.appendChild(list);
      container.appendChild(section);
    });
    return summary;
  }

  function runAndReport() {
    const results = run();
    const container = document.getElementById("results");
    const summary = container ? renderResults(results, container) : summarize(results);

    document.title = `${summary.failed === 0 ? "✔" : "✘"} ${summary.passed}/${summary.total} · Tests Gastos`;
    results
      .filter((result) => !result.passed)
      .forEach((result) => console.error(`[FAIL] ${result.suite} › ${result.name}`, result.error));
    console.info(`MiniTest: ${summary.passed}/${summary.total} passed`);
    global.MiniTest.summary = summary;
  }

  global.MiniTest = { describe, test, assert, run, renderResults, summary: null };
  global.addEventListener("load", runAndReport);
})(window);
