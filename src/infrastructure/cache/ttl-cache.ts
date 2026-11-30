interface CacheEntry<T> {
  readonly value: T;
  readonly expiresAt: number;
}

/**
 * Process-local TTL cache with in-flight request coalescing.
 * Failed loads are never cached.
 */
export class TtlCache {
  private readonly entries = new Map<string, CacheEntry<unknown>>();
  private readonly inFlight = new Map<string, Promise<unknown>>();

  async getOrLoad<T>(
    key: string,
    ttlMs: number,
    loader: () => Promise<T>
  ): Promise<T> {
    const cached = this.entries.get(key) as CacheEntry<T> | undefined;
    if (cached && cached.expiresAt > Date.now()) {
      return cached.value;
    }

    if (cached) this.entries.delete(key);

    const pending = this.inFlight.get(key) as Promise<T> | undefined;
    if (pending) return pending;

    const request = loader()
      .then((value) => {
        if (ttlMs > 0) {
          this.entries.set(key, {
            value,
            expiresAt: Date.now() + ttlMs
          });
        }
        return value;
      })
      .finally(() => {
        this.inFlight.delete(key);
      });

    this.inFlight.set(key, request);
    return request;
  }

  clear(): void {
    this.entries.clear();
  }
}
