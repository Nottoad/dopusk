type MemoryStorage = Pick<
  Storage,
  "length" | "key" | "getItem" | "setItem" | "removeItem" | "clear"
>;

function createMemoryStorage(): MemoryStorage {
  const items = new Map<string, string>();
  return {
    get length() {
      return items.size;
    },
    key: (index) => [...items.keys()][index] ?? null,
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => {
      items.set(key, String(value));
    },
    removeItem: (key) => {
      items.delete(key);
    },
    clear: () => {
      items.clear();
    },
  };
}

let browserTabStorage: Storage | undefined;

/**
 * The demo strip promises that a reload resets everything, so the demo keeps its state in this
 * document only: `localStorage` and `sessionStorage` become in-memory stores before anything reads
 * them. Nothing reaches the browser, so other demo tabs neither see nor clear this one's state.
 */
export function isolateDemoStorage(): void {
  try {
    browserTabStorage = window.sessionStorage;
  } catch {
    browserTabStorage = undefined;
  }
  for (const name of ["localStorage", "sessionStorage"] as const) {
    try {
      Object.defineProperty(window, name, { configurable: true, value: createMemoryStorage() });
    } catch {
      // Storage attributes of a window are configurable; a browser that refuses keeps its own.
    }
  }
}

/** The browser's own session storage of this tab, which outlives a reload. */
export function getBrowserTabStorage(): Storage | undefined {
  return browserTabStorage;
}
