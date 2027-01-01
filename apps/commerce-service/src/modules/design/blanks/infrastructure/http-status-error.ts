/** An answer that is not 2xx. The body is left out: it may repeat what was sent. */
export class HttpStatusError extends Error {
  override readonly name = 'HttpStatusError';

  constructor(
    /** The HTTP status, where the log looks for a code. */
    readonly code: number,
  ) {
    super(`The other side answered ${code}`);
  }
}
