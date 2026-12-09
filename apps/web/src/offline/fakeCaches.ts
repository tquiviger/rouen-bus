// Cache Storage en mémoire pour les tests de la copie hors ligne.

const ORIGIN = "https://rouen-bus.example";

const pathOf = (request: RequestInfo | URL) =>
  new URL(request instanceof Request ? request.url : String(request), ORIGIN).pathname;

/** `quota` : nombre total de fichiers au-delà duquel `put` échoue. */
export function fakeCaches(initial: Record<string, Record<string, string>> = {}, quota = Infinity) {
  const stores = new Map(
    Object.entries(initial).map(([name, files]) => [name, new Map(Object.entries(files))]),
  );
  /** Chemins écrits, dans l'ordre, tous caches confondus. */
  const puts: string[] = [];
  const total = () => [...stores.values()].reduce((sum, files) => sum + files.size, 0);
  const caches = {
    keys: async () => [...stores.keys()],
    has: async (name: string) => stores.has(name),
    delete: async (name: string) => stores.delete(name),
    open: async (name: string) => {
      let files = stores.get(name);
      if (!files) {
        files = new Map();
        stores.set(name, files);
      }
      const store = files;
      return {
        keys: async () => [...store.keys()].map((path) => new Request(new URL(path, ORIGIN))),
        match: async (request: RequestInfo | URL) => {
          const body = store.get(pathOf(request));
          return body === undefined ? undefined : new Response(body);
        },
        delete: async (request: RequestInfo | URL) => store.delete(pathOf(request)),
        put: async (request: RequestInfo | URL, response: Response) => {
          if (total() >= quota) throw new DOMException("plein", "QuotaExceededError");
          store.set(pathOf(request), await response.text());
          puts.push(pathOf(request));
        },
      };
    },
  };
  const contents = () =>
    Object.fromEntries(
      [...stores].map(([name, files]) => [name, Object.fromEntries([...files].sort())]),
    );
  return { caches, contents, puts };
}
