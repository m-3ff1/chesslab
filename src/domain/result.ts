/**
 * Typed values for things that can be missing, pending or failed.
 *
 * ChessLab never encodes "we don't know" as 0, false or an empty string.
 * Unknown, unavailable, pending, failed and known are all distinct values so
 * that downstream stages can render them honestly.
 */

export type Result<T, E = string> = { ok: true; value: T } | { ok: false; error: E };

export const ok = <T>(value: T): Result<T, never> => ({ ok: true, value });
export const err = <E>(error: E): Result<never, E> => ({ ok: false, error });

export type Measured<T> =
  | { status: 'known'; value: T }
  | { status: 'insufficient'; samples: number; required: number }
  | { status: 'unavailable'; reason: string };

export const known = <T>(value: T): Measured<T> => ({ status: 'known', value });
export const insufficient = (samples: number, required: number): Measured<never> => ({
  status: 'insufficient',
  samples,
  required,
});
export const unavailable = (reason: string): Measured<never> => ({ status: 'unavailable', reason });

export type AsyncState<T> =
  | { status: 'idle' }
  | { status: 'pending'; progress?: number; detail?: string }
  | { status: 'done'; value: T }
  | { status: 'failed'; error: string };

export function mapMeasured<A, B>(m: Measured<A>, f: (a: A) => B): Measured<B> {
  return m.status === 'known' ? known(f(m.value)) : m;
}
