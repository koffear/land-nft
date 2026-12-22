import { registrationRejectSchema, registrationSchema } from '@land/domain';
import { Body, Controller, Inject, Param, ParseUUIDPipe, Post, Req } from '@nestjs/common';
import type { z } from 'zod';
import { CurrentUser, Roles } from '../../core/access.js';
import type { ApiRequest, Principal } from '../../core/request.js';
import { RegistrationService } from './registration.service.js';

@Controller()
export class RegistrationController {
  constructor(@Inject(RegistrationService) private readonly registration: RegistrationService) {}

  @Post('deals/:id/registration')
  @Roles('LAND_OFFICER')
  submit(
    @CurrentUser() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body({ schema: registrationSchema }) body: z.infer<typeof registrationSchema>,
  ) {
    return this.registration.submit(principal, id, body);
  }

  @Post('registrations/:id/approve')
  @Roles('LAND_APPROVER')
  approve(
    @CurrentUser() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: ApiRequest,
  ) {
    return this.registration.approve(principal, id, request.ip);
  }

  @Post('registrations/:id/reject')
  @Roles('LAND_APPROVER')
  reject(
    @CurrentUser() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body({ schema: registrationRejectSchema }) body: z.infer<typeof registrationRejectSchema>,
  ) {
    return this.registration.reject(principal, id, body);
  }
}
