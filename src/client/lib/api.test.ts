import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, request, sessionLost } from './api';

const reply = (status: number, body: unknown) =>
  Promise.resolve(
    new Response(body === undefined ? 'Unauthorized' : JSON.stringify(body), {
      status,
    })
  );

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('requests', () => {
  it('ask once more when Reddit turns a request away at its door', async () => {
    vi.useFakeTimers();
    const fetch = vi
      .fn()
      .mockReturnValueOnce(reply(401, undefined))
      .mockReturnValueOnce(reply(200, { ok: 1 }));
    vi.stubGlobal('fetch', fetch);
    const p = request<{ ok: number }>('/init');
    await vi.runAllTimersAsync();
    await expect(p).resolves.toEqual({ ok: 1 });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('tell a lost Reddit session from the game’s own log-in error', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', () => reply(401, undefined));
    const lost = request('/init').catch((e: unknown) => e);
    await vi.runAllTimersAsync();
    const e = await lost;
    expect(e).toBeInstanceOf(ApiError);
    expect(sessionLost(e)).toBe(true);

    const fetch = vi.fn(() =>
      reply(401, { status: 'error', message: 'Log in to Reddit to run.' })
    );
    vi.stubGlobal('fetch', fetch);
    const game = await request('/run', {}).catch((x: unknown) => x);
    expect(sessionLost(game)).toBe(false);
    expect((game as ApiError).message).toBe('Log in to Reddit to run.');
    // The game's own errors are never asked again.
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
