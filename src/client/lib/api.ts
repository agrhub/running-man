import type { ErrorResponse } from '../../shared/api';

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    /** False when Reddit turned the request away before it reached the game. */
    readonly fromGame = true
  ) {
    super(message);
  }
}

/**
 * Reddit stopped the request at its door (an expired webview session): a
 * 401 or 403 without the game's own error body. Asking again with the same
 * session will not help; the page has to load again for a fresh one.
 */
export const sessionLost = (e: unknown): boolean =>
  e instanceof ApiError &&
  !e.fromGame &&
  (e.status === 401 || e.status === 403);

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

const isError = (body: unknown): body is ErrorResponse =>
  typeof body === 'object' &&
  body !== null &&
  'status' in body &&
  body.status === 'error';

const send = async <T>(path: string, body?: unknown): Promise<T> => {
  const res = await fetch(`/api${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'content-type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const json: unknown = await res.json().catch(() => null);
  if (!res.ok || isError(json)) {
    if (isError(json)) throw new ApiError(json.message, res.status);
    throw new ApiError(`Request failed (${res.status})`, res.status, false);
  }
  return json as T;
};

export const request = async <T>(path: string, body?: unknown): Promise<T> => {
  try {
    return await send<T>(path, body);
  } catch (e) {
    // Turned away before reaching the game, so asking once more is safe,
    // even for a run: the server never saw the first try.
    if (!sessionLost(e)) throw e;
    await wait(700);
    return send<T>(path, body);
  }
};

const RELOADED = 'rm-session-reload';

/**
 * Loads the page again once, for a fresh Reddit session. Returns false when
 * it already did so in the last minute, so a lasting fault cannot loop.
 */
export const reloadForSession = (): boolean => {
  try {
    const last = Number(sessionStorage.getItem(RELOADED) ?? 0);
    if (Date.now() - last < 60_000) return false;
    sessionStorage.setItem(RELOADED, String(Date.now()));
  } catch {
    // No storage: reload anyway; the button is the only way back in.
  }
  window.location.reload();
  return true;
};
