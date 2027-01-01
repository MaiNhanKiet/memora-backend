/**
 * Why a step of a session is not possible. Staff get the code as an answer of the API, a device as
 * the `error` of its result message.
 */
export class CaptureRefusal extends Error {
  override readonly name = 'CaptureRefusal';

  constructor(readonly code: string) {
    super(code);
  }
}
