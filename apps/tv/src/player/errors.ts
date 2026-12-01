// One parser for every AVPlay error shape seen in the pilots: a bare string, { name }, { type },
// or a DOMException-like object. The exact payload on this firmware is UNVERIFIED (Audit 02 X2).
const NAMED = /^(?:PLAYER_ERROR_[A-Z0-9_]+|[A-Za-z]+Error)$/;

export function avPlayErrorCode(error: unknown): string {
  if (typeof error === 'string') return NAMED.test(error) ? error : 'unknown';
  if (error && typeof error === 'object') {
    for (const key of ['name', 'type', 'code'] as const) {
      const value = (error as Record<string, unknown>)[key];
      if (typeof value === 'string' && NAMED.test(value)) return value;
    }
  }
  return 'unknown';
}

/** Network-like native errors are retried by the recovery ladder; others go straight to fallback. */
export function isNetworkError(code: string): boolean {
  return /CONNECTION|NETWORK|TIMEOUT|STREAMING_|SERVER/.test(code);
}
