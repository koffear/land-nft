import { walletNonceSchema, walletVerifySchema } from '@land/domain';
import { Body, Controller, Get, HttpCode, Inject, Post, Query, Req, Res } from '@nestjs/common';
import type { Response } from 'express';
import type { Address, Hex } from 'viem';
import { z } from 'zod';
import { Authenticated, CurrentUser, Public } from '../../core/access.js';
import type { ApiEnv } from '../../core/env.js';
import type { ApiRequest, Principal } from '../../core/request.js';
import { CSRF_COOKIE, SESSION_COOKIE, SESSION_TTL_MS } from '../../core/session.service.js';
import { ENV } from '../../core/tokens.js';
import { AuthService, safeReturnPath } from './auth.service.js';

const STATE_COOKIE = 'land_vneid_state';
/** The user has this long to finish the VNeID page. */
const STATE_TTL_MS = 10 * 60 * 1000;

/** The state cookie comes back from the browser, so a tampered value must end as a failed login, not a 500. */
const savedState = z
  .string()
  .transform((text, context) => {
    try {
      return JSON.parse(text) as unknown;
    } catch {
      context.addIssue({ code: 'custom', message: 'Cookie trạng thái không phải JSON' });
      return z.NEVER;
    }
  })
  .pipe(z.object({ state: z.string(), returnTo: z.string() }));

@Controller()
export class AuthController {
  constructor(
    @Inject(AuthService) private readonly auth: AuthService,
    @Inject(ENV) private readonly env: ApiEnv,
  ) {}

  private cookie(httpOnly: boolean, maxAge: number) {
    return {
      httpOnly,
      sameSite: 'lax' as const,
      secure: this.env.API_PUBLIC_URL.startsWith('https://'),
      path: '/',
      maxAge,
    };
  }

  @Get('auth/vneid/start')
  @Public()
  start(
    @Query({ schema: z.object({ returnTo: z.string().optional() }) }) query: { returnTo?: string },
    @Res() response: Response,
  ): void {
    const { state, url } = this.auth.start();
    response.cookie(
      STATE_COOKIE,
      JSON.stringify({ state, returnTo: safeReturnPath(query.returnTo) }),
      this.cookie(true, STATE_TTL_MS),
    );
    response.redirect(302, url);
  }

  @Get('auth/vneid/callback')
  @Public()
  async callback(
    @Query({ schema: z.object({ code: z.string().min(1), state: z.string().min(1) }) })
    query: { code: string; state: string },
    @Req() request: ApiRequest,
    @Res() response: Response,
  ): Promise<void> {
    const raw: unknown = request.cookies[STATE_COOKIE];
    const saved = savedState.safeParse(raw);
    response.clearCookie(STATE_COOKIE, { path: '/' });
    if (!saved.success || saved.data.state !== query.state) {
      response.redirect(
        302,
        new URL('/dang-nhap?loi=phien-dang-nhap', this.env.WEB_ORIGIN).toString(),
      );
      return;
    }
    const session = await this.auth.finish(query.code);
    response.cookie(SESSION_COOKIE, session.token, this.cookie(true, SESSION_TTL_MS));
    response.cookie(CSRF_COOKIE, session.csrf, this.cookie(false, SESSION_TTL_MS));
    response.redirect(
      302,
      new URL(safeReturnPath(saved.data.returnTo), this.env.WEB_ORIGIN).toString(),
    );
  }

  @Post('auth/logout')
  @Authenticated()
  @HttpCode(204)
  async logout(
    @CurrentUser() principal: Principal,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    await this.auth.logout(principal);
    response.clearCookie(SESSION_COOKIE, { path: '/' });
    response.clearCookie(CSRF_COOKIE, { path: '/' });
  }

  @Get('me')
  @Authenticated()
  me(@CurrentUser() principal: Principal, @Req() request: ApiRequest) {
    return this.auth.me(principal, request.ip);
  }

  @Post('auth/wallet/nonce')
  @Authenticated()
  async nonce(@Body({ schema: walletNonceSchema }) body: { address: string }) {
    return { message: await this.auth.nonce(body.address as Address) };
  }

  @Post('auth/wallet/verify')
  @Authenticated()
  verify(
    @CurrentUser() principal: Principal,
    @Body({ schema: walletVerifySchema }) body: z.infer<typeof walletVerifySchema>,
  ) {
    return this.auth.verifyWallet(principal, { ...body, signature: body.signature as Hex });
  }
}
