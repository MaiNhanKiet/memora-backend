/** What another service answered, kept for a while. The oldest answers go first when there are too many. */
export class TimedCache<T> {
  private readonly entries = new Map<string, { value: T; until: number }>();

  constructor(
    private readonly lifeMs: number,
    private readonly limit: number,
  ) {}

  /** `undefined`: ask again. */
  get(key: string): T | undefined {
    const entry = this.entries.get(key);
    return entry && entry.until > Date.now() ? entry.value : undefined;
  }

  set(key: string, value: T): void {
    this.entries.delete(key);
    this.entries.set(key, { value, until: Date.now() + this.lifeMs });
    if (this.entries.size <= this.limit) return;
    const [oldest] = this.entries.keys();
    this.entries.delete(oldest);
  }
}
