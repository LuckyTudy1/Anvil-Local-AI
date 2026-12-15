/**
 * An error whose message is written for the end user: it says what went wrong
 * and, where possible, what to do about it. The CLI prints these without a
 * stack trace; anything else is treated as a bug.
 */
export class AnvilError extends Error {
  override readonly name = 'AnvilError';
  readonly hint: string | undefined;

  constructor(message: string, options?: { hint?: string; cause?: unknown }) {
    super(message, options?.cause === undefined ? undefined : { cause: options.cause });
    this.hint = options?.hint;
  }
}

export function isAbortError(error: unknown): boolean {
  return (
    error instanceof Error &&
    (error.name === 'AbortError' || (error as { code?: unknown }).code === 'ABORT_ERR')
  );
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}

/** The message plus, for an AnvilError, its hint on the next line. */
export function errorWithHint(error: unknown): string {
  const hint = error instanceof AnvilError ? error.hint : undefined;
  return hint ? `${errorMessage(error)}\n${hint}` : errorMessage(error);
}
