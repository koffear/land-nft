import { cursorQuerySchema, staffAssignmentSchema } from '@land/domain';
import { Body, Controller, Get, Inject, Post, Query, Req } from '@nestjs/common';
import type { z } from 'zod';
import { CurrentUser, Roles } from '../../core/access.js';
import type { ApiRequest, Principal } from '../../core/request.js';
import { AdminService } from './admin.service.js';

@Controller('admin')
export class AdminController {
  constructor(@Inject(AdminService) private readonly admin: AdminService) {}

  @Get('users')
  @Roles('SYSTEM_ADMIN')
  users(
    @CurrentUser() principal: Principal,
    @Query({ schema: cursorQuerySchema }) query: z.infer<typeof cursorQuerySchema>,
    @Req() request: ApiRequest,
  ) {
    return this.admin.users(principal, query, request.ip);
  }

  @Post('staff-assignments')
  @Roles('SYSTEM_ADMIN')
  assign(
    @CurrentUser() principal: Principal,
    @Body({ schema: staffAssignmentSchema }) body: z.infer<typeof staffAssignmentSchema>,
  ) {
    return this.admin.assign(principal, body);
  }

  @Get('organizations')
  @Roles('SYSTEM_ADMIN')
  organizations() {
    return this.admin.organizations();
  }

  @Get('sync')
  @Roles('SYSTEM_ADMIN')
  sync() {
    return this.admin.sync();
  }

  @Get('audit-logs')
  @Roles('AUDITOR')
  auditLogs(@Query({ schema: cursorQuerySchema }) query: z.infer<typeof cursorQuerySchema>) {
    return this.admin.auditLogs(query);
  }

  @Get('reconciliations')
  @Roles('AUDITOR')
  reconciliations(@Query({ schema: cursorQuerySchema }) query: z.infer<typeof cursorQuerySchema>) {
    return this.admin.reconciliations(query);
  }
}
