(function () {
  "use strict";

  const { describe, test, assert } = window.MiniTest;
  const storageModule = window.Gastos.storage;
  const STATUS = storageModule.STATUS;
  const KEY = "test.gastos";

  /** In-memory stand-in for localStorage. */
  function createMemoryBackend(initial) {
    const data = new Map(Object.entries(initial || {}));
    return {
      data,
      getItem: (key) => (data.has(key) ? data.get(key) : null),
      setItem: (key, value) => data.set(key, String(value)),
    };
  }

  function createThrowingBackend() {
    return {
      getItem() {
        throw new Error("SecurityError");
      },
      setItem() {
        throw new Error("QuotaExceededError");
      },
    };
  }

  const SAMPLE = [{ id: "a", amountCents: 1250 }];

  describe("storage", () => {
    test("uses a versioned default key", () => {
      assert.equal(storageModule.STORAGE_KEY, "gastos.v1");
    });

    test("reports EMPTY when nothing is stored", () => {
      const storage = storageModule.createStorage({ backend: createMemoryBackend(), key: KEY });
      assert.deepEqual(storage.load(), { status: STATUS.EMPTY, expenses: [] });
    });

    test("saves a versioned envelope and loads it back", () => {
      const backend = createMemoryBackend();
      const storage = storageModule.createStorage({ backend, key: KEY });

      assert.equal(storage.save(SAMPLE), true);
      assert.deepEqual(JSON.parse(backend.data.get(KEY)), { version: 1, expenses: SAMPLE });
      assert.deepEqual(storage.load(), { status: STATUS.OK, expenses: SAMPLE });
    });

    test("reports CORRUPT for invalid JSON and keeps a backup", () => {
      const backend = createMemoryBackend({ [KEY]: "{not json" });
      const storage = storageModule.createStorage({ backend, key: KEY });

      assert.deepEqual(storage.load(), { status: STATUS.CORRUPT, expenses: [] });
      assert.equal(backend.data.get(KEY + storageModule.CORRUPT_BACKUP_SUFFIX), "{not json");
    });

    test("reports CORRUPT for an unexpected envelope", () => {
      [
        JSON.stringify(SAMPLE),
        JSON.stringify({ version: 2, expenses: [] }),
        JSON.stringify({ version: 1, expenses: "nope" }),
        "null",
      ].forEach((raw) => {
        const storage = storageModule.createStorage({ backend: createMemoryBackend({ [KEY]: raw }), key: KEY });
        assert.equal(storage.load().status, STATUS.CORRUPT, raw);
      });
    });

    test("reports UNAVAILABLE when reading throws", () => {
      const storage = storageModule.createStorage({ backend: createThrowingBackend(), key: KEY });
      assert.deepEqual(storage.load(), { status: STATUS.UNAVAILABLE, expenses: [] });
    });

    test("save returns false when writing throws (e.g. quota exceeded)", () => {
      const storage = storageModule.createStorage({ backend: createThrowingBackend(), key: KEY });
      assert.equal(storage.save(SAMPLE), false);
    });

    test("handles a missing backend", () => {
      const storage = storageModule.createStorage({ backend: null, key: KEY });
      assert.equal(storage.load().status, STATUS.UNAVAILABLE);
      assert.equal(storage.save(SAMPLE), false);
    });
  });
})();
