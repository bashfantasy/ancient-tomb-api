import {
  ForbiddenException,
  UnauthorizedException,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LineAllowlistGuard } from './line-allowlist.guard.js';

function createContext(authHeader?: string): {
  ctx: ExecutionContext;
  req: { headers: Record<string, string | undefined>; lineUser?: unknown };
} {
  const req: { headers: Record<string, string | undefined>; lineUser?: unknown } = {
    headers: { authorization: authHeader },
  };
  const ctx = {
    getHandler: () => () => undefined,
    getClass: () => class {},
    switchToHttp: () => ({
      getRequest: () => req,
    }),
  } as unknown as ExecutionContext;
  return { ctx, req };
}

describe('LineAllowlistGuard', () => {
  const originalEnv = { ...process.env };
  let reflector: Reflector;
  let guard: LineAllowlistGuard;

  beforeEach(() => {
    process.env['LINE_LOGIN_CHANNEL_ID'] = '2003664484';
    process.env['ALLOWED_LINE_USER_IDS'] = 'U_STANLEY, U_FAY, U_STOP915';
    reflector = {
      getAllAndOverride: vi.fn().mockReturnValue(false),
    } as unknown as Reflector;
    guard = new LineAllowlistGuard(reflector);
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.restoreAllMocks();
  });

  it('allows @Public() routes without authorization header', async () => {
    vi.spyOn(reflector, 'getAllAndOverride').mockReturnValue(true);
    const { ctx } = createContext();
    await expect(guard.canActivate(ctx)).resolves.toBe(true);
  });

  it('rejects missing bearer token with 401', async () => {
    const { ctx } = createContext();
    await expect(guard.canActivate(ctx)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('authenticates allowlisted member via Access Token and caches verification', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ client_id: '2003664484', expires_in: 3600 }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            userId: 'U_FAY',
            displayName: 'Fay',
            pictureUrl: 'https://example.com/p.png',
          }),
          { status: 200 },
        ),
      );
    vi.stubGlobal('fetch', fetchMock);

    const { ctx, req } = createContext('Bearer access-token-1');
    await expect(guard.canActivate(ctx)).resolves.toBe(true);
    expect(req.lineUser).toEqual({
      userId: 'U_FAY',
      name: 'Fay',
      picture: 'https://example.com/p.png',
    });

    // Second request uses in-memory cache without calling LINE again
    await expect(guard.canActivate(ctx)).resolves.toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('falls back to ID Token verification when Access Token fails', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response('{}', { status: 400 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            sub: 'U_STANLEY',
            name: 'Stanley',
            exp: Math.floor(Date.now() / 1000) + 600,
          }),
          { status: 200 },
        ),
      );
    vi.stubGlobal('fetch', fetchMock);

    const { ctx, req } = createContext('Bearer id-token-1');
    await expect(guard.canActivate(ctx)).resolves.toBe(true);
    expect(req.lineUser).toEqual({
      userId: 'U_STANLEY',
      name: 'Stanley',
      picture: undefined,
    });
  });

  it('rejects valid LINE user outside allowlist with 403', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ client_id: '2003664484', expires_in: 3600 }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ userId: 'U_OUTSIDER' }), { status: 200 }),
      );
    vi.stubGlobal('fetch', fetchMock);

    const { ctx } = createContext('Bearer outsider-token');
    await expect(guard.canActivate(ctx)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });
});
