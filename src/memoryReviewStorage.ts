export type ReviewStorage = Pick<Storage, 'getItem' | 'setItem'>;

export function createMemoryReviewStorage(): ReviewStorage {
  const values = new Map<string, string>();

  return {
    getItem(key) {
      return values.get(key) ?? null;
    },

    setItem(key, value) {
      values.set(key, value);
    }
  };
}
