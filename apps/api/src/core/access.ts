import { DomainError, type RoleCode } from '@land/domain';
import {
  type CanActivate,
  type ExecutionContext,
  Inject,
  Injectable,
  SetMetadata,
  createParamDecorator,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { verifyGatewayRequest, SIGNATURE_HEADER, TIMESTAMP_HEADER } from '@land/chain';
import type { ApiEnv } from './env.js';
import { RateLimiter } from './rate-limit.js';
import type { ApiRequest, Principal } from './request.js';
import { CSRF_COOKIE, CSRF_HEADER, SESSION_COOKIE, SessionService } from './session.service.js';
import { ENV } from './tokens.js';

export const ACCESS = 'land:access';

/** Each route declares exactly one of these; the app refuses to start otherwise (prompt 9.2). */
export type Access =
  | { kind: 'public' }
  | { kind: 'authenticated' }
  | { kind: 'roles'; roles: readonly RoleCode[] }
  | { kind: 'hmac' };

export const Public = () => SetMetadata(ACCESS, { kind: 'public' } satisfies Access);
export const Authenticated = () => SetMetadata(ACCESS, { kind: 'authenticated' } satisfies Access);
export const Roles = (...roles: RoleCode[]) =>
  SetMetadata(ACCESS, { kind: 'roles', roles } satisfies Access);
/** Called only by mock-gateway, signed with the shared HMAC secret. */
export const Hmac = () => SetMetadata(ACCESS, { kind: 'hmac' } satisfies Access);

export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): Principal => {
    return SessionService.requirePrincipal(
      context.switchToHttp().getRequest<ApiRequest>().principal,
    );
  },
);

const UNSAFE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function readCookie(request: ApiRequest, name: string): string | undefined {
  const cookies: Record<string, unknown> = request.cookies;
  const value = cookies[name];
  return typeof value === 'string' ? value : undefined;
}

@Injectable()
export class AccessGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(SessionService) private readonly sessions: SessionService,
    @Inject(RateLimiter) private readonly limiter: RateLimiter,
    @Inject(ENV) private readonly env: ApiEnv,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<ApiRequest>();
    const access = this.reflector.get<Access | undefined>(ACCESS, context.getHandler());
    if (!access) throw new Error(`Route ${request.method} ${request.path} không khai báo quyền`);
    this.limiter.check(request);
    if (access.kind === 'hmac') return this.verifyHmac(request);
    const token = readCookie(request, SESSION_COOKIE);
    const signedIn = token ? await this.sessions.principal(token) : undefined;
    if (signedIn) request.principal = signedIn;
    if (access.kind === 'public') return true;
    const principal = SessionService.requirePrincipal(request.principal);
    // Double-submit token: a cross-site form cannot read our cookie to copy it into the header.
    if (
      UNSAFE_METHODS.has(request.method) &&
      (readCookie(request, CSRF_COOKIE) ?? '') !== request.header(CSRF_HEADER)
    ) {
      throw new DomainError('CSRF_MISMATCH', 'Thiếu hoặc sai mã chống giả mạo yêu cầu');
    }
    if (access.kind === 'roles' && !access.roles.some((role) => principal.roles.has(role))) {
      throw new DomainError('ROLE_REQUIRED', 'Việc này dành cho cán bộ có vai trò phù hợp', {
        roles: access.roles.join(','),
      });
    }
    return true;
  }

  private verifyHmac(request: ApiRequest): boolean {
    const valid = verifyGatewayRequest(this.env.GATEWAY_HMAC_SECRET, {
      method: request.method,
      path: request.originalUrl,
      body: request.rawBody?.toString('utf8') ?? '',
      timestamp: request.header(TIMESTAMP_HEADER),
      signature: request.header(SIGNATURE_HEADER),
    });
    if (!valid) throw new DomainError('UNAUTHENTICATED', 'Chữ ký HMAC không hợp lệ');
    return true;
  }
}
