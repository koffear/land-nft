import type { RoleCode } from '@land/domain';
import type { Request } from 'express';

export interface Principal {
  userId: string;
  sessionId: string;
  partyId: string | null;
  /** Organization of each role the user holds now (staff_assignments in force). */
  roles: ReadonlyMap<RoleCode, string>;
}

export interface ApiRequest extends Request {
  requestId: string;
  principal?: Principal;
  rawBody?: Buffer;
}
