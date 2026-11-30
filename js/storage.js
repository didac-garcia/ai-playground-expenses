/**
 * Persistence layer: reads and writes the expense list in localStorage.
 *
 * Stored format (versioned so future schema changes can be migrated):
 *   localStorage["gastos.v1"] = '{"version":1,"expenses":[...]}'
 *
 * This module only knows about the envelope. Record-level validation is a
 * domain concern (Gastos.expenses.sanitizeExpenses).
 */
(function (Gastos) {
  "use strict";

  const STORAGE_KEY = "gastos.v1";
  const SCHEMA_VERSION = 1;
  const CORRUPT_BACKUP_SUFFIX = ".corrupt";

  const STATUS = Object.freeze({
    OK: "ok",
    EMPTY: "empty",
    CORRUPT: "corrupt",
    UNAVAILABLE: "unavailable",
  });

  /** Accessing window.localStorage itself can throw (e.g. blocked cookies). */
  function getDefaultBackend() {
    try {
      return window.localStorage;
    } catch (error) {
      return null;
    }
  }

  /** @returns {Array|null} the expenses array, or null if the payload is not a valid envelope. */
  function parseEnvelope(raw) {
    let payload;
    try {
      payload = JSON.parse(raw);
    } catch (error) {
      return null;
    }
    const isValidEnvelope =
      payload !== null &&
      typeof payload === "object" &&
      payload.version === SCHEMA_VERSION &&
      Array.isArray(payload.expenses);
    return isValidEnvelope ? payload.expenses : null;
  }

  /**
   * @param {{backend?: Storage|null, key?: string}} [options]
   *   backend: any object with getItem/setItem (defaults to localStorage; null = unavailable).
   */
  function createStorage(options) {
    const settings = options || {};
    const backend = "backend" in settings ? settings.backend : getDefaultBackend();
    const key = settings.key || STORAGE_KEY;

    function result(status, expenses) {
      return { status, expenses: expenses || [] };
    }

    /** Keeps a copy of unreadable data so it is not silently lost on the next save. */
    function backupCorruptData(raw) {
      try {
        backend.setItem(key + CORRUPT_BACKUP_SUFFIX, raw);
      } catch (error) {
        // Best effort only: if the backup cannot be written there is nothing else to do.
      }
    }

    /** @returns {{status: string, expenses: Array}} */
    function load() {
      if (!backend) return result(STATUS.UNAVAILABLE);

      let raw;
      try {
        raw = backend.getItem(key);
      } catch (error) {
        return result(STATUS.UNAVAILABLE);
      }
      if (raw === null) return result(STATUS.EMPTY);

      const expenses = parseEnvelope(raw);
      if (expenses === null) {
        backupCorruptData(raw);
        return result(STATUS.CORRUPT);
      }
      return result(STATUS.OK, expenses);
    }

    /** @returns {boolean} true if the data was written. */
    function save(expenses) {
      if (!backend) return false;
      try {
        backend.setItem(key, JSON.stringify({ version: SCHEMA_VERSION, expenses }));
        return true;
      } catch (error) {
        return false;
      }
    }

    return Object.freeze({ load, save });
  }

  Gastos.storage = Object.freeze({
    STORAGE_KEY,
    SCHEMA_VERSION,
    CORRUPT_BACKUP_SUFFIX,
    STATUS,
    createStorage,
  });
})((window.Gastos = window.Gastos || {}));
