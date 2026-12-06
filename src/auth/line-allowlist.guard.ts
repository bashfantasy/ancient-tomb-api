import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { IS_PUBLIC_KEY } from './public.decorator.js';

export interface VerifiedLineUser {
  userId: string;
  name?: string;
  picture?: string;
}

interface CachedVerification {
  user: VerifiedLineUser;
  expiresAtMs: number;
}

interface LineIdVerifyResponse {
  sub?: string;
  name?: string;
  picture?: string;
  exp?: number;
}

interface LineAccessVerifyResponse {
  client_id?: string;
  expires_in?: number;
}

interface LineProfileResponse {
  userId?: string;
  displayName?: string;
  pictureUrl?: string;
}

export function parseAllowlist(raw?: string): Set<string> {
  return new Set(
    (raw ?? '')
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean),
  );
}

@Injectable()
export class LineAllowlistGuard implements CanActivate {
  private readonly logger = new Logger(LineAllowlistGuard.name);
  private readonly cache = new Map<string, CachedVerification>();

  constructor(private readonly reflector: Reflector) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const req = context.switchToHttp().getRequest<
      Request & { lineUser?: VerifiedLineUser }
    >();
    const authHeader = req.headers['authorization'];
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException('Missing LINE Bearer Token');
    }

    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
      throw new UnauthorizedException('Empty LINE Bearer Token');
    }

    const allowlist = parseAllowlist(process.env['ALLOWED_LINE_USER_IDS']);
    const channelId = process.env['LINE_LOGIN_CHANNEL_ID']?.trim();
    if (allowlist.size === 0 || !channelId) {
      throw new UnauthorizedException(
        'LINE_LOGIN_CHANNEL_ID or ALLOWED_LINE_USER_IDS is not configured',
      );
    }

    const verified = await this.verifyToken(token, channelId);
    if (!allowlist.has(verified.userId)) {
      throw new ForbiddenException('權限不足');
    }

    req.lineUser = verified;
    return true;
  }

  private async verifyToken(
    token: string,
    channelId: string,
  ): Promise<VerifiedLineUser> {
    const now = Date.now();
    const cached = this.cache.get(token);
    if (cached && cached.expiresAtMs > now) {
      return cached.user;
    }

    const accessResult = await this.tryVerifyAccessToken(token, channelId, now);
    if (accessResult) {
      if (accessResult.expiresAtMs > now) {
        this.cache.set(token, accessResult);
      }
      return accessResult.user;
    }

    const idResult = await this.tryVerifyIdToken(token, channelId, now);
    if (idResult) {
      if (idResult.expiresAtMs > now) {
        this.cache.set(token, idResult);
      }
      return idResult.user;
    }

    this.logger.warn(
      'LINE token verification failed for both Access Token and ID Token',
    );
    throw new UnauthorizedException('Invalid or expired LINE Token');
  }

  private async tryVerifyIdToken(
    idToken: string,
    channelId: string,
    now: number,
  ): Promise<CachedVerification | null> {
    const body = new URLSearchParams({
      id_token: idToken,
      client_id: channelId,
    });

    let response: Response;
    try {
      response = await fetch('https://api.line.me/oauth2/v2.1/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: body.toString(),
        signal: AbortSignal.timeout(8000),
      });
    } catch {
      return null;
    }

    if (!response.ok) {
      return null;
    }

    const data = (await response.json()) as LineIdVerifyResponse;
    if (!data.sub) {
      return null;
    }

    const expMs = data.exp ? data.exp * 1000 : now + 5 * 60 * 1000;
    return {
      user: {
        userId: data.sub,
        name: data.name,
        picture: data.picture,
      },
      expiresAtMs: Math.min(expMs, now + 5 * 60 * 1000),
    };
  }

  private async tryVerifyAccessToken(
    accessToken: string,
    channelId: string,
    now: number,
  ): Promise<CachedVerification | null> {
    let verifyResp: Response;
    try {
      verifyResp = await fetch(
        `https://api.line.me/oauth2/v2.1/verify?access_token=${encodeURIComponent(accessToken)}`,
        {
          method: 'GET',
          signal: AbortSignal.timeout(8000),
        },
      );
    } catch {
      return null;
    }

    if (!verifyResp.ok) {
      return null;
    }

    const verifyData = (await verifyResp.json()) as LineAccessVerifyResponse;
    if (
      String(verifyData.client_id ?? '') !== channelId ||
      typeof verifyData.expires_in !== 'number' ||
      verifyData.expires_in <= 0
    ) {
      return null;
    }

    let profileResp: Response;
    try {
      profileResp = await fetch('https://api.line.me/v2/profile', {
        method: 'GET',
        headers: { Authorization: `Bearer ${accessToken}` },
        signal: AbortSignal.timeout(8000),
      });
    } catch {
      return null;
    }

    if (!profileResp.ok) {
      return null;
    }

    const profile = (await profileResp.json()) as LineProfileResponse;
    if (!profile.userId) {
      return null;
    }

    const ttlMs = Math.min(verifyData.expires_in * 1000, 5 * 60 * 1000);
    return {
      user: {
        userId: profile.userId,
        name: profile.displayName,
        picture: profile.pictureUrl,
      },
      expiresAtMs: now + ttlMs,
    };
  }
}
