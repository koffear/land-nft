import { DomainError, type RoleCode } from '@land/domain';
import { Inject, Injectable } from '@nestjs/common';
import { bytesToHex } from 'viem';
import { AuditService } from '../../core/audit.service.js';
import { ChainService } from '../../core/chain.service.js';
import { decodeCursor, page } from '../../core/pagination.js';
import type { Principal } from '../../core/request.js';
import { AdminRepository } from './admin.repository.js';

const FOREIGN_KEY_VIOLATION = '23503';

@Injectable()
export class AdminService {
  constructor(
    @Inject(AdminRepository) private readonly repository: AdminRepository,
    @Inject(ChainService) private readonly chain: ChainService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  async users(
    principal: Principal,
    query: { cursor?: string | undefined; limit: number },
    ip: string | undefined,
  ) {
    const rows = await this.repository.users(decodeCursor(query.cursor), query.limit);
    const { items, nextCursor } = page(rows, query.limit, (row) => row.id);
    const assignments = await this.repository.assignments(items.map((row) => row.id));
    await this.audit.readPersonalData(
      principal,
      'users',
      'list',
      'Quản trị xem danh sách tài khoản để phân công',
      ip,
    );
    return {
      items: items.map((row) => ({
        id: row.id,
        displayName: row.display_name,
        status: row.status,
        createdAt: row.created_at.toISOString(),
        lastLoginAt: row.last_login_at?.toISOString() ?? null,
        roles: assignments
          .filter((assignment) => assignment.user_id === row.id)
          .map((assignment) => ({ role: assignment.role_code, organization: assignment.name })),
      })),
      nextCursor,
    };
  }

  async assign(
    principal: Principal,
    body: {
      userId: string;
      organizationId: string;
      roleCode: RoleCode;
      validTo?: string | undefined;
    },
  ) {
    try {
      const { id } = await this.repository.assign({
        ...body,
        grantedBy: principal.userId,
        validTo: body.validTo ? new Date(body.validTo) : null,
      });
      await this.audit.record({
        actor: principal,
        action: 'STAFF_ASSIGNED',
        entity: 'staff_assignments',
        entityId: id,
        purpose: 'Phân công cán bộ',
        detail: { userId: body.userId, roleCode: body.roleCode },
      });
      return { id };
    } catch (error) {
      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        error.code === FOREIGN_KEY_VIOLATION
      )
        throw new DomainError('INVALID_INPUT', 'Không có người dùng hoặc tổ chức này');
      throw error;
    }
  }

  organizations() {
    return this.repository.organizations();
  }

  async sync() {
    const [head, state, counts] = await Promise.all([
      this.chain.client.getBlockNumber(),
      this.repository.syncState(),
      this.repository.counts(),
    ]);
    return {
      chainId: this.chain.deployment.chainId,
      head: head.toString(),
      contracts: state.map((row) => ({
        contract: row.contract.trim(),
        lastBlock: row.last_block,
        lag: (head - BigInt(row.last_block)).toString(),
        updatedAt: row.updated_at.toISOString(),
      })),
      unprocessedEvents: counts.unprocessed,
      openMismatches: counts.mismatches,
      outbox: Object.fromEntries(counts.outbox.map((row) => [row.status, Number(row.count)])),
    };
  }

  async auditLogs(query: { cursor?: string | undefined; limit: number }) {
    const rows = await this.repository.auditLogs(decodeCursor(query.cursor), query.limit);
    const { items, nextCursor } = page(rows, query.limit, (row) => row.id);
    return {
      items: items.map((row) => ({
        ...row,
        at: row.at.toISOString(),
        row_hash: bytesToHex(row.row_hash),
      })),
      nextCursor,
    };
  }

  async reconciliations(query: { cursor?: string | undefined; limit: number }) {
    const rows = await this.repository.reconciliations(decodeCursor(query.cursor), query.limit);
    const { items, nextCursor } = page(rows, query.limit, (row) => row.id);
    return {
      items: items.map((row) => ({
        ...row,
        checked_at: row.checked_at.toISOString(),
        resolved_at: row.resolved_at?.toISOString() ?? null,
      })),
      nextCursor,
    };
  }
}
